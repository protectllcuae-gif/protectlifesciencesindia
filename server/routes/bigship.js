const express = require('express')
const bigship = require('../utils/bigshipClient')

const router = express.Router()

function getAllowedAdminEmails() {
  const defaults = [
    'admin@protectgummies.com',
    'protectlifesciences@gmail.com',
    'protectllcuae@gmail.com',
  ]
  const envRaw = `${process.env.VITE_ADMIN_EMAILS || ''},${process.env.VITE_ADMIN_EMAIL || ''}`
  const extra = envRaw
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
  return new Set([...defaults, ...extra])
}

async function verifyAdminRequest(req) {
  const apiKey = process.env.VITE_FIREBASE_API_KEY
  if (!apiKey) {
    return { ok: true, bypassed: true }
  }

  const authHeader = String(req.headers.authorization || '')
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : ''
  if (!token) {
    return { ok: false, status: 401, error: 'Admin sign-in token required.' }
  }

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: token }),
      }
    )
    const data = await res.json().catch(() => ({}))
    const email = String(data?.users?.[0]?.email || '').trim().toLowerCase()
    if (!res.ok || !email) {
      return { ok: false, status: 401, error: 'Invalid or expired admin session.' }
    }
    if (!getAllowedAdminEmails().has(email)) {
      return { ok: false, status: 403, error: 'Account is not authorized for shipping admin actions.' }
    }
    return { ok: true, email }
  } catch {
    return { ok: false, status: 401, error: 'Could not verify admin session.' }
  }
}

function sendBigshipError(res, err) {
  const status = Number(err?.httpStatus) || 500
  console.error('Bigship API error:', status, err?.message || 'Bigship operation failed.')
  return res.status(status >= 400 && status < 600 ? status : 500).json({
    ok: false,
    error: err?.message || 'Bigship operation failed.',
    code: err?.code || null,
    customGlobalOrderId: err?.customGlobalOrderId || null,
    rates: Array.isArray(err?.rates) ? err.rates : null,
  })
}

/**
 * GET /api/bigship/status
 * Reports non-sensitive configuration readiness and live wallet/account status if requested (?live=1).
 */
router.get('/status', async (req, res) => {
  const config = bigship.getBigshipConfig()
  const basePayload = {
    configured: config.configured,
    mode: config.mode,
    hasAccessKey: config.hasAccessKey,
    hasPassword: Boolean(config.password),
    username: config.username ? `${config.username.slice(0, 3)}***` : null,
    sourcePincode: config.sourcePincode,
    warehouseId: config.warehouseId,
  }

  if (!config.configured || req.query.live !== '1') {
    return res.json(basePayload)
  }

  const authCheck = await verifyAdminRequest(req)
  if (!authCheck.ok) {
    return res.status(authCheck.status).json({ error: authCheck.error })
  }

  try {
    const profile = await bigship.getProfile()
    return res.json({
      ...basePayload,
      connected: true,
      outboundEnabled: profile.is_outbound_service_enabled === '1' || profile.is_outbound_service_enabled === true,
      walletBalance: profile.userWallet?.Balance ?? null,
      walletCurrency: profile.userWallet?.kycCurrency || '₹',
    })
  } catch (err) {
    return res.json({
      ...basePayload,
      connected: false,
      connectionError: err?.message || 'Bigship login failed',
    })
  }
})

/**
 * POST /api/bigship/rates
 * Checks pincode serviceability & courier shipping quotes for Checkout or Admin.
 */
router.post('/rates', async (req, res) => {
  try {
    const config = bigship.getBigshipConfig()
    if (!config.configured) {
      return res.json({
        configured: false,
        rates: [],
        message: 'Bigship live rate check awaiting BIGSHIP_PASSWORD.',
      })
    }

    const { destPincode, invoiceValue, isCod, codAmount, items, boxSpec } = req.body || {}
    const pkg = bigship.computeOrderPackageMetrics(items, config, boxSpec)
    const rates = await bigship.calculateRates({
      sourcePincode: config.sourcePincode,
      destPincode,
      invoiceValue,
      isCod: Boolean(isCod),
      codAmount,
      weightKg: pkg.weight,
      box: pkg,
    })

    return res.json({
      configured: true,
      sourcePincode: config.sourcePincode,
      weightKg: pkg.weight,
      rates,
    })
  } catch (err) {
    return sendBigshipError(res, err)
  }
})

/**
 * GET /api/bigship/warehouses
 * Returns saved Bigship pickup warehouses (Admin only).
 */
router.get('/warehouses', async (req, res) => {
  const authCheck = await verifyAdminRequest(req)
  if (!authCheck.ok) return res.status(authCheck.status).json({ error: authCheck.error })

  try {
    const segmentType = String(req.query.segment_type || 'local')
    const data = await bigship.getWarehouseList({ segmentType, perPage: 10 })
    return res.json({ ok: true, ...data })
  } catch (err) {
    return sendBigshipError(res, err)
  }
})

/**
 * POST /api/bigship/warehouses
 * Saves a pickup warehouse in Bigship (Admin only).
 */
router.post('/warehouses', async (req, res) => {
  const authCheck = await verifyAdminRequest(req)
  if (!authCheck.ok) return res.status(authCheck.status).json({ error: authCheck.error })

  try {
    const data = await bigship.saveWarehouse(req.body || {})
    return res.json({ ok: true, data })
  } catch (err) {
    return sendBigshipError(res, err)
  }
})

/**
 * POST /api/bigship/orders/create
 * Creates a Draft B2C order on Bigship and immediately fetches serviceable couriers & freight rates (Admin only).
 */
router.post('/orders/create', async (req, res) => {
  const authCheck = await verifyAdminRequest(req)
  if (!authCheck.ok) return res.status(authCheck.status).json({ error: authCheck.error })

  try {
    const { order, warehouseId, returnWarehouseId, boxSpec } = req.body || {}
    if (!order || typeof order !== 'object') {
      return res.status(400).json({ error: 'Order payload is required.' })
    }
    const resolvedWh = warehouseId || (await bigship.resolvePickupWarehouseId())
    const b2cPayload = bigship.buildDomesticB2cOrderPayload({
      order,
      warehouseId: resolvedWh,
      returnWarehouseId,
      boxSpec,
    })
    const draft = await bigship.createDraftOrder(b2cPayload)
    const rates = await bigship.getOrderCourierRates(draft.customGlobalOrderId)
    return res.json({
      ok: true,
      customGlobalOrderId: draft.customGlobalOrderId,
      warehouseId: resolvedWh,
      rates,
    })
  } catch (err) {
    return sendBigshipError(res, err)
  }
})

/**
 * POST /api/bigship/orders/manifest
 * Manifests a Draft order with the chosen courierId and assigns AWB (Admin only).
 */
router.post('/orders/manifest', async (req, res) => {
  const authCheck = await verifyAdminRequest(req)
  if (!authCheck.ok) return res.status(authCheck.status).json({ error: authCheck.error })

  try {
    const { customGlobalOrderId, courierId, riskTypeId } = req.body || {}
    if (!customGlobalOrderId || !courierId) {
      return res.status(400).json({ error: 'customGlobalOrderId and courierId are required.' })
    }
    // PDF requirement: courier-wise-shipment-cost must precede place-order
    await bigship.getOrderCourierRates(customGlobalOrderId)
    const placed = await bigship.placeOrder({
      masterCustomOrderId: customGlobalOrderId,
      courierId,
      riskTypeId: riskTypeId || bigship.getBigshipConfig().riskTypeId,
    })
    return res.json({ ok: true, customGlobalOrderId, ...placed })
  } catch (err) {
    return sendBigshipError(res, err)
  }
})

/**
 * POST /api/bigship/orders/ship
 * One-click Draft -> Rate -> Manifest -> AWB assignment for an order (Admin only).
 */
router.post('/orders/ship', async (req, res) => {
  const authCheck = await verifyAdminRequest(req)
  if (!authCheck.ok) return res.status(authCheck.status).json({ error: authCheck.error })

  try {
    const { order, warehouseId, courierId, boxSpec } = req.body || {}
    if (!order || typeof order !== 'object') {
      return res.status(400).json({ error: 'Order payload is required.' })
    }
    const result = await bigship.shipOrderOneClick({ order, warehouseId, courierId, boxSpec })
    return res.json({ ok: true, ...result })
  } catch (err) {
    return sendBigshipError(res, err)
  }
})

/**
 * POST /api/bigship/orders/cancel
 * Cancels a Bigship shipment before Rider-Assigned status.
 */
router.post('/orders/cancel', async (req, res) => {
  try {
    const { customGlobalOrderId, isAdminAction, reason } = req.body || {}
    if (isAdminAction) {
      const authCheck = await verifyAdminRequest(req)
      if (!authCheck.ok) return res.status(authCheck.status).json({ error: authCheck.error })
    }
    if (!customGlobalOrderId) {
      return res.status(400).json({ error: 'customGlobalOrderId is required.' })
    }
    const data = await bigship.cancelOrder(customGlobalOrderId, {
      reason: String(reason || 'Customer requested cancellation').trim(),
    })
    return res.json({ ok: true, data })
  } catch (err) {
    return sendBigshipError(res, err)
  }
})

/**
 * GET /api/bigship/orders/track
 * Fetches live shipment tracking checkpoints by ?customGlobalOrderId=... or ?trackingNumber=...
 */
router.get('/orders/track', async (req, res) => {
  try {
    const customGlobalOrderId = String(req.query.customGlobalOrderId || '').trim()
    const trackingNumber = String(req.query.trackingNumber || '').trim()
    const courierId = String(req.query.courierId || '').trim()
    const trackSegment = String(req.query.trackSegment || 'domestic_b2c').trim()
    const data = await bigship.trackOrder({ customGlobalOrderId, trackingNumber, courierId, trackSegment })
    return res.json({ ok: true, tracking: data })
  } catch (err) {
    return sendBigshipError(res, err)
  }
})

/**
 * GET /api/bigship/orders/document
 * Returns official Bigship shipping label / invoice / manifest PDF URL (Admin only).
 */
router.get('/orders/document', async (req, res) => {
  const authCheck = await verifyAdminRequest(req)
  if (!authCheck.ok) return res.status(authCheck.status).json({ error: authCheck.error })

  try {
    const customGlobalOrderId = String(req.query.customGlobalOrderId || '').trim()
    const documentType = String(req.query.documentType || 'label').trim()
    const docData = await bigship.downloadDocument({ customGlobalOrderId, documentType })
    return res.json({ ok: true, ...docData })
  } catch (err) {
    return sendBigshipError(res, err)
  }
})

module.exports = router
