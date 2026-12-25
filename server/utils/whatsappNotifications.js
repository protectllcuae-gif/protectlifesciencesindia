const STORE_BASE_URL = 'https://www.protectgummies.com'

const DEFAULT_NOTIFICATION_SETTINGS = {
  orderConfirmedEnabled: true,
  orderShippedEnabled: true,
  refillReminderEnabled: true,
  refillDaysAfterOrder: 25,
  refillWindowMaxDays: 35,
  minCooldownDays: 21,
  quietHoursStartIst: 20.5, // 8:30 PM IST
  quietHoursEndIst: 9.5, // 9:30 AM IST
  templates: {
    orderConfirmed: 'protect_order_confirmed',
    orderShipped: 'protect_order_shipped',
    refillReminder: 'protect_gentle_refill',
  },
}

const RECOMMENDED_META_TEMPLATES = [
  {
    key: 'orderConfirmed',
    name: 'protect_order_confirmed',
    category: 'UTILITY',
    language: 'en',
    purpose: 'Sent once right after a customer places an order.',
    body: 'Hi {{1}}, thank you for choosing Protect Gummies. Your order #{{2}} ({{3}}, total ₹{{4}}) is confirmed. Track anytime at https://www.protectgummies.com/dashboard',
    variables: ['Customer First Name', 'Order Reference', 'Primary Product', 'Total Amount'],
  },
  {
    key: 'orderShipped',
    name: 'protect_order_shipped',
    category: 'UTILITY',
    language: 'en',
    purpose: 'Sent once when Bigship assigns an AWB tracking number.',
    body: 'Hi {{1}}, your Protect Gummies order #{{2}} has been dispatched via {{3}}. Tracking AWB: {{4}}. Track live at https://www.protectgummies.com/dashboard',
    variables: ['Customer First Name', 'Order Reference', 'Courier Name', 'AWB Number'],
  },
  {
    key: 'refillReminder',
    name: 'protect_gentle_refill',
    category: 'MARKETING',
    language: 'en',
    purpose: 'Sent once around Day 25 of a 30-day gummy supply (opt-in only, max 1 per order, 21-day cooldown).',
    body: 'Hi {{1}}, hope you are enjoying your {{2}} from Protect Gummies. You are nearly through your 30-day supply—if you would like a fresh bottle delivered on time, visit https://www.protectgummies.com/shop or reply REORDER. Reply STOP anytime to opt out.',
    variables: ['Customer First Name', 'Product Name'],
  },
]

function normalizeWhatsAppPhone(raw) {
  const digits = String(raw || '').replace(/\D/g, '')
  if (!digits) return ''
  if (digits.length === 10) return `91${digits}`
  if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`
  if (digits.length >= 11 && digits.length <= 15) return digits
  return ''
}

function getIstHourDecimal(now = new Date()) {
  const utcMs = now instanceof Date ? now.getTime() : Number(now)
  const istMs = utcMs + 330 * 60_000
  const ist = new Date(istMs)
  return ist.getUTCHours() + ist.getUTCMinutes() / 60
}

function parseQuietHourToDecimal(value, fallback) {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string') {
    const trimmed = value.trim()
    const hhmm = trimmed.match(/^(\d{1,2}):(\d{2})$/)
    if (hhmm) {
      const h = Number(hhmm[1])
      const m = Number(hhmm[2])
      if (h >= 0 && h <= 24 && m >= 0 && m < 60) return h + m / 60
    }
    const asNum = Number(trimmed)
    if (Number.isFinite(asNum)) return asNum
  }
  return fallback
}

function isWithinQuietHoursIst(now = new Date(), settings = DEFAULT_NOTIFICATION_SETTINGS) {
  const hour = getIstHourDecimal(now)
  const start = parseQuietHourToDecimal(settings?.quietHoursStartIst, DEFAULT_NOTIFICATION_SETTINGS.quietHoursStartIst)
  const end = parseQuietHourToDecimal(settings?.quietHoursEndIst, DEFAULT_NOTIFICATION_SETTINGS.quietHoursEndIst)
  if (start > end) {
    return hour >= start || hour < end
  }
  return hour >= start && hour < end
}

function parseOrderTimestampMs(order) {
  if (!order) return null
  if (typeof order.createdAtMs === 'number' && Number.isFinite(order.createdAtMs)) return order.createdAtMs
  if (order.createdAt?.seconds) return Number(order.createdAt.seconds) * 1000
  if (typeof order.createdAt?.toDate === 'function') return order.createdAt.toDate().getTime()
  const parsed = Date.parse(order.createdAt || order.updatedAt || '')
  return Number.isFinite(parsed) ? parsed : null
}

function getFirstName(order) {
  const raw = String(order?.name || order?.customerName || '').trim()
  if (!raw) return 'there'
  return raw.split(/\s+/)[0].slice(0, 32)
}

function getPrimaryProductName(order) {
  const first = Array.isArray(order?.items) && order.items[0] ? order.items[0] : null
  const name = String(first?.name || 'Protect Gummies').split(' - ')[0].trim()
  return name.slice(0, 60) || 'Protect Gummies'
}

/**
 * Evaluates which orders are eligible for a polite, non-spammy Day-25 refill reminder.
 * Enforces: explicit opt-in, global opt-out list, order status, Day 25-35 window,
 * max 1 reminder per order, and 21-day minimum cooldown per phone number.
 */
function evaluateRefillReminderCandidates(
  orders = [],
  {
    now = new Date(),
    optOutPhones = new Set(),
    lastNotifiedByPhone = new Map(),
    settings = DEFAULT_NOTIFICATION_SETTINGS,
  } = {}
) {
  const nowMs = now instanceof Date ? now.getTime() : Number(now)
  const minDays = Math.max(14, Number(settings.refillDaysAfterOrder) || 25)
  const configuredMax = Number(settings.refillMaxWindowDays ?? settings.refillWindowMaxDays) || 35
  const maxDays = Math.max(minDays + 3, configuredMax)
  const cooldownMs = Math.max(14, Number(settings.minCooldownDays) || 21) * 86_400_000

  const normalizedOptOuts = new Set(
    Array.from(optOutPhones || [])
      .map(normalizeWhatsAppPhone)
      .filter(Boolean)
  )

  const seenPhoneInBatch = new Set()
  const eligible = []
  const skipped = []

  const sorted = [...(Array.isArray(orders) ? orders : [])].sort(
    (a, b) => (parseOrderTimestampMs(b) || 0) - (parseOrderTimestampMs(a) || 0)
  )

  for (const order of sorted) {
    const orderId = String(order?.id || '')
    const phone = normalizeWhatsAppPhone(order?.phone || order?.customerPhone)
    const status = String(order?.status || '').trim().toLowerCase()
    const createdMs = parseOrderTimestampMs(order)

    if (!phone) {
      skipped.push({ orderId, reason: 'missing_phone' })
      continue
    }
    if (order?.whatsappOptIn === false || normalizedOptOuts.has(phone)) {
      skipped.push({ orderId, phone, reason: 'opted_out' })
      continue
    }
    if (status === 'cancelled' || status === 'returned' || status === 'return requested') {
      skipped.push({ orderId, phone, reason: 'inactive_order_status' })
      continue
    }
    if (order?.refillReminderSentAt) {
      skipped.push({ orderId, phone, reason: 'already_reminded_for_order' })
      continue
    }
    if (!createdMs) {
      skipped.push({ orderId, phone, reason: 'missing_order_date' })
      continue
    }

    const ageDays = (nowMs - createdMs) / 86_400_000
    if (ageDays < minDays || ageDays > maxDays) {
      skipped.push({ orderId, phone, reason: 'outside_refill_window', ageDays: Math.floor(ageDays) })
      continue
    }

    const lastSentMs = lastNotifiedByPhone instanceof Map ? lastNotifiedByPhone.get(phone) : lastNotifiedByPhone?.[phone]
    if (lastSentMs && nowMs - Number(lastSentMs) < cooldownMs) {
      skipped.push({ orderId, phone, reason: 'cooldown_active' })
      continue
    }

    if (seenPhoneInBatch.has(phone)) {
      skipped.push({ orderId, phone, reason: 'deduplicated_same_customer' })
      continue
    }

    seenPhoneInBatch.add(phone)
    const firstName = getFirstName(order)
    const productName = getPrimaryProductName(order)
    const previewText =
      `Hi ${firstName}, hope you are enjoying your ${productName} from Protect Gummies. ` +
      `You are nearly through your 30-day supply—if you'd like a fresh bottle delivered on time, visit ${STORE_BASE_URL}/shop or reply REORDER. ` +
      `Reply STOP anytime to opt out.`

    eligible.push({
      orderId,
      phone,
      customerName: order?.name || order?.customerName || 'Customer',
      firstName,
      productName,
      ageDays: Math.floor(ageDays),
      templateName: settings.templates?.refillReminder || DEFAULT_NOTIFICATION_SETTINGS.templates.refillReminder,
      templateParams: [firstName, productName],
      previewText,
    })
  }

  return {
    quietHoursActive: isWithinQuietHoursIst(now, settings),
    eligible,
    skipped,
  }
}

async function sendMetaTemplateMessage({
  to,
  templateName,
  languageCode = 'en',
  bodyParams = [],
  token = (process.env.WHATSAPP_TOKEN || '').trim(),
  phoneNumberId = (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim(),
  fetchImpl = global.fetch,
}) {
  const cleanPhone = normalizeWhatsAppPhone(to)
  if (!cleanPhone) {
    throw new Error('Valid customer WhatsApp phone number is required.')
  }
  if (!token || !phoneNumberId) {
    return {
      sent: false,
      mode: 'dry_run_unconfigured',
      to: cleanPhone,
      templateName,
      bodyParams,
    }
  }

  const payload = {
    messaging_product: 'whatsapp',
    to: cleanPhone,
    type: 'template',
    template: {
      name: String(templateName),
      language: { code: languageCode },
      components:
        bodyParams.length > 0
          ? [
              {
                type: 'body',
                parameters: bodyParams.map((val) => ({
                  type: 'text',
                  text: String(val ?? '').slice(0, 120),
                })),
              },
            ]
          : [],
    },
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 8000)
  try {
    const res = await fetchImpl(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(phoneNumberId)}/messages`,
      {
        method: 'POST',
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      }
    )
    const data = await res.json().catch(() => ({}))
    if (!res.ok) {
      const err = new Error(data?.error?.message || `Meta WhatsApp Template API returned ${res.status}`)
      err.httpStatus = res.status
      err.metaCode = data?.error?.code || null
      throw err
    }
    return {
      sent: true,
      mode: 'live_template',
      to: cleanPhone,
      templateName,
      messageId: data?.messages?.[0]?.id || null,
    }
  } finally {
    clearTimeout(timer)
  }
}

module.exports = {
  DEFAULT_NOTIFICATION_SETTINGS,
  RECOMMENDED_META_TEMPLATES,
  normalizeWhatsAppPhone,
  getIstHourDecimal,
  isWithinQuietHoursIst,
  evaluateRefillReminderCandidates,
  sendMetaTemplateMessage,
  getFirstName,
  getPrimaryProductName,
}
