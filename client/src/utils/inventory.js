import {
  collection,
  doc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore'
import { db } from '../firebase'

export const DEFAULT_INITIAL_STOCK = 100
export const LOW_STOCK_THRESHOLD = 10

export const ORDER_STATUS_OPTIONS = [
  'All',
  'Pending',
  'Processing',
  'Shipped',
  'Delivered',
  'Return Requested',
  'Returned',
  'Cancelled',
]

export function normalizeStock(value, fallback = DEFAULT_INITIAL_STOCK) {
  if (value === undefined || value === null || value === '') {
    return fallback
  }
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return fallback
  return Math.max(0, Math.floor(parsed))
}

export function getStockStatus(stockValue) {
  const stock = normalizeStock(stockValue, DEFAULT_INITIAL_STOCK)
  if (stock <= 0) {
    return { status: 'out', label: 'Out of Stock', stock: 0 }
  }
  if (stock <= LOW_STOCK_THRESHOLD) {
    return { status: 'low', label: `Low Stock (${stock} left)`, stock }
  }
  return { status: 'in', label: `In Stock (${stock})`, stock }
}

export function canCustomerCancelOrder(order) {
  const status = String(order?.status || '').trim().toLowerCase()
  return status === 'pending' || status === 'processing'
}

export function canCustomerRequestReturn(order) {
  const status = String(order?.status || '').trim().toLowerCase()
  return status === 'delivered'
}

export function isNonRevenueStatus(status) {
  const normalized = String(status || '').trim().toLowerCase()
  return normalized === 'cancelled' || normalized === 'returned'
}

/**
 * Checks whether all cart items have sufficient available stock before checkout.
 */
export function validateCartStock(items = [], catalogProducts = []) {
  const insufficient = []

  for (const item of items) {
    const requested = Math.max(1, Number(item?.quantity) || 1)
    const matched = catalogProducts.find(
      (p) =>
        (item?.id && p.id === item.id) ||
        (item?.productId && p.id === item.productId) ||
        (item?.slug && p.slug === item.slug)
    )
    const available = matched
      ? normalizeStock(matched.stock, DEFAULT_INITIAL_STOCK)
      : normalizeStock(item?.stock, DEFAULT_INITIAL_STOCK)

    if (available < requested) {
      insufficient.push({
        id: matched?.id || item?.id || item?.slug,
        slug: item?.slug || matched?.slug,
        name: item?.name || matched?.name || 'Product',
        requested,
        available,
      })
    }
  }

  return {
    ok: insufficient.length === 0,
    insufficient,
  }
}

export async function invalidateCatalogCache(dbInstance = db) {
  try {
    localStorage.removeItem('pls_products_cache')
  } catch {
    // ignore storage failures in SSR / private browsing
  }
  if (!dbInstance) return
  try {
    await setDoc(doc(dbInstance, 'metadata', 'catalog'), { lastUpdated: Date.now() }, { merge: true })
  } catch {
    // Non-admins may not have write access to metadata/catalog; local cache invalidation already ran.
  }
}

async function resolveProductDocIds(items, dbInstance, productsList = []) {
  const quantitiesByDocId = new Map()
  const unresolvedSlugs = new Set()

  for (const item of items || []) {
    const qty = Math.max(1, Math.floor(Number(item?.quantity) || 1))
    const byList = productsList.find(
      (p) =>
        (item?.productId && p.id === item.productId) ||
        (item?.id && p.id === item.id) ||
        (item?.slug && p.slug === item.slug)
    )
    const resolvedId = byList?.id || item?.productId || (item?.id && item.id !== item.slug ? item.id : null)

    if (resolvedId) {
      quantitiesByDocId.set(resolvedId, (quantitiesByDocId.get(resolvedId) || 0) + qty)
    } else if (item?.slug) {
      unresolvedSlugs.add(item.slug)
    }
  }

  if (unresolvedSlugs.size > 0 && dbInstance) {
    for (const slug of unresolvedSlugs) {
      const snap = await getDocs(query(collection(dbInstance, 'products'), where('slug', '==', slug)))
      const match = snap.docs[0]
      if (match) {
        const qtyForSlug = (items || [])
          .filter((item) => item?.slug === slug)
          .reduce((sum, item) => sum + Math.max(1, Math.floor(Number(item?.quantity) || 1)), 0)
        quantitiesByDocId.set(match.id, (quantitiesByDocId.get(match.id) || 0) + qtyForSlug)
      }
    }
  }

  return quantitiesByDocId
}

/**
 * Atomically adjusts product stock counts (`deltaSign = -1` to deduct, `+1` to restock).
 */
export async function adjustProductStockForOrder(items = [], deltaSign = -1, options = {}) {
  const dbInstance = options.dbInstance || db
  const productsList = options.productsList || []
  if (!dbInstance || !Array.isArray(items) || items.length === 0) {
    return { adjusted: false, updatedIds: [] }
  }

  const quantitiesByDocId = await resolveProductDocIds(items, dbInstance, productsList)
  if (quantitiesByDocId.size === 0) {
    return { adjusted: false, updatedIds: [] }
  }

  const updatedIds = []
  await runTransaction(dbInstance, async (transaction) => {
    const snapshots = []
    for (const [productId, qty] of quantitiesByDocId.entries()) {
      const ref = doc(dbInstance, 'products', productId)
      const snap = await transaction.get(ref)
      if (snap.exists()) {
        snapshots.push({ ref, productId, qty, data: snap.data() })
      }
    }

    for (const { ref, productId, qty, data } of snapshots) {
      const current = normalizeStock(data.stock, DEFAULT_INITIAL_STOCK)
      const nextStock = Math.max(0, current + deltaSign * qty)
      transaction.update(ref, {
        stock: nextStock,
        updatedAt: serverTimestamp(),
      })
      updatedIds.push(productId)
    }
  })

  if (updatedIds.length > 0) {
    await invalidateCatalogCache(dbInstance)
  }

  return { adjusted: updatedIds.length > 0, updatedIds }
}

/**
 * Customer self-service order cancellation (Pending / Processing orders only).
 * Automatically restores product stock once when `stockDeducted` was set.
 */
export async function submitCustomerOrderCancellation(order, reason, productsList = [], dbInstance = db) {
  if (!order?.id) throw new Error('Order ID is required.')
  if (!canCustomerCancelOrder(order)) {
    throw new Error('This order can no longer be cancelled directly because it is already shipped or completed.')
  }
  const cleanReason = String(reason || '').trim()
  if (!cleanReason) {
    throw new Error('Please share a brief reason for cancelling this order.')
  }

  let restocked = false
  if (order.stockDeducted !== false && !order.stockRestored) {
    const stockResult = await adjustProductStockForOrder(order.items || [], 1, {
      dbInstance,
      productsList,
    })
    restocked = stockResult.adjusted
  }

  await updateDoc(doc(dbInstance, 'orders', order.id), {
    status: 'Cancelled',
    cancelReason: cleanReason,
    cancelledBy: 'customer',
    cancelledAt: serverTimestamp(),
    stockRestored: Boolean(order.stockRestored || restocked),
    updatedAt: serverTimestamp(),
  })

  return { status: 'Cancelled', stockRestored: Boolean(order.stockRestored || restocked) }
}

/**
 * Customer self-service return request on Delivered orders.
 * Stock is restored once Admin verifies and approves the return.
 */
export async function submitCustomerReturnRequest(order, reason, dbInstance = db) {
  if (!order?.id) throw new Error('Order ID is required.')
  if (!canCustomerRequestReturn(order)) {
    throw new Error('Return requests can only be submitted after the order is marked Delivered.')
  }
  const cleanReason = String(reason || '').trim()
  if (!cleanReason) {
    throw new Error('Please tell us why you would like to return this order.')
  }

  await updateDoc(doc(dbInstance, 'orders', order.id), {
    status: 'Return Requested',
    returnReason: cleanReason,
    returnRequestedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })

  return { status: 'Return Requested' }
}

/**
 * Computes idempotent stock transition for an Admin order status update and executes it.
 */
export async function updateAdminOrderWithInventory(
  order,
  nextStatus,
  extraFields = {},
  productsList = [],
  dbInstance = db
) {
  if (!order?.id) throw new Error('Order ID is required.')

  const normalizedNext = String(nextStatus || '').trim().toLowerCase()
  const shouldRestock =
    (normalizedNext === 'cancelled' || normalizedNext === 'returned') &&
    order.stockDeducted !== false &&
    !order.stockRestored

  let restocked = false
  if (shouldRestock) {
    const stockResult = await adjustProductStockForOrder(order.items || [], 1, {
      dbInstance,
      productsList,
    })
    restocked = stockResult.adjusted
  }

  const updatePayload = {
    status: nextStatus,
    ...extraFields,
    updatedAt: serverTimestamp(),
  }

  if (restocked) {
    updatePayload.stockRestored = true
  }
  if (normalizedNext === 'cancelled' && !order.cancelledAt) {
    updatePayload.cancelledBy = order.cancelledBy || 'admin'
    updatePayload.cancelledAt = serverTimestamp()
  }
  if (normalizedNext === 'returned' && !order.returnedAt) {
    updatePayload.returnedAt = serverTimestamp()
  }

  await updateDoc(doc(dbInstance, 'orders', order.id), updatePayload)
  return { status: nextStatus, stockRestored: Boolean(order.stockRestored || restocked), restocked }
}
