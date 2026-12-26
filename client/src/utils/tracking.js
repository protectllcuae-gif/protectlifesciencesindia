const UTM_STORAGE_KEY = 'pls_utm_attribution'
const UTM_PERSIST_KEY = 'pls_utm_attribution_7d'
const VISITOR_ID_KEY = 'pls_visitor_id'
const SESSION_ID_KEY = 'pls_session_id'
const LANDING_PAGE_KEY = 'pls_landing_page'
const SESSION_START_KEY = 'pls_session_start_ms'
const CONSENT_KEY = 'pls_analytics_consent'
const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid', 'gclid']
const DEFAULT_PIXEL_ID = '1904288587683945'

let activeUserState = { userId: null, isLoggedIn: false }
let gtmInitialized = false
let ga4Initialized = false
let metaPixelInitialized = false
let utmCapturedOnce = false
let lastPageViewKey = ''
let lastPageViewAt = 0

const isTestEnv = () =>
  typeof import.meta !== 'undefined' &&
  Boolean(import.meta.env?.VITEST || import.meta.env?.MODE === 'test')

function generateUuid(prefix = 'evt') {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `${prefix}_${crypto.randomUUID()}`
    }
  } catch {
    // fallback below
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
}

function getCookie(name) {
  if (typeof document === 'undefined') return ''
  try {
    const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`))
    return match ? decodeURIComponent(match[1]) : ''
  } catch {
    return ''
  }
}

function detectDeviceInfo() {
  if (typeof navigator === 'undefined') {
    return { device_type: 'unknown', browser: 'unknown', os: 'unknown' }
  }
  const ua = navigator.userAgent || ''
  const isTablet = /ipad|tablet|(android(?!.*mobile))/i.test(ua)
  const isMobile = !isTablet && /mobile|iphone|ipod|android|blackberry|iemobile|opera mini/i.test(ua)
  const device_type = isTablet ? 'tablet' : isMobile ? 'mobile' : 'desktop'

  let browser = 'other'
  if (/edg\//i.test(ua)) browser = 'Edge'
  else if (/opr\/|opera/i.test(ua)) browser = 'Opera'
  else if (/chrome|crios/i.test(ua)) browser = 'Chrome'
  else if (/safari/i.test(ua)) browser = 'Safari'
  else if (/firefox|fxios/i.test(ua)) browser = 'Firefox'

  let os = 'other'
  if (/windows/i.test(ua)) os = 'Windows'
  else if (/iphone|ipad|ipod/i.test(ua)) os = 'iOS'
  else if (/android/i.test(ua)) os = 'Android'
  else if (/mac os x|macintosh/i.test(ua)) os = 'macOS'
  else if (/linux/i.test(ua)) os = 'Linux'

  return { device_type, browser, os }
}

function isDebugModeEnabled() {
  if (typeof window === 'undefined') return false
  try {
    const params = new URLSearchParams(window.location.search)
    if (params.get('ga_debug') === '1') {
      localStorage.setItem('pls_ga_debug', '1')
      return true
    }
    return localStorage.getItem('pls_ga_debug') === '1'
  } catch {
    return false
  }
}

export function hasStoredAnalyticsConsent() {
  if (typeof window === 'undefined') return false
  try {
    return Boolean(localStorage.getItem(CONSENT_KEY))
  } catch {
    return false
  }
}

export function getAnalyticsConsent() {
  if (typeof window === 'undefined') return { analytics: false, marketing: false }
  try {
    const raw = localStorage.getItem(CONSENT_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      return {
        analytics: parsed.analytics === true,
        marketing: parsed.marketing === true,
        updatedAt: parsed.updatedAt || null,
      }
    }
  } catch {
    // default opt-in required
  }
  return { analytics: false, marketing: false }
}

export function setAnalyticsConsent(next = {}) {
  if (typeof window === 'undefined') return
  try {
    const payload = {
      analytics: next.analytics !== false,
      marketing: next.marketing !== false,
      updatedAt: new Date().toISOString(),
    }
    localStorage.setItem(CONSENT_KEY, JSON.stringify(payload))
  } catch {
    // ignore
  }
}

/**
 * Returns a consistent canonical product ID (slug) across GA4, Meta Pixel/CAPI, and Firebase.
 */
export function getCanonicalProductId(product) {
  if (!product) return ''
  const raw = product.slug || product.productId || product.id || ''
  return String(raw).trim().toLowerCase()
}

export function formatGa4Item(product, quantityOverride = null, index = undefined) {
  if (!product) return null
  const qty = Math.max(1, Math.floor(Number(quantityOverride ?? product.quantity ?? 1) || 1))
  const item = {
    item_id: getCanonicalProductId(product),
    item_name: String(product.name || '').trim(),
    item_brand: 'Protect Gummies',
    item_category: String(product.category || 'Nutraceutical Gummies').trim(),
    price: Number(product.price) || 0,
    quantity: qty,
    currency: 'INR',
  }
  if (typeof index === 'number') item.index = index
  return item
}

export function getVisitorSessionContext() {
  if (typeof window === 'undefined') {
    return {
      visitor_id: 'server',
      session_id: 'server',
      visitor_type: 'new',
      user_status: 'anonymous',
      internal_user_id: undefined,
      landing_page: '/',
      page_url: '/',
      device_type: 'unknown',
      browser: 'unknown',
      os: 'unknown',
    }
  }

  let visitorId = ''
  let visitorType = 'returning'
  try {
    visitorId = localStorage.getItem(VISITOR_ID_KEY) || ''
    if (!visitorId) {
      visitorId = generateUuid('vid')
      localStorage.setItem(VISITOR_ID_KEY, visitorId)
      visitorType = 'new'
    }
  } catch {
    visitorId = generateUuid('vid')
    visitorType = 'new'
  }

  let sessionId = ''
  let landingPage = window.location.pathname || '/'
  try {
    sessionId = sessionStorage.getItem(SESSION_ID_KEY) || ''
    if (!sessionId) {
      sessionId = generateUuid('sid')
      sessionStorage.setItem(SESSION_ID_KEY, sessionId)
      sessionStorage.setItem(LANDING_PAGE_KEY, landingPage)
      sessionStorage.setItem(SESSION_START_KEY, String(Date.now()))
    } else {
      landingPage = sessionStorage.getItem(LANDING_PAGE_KEY) || landingPage
    }
  } catch {
    sessionId = generateUuid('sid')
  }

  const device = detectDeviceInfo()
  return {
    visitor_id: visitorId,
    session_id: sessionId,
    visitor_type: visitorType,
    user_status: activeUserState.isLoggedIn ? 'logged_in' : 'anonymous',
    internal_user_id: activeUserState.userId || undefined,
    landing_page: landingPage,
    page_url: window.location.href,
    page_path: window.location.pathname,
    referrer: typeof document !== 'undefined' ? document.referrer || '' : '',
    ...device,
  }
}

export function setAnalyticsUser(user) {
  activeUserState = {
    userId: user?.uid || null,
    isLoggedIn: Boolean(user?.uid),
  }
  if (typeof window === 'undefined' || isTestEnv()) return
  const ga4Id = import.meta.env?.VITE_GA4_MEASUREMENT_ID?.trim()
  if (ga4Id && typeof window.gtag === 'function') {
    window.gtag('config', ga4Id, {
      user_id: activeUserState.userId || undefined,
      send_page_view: false,
    })
  }
  pushDataLayer('user_identity_update', {
    user_status: activeUserState.isLoggedIn ? 'logged_in' : 'anonymous',
    internal_user_id: activeUserState.userId || undefined,
  })
}

/**
 * Captures UTM & Meta/Google ad attribution params and preserves them for 7 days across
 * registration, cart, checkout, and order creation.
 */
export function captureUtmParams() {
  if (typeof window === 'undefined' || isTestEnv()) return {}
  try {
    const params = new URLSearchParams(window.location.search)
    const captured = {}
    UTM_KEYS.forEach((key) => {
      const value = params.get(key)
      if (value) captured[key] = value.slice(0, 120)
    })
    if (Object.keys(captured).length > 0) {
      sessionStorage.setItem(UTM_STORAGE_KEY, JSON.stringify(captured))
      localStorage.setItem(
        UTM_PERSIST_KEY,
        JSON.stringify({ ...captured, _capturedAt: Date.now() })
      )
      return captured
    }
    return getAttribution()
  } catch {
    return {}
  }
}

export function getAttribution() {
  if (typeof window === 'undefined') return {}
  try {
    const rawSession = sessionStorage.getItem(UTM_STORAGE_KEY)
    if (rawSession) return JSON.parse(rawSession)
    const rawPersist = localStorage.getItem(UTM_PERSIST_KEY)
    if (rawPersist) {
      const parsed = JSON.parse(rawPersist)
      const sevenDaysMs = 7 * 24 * 60 * 60 * 1000
      if (!parsed._capturedAt || Date.now() - Number(parsed._capturedAt) <= sevenDaysMs) {
        const clean = {}
        UTM_KEYS.forEach((k) => {
          if (parsed[k]) clean[k] = parsed[k]
        })
        return clean
      }
    }
    return {}
  } catch {
    return {}
  }
}

function pushDataLayer(eventName, params = {}, isEcommerce = false) {
  if (typeof window === 'undefined' || isTestEnv()) return
  if (!getAnalyticsConsent().analytics) return
  try {
    window.dataLayer = window.dataLayer || []
    if (isEcommerce) {
      window.dataLayer.push({ ecommerce: null })
    }
    window.dataLayer.push({
      event: eventName,
      ...params,
    })
  } catch {
    // ignore GTM errors
  }
}

function fireGa4(eventName, params = {}) {
  if (typeof window === 'undefined' || isTestEnv()) return
  if (!getAnalyticsConsent().analytics) return
  const payload = {
    ...params,
    event_timestamp: new Date().toISOString(),
  }
  if (isDebugModeEnabled()) {
    payload.debug_mode = true
  }
  try {
    if (typeof window.gtag === 'function') {
      window.gtag('event', eventName, payload)
    }
  } catch {
    // ignore GA4 errors
  }
}

function sendMetaCapiBeacon(eventName, eventId, customData = {}, userInfo = {}) {
  if (typeof window === 'undefined' || isTestEnv()) return
  const ctx = getVisitorSessionContext()
  const body = JSON.stringify({
    eventName,
    eventId,
    eventTime: Math.floor(Date.now() / 1000),
    eventSourceUrl: window.location.href,
    customData,
    userData: {
      visitorId: ctx.visitor_id,
      userId: userInfo.userId || ctx.internal_user_id || undefined,
      email: userInfo.email || undefined,
      phone: userInfo.phone || undefined,
      name: userInfo.name || undefined,
      fbc: getCookie('_fbc') || undefined,
      fbp: getCookie('_fbp') || undefined,
    },
  })

  try {
    if (eventName === 'Purchase' && userInfo.idToken) {
      fetch('/api/analytics/meta-capi', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${userInfo.idToken}`,
        },
        body,
        keepalive: true,
      }).catch(() => {})
      return
    }
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([body], { type: 'application/json' })
      navigator.sendBeacon('/api/analytics/meta-capi', blob)
      return
    }
    fetch('/api/analytics/meta-capi', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: true,
    }).catch(() => {})
  } catch {
    // ignore network errors
  }
}

function fireMetaStandardEvent(eventName, payload = {}, userInfo = {}) {
  if (typeof window === 'undefined' || isTestEnv()) return ''
  if (!getAnalyticsConsent().marketing) return ''
  const eventId = generateUuid(`meta_${eventName.toLowerCase()}`)
  try {
    if (typeof window.fbq === 'function') {
      if (payload && Object.keys(payload).length > 0) {
        window.fbq('track', eventName, payload, { eventID: eventId })
      } else {
        window.fbq('track', eventName, {}, { eventID: eventId })
      }
    }
  } catch {
    // ignore ad-blocker / third-party errors
  }
  sendMetaCapiBeacon(eventName, eventId, payload, userInfo)
  return eventId
}

function emitUnifiedEvent(ga4EventName, params = {}, options = {}) {
  const ctx = getVisitorSessionContext()
  const attribution = getAttribution()
  const enriched = {
    visitor_id: ctx.visitor_id,
    session_id: ctx.session_id,
    visitor_type: ctx.visitor_type,
    user_status: ctx.user_status,
    ...(ctx.internal_user_id ? { internal_user_id: ctx.internal_user_id } : {}),
    device_type: ctx.device_type,
    browser: ctx.browser,
    os: ctx.os,
    page_url: ctx.page_url,
    ...attribution,
    ...params,
  }
  pushDataLayer(ga4EventName, enriched, Boolean(options.isEcommerce))
  fireGa4(ga4EventName, enriched)
}

/**
 * Dynamically initializes GA4, GTM, and Meta Pixel when configured.
 */
export function initMetaPixel() {
  if (typeof window === 'undefined' || isTestEnv() || metaPixelInitialized) return
  if (!getAnalyticsConsent().marketing) return
  const pixelId = import.meta.env?.VITE_META_PIXEL_ID?.trim() || DEFAULT_PIXEL_ID
  if (!pixelId || window.fbq) return
  metaPixelInitialized = true

  /* eslint-disable */
  ;(function (f, b, e, v, n, t, s) {
    if (f.fbq) return
    n = f.fbq = function () {
      n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments)
    }
    if (!f._fbq) f._fbq = n
    n.push = n
    n.loaded = true
    n.version = '2.0'
    n.queue = []
    t = b.createElement(e)
    t.async = true
    t.src = v
    s = b.getElementsByTagName(e)[0]
    s.parentNode.insertBefore(t, s)
  })(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js')
  /* eslint-enable */

  window.fbq('init', pixelId)
}

export function initAnalytics() {
  if (typeof window === 'undefined' || isTestEnv()) return
  window.dataLayer = window.dataLayer || []

  if (!utmCapturedOnce) {
    utmCapturedOnce = true
    captureUtmParams()
  }

  const consent = getAnalyticsConsent()
  if (consent.marketing) {
    initMetaPixel()
  }

  if (!consent.analytics) return

  const gtmId = import.meta.env?.VITE_GTM_ID?.trim()
  if (gtmId && !gtmInitialized && !document.querySelector(`script[data-pls-gtm="${gtmId}"]`)) {
    gtmInitialized = true
    window.dataLayer.push({ 'gtm.start': new Date().getTime(), event: 'gtm.js' })
    const gtmScript = document.createElement('script')
    gtmScript.async = true
    gtmScript.dataset.plsGtm = gtmId
    gtmScript.src = `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(gtmId)}`
    document.head.appendChild(gtmScript)
  }

  const ga4Id = import.meta.env?.VITE_GA4_MEASUREMENT_ID?.trim()
  if (ga4Id && !ga4Initialized && !document.querySelector(`script[data-pls-ga4="${ga4Id}"]`)) {
    ga4Initialized = true
    window.gtag =
      window.gtag ||
      function gtag() {
        window.dataLayer.push(arguments)
      }
    const gaScript = document.createElement('script')
    gaScript.async = true
    gaScript.dataset.plsGa4 = ga4Id
    gaScript.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(ga4Id)}`
    document.head.appendChild(gaScript)

    window.gtag('js', new Date())
    window.gtag('config', ga4Id, {
      send_page_view: false,
      debug_mode: isDebugModeEnabled(),
    })
  }
}

/* ── 1. Visitor & Navigation Events ── */

export function trackPageView(pathname = '') {
  if (typeof window === 'undefined' || isTestEnv()) return
  const consent = getAnalyticsConsent()
  if (!consent.analytics && !consent.marketing) return
  const path = pathname || window.location.pathname || '/'
  const now = Date.now()
  // Deduplicate accidental double React strict-mode / rapid same-path mounts within 600ms
  if (lastPageViewKey === path && now - lastPageViewAt < 600) return
  lastPageViewKey = path
  lastPageViewAt = now

  const ctx = getVisitorSessionContext()
  const eventId = fireMetaStandardEvent('PageView', {})
  emitUnifiedEvent('page_view', {
    page_path: path,
    page_title: typeof document !== 'undefined' ? document.title : '',
    landing_page: ctx.landing_page,
    event_id: eventId,
  })
}

export function trackSessionExit(pathname = '') {
  if (typeof window === 'undefined' || isTestEnv()) return
  let engagementSec = 0
  try {
    const startMs = Number(sessionStorage.getItem(SESSION_START_KEY) || 0)
    if (startMs > 0) engagementSec = Math.max(1, Math.round((Date.now() - startMs) / 1000))
  } catch {
    engagementSec = 0
  }
  emitUnifiedEvent('page_exit', {
    exit_page: pathname || window.location.pathname || '/',
    engagement_time_sec: engagementSec,
  })
}

export function setupScrollDepthTracking(pathname = '') {
  if (typeof window === 'undefined' || typeof document === 'undefined' || isTestEnv()) {
    return () => {}
  }
  const milestones = [25, 50, 75, 90]
  const fired = new Set()
  let ticking = false

  const checkScroll = () => {
    ticking = false
    const docEl = document.documentElement
    const scrollable = Math.max(1, (docEl.scrollHeight || 0) - (window.innerHeight || 0))
    const current = window.scrollY || docEl.scrollTop || 0
    const pct = Math.min(100, Math.round((current / scrollable) * 100))

    for (const m of milestones) {
      if (pct >= m && !fired.has(m)) {
        fired.add(m)
        emitUnifiedEvent('scroll_milestone', {
          percent_scrolled: m,
          page_path: pathname || window.location.pathname || '/',
        })
      }
    }
  }

  const onScroll = () => {
    if (!ticking) {
      ticking = true
      window.requestAnimationFrame(checkScroll)
    }
  }

  window.addEventListener('scroll', onScroll, { passive: true })
  return () => window.removeEventListener('scroll', onScroll)
}

export function trackSearch(searchTerm, resultsCount = 0) {
  const clean = String(searchTerm || '').trim().slice(0, 100)
  if (!clean) return
  fireMetaStandardEvent('Search', { search_string: clean })
  emitUnifiedEvent('search', {
    search_term: clean,
    results_count: Number(resultsCount) || 0,
  })
}

export function trackCtaClick({ label = '', location = '', destination = '' } = {}) {
  emitUnifiedEvent('cta_click', {
    cta_label: String(label).slice(0, 100),
    cta_location: String(location).slice(0, 80),
    cta_destination: String(destination).slice(0, 200),
  })
}

export function trackLead(details = {}) {
  const payload = {
    content_name: details.source || 'waitlist',
    status: details.phase || 'early_access',
  }
  const eventId = fireMetaStandardEvent('Lead', payload, {
    email: details.email,
    phone: details.whatsapp || details.phone,
    name: details.name,
  })
  emitUnifiedEvent('generate_lead', {
    lead_source: details.source || 'waitlist',
    event_id: eventId,
  })
}

/* ── 2. Account Registration & Login Events ── */

function normalizeAuthErrorCategory(code) {
  return String(code || 'unknown_error')
    .replace(/^auth\//, '')
    .replace(/[^a-z0-9_-]/gi, '_')
    .toLowerCase()
    .slice(0, 60)
}

export function trackSignUpCtaClick(source = 'auth_tab') {
  emitUnifiedEvent('sign_up_cta_click', { source })
}

export function trackSignUpView() {
  emitUnifiedEvent('sign_up_view', { form_type: 'customer_registration' })
}

export function trackSignUpStart() {
  emitUnifiedEvent('sign_up_start', { form_type: 'customer_registration' })
}

export function trackSignUpSuccess({ userId, method = 'email', email, name } = {}) {
  const eventId = fireMetaStandardEvent(
    'CompleteRegistration',
    { content_name: 'Protect Customer Account', status: 'registered' },
    { userId, email, name }
  )
  emitUnifiedEvent('sign_up', {
    method,
    event_id: eventId,
    ...(userId ? { internal_user_id: userId } : {}),
  })
}

export function trackSignUpError(errorCode, method = 'email') {
  emitUnifiedEvent('sign_up_error', {
    method,
    error_category: normalizeAuthErrorCategory(errorCode),
  })
}

export function trackLoginClick(method = 'email') {
  emitUnifiedEvent('login_click', { method })
}

export function trackLoginSuccess({ userId, method = 'email' } = {}) {
  emitUnifiedEvent('login', {
    method,
    ...(userId ? { internal_user_id: userId } : {}),
  })
}

export function trackLoginError(errorCode, method = 'email') {
  emitUnifiedEvent('login_error', {
    method,
    error_category: normalizeAuthErrorCategory(errorCode),
  })
}

export function trackPasswordResetRequest() {
  emitUnifiedEvent('password_reset_request', { method: 'email' })
}

/* ── 3. Product-Level Events (All 9 Products) ── */

export function trackViewItemList(products = [], listName = 'All Products') {
  if (!Array.isArray(products) || products.length === 0) return
  const items = products.slice(0, 20).map((p, idx) => formatGa4Item(p, 1, idx)).filter(Boolean)
  emitUnifiedEvent(
    'view_item_list',
    {
      item_list_name: listName,
      currency: 'INR',
      ecommerce: { item_list_name: listName, items },
      items,
    },
    { isEcommerce: true }
  )
}

export function trackSelectItem(product, listName = 'All Products', index = 0) {
  if (!product) return
  const item = formatGa4Item(product, 1, index)
  emitUnifiedEvent(
    'select_item',
    {
      item_list_name: listName,
      currency: 'INR',
      product_id: item.item_id,
      product_name: item.item_name,
      ecommerce: { item_list_name: listName, items: [item] },
      items: [item],
    },
    { isEcommerce: true }
  )
}

export function trackViewItem(product) {
  if (!product) return
  const item = formatGa4Item(product, 1)
  const metaPayload = {
    content_ids: [item.item_id],
    content_name: item.item_name,
    content_category: item.item_category,
    content_type: 'product',
    value: item.price,
    currency: 'INR',
    contents: [{ id: item.item_id, quantity: 1, item_price: item.price }],
  }
  const eventId = fireMetaStandardEvent('ViewContent', metaPayload)
  emitUnifiedEvent(
    'view_item',
    {
      currency: 'INR',
      value: item.price,
      product_id: item.item_id,
      product_name: item.item_name,
      product_category: item.item_category,
      event_id: eventId,
      ecommerce: { currency: 'INR', value: item.price, items: [item] },
      items: [item],
    },
    { isEcommerce: true }
  )
}

export function trackProductImageClick(product, imageIndex = 0) {
  if (!product) return
  emitUnifiedEvent('product_image_click', {
    product_id: getCanonicalProductId(product),
    product_name: product.name,
    product_category: product.category || 'Nutraceutical Gummies',
    price: Number(product.price) || 0,
    currency: 'INR',
    image_index: imageIndex,
  })
}

export function trackProductSectionExpand(product, sectionName = 'overview') {
  if (!product) return
  emitUnifiedEvent('product_section_expand', {
    product_id: getCanonicalProductId(product),
    product_name: product.name,
    product_category: product.category || 'Nutraceutical Gummies',
    price: Number(product.price) || 0,
    currency: 'INR',
    section_name: sectionName,
  })
}

export function trackProductReviewsView(product, reviewCount = 0) {
  if (!product) return
  emitUnifiedEvent('product_reviews_view', {
    product_id: getCanonicalProductId(product),
    product_name: product.name,
    product_category: product.category || 'Nutraceutical Gummies',
    price: Number(product.price) || 0,
    currency: 'INR',
    review_count: Number(reviewCount) || 0,
  })
}

export function trackProductQuantitySelect(product, quantity = 1) {
  if (!product) return
  emitUnifiedEvent('product_quantity_select', {
    product_id: getCanonicalProductId(product),
    product_name: product.name,
    product_category: product.category || 'Nutraceutical Gummies',
    price: Number(product.price) || 0,
    quantity: Math.max(1, Number(quantity) || 1),
    currency: 'INR',
  })
}

export function trackAddToCart(product, quantity = 1) {
  if (!product) return
  const qty = Math.max(1, Math.floor(Number(quantity) || 1))
  const item = formatGa4Item(product, qty)
  const value = Number((item.price * qty).toFixed(2))
  const metaPayload = {
    content_ids: [item.item_id],
    content_name: item.item_name,
    content_category: item.item_category,
    content_type: 'product',
    num_items: qty,
    value,
    currency: 'INR',
    contents: [{ id: item.item_id, quantity: qty, item_price: item.price }],
  }
  const eventId = fireMetaStandardEvent('AddToCart', metaPayload)
  emitUnifiedEvent(
    'add_to_cart',
    {
      currency: 'INR',
      value,
      product_id: item.item_id,
      product_name: item.item_name,
      product_category: item.item_category,
      quantity: qty,
      event_id: eventId,
      ecommerce: { currency: 'INR', value, items: [item] },
      items: [item],
    },
    { isEcommerce: true }
  )
}

export function trackRemoveFromCart(product, quantity = 1) {
  if (!product) return
  const qty = Math.max(1, Math.floor(Number(quantity || product.quantity) || 1))
  const item = formatGa4Item(product, qty)
  const value = Number((item.price * qty).toFixed(2))
  emitUnifiedEvent(
    'remove_from_cart',
    {
      currency: 'INR',
      value,
      product_id: item.item_id,
      product_name: item.item_name,
      quantity: qty,
      ecommerce: { currency: 'INR', value, items: [item] },
      items: [item],
    },
    { isEcommerce: true }
  )
}

export function trackAddToWishlist(product) {
  if (!product) return
  const item = formatGa4Item(product, 1)
  emitUnifiedEvent(
    'add_to_wishlist',
    {
      currency: 'INR',
      value: item.price,
      product_id: item.item_id,
      product_name: item.item_name,
      ecommerce: { currency: 'INR', value: item.price, items: [item] },
      items: [item],
    },
    { isEcommerce: true }
  )
}

/* ── 4. Video Engagement Events ── */

function buildVideoPayload(video, extras = {}) {
  return {
    video_id: String(video?.id || 'unknown'),
    video_title: String(video?.title || 'Untitled Video'),
    associated_product: String(video?.productSlug || 'general'),
    player_type: extras.playerType || 'html5',
    play_mode: extras.playMode || 'manual',
    percent_watched: typeof extras.percent === 'number' ? extras.percent : 0,
  }
}

export function trackVideoImpression(video, extras = {}) {
  emitUnifiedEvent('video_impression', buildVideoPayload(video, extras))
}

export function trackVideoStart(video, extras = {}) {
  emitUnifiedEvent('video_start', buildVideoPayload(video, { ...extras, percent: 0 }))
}

export function trackVideoProgress(video, percent, extras = {}) {
  emitUnifiedEvent('video_progress', buildVideoPayload(video, { ...extras, percent }))
}

export function trackVideoComplete(video, extras = {}) {
  emitUnifiedEvent('video_complete', buildVideoPayload(video, { ...extras, percent: 100 }))
}

export function trackVideoPause(video, percent = 0, extras = {}) {
  emitUnifiedEvent('video_pause', buildVideoPayload(video, { ...extras, percent }))
}

export function trackVideoMuteToggle(video, muted = true, extras = {}) {
  emitUnifiedEvent('video_mute_toggle', {
    ...buildVideoPayload(video, extras),
    muted: Boolean(muted),
  })
}

/* ── 5. Cart, Checkout & Order Lifecycle Events ── */

function mapCartItems(items = []) {
  return (Array.isArray(items) ? items : []).map((i, idx) => formatGa4Item(i, i.quantity || 1, idx)).filter(Boolean)
}

export function trackViewCart(items = [], total = 0) {
  const mapped = mapCartItems(items)
  const val = Number(total) || mapped.reduce((s, i) => s + i.price * i.quantity, 0)
  emitUnifiedEvent(
    'view_cart',
    {
      currency: 'INR',
      value: val,
      ecommerce: { currency: 'INR', value: val, items: mapped },
      items: mapped,
    },
    { isEcommerce: true }
  )
}

export function trackInitiateCheckout({ items = [], total = 0, coupon = null } = {}) {
  const mapped = mapCartItems(items)
  const val = Number(total) || mapped.reduce((s, i) => s + i.price * i.quantity, 0)
  const numItems = mapped.reduce((sum, i) => sum + i.quantity, 0)
  const metaPayload = {
    content_ids: mapped.map((i) => i.item_id).filter(Boolean),
    content_type: 'product',
    num_items: numItems,
    value: val,
    currency: 'INR',
    contents: mapped.map((i) => ({ id: i.item_id, quantity: i.quantity, item_price: i.price })),
  }
  const eventId = fireMetaStandardEvent('InitiateCheckout', metaPayload)
  emitUnifiedEvent(
    'begin_checkout',
    {
      currency: 'INR',
      value: val,
      ...(coupon ? { coupon } : {}),
      event_id: eventId,
      ecommerce: { currency: 'INR', value: val, ...(coupon ? { coupon } : {}), items: mapped },
      items: mapped,
    },
    { isEcommerce: true }
  )
}

export function trackCheckoutFormStart() {
  emitUnifiedEvent('checkout_form_start', { form_type: 'delivery_details' })
}

export function trackAddShippingInfo({ items = [], total = 0, shippingTier = 'Bigship Standard', coupon = null } = {}) {
  const mapped = mapCartItems(items)
  const val = Number(total) || 0
  emitUnifiedEvent(
    'add_shipping_info',
    {
      currency: 'INR',
      value: val,
      shipping_tier: shippingTier,
      ...(coupon ? { coupon } : {}),
      ecommerce: { currency: 'INR', value: val, shipping_tier: shippingTier, ...(coupon ? { coupon } : {}), items: mapped },
      items: mapped,
    },
    { isEcommerce: true }
  )
  emitUnifiedEvent('delivery_details_completed', {
    currency: 'INR',
    value: val,
    item_count: mapped.reduce((s, i) => s + i.quantity, 0),
  })
}

export function trackAddPaymentInfo({ items = [], total = 0, paymentType = 'cod', coupon = null } = {}) {
  const mapped = mapCartItems(items)
  const val = Number(total) || 0
  const metaPayload = {
    content_ids: mapped.map((i) => i.item_id).filter(Boolean),
    content_type: 'product',
    value: val,
    currency: 'INR',
  }
  const eventId = fireMetaStandardEvent('AddPaymentInfo', metaPayload)
  emitUnifiedEvent(
    'add_payment_info',
    {
      currency: 'INR',
      value: val,
      payment_type: paymentType,
      ...(coupon ? { coupon } : {}),
      event_id: eventId,
      ecommerce: { currency: 'INR', value: val, payment_type: paymentType, ...(coupon ? { coupon } : {}), items: mapped },
      items: mapped,
    },
    { isEcommerce: true }
  )
}

export function trackCheckoutValidationError(errorCode = 'validation_error') {
  emitUnifiedEvent('checkout_validation_error', {
    error_category: normalizeAuthErrorCategory(errorCode),
  })
}

export function trackPaymentFailed({ gateway = 'online', errorCode = 'payment_failed', total = 0 } = {}) {
  emitUnifiedEvent('payment_failed', {
    gateway,
    error_category: normalizeAuthErrorCategory(errorCode),
    currency: 'INR',
    value: Number(total) || 0,
  })
}

/**
 * Fires ONLY after backend/Firestore confirms order creation — NEVER on button click.
 * Separates payment_type ('prepaid' vs 'cod') so COD orders are never conflated with collected prepaid revenue.
 */
export function trackPurchase({
  orderId,
  total = 0,
  shipping = 0,
  discount = 0,
  coupon = null,
  paymentMethod = 'WhatsApp / COD',
  paymentType = null,
  items = [],
  user = {},
} = {}) {
  if (!orderId) return
  const mapped = mapCartItems(items)
  const val = Number(total) || 0
  const isCod =
    paymentType === 'cod' ||
    /cod|whatsapp/i.test(String(paymentMethod || ''))
  const resolvedPaymentType = isCod ? 'cod' : 'prepaid'
  const numItems = mapped.reduce((sum, i) => sum + i.quantity, 0)

  const metaPayload = {
    content_ids: mapped.map((i) => i.item_id).filter(Boolean),
    content_type: 'product',
    num_items: numItems,
    value: val,
    currency: 'INR',
    order_id: String(orderId),
    contents: mapped.map((i) => ({ id: i.item_id, quantity: i.quantity, item_price: i.price })),
  }
  const eventId = fireMetaStandardEvent('Purchase', metaPayload, user)

  emitUnifiedEvent(
    'purchase',
    {
      transaction_id: String(orderId),
      currency: 'INR',
      value: val,
      shipping: Number(shipping) || 0,
      discount: Number(discount) || 0,
      ...(coupon ? { coupon } : {}),
      payment_type: resolvedPaymentType,
      revenue_status: isCod ? 'cod_pending_delivery' : 'prepaid_collected',
      event_id: eventId,
      ecommerce: {
        transaction_id: String(orderId),
        currency: 'INR',
        value: val,
        shipping: Number(shipping) || 0,
        ...(coupon ? { coupon } : {}),
        items: mapped,
      },
      items: mapped,
    },
    { isEcommerce: true }
  )

  if (isCod) {
    emitUnifiedEvent('cod_order_placed', {
      transaction_id: String(orderId),
      currency: 'INR',
      value: val,
      cod_remittance_status: 'pending_delivery',
    })
  }
}

export function trackOrderCancelled({ orderId, total = 0, reason = '', cancelledBy = 'customer' } = {}) {
  if (!orderId) return
  emitUnifiedEvent('order_cancelled', {
    transaction_id: String(orderId),
    currency: 'INR',
    value: Number(total) || 0,
    cancelled_by: cancelledBy,
    cancel_reason_category: String(reason || 'unspecified').slice(0, 80),
  })
}

export function trackRefund({ orderId, total = 0, items = [] } = {}) {
  if (!orderId) return
  const mapped = mapCartItems(items)
  const val = Number(total) || 0
  emitUnifiedEvent(
    'refund',
    {
      transaction_id: String(orderId),
      currency: 'INR',
      value: val,
      ecommerce: { transaction_id: String(orderId), currency: 'INR', value: val, items: mapped },
      items: mapped,
    },
    { isEcommerce: true }
  )
}
