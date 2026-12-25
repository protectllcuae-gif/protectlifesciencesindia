const test = require('node:test')
const assert = require('node:assert/strict')
const { generateBotReply } = require('../utils/whatsappBot')
const {
  isWithinQuietHoursIst,
  evaluateRefillReminderCandidates,
  normalizeWhatsAppPhone,
} = require('../utils/whatsappNotifications')

test('WhatsApp bot handles STOP opt-out, RESUBSCRIBE opt-in, and REORDER politely', () => {
  const stopReply = generateBotReply('STOP')
  assert.equal(stopReply.intent, 'opt_out')
  assert.equal(stopReply.optOutChange, 'opt_out')
  assert.match(stopReply.reply, /unsubscribed/i)

  const optInReply = generateBotReply('resubscribe')
  assert.equal(optInReply.intent, 'opt_in')
  assert.equal(optInReply.optOutChange, 'opt_in')

  const reorderReply = generateBotReply('REORDER')
  assert.equal(reorderReply.intent, 'reorder')
  assert.match(reorderReply.reply, /protectgummies\.com\/shop/i)
})

test('Quiet hours (IST) blocks late-night/early-morning notifications and allows daytime (numeric & HH:MM strings)', () => {
  const stringSettings = { quietHoursStartIst: '20:30', quietHoursEndIst: '09:30' }
  // 10:30 PM IST = 17:00 UTC -> quiet hours ACTIVE
  assert.equal(isWithinQuietHoursIst(new Date('2026-12-25T17:00:00Z')), true)
  assert.equal(isWithinQuietHoursIst(new Date('2026-12-25T17:00:00Z'), stringSettings), true)
  // 07:00 AM IST = 01:30 UTC -> quiet hours ACTIVE
  assert.equal(isWithinQuietHoursIst(new Date('2026-12-25T01:30:00Z')), true)
  assert.equal(isWithinQuietHoursIst(new Date('2026-12-25T01:30:00Z'), stringSettings), true)
  // 11:30 AM IST = 06:00 UTC -> daytime OK
  assert.equal(isWithinQuietHoursIst(new Date('2026-12-25T06:00:00Z')), false)
  assert.equal(isWithinQuietHoursIst(new Date('2026-12-25T06:00:00Z'), stringSettings), false)
})

test('evaluateRefillReminderCandidates enforces Day-25 window, opt-out, 1-per-order, and 21-day cooldown', () => {
  const now = new Date('2026-12-25T06:00:00Z') // 11:30 AM IST
  const daysAgo = (d) => now.getTime() - d * 86_400_000

  const orders = [
    // Eligible: 26 days old, opted in, delivered
    {
      id: 'ord_eligible_1',
      name: 'Riya Sharma',
      phone: '9820112233',
      status: 'Delivered',
      whatsappOptIn: true,
      createdAtMs: daysAgo(26),
      items: [{ name: 'Glutathione Gummies - Blueberry, 30 gummies' }],
    },
    // Duplicate same phone in batch -> should be deduplicated (never double message!)
    {
      id: 'ord_dup_same_phone',
      name: 'Riya Sharma',
      phone: '+91 9820112233',
      status: 'Delivered',
      whatsappOptIn: true,
      createdAtMs: daysAgo(27),
      items: [{ name: 'Vitamin C Gummies' }],
    },
    // Opted out at checkout -> skipped
    {
      id: 'ord_opted_out',
      name: 'Arjun',
      phone: '9820445566',
      status: 'Delivered',
      whatsappOptIn: false,
      createdAtMs: daysAgo(25),
      items: [{ name: 'Shilajit Gummies' }],
    },
    // Global STOP opt-out -> skipped
    {
      id: 'ord_global_stop',
      name: 'Neha',
      phone: '9820778899',
      status: 'Delivered',
      whatsappOptIn: true,
      createdAtMs: daysAgo(25),
      items: [{ name: 'Magnesium Gummies' }],
    },
    // Already reminded for this order -> skipped
    {
      id: 'ord_already_sent',
      name: 'Kabir',
      phone: '9811001122',
      status: 'Delivered',
      whatsappOptIn: true,
      refillReminderSentAt: '2026-12-20T06:00:00Z',
      createdAtMs: daysAgo(28),
      items: [{ name: 'Melatonin Gummies' }],
    },
    // Too early (10 days old) -> skipped
    {
      id: 'ord_too_recent',
      name: 'Meera',
      phone: '9833001122',
      status: 'Delivered',
      whatsappOptIn: true,
      createdAtMs: daysAgo(10),
      items: [{ name: 'Vitamin C Gummies' }],
    },
    // Cooldown active (reminded 5 days ago on another order) -> skipped
    {
      id: 'ord_cooldown',
      name: 'Dev',
      phone: '9844001122',
      status: 'Delivered',
      whatsappOptIn: true,
      createdAtMs: daysAgo(26),
      items: [{ name: 'Adult Multivitamin Gummies' }],
    },
  ]

  const res = evaluateRefillReminderCandidates(orders, {
    now,
    optOutPhones: new Set(['9820778899']),
    lastNotifiedByPhone: new Map([[normalizeWhatsAppPhone('9844001122'), daysAgo(5)]]),
  })

  assert.equal(res.quietHoursActive, false)
  assert.equal(res.eligible.length, 1)
  assert.equal(res.eligible[0].orderId, 'ord_eligible_1')
  assert.equal(res.eligible[0].firstName, 'Riya')
  assert.equal(res.eligible[0].productName, 'Glutathione Gummies')
  assert.equal(res.skipped.length, 6)
})
