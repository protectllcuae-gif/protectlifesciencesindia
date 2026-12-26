const express = require('express')
const crypto = require('crypto')
const { generateBotReply } = require('../utils/whatsappBot')
const { loadCatalogProducts } = require('../utils/catalogLoader')
const {
  DEFAULT_NOTIFICATION_SETTINGS,
  RECOMMENDED_META_TEMPLATES,
  normalizeWhatsAppPhone,
  isWithinQuietHoursIst,
  evaluateRefillReminderCandidates,
  sendMetaTemplateMessage,
  getFirstName,
  getPrimaryProductName,
} = require('../utils/whatsappNotifications')
const { verifyRoleRequest } = require('./bigship')
const {
  isServiceAccountConfigured,
  getFirestoreDoc,
  setFirestoreDoc,
} = require('../utils/firestoreAdmin')

const router = express.Router()

const rateBuckets = new Map()
const recentMessageIds = new Map()
const runtimeOptOutPhones = new Set()
const DEDUP_TTL_MS = 5 * 60_000
const IGNORED_MESSAGE_TYPES = new Set(['reaction', 'system', 'unsupported', 'ephemeral', 'request_welcome'])

function checkBotRateLimit(ip, limit = 30, windowMs = 60_000) {
  const now = Date.now()
  if (rateBuckets.size > 5000) {
    for (const [key, entry] of rateBuckets.entries()) {
      if (now > entry.resetAt) rateBuckets.delete(key)
    }
  }
  const entry = rateBuckets.get(ip) || { count: 0, resetAt: now + windowMs }
  if (now > entry.resetAt) {
    entry.count = 0
    entry.resetAt = now + windowMs
  }
  entry.count += 1
  rateBuckets.set(ip, entry)
  return entry.count <= limit
}

function isDuplicateWebhookMessage(msgId) {
  if (!msgId) return false
  const now = Date.now()
  if (recentMessageIds.size > 1000) {
    for (const [key, expiresAt] of recentMessageIds.entries()) {
      if (now > expiresAt) recentMessageIds.delete(key)
    }
  }
  const existing = recentMessageIds.get(msgId)
  if (existing && now <= existing) return true
  recentMessageIds.set(msgId, now + DEDUP_TTL_MS)
  return false
}

function timingSafeStringMatch(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8')
  const bufB = Buffer.from(String(b || ''), 'utf8')
  if (bufA.length === 0 || bufA.length !== bufB.length) return false
  return crypto.timingSafeEqual(bufA, bufB)
}

function verifyMetaWebhookSignature(req) {
  const appSecret = (process.env.WHATSAPP_APP_SECRET || '').trim()
  if (!appSecret) {
    return process.env.ALLOW_UNSIGNED_WEBHOOKS === 'true' || process.env.NODE_ENV === 'test'
  }
  const signatureHeader = String(req.get('x-hub-signature-256') || '')
  if (!signatureHeader.startsWith('sha256=')) return false
  const rawBody = req.rawBody || Buffer.from(JSON.stringify(req.body || {}), 'utf8')
  const expected = `sha256=${crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex')}`
  return timingSafeStringMatch(signatureHeader, expected)
}

function extractIncomingWhatsAppMessage(body) {
  const value = body?.entry?.[0]?.changes?.[0]?.value
  const msg = value?.messages?.[0]
  if (!msg) return null
  if (IGNORED_MESSAGE_TYPES.has(msg.type)) return null

  const from = String(msg.from || '').replace(/[^\d]/g, '').trim()
  if (!from) return null

  let text = ''
  if (msg.type === 'text') {
    text = String(msg.text?.body || '').trim()
  } else if (msg.type === 'interactive') {
    text = String(
      msg.interactive?.button_reply?.id ||
      msg.interactive?.button_reply?.title ||
      msg.interactive?.list_reply?.id ||
      msg.interactive?.list_reply?.title ||
      ''
    ).trim()
  } else if (msg.type === 'button') {
    text = String(msg.button?.payload || msg.button?.text || '').trim()
  } else {
    text = '__attachment__'
  }

  return { id: String(msg.id || ''), from, type: msg.type, text }
}

async function sendMetaCloudReply({ to, botResult }) {
  const token = (process.env.WHATSAPP_TOKEN || '').trim()
  const phoneNumberId = (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim()
  if (!token || !phoneNumberId) {
    return { sent: false, mode: 'test_fallback' }
  }

  const buttons = Array.isArray(botResult.buttons) ? botResult.buttons.slice(0, 3) : []
  const payload =
    buttons.length > 0
      ? {
          messaging_product: 'whatsapp',
          to,
          type: 'interactive',
          interactive: {
            type: 'button',
            body: { text: String(botResult.reply || '').slice(0, 1024) },
            action: {
              buttons: buttons.map((b) => ({
                type: 'reply',
                reply: {
                  id: String(b.id).slice(0, 256),
                  title: String(b.title).slice(0, 20),
                },
              })),
            },
          },
        }
      : {
          messaging_product: 'whatsapp',
          to,
          type: 'text',
          text: { body: String(botResult.reply || '').slice(0, 4096) },
        }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 6000)

  try {
    const res = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(phoneNumberId)}/messages`, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    })

    const data = await res.json().catch(() => ({}))
    if (!res.ok) {
      throw new Error(data?.error?.message || `Meta Graph API returned ${res.status}`)
    }
    return { sent: true, mode: 'live', messageId: data?.messages?.[0]?.id || null }
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Reports whether Meta WhatsApp Cloud API credentials are configured (never exposes secrets).
 */
router.get('/whatsapp/status', (_req, res) => {
  const hasToken = Boolean((process.env.WHATSAPP_TOKEN || '').trim())
  const hasPhoneId = Boolean((process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim())
  const hasVerifyToken = Boolean((process.env.WHATSAPP_VERIFY_TOKEN || '').trim())
  const cleanNumber = String(process.env.VITE_WHATSAPP_NUMBER || '917385060011').replace(/\D/g, '')
  const cleanBotNumber = String(process.env.VITE_WHATSAPP_BOT_NUMBER || '917248999735').replace(/\D/g, '')
  res.json({
    configured: hasToken && hasPhoneId,
    webhookConfigured: hasVerifyToken,
    mode: hasToken && hasPhoneId ? 'live' : 'test_fallback',
    whatsappNumber: cleanNumber,
    botNumber: cleanBotNumber,
  })
})

/**
 * Website Smart Concierge endpoint returning structured product recommendations & bot replies.
 */
router.post('/whatsapp/bot-reply', async (req, res) => {
  const clientIp = req.ip || req.socket?.remoteAddress || 'unknown'
  if (!checkBotRateLimit(clientIp)) {
    return res.status(429).json({ error: 'Too many messages. Please wait a moment.' })
  }
  const message = String(req.body?.message || '').slice(0, 500)
  // Always use authoritative server catalog rather than trusting client-supplied product prices/links
  const catalog = await loadCatalogProducts().catch(() => undefined)
  const result = generateBotReply(message, { catalog })
  return res.json(result)
})

/**
 * Meta WhatsApp Cloud API Webhook verification handshake.
 */
router.get('/whatsapp/webhook', (req, res) => {
  const mode = req.query['hub.mode']
  const token = req.query['hub.verify_token']
  const challenge = req.query['hub.challenge']
  const expectedToken = (process.env.WHATSAPP_VERIFY_TOKEN || '').trim()

  if (!expectedToken) {
    return res.status(503).json({
      error: 'WHATSAPP_VERIFY_TOKEN is not configured yet.',
    })
  }

  if (mode === 'subscribe' && timingSafeStringMatch(token, expectedToken)) {
    return res.status(200).send(String(challenge || ''))
  }
  return res.sendStatus(403)
})

/**
 * Meta WhatsApp Cloud API incoming message webhook.
 * Runs in safe test_fallback mode until WHATSAPP_TOKEN & WHATSAPP_PHONE_NUMBER_ID are configured.
 */
router.post('/whatsapp/webhook', async (req, res) => {
  if (!verifyMetaWebhookSignature(req)) {
    return res.status(401).json({ error: 'Invalid webhook signature' })
  }

  const incoming = extractIncomingWhatsAppMessage(req.body)
  if (!incoming) {
    return res.status(200).json({ ok: true, ignored: true })
  }

  if (isDuplicateWebhookMessage(incoming.id)) {
    return res.status(200).json({ ok: true, deduplicated: true })
  }

  const catalog = await loadCatalogProducts()
  const botResult = generateBotReply(incoming.text, { catalog })
  const cleanFrom = normalizeWhatsAppPhone(incoming.from)
  if (cleanFrom && botResult.optOutChange === 'opt_out') {
    runtimeOptOutPhones.add(cleanFrom)
    if (isServiceAccountConfigured()) {
      await setFirestoreDoc('whatsappOptOuts', cleanFrom, {
        phone: cleanFrom,
        optedOut: true,
        updatedAt: new Date().toISOString(),
      }).catch(() => {})
    }
  } else if (cleanFrom && botResult.optOutChange === 'opt_in') {
    runtimeOptOutPhones.delete(cleanFrom)
    if (isServiceAccountConfigured()) {
      await setFirestoreDoc('whatsappOptOuts', cleanFrom, {
        phone: cleanFrom,
        optedOut: false,
        updatedAt: new Date().toISOString(),
      }).catch(() => {})
    }
  }
  try {
    const delivery = await sendMetaCloudReply({ to: incoming.from, botResult })
    return res.status(200).json({
      ok: true,
      mode: delivery.mode,
      sent: delivery.sent,
      to: incoming.from,
      intent: botResult.intent,
      optOutChange: botResult.optOutChange || undefined,
      messageId: delivery.messageId || undefined,
      simulatedReply: delivery.sent ? undefined : botResult.reply,
    })
  } catch (err) {
    console.error('WhatsApp Cloud API delivery error:', err)
    return res.status(200).json({
      ok: false,
      mode: 'error_logged',
      error: err?.message || 'Could not deliver WhatsApp message',
    })
  }
})

/**
 * GET /api/whatsapp/notify/templates
 * Returns recommended Meta-compliant Utility & Marketing WhatsApp templates (RBAC: super_admin, marketing, operations).
 */
router.get('/whatsapp/notify/templates', async (req, res) => {
  const authCheck = await verifyRoleRequest(req, ['super_admin', 'marketing', 'operations'])
  if (!authCheck.ok) {
    return res.status(authCheck.status).json({ error: authCheck.error })
  }
  return res.json({
    ok: true,
    quietHoursActive: isWithinQuietHoursIst(),
    defaults: DEFAULT_NOTIFICATION_SETTINGS,
    templates: RECOMMENDED_META_TEMPLATES,
  })
})

/**
 * POST /api/whatsapp/notify/order-event
 * Sends a single polite transactional WhatsApp template notification for Order Confirmed or Order Shipped (AWB).
 * RBAC: super_admin, operations, marketing. Respects customer whatsappOptIn & STOP opt-out list.
 */
router.post('/whatsapp/notify/order-event', async (req, res) => {
  const authCheck = await verifyRoleRequest(req, ['super_admin', 'operations', 'marketing'])
  if (!authCheck.ok) {
    return res.status(authCheck.status).json({ error: authCheck.error })
  }
  const { eventType, order, templateName, dryRun = false } = req.body || {}
  if (!order || typeof order !== 'object') {
    return res.status(400).json({ ok: false, error: 'Order object is required.' })
  }
  const cleanPhone = normalizeWhatsAppPhone(order.phone || order.customerPhone)
  if (!cleanPhone) {
    return res.status(400).json({ ok: false, error: 'Valid customer phone number is required.' })
  }
  let persistedOptOut = false
  if (isServiceAccountConfigured()) {
    const snap = await getFirestoreDoc('whatsappOptOuts', cleanPhone).catch(() => ({ exists: false }))
    persistedOptOut = Boolean(snap.exists && snap.data?.optedOut === true)
  }
  if (order.whatsappOptIn === false || runtimeOptOutPhones.has(cleanPhone) || persistedOptOut) {
    return res.json({ ok: true, skipped: true, reason: 'customer_opted_out' })
  }

  const firstName = getFirstName(order)
  const orderRef = String(order.id || '').slice(-8).toUpperCase() || 'ORDER'
  const productName = getPrimaryProductName(order)
  let resolvedTemplate = templateName
  let bodyParams = []

  if (eventType === 'order_shipped') {
    resolvedTemplate = resolvedTemplate || DEFAULT_NOTIFICATION_SETTINGS.templates.orderShipped
    bodyParams = [
      firstName,
      orderRef,
      String(order.courierPartner || 'Bigship'),
      String(order.trackingNumber || order.bigshipOrderId || 'Pending'),
    ]
  } else {
    resolvedTemplate = resolvedTemplate || DEFAULT_NOTIFICATION_SETTINGS.templates.orderConfirmed
    bodyParams = [firstName, orderRef, productName, String(Math.round(Number(order.total || 0)))]
  }

  if (dryRun) {
    return res.json({
      ok: true,
      dryRun: true,
      to: cleanPhone,
      templateName: resolvedTemplate,
      bodyParams,
    })
  }

  try {
    const result = await sendMetaTemplateMessage({
      to: cleanPhone,
      templateName: resolvedTemplate,
      bodyParams,
    })
    return res.json({ ok: true, ...result })
  } catch (err) {
    return res.status(err?.httpStatus || 502).json({
      ok: false,
      error: err?.message || 'WhatsApp template send failed. Ensure the template is approved in Meta Business Manager.',
      metaCode: err?.metaCode || null,
    })
  }
})

/**
 * POST /api/whatsapp/notify/refill-reminders
 * Evaluates and optionally sends polite Day-25 refill reminders with quiet-hours, opt-out, and 21-day cooldown guardrails.
 * RBAC: super_admin, marketing.
 */
router.post('/whatsapp/notify/refill-reminders', async (req, res) => {
  const authCheck = await verifyRoleRequest(req, ['super_admin', 'marketing'])
  if (!authCheck.ok) {
    return res.status(authCheck.status).json({ error: authCheck.error })
  }

  const { orders = [], settings = {}, optOutPhones = [], lastNotifiedByPhone = {}, dryRun = true, ignoreQuietHours = false } = req.body || {}
  const mergedSettings = {
    ...DEFAULT_NOTIFICATION_SETTINGS,
    ...settings,
    templates: {
      ...DEFAULT_NOTIFICATION_SETTINGS.templates,
      ...(settings?.templates || {}),
    },
  }
  const combinedOptOuts = new Set([...runtimeOptOutPhones, ...(Array.isArray(optOutPhones) ? optOutPhones : [])])
  const evaluation = evaluateRefillReminderCandidates(orders, {
    optOutPhones: combinedOptOuts,
    lastNotifiedByPhone,
    settings: mergedSettings,
  })

  if (dryRun) {
    return res.json({
      ok: true,
      dryRun: true,
      quietHoursActive: evaluation.quietHoursActive,
      eligibleCount: evaluation.eligible.length,
      skippedCount: evaluation.skipped.length,
      eligible: evaluation.eligible,
      skipped: evaluation.skipped,
    })
  }

  if (evaluation.quietHoursActive && !ignoreQuietHours) {
    return res.status(409).json({
      ok: false,
      quietHoursActive: true,
      error: 'Quiet hours are active (8:30 PM – 9:30 AM IST). Reminders are paused to avoid disturbing customers.',
      eligibleCount: evaluation.eligible.length,
    })
  }

  const results = []
  for (const candidate of evaluation.eligible.slice(0, 25)) {
    try {
      const sent = await sendMetaTemplateMessage({
        to: candidate.phone,
        templateName: candidate.templateName,
        bodyParams: candidate.templateParams,
      })
      results.push({ orderId: candidate.orderId, phone: candidate.phone, ok: true, ...sent })
    } catch (err) {
      results.push({
        orderId: candidate.orderId,
        phone: candidate.phone,
        ok: false,
        error: err?.message || 'Template send failed',
        metaCode: err?.metaCode || null,
      })
    }
  }

  return res.json({
    ok: true,
    dryRun: false,
    attempted: results.length,
    sentCount: results.filter((r) => r.ok && r.sent).length,
    results,
  })
})

module.exports = router
