const test = require('node:test')
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const express = require('express')
const { createOrdersRouter } = require('../routes/orders')

function createMockStore(initial = {}) {
  const store = {
    products: { ...(initial.products || {}) },
    orders: { ...(initial.orders || {}) },
    metadata: { ...(initial.metadata || {}) },
  }

  const runFirestoreTransaction = async (cb) => {
    const draft = JSON.parse(JSON.stringify(store))
    const tx = {
      async get(col, id) {
        const doc = draft[col]?.[id]
        return doc ? { exists: true, id, data: doc } : { exists: false, id, data: null }
      },
      set(col, id, data, { mustNotExist = false } = {}) {
        if (mustNotExist && draft[col]?.[id]) {
          const err = new Error('Document already exists')
          err.httpStatus = 409
          throw err
        }
        draft[col] = draft[col] || {}
        draft[col][id] = data
      },
      update(col, id, partial) {
        if (!draft[col]?.[id]) throw new Error(`Missing doc ${col}/${id}`)
        draft[col][id] = { ...draft[col][id], ...partial }
      },
    }
    const res = await cb(tx)
    store.products = draft.products
    store.orders = draft.orders
    store.metadata = draft.metadata
    return res
  }

  return { store, runFirestoreTransaction }
}

async function withServer(router, fn) {
  const app = express()
  app.use(express.json())
  app.use('/api', router)
  const server = app.listen(0)
  const port = server.address().port
  const baseUrl = `http://127.0.0.1:${port}`
  try {
    await fn(baseUrl)
  } finally {
    await new Promise((r) => server.close(r))
  }
}

const SAMPLE_CATALOG = [
  { id: 'prod_sleep', slug: 'sleep-gummies', name: 'Sleep Well Gummies', category: 'Sleep', price: 580 },
]

const VALID_CUSTOMER = {
  name: 'Aarav Sharma',
  email: 'aarav@example.com',
  phone: '9876543210',
  address: '12 MG Road, Camp',
  city: 'Pune',
  state: 'Maharashtra',
  pincode: '411001',
}

test('POST /api/orders/create rejects unauthenticated requests with 401', async () => {
  const { runFirestoreTransaction } = createMockStore()
  const router = createOrdersRouter({
    verifyFirebaseUser: async () => ({ ok: false, status: 401, error: 'Sign-in authentication token required.' }),
    isServiceAccountConfigured: () => true,
    runFirestoreTransaction,
  })

  await withServer(router, async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/orders/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...VALID_CUSTOMER, items: [{ slug: 'sleep-gummies', quantity: 1 }] }),
    })
    assert.equal(res.status, 401)
  })
})

test('POST /api/orders/create ignores tampered client price, deducts stock atomically, and prevents duplicate deduction', async () => {
  const { store, runFirestoreTransaction } = createMockStore({
    products: { prod_sleep: { name: 'Sleep Well Gummies', stock: 10, price: 580 } },
  })
  const router = createOrdersRouter({
    verifyFirebaseUser: async () => ({ ok: true, uid: 'uid_cust_1', email: 'aarav@example.com' }),
    loadCatalogProducts: async () => SAMPLE_CATALOG,
    isServiceAccountConfigured: () => true,
    runFirestoreTransaction,
  })

  await withServer(router, async (baseUrl) => {
    // Attacker sends price: 1 and total: 1 — server must compute authoritative 580*2 = 1160 (free shipping >= 999)
    const body = {
      ...VALID_CUSTOMER,
      orderDocId: 'cod_attempt_123',
      items: [{ slug: 'sleep-gummies', quantity: 2, price: 1 }],
      total: 1,
      subtotal: 1,
      paymentStatus: 'cod_pending',
    }
    const res = await fetch(`${baseUrl}/api/orders/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const data = await res.json()
    assert.equal(res.status, 200)
    assert.equal(data.ok, true)
    assert.equal(data.totals.subtotal, 1160)
    assert.equal(data.totals.shipping, 0)
    assert.equal(data.totals.total, 1160)
    assert.equal(store.products.prod_sleep.stock, 8)
    assert.equal(store.orders.cod_attempt_123.total, 1160)
    assert.equal(store.orders.cod_attempt_123.createdByServer, true)

    // Retry with same deterministic orderDocId must be idempotent and NOT deduct stock twice
    const retryRes = await fetch(`${baseUrl}/api/orders/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const retryData = await retryRes.json()
    assert.equal(retryRes.status, 200)
    assert.equal(retryData.alreadyExists, true)
    assert.equal(store.products.prod_sleep.stock, 8)
  })
})

test('POST /api/orders/create blocks forged paymentStatus=paid without valid server HMAC token and allows valid HDFC token', async () => {
  const { store, runFirestoreTransaction } = createMockStore({
    products: { prod_sleep: { name: 'Sleep Well Gummies', stock: 5, price: 580 } },
  })
  const env = {
    HDFC_API_KEY: 'test_hdfc_secret_key',
    HDFC_MERCHANT_ID: 'SG7033',
    HDFC_BASE_URL: 'https://smartgateway.hdfcuat.bank.in',
  }
  const router = createOrdersRouter({
    verifyFirebaseUser: async () => ({ ok: true, uid: 'uid_cust_1', email: 'aarav@example.com' }),
    loadCatalogProducts: async () => SAMPLE_CATALOG,
    isServiceAccountConfigured: () => true,
    runFirestoreTransaction,
    env,
  })

  await withServer(router, async (baseUrl) => {
    // 1. Forged token rejected with 403
    const badRes = await fetch(`${baseUrl}/api/orders/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...VALID_CUSTOMER,
        items: [{ slug: 'sleep-gummies', quantity: 1 }],
        paymentStatus: 'paid',
        paymentMethod: 'HDFC SmartGateway',
        hdfcOrderId: 'PLS12345',
        paymentId: 'TXN999',
        verificationToken: 'deadbeef',
      }),
    })
    assert.equal(badRes.status, 403)
    assert.equal(store.products.prod_sleep.stock, 5)

    // 2. Valid HMAC token bound to wrong (smaller) paid amount must be REJECTED (prevents cart-swap exploit!)
    const underpaidToken = crypto
      .createHmac('sha256', env.HDFC_API_KEY)
      .update('hdfc_verified|PLS12345|TXN999|10000')
      .digest('hex')
    const underpaidRes = await fetch(`${baseUrl}/api/orders/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...VALID_CUSTOMER,
        items: [{ slug: 'sleep-gummies', quantity: 1 }],
        paymentStatus: 'paid',
        paymentMethod: 'HDFC SmartGateway',
        hdfcOrderId: 'PLS12345',
        paymentId: 'TXN999',
        verificationToken: underpaidToken,
      }),
    })
    assert.equal(underpaidRes.status, 403)
    const underpaidBody = await underpaidRes.json()
    assert.equal(underpaidBody.code, 'PAYMENT_AMOUNT_MISMATCH')
    assert.equal(store.products.prod_sleep.stock, 5)

    // 3. Valid HMAC token bound to exact server total (580 + 99 shipping = 679 INR = 67900 paise) succeeds
    const validToken = crypto
      .createHmac('sha256', env.HDFC_API_KEY)
      .update('hdfc_verified|PLS12345|TXN999|67900')
      .digest('hex')
    const okRes = await fetch(`${baseUrl}/api/orders/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...VALID_CUSTOMER,
        items: [{ slug: 'sleep-gummies', quantity: 1 }],
        paymentStatus: 'paid',
        paymentMethod: 'HDFC SmartGateway',
        hdfcOrderId: 'PLS12345',
        paymentId: 'TXN999',
        verificationToken: validToken,
      }),
    })
    const okData = await okRes.json()
    assert.equal(okRes.status, 200)
    assert.equal(okData.orderId, 'TXN999')
    assert.equal(store.products.prod_sleep.stock, 4)
    assert.equal(store.orders.TXN999.paymentStatus, 'paid')
  })
})

test('POST /api/orders/create rejects insufficient stock with 409 and rolls back cleanly', async () => {
  const { store, runFirestoreTransaction } = createMockStore({
    products: { prod_sleep: { name: 'Sleep Well Gummies', stock: 1, price: 580 } },
  })
  const router = createOrdersRouter({
    verifyFirebaseUser: async () => ({ ok: true, uid: 'uid_cust_1', email: 'aarav@example.com' }),
    loadCatalogProducts: async () => SAMPLE_CATALOG,
    isServiceAccountConfigured: () => true,
    runFirestoreTransaction,
  })

  await withServer(router, async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/orders/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...VALID_CUSTOMER,
        items: [{ slug: 'sleep-gummies', quantity: 3 }],
      }),
    })
    const data = await res.json()
    assert.equal(res.status, 409)
    assert.equal(data.code, 'INSUFFICIENT_STOCK')
    assert.equal(store.products.prod_sleep.stock, 1)
  })
})

test('POST /api/orders/:id/cancel and /return enforce ownership, status rules, and atomic single-use restock', async () => {
  const { store, runFirestoreTransaction } = createMockStore({
    products: { prod_sleep: { name: 'Sleep Well Gummies', stock: 8, price: 580 } },
    orders: {
      ord_pending: {
        userId: 'uid_owner',
        status: 'Pending',
        stockDeducted: true,
        stockRestored: false,
        items: [{ productId: 'prod_sleep', quantity: 2 }],
      },
      ord_delivered: {
        userId: 'uid_owner',
        status: 'Delivered',
        stockDeducted: true,
        stockRestored: false,
        items: [{ productId: 'prod_sleep', quantity: 1 }],
      },
    },
  })

  let activeUid = 'uid_attacker'
  const router = createOrdersRouter({
    verifyFirebaseUser: async () => ({ ok: true, uid: activeUid, email: 'user@example.com' }),
    isServiceAccountConfigured: () => true,
    runFirestoreTransaction,
  })

  await withServer(router, async (baseUrl) => {
    // Non-owner cannot cancel
    const stealRes = await fetch(`${baseUrl}/api/orders/ord_pending/cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'Hacker cancel' }),
    })
    assert.equal(stealRes.status, 403)
    assert.equal(store.products.prod_sleep.stock, 8)

    // Owner cancels Pending order -> stock restored once (8 -> 10)
    activeUid = 'uid_owner'
    const cancelRes = await fetch(`${baseUrl}/api/orders/ord_pending/cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'Changed my mind' }),
    })
    assert.equal(cancelRes.status, 200)
    assert.equal(store.products.prod_sleep.stock, 10)
    assert.equal(store.orders.ord_pending.status, 'Cancelled')
    assert.equal(store.orders.ord_pending.stockRestored, true)

    // Cannot return a non-delivered order; can return Delivered order
    const badReturn = await fetch(`${baseUrl}/api/orders/ord_pending/return`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'Damaged' }),
    })
    assert.equal(badReturn.status, 409)

    const goodReturn = await fetch(`${baseUrl}/api/orders/ord_delivered/return`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'Damaged seal' }),
    })
    assert.equal(goodReturn.status, 200)
    assert.equal(store.orders.ord_delivered.status, 'Return Requested')
  })
})
