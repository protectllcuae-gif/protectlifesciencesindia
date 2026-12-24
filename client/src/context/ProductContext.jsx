import React, { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { collection, getDocs, doc, getDoc } from 'firebase/firestore'
import { db } from '../firebase'
import { seedProducts } from '../products-catalog'
import { seedBundles } from '../bundles-catalog'
import { seedVideos } from '../videos-catalog'

const ProductContext = createContext(null)

const CACHE_KEY = 'pls_products_cache'
const BUNDLES_CACHE_KEY = 'pls_bundles_cache_v2'
const VIDEOS_CACHE_KEY = 'pls_videos_cache'
const CACHE_DURATION = 10 * 60 * 1000 // 10 minutes

function sortByOrder(list) {
  return [...list].sort((a, b) => (Number(a.sort_order) || 99) - (Number(b.sort_order) || 99))
}

export function ProductProvider({ children }) {
  const [products, setProducts] = useState([])
  const [bundles, setBundles] = useState(seedBundles)
  const [videos, setVideos] = useState(seedVideos)
  const [categories, setCategories] = useState(['All'])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  const loadCatalog = useCallback(async ({ forceRefresh = false } = {}) => {
    try {
      const cachedDataStr = !forceRefresh ? localStorage.getItem(CACHE_KEY) : null
      const cachedBundlesStr = !forceRefresh ? localStorage.getItem(BUNDLES_CACHE_KEY) : null
      const cachedVideosStr = !forceRefresh ? localStorage.getItem(VIDEOS_CACHE_KEY) : null

      let remoteLastUpdated = null

      if (cachedDataStr) {
        try {
          const cached = JSON.parse(cachedDataStr)
          const cachedBundles = cachedBundlesStr ? JSON.parse(cachedBundlesStr) : null
          const cachedVideos = cachedVideosStr ? JSON.parse(cachedVideosStr) : null

          if (
            cached.products &&
            cached.timestamp &&
            Date.now() - cached.timestamp < CACHE_DURATION &&
            Array.isArray(cachedBundles?.bundles) &&
            cachedBundles.bundles.length > 0 &&
            Array.isArray(cachedVideos?.videos) &&
            cachedVideos.videos.length > 0
          ) {
            setProducts(cached.products)
            const cats = Array.from(new Set(cached.products.map((p) => p.category).filter(Boolean)))
            setCategories(['All', ...cats])
            setBundles(sortByOrder(cachedBundles.bundles))
            setVideos(sortByOrder(cachedVideos.videos))
            setLoading(false)
            return
          }

          const metaDoc = await getDoc(doc(db, 'metadata', 'catalog'))
          if (metaDoc.exists()) {
            remoteLastUpdated = metaDoc.data().lastUpdated || null
            if (
              remoteLastUpdated &&
              cached.lastUpdated === remoteLastUpdated &&
              Array.isArray(cachedBundles?.bundles) &&
              cachedBundles.bundles.length > 0 &&
              Array.isArray(cachedVideos?.videos) &&
              cachedVideos.videos.length > 0
            ) {
              setProducts(cached.products)
              const cats = Array.from(new Set(cached.products.map((p) => p.category).filter(Boolean)))
              setCategories(['All', ...cats])
              setBundles(sortByOrder(cachedBundles.bundles))
              setVideos(sortByOrder(cachedVideos.videos))

              localStorage.setItem(CACHE_KEY, JSON.stringify({ ...cached, timestamp: Date.now() }))
              localStorage.setItem(
                BUNDLES_CACHE_KEY,
                JSON.stringify({ ...cachedBundles, timestamp: Date.now() })
              )
              localStorage.setItem(
                VIDEOS_CACHE_KEY,
                JSON.stringify({ ...cachedVideos, timestamp: Date.now() })
              )
              setLoading(false)
              return
            }
          }
        } catch (e) {
          console.warn('Failed to parse or verify products cache:', e)
        }
      }

      let currentLastUpdated = remoteLastUpdated || Date.now()
      if (!remoteLastUpdated) {
        try {
          const metaDoc = await getDoc(doc(db, 'metadata', 'catalog'))
          if (metaDoc.exists()) {
            currentLastUpdated = metaDoc.data().lastUpdated || currentLastUpdated
          }
        } catch {
          // ignore metadata read errors for anonymous storefront visitors
        }
      }

      const [snapshot, bundlesSnapshot, videosSnapshot] = await Promise.all([
        getDocs(collection(db, 'products')),
        getDocs(collection(db, 'bundles')).catch(() => ({ docs: [] })),
        getDocs(collection(db, 'videos')).catch(() => ({ docs: [] })),
      ])

      let docs = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }))
      if (docs.length === 0) {
        docs = seedProducts.map((p) => ({ id: p.slug, ...p }))
      }

      let bundleDocs = (bundlesSnapshot?.docs || []).map((d) => ({ id: d.id, ...d.data() }))
      bundleDocs = bundleDocs.length === 0 ? seedBundles : sortByOrder(bundleDocs)

      let videoDocs = (videosSnapshot?.docs || []).map((d) => ({ id: d.id, ...d.data() }))
      videoDocs = videoDocs.length === 0 ? seedVideos : sortByOrder(videoDocs)

      setProducts(docs)
      setBundles(bundleDocs)
      setVideos(videoDocs)
      const cats = Array.from(new Set(docs.map((p) => p.category).filter(Boolean)))
      setCategories(['All', ...cats])

      localStorage.setItem(
        CACHE_KEY,
        JSON.stringify({
          products: docs,
          timestamp: Date.now(),
          lastUpdated: currentLastUpdated,
        })
      )
      localStorage.setItem(
        BUNDLES_CACHE_KEY,
        JSON.stringify({
          bundles: bundleDocs,
          timestamp: Date.now(),
          lastUpdated: currentLastUpdated,
        })
      )
      localStorage.setItem(
        VIDEOS_CACHE_KEY,
        JSON.stringify({
          videos: videoDocs,
          timestamp: Date.now(),
          lastUpdated: currentLastUpdated,
        })
      )
    } catch (err) {
      console.error('Product fetch failed:', err)
      setError(err.message)
      setBundles(seedBundles)
      setVideos(seedVideos)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadCatalog()
  }, [loadCatalog])

  const refreshCatalog = useCallback(() => {
    localStorage.removeItem(CACHE_KEY)
    localStorage.removeItem(BUNDLES_CACHE_KEY)
    localStorage.removeItem(VIDEOS_CACHE_KEY)
    return loadCatalog({ forceRefresh: true })
  }, [loadCatalog])

  return (
    <ProductContext.Provider value={{ products, bundles, videos, categories, loading, error, refreshCatalog }}>
      {children}
    </ProductContext.Provider>
  )
}

export function useProducts() {
  return (
    useContext(ProductContext) || {
      products: seedProducts,
      bundles: seedBundles,
      videos: seedVideos,
      categories: [],
      loading: false,
      error: null,
      refreshCatalog: () => Promise.resolve(),
    }
  )
}
