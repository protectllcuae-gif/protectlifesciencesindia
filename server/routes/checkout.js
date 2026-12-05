const express = require('express')
const crypto = require('crypto')
const path = require('path')
const { pathToFileURL } = require('url')
const Razorpay = require('razorpay')

const router = express.Router()

// Bounded in-memory rate limiter (10 requests per 60s per IP)
const rateBuckets = new Map()
function checkRateLimit(ip, limit = 10, windowMs = 60_000) {
  const now = Date.now()
  if (rateBuckets.size > 5000) {
    for (const [key, bucket] of rateBuckets.entries()) {
      if (now > bucket.resetAt) rateBuckets.delete(key)
    }
  }
  const entry = rateBuckets.get(ip) || { count: 0, resetAt: now + windowMs }
  if (now > entry.resetAt) {
    entry.count = 0
    entry.resetAt = now + windowMs
  }
  entry.count += 1
  rateBuckets.set(ip, entry)
  return { allowed: entry.count <= limit }
}

async function loadCatalogProducts() {
  try {
    const catalogPath = path.resolve(__dirname, '../../client/src/products-catalog.js')
    const mod = await import(pathToFileURL(catalogPath).href)
    return Array.isArray(mod.seedProducts) ? mod.seedProducts : []
  } catch (err) {
    console.error('Failed to load server catalog fallback:', err)
    return []
  }
}

/**
 * GET /api/config/razorpay-key
 * Returns the public Razorpay key ID (safe to expose) or null if not configured.
 */
router.get('/config/razorpay-key', (req, res) => {
  const keyId = process.env.RAZORPAY_KEY_ID || process.env.VITE_RAZORPAY_KEY_ID || null
  const keySecret = process.env.RAZORPAY_KEY_SECRET || null
  res.json({ keyId, configured: Boolean(keyId && keySecret) })
})

async function lookupFirestoreCoupon(code) {
  const projectId = process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID
  if (!projectId || !code) return null
  try {
    const endpoint = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents:runQuery`
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 3500)
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'coupons' }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'code' },
              op: 'EQUAL',
              value: { stringValue: code },
            },
          },
          limit: 1,
        },
      }),
    })
    clearTimeout(timer)
    if (!res.ok) return null
    const rows = await res.json()
    const docData = Array.isArray(rows) ? rows.find((r) => r.document)?.document : null
    if (!docData || !docData.fields) return null
    const f = docData.fields
    const active = f.active?.booleanValue !== false
    if (!active) return null
    return {
      code,
      type: f.type?.stringValue || 'percentage',
      discount: Number(f.discount?.integerValue ?? f.discount?.doubleValue ?? 0),
      minOrder: Number(f.minOrder?.integerValue ?? f.minOrder?.doubleValue ?? 0),
    }
  } catch {
    return null
  }
}

async function calculateCheckoutTotals(cart, couponCode, catalog, couponOverride = null) {
  if (!Array.isArray(cart) || cart.length === 0) {
    throw new Error('Invalid or empty cart')
  }

  let subtotal = 0
  for (const item of cart) {
    const qty = Number(item.quantity)
    if (!Number.isInteger(qty) || qty <= 0 || qty > 100) {
      throw new Error('Invalid item quantity')
    }
    const catalogMatch = catalog.find(
      (p) => p.id === item.id || p.slug === item.slug || p.id === item.productId
    )
    if (!catalogMatch) {
      throw new Error(`Unknown product SKU: ${item.slug || item.id || item.name || 'invalid'}`)
    }
    subtotal += Number(catalogMatch.price) * qty
  }

  let discount = 0
  if (couponCode && typeof couponCode === 'string') {
    const normalized = couponCode.trim().toUpperCase()
    if (normalized === 'LAUNCH25') {
      discount = Math.round(subtotal * 0.25)
    } else if (normalized === 'PROTECT10') {
      discount = Math.round(subtotal * 0.1)
    } else {
      const dynamicCoupon = couponOverride || (await lookupFirestoreCoupon(normalized))
      if (dynamicCoupon && (!dynamicCoupon.minOrder || subtotal >= dynamicCoupon.minOrder)) {
        discount =
          dynamicCoupon.type === 'fixed'
            ? Math.min(subtotal, Math.max(0, Number(dynamicCoupon.discount) || 0))
            : Math.round(subtotal * (Math.max(0, Number(dynamicCoupon.discount) || 0) / 100))
      }
    }
  }

  const shipping = subtotal >= 999 ? 0 : 99
  const amount = Math.max(0, subtotal + shipping - discount)
  if (amount <= 0 || amount > 1_000_000) {
    throw new Error('Calculated amount out of valid range')
  }
  return { subtotal, discount, shipping, amount }
}

/**
 * POST /api/checkout/razorpay
 * Recalculates cart amount on the server and creates a Razorpay order.
 */
router.post('/checkout/razorpay', async (req, res) => {
  try {
    const ip = req.headers['x-forwarded-for'] || req.ip || 'unknown'
    if (!checkRateLimit(ip).allowed) {
      return res.status(429).json({ error: 'Too many requests. Please try again in a moment.' })
    }

    const { cart, couponCode, orderId } = req.body || {}
    if (!Array.isArray(cart) || cart.length === 0 || !orderId) {
      return res.status(400).json({ error: 'Invalid request body parameters' })
    }

    const catalog = await loadCatalogProducts()
    let totals
    try {
      totals = await calculateCheckoutTotals(cart, couponCode, catalog)
    } catch (validationError) {
      return res.status(400).json({ error: validationError.message })
    }
    const { subtotal, shipping, discount, amount } = totals

    const key_id = process.env.RAZORPAY_KEY_ID || process.env.VITE_RAZORPAY_KEY_ID
    const key_secret = process.env.RAZORPAY_KEY_SECRET

    if (!key_id || !key_secret) {
      return res.status(500).json({
        error: 'Razorpay credentials are not configured on the server. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET to .env.',
      })
    }

    const instance = new Razorpay({ key_id, key_secret })
    const order = await instance.orders.create({
      amount: Math.round(amount * 100), // Razorpay requires paise
      currency: 'INR',
      receipt: String(orderId).slice(0, 40),
    })

    return res.json({
      ...order,
      subtotal,
      shipping,
      discount,
      finalAmount: amount,
    })
  } catch (error) {
    console.error('Razorpay order creation error:', error)
    return res.status(500).json({ error: error.message || 'Failed to create Razorpay order.' })
  }
})

/**
 * POST /api/checkout/verify
 * Verifies Razorpay HMAC-SHA256 payment signature.
 */
router.post('/checkout/verify', (req, res) => {
  try {
    const ip = req.headers['x-forwarded-for'] || req.ip || 'unknown'
    if (!checkRateLimit(ip).allowed) {
      return res.status(429).json({ error: 'Too many requests. Please try again in a moment.' })
    }

    const { razorpay_payment_id, razorpay_order_id, razorpay_signature, orderId } = req.body || {}

    if (!razorpay_payment_id || !razorpay_order_id || !razorpay_signature) {
      return res.status(400).json({
        status: 'failed',
        message: 'Missing required payment verification fields',
      })
    }

    const key_secret = process.env.RAZORPAY_KEY_SECRET
    if (!key_secret) {
      return res.status(500).json({ error: 'Razorpay Secret Key is not configured on the server.' })
    }

    const body = `${razorpay_order_id}|${razorpay_payment_id}`
    const expectedSignature = crypto
      .createHmac('sha256', key_secret)
      .update(body)
      .digest('hex')

    const expectedBuf = Buffer.from(expectedSignature, 'hex')
    const signatureBuf = Buffer.from(String(razorpay_signature), 'hex')
    const isAuthentic =
      expectedBuf.length > 0 &&
      expectedBuf.length === signatureBuf.length &&
      crypto.timingSafeEqual(expectedBuf, signatureBuf)
    if (!isAuthentic) {
      return res.status(400).json({
        status: 'failed',
        message: 'Signature verification failed',
      })
    }

    return res.json({
      status: 'success',
      message: 'Payment verified successfully',
      paymentId: razorpay_payment_id,
      razorpayOrderId: razorpay_order_id,
      orderId: orderId || null,
    })
  } catch (error) {
    console.error('Payment verification error:', error)
    return res.status(500).json({ error: error.message || 'Failed to verify signature.' })
  }
})

router.helpers = {
  checkRateLimit,
  calculateCheckoutTotals,
}

module.exports = router
