const test = require('node:test')
const assert = require('node:assert/strict')
const express = require('express')
const {
  buildOrderConfirmationEmail,
  buildOrderShippedEmail,
  buildOrderStatusEmail,
  buildEarlyAccessWelcomeEmail,
  sendEmail,
  getEmailConfigStatus,
} = require('../utils/emailService')
const { createEmailRouter } = require('../routes/email')

async function withServer(router, fn) {
  const app = express()
  app.use(express.json())
  app.use('/api', router)
  const server = app.listen(0)
  const baseUrl = `http://127.0.0.1:${server.address().port}`
  try {
    await fn(baseUrl)
  } finally {
    await new Promise((r) => server.close(r))
  }
}

test('Email templates escape XSS payloads and include unsubscribe footer on Early Access emails', () => {
  const orderMail = buildOrderConfirmationEmail({
    id: 'ord_991122',
    name: '<script>evil()</script> Riya',
    subtotal: 1160,
    discount: 100,
    shipping: 0,
    total: 1060,
    paymentStatus: 'paid',
    items: [{ name: 'Skin Radiance Gummies', quantity: 2, price: 580 }],
  })
  assert.match(orderMail.subject, /991122/)
  assert.ok(!orderMail.html.includes('<script>evil()</script>'))
  assert.ok(orderMail.html.includes('&lt;script&gt;evil()&lt;/script&gt;'))
  assert.ok(orderMail.html.includes('1,060'))

  const shippedMail = buildOrderShippedEmail(
    { id: 'ord_991122', name: 'Riya' },
    { courierName: 'Delhivery', trackingNumber: 'AWB123456' }
  )
  assert.ok(shippedMail.html.includes('Delhivery'))
  assert.ok(shippedMail.html.includes('AWB123456'))

  const cancelMail = buildOrderStatusEmail({ id: 'ord_991122', cancelReason: 'Changed mind' }, 'cancelled')
  assert.match(cancelMail.subject, /Cancelled/i)

  const welcomeMail = buildEarlyAccessWelcomeEmail({ name: 'Riya' })
  assert.ok(welcomeMail.html.includes('UNSUBSCRIBE'))
  assert.ok(welcomeMail.html.includes('protectgummies.com/data-deletion'))
})

test('sendEmail skips cleanly when SMTP is unconfigured and sends via Nodemailer transport when configured', async () => {
  assert.equal(getEmailConfigStatus({}).configured, false)
  const skipped = await sendEmail(
    { to: 'buyer@example.com', subject: 'Hi', html: '<p>Hi</p>', text: 'Hi' },
    { env: {} }
  )
  assert.equal(skipped.sent, false)
  assert.equal(skipped.reason, 'SMTP_NOT_CONFIGURED')

  let sentPayload = null
  const mockMailer = {
    createTransport: () => ({
      sendMail: async (payload) => {
        sentPayload = payload
        return { messageId: 'msg_123' }
      },
    }),
  }
  const delivered = await sendEmail(
    { to: 'buyer@example.com', subject: 'Order Confirmed', html: '<p>Ok</p>', text: 'Ok' },
    {
      env: {
        SMTP_HOST: 'smtpout.secureserver.net',
        SMTP_PORT: '465',
        SMTP_USER: 'sales@protectgummies.com',
        SMTP_PASS: 'app-pass',
      },
      mailer: mockMailer,
    }
  )
  assert.equal(delivered.sent, true)
  assert.equal(delivered.messageId, 'msg_123')
  assert.equal(sentPayload.to, 'buyer@example.com')
  assert.match(sentPayload.from, /sales@protectgummies\.com/)
})

test('POST /api/email/notify enforces staff RBAC on order_shipped and prevents customer spam relay', async () => {
  let lastTo = null
  const router = createEmailRouter({
    verifyFirebaseUser: async () => ({ ok: true, uid: 'u1', email: 'realuser@example.com' }),
    verifyRoleRequest: async () => ({ ok: false, status: 403, error: 'Role permission required' }),
    sendEmail: async (payload) => {
      lastTo = payload.to
      return { sent: true, messageId: 'ok' }
    },
    getEmailConfigStatus: () => ({ configured: true, providerHost: 'smtpout.secureserver.net', fromAddress: 'sales@protectgummies.com' }),
  })

  await withServer(router, async (baseUrl) => {
    // Unauthenticated early_access_welcome without signed waitlist token must be blocked (prevents spam relay!)
    const spamRes = await fetch(`${baseUrl}/api/email/notify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'early_access_welcome',
        lead: { name: 'Click https://evil.test', email: 'victim@example.com' },
      }),
    })
    assert.equal(spamRes.status, 403)

    // Non-staff blocked from order_shipped
    const blocked = await fetch(`${baseUrl}/api/email/notify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'order_shipped', order: { id: 'o1', email: 'victim@example.com' } }),
    })
    assert.equal(blocked.status, 403)

    // Customer order_confirmed forces authenticated email (ignores arbitrary victim email)
    const ok = await fetch(`${baseUrl}/api/email/notify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'order_confirmed', order: { id: 'o1', email: 'victim@example.com', total: 580 } }),
    })
    assert.equal(ok.status, 200)
    assert.equal(lastTo, 'realuser@example.com')
  })
})
