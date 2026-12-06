const test = require('node:test')
const assert = require('node:assert/strict')
const waitlistRouter = require('../routes/waitlist')

const { verifyEmailDomainMx, checkWaitlistRateLimit } = waitlistRouter.helpers

test('verifyEmailDomainMx approves domain with MX records', async () => {
  const mockDns = {
    resolveMx: async () => [{ exchange: 'alt1.gmail-smtp-in.l.google.com', priority: 10 }],
    resolve4: async () => [],
  }
  const result = await verifyEmailDomainMx('gmail.com', mockDns)
  assert.deepEqual(result, { valid: true, dnsChecked: true })
})

test('verifyEmailDomainMx rejects domains with ENOTFOUND on MX and A lookup', async () => {
  const mockDns = {
    resolveMx: async () => {
      const err = new Error('Not found')
      err.code = 'ENOTFOUND'
      throw err
    },
    resolve4: async () => {
      const err = new Error('Not found')
      err.code = 'ENOTFOUND'
      throw err
    },
  }
  const result = await verifyEmailDomainMx('does-not-exist-xyz99.com', mockDns)
  assert.equal(result.valid, false)
})

test('verifyEmailDomainMx fails open on transient DNS timeouts', async () => {
  const mockDns = {
    resolveMx: async () => {
      const err = new Error('Timeout')
      err.code = 'ETIMEOUT'
      throw err
    },
  }
  const result = await verifyEmailDomainMx('gmail.com', mockDns)
  assert.deepEqual(result, { valid: true, dnsChecked: false })
})

test('checkWaitlistRateLimit limits abusive bursts per IP', () => {
  const ip = `waitlist-ip-${Date.now()}`
  assert.equal(checkWaitlistRateLimit(ip, 2, 60_000).allowed, true)
  assert.equal(checkWaitlistRateLimit(ip, 2, 60_000).allowed, true)
  assert.equal(checkWaitlistRateLimit(ip, 2, 60_000).allowed, false)
})
