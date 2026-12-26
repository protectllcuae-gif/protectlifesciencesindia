const express = require('express')
const bigship = require('../utils/bigshipClient')
const { buildOrderShippedEmail, sendEmailReliably } = require('../utils/emailService')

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

const bigshipRateBuckets = new Map()
function checkBigshipRateLimit(req, limit = 20, windowMs = 60_000) {
  const rawIp = req.headers['x-forwarded-for'] || req.ip || 'unknown'
  const ip = String(rawIp).split(',')[0].trim() || 'unknown'
  const now = Date.now()
  if (bigshipRateBuckets.size > 5000) {
    for (const [k, v] of bigshipRateBuckets.entries()) {
      if (now > v.resetAt) bigshipRateBuckets.delete(k)
    }
  }
  const entry = bigshipRateBuckets.get(ip) || { count: 0, resetAt: now + windowMs }
  if (now > entry.resetAt) {
    entry.count = 0
    entry.resetAt = now + windowMs
  }
  entry.count += 1
  bigshipRateBuckets.set(ip, entry)
  return entry.count <= limit
}

async function verifyFirebaseUser(req) {
  const apiKey = String(process.env.VITE_FIREBASE_API_KEY || process.env.FIREBASE_API_KEY || '').trim()
  if (!apiKey) {
    return { ok: false, status: 503, error: 'Authentication service is not configured.' }
  }

  const authHeader = String(req.headers.authorization || '')
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : ''
  if (!token) {
    return { ok: false, status: 401, error: 'Sign-in authentication token required.' }
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 5000)
  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({ idToken: token }),
      }
    )
    const data = await res.json().catch(() => ({}))
    const user = data?.users?.[0]
    const uid = String(user?.localId || '').trim()
    const email = String(user?.email || '').trim().toLowerCase()
    const emailVerified = user?.emailVerified === true
    if (!res.ok || !uid || user?.disabled === true) {
      return { ok: false, status: 401, error: 'Invalid or expired authentication session.' }
    }
    return {
      ok: true,
      uid,
      email,
      emailVerified,
      token,
      isAdmin: Boolean(emailVerified && email && getAllowedAdminEmails().has(email)),
    }
  } catch {
    return { ok: false, status: 401, error: 'Could not verify authentication session.' }
  } finally {
    clearTimeout(timer)
  }
}

async function lookupStaffRoleFromFirestore(email, uid, token, emailVerified = false) {
  const projectId = String(process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || '').trim()
  if (!projectId || !token) return null

  const headers = { Accept: 'application/json', Authorization: `Bearer ${token}` }

  if (email) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 3500)
    try {
      const endpoint = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/staffRoles/${encodeURIComponent(email)}`
      const res = await fetch(endpoint, { method: 'GET', headers, signal: controller.signal })
      if (res.ok) {
        const docData = await res.json().catch(() => null)
        const active = docData?.fields?.active?.booleanValue !== false
        const role = String(docData?.fields?.role?.stringValue || '').trim().toLowerCase()
        const pinnedUid = String(docData?.fields?.uid?.stringValue || '').trim()
        const identityVerified = Boolean(emailVerified || (pinnedUid && uid && pinnedUid === uid))
        if (active && role && identityVerified) return role
      }
    } catch (err) {
      console.warn('staffRoles lookup failed:', err?.message || err)
    } finally {
      clearTimeout(timer)
    }
  }

  // Legacy admins/{uid} fallback for accounts provisioned via scripts/add-admin.js
  if (uid) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 3500)
    try {
      const endpoint = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/admins/${encodeURIComponent(uid)}`
      const res = await fetch(endpoint, { method: 'GET', headers, signal: controller.signal })
      if (res.ok) {
        const docData = await res.json().catch(() => null)
        const role = String(docData?.fields?.role?.stringValue || '').trim().toLowerCase()
        return role || 'super_admin'
      }
    } catch {
      // ignore legacy fallback errors
    } finally {
      clearTimeout(timer)
    }
  }

  return null
}

async function verifyRoleRequest(req, allowedRoles = ['super_admin', 'operations']) {
  const auth = await verifyFirebaseUser(req)
  if (!auth.ok) return auth
  if (auth.isAdmin) {
    return { ...auth, staffRole: 'super_admin', isStaff: true, isAdmin: true }
  }
  const role = await lookupStaffRoleFromFirestore(auth.email, auth.uid, auth.token, auth.emailVerified)
  if (role && (role === 'super_admin' || allowedRoles.includes(role))) {
    return {
      ...auth,
      staffRole: role,
      isStaff: true,
      isAdmin: role === 'super_admin' || role === 'operations',
    }
  }
  return {
    ok: false,
    status: 403,
    error: `Role permission required (${allowedRoles.join(' / ')}).`,
  }
}

async function verifyAdminRequest(req) {
  return verifyRoleRequest(req, ['super_admin', 'operations'])
}

async function verifyCustomerOwnsBigshipShipment({ uid, token, customGlobalOrderId, trackingNumber }) {
  const projectId = String(process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || '').trim()
  if (!projectId || !uid || !token) return false

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 5000)
  try {
    const endpoint = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents:runQuery`
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'orders' }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'userId' },
              op: 'EQUAL',
              value: { stringValue: uid },
            },
          },
          limit: 50,
        },
      }),
    })
    if (!res.ok) return false
    const rows = await res.json().catch(() => [])
    if (!Array.isArray(rows)) return false
    const targetOrderId = String(customGlobalOrderId || '').trim()
    const targetTracking = String(trackingNumber || '').trim()
    return rows.some((row) => {
      const f = row?.document?.fields
      if (!f) return false
      const bId = String(f.bigshipOrderId?.stringValue || '').trim()
      const tNum = String(f.trackingNumber?.stringValue || f.trackingId?.stringValue || '').trim()
      if (targetOrderId && bId && bId === targetOrderId) return true
      if (targetTracking && tNum && tNum === targetTracking) return true
      return false
    })
  } catch {
    return false
  } finally {
    clearTimeout(timer)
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
  const publicPayload = {
    configured: config.configured,
    hasAccessKey: config.hasAccessKey,
    hasPassword: Boolean(config.password),
  }

  if (req.query.live !== '1') {
    return res.json(publicPayload)
  }

  const authCheck = await verifyAdminRequest(req)
  if (!authCheck.ok) {
    return res.status(authCheck.status).json({ error: authCheck.error })
  }

  const adminPayload = {
    ...publicPayload,
    mode: config.mode,
    username: config.username ? `${config.username.slice(0, 3)}***` : null,
    sourcePincode: config.sourcePincode,
    warehouseId: config.warehouseId,
  }

  if (!config.configured) {
    return res.json(adminPayload)
  }

  try {
    const profile = await bigship.getProfile()
    return res.json({
      ...adminPayload,
      connected: true,
      outboundEnabled: profile.is_outbound_service_enabled === '1' || profile.is_outbound_service_enabled === true,
      walletBalance: profile.userWallet?.Balance ?? null,
      walletCurrency: profile.userWallet?.kycCurrency || '₹',
    })
  } catch (err) {
    return res.json({
      ...adminPayload,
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
  if (!checkBigshipRateLimit(req, 20, 60_000)) {
    return res.status(429).json({ ok: false, error: 'Too many rate checks. Please wait a minute.' })
  }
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
    const { customGlobalOrderId, courierId, riskTypeId, order } = req.body || {}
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
    const manifestRecipient = String(order?.email || order?.customerEmail || '').trim().toLowerCase()
    if (manifestRecipient) {
      const awbNum =
        placed?.awbAssigned ||
        placed?.trackingNumber ||
        placed?.awb ||
        placed?.masterAwb ||
        placed?.referenceNumber ||
        customGlobalOrderId
      const tpl = buildOrderShippedEmail(order, {
        courierName: placed?.courierName || order?.courierPartner,
        trackingNumber: awbNum,
      })
      await sendEmailReliably({ to: manifestRecipient, ...tpl })
    }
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
    const recipient = String(order.email || order.customerEmail || '').trim().toLowerCase()
    if (recipient) {
      const awbNum =
        result?.awbAssigned ||
        result?.trackingNumber ||
        result?.awb ||
        result?.masterAwb ||
        result?.referenceNumber ||
        ''
      const tpl = buildOrderShippedEmail(order, {
        courierName: result?.courierName || result?.courier || order.courierPartner,
        trackingNumber: awbNum,
      })
      await sendEmailReliably({ to: recipient, ...tpl })
    }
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
  if (!checkBigshipRateLimit(req, 10, 60_000)) {
    return res.status(429).json({ ok: false, error: 'Too many cancellation requests. Please wait a minute.' })
  }
  try {
    const { customGlobalOrderId, isAdminAction, reason } = req.body || {}
    if (!customGlobalOrderId) {
      return res.status(400).json({ error: 'customGlobalOrderId is required.' })
    }

    const authCheck = isAdminAction ? await verifyAdminRequest(req) : await verifyFirebaseUser(req)
    if (!authCheck.ok) {
      return res.status(authCheck.status).json({ error: authCheck.error })
    }

    if (!authCheck.isAdmin && !authCheck.isStaff) {
      const ownsOrder = await verifyCustomerOwnsBigshipShipment({
        uid: authCheck.uid,
        token: authCheck.token,
        customGlobalOrderId,
      })
      if (!ownsOrder) {
        return res.status(403).json({ error: 'You are not authorized to cancel this shipment.' })
      }
    }

    const data = await bigship.cancelOrder(customGlobalOrderId, {
      reason: String(reason || 'Customer requested cancellation').trim().slice(0, 200),
    })
    return res.json({ ok: true, data })
  } catch (err) {
    return sendBigshipError(res, err)
  }
})

/**
 * GET /api/bigship/orders/track
 * Fetches live shipment tracking checkpoints (requires verified Admin or owning customer token).
 */
router.get('/orders/track', async (req, res) => {
  if (!checkBigshipRateLimit(req, 20, 60_000)) {
    return res.status(429).json({ ok: false, error: 'Too many tracking requests. Please wait a minute.' })
  }
  try {
    const customGlobalOrderId = String(req.query.customGlobalOrderId || '').trim()
    const trackingNumber = String(req.query.trackingNumber || '').trim()
    const courierId = String(req.query.courierId || '').trim()
    const trackSegment = String(req.query.trackSegment || 'domestic_b2c').trim()

    const authCheck = await verifyFirebaseUser(req)
    if (!authCheck.ok) {
      return res.status(authCheck.status).json({ error: authCheck.error })
    }

    let canTrackAnyOrder = Boolean(authCheck.isAdmin)
    if (!canTrackAnyOrder) {
      const staffRole = await lookupStaffRoleFromFirestore(authCheck.email, authCheck.uid, authCheck.token, authCheck.emailVerified)
      if (staffRole && ['super_admin', 'operations', 'support', 'marketing', 'viewer'].includes(staffRole)) {
        canTrackAnyOrder = true
      }
    }

    if (!canTrackAnyOrder) {
      const ownsOrder = await verifyCustomerOwnsBigshipShipment({
        uid: authCheck.uid,
        token: authCheck.token,
        customGlobalOrderId,
        trackingNumber,
      })
      if (!ownsOrder) {
        return res.status(403).json({ error: 'You are not authorized to track this shipment.' })
      }
    }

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

router.verifyFirebaseUser = verifyFirebaseUser
router.verifyRoleRequest = verifyRoleRequest
router.verifyAdminRequest = verifyAdminRequest

module.exports = router
