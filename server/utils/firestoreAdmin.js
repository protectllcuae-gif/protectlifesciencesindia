const crypto = require('crypto')
const fs = require('fs')

const TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token'
const FIRESTORE_SCOPE = 'https://www.googleapis.com/auth/datastore'
const DEFAULT_FETCH_TIMEOUT_MS = 5500

async function fetchWithTimeout(fetchImpl, url, options = {}, timeoutMs = DEFAULT_FETCH_TIMEOUT_MS) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetchImpl(url, { ...options, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

let tokenCache = { key: null, accessToken: null, expiresAt: 0 }

function clearTokenCache() {
  tokenCache = { key: null, accessToken: null, expiresAt: 0 }
}

function base64UrlEncode(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(String(input), 'utf8')
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_')
}

function normalizePrivateKey(raw) {
  if (!raw) return ''
  return String(raw).replace(/\\n/g, '\n').trim()
}

function loadServiceAccountConfig(env = process.env) {
  const fallbackProjectId = String(env.FIREBASE_PROJECT_ID || env.VITE_FIREBASE_PROJECT_ID || '').trim()

  const rawJson = String(env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim()
  if (rawJson) {
    try {
      const decoded = rawJson.startsWith('{')
        ? rawJson
        : Buffer.from(rawJson, 'base64').toString('utf8')
      const parsed = JSON.parse(decoded)
      const clientEmail = String(parsed.client_email || '').trim()
      const privateKey = normalizePrivateKey(parsed.private_key)
      const projectId = String(parsed.project_id || fallbackProjectId).trim()
      if (clientEmail && privateKey && projectId) {
        return { configured: true, clientEmail, privateKey, projectId }
      }
    } catch {
      // fall through to individual env vars
    }
  }

  const clientEmail = String(env.FIREBASE_CLIENT_EMAIL || '').trim()
  const privateKey = normalizePrivateKey(env.FIREBASE_PRIVATE_KEY)
  if (clientEmail && privateKey && fallbackProjectId) {
    return { configured: true, clientEmail, privateKey, projectId: fallbackProjectId }
  }

  const saPath = String(env.FIREBASE_SERVICE_ACCOUNT_PATH || '').trim()
  if (saPath && fs.existsSync(saPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(saPath, 'utf8'))
      const fileEmail = String(parsed.client_email || '').trim()
      const fileKey = normalizePrivateKey(parsed.private_key)
      const fileProj = String(parsed.project_id || fallbackProjectId).trim()
      if (fileEmail && fileKey && fileProj) {
        return { configured: true, clientEmail: fileEmail, privateKey: fileKey, projectId: fileProj }
      }
    } catch {
      // ignore invalid local file
    }
  }

  return { configured: false, clientEmail: '', privateKey: '', projectId: fallbackProjectId }
}

function isServiceAccountConfigured(env = process.env) {
  return loadServiceAccountConfig(env).configured
}

function createSignedJwt(clientEmail, privateKey, nowSec = Math.floor(Date.now() / 1000)) {
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const claimSet = base64UrlEncode(
    JSON.stringify({
      iss: clientEmail,
      scope: FIRESTORE_SCOPE,
      aud: TOKEN_ENDPOINT,
      exp: nowSec + 3600,
      iat: nowSec,
    })
  )
  const unsigned = `${header}.${claimSet}`
  const signer = crypto.createSign('RSA-SHA256')
  signer.update(unsigned)
  signer.end()
  const signature = base64UrlEncode(signer.sign(privateKey))
  return `${unsigned}.${signature}`
}

async function getAccessToken({ env = process.env, fetchImpl = global.fetch } = {}) {
  const cfg = loadServiceAccountConfig(env)
  if (!cfg.configured) {
    const err = new Error('Firebase Admin Service Account is not configured on the server.')
    err.code = 'SERVER_ADMIN_UNCONFIGURED'
    err.httpStatus = 503
    throw err
  }

  const cacheKey = `${cfg.projectId}:${cfg.clientEmail}`
  const now = Date.now()
  if (tokenCache.key === cacheKey && tokenCache.accessToken && now < tokenCache.expiresAt) {
    return { accessToken: tokenCache.accessToken, projectId: cfg.projectId }
  }

  const assertion = createSignedJwt(cfg.clientEmail, cfg.privateKey)
  const body = new URLSearchParams({
    grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
    assertion,
  }).toString()

  const res = await fetchWithTimeout(fetchImpl, TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok || !data.access_token) {
    const err = new Error(data.error_description || data.error || 'Failed to mint Google OAuth access token.')
    err.code = 'SERVER_AUTH_TOKEN_FAILED'
    err.httpStatus = 502
    throw err
  }

  const ttlMs = Math.max(60, Number(data.expires_in || 3600) - 300) * 1000
  tokenCache = {
    key: cacheKey,
    accessToken: data.access_token,
    expiresAt: now + ttlMs,
  }
  return { accessToken: data.access_token, projectId: cfg.projectId }
}

function toFirestoreValue(val) {
  if (val === null || val === undefined) return { nullValue: null }
  if (val instanceof Date) return { timestampValue: val.toISOString() }
  if (typeof val === 'boolean') return { booleanValue: val }
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return { integerValue: '0' }
    if (Number.isInteger(val)) return { integerValue: String(val) }
    return { doubleValue: val }
  }
  if (typeof val === 'string') return { stringValue: val }
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map((item) => toFirestoreValue(item)) } }
  }
  if (typeof val === 'object') {
    if (val.__firestoreTimestamp === true) {
      return { timestampValue: val.iso || new Date().toISOString() }
    }
    const fields = {}
    for (const [k, v] of Object.entries(val)) {
      if (v === undefined) continue
      fields[k] = toFirestoreValue(v)
    }
    return { mapValue: { fields } }
  }
  return { stringValue: String(val) }
}

function toFirestoreFields(obj = {}) {
  const fields = {}
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined) continue
    fields[k] = toFirestoreValue(v)
  }
  return fields
}

function fromFirestoreValue(v) {
  if (!v || typeof v !== 'object') return null
  if ('nullValue' in v) return null
  if ('booleanValue' in v) return Boolean(v.booleanValue)
  if ('integerValue' in v) return Number(v.integerValue)
  if ('doubleValue' in v) return Number(v.doubleValue)
  if ('stringValue' in v) return String(v.stringValue)
  if ('timestampValue' in v) return String(v.timestampValue)
  if ('arrayValue' in v) {
    const arr = Array.isArray(v.arrayValue?.values) ? v.arrayValue.values : []
    return arr.map((item) => fromFirestoreValue(item))
  }
  if ('mapValue' in v) {
    const out = {}
    for (const [k, child] of Object.entries(v.mapValue?.fields || {})) {
      out[k] = fromFirestoreValue(child)
    }
    return out
  }
  return null
}

function fromFirestoreDoc(docJson) {
  if (!docJson || !docJson.fields) return null
  const out = {}
  for (const [k, v] of Object.entries(docJson.fields)) {
    out[k] = fromFirestoreValue(v)
  }
  const id = docJson.name ? docJson.name.split('/').pop() : ''
  return { id, data: out }
}

function serverTimestampMarker(date = new Date()) {
  return { __firestoreTimestamp: true, iso: date.toISOString() }
}

/**
 * Runs an atomic read-write Firestore transaction over the official Firestore REST API.
 * Supports `tx.get(collection, docId)`, `tx.set(collection, docId, data)`,
 * and `tx.update(collection, docId, partialData)`.
 */
async function executeSingleTransaction(callback, { env = process.env, fetchImpl = global.fetch } = {}) {
  const { accessToken, projectId } = await getAccessToken({ env, fetchImpl })
  const dbBase = `projects/${projectId}/databases/(default)/documents`
  const apiBase = `https://firestore.googleapis.com/v1/${dbBase}`
  const headers = {
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  }

  const beginRes = await fetchWithTimeout(fetchImpl, `${apiBase}:beginTransaction`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ options: { readWrite: {} } }),
  })
  const beginData = await beginRes.json().catch(() => ({}))
  if (!beginRes.ok || !beginData.transaction) {
    const err = new Error(beginData?.error?.message || 'Failed to start Firestore transaction.')
    err.code = 'FIRESTORE_TX_BEGIN_FAILED'
    err.httpStatus = 502
    throw err
  }
  const transaction = beginData.transaction
  const writes = []

  const tx = {
    async get(collectionName, docId) {
      const url = `${apiBase}/${encodeURIComponent(collectionName)}/${encodeURIComponent(docId)}?transaction=${encodeURIComponent(transaction)}`
      const res = await fetchWithTimeout(fetchImpl, url, { method: 'GET', headers })
      if (res.status === 404) {
        return { exists: false, id: docId, data: null }
      }
      const json = await res.json().catch(() => null)
      if (!res.ok) {
        const err = new Error(json?.error?.message || `Failed to read ${collectionName}/${docId}`)
        err.httpStatus = 502
        throw err
      }
      const parsed = fromFirestoreDoc(json)
      return { exists: Boolean(parsed), id: docId, data: parsed?.data || null }
    },

    set(collectionName, docId, data, { mustNotExist = false } = {}) {
      const write = {
        update: {
          name: `${dbBase}/${collectionName}/${docId}`,
          fields: toFirestoreFields(data),
        },
      }
      if (mustNotExist) {
        write.currentDocument = { exists: false }
      }
      writes.push(write)
    },

    update(collectionName, docId, partialData) {
      const cleanKeys = Object.keys(partialData).filter((k) => partialData[k] !== undefined)
      writes.push({
        update: {
          name: `${dbBase}/${collectionName}/${docId}`,
          fields: toFirestoreFields(partialData),
        },
        updateMask: { fieldPaths: cleanKeys },
        currentDocument: { exists: true },
      })
    },
  }

  try {
    const result = await callback(tx)
    const commitRes = await fetchWithTimeout(fetchImpl, `${apiBase}:commit`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ transaction, writes }),
    })
    const commitData = await commitRes.json().catch(() => ({}))
    if (!commitRes.ok) {
      const err = new Error(commitData?.error?.message || 'Failed to commit Firestore transaction.')
      err.code = commitRes.status === 409 ? 'FIRESTORE_TX_CONFLICT' : 'FIRESTORE_TX_COMMIT_FAILED'
      err.httpStatus = commitRes.status === 409 ? 409 : 502
      throw err
    }
    return result
  } catch (err) {
    await fetchWithTimeout(fetchImpl, `${apiBase}:rollback`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ transaction }),
    }, 3000).catch(() => {})
    throw err
  }
}

async function runFirestoreTransaction(callback, opts = {}) {
  const maxRetries = Number.isInteger(opts.maxRetries) ? opts.maxRetries : 2
  let lastErr = null
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      return await executeSingleTransaction(callback, opts)
    } catch (err) {
      lastErr = err
      if (err?.code === 'FIRESTORE_TX_CONFLICT' && attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, 120 * (attempt + 1)))
        continue
      }
      throw err
    }
  }
  throw lastErr
}

async function getFirestoreDoc(collectionName, docId, { env = process.env, fetchImpl = global.fetch } = {}) {
  const { accessToken, projectId } = await getAccessToken({ env, fetchImpl })
  const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/${encodeURIComponent(collectionName)}/${encodeURIComponent(docId)}`
  const res = await fetchWithTimeout(fetchImpl, url, {
    method: 'GET',
    headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
  })
  if (res.status === 404) return { exists: false, id: docId, data: null }
  const json = await res.json().catch(() => null)
  if (!res.ok) return { exists: false, id: docId, data: null }
  const parsed = fromFirestoreDoc(json)
  return { exists: Boolean(parsed), id: docId, data: parsed?.data || null }
}

async function setFirestoreDoc(collectionName, docId, data, { env = process.env, fetchImpl = global.fetch, merge = true } = {}) {
  const { accessToken, projectId } = await getAccessToken({ env, fetchImpl })
  const cleanKeys = Object.keys(data).filter((k) => data[k] !== undefined)
  const maskQs = merge && cleanKeys.length > 0
    ? `?${cleanKeys.map((k) => `updateMask.fieldPaths=${encodeURIComponent(k)}`).join('&')}`
    : ''
  const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/${encodeURIComponent(collectionName)}/${encodeURIComponent(docId)}${maskQs}`
  const res = await fetchWithTimeout(fetchImpl, url, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ fields: toFirestoreFields(data) }),
  })
  return res.ok
}

module.exports = {
  loadServiceAccountConfig,
  isServiceAccountConfigured,
  getAccessToken,
  clearTokenCache,
  toFirestoreValue,
  toFirestoreFields,
  fromFirestoreValue,
  fromFirestoreDoc,
  serverTimestampMarker,
  runFirestoreTransaction,
  getFirestoreDoc,
  setFirestoreDoc,
}
