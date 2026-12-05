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
    let subtotal = 0

    for (const item of cart) {
      const qty = Number(item.quantity) || 1
      if (qty <= 0) {
        return res.status(400).json({ error: 'Invalid item quantity' })
      }
      const catalogMatch = catalog.find(
        (p) => p.id === item.id || p.slug === item.slug || p.id === item.productId
      )
      if (!catalogMatch) {
        return res.status(400).json({ error: `Unknown product SKU: ${item.slug || item.id || item.name || 'invalid'}` })
      }
      const unitPrice = Number(catalogMatch.price)
      if (!unitPrice || Number.isNaN(unitPrice) || unitPrice <= 0) {
        return res.status(400).json({ error: `Invalid product price for ${item.name || item.slug || item.id}` })
      }
      subtotal += unitPrice * qty
    }

    // Built-in launch coupon support (LAUNCH25 = 25% off)
    let discount = 0
    if (couponCode && typeof couponCode === 'string') {
      const normalized = couponCode.trim().toUpperCase()
      if (normalized === 'LAUNCH25') {
        discount = Math.round(subtotal * 0.25)
      } else if (normalized === 'PROTECT10') {
        discount = Math.round(subtotal * 0.10)
      }
    }

    const shipping = subtotal >= 999 ? 0 : 99
    const amount = Math.max(0, subtotal + shipping - discount)

    if (amount <= 0 || amount > 1_000_000) {
      return res.status(400).json({ error: 'Calculated amount out of valid range' })
    }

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

    const isAuthentic = expectedSignature === razorpay_signature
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

module.exports = router
