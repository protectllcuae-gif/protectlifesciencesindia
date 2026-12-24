const { seedProducts: staticFallbackProducts } = require('../db/products-catalog')

function mapFirestoreProducts(documents = []) {
  return documents
    .map((doc) => {
      const f = doc?.fields
      if (!f) return null
      const docId = doc.name ? doc.name.split('/').pop() : ''
      const price = Number(f.price?.integerValue ?? f.price?.doubleValue ?? 0)
      if (!docId || !Number.isFinite(price) || price <= 0) return null
      return {
        id: f.id?.stringValue || docId,
        slug: f.slug?.stringValue || docId,
        name: f.name?.stringValue || docId,
        category: f.category?.stringValue || '',
        benefits: f.benefits?.stringValue || '',
        ingredients: f.ingredients?.stringValue || '',
        price,
      }
    })
    .filter(Boolean)
}

const CATALOG_CACHE_TTL_MS = 60_000
let catalogCache = { projectId: null, products: null, expiresAt: 0 }

function clearCatalogCache() {
  catalogCache = { projectId: null, products: null, expiresAt: 0 }
}

/**
 * Loads active products from Firestore first so Admin price edits apply live,
 * caching briefly per projectId to keep checkout and webhook latency low,
 * and falling back cleanly to the statically bundled server catalog.
 */
async function loadCatalogProducts({ bypassCache = false } = {}) {
  const projectId = process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID
  if (projectId) {
    const now = Date.now()
    if (
      !bypassCache &&
      catalogCache.projectId === projectId &&
      Array.isArray(catalogCache.products) &&
      now < catalogCache.expiresAt
    ) {
      return catalogCache.products
    }

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 3500)
    try {
      const endpoint = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/products?pageSize=100`
      const res = await fetch(endpoint, { signal: controller.signal })
      if (res.ok) {
        const payload = await res.json()
        const liveProducts = mapFirestoreProducts(payload?.documents)
        if (liveProducts.length > 0) {
          catalogCache = {
            projectId,
            products: liveProducts,
            expiresAt: Date.now() + CATALOG_CACHE_TTL_MS,
          }
          return liveProducts
        }
      }
    } catch (err) {
      console.warn('Firestore catalog fetch fell back to bundled catalog:', err?.message || err)
    } finally {
      clearTimeout(timer)
    }
  }
  return Array.isArray(staticFallbackProducts) ? staticFallbackProducts : []
}

module.exports = {
  loadCatalogProducts,
  mapFirestoreProducts,
  clearCatalogCache,
}
