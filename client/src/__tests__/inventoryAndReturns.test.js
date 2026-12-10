import { describe, it, expect, vi } from 'vitest'

const { mockDoc, mockUpdateDoc, mockRunTransaction, mockGetDocs, mockSetDoc } = vi.hoisted(() => ({
  mockDoc: vi.fn((_db, col, id) => ({ path: `${col}/${id}`, id })),
  mockUpdateDoc: vi.fn().mockResolvedValue(undefined),
  mockRunTransaction: vi.fn(),
  mockGetDocs: vi.fn(),
  mockSetDoc: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('firebase/firestore', () => ({
  collection: vi.fn((_db, name) => ({ path: name })),
  doc: mockDoc,
  getDocs: mockGetDocs,
  query: vi.fn((...args) => args),
  where: vi.fn((...args) => args),
  runTransaction: mockRunTransaction,
  serverTimestamp: vi.fn(() => '__SERVER_TS__'),
  setDoc: mockSetDoc,
  updateDoc: mockUpdateDoc,
}))

vi.mock('../firebase', () => ({
  db: { __isMockDb: true },
}))

import {
  DEFAULT_INITIAL_STOCK,
  LOW_STOCK_THRESHOLD,
  normalizeStock,
  getStockStatus,
  canCustomerCancelOrder,
  canCustomerRequestReturn,
  isNonRevenueStatus,
  validateCartStock,
  adjustProductStockForOrder,
  submitCustomerOrderCancellation,
  submitCustomerReturnRequest,
  updateAdminOrderWithInventory,
} from '../utils/inventory'

describe('Inventory & Return/Cancel Helpers', () => {
  it('normalizes stock safely and maps stock statuses', () => {
    expect(normalizeStock(undefined)).toBe(DEFAULT_INITIAL_STOCK)
    expect(normalizeStock(-5)).toBe(0)
    expect(normalizeStock('14.8')).toBe(14)

    expect(getStockStatus(0)).toEqual({ status: 'out', label: 'Out of Stock', stock: 0 })
    expect(getStockStatus(LOW_STOCK_THRESHOLD)).toEqual({
      status: 'low',
      label: `Low Stock (${LOW_STOCK_THRESHOLD} left)`,
      stock: LOW_STOCK_THRESHOLD,
    })
    expect(getStockStatus(42)).toEqual({ status: 'in', label: 'In Stock (42)', stock: 42 })
  })

  it('validates cart stock against current product inventory', () => {
    const products = [
      { id: 'prod-1', slug: 'magnesium', name: 'Magnesium Gummies', stock: 3 },
      { id: 'prod-2', slug: 'vitamin-c', name: 'Vitamin C Gummies', stock: 0 },
    ]

    expect(validateCartStock([{ id: 'prod-1', slug: 'magnesium', quantity: 2 }], products)).toEqual({
      ok: true,
      insufficient: [],
    })

    const fail = validateCartStock(
      [
        { id: 'prod-1', slug: 'magnesium', name: 'Magnesium Gummies', quantity: 5 },
        { id: 'prod-2', slug: 'vitamin-c', name: 'Vitamin C Gummies', quantity: 1 },
      ],
      products
    )
    expect(fail.ok).toBe(false)
    expect(fail.insufficient).toHaveLength(2)
    expect(fail.insufficient[0]).toMatchObject({ slug: 'magnesium', requested: 5, available: 3 })
    expect(fail.insufficient[1]).toMatchObject({ slug: 'vitamin-c', requested: 1, available: 0 })
  })

  it('enforces order eligibility rules and revenue exclusions cleanly', () => {
    expect(canCustomerCancelOrder({ status: 'Pending' })).toBe(true)
    expect(canCustomerCancelOrder({ status: 'Processing' })).toBe(true)
    expect(canCustomerCancelOrder({ status: 'Shipped' })).toBe(false)
    expect(canCustomerCancelOrder({ status: 'Delivered' })).toBe(false)

    expect(canCustomerRequestReturn({ status: 'Delivered' })).toBe(true)
    expect(canCustomerRequestReturn({ status: 'Return Requested' })).toBe(false)
    expect(canCustomerRequestReturn({ status: 'Pending' })).toBe(false)

    expect(isNonRevenueStatus('Cancelled')).toBe(true)
    expect(isNonRevenueStatus('Returned')).toBe(true)
    expect(isNonRevenueStatus('Delivered')).toBe(false)
  })

  it('atomically deducts and restores product stock via Firestore transaction', async () => {
    const store = new Map([['products/mag-doc', { stock: 25 }]])

    mockRunTransaction.mockImplementation(async (_db, fn) => {
      const tx = {
        get: async (ref) => ({
          exists: () => store.has(ref.path),
          data: () => store.get(ref.path),
        }),
        update: (ref, patch) => {
          const cur = store.get(ref.path) || {}
          store.set(ref.path, { ...cur, ...patch })
        },
      }
      await fn(tx)
    })

    const productsList = [{ id: 'mag-doc', slug: 'magnesium' }]
    const deductRes = await adjustProductStockForOrder(
      [{ slug: 'magnesium', quantity: 4 }],
      -1,
      { dbInstance: { __isMockDb: true }, productsList }
    )
    expect(deductRes).toEqual({ adjusted: true, updatedIds: ['mag-doc'] })
    expect(store.get('products/mag-doc').stock).toBe(21)

    const restockRes = await adjustProductStockForOrder(
      [{ slug: 'magnesium', quantity: 4 }],
      1,
      { dbInstance: { __isMockDb: true }, productsList }
    )
    expect(restockRes).toEqual({ adjusted: true, updatedIds: ['mag-doc'] })
    expect(store.get('products/mag-doc').stock).toBe(25)
  })

  it('allows customer cancellation with single automatic restock and blocks non-cancellable orders', async () => {
    mockUpdateDoc.mockClear()
    const store = new Map([['products/acv-doc', { stock: 18 }]])
    mockRunTransaction.mockImplementation(async (_db, fn) => {
      const tx = {
        get: async (ref) => ({
          exists: () => store.has(ref.path),
          data: () => store.get(ref.path),
        }),
        update: (ref, patch) => store.set(ref.path, { ...(store.get(ref.path) || {}), ...patch }),
      }
      await fn(tx)
    })

    const res = await submitCustomerOrderCancellation(
      {
        id: 'order-1',
        status: 'Processing',
        stockDeducted: true,
        stockRestored: false,
        items: [{ id: 'acv-doc', slug: 'apple-cider-vinegar', quantity: 2 }],
      },
      'Ordered by mistake',
      [{ id: 'acv-doc', slug: 'apple-cider-vinegar' }],
      { __isMockDb: true }
    )

    expect(res).toEqual({ status: 'Cancelled', stockRestored: true })
    expect(store.get('products/acv-doc').stock).toBe(20)
    expect(mockUpdateDoc).toHaveBeenCalledWith(
      expect.objectContaining({ path: 'orders/order-1' }),
      expect.objectContaining({
        status: 'Cancelled',
        cancelReason: 'Ordered by mistake',
        cancelledBy: 'customer',
        stockRestored: true,
      })
    )

    await expect(
      submitCustomerOrderCancellation({ id: 'order-2', status: 'Shipped', items: [] }, 'Late')
    ).rejects.toThrow(/already shipped/i)
  })

  it('submits return request on delivered orders and restocks once when admin approves return', async () => {
    mockUpdateDoc.mockClear()
    const store = new Map([['products/mel-doc', { stock: 9 }]])
    mockRunTransaction.mockImplementation(async (_db, fn) => {
      const tx = {
        get: async (ref) => ({
          exists: () => store.has(ref.path),
          data: () => store.get(ref.path),
        }),
        update: (ref, patch) => store.set(ref.path, { ...(store.get(ref.path) || {}), ...patch }),
      }
      await fn(tx)
    })

    const retRes = await submitCustomerReturnRequest(
      { id: 'order-3', status: 'Delivered' },
      'Damaged bottle seal',
      { __isMockDb: true }
    )
    expect(retRes).toEqual({ status: 'Return Requested' })

    const adminApprove = await updateAdminOrderWithInventory(
      {
        id: 'order-3',
        status: 'Return Requested',
        stockDeducted: true,
        stockRestored: false,
        items: [{ id: 'mel-doc', slug: 'melatonin', quantity: 3 }],
      },
      'Returned',
      { returnResolutionNote: 'Approved' },
      [{ id: 'mel-doc', slug: 'melatonin' }],
      { __isMockDb: true }
    )
    expect(adminApprove).toEqual({ status: 'Returned', stockRestored: true, restocked: true })
    expect(store.get('products/mel-doc').stock).toBe(12)

    // Calling Admin status update again when already stockRestored must NOT double-restock!
    const repeatCall = await updateAdminOrderWithInventory(
      {
        id: 'order-3',
        status: 'Returned',
        stockDeducted: true,
        stockRestored: true,
        items: [{ id: 'mel-doc', slug: 'melatonin', quantity: 3 }],
      },
      'Returned',
      {},
      [{ id: 'mel-doc', slug: 'melatonin' }],
      { __isMockDb: true }
    )
    expect(repeatCall).toEqual({ status: 'Returned', stockRestored: true, restocked: false })
    expect(store.get('products/mel-doc').stock).toBe(12)
  })
})
