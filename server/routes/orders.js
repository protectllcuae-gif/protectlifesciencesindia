const express = require('express')
const crypto = require('crypto')
const { loadCatalogProducts } = require('../utils/catalogLoader')
const { calculateCheckoutTotals, verifyHmacSha256 } = require('./checkout').helpers
const { verifyFirebaseUser } = require('./bigship')
const hdfcClient = require('../utils/hdfcClient')
const {
  isServiceAccountConfigured,
  runFirestoreTransaction,
  serverTimestampMarker,
} = require('../utils/firestoreAdmin')
const {
  buildOrderConfirmationEmail,
  buildOrderStatusEmail,
  sendEmailReliably,
} = require('../utils/emailService')

const router = express.Router()

const DEFAULT_INITIAL_STOCK = 100
const orderRateBuckets = new Map()

function checkOrderRateLimit(ip, limit = 12, windowMs = 60_000) {
  const now = Date.now()
  if (orderRateBuckets.size > 5000) {
    for (const [k, v] of orderRateBuckets.entries()) {
      if (now > v.resetAt) orderRateBuckets.delete(k)
    }
  }
  const entry = orderRateBuckets.get(ip) || { count: 0, resetAt: now + windowMs }
  if (now > entry.resetAt) {
    entry.count = 0
    entry.resetAt = now + windowMs
  }
  entry.count += 1
  orderRateBuckets.set(ip, entry)
  return entry.count <= limit
}

function sanitizeString(value, maxLen = 200) {
  return String(value ?? '').trim().slice(0, maxLen)
}

function sanitizeOrderId(raw) {
  const clean = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 80)
  return clean || `ord_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`
}

function normalizeStockValue(val, fallback = DEFAULT_INITIAL_STOCK) {
  if (val === undefined || val === null || val === '') return fallback
  const n = Number(val)
  return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : fallback
}

function validateDeliveryFields(customer = {}) {
  const name = sanitizeString(customer.name || customer.customerName, 120)
  const email = sanitizeString(customer.email || customer.customerEmail, 254).toLowerCase()
  const phone = sanitizeString(customer.phone || customer.customerPhone, 30)
  const address = sanitizeString(customer.address, 300)
  const city = sanitizeString(customer.city, 100)
  const state = sanitizeString(customer.state || 'Maharashtra', 100)
  const pincode = sanitizeString(customer.pincode, 12)

  if (name.length < 2) return { ok: false, error: 'Please enter a valid full name.' }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: 'Please enter a valid email address.' }
  }
  const phoneDigits = phone.replace(/\D/g, '')
  if (phoneDigits.length < 10 || phoneDigits.length > 15) {
    return { ok: false, error: 'Please enter a valid 10-digit mobile number.' }
  }
  if (address.length < 5) return { ok: false, error: 'Please enter a complete delivery address.' }
  if (city.length < 2) return { ok: false, error: 'Please enter your delivery city.' }
  if (!/^[1-9][0-9]{5}$/.test(pincode)) {
    return { ok: false, error: 'Please enter a valid 6-digit Indian pincode.' }
  }
  return {
    ok: true,
    customer: { name, email, phone, address, city, state, pincode },
  }
}

function verifyPaidOrderToken(payment = {}, expectedAmountPaise = null, env = process.env) {
  const method = String(payment.paymentMethod || '').trim()
  const verificationToken = String(payment.verificationToken || '').trim()
  if (!verificationToken) {
    return { ok: false, error: 'Server payment verification token is required for prepaid orders.' }
  }
  const targetPaise = Math.round(Number(expectedAmountPaise))
  if (!Number.isFinite(targetPaise) || targetPaise <= 0) {
    return { ok: false, error: 'Invalid expected order total for payment verification.' }
  }

  // Allow up to ₹1 (100 paise) rounding tolerance between gateway amount and server total
  const candidatePaiseValues = [targetPaise]
  const declaredPaise = Math.round(Number(payment.paidAmountPaise || Number(payment.paidAmount || 0) * 100))
  if (Number.isFinite(declaredPaise) && declaredPaise > 0 && Math.abs(declaredPaise - targetPaise) <= 100 && declaredPaise !== targetPaise) {
    candidatePaiseValues.push(declaredPaise)
  }

  if (method.startsWith('HDFC')) {
    const hdfcOrderId = String(payment.hdfcOrderId || '').trim()
    const paymentId = String(payment.paymentId || '').trim()
    const cfg = hdfcClient.getHdfcConfig(env)
    if (!cfg.apiKey || !hdfcOrderId || !paymentId) {
      return { ok: false, error: 'Invalid HDFC payment verification parameters.' }
    }
    const valid = candidatePaiseValues.some((paise) =>
      verifyHmacSha256(
        `hdfc_verified|${hdfcOrderId}|${paymentId}|${paise}`,
        verificationToken,
        cfg.apiKey
      )
    )
    return valid
      ? { ok: true, gateway: 'hdfc' }
      : { ok: false, code: 'PAYMENT_AMOUNT_MISMATCH', error: 'Invalid HDFC payment signature or amount mismatch.' }
  }

  if (method === 'Razorpay') {
    const rpOrderId = String(payment.razorpayOrderId || '').trim()
    const paymentId = String(payment.paymentId || '').trim()
    const keySecret = String(env.RAZORPAY_KEY_SECRET || '').trim()
    if (!keySecret || !rpOrderId || !paymentId) {
      return { ok: false, error: 'Invalid Razorpay payment verification parameters.' }
    }
    const valid = candidatePaiseValues.some((paise) =>
      verifyHmacSha256(
        `verified|${rpOrderId}|${paymentId}|${paise}`,
        verificationToken,
        keySecret
      )
    )
    return valid
      ? { ok: true, gateway: 'razorpay' }
      : { ok: false, code: 'PAYMENT_AMOUNT_MISMATCH', error: 'Invalid Razorpay payment signature or amount mismatch.' }
  }

  return { ok: false, error: 'Unsupported prepaid payment method.' }
}

function extractAttribution(body = {}) {
  const allowed = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid', 'gclid']
  const out = {}
  for (const key of allowed) {
    const val = sanitizeString(body[key], 120)
    if (val) out[key] = val
  }
  return out
}

function buildAuthoritativeOrderItems(cart = [], catalog = []) {
  const normalizedItems = []
  const quantitiesByDocId = new Map()

  for (const raw of cart) {
    const qty = Number(raw?.quantity)
    if (!Number.isInteger(qty) || qty <= 0 || qty > 20) {
      throw new Error('Each item quantity must be between 1 and 20.')
    }
    const match = catalog.find(
      (p) => p.id === raw?.id || p.slug === raw?.slug || p.id === raw?.productId
    )
    if (!match) {
      throw new Error(`Unknown product SKU: ${raw?.slug || raw?.id || 'invalid'}`)
    }
    normalizedItems.push({
      id: match.id,
      productId: match.id,
      slug: match.slug,
      name: match.name,
      category: match.category || '',
      price: Number(match.price),
      quantity: qty,
      image_url: sanitizeString(raw?.image_url || raw?.image || '', 300),
    })
    quantitiesByDocId.set(match.id, (quantitiesByDocId.get(match.id) || 0) + qty)
  }

  return { normalizedItems, quantitiesByDocId }
}

function createOrdersRouter(deps = {}) {
  const verifyUser = deps.verifyFirebaseUser || verifyFirebaseUser
  const loadCatalog = deps.loadCatalogProducts || loadCatalogProducts
  const calcTotals = deps.calculateCheckoutTotals || calculateCheckoutTotals
  const runTx = deps.runFirestoreTransaction || runFirestoreTransaction
  const isConfigured = deps.isServiceAccountConfigured || isServiceAccountConfigured
  const env = deps.env || process.env

  const ordersRouter = express.Router()

  ordersRouter.get('/orders/status', (_req, res) => {
    res.json({
      ok: true,
      serverOrderEnforcementConfigured: Boolean(isConfigured(env)),
    })
  })

  ordersRouter.post('/orders/create', async (req, res) => {
    const rawIp = req.headers['x-forwarded-for'] || req.ip || 'unknown'
    const ip = String(rawIp).split(',')[0].trim() || 'unknown'
    if (!checkOrderRateLimit(ip)) {
      return res.status(429).json({ ok: false, code: 'RATE_LIMITED', error: 'Too many order attempts. Please wait a minute.' })
    }

    const auth = await verifyUser(req)
    if (!auth.ok) {
      return res.status(auth.status).json({ ok: false, code: 'AUTH_REQUIRED', error: auth.error })
    }

    if (!isConfigured(env)) {
      return res.status(503).json({
        ok: false,
        code: 'SERVER_ADMIN_UNCONFIGURED',
        error: 'Server-side Firestore Admin credentials are not configured yet.',
      })
    }

    const body = req.body || {}
    const deliveryCheck = validateDeliveryFields(body)
    if (!deliveryCheck.ok) {
      return res.status(400).json({ ok: false, code: 'INVALID_DELIVERY', error: deliveryCheck.error })
    }

    const rawCart = Array.isArray(body.items) ? body.items : Array.isArray(body.cart) ? body.cart : []
    if (rawCart.length === 0 || rawCart.length > 50) {
      return res.status(400).json({ ok: false, code: 'EMPTY_CART', error: 'Cart must contain between 1 and 50 items.' })
    }

    const requestedPaid = String(body.paymentStatus || '').toLowerCase() === 'paid'

    let catalog
    let totals
    let itemResolution
    try {
      catalog = await loadCatalog({ bypassCache: true })
      itemResolution = buildAuthoritativeOrderItems(rawCart, catalog)
      totals = await calcTotals(itemResolution.normalizedItems, body.couponCode || null, catalog)
    } catch (err) {
      return res.status(400).json({ ok: false, code: 'INVALID_CART', error: err?.message || 'Invalid order items.' })
    }

    if (requestedPaid) {
      const expectedPaise = Math.round(Number(totals.amount) * 100)
      const tokenCheck = verifyPaidOrderToken(body, expectedPaise, env)
      if (!tokenCheck.ok) {
        return res.status(403).json({
          ok: false,
          code: tokenCheck.code || 'INVALID_PAYMENT_TOKEN',
          error: tokenCheck.error,
        })
      }
    }

    const orderDocId = sanitizeOrderId(
      requestedPaid ? body.paymentId || body.orderDocId : body.orderDocId
    )
    const nowMarker = serverTimestampMarker()
    const c = deliveryCheck.customer

    const authoritativeOrder = {
      userId: auth.uid,
      name: c.name,
      email: c.email,
      phone: c.phone,
      customerName: c.name,
      customerEmail: c.email,
      customerPhone: c.phone,
      address: c.address,
      city: c.city,
      state: c.state,
      pincode: c.pincode,
      items: itemResolution.normalizedItems,
      subtotal: totals.subtotal,
      shipping: totals.shipping,
      discount: totals.discount,
      couponCode: body.couponCode ? sanitizeString(body.couponCode, 64).toUpperCase() : null,
      total: totals.amount,
      status: requestedPaid ? 'Processing' : 'Pending',
      paymentStatus: requestedPaid ? 'paid' : 'cod_pending',
      paymentMethod: requestedPaid
        ? sanitizeString(body.paymentMethod, 80) || 'Online Payment'
        : 'WhatsApp / COD',
      deliveryStatus: 'unshipped',
      codRemittanceStatus: requestedPaid ? 'not_applicable' : 'pending_delivery',
      whatsappOptIn: Boolean(body.whatsappOptIn),
      sessionId: sanitizeString(body.sessionId, 120) || null,
      ...(requestedPaid && body.paymentId ? { paymentId: sanitizeString(body.paymentId, 120) } : {}),
      ...(requestedPaid && body.razorpayOrderId ? { razorpayOrderId: sanitizeString(body.razorpayOrderId, 120) } : {}),
      ...(requestedPaid && body.hdfcOrderId ? { hdfcOrderId: sanitizeString(body.hdfcOrderId, 120) } : {}),
      ...extractAttribution(body),
      stockRestored: false,
      createdByServer: true,
      createdAt: nowMarker,
      updatedAt: nowMarker,
    }

    try {
      const txResult = await runTx(async (tx) => {
        const existing = await tx.get('orders', orderDocId)
        if (existing.exists) {
          if (existing.data?.userId && existing.data.userId !== auth.uid) {
            const err = new Error('Order ID conflict.')
            err.code = 'ORDER_ID_CONFLICT'
            err.httpStatus = 409
            throw err
          }
          return {
            orderId: orderDocId,
            alreadyExists: true,
            stockDeducted: Boolean(existing.data?.stockDeducted),
            totals: {
              subtotal: existing.data?.subtotal ?? totals.subtotal,
              shipping: existing.data?.shipping ?? totals.shipping,
              discount: existing.data?.discount ?? totals.discount,
              total: existing.data?.total ?? totals.amount,
            },
          }
        }

        const snapshots = []
        for (const [productId, qty] of itemResolution.quantitiesByDocId.entries()) {
          const snap = await tx.get('products', productId)
          if (snap.exists) {
            snapshots.push({ productId, qty, data: snap.data || {} })
          }
        }

        if (!requestedPaid) {
          for (const { productId, qty, data } of snapshots) {
            const available = normalizeStockValue(data.stock, DEFAULT_INITIAL_STOCK)
            if (available < qty) {
              const err = new Error(
                available <= 0
                  ? `${data.name || productId} is currently out of stock.`
                  : `${data.name || productId} only has ${available} unit(s) left in stock (requested ${qty}).`
              )
              err.code = 'INSUFFICIENT_STOCK'
              err.httpStatus = 409
              err.insufficient = [{ id: productId, name: data.name || productId, requested: qty, available }]
              throw err
            }
          }
        }

        let updatedCount = 0
        for (const { productId, qty, data } of snapshots) {
          const current = normalizeStockValue(data.stock, DEFAULT_INITIAL_STOCK)
          const nextStock = Math.max(0, current - qty)
          tx.update('products', productId, { stock: nextStock, updatedAt: nowMarker })
          updatedCount += 1
        }

        // Atomically increment coupon usedCount when a Firestore coupon discount was applied
        if (authoritativeOrder.couponCode && totals.discount > 0) {
          const couponSnap = await tx.get('coupons', authoritativeOrder.couponCode)
          if (couponSnap.exists && couponSnap.data) {
            const maxUses = Number(couponSnap.data.maxUses || 0)
            const usedCount = Number(couponSnap.data.usedCount || 0)
            if (maxUses > 0 && usedCount >= maxUses) {
              const err = new Error('This coupon has reached its maximum usage limit.')
              err.code = 'COUPON_EXHAUSTED'
              err.httpStatus = 409
              throw err
            }
            tx.update('coupons', authoritativeOrder.couponCode, {
              usedCount: usedCount + 1,
              updatedAt: nowMarker,
            })
          }
        }

        tx.set('orders', orderDocId, {
          ...authoritativeOrder,
          stockDeducted: updatedCount > 0,
        }, { mustNotExist: true })

        if (updatedCount > 0) {
          tx.set('metadata', 'catalog', { lastUpdated: Date.now() })
        }

        return {
          orderId: orderDocId,
          alreadyExists: false,
          stockDeducted: updatedCount > 0,
          totals: {
            subtotal: totals.subtotal,
            shipping: totals.shipping,
            discount: totals.discount,
            total: totals.amount,
          },
        }
      })

      const confirmRecipient = String(auth.email || c.email || '').trim().toLowerCase()
      if (!txResult.alreadyExists && confirmRecipient) {
        const tpl = buildOrderConfirmationEmail({ ...authoritativeOrder, orderId: txResult.orderId })
        await sendEmailReliably({ to: confirmRecipient, ...tpl }, { env })
      }

      return res.status(200).json({ ok: true, ...txResult })
    } catch (err) {
      const status = err?.httpStatus || 500
      return res.status(status).json({
        ok: false,
        code: err?.code || 'ORDER_CREATE_FAILED',
        error: status >= 500 ? 'Unable to place order right now.' : err?.message || 'Unable to place order right now.',
        ...(err?.insufficient ? { insufficient: err.insufficient } : {}),
      })
    }
  })

  ordersRouter.post('/orders/:orderId/cancel', async (req, res) => {
    const rawIp = req.headers['x-vercel-forwarded-for'] || req.headers['x-real-ip'] || req.ip || 'unknown'
    const ip = String(rawIp).split(',')[0].trim() || 'unknown'
    if (!checkOrderRateLimit(`cancel:${ip}`, 10, 60_000)) {
      return res.status(429).json({ ok: false, code: 'RATE_LIMITED', error: 'Too many cancellation requests. Please wait a minute.' })
    }
    const auth = await verifyUser(req)
    if (!auth.ok) {
      return res.status(auth.status).json({ ok: false, code: 'AUTH_REQUIRED', error: auth.error })
    }
    if (!isConfigured(env)) {
      return res.status(503).json({
        ok: false,
        code: 'SERVER_ADMIN_UNCONFIGURED',
        error: 'Server-side Firestore Admin credentials are not configured yet.',
      })
    }

    const orderId = sanitizeString(req.params.orderId, 120)
    const reason = sanitizeString(req.body?.reason, 500)
    if (!orderId || !reason) {
      return res.status(400).json({ ok: false, error: 'Order ID and cancellation reason are required.' })
    }

    const nowMarker = serverTimestampMarker()
    try {
      const result = await runTx(async (tx) => {
        const snap = await tx.get('orders', orderId)
        if (!snap.exists || !snap.data) {
          const err = new Error('Order not found.')
          err.httpStatus = 404
          throw err
        }
        const order = snap.data
        if (order.userId !== auth.uid) {
          const err = new Error('You do not have permission to cancel this order.')
          err.httpStatus = 403
          throw err
        }
        const currStatus = String(order.status || '').trim().toLowerCase()
        if (currStatus !== 'pending' && currStatus !== 'processing') {
          const err = new Error('This order can no longer be cancelled directly because it is already shipped or completed.')
          err.httpStatus = 409
          throw err
        }

        const shouldRestock = order.stockDeducted !== false && !order.stockRestored
        let restocked = false
        if (shouldRestock && Array.isArray(order.items)) {
          const qtyById = new Map()
          for (const item of order.items) {
            const pid = item?.productId || item?.id
            const q = Math.max(1, Math.floor(Number(item?.quantity) || 1))
            if (pid) qtyById.set(pid, (qtyById.get(pid) || 0) + q)
          }
          for (const [pid, q] of qtyById.entries()) {
            const pSnap = await tx.get('products', pid)
            if (pSnap.exists) {
              const current = normalizeStockValue(pSnap.data?.stock, DEFAULT_INITIAL_STOCK)
              tx.update('products', pid, { stock: current + q, updatedAt: nowMarker })
              restocked = true
            }
          }
        }

        const isCodOrder =
          /cod|whatsapp/i.test(String(order.paymentMethod || '')) ||
          String(order.paymentStatus || '').toLowerCase() === 'cod_pending'
        const isPrepaidOrder = String(order.paymentStatus || '').toLowerCase() === 'paid'

        tx.update('orders', orderId, {
          status: 'Cancelled',
          deliveryStatus: 'cancelled',
          paymentStatus: isCodOrder ? 'cod_not_collected' : order.paymentStatus || 'paid',
          codRemittanceStatus: isCodOrder ? 'not_collected_cancelled_rto' : 'not_applicable',
          ...(isPrepaidOrder ? { refundStatus: 'refund_pending' } : {}),
          cancelReason: reason,
          cancelledBy: 'customer',
          cancelledAt: nowMarker,
          stockRestored: Boolean(order.stockRestored || restocked),
          updatedAt: nowMarker,
        })

        if (restocked) {
          tx.set('metadata', 'catalog', { lastUpdated: Date.now() })
        }

        return {
          status: 'Cancelled',
          stockRestored: Boolean(order.stockRestored || restocked),
          notifyEmail: auth.email || order.email || order.customerEmail || '',
          notifyName: order.name || order.customerName || '',
        }
      })

      if (result.notifyEmail) {
        const tpl = buildOrderStatusEmail(
          { id: orderId, name: result.notifyName, cancelReason: reason },
          'cancelled'
        )
        await sendEmailReliably({ to: result.notifyEmail, ...tpl }, { env })
      }

      return res.json({ ok: true, status: result.status, stockRestored: result.stockRestored })
    } catch (err) {
      const status = err?.httpStatus || 500
      return res.status(status).json({
        ok: false,
        error: status >= 500 ? 'Unable to cancel order.' : err?.message || 'Unable to cancel order.',
      })
    }
  })

  ordersRouter.post('/orders/:orderId/return', async (req, res) => {
    const rawIp = req.headers['x-vercel-forwarded-for'] || req.headers['x-real-ip'] || req.ip || 'unknown'
    const ip = String(rawIp).split(',')[0].trim() || 'unknown'
    if (!checkOrderRateLimit(`return:${ip}`, 10, 60_000)) {
      return res.status(429).json({ ok: false, code: 'RATE_LIMITED', error: 'Too many return requests. Please wait a minute.' })
    }
    const auth = await verifyUser(req)
    if (!auth.ok) {
      return res.status(auth.status).json({ ok: false, code: 'AUTH_REQUIRED', error: auth.error })
    }
    if (!isConfigured(env)) {
      return res.status(503).json({
        ok: false,
        code: 'SERVER_ADMIN_UNCONFIGURED',
        error: 'Server-side Firestore Admin credentials are not configured yet.',
      })
    }

    const orderId = sanitizeString(req.params.orderId, 120)
    const reason = sanitizeString(req.body?.reason, 500)
    if (!orderId || !reason) {
      return res.status(400).json({ ok: false, error: 'Order ID and return reason are required.' })
    }

    const nowMarker = serverTimestampMarker()
    try {
      const returnMeta = await runTx(async (tx) => {
        const snap = await tx.get('orders', orderId)
        if (!snap.exists || !snap.data) {
          const err = new Error('Order not found.')
          err.httpStatus = 404
          throw err
        }
        const order = snap.data
        if (order.userId !== auth.uid) {
          const err = new Error('You do not have permission to request a return for this order.')
          err.httpStatus = 403
          throw err
        }
        if (String(order.status || '').trim().toLowerCase() !== 'delivered') {
          const err = new Error('Return requests can only be submitted after the order is marked Delivered.')
          err.httpStatus = 409
          throw err
        }

        tx.update('orders', orderId, {
          status: 'Return Requested',
          returnReason: reason,
          returnRequestedAt: nowMarker,
          updatedAt: nowMarker,
        })
        return {
          notifyEmail: auth.email || order.email || order.customerEmail || '',
          notifyName: order.name || order.customerName || '',
        }
      })

      if (returnMeta?.notifyEmail) {
        const tpl = buildOrderStatusEmail(
          { id: orderId, name: returnMeta.notifyName, returnReason: reason },
          'return'
        )
        await sendEmailReliably({ to: returnMeta.notifyEmail, ...tpl }, { env })
      }

      return res.json({ ok: true, status: 'Return Requested' })
    } catch (err) {
      const status = err?.httpStatus || 500
      return res.status(status).json({
        ok: false,
        error: status >= 500 ? 'Unable to submit return request.' : err?.message || 'Unable to submit return request.',
      })
    }
  })

  return ordersRouter
}

const defaultRouter = createOrdersRouter()
defaultRouter.createOrdersRouter = createOrdersRouter
defaultRouter.verifyPaidOrderToken = verifyPaidOrderToken
defaultRouter.validateDeliveryFields = validateDeliveryFields

module.exports = defaultRouter
