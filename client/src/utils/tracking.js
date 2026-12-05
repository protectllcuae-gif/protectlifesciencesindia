const UTM_STORAGE_KEY = 'pls_utm_attribution'
const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid']

const isTestEnv = () =>
  typeof import.meta !== 'undefined' &&
  Boolean(import.meta.env?.VITEST || import.meta.env?.MODE === 'test')

/**
 * Captures Meta Ads / query UTM parameters once per session without failing in private browsing.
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
    const raw = sessionStorage.getItem(UTM_STORAGE_KEY)
    return raw ? JSON.parse(raw) : {}
  } catch {
    return {}
  }
}

/**
 * Dynamically initializes Meta Pixel when VITE_META_PIXEL_ID is provided.
 */
export function initMetaPixel() {
  if (typeof window === 'undefined' || isTestEnv()) return
  const pixelId = import.meta.env?.VITE_META_PIXEL_ID?.trim()
  if (!pixelId || window.fbq) return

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
  window.fbq('track', 'PageView')
}

function firePixel(eventName, payload) {
  if (typeof window === 'undefined' || isTestEnv() || typeof window.fbq !== 'function') return
  try {
    if (payload) {
      window.fbq('track', eventName, payload)
    } else {
      window.fbq('track', eventName)
    }
  } catch {
    // ignore ad-blocker / third-party errors
  }
}

export function trackPageView() {
  firePixel('PageView')
}

export function trackLead(details = {}) {
  firePixel('Lead', {
    content_name: details.source || 'waitlist',
    status: details.phase || 'curiosity',
  })
}

export function trackAddToCart(product) {
  if (!product) return
  firePixel('AddToCart', {
    content_ids: [product.slug || product.id],
    content_name: product.name,
    content_type: 'product',
    value: Number(product.price) || 0,
    currency: 'INR',
  })
}

export function trackInitiateCheckout({ items = [], total = 0 }) {
  firePixel('InitiateCheckout', {
    content_ids: items.map((i) => i.slug || i.id).filter(Boolean),
    num_items: items.reduce((sum, i) => sum + (Number(i.quantity) || 1), 0),
    value: Number(total) || 0,
    currency: 'INR',
  })
}

export function trackPurchase({ orderId, total = 0, items = [] }) {
  firePixel('Purchase', {
    content_ids: items.map((i) => i.slug || i.id).filter(Boolean),
    content_type: 'product',
    num_items: items.reduce((sum, i) => sum + (Number(i.quantity) || 1), 0),
    value: Number(total) || 0,
    currency: 'INR',
    order_id: orderId,
  })
}
