const test = require('node:test')
const assert = require('node:assert/strict')
const {
  buildMetaCapiPayload,
  evaluateAbandonedSessions,
  deriveOrderLifecycleStatuses,
} = require('../utils/analyticsEngine')

test('buildMetaCapiPayload hashes PII with SHA-256 and preserves exact event_id for deduplication', () => {
  const built = buildMetaCapiPayload(
    {
      eventName: 'Purchase',
      eventId: 'meta_purchase_abc123',
      eventSourceUrl: 'https://www.protectgummies.com/checkout',
      userData: {
        email: 'Buyer@Example.com',
        phone: '9876543210',
        name: 'Aarav Sharma',
        userId: 'uid_999',
        fbc: 'fb.1.1700000000.test',
      },
      customData: {
        currency: 'INR',
        value: 1160,
        content_ids: ['glutathione', 'vitamin-c'],
        order_id: 'ORD_1001',
      },
    },
    { clientIp: '203.0.113.10', userAgent: 'Mozilla/5.0' }
  )

  assert.equal(built.ok, true)
  const ev = built.payload.data[0]
  assert.equal(ev.event_name, 'Purchase')
  assert.equal(ev.event_id, 'meta_purchase_abc123')
  assert.equal(ev.custom_data.value, 1160)
  assert.deepEqual(ev.custom_data.content_ids, ['glutathione', 'vitamin-c'])
  // Raw PII must NEVER be sent unhashed
  assert.notEqual(ev.user_data.em[0], 'buyer@example.com')
  assert.equal(ev.user_data.em[0].length, 64)
  assert.equal(ev.user_data.ph[0].length, 64)
})

test('evaluateAbandonedSessions enforces 60m cart, 30m checkout, order DB recheck, and marketing consent', () => {
  const nowMs = Date.parse('2026-12-24T12:00:00Z')
  const minsAgo = (m) => new Date(nowMs - m * 60_000).toISOString()

  const sessions = [
    // 1. Cart inactive 70 min, no order, consented -> abandoned_cart & follow-up eligible
    { sessionId: 's1', stage: 'cart', email: 'a@test.com', cartValue: 580, marketingConsent: true, createdAt: minsAgo(75), updatedAt: minsAgo(70) },
    // 2. Cart inactive 40 min -> still active_cart (< 60m)
    { sessionId: 's2', stage: 'cart', email: 'b@test.com', cartValue: 580, marketingConsent: true, createdAt: minsAgo(45), updatedAt: minsAgo(40) },
    // 3. Checkout payment_failed 35 min ago, no consent -> abandoned_checkout, NOT follow-up eligible
    { sessionId: 's3', stage: 'payment_failed', paymentErrorCode: 'PAYMENT_BANK_FAILED', email: 'c@test.com', cartValue: 1160, marketingConsent: false, createdAt: minsAgo(40), updatedAt: minsAgo(35) },
    // 4. Checkout 50 min ago, BUT order exists in DB -> order_placed (NOT abandoned!)
    { sessionId: 's4', stage: 'delivery_completed', userId: 'u4', email: 'd@test.com', cartValue: 580, marketingConsent: true, createdAt: minsAgo(55), updatedAt: minsAgo(50) },
  ]
  const orders = [
    { id: 'ord_4', userId: 'u4', email: 'd@test.com', status: 'Pending', createdAt: minsAgo(48) },
  ]

  const result = evaluateAbandonedSessions(sessions, orders, { nowMs })
  assert.equal(result.summary.abandoned_cart, 1)
  assert.equal(result.summary.active_cart, 1)
  assert.equal(result.summary.abandoned_checkout, 1)
  assert.equal(result.summary.order_placed, 1)
  assert.equal(result.summary.payment_error_dropoffs, 1)
  assert.equal(result.summary.followUpEligibleCount, 1)
})

test('deriveOrderLifecycleStatuses never counts pending COD orders as collected revenue', () => {
  const codPending = deriveOrderLifecycleStatuses(
    { status: 'Pending', paymentMethod: 'WhatsApp / COD', paymentStatus: 'cod_pending', total: 1160 },
    'Pickup Scheduled'
  )
  assert.equal(codPending.isCod, true)
  assert.equal(codPending.deliveryStatus, 'pickup_scheduled')
  assert.equal(codPending.codRemittanceStatus, 'pending_delivery')
  assert.equal(codPending.collectedRevenue, 0)
  assert.equal(codPending.pendingCodAmount, 1160)

  const codDelivered = deriveOrderLifecycleStatuses(
    { status: 'Delivered', paymentMethod: 'WhatsApp / COD', paymentStatus: 'cod_pending', total: 1160 },
    'Delivered'
  )
  assert.equal(codDelivered.deliveryStatus, 'delivered')
  assert.equal(codDelivered.paymentStatus, 'cod_collected')
  assert.equal(codDelivered.collectedRevenue, 1160)

  const codRto = deriveOrderLifecycleStatuses(
    { status: 'Returned', paymentMethod: 'WhatsApp / COD', paymentStatus: 'cod_pending', total: 1160 },
    'RTO Delivered'
  )
  assert.equal(codRto.deliveryStatus, 'rto_completed')
  assert.equal(codRto.codRemittanceStatus, 'not_collected_cancelled_rto')
  assert.equal(codRto.collectedRevenue, 0)
})
