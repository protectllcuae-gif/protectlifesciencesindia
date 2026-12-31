const nodemailer = require('nodemailer')

const SITE_URL = 'https://www.protectgummies.com'
const SUPPORT_EMAIL = 'sales@protectgummies.com'
const SUPPORT_PHONE = '+91 7385060011'

let cachedTransporter = null
let cachedKey = ''

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function getSmtpConfig(env = process.env) {
  const host = String(env.SMTP_HOST || '').trim()
  const port = Number(env.SMTP_PORT || 465) || 465
  const secureRaw = String(env.SMTP_SECURE ?? '').trim().toLowerCase()
  const secure = secureRaw ? secureRaw === 'true' : port === 465
  const user = String(env.SMTP_USER || '').trim()
  const pass = String(env.SMTP_PASS || '').trim()
  const from = String(env.SMTP_FROM || (user ? `Protect Gummies <${user}>` : '')).trim()
  const configured = Boolean(host && user && pass)
  return { configured, host, port, secure, user, pass, from }
}

function getEmailConfigStatus(env = process.env) {
  const cfg = getSmtpConfig(env)
  return {
    configured: cfg.configured,
    providerHost: cfg.configured ? cfg.host : null,
    fromAddress: cfg.configured ? cfg.from : null,
  }
}

function getTransporter(env = process.env, mailer = nodemailer) {
  const cfg = getSmtpConfig(env)
  if (!cfg.configured) return null
  const key = `${cfg.host}:${cfg.port}:${cfg.secure}:${cfg.user}`
  if (cachedTransporter && cachedKey === key && mailer === nodemailer) {
    return cachedTransporter
  }
  const transporter = mailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    auth: { user: cfg.user, pass: cfg.pass },
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 10000,
  })
  if (mailer === nodemailer) {
    cachedTransporter = transporter
    cachedKey = key
  }
  return transporter
}

function wrapEmailLayout({ preheader = '', heading = '', bodyHtml = '', includeUnsubscribe = false }) {
  const unsubscribeBlock = includeUnsubscribe
    ? `<p style="margin:10px 0 0;font-size:11.5px;color:#6b7280;">
        You received this email because you registered for Protect Gummies Early Access.<br/>
        To unsubscribe or request data deletion anytime, reply <strong>UNSUBSCRIBE</strong> or visit
        <a href="${SITE_URL}/data-deletion" style="color:#163829;font-weight:600;">protectgummies.com/data-deletion</a>.
      </p>`
    : ''

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtml(heading)} — Protect Gummies</title>
</head>
<body style="margin:0;padding:0;background:#f5f2eb;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#1b2a22;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(preheader)}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:24px 12px;background:#f5f2eb;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e6dfd0;">
          <tr>
            <td style="background:#0c261c;padding:24px 28px;border-bottom:3px solid #c9a84c;">
              <div style="font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#e8c872;font-weight:700;">Protect Life Sciences</div>
              <h1 style="margin:6px 0 0;font-size:22px;color:#ffffff;font-weight:600;">${escapeHtml(heading)}</h1>
            </td>
          </tr>
          <tr>
            <td style="padding:26px 28px;font-size:14.5px;line-height:1.65;color:#24332c;">
              ${bodyHtml}
            </td>
          </tr>
          <tr>
            <td style="background:#fbf9f4;padding:18px 28px;border-top:1px solid #ebe5d8;font-size:12px;color:#5b6760;line-height:1.55;">
              <strong>Protect Life Sciences FZE LLC</strong> &bull; Protect Gummies India<br/>
              Pune Dispatch Desk (411048) &bull;
              <a href="mailto:${SUPPORT_EMAIL}" style="color:#163829;text-decoration:none;font-weight:600;">${SUPPORT_EMAIL}</a> &bull; ${SUPPORT_PHONE}
              ${unsubscribeBlock}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`
}

function buildOrderConfirmationEmail(order = {}) {
  const shortId = String(order.orderId || order.id || 'ORDER').slice(-6).toUpperCase()
  const customerName = escapeHtml(order.name || order.customerName || 'Valued Customer')
  const items = Array.isArray(order.items) ? order.items : []
  const subtotal = Number(order.subtotal ?? 0)
  const discount = Number(order.discount ?? 0)
  const shipping = Number(order.shipping ?? 0)
  const total = Number(order.total ?? 0)
  const isPaid = String(order.paymentStatus || '').toLowerCase() === 'paid'

  const rowsHtml = items
    .map((item) => {
      const qty = Math.max(1, Number(item.quantity) || 1)
      const lineTotal = (Number(item.price) || 0) * qty
      return `<tr>
        <td style="padding:8px 0;border-bottom:1px solid #eee8dc;"><strong>${escapeHtml(item.name || 'Protect Gummies')}</strong> &times; ${qty}</td>
        <td style="padding:8px 0;border-bottom:1px solid #eee8dc;text-align:right;white-space:nowrap;">&#8377;${lineTotal.toLocaleString('en-IN')}</td>
      </tr>`
    })
    .join('')

  const fullAddress = [order.address, order.city, order.state, order.pincode ? `- ${order.pincode}` : '']
    .filter(Boolean)
    .join(', ')

  const bodyHtml = `
    <p style="margin:0 0 14px;">Hi <strong>${customerName}</strong>,</p>
    <p style="margin:0 0 18px;">Thank you for choosing Protect Gummies! We have received your order <strong>#${escapeHtml(shortId)}</strong> and our Pune dispatch team is preparing it for you.</p>
    <div style="background:#fbf9f4;border:1px solid #e8e1d2;border-radius:12px;padding:16px;margin-bottom:18px;">
      <div style="font-size:12px;text-transform:uppercase;letter-spacing:1px;color:#8a6b20;font-weight:700;margin-bottom:8px;">Order Summary</div>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="font-size:13.5px;">
        ${rowsHtml}
        <tr><td style="padding:8px 0 3px;color:#5b6760;">Subtotal</td><td style="padding:8px 0 3px;text-align:right;">&#8377;${subtotal.toLocaleString('en-IN')}</td></tr>
        ${discount > 0 ? `<tr><td style="padding:3px 0;color:#065f46;">Discount${order.couponCode ? ` (${escapeHtml(order.couponCode)})` : ''}</td><td style="padding:3px 0;text-align:right;color:#065f46;">-&#8377;${discount.toLocaleString('en-IN')}</td></tr>` : ''}
        <tr><td style="padding:3px 0;color:#5b6760;">Shipping</td><td style="padding:3px 0;text-align:right;">${shipping === 0 ? 'Free' : `&#8377;${shipping.toLocaleString('en-IN')}`}</td></tr>
        <tr><td style="padding:10px 0 0;font-size:16px;font-weight:700;color:#0c261c;border-top:2px solid #0c261c;">Total</td><td style="padding:10px 0 0;font-size:16px;font-weight:700;color:#0c261c;text-align:right;border-top:2px solid #0c261c;">&#8377;${total.toLocaleString('en-IN')}</td></tr>
      </table>
    </div>
    <p style="margin:0 0 10px;font-size:13.5px;"><strong>Payment:</strong> ${isPaid ? 'Paid Online' : 'Cash on Delivery (Pay on Delivery)'}</p>
    ${fullAddress ? `<p style="margin:0 0 18px;font-size:13.5px;"><strong>Delivery Address:</strong> ${escapeHtml(fullAddress)}</p>` : ''}
    <div style="text-align:center;margin:22px 0 8px;">
      <a href="${SITE_URL}/dashboard" style="display:inline-block;background:#0c261c;color:#f4d786;text-decoration:none;padding:12px 24px;border-radius:999px;font-weight:700;font-size:13.5px;">Track Order &amp; Download Receipt</a>
    </div>`

  return {
    subject: `Order Confirmed (#${shortId}) — Protect Gummies`,
    html: wrapEmailLayout({
      preheader: `Thank you! Your Protect Gummies order #${shortId} is confirmed.`,
      heading: `Order Confirmed (#${shortId})`,
      bodyHtml,
    }),
    text: `Hi ${order.name || 'Customer'}, thank you for ordering Protect Gummies! Order #${shortId} is confirmed for ₹${total}. Track your order & download your receipt at ${SITE_URL}/dashboard.`,
  }
}

function buildOrderShippedEmail(order = {}, shipment = {}) {
  const shortId = String(order.orderId || order.id || 'ORDER').slice(-6).toUpperCase()
  const customerName = escapeHtml(order.name || order.customerName || 'Valued Customer')
  const courier = escapeHtml(shipment.courierName || order.courierPartner || 'Bigship Courier Partner')
  const awb = escapeHtml(shipment.trackingNumber || order.trackingNumber || 'Assigned')

  const bodyHtml = `
    <p style="margin:0 0 14px;">Hi <strong>${customerName}</strong>,</p>
    <p style="margin:0 0 16px;">Great news! Your Protect Gummies order <strong>#${escapeHtml(shortId)}</strong> has been packed and dispatched.</p>
    <div style="background:#fbf9f4;border:1px solid #e8e1d2;border-radius:12px;padding:16px;margin-bottom:20px;font-size:13.5px;">
      <div><strong>Courier Partner:</strong> ${courier}</div>
      <div style="margin-top:6px;"><strong>Tracking AWB Number:</strong> <span style="font-family:monospace;font-size:14px;color:#0c261c;font-weight:700;">${awb}</span></div>
    </div>
    <div style="text-align:center;margin:20px 0 8px;">
      <a href="${SITE_URL}/dashboard" style="display:inline-block;background:#0c261c;color:#f4d786;text-decoration:none;padding:12px 24px;border-radius:999px;font-weight:700;font-size:13.5px;">Track Live Delivery Status</a>
    </div>`

  return {
    subject: `Your Protect Gummies Order #${shortId} Has Shipped!`,
    html: wrapEmailLayout({
      preheader: `Shipped via ${shipment.courierName || 'Bigship'} — AWB ${shipment.trackingNumber || ''}`,
      heading: `Order Shipped (#${shortId})`,
      bodyHtml,
    }),
    text: `Hi ${order.name || 'Customer'}, your Protect Gummies order #${shortId} has shipped via ${shipment.courierName || 'Bigship'}. Tracking AWB: ${shipment.trackingNumber || 'Assigned'}. Track live at ${SITE_URL}/dashboard.`,
  }
}

function buildOrderStatusEmail(order = {}, type = 'cancelled') {
  const shortId = String(order.orderId || order.id || 'ORDER').slice(-6).toUpperCase()
  const customerName = escapeHtml(order.name || order.customerName || 'Valued Customer')
  const isCancel = type === 'cancelled'
  const reason = escapeHtml(order.cancelReason || order.returnReason || order.reason || 'Customer request')

  const heading = isCancel ? `Order Cancelled (#${shortId})` : `Return Request Received (#${shortId})`
  const bodyHtml = isCancel
    ? `<p style="margin:0 0 14px;">Hi <strong>${customerName}</strong>,</p>
       <p style="margin:0 0 14px;">Your order <strong>#${escapeHtml(shortId)}</strong> has been cancelled as requested.</p>
       <p style="margin:0 0 14px;font-size:13.5px;"><strong>Reason:</strong> ${reason}</p>
       <p style="margin:0;font-size:13.5px;">If you paid online, a full refund will be processed to your original payment method within 5–7 business days.</p>`
    : `<p style="margin:0 0 14px;">Hi <strong>${customerName}</strong>,</p>
       <p style="margin:0 0 14px;">We have received your return request for order <strong>#${escapeHtml(shortId)}</strong>.</p>
       <p style="margin:0 0 14px;font-size:13.5px;"><strong>Reason:</strong> ${reason}</p>
       <p style="margin:0;font-size:13.5px;">Our support team will review your request and coordinate pickup or replacement within 24–48 business hours.</p>`

  return {
    subject: `${heading} — Protect Gummies`,
    html: wrapEmailLayout({
      preheader: heading,
      heading,
      bodyHtml,
    }),
    text: `Hi ${order.name || 'Customer'}, ${heading}. Reason: ${order.cancelReason || order.returnReason || order.reason || 'Customer request'}. Contact ${SUPPORT_EMAIL} for assistance.`,
  }
}

function sanitizeLeadName(raw) {
  const cleaned = String(raw || '')
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/www\.\S+/gi, '')
    .replace(/[@\r\n<>]/g, '')
    .replace(/[^a-zA-Z0-9\s.'-]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60)
  return cleaned.length >= 2 ? cleaned : 'Early Access Member'
}

function buildEarlyAccessWelcomeEmail(lead = {}) {
  const safeName = sanitizeLeadName(lead.name)
  const name = escapeHtml(safeName)
  const bodyHtml = `
    <p style="margin:0 0 14px;">Hi <strong>${name}</strong>,</p>
    <p style="margin:0 0 14px;">Thank you for joining the <strong>Protect Gummies Early Access</strong> list! You&apos;re officially reserved for priority launch access — our <strong>first 200 Early Access customers get 20% OFF</strong> the moment ordering opens.</p>
    <p style="margin:0 0 18px;">We&apos;ll notify you first by email and WhatsApp as soon as our inaugural India batch opens for checkout.</p>
    <div style="text-align:center;margin:20px 0 8px;">
      <a href="${SITE_URL}/shop" style="display:inline-block;background:#0c261c;color:#f4d786;text-decoration:none;padding:12px 24px;border-radius:999px;font-weight:700;font-size:13.5px;">Preview the Gummy Lineup</a>
    </div>`

  return {
    subject: 'Welcome to Protect Gummies Early Access — 20% OFF for First 200!',
    html: wrapEmailLayout({
      preheader: 'Your Early Access spot is reserved — first 200 customers unlock 20% OFF at launch.',
      heading: 'Welcome to Early Access',
      bodyHtml,
      includeUnsubscribe: true,
    }),
    text: `Hi ${safeName}, thank you for joining Protect Gummies Early Access! Our first 200 Early Access customers get 20% OFF when ordering opens. Preview the lineup at ${SITE_URL}/shop. To unsubscribe, reply UNSUBSCRIBE or visit ${SITE_URL}/data-deletion.`,
  }
}

async function sendEmail({ to, subject, html, text }, { env = process.env, mailer = nodemailer } = {}) {
  const recipient = String(to || '').trim().toLowerCase()
  if (!recipient || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
    return { sent: false, skipped: true, reason: 'INVALID_RECIPIENT' }
  }
  const cfg = getSmtpConfig(env)
  if (!cfg.configured) {
    return { sent: false, skipped: true, reason: 'SMTP_NOT_CONFIGURED' }
  }
  const transporter = getTransporter(env, mailer)
  const info = await transporter.sendMail({
    from: cfg.from,
    to: recipient,
    replyTo: SUPPORT_EMAIL,
    subject: String(subject || 'Protect Gummies Notification').slice(0, 200),
    html,
    text,
  })
  return { sent: true, messageId: info?.messageId || null }
}

/**
 * Awaits SMTP delivery within a bounded deadline so Vercel Serverless functions
 * do not freeze mid-handshake while keeping API responses snappy.
 */
async function sendEmailReliably(payload, { env = process.env, mailer = nodemailer, timeoutMs = 4500 } = {}) {
  let timer = null
  try {
    const sendPromise = sendEmail(payload, { env, mailer }).catch((err) => ({
      sent: false,
      error: err?.message || 'SMTP send failed',
    }))
    const timeoutPromise = new Promise((resolve) => {
      timer = setTimeout(() => resolve({ sent: false, timedOut: true }), timeoutMs)
    })
    return await Promise.race([sendPromise, timeoutPromise])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

module.exports = {
  escapeHtml,
  sanitizeLeadName,
  getSmtpConfig,
  getEmailConfigStatus,
  buildOrderConfirmationEmail,
  buildOrderShippedEmail,
  buildOrderStatusEmail,
  buildEarlyAccessWelcomeEmail,
  sendEmail,
  sendEmailReliably,
}
