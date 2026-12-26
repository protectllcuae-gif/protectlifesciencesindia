const EMAIL_TYPO_SUGGESTIONS = {
  'gmial.com': 'gmail.com',
  'gmal.com': 'gmail.com',
  'gamil.com': 'gmail.com',
  'gnail.com': 'gmail.com',
  'gmail.con': 'gmail.com',
  'gmail.co': 'gmail.com',
  'gmaill.com': 'gmail.com',
  'yaho.com': 'yahoo.com',
  'yahoo.con': 'yahoo.com',
  'yhoo.com': 'yahoo.com',
  'hotmal.com': 'hotmail.com',
  'hotmai.com': 'hotmail.com',
  'outlok.com': 'outlook.com',
  'outlook.con': 'outlook.com',
  'icloud.con': 'icloud.com',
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
  'sample',
  'demo',
  'abc',
  'abcd',
  'abcde',
  'xyz',
  'qwerty',
  'asdf',
  'asdfgh',
  'user',
  'admin',
  'null',
  'none',
  'noreply',
  'no-reply',
  'example',
])

const SEQUENTIAL_BLOCKLIST = new Set([
  '0123456789',
  '1234567890',
  '9876543210',
  '0987654321',
  '1234512345',
])

export function validateWhatsAppNumber(rawPhone) {
  const trimmed = String(rawPhone || '').trim()
  const digits = trimmed.replace(/\D/g, '')
  if (!digits) {
    return { valid: false, error: 'Please enter your WhatsApp number.' }
  }

  let national = digits
  let isIndia = false
  if (digits.length === 10 && !trimmed.startsWith('+')) {
    isIndia = true
  } else if (digits.length === 11 && digits.startsWith('0')) {
    national = digits.slice(1)
    isIndia = true
  } else if (digits.length === 12 && digits.startsWith('91')) {
    national = digits.slice(2)
    isIndia = true
  }

  const checkCore = isIndia ? national : digits
  if (/^(\d)\1{6,}$/.test(checkCore) || SEQUENTIAL_BLOCKLIST.has(checkCore)) {
    return { valid: false, error: 'Please enter a valid real WhatsApp number.' }
  }

  if (isIndia) {
    if (!/^[6-9]\d{9}$/.test(national)) {
      return { valid: false, error: 'Enter a valid 10-digit Indian WhatsApp number (starts with 6–9).' }
    }
    return { valid: true, formatted: `+91 ${national}` }
  }

  if (digits.length < 8 || digits.length > 15 || !trimmed.startsWith('+')) {
    return {
      valid: false,
      error: 'Enter a valid 10-digit WhatsApp number or include country code (e.g. +971...).',
    }
  }

  return { valid: true, formatted: `+${digits}` }
}

export function validateWaitlistEmail(rawEmail) {
  const clean = String(rawEmail || '').trim().toLowerCase()
  if (!clean || !/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(clean)) {
    return { valid: false, error: 'Please enter a valid email address.' }
  }

  const [localPart, domain] = clean.split('@')
  if (!localPart || !domain || domain.includes('..')) {
    return { valid: false, error: 'Please enter a valid email address.' }
  }

  if (EMAIL_TYPO_SUGGESTIONS[domain]) {
    return {
      valid: false,
      error: `Did you mean ${localPart}@${EMAIL_TYPO_SUGGESTIONS[domain]}? Please check for typos.`,
    }
  }

  if (DISPOSABLE_OR_FAKE_DOMAINS.has(domain)) {
    return {
      valid: false,
      error: 'Please enter a real personal or business email address.',
    }
  }

  if (
    localPart.length < 2 ||
    /^\d+$/.test(localPart) ||
    /^(.)\1+$/.test(localPart) ||
    DUMMY_LOCAL_PARTS.has(localPart)
  ) {
    return {
      valid: false,
      error: 'Please enter a real personal or business email address.',
    }
  }

  return { valid: true, email: clean }
}

export function validateWaitlistLead(input, { requireWhatsApp = true } = {}) {
  const name = String(input?.name || '').trim()
  if (name.length < 2 || !/[a-zA-Z]{2,}/.test(name)) {
    return { valid: false, error: 'Please enter your full name.' }
  }

  let formattedWhatsApp = ''
  const rawWa = String(input?.whatsapp || '').trim()
  if (requireWhatsApp || rawWa.length > 0) {
    const waCheck = validateWhatsAppNumber(rawWa)
    if (!waCheck.valid) {
      return { valid: false, error: waCheck.error }
    }
    formattedWhatsApp = waCheck.formatted
  }

  const emailCheck = validateWaitlistEmail(input?.email)
  if (!emailCheck.valid) {
    return { valid: false, error: emailCheck.error }
  }

  return {
    valid: true,
    lead: {
      name,
      whatsapp: formattedWhatsApp,
      email: emailCheck.email,
    },
  }
}
