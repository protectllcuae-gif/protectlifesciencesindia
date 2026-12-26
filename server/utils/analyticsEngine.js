const crypto = require('crypto')

const ALLOWED_META_EVENTS = new Set([
  'PageView',
  'ViewContent',
  'CompleteRegistration',
  'AddToCart',
  'InitiateCheckout',
  'AddPaymentInfo',
  'Purchase',
  'Lead',
  'Search',
])

const BIGSHIP_TO_DELIVERY_STATUS = [
  { match: /rto\s*(delivered|completed)/i, status: 'rto_completed' },
  { match: /rto/i, status: 'rto_initiated' },
  { match: /cancel/i, status: 'cancelled' },
  { match: /out\s*for\s*delivery/i, status: 'out_for_delivery' },
  { match: /delivered/i, status: 'delivered' },
  { match: /in[\s-]*transit|reached|hub/i, status: 'in_transit' },
  { match: /dispatch|manifest|shipped/i, status: 'dispatched' },
  { match: /pickup\s*scheduled|awb\s*assigned|awaiting\s*pickup/i, status: 'pickup_scheduled' },
]

function sha256Normalized(value) {
  const clean = String(value || '').trim().toLowerCase()
  if (!clean) return undefined
  return crypto.createHash('sha256').update(clean).digest('hex')
}

function normalizePhoneForHash(phone) {
  const digits = String(phone || '').replace(/\D/g, '')
  if (!digits) return ''
  if (digits.length === 10) return `91${digits}`
  return digits
}

/**
 * Builds a privacy-safe, deduplicated Meta Conversions API (CAPI) event payload.
 * Hashes PII fields with SHA-256 and uses the exact event_id sent by browser Pixel.
 */
function buildMetaCapiPayload(input = {}, reqMeta = {}) {
  const eventName = String(input.eventName || '').trim()
  if (!ALLOWED_META_EVENTS.has(eventName)) {
    return { ok: false, error: `Unsupported Meta CAPI event: ${eventName || 'empty'}` }
  }

  const eventId = String(input.eventId || '').trim().slice(0, 128)
  if (!eventId) {
    return { ok: false, error: 'eventId is required for Pixel + CAPI deduplication.' }
  }

  const eventTime = Number.isFinite(Number(input.eventTime))
    ? Math.floor(Number(input.eventTime))
    : Math.floor(Date.now() / 1000)

  const user = input.userData || {}
  const userData = {}
  const hashedEmail = sha256Normalized(user.email)
  const hashedPhone = sha256Normalized(normalizePhoneForHash(user.phone))
  const hashedFirstName = sha256Normalized(String(user.name || '').trim().split(/\s+/)[0])
  const hashedExternalId = sha256Normalized(user.userId || user.visitorId)

  if (hashedEmail) userData.em = [hashedEmail]
  if (hashedPhone) userData.ph = [hashedPhone]
  if (hashedFirstName) userData.fn = [hashedFirstName]
  if (hashedExternalId) userData.external_id = [hashedExternalId]
  if (user.fbc && typeof user.fbc === 'string') userData.fbc = user.fbc.slice(0, 200)
  if (user.fbp && typeof user.fbp === 'string') userData.fbp = user.fbp.slice(0, 200)
  if (reqMeta.clientIp) userData.client_ip_address = String(reqMeta.clientIp).slice(0, 64)
  if (reqMeta.userAgent) userData.client_user_agent = String(reqMeta.userAgent).slice(0, 500)

  const rawCustom = input.customData && typeof input.customData === 'object' ? input.customData : {}
  const customData = {}
  if (rawCustom.currency) customData.currency = String(rawCustom.currency).toUpperCase().slice(0, 8)
  if (rawCustom.value !== undefined && Number.isFinite(Number(rawCustom.value))) {
    customData.value = Number(Number(rawCustom.value).toFixed(2))
  }
  if (Array.isArray(rawCustom.content_ids)) {
    customData.content_ids = rawCustom.content_ids.slice(0, 50).map((id) => String(id).slice(0, 100))
  }
  if (rawCustom.content_type) customData.content_type = String(rawCustom.content_type).slice(0, 40)
  if (rawCustom.content_name) customData.content_name = String(rawCustom.content_name).slice(0, 200)
  if (rawCustom.content_category) customData.content_category = String(rawCustom.content_category).slice(0, 120)
  if (rawCustom.num_items !== undefined && Number.isFinite(Number(rawCustom.num_items))) {
    customData.num_items = Math.max(0, Math.floor(Number(rawCustom.num_items)))
  }
  if (rawCustom.order_id) customData.order_id = String(rawCustom.order_id).slice(0, 120)
  if (Array.isArray(rawCustom.contents)) {
    customData.contents = rawCustom.contents.slice(0, 50).map((c) => ({
      id: String(c.id || '').slice(0, 100),
      quantity: Math.max(1, Math.floor(Number(c.quantity) || 1)),
      item_price: Number.isFinite(Number(c.item_price)) ? Number(c.item_price) : 0,
    }))
  }

  const rawSourceUrl = String(input.eventSourceUrl || reqMeta.referer || 'https://www.protectgummies.com').trim().slice(0, 500)
  const eventSourceUrl = /^https:\/\/[a-z0-9.-]+(\/|$)/i.test(rawSourceUrl) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(rawSourceUrl)
    ? rawSourceUrl
    : 'https://www.protectgummies.com'
  const payload = {
    data: [
      {
        event_name: eventName,
        event_time: eventTime,
        event_id: eventId,
        action_source: 'website',
        event_source_url: eventSourceUrl,
        user_data: userData,
        custom_data: customData,
      },
    ],
  }

  // Strictly use server-configured test event code (never trust client-supplied testEventCode)
  const testCode = String(process.env.META_TEST_EVENT_CODE || '').trim()
  if (testCode) {
    payload.test_event_code = testCode.slice(0, 64)
  }

  return { ok: true, eventName, eventId, payload }
}

/**
 * Sends a Meta CAPI event to Graph API v21.0 or returns clean dry_run if token is not yet configured.
 */
async function sendMetaCapiEvent(capiBuild) {
  const pixelId = String(process.env.META_PIXEL_ID || process.env.VITE_META_PIXEL_ID || '1904288587683945').trim()
  const accessToken = String(process.env.META_CAPI_ACCESS_TOKEN || '').trim()
  if (!pixelId || !accessToken) {
    return {
      sent: false,
      mode: 'test_fallback',
      eventId: capiBuild.eventId,
      eventName: capiBuild.eventName,
      reason: 'META_CAPI_ACCESS_TOKEN not configured yet',
    }
  }

  const url = `https://graph.facebook.com/v21.0/${encodeURIComponent(pixelId)}/events?access_token=${encodeURIComponent(accessToken)}`
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 8000)
  try {
    const res = await fetch(url, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(capiBuild.payload),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) {
      const err = new Error(data?.error?.message || `Meta CAPI returned HTTP ${res.status}`)
      err.httpStatus = res.status
      throw err
    }
    return {
      sent: true,
      mode: 'live',
      eventId: capiBuild.eventId,
      eventName: capiBuild.eventName,
      eventsReceived: data?.events_received ?? 1,
      fbtraceId: data?.fbtrace_id || null,
    }
  } finally {
    clearTimeout(timer)
  }
}

function parseTimestampMs(raw) {
  if (!raw) return null
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw
  if (typeof raw?.toDate === 'function') return raw.toDate().getTime()
  if (typeof raw?.seconds === 'number') return raw.seconds * 1000
  const parsed = Date.parse(String(raw))
  return Number.isNaN(parsed) ? null : parsed
}

/**
 * Evaluates active cart & checkout sessions against actual orders to classify:
 * - active_cart
 * - abandoned_cart (no order after 60 min)
 * - abandoned_checkout (no order after 30 min, preserving stage: checkout_started / delivery_completed / payment_failed)
 * - order_placed
 * - order_cancelled
 * Always rechecks the orders database before marking any session abandoned!
 */
function evaluateAbandonedSessions(sessions = [], orders = [], options = {}) {
  const nowMs = options.nowMs || Date.now()
  const cartTimeoutMs = Number(options.cartTimeoutMin || 60) * 60_000
  const checkoutTimeoutMs = Number(options.checkoutTimeoutMin || 30) * 60_000

  const normalizedOrders = (Array.isArray(orders) ? orders : []).map((ord) => ({
    id: ord.id || '',
    status: String(ord.status || 'Pending').toLowerCase(),
    userId: String(ord.userId || '').trim(),
    email: String(ord.email || ord.customerEmail || '').trim().toLowerCase(),
    phone: normalizePhoneForHash(ord.phone || ord.customerPhone),
    sessionId: String(ord.sessionId || '').trim(),
    createdAtMs: parseTimestampMs(ord.createdAt) || parseTimestampMs(ord.updatedAt) || 0,
  }))

  const classified = []
  const summary = {
    active_cart: 0,
    abandoned_cart: 0,
    abandoned_checkout: 0,
    order_placed: 0,
    order_cancelled: 0,
    payment_error_dropoffs: 0,
    delivery_completed_dropoffs: 0,
    followUpEligibleCount: 0,
  }

  for (const session of Array.isArray(sessions) ? sessions : []) {
    const startedAtMs = parseTimestampMs(session.createdAt) || parseTimestampMs(session.updatedAt) || 0
    const lastActivityMs = parseTimestampMs(session.updatedAt) || startedAtMs
    const ageMs = Math.max(0, nowMs - lastActivityMs)

    const sUserId = String(session.userId || '').trim()
    const sEmail = String(session.email || '').trim().toLowerCase()
    const sPhone = normalizePhoneForHash(session.phone)
    const sId = String(session.sessionId || session.id || '').trim()

    // Recheck orders database before classifying as abandoned
    const matchedOrder = normalizedOrders.find((ord) => {
      if (ord.createdAtMs && startedAtMs && ord.createdAtMs < startedAtMs - 5 * 60_000) return false
      if (sId && ord.sessionId && ord.sessionId === sId) return true
      if (session.orderId && ord.id && ord.id === session.orderId) return true
      if (sUserId && ord.userId && ord.userId === sUserId) return true
      if (sEmail && ord.email && ord.email === sEmail) return true
      if (sPhone && ord.phone && ord.phone === sPhone) return true
      return false
    })

    let status = 'active_cart'
    let matchedOrderId = matchedOrder?.id || session.orderId || null

    if (matchedOrder) {
      status = matchedOrder.status === 'cancelled' ? 'order_cancelled' : 'order_placed'
    } else if (session.status === 'order_cancelled') {
      status = 'order_cancelled'
    } else if (session.status === 'order_placed') {
      status = 'order_placed'
    } else {
      const stage = String(session.stage || 'cart').toLowerCase()
      const isCheckoutStage =
        stage === 'checkout_started' ||
        stage === 'delivery_completed' ||
        stage === 'payment_selected' ||
        stage === 'payment_failed'

      if (isCheckoutStage) {
        status = ageMs >= checkoutTimeoutMs ? 'abandoned_checkout' : 'active_cart'
      } else {
        status = ageMs >= cartTimeoutMs ? 'abandoned_cart' : 'active_cart'
      }
    }

    const stage = String(session.stage || 'cart').toLowerCase()
    const hasContact = Boolean(sEmail || sPhone)
    const marketingConsent = session.marketingConsent === true
    const followUpEligible =
      (status === 'abandoned_cart' || status === 'abandoned_checkout') &&
      hasContact &&
      marketingConsent

    summary[status] = (summary[status] || 0) + 1
    if (status === 'abandoned_checkout' && stage === 'payment_failed') {
      summary.payment_error_dropoffs += 1
    }
    if (status === 'abandoned_checkout' && stage === 'delivery_completed') {
      summary.delivery_completed_dropoffs += 1
    }
    if (followUpEligible) {
      summary.followUpEligibleCount += 1
    }

    classified.push({
      sessionId: sId,
      visitorId: session.visitorId || null,
      userId: sUserId || null,
      status,
      stage,
      cartValue: Number(session.cartValue || 0),
      itemCount: Number(session.itemCount || (Array.isArray(session.items) ? session.items.length : 0)),
      items: Array.isArray(session.items) ? session.items : [],
      matchedOrderId,
      inactiveMinutes: Math.floor(ageMs / 60_000),
      marketingConsent,
      followUpEligible,
      paymentErrorCode: session.paymentErrorCode || null,
      utm_source: session.utm_source || null,
      utm_campaign: session.utm_campaign || null,
    })
  }

  return { summary, sessions: classified }
}

/**
 * Separates Order Status, Payment Status, Delivery Status, and COD Remittance Status
 * so COD orders placed are NEVER confused with collected revenue.
 */
function deriveOrderLifecycleStatuses(order = {}, bigshipTrackingStatus = '') {
  const rawOrderStatus = String(order.status || 'Pending').trim().toLowerCase()
  const rawPaymentMethod = String(order.paymentMethod || '').toLowerCase()
  const isCod = rawPaymentMethod.includes('cod') || rawPaymentMethod.includes('whatsapp') || order.paymentStatus === 'cod_pending'

  let deliveryStatus = order.deliveryStatus || 'unshipped'
  if (bigshipTrackingStatus) {
    const matched = BIGSHIP_TO_DELIVERY_STATUS.find((entry) => entry.match.test(bigshipTrackingStatus))
    if (matched) deliveryStatus = matched.status
  } else if (rawOrderStatus === 'delivered') {
    deliveryStatus = 'delivered'
  } else if (rawOrderStatus === 'cancelled') {
    deliveryStatus = 'cancelled'
  } else if (rawOrderStatus === 'returned') {
    deliveryStatus = 'rto_completed'
  } else if (order.trackingNumber && order.bigshipOrderId && !order.bigshipCancelledAt) {
    deliveryStatus = deliveryStatus === 'unshipped' ? 'awb_generated' : deliveryStatus
  } else if (order.bigshipOrderId && !order.bigshipCancelledAt) {
    deliveryStatus = 'shipment_created'
  }

  let paymentStatus = order.paymentStatus || (isCod ? 'cod_pending' : 'paid')
  let codRemittanceStatus = order.codRemittanceStatus || (isCod ? 'pending_delivery' : 'not_applicable')

  if (isCod) {
    if (rawOrderStatus === 'cancelled' || rawOrderStatus === 'returned' || deliveryStatus === 'rto_initiated' || deliveryStatus === 'rto_completed') {
      codRemittanceStatus = 'not_collected_cancelled_rto'
      if (paymentStatus !== 'refunded') paymentStatus = 'cod_not_collected'
    } else if (deliveryStatus === 'delivered' || rawOrderStatus === 'delivered') {
      if (codRemittanceStatus === 'pending_delivery') {
        codRemittanceStatus = 'collected_pending_remittance'
      }
      if (paymentStatus === 'cod_pending') {
        paymentStatus = 'cod_collected'
      }
    }
  } else {
    codRemittanceStatus = 'not_applicable'
    if (rawOrderStatus === 'returned' && order.refundIssuedAt) {
      paymentStatus = 'refunded'
    }
  }

  const collectedRevenue =
    !isCod && paymentStatus === 'paid' && rawOrderStatus !== 'cancelled' && rawOrderStatus !== 'returned'
      ? Number(order.total || 0)
      : isCod && (codRemittanceStatus === 'remitted' || codRemittanceStatus === 'collected_pending_remittance')
      ? Number(order.total || 0)
      : 0

  return {
    isCod,
    orderStatus: rawOrderStatus,
    paymentStatus,
    deliveryStatus,
    codRemittanceStatus,
    collectedRevenue,
    pendingCodAmount: isCod && codRemittanceStatus === 'pending_delivery' ? Number(order.total || 0) : 0,
  }
}

module.exports = {
  ALLOWED_META_EVENTS,
  sha256Normalized,
  buildMetaCapiPayload,
  sendMetaCapiEvent,
  evaluateAbandonedSessions,
  deriveOrderLifecycleStatuses,
}
