const https = require('https')
const http = require('http')

const DEFAULT_BASE_URL = 'https://api.bigship.direct/'

function getBigshipConfig(env = process.env) {
  const baseUrlRaw = String(env.BIGSHIP_BASE_URL || DEFAULT_BASE_URL).trim()
  const baseUrl = baseUrlRaw.endsWith('/') ? baseUrlRaw : `${baseUrlRaw}/`
  const username = String(env.BIGSHIP_USERNAME || '').trim()
  const password = String(env.BIGSHIP_PASSWORD || '').trim()
  const accessKey = String(env.BIGSHIP_ACCESS_KEY || '').trim()
  const sourcePincode = String(env.BIGSHIP_SOURCE_PINCODE || '411060').trim()
  const warehouseId = env.BIGSHIP_WAREHOUSE_ID ? Number(env.BIGSHIP_WAREHOUSE_ID) : null
  const boxLength = Math.max(10, Number(env.BIGSHIP_BOX_LENGTH_CM) || 11)
  const boxWidth = Math.max(10, Number(env.BIGSHIP_BOX_WIDTH_CM) || 11)
  const boxHeight = Math.max(10, Number(env.BIGSHIP_BOX_HEIGHT_CM) || 16)
  const bundleBoxLength = Math.max(10, Number(env.BIGSHIP_BUNDLE_BOX_LENGTH_CM) || 18)
  const bundleBoxWidth = Math.max(10, Number(env.BIGSHIP_BUNDLE_BOX_WIDTH_CM) || 16)
  const bundleBoxHeight = Math.max(10, Number(env.BIGSHIP_BUNDLE_BOX_HEIGHT_CM) || 16)
  const itemWeightKg = Math.max(0.1, Number(env.BIGSHIP_ITEM_WEIGHT_KG) || 0.25)
  const riskTypeId = Number(env.BIGSHIP_RISK_TYPE_ID) || 2

  return {
    baseUrl,
    mode: baseUrl.toLowerCase().includes('sandbox') ? 'sandbox' : 'live',
    username,
    password,
    accessKey,
    sourcePincode,
    warehouseId: Number.isFinite(warehouseId) && warehouseId > 0 ? warehouseId : null,
    boxLength,
    boxWidth,
    boxHeight,
    bundleBoxLength,
    bundleBoxWidth,
    bundleBoxHeight,
    itemWeightKg,
    riskTypeId,
    hasAccessKey: Boolean(accessKey),
    configured: Boolean(username && password && accessKey),
  }
}

let cachedSession = {
  token: null,
  expiresAtMs: 0,
  userWallet: null,
  isOutboundEnabled: null,
}

function clearBigshipSessionCache() {
  cachedSession = {
    token: null,
    expiresAtMs: 0,
    userWallet: null,
    isOutboundEnabled: null,
  }
}

function formatUtcBigshipDate(input = new Date()) {
  const d = input instanceof Date ? input : new Date(input)
  const valid = Number.isNaN(d.getTime()) ? new Date() : d
  const pad = (n) => String(n).padStart(2, '0')
  return `${valid.getUTCFullYear()}-${pad(valid.getUTCMonth() + 1)}-${pad(valid.getUTCDate())} ${pad(valid.getUTCHours())}:${pad(valid.getUTCMinutes())}:${pad(valid.getUTCSeconds())}`
}

function extractBigshipErrorMessage(payload, statusCode) {
  if (!payload || typeof payload !== 'object') {
    return `Bigship API error (HTTP ${statusCode || 500})`
  }
  if (payload.errors && typeof payload.errors === 'object') {
    const firstKey = Object.keys(payload.errors)[0]
    const firstVal = firstKey ? payload.errors[firstKey] : null
    if (Array.isArray(firstVal) && firstVal[0]) return String(firstVal[0])
    if (typeof firstVal === 'string' && firstVal) return firstVal
  }
  return String(payload.message || payload.error || `Bigship API error (HTTP ${statusCode || 500})`)
}

/**
 * Low-level HTTP transport that cleanly supports JSON bodies even on GET requests
 * (required by Bigship GET endpoints such as track-order, order-shipment-details,
 * get-warehouse-list, and download-shipment-documents, where Node's fetch rejects GET bodies).
 */
function defaultHttpTransport({ url, method = 'GET', headers = {}, body = null, timeoutMs = 30000 }) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url)
    const lib = parsed.protocol === 'http:' ? http : https
    const finalHeaders = { ...headers }
    let payloadBuf = null

    if (body !== null && body !== undefined) {
      payloadBuf = Buffer.isBuffer(body) ? body : Buffer.from(String(body), 'utf8')
      if (!finalHeaders['Content-Length'] && !finalHeaders['content-length']) {
        finalHeaders['Content-Length'] = String(payloadBuf.length)
      }
    }

    const req = lib.request(
      {
        protocol: parsed.protocol,
        hostname: parsed.hostname,
        port: parsed.port || (parsed.protocol === 'http:' ? 80 : 443),
        path: `${parsed.pathname}${parsed.search}`,
        method,
        headers: finalHeaders,
      },
      (res) => {
        const chunks = []
        res.on('data', (c) => chunks.push(c))
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8')
          let json = null
          try {
            json = text ? JSON.parse(text) : {}
          } catch {
            json = { status: false, message: text || `Invalid JSON response (${res.statusCode})` }
          }
          resolve({ status: res.statusCode || 500, json, rawText: text })
        })
      }
    )

    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error('Bigship API request timed out'))
    })
    req.on('error', reject)
    if (payloadBuf) req.write(payloadBuf)
    req.end()
  })
}

async function loginBigship({ config = getBigshipConfig(), transport = defaultHttpTransport } = {}) {
  if (!config.username || !config.password || !config.accessKey) {
    const err = new Error(
      'Bigship credentials are incomplete. Set BIGSHIP_USERNAME, BIGSHIP_PASSWORD, and BIGSHIP_ACCESS_KEY in .env.'
    )
    err.httpStatus = 500
    err.code = 'BIGSHIP_NOT_CONFIGURED'
    throw err
  }

  const url = `${config.baseUrl}api/outbound/login`
  const resp = await transport({
    url,
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      username: config.username,
      password: config.password,
      access_key: config.accessKey,
    }),
  })

  const data = resp.json || {}
  if (resp.status >= 400 || data.status === false || !data.data?.token) {
    const err = new Error(extractBigshipErrorMessage(data, resp.status))
    err.httpStatus = resp.status >= 400 ? resp.status : Number(data.status_code) || 401
    err.bigshipResponse = data
    throw err
  }

  const expiryMs = Date.parse(data.data.tokenExpiringAt || '')
  cachedSession = {
    token: data.data.token,
    expiresAtMs: Number.isFinite(expiryMs) ? expiryMs : Date.now() + 50 * 60 * 1000,
    userWallet: data.data.userWallet || null,
    isOutboundEnabled: data.data.is_outbound_service_enabled,
  }
  return cachedSession
}

async function getValidBigshipToken(opts = {}) {
  const { forceRefresh = false, config = getBigshipConfig(), transport = defaultHttpTransport } = opts
  const bufferMs = 5 * 60 * 1000
  if (!forceRefresh && cachedSession.token && cachedSession.expiresAtMs - bufferMs > Date.now()) {
    return cachedSession.token
  }
  const session = await loginBigship({ config, transport })
  return session.token
}

async function callBigship({
  endpoint,
  method = 'GET',
  query = null,
  body = null,
  formData = null,
  config = getBigshipConfig(),
  transport = defaultHttpTransport,
  fetchImpl = global.fetch,
}) {
  const buildUrl = () => {
    const cleanPath = String(endpoint || '').replace(/^\/+/, '')
    const urlObj = new URL(`${config.baseUrl}${cleanPath}`)
    if (query && typeof query === 'object') {
      for (const [k, v] of Object.entries(query)) {
        if (v !== undefined && v !== null && v !== '') {
          urlObj.searchParams.set(k, String(v))
        }
      }
    }
    return urlObj.toString()
  }

  const executeAttempt = async (token) => {
    const targetUrl = buildUrl()
    if (formData) {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 20000)
      try {
        const res = await fetchImpl(targetUrl, {
          method,
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/json',
          },
          body: formData,
          signal: controller.signal,
        })
        const json = await res.json().catch(() => ({}))
        return { status: res.status, json }
      } finally {
        clearTimeout(timer)
      }
    }

    return transport({
      url: targetUrl,
      method,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: body !== null && body !== undefined ? JSON.stringify(body) : null,
    })
  }

  let token = await getValidBigshipToken({ config, transport })
  let resp = await executeAttempt(token)

  if (resp.status === 401 || resp.json?.status_code === 401) {
    token = await getValidBigshipToken({ forceRefresh: true, config, transport })
    resp = await executeAttempt(token)
  }

  const payload = resp.json || {}
  if (resp.status >= 400 || payload.status === false) {
    const err = new Error(extractBigshipErrorMessage(payload, resp.status))
    err.httpStatus = resp.status >= 400 ? resp.status : Number(payload.status_code) || 400
    err.bigshipResponse = payload
    throw err
  }

  return payload
}

function parseDigitsPincode(val) {
  const digits = String(val || '').replace(/\D/g, '')
  return /^\d{6}$/.test(digits) ? digits : ''
}

function parseIndianMobile(val) {
  const d = String(val || '').replace(/\D/g, '')
  if (d.length === 12 && d.startsWith('91')) return d.slice(2)
  if (d.length === 11 && d.startsWith('0')) return d.slice(1)
  return d.slice(-10)
}

/**
 * Bigship strictly requires Shipping Name to contain ONLY letters, spaces, periods (.) and ampersands (&).
 */
function sanitizeBigshipName(raw) {
  const cleaned = String(raw || '')
    .replace(/[^a-zA-Z\s.&]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60)
  return /[a-zA-Z]{2}/.test(cleaned) ? cleaned : 'Customer'
}

function sanitizeBigshipAddress(raw, city = '', state = '') {
  let cleaned = String(raw || '')
    .replace(/[^a-zA-Z0-9\s,.\-/#&]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (cleaned.length < 6) {
    cleaned = [cleaned, city, state].filter(Boolean).join(', ').trim() || 'India Delivery Address'
  }
  return cleaned.slice(0, 180)
}

function sanitizeBigshipCityOrState(raw, fallback = '') {
  const cleaned = String(raw || '')
    .replace(/[^a-zA-Z\s.&-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60)
  return cleaned.length >= 2 ? cleaned : fallback
}

function sanitizeBigshipProductName(raw) {
  const cleaned = String(raw || 'Protect Gummies')
    .replace(/[^a-zA-Z0-9\s,.\-()&]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120)
  return cleaned || 'Protect Gummies'
}

function computeOrderPackageMetrics(items = [], config = getBigshipConfig(), boxSpec = {}) {
  const safeItems = Array.isArray(items) ? items : []
  const totalQty =
    safeItems.length > 0
      ? safeItems.reduce((sum, item) => sum + Math.max(1, Number(item.quantity || item.qty || 1)), 0)
      : 1
  const hasBundleItem = safeItems.some(
    (item) =>
      Boolean(item?.isBundle || item?.bundleId) ||
      /\bbundle\b|\broutine\b|\bstack\b|\bcombo\b/i.test(String(item?.name || item?.slug || ''))
  )
  const isBundleOrMulti = totalQty >= 2 || hasBundleItem

  const defaultLen = isBundleOrMulti ? (config.bundleBoxLength || 18) : (config.boxLength || 11)
  const defaultWid = isBundleOrMulti ? (config.bundleBoxWidth || 16) : (config.boxWidth || 11)
  const defaultHei = isBundleOrMulti ? (config.bundleBoxHeight || 16) : (config.boxHeight || 16)

  const weightKg = Number(
    (
      Number(boxSpec.weightKg) ||
      Math.max(0.25, Math.round(totalQty * config.itemWeightKg * 100) / 100)
    ).toFixed(2)
  )
  return {
    length: Math.max(1, Math.round(Number(boxSpec.length) || defaultLen)),
    breadth: Math.max(1, Math.round(Number(boxSpec.breadth || boxSpec.width) || defaultWid)),
    height: Math.max(1, Math.round(Number(boxSpec.height) || defaultHei)),
    weight: weightKg,
    totalQty,
    boxType: isBundleOrMulti ? 'bundle' : 'single',
  }
}

/**
 * Ensures Bigship rule: sum(products.totalAmount) === MasterOrderInvoiceAmount.
 * Allocates discounts/shipping proportionally in whole INR rupees and adjusts the final line item.
 */
function normalizeBigshipB2cProducts(items = [], invoiceAmountInr, isCod = false) {
  const safeItems =
    Array.isArray(items) && items.length > 0
      ? items
      : [{ name: 'Protect Nutraceutical Gummies', quantity: 1, price: invoiceAmountInr }]

  const targetInvoice = Math.max(1, Math.round(Number(invoiceAmountInr) || 0))
  const rawLines = safeItems.map((item) => {
    const qty = Math.max(1, Math.round(Number(item.quantity || item.qty || 1)))
    const unit = Math.max(1, Math.round(Number(item.price || item.amount || targetInvoice / qty)))
    return {
      productName: sanitizeBigshipProductName(item.name || item.productName || 'Protect Gummies'),
      hsn: String(item.hsn || '21069099'),
      qty,
      rawLineTotal: unit * qty,
    }
  })

  const rawSum = rawLines.reduce((s, r) => s + r.rawLineTotal, 0) || targetInvoice
  let allocatedSoFar = 0

  return rawLines.map((line, index) => {
    const isLast = index === rawLines.length - 1
    let lineTotal = isLast
      ? Math.max(1, targetInvoice - allocatedSoFar)
      : Math.max(1, Math.round((line.rawLineTotal / rawSum) * targetInvoice))
    if (!isLast && allocatedSoFar + lineTotal >= targetInvoice) {
      lineTotal = Math.max(1, targetInvoice - allocatedSoFar - (rawLines.length - 1 - index))
    }
    allocatedSoFar += lineTotal
    const unitAmount = Math.max(1, Math.round(lineTotal / line.qty))
    return {
      productName: line.productName,
      hsn: line.hsn,
      qty: String(line.qty),
      amount: String(unitAmount),
      totalAmount: lineTotal,
      collectableAmount: isCod ? lineTotal : 0,
      categoryId: '1',
    }
  })
}

function buildDomesticB2cOrderPayload({
  order = {},
  warehouseId,
  returnWarehouseId = null,
  boxSpec = {},
  config = getBigshipConfig(),
}) {
  const pickId = Number(warehouseId || config.warehouseId)
  if (!Number.isFinite(pickId) || pickId <= 0) {
    const err = new Error('Bigship pickup warehouse ID is required. Configure BIGSHIP_WAREHOUSE_ID or create a warehouse in Bigship.')
    err.httpStatus = 400
    throw err
  }
  const retId = Number(returnWarehouseId || pickId)

  const paymentMethodLower = String(order.paymentMethod || '').toLowerCase()
  const isPaidOnline =
    order.paymentStatus === 'paid' ||
    paymentMethodLower.includes('hdfc') ||
    paymentMethodLower.includes('razorpay') ||
    paymentMethodLower.includes('prepaid')
  const isCod = !isPaidOnline

  const invoiceAmount = Math.max(1, Math.round(Number(order.total || order.subtotal || 0)))
  const products = normalizeBigshipB2cProducts(order.items, invoiceAmount, isCod)
  const exactInvoiceSum = products.reduce((s, p) => s + p.totalAmount, 0)
  const pkg = computeOrderPackageMetrics(order.items, config, boxSpec)

  const zipCode = parseDigitsPincode(order.pincode)
  if (!zipCode) {
    const err = new Error('Valid 6-digit delivery pincode is required for Bigship.')
    err.httpStatus = 400
    throw err
  }

  const mobile = parseIndianMobile(order.phone || order.customerPhone)
  if (!mobile || mobile.length !== 10) {
    const err = new Error('Valid 10-digit customer mobile number is required for Bigship.')
    err.httpStatus = 400
    throw err
  }

  const rawInvoiceNo = String(order.invoiceNo || order.orderInvoiceNo || order.id || `PLS-${Date.now()}`)
  const invoiceNo =
    rawInvoiceNo
      .replace(/[^a-zA-Z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32) || `PLS-${Date.now()}`

  const safeCity = sanitizeBigshipCityOrState(order.city, 'Pune')
  const safeState = sanitizeBigshipCityOrState(order.state, 'Maharashtra')
  const safeName = sanitizeBigshipName(order.name || order.customerName || 'Customer')
  const safeAddress = sanitizeBigshipAddress(order.address, safeCity, safeState)

  return {
    segment_type: 'domestic_b2c',
    MasterOrderPickUpLocation: pickId,
    MasterOrderReturnLocation: retId,
    MasterOrderDate: formatUtcBigshipDate(order.createdAt?.seconds ? order.createdAt.seconds * 1000 : Date.now()),
    MasterOrderPaymentMode: isCod ? 2 : 1,
    OrderInvoiceNo: invoiceNo,
    MasterOrderInvoiceAmount: exactInvoiceSum,
    MasterOrderShippingEmail: String(order.email || order.customerEmail || '').trim(),
    MasterOrderShippingName: safeName,
    MasterOrderShippingMobileNo: mobile,
    MasterOrderShippingAddress: safeAddress,
    MasterOrderShippingAddress2: String(order.address2 || '').replace(/[^a-zA-Z0-9\s,.\-/#&]/g, ' ').trim().slice(0, 120),
    MasterOrderShippingLandmark: String(order.landmark || '').replace(/[^a-zA-Z0-9\s,.\-/#&]/g, ' ').trim().slice(0, 80),
    MasterOrderShippingZipCode: zipCode,
    MasterOrderShippingCountry: 'India',
    MasterOrderShippingState: safeState,
    MasterOrderShippingCity: safeCity,
    totalNumOfBoxes: 1,
    boxes: [
      {
        weight_unit: 'kg',
        dimension_unit: 'cm',
        noOfBoxes: 1,
        dimensions: [
          {
            length: pkg.length,
            breadth: pkg.breadth,
            height: pkg.height,
            weight: pkg.weight,
          },
        ],
        products,
      },
    ],
  }
}

async function getProfile(opts = {}) {
  const res = await callBigship({ endpoint: 'api/outbound/profile', method: 'GET', ...opts })
  return res.data || {}
}

async function getWarehouseList({ page = 1, perPage = 10, segmentType = 'domestic_b2c', status = '', ...opts } = {}) {
  const safePerPage = [10, 15, 20, 25].includes(Number(perPage)) ? Number(perPage) : 10
  const params = {
    page: String(page),
    perPage: String(safePerPage),
    segment_type: String(segmentType || 'domestic_b2c'),
    status: String(status || ''),
    filter_type: '',
    filter_value: '',
  }
  const res = await callBigship({
    endpoint: 'api/outbound/get-warehouse-list',
    method: 'GET',
    query: params,
    body: params,
    ...opts,
  })
  return res.data || { warehouse: [], total: 0 }
}

async function saveWarehouse(payload, opts = {}) {
  const body = {
    segment_type: payload.segment_type || 'local',
    warehouseContactPerson: String(payload.warehouseContactPerson || '').trim(),
    warehouseAddressPhone: parseIndianMobile(payload.warehouseAddressPhone),
    warehouseCountry: payload.warehouseCountry || 'India',
    warehouseState: String(payload.warehouseState || '').trim(),
    warehouseCity: String(payload.warehouseCity || '').trim(),
    warehousePinCode: parseDigitsPincode(payload.warehousePinCode),
    warehouseAddressLine1: String(payload.warehouseAddressLine1 || '').trim(),
    warehouseAddressLine2: String(payload.warehouseAddressLine2 || '').trim(),
    warehouseAddressLandMark: String(payload.warehouseAddressLandMark || '').trim(),
    ...(payload.latitude ? { latitude: String(payload.latitude) } : {}),
    ...(payload.longitude ? { longitude: String(payload.longitude) } : {}),
    ...(payload.address_type ? { address_type: String(payload.address_type) } : {}),
  }
  const res = await callBigship({
    endpoint: 'api/outbound/save-warehouse-data',
    method: 'POST',
    body,
    ...opts,
  })
  return res.data || {}
}

async function resolvePickupWarehouseId(opts = {}) {
  const config = opts.config || getBigshipConfig()
  if (config.warehouseId) return config.warehouseId
  for (const seg of ['domestic_b2c', 'local', 'domestic_b2b']) {
    try {
      const list = await getWarehouseList({ segmentType: seg, perPage: 10, ...opts })
      const first = (list.warehouse || []).find((w) => String(w.isActive) !== '0') || (list.warehouse || [])[0]
      if (first?.warehouseId) return Number(first.warehouseId)
    } catch {
      // try next segment
    }
  }
  return null
}

async function calculateRates(
  { sourcePincode, destPincode, invoiceValue = 999, isCod = false, codAmount = null, weightKg = 0.5, box = {} },
  opts = {}
) {
  const config = opts.config || getBigshipConfig()
  const srcPin = parseDigitsPincode(sourcePincode || config.sourcePincode)
  const dstPin = parseDigitsPincode(destPincode)
  if (!srcPin || !dstPin) {
    const err = new Error('Both source and destination 6-digit pincodes are required.')
    err.httpStatus = 400
    throw err
  }
  const invVal = Math.max(1, Math.round(Number(invoiceValue) || 999))
  const safeWeight = Math.max(0.1, Number(weightKg) || config.itemWeightKg)
  const body = {
    segment_type: 'domestic_b2c',
    sourcePincode: srcPin,
    destPincode: dstPin,
    invoiceValue: invVal,
    paymentModeId: isCod ? 2 : 1,
    ...(isCod
      ? {
          codAmount: Math.max(
            1,
            Math.min(Math.round(Number(codAmount || invVal)), invVal > 1 ? invVal - 1 : 1)
          ),
        }
      : {}),
    riskTypeId: config.riskTypeId,
    boxes: [
      {
        no_of_box: 1,
        box_length: Math.max(10, Math.round(Number(box.length) || config.boxLength)),
        box_width: Math.max(10, Math.round(Number(box.breadth || box.width) || config.boxWidth)),
        box_height: Math.max(10, Math.round(Number(box.height) || config.boxHeight)),
        box_dead_weight: safeWeight,
      },
    ],
  }
  const res = await callBigship({
    endpoint: 'api/outbound/user-rate-calculator',
    method: 'POST',
    body,
    ...opts,
  })
  const rows = Array.isArray(res.data) ? res.data : []
  return rows.sort((a, b) => Number(a.totalCharge || 0) - Number(b.totalCharge || 0))
}

async function createDraftOrder(orderPayload, opts = {}) {
  try {
    const res = await callBigship({
      endpoint: 'api/outbound/create-order',
      method: 'POST',
      body: orderPayload,
      ...opts,
    })
    return {
      customGlobalOrderId: String(res.data?.CustomGlobalOrderId || ''),
      raw: res,
    }
  } catch (err) {
    const msg = String(err?.message || '').toLowerCase()
    if (msg.includes('invoice number') && msg.includes('unique')) {
      const suffix = Date.now().toString(36).slice(-5).toUpperCase()
      const baseInv = String(orderPayload?.OrderInvoiceNo || 'PLS')
        .replace(/[^a-zA-Z0-9-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 26)
      const retryPayload = {
        ...orderPayload,
        OrderInvoiceNo: `${baseInv}-${suffix}`,
      }
      const res = await callBigship({
        endpoint: 'api/outbound/create-order',
        method: 'POST',
        body: retryPayload,
        ...opts,
      })
      return {
        customGlobalOrderId: String(res.data?.CustomGlobalOrderId || ''),
        raw: res,
      }
    }
    throw err
  }
}

async function getOrderCourierRates(masterCustomOrderId, opts = {}) {
  const res = await callBigship({
    endpoint: 'api/outbound/courier-wise-shipment-cost',
    method: 'POST',
    body: { MasterCustomOrderId: String(masterCustomOrderId) },
    ...opts,
  })
  const rates = Array.isArray(res.data?.calculatedRates)
    ? res.data.calculatedRates
    : Array.isArray(res.data?.rates)
    ? res.data.rates
    : Array.isArray(res.data)
    ? res.data
    : []
  return rates.sort(
    (a, b) =>
      Number(a.total ?? a.total_freight ?? a.base_freight ?? 0) -
      Number(b.total ?? b.total_freight ?? b.base_freight ?? 0)
  )
}

async function placeOrder({ masterCustomOrderId, courierId, riskTypeId = 2, invoiceType = 'system' }, opts = {}) {
  const fd = new FormData()
  fd.append('MasterCustomOrderId', String(masterCustomOrderId))
  fd.append('courierId', String(courierId))
  fd.append('invoiceType', String(invoiceType || 'system'))
  fd.append('riskTypeId', String(riskTypeId))

  const res = await callBigship({
    endpoint: 'api/outbound/place-order',
    method: 'POST',
    formData: fd,
    ...opts,
  })
  return {
    referenceNumber: res.data?.reference_number ? String(res.data.reference_number) : '',
    awbAssigned: res.data?.awb_assigned ? String(res.data.awb_assigned) : '',
    raw: res,
  }
}

function selectDiverseCourierCandidates(rates = [], maxCount = 5) {
  const seenBrands = new Set()
  const primary = []
  const secondary = []
  for (const r of rates) {
    const brand = String(r.courierName || '').trim().split(/\s+/)[0].toLowerCase()
    if (brand && !seenBrands.has(brand)) {
      seenBrands.add(brand)
      primary.push(r)
    } else {
      secondary.push(r)
    }
  }
  return [...primary, ...secondary].slice(0, maxCount)
}

async function shipOrderOneClick({ order, warehouseId = null, courierId = null, boxSpec = {} }, opts = {}) {
  const config = opts.config || getBigshipConfig()
  const resolvedWarehouse = warehouseId || (await resolvePickupWarehouseId(opts))

  let customGlobalOrderId = null
  let rates = null

  // Reuse an existing active draft on this order instead of triggering duplicate OrderInvoiceNo 422
  if (order?.bigshipOrderId && !order?.bigshipCancelledAt && !order?.trackingNumber) {
    try {
      const existingRates = await getOrderCourierRates(String(order.bigshipOrderId), opts)
      if (Array.isArray(existingRates) && existingRates.length > 0) {
        customGlobalOrderId = String(order.bigshipOrderId)
        rates = existingRates
      }
    } catch {
      // fall through to create a fresh draft
    }
  }

  if (!customGlobalOrderId) {
    const orderPayload = buildDomesticB2cOrderPayload({
      order,
      warehouseId: resolvedWarehouse,
      boxSpec,
      config,
    })
    const draft = await createDraftOrder(orderPayload, opts)
    customGlobalOrderId = draft.customGlobalOrderId
    rates = await getOrderCourierRates(customGlobalOrderId, opts)
  }

  if (!rates || rates.length === 0) {
    const destPin = parseDigitsPincode(order?.pincode) || 'unknown'
    const err = new Error(
      `Bigship has no serviceable courier for pincode ${destPin} (from pickup PIN ${config.sourcePincode}). Please verify the delivery pincode.`
    )
    err.httpStatus = 422
    err.customGlobalOrderId = customGlobalOrderId
    throw err
  }

  const explicitChoice = courierId
    ? rates.find((r) => String(r.courierId) === String(courierId))
    : null
  const candidates = explicitChoice ? [explicitChoice] : selectDiverseCourierCandidates(rates, 3)

  let placed = null
  let chosenRate = candidates[0]
  let lastError = null

  for (const candidate of candidates) {
    try {
      chosenRate = candidate
      placed = await placeOrder(
        {
          masterCustomOrderId: customGlobalOrderId,
          courierId: candidate.courierId,
          riskTypeId: config.riskTypeId,
        },
        opts
      )
      lastError = null
      break
    } catch (err) {
      lastError = err
      const msg = String(err?.message || '').toLowerCase()
      // If Bigship already placed the order or rejected auth, do not retry another courier
      if (msg.includes('already placed') || err?.httpStatus === 401) {
        break
      }
    }
  }

  if (!placed) {
    const err = lastError || new Error('Failed to manifest shipment with Bigship.')
    err.customGlobalOrderId = customGlobalOrderId
    err.rates = rates
    throw err
  }

  return {
    customGlobalOrderId,
    referenceNumber: placed.referenceNumber,
    awbAssigned: placed.awbAssigned,
    courierId: String(chosenRate.courierId),
    courierName: String(chosenRate.courierName || 'Bigship Courier'),
    courierType: String(chosenRate.courierType || ''),
    tat: chosenRate.tat || null,
    freightTotal: Number(chosenRate.total ?? chosenRate.total_freight ?? chosenRate.base_freight ?? 0),
    rates,
  }
}

async function trackOrder({ customGlobalOrderId, trackingNumber, courierId, trackSegment = 'domestic_b2c' }, opts = {}) {
  if (!customGlobalOrderId && !trackingNumber) {
    const err = new Error('Either CustomGlobalOrderId or TrackingNumber is required.')
    err.httpStatus = 400
    throw err
  }
  const params = {
    track_segment: String(trackSegment || 'domestic_b2c'),
  }
  if (customGlobalOrderId) params.CustomGlobalOrderId = String(customGlobalOrderId)
  if (trackingNumber) params.TrackingNumber = String(trackingNumber)
  if (courierId) params.courier_id = String(courierId)
  try {
    const res = await callBigship({
      endpoint: 'api/outbound/track-order',
      method: 'GET',
      query: params,
      body: params,
      ...opts,
    })
    return res.data || {}
  } catch (err) {
    const msg = String(err?.message || '').toLowerCase()
    if (msg.includes('error fetching tracking information') || msg.includes('tracking not found')) {
      return {
        order_status: 'AWB Assigned — Awaiting Pickup Scan',
        tracking_number: trackingNumber || customGlobalOrderId,
        pendingScan: true,
        checkpoints: [],
      }
    }
    throw err
  }
}

async function cancelOrder(customGlobalOrderId, opts = {}) {
  const id = String(customGlobalOrderId || '').trim()
  if (!id) {
    const err = new Error('CustomGlobalOrderId is required to cancel an order.')
    err.httpStatus = 400
    throw err
  }
  const reason = String(opts.reason || 'Customer requested cancellation').trim() || 'Customer requested cancellation'
  return callBigship({
    endpoint: 'api/outbound/cancel-order',
    method: 'POST',
    body: { MasterCustomOrderId: id, CustomGlobalOrderId: id, reason },
    ...opts,
  })
}

async function downloadDocument({ customGlobalOrderId, documentType = 'label' }, opts = {}) {
  const id = String(customGlobalOrderId || '').trim()
  if (!id) {
    const err = new Error('CustomGlobalOrderId is required.')
    err.httpStatus = 400
    throw err
  }
  const params = {
    CustomGlobalOrderId: id,
    document_type: String(documentType || 'label'),
  }
  const res = await callBigship({
    endpoint: 'api/outbound/download-shipment-documents',
    method: 'GET',
    query: params,
    body: params,
    ...opts,
  })
  return {
    url: res.data?.AttachmentData || '',
    mimeType: res.data?.File_extention || 'application/pdf',
  }
}

module.exports = {
  getBigshipConfig,
  clearBigshipSessionCache,
  formatUtcBigshipDate,
  computeOrderPackageMetrics,
  normalizeBigshipB2cProducts,
  buildDomesticB2cOrderPayload,
  loginBigship,
  getProfile,
  getWarehouseList,
  saveWarehouse,
  resolvePickupWarehouseId,
  calculateRates,
  createDraftOrder,
  getOrderCourierRates,
  placeOrder,
  shipOrderOneClick,
  trackOrder,
  cancelOrder,
  downloadDocument,
}
