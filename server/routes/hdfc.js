const express = require('express')
const crypto = require('crypto')
const hdfc = require('../utils/hdfcClient')
const checkoutRouter = require('./checkout')
const { isServiceAccountConfigured, setFirestoreDoc } = require('../utils/firestoreAdmin')

const router = express.Router()

const ALLOWED_PUBLIC_ORIGINS = new Set([
  'https://www.protectgummies.com',
  'https://protectgummies.com',
  'http://localhost:5173',
  'http://localhost:3000',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:3000',
])

function resolvePublicBaseUrl(req) {
  const configured = String(process.env.PUBLIC_SITE_URL || '').trim().replace(/\/+$/, '')
  if (configured) return configured

  // Only allow explicitly allowlisted origins to prevent Host/Origin header injection into return_url
  const originHeader = String(req.headers.origin || '').trim().replace(/\/+$/, '')
  if (originHeader && ALLOWED_PUBLIC_ORIGINS.has(originHeader)) {
    return originHeader
  }

  const protoHeader = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim()
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim()
  const candidate = `${protoHeader === 'http' ? 'http' : 'https'}://${host}`
  if (ALLOWED_PUBLIC_ORIGINS.has(candidate)) {
    return candidate
  }

  return 'https://www.protectgummies.com'
}

/**
 * GET /api/hdfc/config
 * Public non-sensitive SmartGateway readiness flags.
 */
router.get('/config', (_req, res) => {
  const cfg = hdfc.getHdfcConfig()
  res.json({
    configured: cfg.configured,
    mode: cfg.mode,
    primary: cfg.primary,
  })
})

/**
 * POST /api/hdfc/session
 * Recalculates cart/coupon totals server-side and creates an HDFC SmartGateway hosted session.
 */
router.post('/session', async (req, res) => {
  try {
    const rawIp = req.headers['x-forwarded-for'] || req.ip || 'unknown'
    const ip = String(rawIp).split(',')[0].trim() || 'unknown'
    if (!checkoutRouter.helpers.checkRateLimit(ip).allowed) {
      return res.status(429).json({ error: 'Too many requests. Please try again in a moment.' })
    }

    const cfg = hdfc.getHdfcConfig()
    if (!cfg.configured) {
      return res.status(500).json({ error: 'HDFC SmartGateway is not configured on the server.' })
    }

    const { cart, couponCode, orderId, customer } = req.body || {}
    if (!Array.isArray(cart) || cart.length === 0) {
      return res.status(400).json({ error: 'Invalid or empty cart.' })
    }

    const catalog = await checkoutRouter.helpers.loadCatalogProducts()
    let totals
    try {
      totals = await checkoutRouter.helpers.calculateCheckoutTotals(cart, couponCode, catalog)
    } catch (validationErr) {
      return res.status(400).json({ error: validationErr.message })
    }

    const generatedOrderId =
      orderId && /^[A-Za-z0-9_-]{4,21}$/.test(String(orderId))
        ? String(orderId)
        : `PLS${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 6).toUpperCase()}`.slice(0, 21)

    const baseOrigin = resolvePublicBaseUrl(req)
    const returnUrl = `${baseOrigin}/api/hdfc/return`

    const session = await hdfc.createHdfcSession(
      {
        orderId: generatedOrderId,
        amountInr: totals.amount,
        customer,
        returnUrl,
        description: `Protect Life Sciences Order ${generatedOrderId}`,
      },
      { config: cfg }
    )

    const sessionToken = hdfc.signHdfcSessionToken(
      {
        orderId: session.orderId,
        amountInr: totals.amount,
        subtotal: totals.subtotal,
        discount: totals.discount,
        shipping: totals.shipping,
      },
      cfg.apiKey
    )

    return res.json({
      orderId: session.orderId,
      hdfcOrderId: session.hdfcOrderId,
      status: session.status,
      sessionUrl: session.sessionUrl,
      sessionToken,
      subtotal: totals.subtotal,
      discount: totals.discount,
      shipping: totals.shipping,
      finalAmount: totals.amount,
      mode: cfg.mode,
    })
  } catch (err) {
    console.error('HDFC session creation error:', err)
    return res.status(err?.httpStatus || 500).json({
      error: err?.message || 'Failed to create HDFC SmartGateway payment session.',
    })
  }
})

/**
 * ALL /api/hdfc/return
 * Handles both POST form redirects and GET redirects from HDFC SmartGateway payment page,
 * forwarding browser cleanly via HTTP 303 GET to /checkout?hdfc_order_id=...
 */
router.all('/return', (req, res) => {
  const cfg = hdfc.getHdfcConfig()
  const payload = { ...(req.query || {}), ...(req.body && typeof req.body === 'object' ? req.body : {}) }
  const rawOrderId = payload.order_id || payload.orderId || ''
  const rawStatus = payload.status || ''

  if (cfg.responseKey && payload.signature) {
    const sigOk = hdfc.verifyHdfcCallbackSignature(payload, cfg.responseKey)
    if (!sigOk) {
      console.warn('HDFC return signature mismatch for order:', rawOrderId)
    }
  }

  const targetQs = new URLSearchParams()
  if (rawOrderId) targetQs.set('hdfc_order_id', String(rawOrderId))
  if (rawStatus) targetQs.set('hdfc_status', String(rawStatus))

  return res.redirect(303, `/checkout?${targetQs.toString()}`)
})

/**
 * POST /api/hdfc/verify
 * Authoritatively checks order status server-to-server against HDFC GET /orders/:order_id.
 */
router.post('/verify', async (req, res) => {
  try {
    const rawIp = req.headers['x-forwarded-for'] || req.ip || 'unknown'
    const ip = String(rawIp).split(',')[0].trim() || 'unknown'
    if (!checkoutRouter.helpers.checkRateLimit(ip).allowed) {
      return res.status(429).json({ error: 'Too many requests. Please try again in a moment.' })
    }

    const cfg = hdfc.getHdfcConfig()
    if (!cfg.configured) {
      return res.status(500).json({ error: 'HDFC SmartGateway is not configured on the server.' })
    }

    const { orderId, sessionToken, returnedStatus } = req.body || {}
    if (!orderId) {
      return res.status(400).json({ verified: false, message: 'Missing orderId for verification.' })
    }

    const verifiedTotals = sessionToken
      ? hdfc.verifyHdfcSessionToken(sessionToken, orderId, cfg.apiKey)
      : null

    let statusObj
    try {
      statusObj = await hdfc.fetchHdfcOrderStatus(orderId, { config: cfg })
    } catch (lookupErr) {
      const hint = hdfc.classifyHdfcStatus(returnedStatus)
      // Never trust returnedStatus alone as paid, but if gateway lookup timed out on an immediate
      // cancellation/decline redirect, map cleanly instead of failing with a 500 timeout popup.
      if (
        (lookupErr?.httpStatus === 504 || lookupErr?.code === 'HDFC_TIMEOUT') &&
        returnedStatus &&
        !hint.isPaid &&
        (hint.isCancelled || hint.isFailed)
      ) {
        return res.status(400).json({
          verified: false,
          status: hint.status,
          isPending: false,
          isCancelled: hint.isCancelled,
          isFailed: hint.isFailed,
          orderId,
          message: hint.isCancelled
            ? 'Payment was cancelled before completion.'
            : 'Payment was declined by bank or UPI.',
        })
      }
      throw lookupErr
    }

    if (!statusObj.isPaid) {
      return res.status(400).json({
        verified: false,
        status: statusObj.status,
        isPending: statusObj.isPending,
        isCancelled: statusObj.isCancelled,
        isFailed: statusObj.isFailed,
        orderId: statusObj.orderId,
        paymentId: statusObj.txnId,
        message:
          statusObj.bankErrorMessage ||
          (statusObj.isCancelled
            ? 'Payment was cancelled before completion.'
            : statusObj.isPending
            ? 'Payment confirmation is pending at your bank.'
            : 'Payment was declined by bank or UPI.'),
      })
    }

    if (verifiedTotals && Math.abs(statusObj.amount - verifiedTotals.amountInr) > 1) {
      return res.status(400).json({
        verified: false,
        status: statusObj.status,
        message: 'Paid amount mismatch detected against checkout total.',
      })
    }

    const paidAmountPaise = Math.round(Number(statusObj.amount || 0) * 100)
    const verificationToken = crypto
      .createHmac('sha256', cfg.apiKey)
      .update(`hdfc_verified|${statusObj.orderId}|${statusObj.txnId}|${paidAmountPaise}`)
      .digest('hex')

    return res.json({
      verified: true,
      status: statusObj.status,
      orderId: statusObj.orderId,
      hdfcOrderId: statusObj.hdfcOrderId,
      paymentId: statusObj.txnId,
      amount: statusObj.amount,
      paidAmountPaise,
      paymentMethod: statusObj.paymentMethod,
      paymentMethodType: statusObj.paymentMethodType,
      totals: verifiedTotals,
      verificationToken,
    })
  } catch (err) {
    console.error('HDFC verify error:', err)
    return res.status(err?.httpStatus || 500).json({
      verified: false,
      message: err?.message || 'Failed to verify HDFC payment status.',
    })
  }
})

/**
 * POST /api/hdfc/webhook
 * Receives asynchronous SmartGateway event webhooks, checks Basic Auth + server status.
 */
router.post('/webhook', async (req, res) => {
  try {
    const cfg = hdfc.getHdfcConfig()
    const basicCheck = hdfc.verifyHdfcWebhookBasicAuth(req.headers.authorization, cfg)
    if (!basicCheck.ok) {
      return res.status(401).json({ error: 'Invalid HDFC webhook authentication.' })
    }

    const body = req.body || {}
    const orderId =
      body?.content?.order?.order_id ||
      body?.order_id ||
      body?.content?.order_id ||
      null

    if (!orderId) {
      return res.status(400).json({ error: 'Missing order_id in webhook payload.' })
    }

    const statusObj = cfg.configured
      ? await hdfc.fetchHdfcOrderStatus(orderId, { config: cfg }).catch(() => null)
      : null

    const resolvedStatus = statusObj?.status || body?.content?.order?.status || 'UNKNOWN'
    const resolvedPaymentId = statusObj?.txnId || body?.content?.order?.txn_id || null
    let persisted = false
    if (isServiceAccountConfigured()) {
      persisted = await setFirestoreDoc('paymentWebhooks', `hdfc_${String(orderId).replace(/[^a-zA-Z0-9_-]/g, '')}`, {
        gateway: 'hdfc',
        orderId: String(orderId),
        paymentId: resolvedPaymentId,
        event: String(body.event_name || 'ORDER_STATUS'),
        status: String(resolvedStatus),
        verifiedPaid: Boolean(statusObj?.isPaid),
        amount: Number(statusObj?.amount || 0),
        receivedAt: new Date().toISOString(),
      }).catch(() => false)
    }

    return res.json({
      status: 'ok',
      verified: Boolean(statusObj?.isPaid),
      persisted,
      event: body.event_name || 'ORDER_STATUS',
      orderId,
      hdfcStatus: resolvedStatus,
      paymentId: resolvedPaymentId,
    })
  } catch (err) {
    console.error('HDFC webhook error:', err)
    return res.status(500).json({ error: 'Failed to process HDFC webhook.' })
  }
})

module.exports = router
