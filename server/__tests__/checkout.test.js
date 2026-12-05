const test = require('node:test')
const assert = require('node:assert/strict')
const checkoutRouter = require('../routes/checkout')

const { calculateCheckoutTotals, checkRateLimit } = checkoutRouter.helpers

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
