const express = require('express')
const dns = require('dns').promises

const router = express.Router()

const rateBuckets = new Map()
function checkWaitlistRateLimit(ip, limit = 20, windowMs = 60_000) {
  const now = Date.now()
  if (rateBuckets.size > 5000) {
    for (const [key, entry] of rateBuckets.entries()) {
      if (now > entry.resetAt) rateBuckets.delete(key)
    }
  }
  const entry = rateBuckets.get(ip) || { count: 0, resetAt: now + windowMs }
  if (now > entry.resetAt) {
    entry.count = 0
    entry.resetAt = now + windowMs
  }
  entry.count += 1
  rateBuckets.set(ip, entry)
  return { allowed: entry.count <= limit }
}

async function verifyEmailDomainMx(domain, resolver = dns) {
  if (!domain) return { valid: false, reason: 'missing_domain' }
  const withTimeout = (promise) =>
    Promise.race([
      promise,
      new Promise((_, reject) => setTimeout(() => reject(new Error('DNS_TIMEOUT')), 2500)),
    ])

  try {
    const mxRecords = await withTimeout(resolver.resolveMx(domain))
    if (Array.isArray(mxRecords) && mxRecords.length > 0) {
      return { valid: true, dnsChecked: true }
    }
    return { valid: false, reason: 'no_mx_records' }
  } catch (err) {
    // ENOTFOUND / ENODATA means domain truly has no MX; check A record fallback per RFC 5321
    if (err && (err.code === 'ENODATA' || err.code === 'ENOTFOUND')) {
      try {
        const aRecords = await withTimeout(resolver.resolve4(domain))
        if (Array.isArray(aRecords) && aRecords.length > 0) {
          return { valid: true, dnsChecked: true }
        }
      } catch {
        // fall through to invalid domain response
      }
      return { valid: false, reason: 'invalid_domain' }
    }
    // Fail open on transient timeout/network issues so genuine users are never blocked
    return { valid: true, dnsChecked: false }
  }
}

const DISPOSABLE_OR_FAKE_DOMAINS = new Set([
  'mailinator.com',
  'tempmail.com',
  'temp-mail.org',
  'guerrillamail.com',
  '10minutemail.com',
  'yopmail.com',
  'trashmail.com',
  'sharklasers.com',
  'getnada.com',
  'fakeinbox.com',
  'dispostable.com',
  'example.com',
  'example.org',
  'example.net',
  'test.com',
  'test.in',
  'test.org',
  'xyz.com',
  'abc.com',
  'domain.com',
  'email.com',
  'fake.com',
  'invalid.com',
  'nowhere.com',
  'localhost.com',
])

const DUMMY_LOCAL_PARTS = new Set([
  'test',
  'testing',
  'fake',
  'dummy',
  'asdf',
  'qwerty',
  'abc',
  'xyz',
  '1234',
  'sample',
  'demo',
  'none',
  'na',
  'null',
  'admin',
  'noemail',
])

/**
 * POST /api/waitlist/validate
 * Performs lightweight zero-cost format + DNS MX check on email domains before Firestore write.
 */
router.post('/waitlist/validate', async (req, res) => {
  try {
    const rawIp = req.headers['x-forwarded-for'] || req.ip || 'unknown'
    const ip = String(rawIp).split(',')[0].trim() || 'unknown'
    if (!checkWaitlistRateLimit(ip).allowed) {
      return res.status(429).json({ valid: false, error: 'Too many attempts. Please wait a minute.' })
    }

    const email = String(req.body?.email || '').trim().toLowerCase()
    if (!email || !/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email)) {
      return res.status(400).json({ valid: false, error: 'Please enter a valid email address.' })
    }

    const [localPart, domain] = email.split('@')
    if (
      !localPart ||
      localPart.length < 2 ||
      /^\d+$/.test(localPart) ||
      DUMMY_LOCAL_PARTS.has(localPart) ||
      DISPOSABLE_OR_FAKE_DOMAINS.has(domain)
    ) {
      return res.status(400).json({ valid: false, error: 'Please enter a real personal or business email address.' })
    }

    const mxResult = await verifyEmailDomainMx(domain)
    if (!mxResult.valid) {
      return res.status(400).json({
        valid: false,
        error: `Email domain "${domain}" cannot receive emails. Please check for typos.`,
      })
    }

    return res.json({ valid: true, dnsChecked: mxResult.dnsChecked })
  } catch (err) {
    console.error('Waitlist validation error:', err)
    return res.json({ valid: true, dnsChecked: false })
  }
})

router.helpers = {
  checkWaitlistRateLimit,
  verifyEmailDomainMx,
}

module.exports = router
