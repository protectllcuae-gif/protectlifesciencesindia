const express = require('express')
const { verifyFirebaseUser, verifyRoleRequest } = require('./bigship')
const { verifyWaitlistWelcomeToken } = require('./waitlist').helpers
const {
  getEmailConfigStatus,
  buildOrderConfirmationEmail,
  buildOrderShippedEmail,
  buildOrderStatusEmail,
  buildEarlyAccessWelcomeEmail,
  sendEmail,
} = require('../utils/emailService')

const emailRateBuckets = new Map()
const welcomeSentEmails = new Map()
const WELCOME_DEDUP_TTL_MS = 24 * 60 * 60_000

function checkEmailRateLimit(ip, limit = 15, windowMs = 60_000) {
  const now = Date.now()
  if (emailRateBuckets.size > 5000) {
    for (const [k, v] of emailRateBuckets.entries()) {
      if (now > v.resetAt) emailRateBuckets.delete(k)
    }
  }
  const entry = emailRateBuckets.get(ip) || { count: 0, resetAt: now + windowMs }
  if (now > entry.resetAt) {
    entry.count = 0
    entry.resetAt = now + windowMs
  }
  entry.count += 1
  emailRateBuckets.set(ip, entry)
  return entry.count <= limit
}

function markAndCheckWelcomeDedup(email) {
  const now = Date.now()
  if (welcomeSentEmails.size > 5000) {
    for (const [k, exp] of welcomeSentEmails.entries()) {
      if (now > exp) welcomeSentEmails.delete(k)
    }
  }
  const existing = welcomeSentEmails.get(email)
  if (existing && now < existing) return true
  welcomeSentEmails.set(email, now + WELCOME_DEDUP_TTL_MS)
  return false
}

function createEmailRouter(deps = {}) {
  const verifyUser = deps.verifyFirebaseUser || verifyFirebaseUser
  const verifyRole = deps.verifyRoleRequest || verifyRoleRequest
  const verifyWaitlistToken = deps.verifyWaitlistWelcomeToken || verifyWaitlistWelcomeToken
  const sendMailImpl = deps.sendEmail || sendEmail
  const getStatusImpl = deps.getEmailConfigStatus || getEmailConfigStatus
  const env = deps.env || process.env

  const router = express.Router()

  router.get('/email/status', (_req, res) => {
    const status = getStatusImpl(env)
    return res.json({ ok: true, configured: Boolean(status?.configured) })
  })

  router.post('/email/notify', async (req, res) => {
    const rawIp = req.headers['x-vercel-forwarded-for'] || req.headers['x-real-ip'] || req.ip || 'unknown'
    const ip = String(rawIp).split(',')[0].trim() || 'unknown'
    if (!checkEmailRateLimit(ip)) {
      return res.status(429).json({ ok: false, error: 'Too many email requests. Please wait a minute.' })
    }

    const { type, order = {}, shipment = {}, lead = {}, to = '', welcomeToken = '' } = req.body || {}
    const cleanType = String(type || '').trim().toLowerCase()

    try {
      if (cleanType === 'early_access_welcome') {
        const recipient = String(lead.email || to || '').trim().toLowerCase()
        if (!recipient || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
          return res.status(400).json({ ok: false, error: 'Valid email address required.' })
        }
        // Prevent unauthenticated spam relay: require server-signed waitlist validation token
        if (!verifyWaitlistToken(recipient, welcomeToken, env)) {
          return res.status(403).json({
            ok: false,
            error: 'Valid waitlist verification token required to send welcome email.',
          })
        }
        if (markAndCheckWelcomeDedup(recipient)) {
          return res.json({ ok: true, sent: false, skipped: true, reason: 'ALREADY_SENT' })
        }
        const tpl = buildEarlyAccessWelcomeEmail(lead)
        const result = await sendMailImpl({ to: recipient, ...tpl }, { env })
        return res.json({ ok: true, ...result })
      }

      if (cleanType === 'order_shipped' || cleanType === 'test_email') {
        const staffAuth = await verifyRole(req, ['super_admin', 'operations'])
        if (!staffAuth.ok) {
          return res.status(staffAuth.status).json({ ok: false, error: staffAuth.error })
        }
        if (cleanType === 'test_email') {
          const recipient = String(to || staffAuth.email || '').trim().toLowerCase()
          const result = await sendMailImpl(
            {
              to: recipient,
              subject: 'Protect Gummies SMTP Test Email',
              html: '<p>Your open-source Nodemailer SMTP email integration is working cleanly!</p>',
              text: 'Your open-source Nodemailer SMTP email integration is working cleanly!',
            },
            { env }
          )
          return res.json({ ok: true, ...result })
        }
        const recipient = String(order.email || order.customerEmail || to || '').trim().toLowerCase()
        const tpl = buildOrderShippedEmail(order, shipment)
        const result = await sendMailImpl({ to: recipient, ...tpl }, { env })
        return res.json({ ok: true, ...result })
      }

      if (
        cleanType === 'order_confirmed' ||
        cleanType === 'order_cancelled' ||
        cleanType === 'order_return_requested'
      ) {
        const auth = await verifyUser(req)
        if (!auth.ok) {
          return res.status(auth.status).json({ ok: false, error: auth.error })
        }
        // Strictly send customer transactional emails ONLY to the authenticated account's email
        const recipient = String(auth.email || '').trim().toLowerCase()
        if (!recipient) {
          return res.status(400).json({ ok: false, error: 'Authenticated account email required.' })
        }
        const tpl =
          cleanType === 'order_confirmed'
            ? buildOrderConfirmationEmail(order)
            : buildOrderStatusEmail(order, cleanType === 'order_cancelled' ? 'cancelled' : 'return')
        const result = await sendMailImpl({ to: recipient, ...tpl }, { env })
        return res.json({ ok: true, ...result })
      }

      return res.status(400).json({ ok: false, error: 'Unsupported email notification type.' })
    } catch (err) {
      console.error('Email notify error:', err?.message || err)
      return res.status(200).json({
        ok: false,
        sent: false,
        error: 'Email delivery failed (non-blocking).',
      })
    }
  })

  return router
}

const defaultRouter = createEmailRouter()
defaultRouter.createEmailRouter = createEmailRouter
module.exports = defaultRouter
