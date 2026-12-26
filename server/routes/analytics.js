const express = require('express')
const {
  buildMetaCapiPayload,
  sendMetaCapiEvent,
  evaluateAbandonedSessions,
  deriveOrderLifecycleStatuses,
} = require('../utils/analyticsEngine')
const { verifyFirebaseUser, verifyRoleRequest } = require('./bigship')

const router = express.Router()
const capiRateBuckets = new Map()

function checkCapiRateLimit(ip, limit = 60, windowMs = 60_000) {
  const now = Date.now()
  if (capiRateBuckets.size > 5000) {
    for (const [k, v] of capiRateBuckets.entries()) {
      if (now > v.resetAt) capiRateBuckets.delete(k)
    }
  }
  const entry = capiRateBuckets.get(ip) || { count: 0, resetAt: now + windowMs }
  if (now > entry.resetAt) {
    entry.count = 0
    entry.resetAt = now + windowMs
  }
  entry.count += 1
  capiRateBuckets.set(ip, entry)
  return entry.count <= limit
}

/**
 * GET /api/analytics/status
 * Reports non-secret analytics configuration status (GA4/GTM/Meta CAPI).
 */
router.get('/analytics/status', (_req, res) => {
  const pixelId = String(process.env.META_PIXEL_ID || process.env.VITE_META_PIXEL_ID || '1904288587683945').trim()
  const hasCapiToken = Boolean(String(process.env.META_CAPI_ACCESS_TOKEN || '').trim())
  const hasTestCode = Boolean(String(process.env.META_TEST_EVENT_CODE || '').trim())
  res.json({
    ok: true,
    metaPixelConfigured: Boolean(pixelId),
    metaCapiConfigured: Boolean(pixelId && hasCapiToken),
    metaTestMode: hasTestCode,
    ga4Configured: Boolean(String(process.env.VITE_GA4_MEASUREMENT_ID || '').trim()),
    gtmConfigured: Boolean(String(process.env.VITE_GTM_ID || '').trim()),
  })
})

/**
 * POST /api/analytics/meta-capi
 * Server-side Meta Conversions API relay with SHA-256 PII hashing & exact event_id deduplication.
 */
router.post('/analytics/meta-capi', async (req, res) => {
  const rawIp = req.headers['x-vercel-forwarded-for'] || req.headers['x-real-ip'] || req.ip || ''
  const clientIp = String(rawIp).split(',')[0].trim() || 'unknown'
  if (!checkCapiRateLimit(clientIp)) {
    return res.status(429).json({ ok: false, error: 'Too many analytics events.' })
  }

  // Require an authenticated Firebase user before relaying Purchase events to Meta CAPI (prevents ROAS poisoning)
  if (String(req.body?.eventName || '').trim() === 'Purchase') {
    const auth = await verifyFirebaseUser(req)
    if (!auth.ok) {
      return res.status(401).json({ ok: false, error: 'Authenticated session required for Purchase analytics.' })
    }
  }

  const built = buildMetaCapiPayload(req.body || {}, {
    clientIp,
    userAgent: req.get('user-agent') || '',
    referer: req.get('referer') || '',
  })
  if (!built.ok) {
    return res.status(400).json({ ok: false, error: built.error })
  }

  try {
    const delivery = await sendMetaCapiEvent(built)
    return res.status(200).json({ ok: true, ...delivery })
  } catch (err) {
    console.error('Meta CAPI delivery error:', err?.message || err)
    return res.status(200).json({
      ok: false,
      mode: 'error_logged',
      eventId: built.eventId,
      error: err?.message || 'Meta CAPI relay failed',
    })
  }
})

/**
 * POST /api/analytics/abandoned-check
 * RBAC-protected abandonment classifier (60m cart, 30m checkout) that rechecks orders first.
 */
router.post('/analytics/abandoned-check', async (req, res) => {
  const authCheck = await verifyRoleRequest(req, ['super_admin', 'marketing', 'operations', 'viewer'])
  if (!authCheck.ok) {
    return res.status(authCheck.status).json({ error: authCheck.error })
  }
  const { sessions = [], orders = [], cartTimeoutMin = 60, checkoutTimeoutMin = 30 } = req.body || {}
  const result = evaluateAbandonedSessions(sessions, orders, {
    cartTimeoutMin,
    checkoutTimeoutMin,
  })
  return res.json({ ok: true, ...result })
})

/**
 * POST /api/analytics/order-lifecycle
 * RBAC-protected helper returning split order, payment, delivery & COD remittance status.
 */
router.post('/analytics/order-lifecycle', async (req, res) => {
  const authCheck = await verifyRoleRequest(req, ['super_admin', 'operations', 'marketing', 'support', 'viewer'])
  if (!authCheck.ok) {
    return res.status(authCheck.status).json({ error: authCheck.error })
  }
  const { order = {}, bigshipTrackingStatus = '' } = req.body || {}
  return res.json({ ok: true, lifecycle: deriveOrderLifecycleStatuses(order, bigshipTrackingStatus) })
})

module.exports = router
