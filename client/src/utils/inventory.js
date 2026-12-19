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

async function readProductSnapshotsInTx(transaction, quantitiesByDocId, dbInstance) {
  const snapshots = []
  for (const [productId, qty] of quantitiesByDocId.entries()) {
    const ref = doc(dbInstance, 'products', productId)
    const snap = await transaction.get(ref)
    if (snap.exists()) {
      snapshots.push({ ref, productId, qty, data: snap.data() })
    }
  }
  return snapshots
}

/**
 * Atomically adjusts product stock counts (`deltaSign = -1` to deduct, `+1` to restock).
 */
export async function adjustProductStockForOrder(items = [], deltaSign = -1, options = {}) {
  const dbInstance = options.dbInstance || db
  const productsList = options.productsList || []
  const strictStock = Boolean(options.strictStock)
  if (!dbInstance || !Array.isArray(items) || items.length === 0) {
    return { adjusted: false, updatedIds: [] }
  }

  const quantitiesByDocId = await resolveProductDocIds(items, dbInstance, productsList)
  if (quantitiesByDocId.size === 0) {
    return { adjusted: false, updatedIds: [] }
  }

  const updatedIds = []
  await runTransaction(dbInstance, async (transaction) => {
    const snapshots = await readProductSnapshotsInTx(transaction, quantitiesByDocId, dbInstance)

    if (deltaSign < 0 && strictStock) {
      for (const { qty, data } of snapshots) {
        const current = normalizeStock(data.stock, DEFAULT_INITIAL_STOCK)
        if (current < qty) {
          const err = new Error(`Insufficient stock for ${data.name || 'selected product'}.`)
          err.code = 'INSUFFICIENT_STOCK'
          throw err
        }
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
 * Atomically validates/deducts product inventory AND creates a deterministic order document
 * in one Firestore transaction (prevents duplicate paid orders and partial stock-only writes).
 */
export async function createOrderAtomic(orderPayload, options = {}) {
  const dbInstance = options.dbInstance || db
  const productsList = options.productsList || []
  const orderDocId = options.orderDocId || orderPayload?.paymentId || null
  const allowBackorderOnPaid = Boolean(options.allowBackorderOnPaid)

  let hasTxSupport = false
  try {
    hasTxSupport = Boolean(
      dbInstance && orderDocId && typeof doc === 'function' && typeof runTransaction === 'function'
    )
  } catch {
    hasTxSupport = false
  }
  if (!hasTxSupport) {
    const err = new Error('TX_CREATE_UNSUPPORTED')
    err.code = 'TX_CREATE_UNSUPPORTED'
    throw err
  }

  const items = Array.isArray(orderPayload?.items) ? orderPayload.items : []
  const quantitiesByDocId = await resolveProductDocIds(items, dbInstance, productsList)

  let result = { orderId: orderDocId, alreadyExists: false, stockDeducted: false, updatedIds: [] }

  await runTransaction(dbInstance, async (transaction) => {
    if (typeof transaction?.set !== 'function') {
      const err = new Error('TX_CREATE_UNSUPPORTED')
      err.code = 'TX_CREATE_UNSUPPORTED'
      throw err
    }

    const orderRef = doc(dbInstance, 'orders', orderDocId)
    const existingOrderSnap = await transaction.get(orderRef)
    if (existingOrderSnap?.exists?.()) {
      result = {
        orderId: orderRef.id,
        alreadyExists: true,
        stockDeducted: Boolean(existingOrderSnap.data()?.stockDeducted),
        updatedIds: [],
      }
      return
    }

    const snapshots = quantitiesByDocId.size > 0
      ? await readProductSnapshotsInTx(transaction, quantitiesByDocId, dbInstance)
      : []

    if (!allowBackorderOnPaid) {
      for (const { qty, data } of snapshots) {
        const current = normalizeStock(data.stock, DEFAULT_INITIAL_STOCK)
        if (current < qty) {
          const err = new Error(`${data.name || 'A product in your cart'} only has ${current} unit(s) left in stock.`)
          err.code = 'INSUFFICIENT_STOCK'
          throw err
        }
      }
    }

    const updatedIds = []
    for (const { ref, productId, qty, data } of snapshots) {
      const current = normalizeStock(data.stock, DEFAULT_INITIAL_STOCK)
      const nextStock = Math.max(0, current - qty)
      transaction.update(ref, {
        stock: nextStock,
        updatedAt: serverTimestamp(),
      })
      updatedIds.push(productId)
    }

    transaction.set(orderRef, {
      ...orderPayload,
      stockDeducted: updatedIds.length > 0,
      stockRestored: false,
      createdAt: serverTimestamp(),
    })

    result = {
      orderId: orderRef.id,
      alreadyExists: false,
      stockDeducted: updatedIds.length > 0,
      updatedIds,
    }
  })

  if (result.updatedIds.length > 0) {
    await invalidateCatalogCache(dbInstance)
  }

  return result
}

/**
 * Customer self-service order cancellation (Pending / Processing orders only).
 * Atomically checks live order status + restores product stock once inside one transaction.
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

  const quantitiesByDocId =
    order.stockDeducted !== false && !order.stockRestored
      ? await resolveProductDocIds(order.items || [], dbInstance, productsList)
      : new Map()

  let restocked = false
  let orderUpdatedInTx = false
  let alreadyRestoredInDb = Boolean(order.stockRestored)

  if (typeof runTransaction === 'function' && dbInstance) {
    await runTransaction(dbInstance, async (transaction) => {
      const orderRef = doc(dbInstance, 'orders', order.id)
      const orderSnap = await transaction.get(orderRef)
      const hasLiveOrder = Boolean(orderSnap?.exists?.())
      const liveOrder = hasLiveOrder ? { id: order.id, ...orderSnap.data() } : order

      if (hasLiveOrder && !canCustomerCancelOrder(liveOrder)) {
        throw new Error('This order can no longer be cancelled directly because it is already shipped or completed.')
      }

      alreadyRestoredInDb = Boolean(liveOrder.stockRestored)
      const shouldRestock = liveOrder.stockDeducted !== false && !alreadyRestoredInDb
      const snapshots =
        shouldRestock && quantitiesByDocId.size > 0
          ? await readProductSnapshotsInTx(transaction, quantitiesByDocId, dbInstance)
          : []

      for (const { ref, qty, data } of snapshots) {
        const current = normalizeStock(data.stock, DEFAULT_INITIAL_STOCK)
        transaction.update(ref, {
          stock: current + qty,
          updatedAt: serverTimestamp(),
        })
        restocked = true
      }

      if (hasLiveOrder) {
        transaction.update(orderRef, {
          status: 'Cancelled',
          cancelReason: cleanReason,
          cancelledBy: 'customer',
          cancelledAt: serverTimestamp(),
          stockRestored: Boolean(alreadyRestoredInDb || restocked),
          updatedAt: serverTimestamp(),
        })
        orderUpdatedInTx = true
      }
    })
  }

  if (!orderUpdatedInTx) {
    await updateDoc(doc(dbInstance, 'orders', order.id), {
      status: 'Cancelled',
      cancelReason: cleanReason,
      cancelledBy: 'customer',
      cancelledAt: serverTimestamp(),
      stockRestored: Boolean(alreadyRestoredInDb || restocked),
      updatedAt: serverTimestamp(),
    })
  }

  if (restocked) {
    await invalidateCatalogCache(dbInstance)
  }

  return { status: 'Cancelled', stockRestored: Boolean(alreadyRestoredInDb || restocked) }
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
 * Atomically executes Admin order status transitions and single-use stock restoration.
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
  const isRestockStatus = normalizedNext === 'cancelled' || normalizedNext === 'returned'

  const quantitiesByDocId =
    isRestockStatus && order.stockDeducted !== false && !order.stockRestored
      ? await resolveProductDocIds(order.items || [], dbInstance, productsList)
      : new Map()

  let restocked = false
  let orderUpdatedInTx = false
  let alreadyRestoredInDb = Boolean(order.stockRestored)

  if (typeof runTransaction === 'function' && dbInstance) {
    await runTransaction(dbInstance, async (transaction) => {
      const orderRef = doc(dbInstance, 'orders', order.id)
      const orderSnap = await transaction.get(orderRef)
      const hasLiveOrder = Boolean(orderSnap?.exists?.())
      const liveOrder = hasLiveOrder ? { id: order.id, ...orderSnap.data() } : order

      alreadyRestoredInDb = Boolean(liveOrder.stockRestored)
      const shouldRestock = isRestockStatus && liveOrder.stockDeducted !== false && !alreadyRestoredInDb
      const snapshots =
        shouldRestock && quantitiesByDocId.size > 0
          ? await readProductSnapshotsInTx(transaction, quantitiesByDocId, dbInstance)
          : []

      for (const { ref, qty, data } of snapshots) {
        const current = normalizeStock(data.stock, DEFAULT_INITIAL_STOCK)
        transaction.update(ref, {
          stock: current + qty,
          updatedAt: serverTimestamp(),
        })
        restocked = true
      }

      if (hasLiveOrder) {
        const updatePayload = {
          status: nextStatus,
          ...extraFields,
          updatedAt: serverTimestamp(),
        }
        if (restocked) updatePayload.stockRestored = true
        if (normalizedNext === 'cancelled' && !liveOrder.cancelledAt) {
          updatePayload.cancelledBy = liveOrder.cancelledBy || 'admin'
          updatePayload.cancelledAt = serverTimestamp()
        }
        if (normalizedNext === 'returned' && !liveOrder.returnedAt) {
          updatePayload.returnedAt = serverTimestamp()
        }
        transaction.update(orderRef, updatePayload)
        orderUpdatedInTx = true
      }
    })
  }

  if (!orderUpdatedInTx) {
    const updatePayload = {
      status: nextStatus,
      ...extraFields,
      updatedAt: serverTimestamp(),
    }
    if (restocked) updatePayload.stockRestored = true
    if (normalizedNext === 'cancelled' && !order.cancelledAt) {
      updatePayload.cancelledBy = order.cancelledBy || 'admin'
      updatePayload.cancelledAt = serverTimestamp()
    }
    if (normalizedNext === 'returned' && !order.returnedAt) {
      updatePayload.returnedAt = serverTimestamp()
    }
    await updateDoc(doc(dbInstance, 'orders', order.id), updatePayload)
  }

  if (restocked) {
    await invalidateCatalogCache(dbInstance)
  }

  return { status: nextStatus, stockRestored: Boolean(alreadyRestoredInDb || restocked), restocked }
}
