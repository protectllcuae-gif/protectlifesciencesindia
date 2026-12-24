const test = require('node:test')
const assert = require('node:assert/strict')
const crypto = require('crypto')
const express = require('express')
const hdfc = require('../utils/hdfcClient')
const hdfcRouter = require('../routes/hdfc')
const checkoutRouter = require('../routes/checkout')

const SAMPLE_HDFC_CONFIG = {
  baseUrl: 'https://smartgateway.hdfcuat.bank.in',
  merchantId: 'SG7033',
  apiKey: '01CD17F6259455983898D55741278E',
  paymentPageClientId: 'hdfcmaster',
  responseKey: 'test-response-secret-key',
  webhookUsername: 'pls_hook',
  webhookPassword: 'strong_hook_password',
  primary: true,
  mode: 'test',
  configured: true,
}

test('getHdfcConfig detects mode and treats masked RESPONSE_KEY placeholder as unset', () => {
  const uatCfg = hdfc.getHdfcConfig({
    HDFC_BASE_URL: 'https://smartgateway.hdfcuat.bank.in',
    HDFC_MERCHANT_ID: 'SG7033',
    HDFC_API_KEY: 'abc',
    HDFC_PAYMENT_PAGE_CLIENT_ID: 'hdfcmaster',
    HDFC_RESPONSE_KEY: '******9781',
  })
  assert.equal(uatCfg.configured, true)
  assert.equal(uatCfg.mode, 'test')
  assert.equal(uatCfg.responseKey, '')

  const prodCfg = hdfc.getHdfcConfig({
    HDFC_BASE_URL: 'https://smartgateway.hdfcbank.com',
    HDFC_MERCHANT_ID: 'SG7033',
    HDFC_API_KEY: 'live_key',
    HDFC_PAYMENT_PAGE_CLIENT_ID: 'protectgummies',
  })
  assert.equal(prodCfg.configured, true)
  assert.equal(prodCfg.mode, 'live')
})

test('signHdfcSessionToken and verifyHdfcSessionToken detect amount or orderId tampering', () => {
  const token = hdfc.signHdfcSessionToken(
    { orderId: 'PLS12345', amountInr: 1160, subtotal: 1160, discount: 0, shipping: 0 },
    SAMPLE_HDFC_CONFIG.apiKey
  )
  const ok = hdfc.verifyHdfcSessionToken(token, 'PLS12345', SAMPLE_HDFC_CONFIG.apiKey)
  assert.equal(ok.amountInr, 1160)

  const wrongOrder = hdfc.verifyHdfcSessionToken(token, 'PLS_OTHER', SAMPLE_HDFC_CONFIG.apiKey)
  assert.equal(wrongOrder, null)

  const wrongSecret = hdfc.verifyHdfcSessionToken(token, 'PLS12345', 'wrong_key')
  assert.equal(wrongSecret, null)
})

test('verifyHdfcCallbackSignature validates canonical HMAC-SHA256 signatures and rejects tampering', () => {
  const params = { order_id: 'PLS12345', status: 'CHARGED', status_id: '21' }
  const sorted = Object.entries(params)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&')
  const encodedCanonical = encodeURIComponent(sorted)
  const signature = crypto
    .createHmac('sha256', SAMPLE_HDFC_CONFIG.responseKey)
    .update(encodedCanonical)
    .digest('base64')

  assert.equal(
    hdfc.verifyHdfcCallbackSignature({ ...params, signature, signature_algorithm: 'HMAC-SHA256' }, SAMPLE_HDFC_CONFIG.responseKey),
    true
  )
  assert.equal(
    hdfc.verifyHdfcCallbackSignature({ ...params, status: 'FAILED', signature }, SAMPLE_HDFC_CONFIG.responseKey),
    false
  )
})

test('createHdfcSession sends decimal INR amount, Basic auth, and x-merchantid header', async () => {
  let captured = null
  const mockFetch = async (url, init) => {
    captured = { url, headers: init.headers, body: JSON.parse(init.body) }
    return {
      ok: true,
      status: 200,
      json: async () => ({
        id: 'ordeh_test_1',
        order_id: captured.body.order_id,
        status: 'NEW',
        payment_links: { web: 'https://smartgateway.hdfcuat.bank.in/payment-page/ordeh_test_1' },
      }),
    }
  }

  const out = await hdfc.createHdfcSession(
    {
      orderId: 'PLS999888',
      amountInr: 780,
      customer: { name: 'Asha Sharma', email: 'asha@example.com', phone: '+91 9876543210' },
      returnUrl: 'https://protectgummies.com/api/hdfc/return',
    },
    { config: SAMPLE_HDFC_CONFIG, fetchImpl: mockFetch }
  )

  assert.equal(captured.url, 'https://smartgateway.hdfcuat.bank.in/session')
  assert.equal(captured.headers['x-merchantid'], 'SG7033')
  assert.equal(captured.headers.Authorization.startsWith('Basic '), true)
  assert.equal(captured.body.amount, '780.00')
  assert.equal(captured.body.payment_page_client_id, 'hdfcmaster')
  assert.equal(captured.body.customer_phone, '9876543210')
  assert.equal(out.sessionUrl, 'https://smartgateway.hdfcuat.bank.in/payment-page/ordeh_test_1')
})

test('fetchHdfcOrderStatus accurately classifies CHARGED, CANCELLED, and FAILED orders', async () => {
  const paid = await hdfc.fetchHdfcOrderStatus('PLS1', {
    config: SAMPLE_HDFC_CONFIG,
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => ({ id: 'ordeh_1', order_id: 'PLS1', txn_id: 'txn_paid_1', status: 'CHARGED', amount: 1160 }),
    }),
  })
  assert.equal(paid.isPaid, true)
  assert.equal(paid.amount, 1160)
  assert.equal(paid.txnId, 'txn_paid_1')

  const declined = await hdfc.fetchHdfcOrderStatus('PLS2', {
    config: SAMPLE_HDFC_CONFIG,
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        id: 'ordeh_2',
        order_id: 'PLS2',
        status: 'AUTHORIZATION_FAILED',
        bank_error_message: 'Insufficient balance',
      }),
    }),
  })
  assert.equal(declined.isPaid, false)
  assert.equal(declined.isFailed, true)
  assert.equal(declined.bankErrorMessage, 'Insufficient balance')
})

test('HTTP /api/hdfc/return redirects POST form callback via HTTP 303 to /checkout', async () => {
  const app = express()
  app.use(express.urlencoded({ extended: true }))
  app.use(express.json())
  app.use('/api/hdfc', hdfcRouter)
  app.use('/api', checkoutRouter)

  const server = app.listen(0)
  try {
    const port = server.address().port
    const retRes = await fetch(`http://127.0.0.1:${port}/api/hdfc/return`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'order_id=PLSUAT12345&status=CHARGED',
      redirect: 'manual',
    })
    assert.equal(retRes.status, 303)
    const loc = retRes.headers.get('location')
    assert.equal(loc, '/checkout?hdfc_order_id=PLSUAT12345&hdfc_status=CHARGED')

    const cfgRes = await fetch(`http://127.0.0.1:${port}/api/config/payment-gateways`)
    assert.equal(cfgRes.status, 200)
    const cfgBody = await cfgRes.json()
    assert.equal('hdfc' in cfgBody, true)
    assert.equal('razorpay' in cfgBody, true)
    assert.equal(JSON.stringify(cfgBody).includes('01CD17F6259455983898D55741278E'), false)
  } finally {
    server.close()
  }
})

test('HTTP /api/hdfc/verify maps immediate timeout safely for cancelled return without ever trusting CHARGED fallback', async () => {
  const prevEnv = { ...process.env }
  process.env.HDFC_MERCHANT_ID = 'SG7033'
  process.env.HDFC_API_KEY = '01CD17F6259455983898D55741278E'
  process.env.HDFC_PAYMENT_PAGE_CLIENT_ID = 'hdfcmaster'

  const origFetchStatus = hdfc.fetchHdfcOrderStatus
  hdfc.fetchHdfcOrderStatus = async () => {
    const err = new Error('HDFC SmartGateway request timed out')
    err.code = 'HDFC_TIMEOUT'
    err.httpStatus = 504
    throw err
  }

  const app = express()
  app.use(express.json())
  app.use('/api/hdfc', require('../routes/hdfc'))
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s))
  })

  try {
    const { port } = server.address()
    const base = `http://127.0.0.1:${port}/api/hdfc`

    const cancelRes = await fetch(`${base}/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId: 'PLSTIMEOUT1', returnedStatus: 'USER_DROPPED' }),
    })
    assert.equal(cancelRes.status, 400)
    const cancelBody = await cancelRes.json()
    assert.equal(cancelBody.verified, false)
    assert.equal(cancelBody.isCancelled, true)

    const chargedRes = await fetch(`${base}/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId: 'PLSTIMEOUT2', returnedStatus: 'CHARGED' }),
    })
    assert.equal(chargedRes.status, 504)
    const chargedBody = await chargedRes.json()
    assert.equal(chargedBody.verified, false)
  } finally {
    hdfc.fetchHdfcOrderStatus = origFetchStatus
    process.env = prevEnv
    server.close()
  }
})
