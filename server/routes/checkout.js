const express = require('express')
const crypto = require('crypto')
const Razorpay = require('razorpay')
const { loadCatalogProducts, mapFirestoreProducts } = require('../utils/catalogLoader')
const { isServiceAccountConfigured, setFirestoreDoc } = require('../utils/firestoreAdmin')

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

function verifyHmacSha256(payload, providedSignature, secret) {
  if (!payload || !providedSignature || !secret) return false
  const sigStr = String(providedSignature).trim()
  if (!/^[0-9a-f]+$/i.test(sigStr)) return false
  const expectedSignature = crypto
    .createHmac('sha256', secret)
    .update(payload)
    .digest('hex')
  const expectedBuf = Buffer.from(expectedSignature, 'hex')
  const signatureBuf = Buffer.from(sigStr, 'hex')
  return (
    expectedBuf.length > 0 &&
    expectedBuf.length === signatureBuf.length &&
    crypto.timingSafeEqual(expectedBuf, signatureBuf)
  )
}

const hdfcClient = require('../utils/hdfcClient')

function isCodOnlyMode(env = process.env) {
  return String(env.COD_ONLY_MODE || '').toLowerCase() === 'true'
}

function isRazorpayEnabled(env = process.env) {
  return !isCodOnlyMode(env) && String(env.RAZORPAY_ENABLED ?? 'true').toLowerCase() !== 'false'
}

/**
 * GET /api/config/payment-gateways
 * Unified gateway config endpoint so Checkout prioritizes HDFC SmartGateway when configured.
 */
router.get('/config/payment-gateways', (req, res) => {
  const codOnly = isCodOnlyMode()
  const rpEnabled = isRazorpayEnabled()
  const keyId = rpEnabled ? process.env.RAZORPAY_KEY_ID || process.env.VITE_RAZORPAY_KEY_ID || null : null
  const keySecret = rpEnabled ? process.env.RAZORPAY_KEY_SECRET || null : null
  const rpMode = !keyId
    ? 'unconfigured'
    : keyId.startsWith('rzp_live_')
    ? 'live'
    : 'test'
  const hdfcCfg = hdfcClient.getHdfcConfig()

  res.json({
    codOnly,
    hdfc: {
      configured: hdfcCfg.configured,
      mode: hdfcCfg.mode,
      primary: hdfcCfg.primary,
      merchantId: hdfcCfg.configured ? hdfcCfg.merchantId || null : null,
    },
    razorpay: {
      keyId,
      configured: Boolean(rpEnabled && keyId && keySecret),
      mode: rpMode,
    },
  })
})

/**
 * GET /api/config/razorpay-key
 * Returns the public Razorpay key ID (safe to expose) or null if not configured.
 */
router.get('/config/razorpay-key', (req, res) => {
  const rpEnabled = isRazorpayEnabled()
  const keyId = rpEnabled ? process.env.RAZORPAY_KEY_ID || process.env.VITE_RAZORPAY_KEY_ID || null : null
  const keySecret = rpEnabled ? process.env.RAZORPAY_KEY_SECRET || null : null
  const mode = !keyId
    ? 'unconfigured'
    : keyId.startsWith('rzp_live_')
    ? 'live'
    : 'test'
  res.json({ keyId, configured: Boolean(rpEnabled && keyId && keySecret), mode })
})

const COUPON_CACHE_TTL_MS = 60_000
const couponCache = new Map()

function clearCouponCache() {
  couponCache.clear()
}

async function lookupFirestoreCoupon(code) {
  const projectId = process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID
  if (!projectId || !code) return null

  const cacheKey = `${projectId}:${code}`
  const cached = couponCache.get(cacheKey)
  if (cached && Date.now() < cached.expiresAt) {
    return cached.value
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 3500)
  try {
    const cleanCode = String(code).trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '')
    if (!cleanCode) return null
    const docEndpoint = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/coupons/${encodeURIComponent(cleanCode)}`
    const res = await fetch(docEndpoint, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    })
    if (!res.ok) return null
    const docData = await res.json()
    let result = null
    if (docData && docData.fields) {
      const f = docData.fields
      const active = f.active?.booleanValue !== false
      const maxUses = Number(f.maxUses?.integerValue ?? f.maxUses?.doubleValue ?? 0)
      const usedCount = Number(f.usedCount?.integerValue ?? f.usedCount?.doubleValue ?? 0)
      if (!active || (maxUses > 0 && usedCount >= maxUses)) {
        result = { disabled: true }
      } else {
        result = {
          code: cleanCode,
          type: f.type?.stringValue || 'percentage',
          discount: Math.max(0, Number(f.discount?.integerValue ?? f.discount?.doubleValue ?? 0)),
          minOrder: Math.max(0, Number(f.minOrder?.integerValue ?? f.minOrder?.doubleValue ?? 0)),
        }
      }
    }
    if (couponCache.size > 200) couponCache.clear()
    couponCache.set(cacheKey, { value: result, expiresAt: Date.now() + COUPON_CACHE_TTL_MS })
    return result
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

async function calculateCheckoutTotals(cart, couponCode, catalog, couponOverride = null) {
  if (!Array.isArray(cart) || cart.length === 0) {
    throw new Error('Invalid or empty cart')
  }

  let subtotal = 0
  for (const item of cart) {
    const qty = Number(item.quantity)
    if (!Number.isInteger(qty) || qty <= 0 || qty > 20) {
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
    const dynamicCoupon = couponOverride || (await lookupFirestoreCoupon(normalized))
    if (dynamicCoupon?.disabled) {
      discount = 0
    } else if (dynamicCoupon) {
      if (!dynamicCoupon.minOrder || subtotal >= dynamicCoupon.minOrder) {
        const pct = Math.min(100, Math.max(0, Number(dynamicCoupon.discount) || 0))
        discount =
          dynamicCoupon.type === 'fixed'
            ? Math.min(subtotal, Math.max(0, Number(dynamicCoupon.discount) || 0))
            : Math.round(subtotal * (pct / 100))
      }
    } else if (normalized === 'LAUNCH25') {
      discount = Math.round(subtotal * 0.25)
    } else if (normalized === 'PROTECT10') {
      discount = Math.round(subtotal * 0.1)
    }
  }

  const shipping = subtotal >= 999 ? 0 : 99
  const amount = Math.max(0, subtotal + shipping - discount)
  if (amount <= 0 || amount > 1_000_000) {
    throw new Error('Calculated amount out of valid range')
  }
  return { subtotal, discount, shipping, amount }
}

const PURCHASE_ENABLED_PHASES = new Set(['live', 'launch', 'urgency', 'hero'])
const LAUNCH_GO_LIVE_MS = Date.parse('2026-12-25T00:00:00+05:30')

async function checkLiveLaunchAllowed() {
  // Storefront is permanently live — pre-launch campaign gate removed
  return { allowed: true }
}

function getRazorpayCredentials() {
  if (!isRazorpayEnabled()) {
    return { key_id: null, key_secret: null }
  }
  return {
    key_id: process.env.RAZORPAY_KEY_ID || process.env.VITE_RAZORPAY_KEY_ID || null,
    key_secret: process.env.RAZORPAY_KEY_SECRET || null,
  }
}

async function createRazorpayOrderRecord({
  amountPaise,
  currency = 'INR',
  receipt,
  razorpayFactory = (opts) => new Razorpay(opts),
}) {
  const parsedAmount = Math.round(Number(amountPaise))
  if (!Number.isFinite(parsedAmount) || parsedAmount < 100) {
    const err = new Error('Minimum order amount is 100 paise (₹1).')
    err.httpStatus = 400
    throw err
  }

  const { key_id, key_secret } = getRazorpayCredentials()
  if (!key_id || !key_secret) {
    const err = new Error(
      'Razorpay credentials are not configured on the server. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET to .env.'
    )
    err.httpStatus = 500
    throw err
  }

  try {
    const instance = razorpayFactory({ key_id, key_secret })
    return await instance.orders.create({
      amount: parsedAmount,
      currency: String(currency || 'INR').toUpperCase(),
      receipt: String(receipt || `PLS-${Date.now()}`).slice(0, 40),
    })
  } catch (error) {
    const isAuthFailure =
      error?.statusCode === 401 ||
      /auth/i.test(error?.error?.code || '') ||
      /authentication failed/i.test(error?.error?.description || error?.message || '')
    const err = new Error(
      error?.error?.description || error?.message || 'Failed to create Razorpay order.'
    )
    err.httpStatus = isAuthFailure ? 401 : 500
    throw err
  }
}

/**
 * POST /api/checkout/razorpay
 * Recalculates cart amount on the server and creates a Razorpay order.
 */
router.post('/checkout/razorpay', async (req, res) => {
  try {
    const rawIp = req.headers['x-forwarded-for'] || req.ip || 'unknown'
    const ip = String(rawIp).split(',')[0].trim() || 'unknown'
    if (!checkRateLimit(ip).allowed) {
      return res.status(429).json({ error: 'Too many requests. Please try again in a moment.' })
    }

    const { key_id } = getRazorpayCredentials()
    const launchGate = await checkLiveLaunchAllowed(key_id)
    if (!launchGate.allowed) {
      return res.status(403).json({ error: launchGate.reason })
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

    const order = await createRazorpayOrderRecord({
      amountPaise: Math.round(amount * 100),
      currency: 'INR',
      receipt: String(orderId).slice(0, 40),
    })

    return res.json({
      ...order,
      order_id: order.id,
      subtotal,
      shipping,
      discount,
      finalAmount: amount,
    })
  } catch (error) {
    console.error('Razorpay order creation error:', error)
    return res.status(error?.httpStatus || 500).json({
      error: error.message || 'Failed to create Razorpay order.',
    })
  }
})

/**
 * POST /api/coupons/validate
 * Validates a single submitted coupon code server-side without exposing all coupons.
 */
router.post('/coupons/validate', async (req, res) => {
  try {
    const rawIp = req.headers['x-forwarded-for'] || req.ip || 'unknown'
    const ip = String(rawIp).split(',')[0].trim() || 'unknown'
    if (!checkRateLimit(ip, 15, 60_000).allowed) {
      return res.status(429).json({ valid: false, error: 'Too many coupon attempts. Please wait a minute.' })
    }
    const cleanCode = String(req.body?.code || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '')
    const subtotal = Math.max(0, Number(req.body?.subtotal) || 0)
    if (!cleanCode) {
      return res.status(400).json({ valid: false, error: 'Please enter a valid coupon code.' })
    }
    const found = await lookupFirestoreCoupon(cleanCode)
    if (found?.disabled) {
      return res.status(400).json({ valid: false, error: 'This coupon is currently inactive or expired.' })
    }
    if (found) {
      if (found.minOrder && subtotal < found.minOrder) {
        return res.status(400).json({
          valid: false,
          error: `Minimum order of ₹${found.minOrder} required for ${cleanCode}.`,
        })
      }
      return res.json({ valid: true, coupon: found })
    }
    if (cleanCode === 'LAUNCH25') {
      return res.json({ valid: true, coupon: { code: 'LAUNCH25', type: 'percentage', discount: 25, minOrder: 0 } })
    }
    if (cleanCode === 'PROTECT10') {
      return res.json({ valid: true, coupon: { code: 'PROTECT10', type: 'percentage', discount: 10, minOrder: 0 } })
    }
    return res.status(404).json({ valid: false, error: 'Invalid coupon code.' })
  } catch {
    return res.status(500).json({ valid: false, error: 'Could not validate coupon right now.' })
  }
})

/**
 * POST /api/create-order
 * Retired legacy raw-amount endpoint — blocked to prevent client-controlled amount tampering.
 */
router.post('/create-order', (_req, res) => {
  return res.status(410).json({
    error: 'Direct amount order creation is disabled. Use server-verified /api/hdfc/session or /api/checkout/razorpay.',
  })
})

async function verifyGatewayPaymentStatus({
  paymentId,
  orderId,
  razorpayFactory = (opts) => new Razorpay(opts),
}) {
  if (process.env.RAZORPAY_SKIP_API_FETCH === '1') {
    return { checked: false, status: 'skipped' }
  }
  const { key_id, key_secret } = getRazorpayCredentials()
  if (!key_id || !key_secret) {
    return { checked: false, status: 'unconfigured' }
  }
  const instance = razorpayFactory({ key_id, key_secret })
  const payment = await instance.payments.fetch(paymentId)
  if (!payment || payment.order_id !== orderId) {
    const err = new Error('Payment reference does not match this checkout order.')
    err.httpStatus = 400
    throw err
  }
  if (payment.status !== 'captured') {
    const err = new Error(`Payment was not captured at your bank or UPI app (status: ${payment.status}).`)
    err.httpStatus = 400
    throw err
  }
  return {
    checked: true,
    status: payment.status,
    method: payment.method || null,
    amountPaise: Number(payment.amount || 0),
  }
}

async function verifyPaymentHandler(req, res) {
  try {
    const rawIp = req.headers['x-forwarded-for'] || req.ip || 'unknown'
    const ip = String(rawIp).split(',')[0].trim() || 'unknown'
    if (!checkRateLimit(ip).allowed) {
      return res.status(429).json({ error: 'Too many requests. Please try again in a moment.' })
    }

    const { razorpay_payment_id, razorpay_order_id, razorpay_signature, orderId } = req.body || {}

    if (!razorpay_payment_id || !razorpay_order_id || !razorpay_signature) {
      return res.status(400).json({
        status: 'failed',
        verified: false,
        message: 'Missing required payment verification fields',
      })
    }

    const { key_secret } = getRazorpayCredentials()
    if (!key_secret) {
      return res.status(500).json({ error: 'Razorpay Secret Key is not configured on the server.' })
    }

    const body = `${razorpay_order_id}|${razorpay_payment_id}`
    const isAuthentic = verifyHmacSha256(body, razorpay_signature, key_secret)
    if (!isAuthentic) {
      return res.status(400).json({
        status: 'failed',
        verified: false,
        message: 'Signature verification failed',
      })
    }

    let gatewayCheck
    try {
      gatewayCheck = await verifyGatewayPaymentStatus({
        paymentId: razorpay_payment_id,
        orderId: razorpay_order_id,
      })
    } catch (gatewayErr) {
      return res.status(gatewayErr?.httpStatus || 400).json({
        status: 'failed',
        verified: false,
        message: gatewayErr?.message || 'Razorpay payment status verification failed.',
      })
    }

    const paidAmountPaise = Number(gatewayCheck.amountPaise || 0)
    const verificationToken = crypto
      .createHmac('sha256', key_secret)
      .update(`verified|${razorpay_order_id}|${razorpay_payment_id}|${paidAmountPaise}`)
      .digest('hex')

    return res.json({
      status: 'success',
      verified: true,
      gatewayStatus: gatewayCheck.status,
      paidAmountPaise,
      verificationToken,
      message: 'Payment verified successfully',
      paymentId: razorpay_payment_id,
      razorpayOrderId: razorpay_order_id,
      orderId: orderId || null,
    })
  } catch (error) {
    console.error('Payment verification error:', error)
    return res.status(500).json({ error: error.message || 'Failed to verify signature.' })
  }
}

/**
 * POST /api/checkout/verify & POST /api/verify-payment
 * Verifies Razorpay HMAC-SHA256 payment signature.
 */
router.post('/checkout/verify', verifyPaymentHandler)
router.post('/verify-payment', verifyPaymentHandler)

/**
 * POST /api/checkout/webhook
 * Verifies Razorpay server-to-server webhook signature (X-Razorpay-Signature).
 */
router.post('/checkout/webhook', async (req, res) => {
  try {
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET
    if (!webhookSecret) {
      return res.status(500).json({ error: 'Razorpay webhook secret is not configured.' })
    }

    const signature = req.headers['x-razorpay-signature']
    const rawPayload = Buffer.isBuffer(req.rawBody)
      ? req.rawBody
      : Buffer.from(JSON.stringify(req.body || {}))

    if (!verifyHmacSha256(rawPayload, signature, webhookSecret)) {
      return res.status(400).json({ status: 'failed', message: 'Invalid webhook signature' })
    }

    const event = req.body?.event || 'unknown'
    const paymentEntity = req.body?.payload?.payment?.entity || null
    const orderEntity = req.body?.payload?.order?.entity || null
    const paymentId = paymentEntity?.id || null
    const razorpayOrderId = paymentEntity?.order_id || orderEntity?.id || null

    if (isServiceAccountConfigured() && (paymentId || razorpayOrderId)) {
      const docKey = `rp_${String(paymentId || razorpayOrderId).replace(/[^a-zA-Z0-9_-]/g, '')}`
      await setFirestoreDoc('paymentWebhooks', docKey, {
        gateway: 'razorpay',
        event: String(event),
        paymentId,
        razorpayOrderId,
        status: String(paymentEntity?.status || orderEntity?.status || event),
        amountPaise: Number(paymentEntity?.amount || orderEntity?.amount || 0),
        receivedAt: new Date().toISOString(),
      }).catch(() => {})
    }

    return res.json({
      status: 'ok',
      verified: true,
      event,
      paymentId,
      razorpayOrderId,
    })
  } catch (error) {
    console.error('Razorpay webhook error:', error)
    return res.status(500).json({ error: 'Failed to process Razorpay webhook.' })
  }
})

router.helpers = {
  checkRateLimit,
  checkLiveLaunchAllowed,
  calculateCheckoutTotals,
  createRazorpayOrderRecord,
  verifyGatewayPaymentStatus,
  loadCatalogProducts,
  mapFirestoreProducts,
  verifyHmacSha256,
  clearCouponCache,
}

module.exports = router
