const crypto = require('crypto')
const https = require('https')
const http = require('http')

const DEFAULT_HDFC_UAT_URL = 'https://smartgateway.hdfcuat.bank.in'

function requestWithFreshSocket({ url, method = 'GET', headers = {}, body = null, timeoutMs = 15000 }) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url)
    const lib = parsed.protocol === 'http:' ? http : https
    const finalHeaders = {
      Connection: 'close',
      'User-Agent': 'ProtectLifeSciences/1.0',
      'Accept-Encoding': 'identity',
      ...headers,
    }
    let payloadBuf = null
    if (body !== null && body !== undefined) {
      payloadBuf = Buffer.isBuffer(body) ? body : Buffer.from(String(body), 'utf8')
      finalHeaders['Content-Length'] = String(payloadBuf.length)
    }
    const req = lib.request(
      {
        protocol: parsed.protocol,
        hostname: parsed.hostname,
        port: parsed.port || (parsed.protocol === 'http:' ? 80 : 443),
        path: `${parsed.pathname}${parsed.search}`,
        method,
        headers: finalHeaders,
        agent: false, // fresh TLS socket avoids Undici keep-alive stalls against HDFC edge
      },
      (res) => {
        const chunks = []
        res.on('data', (c) => chunks.push(c))
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8')
          let json = {}
          try {
            json = text ? JSON.parse(text) : {}
          } catch {
            json = {}
          }
          resolve({ ok: (res.statusCode || 500) < 400, status: res.statusCode || 500, json })
        })
      }
    )
    req.setTimeout(timeoutMs, () => {
      const timeoutErr = new Error('HDFC SmartGateway request timed out')
      timeoutErr.code = 'HDFC_TIMEOUT'
      timeoutErr.httpStatus = 504
      req.destroy(timeoutErr)
    })
    req.on('error', reject)
    if (payloadBuf) req.write(payloadBuf)
    req.end()
  })
}

function getHdfcConfig(env = process.env) {
  const baseUrlRaw = String(env.HDFC_BASE_URL || DEFAULT_HDFC_UAT_URL).trim()
  const baseUrl = baseUrlRaw.replace(/\/+$/, '')
  const merchantId = String(env.HDFC_MERCHANT_ID || '').trim()
  const apiKey = String(env.HDFC_API_KEY || '').trim()
  const paymentPageClientId = String(env.HDFC_PAYMENT_PAGE_CLIENT_ID || '').trim()
  const rawRespKey = String(env.HDFC_RESPONSE_KEY || '').trim()
  const responseKey = rawRespKey && !rawRespKey.startsWith('*') ? rawRespKey : ''
  const webhookUsername = String(env.HDFC_WEBHOOK_USERNAME || '').trim()
  const webhookPassword = String(env.HDFC_WEBHOOK_PASSWORD || '').trim()
  const codOnly = String(env.COD_ONLY_MODE || '').toLowerCase() === 'true'
  const enabled = !codOnly && String(env.HDFC_ENABLED ?? 'true').toLowerCase() !== 'false'
  const primary = String(env.HDFC_PRIMARY_GATEWAY ?? 'true').toLowerCase() !== 'false'
  const isUat = /uat|sandbox/i.test(baseUrl)

  return {
    baseUrl,
    merchantId,
    apiKey,
    paymentPageClientId,
    responseKey,
    webhookUsername,
    webhookPassword,
    codOnly,
    enabled,
    primary,
    mode: isUat ? 'test' : 'live',
    configured: Boolean(enabled && merchantId && apiKey && paymentPageClientId),
  }
}

function buildHdfcAuthHeader(apiKey) {
  return `Basic ${Buffer.from(`${apiKey}:`, 'utf8').toString('base64')}`
}

function sanitizeHdfcOrderId(raw) {
  const cleaned = String(raw || `PLS${Date.now()}`)
    .replace(/[^A-Za-z0-9_-]/g, '')
    .slice(0, 21)
  return cleaned.length >= 4 ? cleaned : `PLS${Date.now()}`.slice(0, 21)
}

function signHdfcSessionToken({ orderId, amountInr, subtotal, discount, shipping }, apiKey) {
  if (!apiKey) return ''
  const payload = `${orderId}|${Number(amountInr).toFixed(2)}|${Number(subtotal || 0)}|${Number(discount || 0)}|${Number(shipping || 0)}`
  const sig = crypto.createHmac('sha256', apiKey).update(payload).digest('hex')
  return Buffer.from(JSON.stringify({ payload, sig }), 'utf8').toString('base64url')
}

function verifyHdfcSessionToken(token, orderId, apiKey) {
  if (!token || !apiKey) return null
  try {
    const parsed = JSON.parse(Buffer.from(String(token), 'base64url').toString('utf8'))
    if (!parsed?.payload || !parsed?.sig) return null
    const expected = crypto.createHmac('sha256', apiKey).update(parsed.payload).digest('hex')
    const a = Buffer.from(expected, 'hex')
    const b = Buffer.from(String(parsed.sig), 'hex')
    if (a.length === 0 || a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null
    }
    const [tokOrderId, amountStr, subtotalStr, discountStr, shippingStr] = String(parsed.payload).split('|')
    if (tokOrderId !== String(orderId)) return null
    return {
      orderId: tokOrderId,
      amountInr: Number(amountStr),
      subtotal: Number(subtotalStr),
      discount: Number(discountStr),
      shipping: Number(shippingStr),
    }
  } catch {
    return null
  }
}

function verifyHdfcCallbackSignature(params = {}, responseKey = '') {
  if (!responseKey || !params || typeof params !== 'object') return false
  const providedSig = String(params.signature || '').trim()
  if (!providedSig) return false

  const entries = Object.entries(params)
    .filter(([k, v]) => k !== 'signature' && k !== 'signature_algorithm' && v !== undefined && v !== null)
    .sort(([a], [b]) => a.localeCompare(b))

  const encodedStr = entries
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&')
  const rawStr = entries.map(([k, v]) => `${k}=${String(v)}`).join('&')

  for (const candidate of [encodedStr, rawStr]) {
    const decodedCandidate = encodeURIComponent(candidate)
    for (const input of [candidate, decodedCandidate]) {
      const hexDigest = crypto.createHmac('sha256', responseKey).update(input).digest('hex')
      const b64Digest = crypto.createHmac('sha256', responseKey).update(input).digest('base64')
      for (const expected of [hexDigest, b64Digest]) {
        const expBuf = Buffer.from(expected, 'utf8')
        const provBuf = Buffer.from(providedSig, 'utf8')
        if (expBuf.length === provBuf.length && crypto.timingSafeEqual(expBuf, provBuf)) {
          return true
        }
      }
    }
  }
  return false
}

function verifyHdfcWebhookBasicAuth(authHeader, config = getHdfcConfig()) {
  if (!config.webhookUsername || !config.webhookPassword) {
    // Fail closed by default so missing webhook credentials never bypass authentication
    const allowUnsigned = process.env.ALLOW_UNSIGNED_WEBHOOKS === 'true' || process.env.NODE_ENV === 'test'
    return { ok: allowUnsigned, checked: !allowUnsigned }
  }
  const raw = String(authHeader || '')
  if (!raw.startsWith('Basic ')) {
    return { ok: false, checked: true }
  }
  const expected = Buffer.from(`${config.webhookUsername}:${config.webhookPassword}`, 'utf8').toString('base64')
  const a = Buffer.from(expected, 'utf8')
  const b = Buffer.from(raw.slice(6).trim(), 'utf8')
  const matches = a.length > 0 && a.length === b.length && crypto.timingSafeEqual(a, b)
  return { ok: matches, checked: true }
}

function normalizePhone10(val) {
  const digits = String(val || '').replace(/\D/g, '')
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2)
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1)
  return digits.slice(-10)
}

async function createHdfcSession(
  { orderId, amountInr, customer = {}, returnUrl, description = 'Protect Life Sciences Order' },
  { config = getHdfcConfig(), fetchImpl = null } = {}
) {
  if (!config.configured) {
    const err = new Error('HDFC SmartGateway credentials are not configured on the server.')
    err.httpStatus = 500
    throw err
  }

  const parsedAmount = Number(amountInr)
  if (!Number.isFinite(parsedAmount) || parsedAmount < 1) {
    const err = new Error('Order amount must be at least ₹1.00.')
    err.httpStatus = 400
    throw err
  }

  const safeOrderId = sanitizeHdfcOrderId(orderId)
  const fullName = String(customer.name || 'Customer').trim()
  const nameParts = fullName.split(/\s+/).filter(Boolean)
  const firstName = (nameParts[0] || 'Customer').slice(0, 48)
  const lastName = (nameParts.slice(1).join(' ') || 'PLS').slice(0, 48)
  const phone = normalizePhone10(customer.phone) || '9999999999'
  const email = String(customer.email || 'customer@protectgummies.com').trim()
  const customerId = String(customer.id || phone || email)
    .replace(/[^A-Za-z0-9_@.-]/g, '')
    .slice(0, 48)

  const targetUrl = `${config.baseUrl}/session`
  const reqHeaders = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    Authorization: buildHdfcAuthHeader(config.apiKey),
    'x-merchantid': config.merchantId,
    'x-customerid': customerId,
  }
  const reqBody = JSON.stringify({
    order_id: safeOrderId,
    amount: parsedAmount.toFixed(2),
    customer_id: customerId,
    customer_email: email,
    customer_phone: phone,
    payment_page_client_id: config.paymentPageClientId,
    action: 'paymentPage',
    return_url: returnUrl,
    description: String(description).slice(0, 120),
    first_name: firstName,
    last_name: lastName,
  })

  let ok, status, data
  if (typeof fetchImpl === 'function') {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 20000)
    try {
      const res = await fetchImpl(targetUrl, {
        method: 'POST',
        headers: reqHeaders,
        body: reqBody,
        signal: controller.signal,
      })
      ok = res.ok
      status = res.status
      data = await res.json().catch(() => ({}))
    } finally {
      clearTimeout(timer)
    }
  } else {
    const resp = await requestWithFreshSocket({
      url: targetUrl,
      method: 'POST',
      headers: reqHeaders,
      body: reqBody,
      timeoutMs: 20000,
    })
    ok = resp.ok
    status = resp.status
    data = resp.json
  }

  const sessionUrl = data?.payment_links?.web || data?.payment_links?.mobile || ''
  if (!ok || !sessionUrl) {
    const err = new Error(
      data?.error_message || data?.message || 'Failed to create HDFC SmartGateway payment session.'
    )
    err.httpStatus = status === 401 ? 401 : status >= 400 ? status : 500
    err.hdfcResponse = data
    throw err
  }

  return {
    hdfcOrderId: data.id || safeOrderId,
    orderId: data.order_id || safeOrderId,
    status: data.status || 'NEW',
    sessionUrl,
    sdkPayload: data.sdk_payload || null,
  }
}

async function fetchHdfcOrderStatus(orderId, { config = getHdfcConfig(), fetchImpl = null } = {}) {
  if (!config.configured) {
    const err = new Error('HDFC SmartGateway credentials are not configured on the server.')
    err.httpStatus = 500
    throw err
  }
  const safeOrderId = sanitizeHdfcOrderId(orderId)
  const targetUrl = `${config.baseUrl}/orders/${encodeURIComponent(safeOrderId)}`
  const reqHeaders = {
    Accept: 'application/json',
    Authorization: buildHdfcAuthHeader(config.apiKey),
    'x-merchantid': config.merchantId,
  }

  let ok, statusCode, data
  if (typeof fetchImpl === 'function') {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 15000)
    try {
      const res = await fetchImpl(targetUrl, {
        method: 'GET',
        headers: reqHeaders,
        signal: controller.signal,
      })
      ok = res.ok
      statusCode = res.status
      data = await res.json().catch(() => ({}))
    } finally {
      clearTimeout(timer)
    }
  } else {
    let resp = null
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        resp = await requestWithFreshSocket({
          url: targetUrl,
          method: 'GET',
          headers: reqHeaders,
          timeoutMs: 7000,
        })
        break
      } catch (err) {
        if (attempt === 1) throw err
        await new Promise((r) => setTimeout(r, 1000))
      }
    }
    ok = resp.ok
    statusCode = resp.status
    data = resp.json
  }

  if (!ok) {
    const err = new Error(data?.error_message || data?.message || 'Failed to query HDFC order status.')
    err.httpStatus = statusCode >= 400 ? statusCode : 500
    err.hdfcResponse = data
    throw err
  }

  const statusInfo = classifyHdfcStatus(data.status)

  return {
    orderId: data.order_id || safeOrderId,
    hdfcOrderId: data.id || safeOrderId,
    txnId: data.txn_id || data.txn_detail?.txn_id || data.id || safeOrderId,
    status: statusInfo.status,
    statusId: data.status_id ?? null,
    amount: Number(data.amount || 0),
    currency: data.currency || 'INR',
    paymentMethodType: data.payment_method_type || null,
    paymentMethod: data.payment_method || null,
    bankErrorMessage:
      data.bank_error_message ||
      data.txn_detail?.error_message ||
      data.error_message ||
      null,
    isPaid: statusInfo.isPaid,
    isPending: statusInfo.isPending,
    isCancelled: statusInfo.isCancelled,
    isFailed: statusInfo.isFailed,
    raw: data,
  }
}

function classifyHdfcStatus(rawStatus) {
  const status = String(rawStatus || 'UNKNOWN').toUpperCase()
  const isPaid = status === 'CHARGED'
  const isPending = ['PENDING', 'PENDING_VBV', 'AUTHORIZING', 'STARTED'].includes(status)
  const isCancelled = ['NEW', 'USER_DROPPED', 'CANCELLED'].includes(status)
  const isFailed = !isPaid && !isPending && !isCancelled
  return { status, isPaid, isPending, isCancelled, isFailed }
}

module.exports = {
  getHdfcConfig,
  buildHdfcAuthHeader,
  sanitizeHdfcOrderId,
  signHdfcSessionToken,
  verifyHdfcSessionToken,
  verifyHdfcCallbackSignature,
  verifyHdfcWebhookBasicAuth,
  classifyHdfcStatus,
  createHdfcSession,
  fetchHdfcOrderStatus,
}
