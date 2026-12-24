const test = require('node:test')
const assert = require('node:assert/strict')
const crypto = require('crypto')
const express = require('express')
const checkoutRouter = require('../routes/checkout')

const {
  calculateCheckoutTotals,
  checkLiveLaunchAllowed,
  checkRateLimit,
  createRazorpayOrderRecord,
  verifyGatewayPaymentStatus,
  loadCatalogProducts,
  mapFirestoreProducts,
  verifyHmacSha256,
} = checkoutRouter.helpers

const SAMPLE_CATALOG = [
  { id: 'magnesium', slug: 'magnesium', price: 1000 },
  { id: 'vitamin-c', slug: 'vitamin-c', price: 600 },
]

test('calculateCheckoutTotals rejects unknown SKUs instead of trusting client prices', async () => {
  await assert.rejects(
    () =>
      calculateCheckoutTotals(
        [{ slug: 'hacked-item', price: 1, quantity: 1 }],
        null,
        SAMPLE_CATALOG
      ),
    /Unknown product SKU/
  )
})

test('calculateCheckoutTotals computes subtotal, free shipping >= 999, and LAUNCH25 discount', async () => {
  const result = await calculateCheckoutTotals(
    [{ slug: 'magnesium', price: 1, quantity: 1 }],
    'LAUNCH25',
    SAMPLE_CATALOG
  )
  assert.deepEqual(result, {
    subtotal: 1000,
    discount: 250,
    shipping: 0,
    amount: 750,
  })
})

test('calculateCheckoutTotals applies shipping under 999 and supports dynamic fixed/percentage coupons', async () => {
  const flat = await calculateCheckoutTotals(
    [{ slug: 'vitamin-c', quantity: 1 }],
    'FLAT100',
    SAMPLE_CATALOG,
    { code: 'FLAT100', type: 'fixed', discount: 100, minOrder: 500 }
  )
  assert.deepEqual(flat, {
    subtotal: 600,
    discount: 100,
    shipping: 99,
    amount: 599,
  })

  // Dynamic coupon whose minOrder is not met must not fall through to hardcoded promos
  const unmetMin = await calculateCheckoutTotals(
    [{ slug: 'vitamin-c', quantity: 1 }],
    'LAUNCH25',
    SAMPLE_CATALOG,
    { code: 'LAUNCH25', type: 'percentage', discount: 25, minOrder: 1500 }
  )
  assert.deepEqual(unmetMin, {
    subtotal: 600,
    discount: 0,
    shipping: 99,
    amount: 699,
  })
})

test('calculateCheckoutTotals rejects invalid or excessive quantities', async () => {
  await assert.rejects(
    () => calculateCheckoutTotals([{ slug: 'magnesium', quantity: 0 }], null, SAMPLE_CATALOG),
    /Invalid item quantity/
  )
  await assert.rejects(
    () => calculateCheckoutTotals([{ slug: 'magnesium', quantity: 101 }], null, SAMPLE_CATALOG),
    /Invalid item quantity/
  )
})

test('checkRateLimit blocks requests exceeding configured threshold per IP', () => {
  const ip = `test-ip-${Date.now()}`
  assert.equal(checkRateLimit(ip, 2, 60_000).allowed, true)
  assert.equal(checkRateLimit(ip, 2, 60_000).allowed, true)
  assert.equal(checkRateLimit(ip, 2, 60_000).allowed, false)
})

test('loadCatalogProducts returns synced bundled MRP fallback when Firestore projectId is unset', async () => {
  const prevProjectId = process.env.FIREBASE_PROJECT_ID
  const prevViteProjectId = process.env.VITE_FIREBASE_PROJECT_ID
  delete process.env.FIREBASE_PROJECT_ID
  delete process.env.VITE_FIREBASE_PROJECT_ID
  try {
    const products = await loadCatalogProducts()
    assert.ok(products.length >= 12)
    const garcinia = products.find((p) => p.slug === 'garcinia-cambogia')
    const acv = products.find((p) => p.slug === 'apple-cider-vinegar')
    const shilajit = products.find((p) => p.slug === 'shilajit-stamina')
    assert.equal(garcinia?.price, 780)
    assert.equal(acv?.price, 580)
    assert.equal(shilajit?.price, 980)
    const prevProj = process.env.FIREBASE_PROJECT_ID
    delete process.env.FIREBASE_PROJECT_ID
    const testModeGate = await checkLiveLaunchAllowed('rzp_test_local')
    assert.equal(testModeGate.allowed, true)
    const livePreLaunchGate = await checkLiveLaunchAllowed('rzp_live_blocked')
    assert.equal(livePreLaunchGate.allowed, true)
    if (prevProj !== undefined) process.env.FIREBASE_PROJECT_ID = prevProj
  } finally {
    if (prevProjectId !== undefined) process.env.FIREBASE_PROJECT_ID = prevProjectId
    if (prevViteProjectId !== undefined) process.env.VITE_FIREBASE_PROJECT_ID = prevViteProjectId
  }
})

test('mapFirestoreProducts extracts valid live Firestore catalog entries', () => {
  const mapped = mapFirestoreProducts([
    {
      name: 'projects/demo/databases/(default)/documents/products/custom-sku',
      fields: {
        id: { stringValue: 'custom-sku' },
        slug: { stringValue: 'custom-sku' },
        name: { stringValue: 'Custom Gummies' },
        price: { integerValue: '999' },
      },
    },
    { name: 'projects/demo/databases/(default)/documents/products/broken', fields: {} },
  ])
  assert.deepEqual(mapped, [
    {
      id: 'custom-sku',
      slug: 'custom-sku',
      name: 'Custom Gummies',
      category: '',
      benefits: '',
      ingredients: '',
      price: 999,
    },
  ])
})

test('verifyHmacSha256 validates authentic Razorpay signatures and rejects tampered payloads', () => {
  const secret = 'test_secret_123'
  const payload = 'order_ABC|pay_XYZ'
  const validSig = crypto.createHmac('sha256', secret).update(payload).digest('hex')
  assert.equal(verifyHmacSha256(payload, validSig, secret), true)
  assert.equal(verifyHmacSha256('order_ABC|pay_HACKED', validSig, secret), false)
  assert.equal(verifyHmacSha256(payload, 'not-hex!!', secret), false)
})

test('HTTP checkout endpoints verify payment signatures, webhooks, and config mode end-to-end', async () => {
  const prevKeyId = process.env.RAZORPAY_KEY_ID
  const prevKeySecret = process.env.RAZORPAY_KEY_SECRET
  const prevWebhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET
  process.env.RAZORPAY_KEY_ID = 'rzp_test_local123'
  process.env.RAZORPAY_KEY_SECRET = 'rzp_test_secret_456'
  process.env.RAZORPAY_WEBHOOK_SECRET = 'whsec_test_789'
  const prevSkipFetch = process.env.RAZORPAY_SKIP_API_FETCH
  process.env.RAZORPAY_SKIP_API_FETCH = '1'

  const app = express()
  app.use(
    express.json({
      verify: (req, _res, buf) => {
        req.rawBody = buf
      },
    })
  )
  app.use('/api', checkoutRouter)

  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s))
  })

  try {
    const { port } = server.address()
    const base = `http://127.0.0.1:${port}`

    const cfgRes = await fetch(`${base}/api/config/razorpay-key`)
    assert.equal(cfgRes.status, 200)
    assert.deepEqual(await cfgRes.json(), {
      keyId: 'rzp_test_local123',
      configured: true,
      mode: 'test',
    })

    const badOrderRes = await fetch(`${base}/api/checkout/razorpay`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId: 'PLS-1', cart: [{ slug: 'fake-sku', quantity: 1 }] }),
    })
    assert.equal(badOrderRes.status, 400)

    const validPaymentSig = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update('order_test_1|pay_test_1')
      .digest('hex')

    const verifyOkRes = await fetch(`${base}/api/checkout/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        razorpay_order_id: 'order_test_1',
        razorpay_payment_id: 'pay_test_1',
        razorpay_signature: validPaymentSig,
        orderId: 'PLS-1',
      }),
    })
    assert.equal(verifyOkRes.status, 200)
    const verifyOkBody = await verifyOkRes.json()
    assert.equal(verifyOkBody.status, 'success')
    assert.equal(verifyOkBody.paymentId, 'pay_test_1')
    assert.equal(typeof verifyOkBody.verificationToken, 'string')
    assert.equal(verifyOkBody.verificationToken.length, 64)

    const verifyBadRes = await fetch(`${base}/api/checkout/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        razorpay_order_id: 'order_test_1',
        razorpay_payment_id: 'pay_test_1',
        razorpay_signature: '0'.repeat(64),
      }),
    })
    assert.equal(verifyBadRes.status, 400)

    const webhookBody = JSON.stringify({
      event: 'payment.captured',
      payload: { payment: { entity: { id: 'pay_wh_1', order_id: 'order_wh_1' } } },
    })
    const validWhSig = crypto
      .createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET)
      .update(webhookBody)
      .digest('hex')

    const whOkRes = await fetch(`${base}/api/checkout/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': validWhSig,
      },
      body: webhookBody,
    })
    assert.equal(whOkRes.status, 200)
    assert.deepEqual(await whOkRes.json(), {
      status: 'ok',
      verified: true,
      event: 'payment.captured',
      paymentId: 'pay_wh_1',
      razorpayOrderId: 'order_wh_1',
    })

    const whBadRes = await fetch(`${base}/api/checkout/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': 'deadbeef',
      },
      body: webhookBody,
    })
    assert.equal(whBadRes.status, 400)

    const retiredDirectOrderRes = await fetch(`${base}/api/create-order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount: 50, currency: 'INR', receipt: 'rcpt_min' }),
    })
    assert.equal(retiredDirectOrderRes.status, 410)

    const verifyMissingRes = await fetch(`${base}/api/verify-payment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ razorpay_order_id: 'order_test_1' }),
    })
    assert.equal(verifyMissingRes.status, 400)

    const verifyAliasOkRes = await fetch(`${base}/api/verify-payment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        razorpay_order_id: 'order_test_1',
        razorpay_payment_id: 'pay_test_1',
        razorpay_signature: validPaymentSig,
      }),
    })
    assert.equal(verifyAliasOkRes.status, 200)
    assert.equal((await verifyAliasOkRes.json()).verified, true)

    // Verify empty cart / missing orderId returns 400
    const emptyCartRes = await fetch(`${base}/api/checkout/razorpay`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '203.0.113.10' },
      body: JSON.stringify({ orderId: 'PLS-EMPTY', cart: [] }),
    })
    assert.equal(emptyCartRes.status, 400)

    // Verify payment.failed webhook event passes valid signature verification
    const failedWhBody = JSON.stringify({
      event: 'payment.failed',
      payload: { payment: { entity: { id: 'pay_fail_1', order_id: 'order_fail_1' } } },
    })
    const failedWhSig = crypto
      .createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET)
      .update(failedWhBody)
      .digest('hex')
    const failedWhRes = await fetch(`${base}/api/checkout/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': failedWhSig },
      body: failedWhBody,
    })
    assert.equal(failedWhRes.status, 200)
    assert.equal((await failedWhRes.json()).event, 'payment.failed')

    // Verify rate limiter enforces 429 after 10 requests for an isolated IP
    const burstIp = '203.0.113.99'
    let saw429 = false
    for (let i = 0; i < 12; i += 1) {
      const r = await fetch(`${base}/api/verify-payment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': burstIp },
        body: JSON.stringify({
          razorpay_order_id: 'order_test_1',
          razorpay_payment_id: 'pay_test_1',
          razorpay_signature: validPaymentSig,
        }),
      })
      if (r.status === 429) {
        saw429 = true
        break
      }
    }
    assert.equal(saw429, true)

    // Verify missing RAZORPAY_KEY_SECRET returns 500 cleanly
    delete process.env.RAZORPAY_KEY_SECRET
    const noSecretCfg = await fetch(`${base}/api/config/razorpay-key`)
    assert.deepEqual(await noSecretCfg.json(), {
      keyId: 'rzp_test_local123',
      configured: false,
      mode: 'test',
    })
    const noSecretVerify = await fetch(`${base}/api/verify-payment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '203.0.113.11' },
      body: JSON.stringify({
        razorpay_order_id: 'order_test_1',
        razorpay_payment_id: 'pay_test_1',
        razorpay_signature: validPaymentSig,
      }),
    })
    assert.equal(noSecretVerify.status, 500)
    const prevProj = process.env.FIREBASE_PROJECT_ID
    delete process.env.FIREBASE_PROJECT_ID
    const testModeGate = await checkLiveLaunchAllowed('rzp_test_local')
    assert.equal(testModeGate.allowed, true)
    const livePreLaunchGate = await checkLiveLaunchAllowed('rzp_live_blocked')
    assert.equal(livePreLaunchGate.allowed, true)
    if (prevProj !== undefined) process.env.FIREBASE_PROJECT_ID = prevProj
  } finally {
    server.close()
    if (prevKeyId === undefined) delete process.env.RAZORPAY_KEY_ID
    else process.env.RAZORPAY_KEY_ID = prevKeyId
    if (prevKeySecret === undefined) delete process.env.RAZORPAY_KEY_SECRET
    else process.env.RAZORPAY_KEY_SECRET = prevKeySecret
    if (prevWebhookSecret === undefined) delete process.env.RAZORPAY_WEBHOOK_SECRET
    else process.env.RAZORPAY_WEBHOOK_SECRET = prevWebhookSecret
    if (prevSkipFetch === undefined) delete process.env.RAZORPAY_SKIP_API_FETCH
    else process.env.RAZORPAY_SKIP_API_FETCH = prevSkipFetch
  }
})

test('verifyGatewayPaymentStatus rejects uncaptured/failed payments and mismatched orders', async () => {
  const prevId = process.env.RAZORPAY_KEY_ID
  const prevSecret = process.env.RAZORPAY_KEY_SECRET
  const prevSkip = process.env.RAZORPAY_SKIP_API_FETCH
  process.env.RAZORPAY_KEY_ID = 'rzp_test_mock'
  process.env.RAZORPAY_KEY_SECRET = 'secret_mock'
  delete process.env.RAZORPAY_SKIP_API_FETCH

  try {
    const okRes = await verifyGatewayPaymentStatus({
      paymentId: 'pay_ok',
      orderId: 'order_ok',
      razorpayFactory: () => ({
        payments: {
          fetch: async () => ({ id: 'pay_ok', order_id: 'order_ok', status: 'captured', method: 'upi' }),
        },
      }),
    })
    assert.equal(okRes.checked, true)
    assert.equal(okRes.status, 'captured')

    await assert.rejects(
      () =>
        verifyGatewayPaymentStatus({
          paymentId: 'pay_incomplete',
          orderId: 'order_ok',
          razorpayFactory: () => ({
            payments: {
              fetch: async () => ({ id: 'pay_incomplete', order_id: 'order_ok', status: 'created' }),
            },
          }),
        }),
      (err) => err.httpStatus === 400
    )

    await assert.rejects(
      () =>
        verifyGatewayPaymentStatus({
          paymentId: 'pay_wrong_order',
          orderId: 'order_ok',
          razorpayFactory: () => ({
            payments: {
              fetch: async () => ({ id: 'pay_wrong_order', order_id: 'order_OTHER', status: 'captured' }),
            },
          }),
        }),
      (err) => err.httpStatus === 400
    )
  } finally {
    if (prevId === undefined) delete process.env.RAZORPAY_KEY_ID
    else process.env.RAZORPAY_KEY_ID = prevId
    if (prevSecret === undefined) delete process.env.RAZORPAY_KEY_SECRET
    else process.env.RAZORPAY_KEY_SECRET = prevSecret
    if (prevSkip !== undefined) process.env.RAZORPAY_SKIP_API_FETCH = prevSkip
  }
})

test('createRazorpayOrderRecord maps 401 auth errors, 500 API errors, and <100 paise cleanly', async () => {
  const prevId = process.env.RAZORPAY_KEY_ID
  const prevSecret = process.env.RAZORPAY_KEY_SECRET
  process.env.RAZORPAY_KEY_ID = 'rzp_test_mock'
  process.env.RAZORPAY_KEY_SECRET = 'secret_mock'

  try {
    await assert.rejects(
      () => createRazorpayOrderRecord({ amountPaise: 99, currency: 'INR', receipt: 'min_1' }),
      (err) => err.httpStatus === 400
    )

    await assert.rejects(
      () =>
        createRazorpayOrderRecord({
          amountPaise: 50000,
          currency: 'INR',
          receipt: 'auth_fail',
          razorpayFactory: () => ({
            orders: {
              create: async () => {
                const err = new Error('Authentication failed')
                err.statusCode = 401
                throw err
              },
            },
          }),
        }),
      (err) => err.httpStatus === 401
    )

    await assert.rejects(
      () =>
        createRazorpayOrderRecord({
          amountPaise: 50000,
          currency: 'INR',
          receipt: 'gateway_500',
          razorpayFactory: () => ({
            orders: {
              create: async () => {
                const err = new Error('Razorpay upstream timeout')
                err.statusCode = 502
                throw err
              },
            },
          }),
        }),
      (err) => err.httpStatus === 500
    )
    const prevProj = process.env.FIREBASE_PROJECT_ID
    delete process.env.FIREBASE_PROJECT_ID
    const testModeGate = await checkLiveLaunchAllowed('rzp_test_local')
    assert.equal(testModeGate.allowed, true)
    const livePreLaunchGate = await checkLiveLaunchAllowed('rzp_live_blocked')
    assert.equal(livePreLaunchGate.allowed, true)
    if (prevProj !== undefined) process.env.FIREBASE_PROJECT_ID = prevProj
  } finally {
    if (prevId === undefined) delete process.env.RAZORPAY_KEY_ID
    else process.env.RAZORPAY_KEY_ID = prevId
    if (prevSecret === undefined) delete process.env.RAZORPAY_KEY_SECRET
    else process.env.RAZORPAY_KEY_SECRET = prevSecret
  }
})

test('loadCatalogProducts caches Firestore responses within TTL and resets via clearCatalogCache', async () => {
  const { clearCatalogCache } = require('../utils/catalogLoader')
  const prevProj = process.env.FIREBASE_PROJECT_ID
  const prevFetch = global.fetch
  let fetchCalls = 0
  clearCatalogCache()
  process.env.FIREBASE_PROJECT_ID = 'test-cache-proj'

  global.fetch = async () => {
    fetchCalls += 1
    return {
      ok: true,
      json: async () => ({
        documents: [
          {
            name: 'projects/test-cache-proj/databases/(default)/documents/products/magnesium',
            fields: {
              id: { stringValue: 'magnesium' },
              slug: { stringValue: 'magnesium' },
              name: { stringValue: 'Magnesium Gummies' },
              price: { integerValue: String(599 + fetchCalls) },
            },
          },
        ],
      }),
    }
  }

  try {
    const first = await loadCatalogProducts()
    const second = await loadCatalogProducts()
    assert.equal(fetchCalls, 1)
    assert.equal(first[0].price, 600)
    assert.equal(second[0].price, 600)

    clearCatalogCache()
    const third = await loadCatalogProducts()
    assert.equal(fetchCalls, 2)
    assert.equal(third[0].price, 601)
  } finally {
    clearCatalogCache()
    global.fetch = prevFetch
    if (prevProj === undefined) delete process.env.FIREBASE_PROJECT_ID
    else process.env.FIREBASE_PROJECT_ID = prevProj
  }
})
