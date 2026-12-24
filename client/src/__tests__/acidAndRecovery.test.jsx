import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom'

const { store, mockState } = vi.hoisted(() => ({
  store: {
    products: new Map(),
    orders: new Map(),
    coupons: new Map(),
  },
  mockState: {
    txCount: 0,
    txDelayMs: 0,
  },
}))

vi.mock('../firebase', () => ({
  db: { __mock: true },
  auth: { currentUser: null },
}))

vi.mock('firebase/firestore', () => {
  const collection = (_db, name) => ({ __collection: name })
  const doc = (_db, colName, id) => ({ __collection: colName, id })
  const where = (field, op, value) => ({ field, op, value })
  const query = (colRef, ...constraints) => ({
    __collection: colRef.__collection,
    constraints,
  })
  const serverTimestamp = () => ({ __ts: true })

  const getDocs = vi.fn(async (target) => {
    const colName = target.__collection
    const colMap = store[colName] || new Map()
    let entries = Array.from(colMap.entries())
    if (Array.isArray(target.constraints)) {
      for (const c of target.constraints) {
        if (c.op === '==') {
          entries = entries.filter(([, v]) => v?.[c.field] === c.value)
        }
      }
    }
    return {
      empty: entries.length === 0,
      docs: entries.map(([id, data]) => ({
        id,
        data: () => ({ ...data }),
      })),
    }
  })

  const runTransaction = vi.fn(async (_db, updateFn) => {
    mockState.txCount += 1
    if (mockState.txDelayMs > 0) {
      await new Promise((r) => setTimeout(r, mockState.txDelayMs))
    }

    const stagedWrites = []
    const stagedUpdates = []
    const tx = {
      get: async (ref) => {
        const colMap = store[ref.__collection]
        const data = colMap?.get(ref.id)
        return {
          exists: () => Boolean(data),
          data: () => (data ? { ...data } : undefined),
        }
      },
      set: (ref, data) => {
        stagedWrites.push({ ref, data: { ...data } })
      },
      update: (ref, updates) => {
        stagedUpdates.push({ ref, updates })
      },
    }

    const result = await updateFn(tx)

    for (const { ref, data } of stagedWrites) {
      if (!store[ref.__collection]) store[ref.__collection] = new Map()
      store[ref.__collection].set(ref.id, data)
    }
    for (const { ref, updates } of stagedUpdates) {
      const colMap = store[ref.__collection]
      if (!colMap || !colMap.has(ref.id)) {
        throw new Error(`Document not found: ${ref.__collection}/${ref.id}`)
      }
      colMap.set(ref.id, { ...colMap.get(ref.id), ...updates })
    }

    return result
  })

  const addDoc = vi.fn()
  const updateDoc = vi.fn()
  const setDoc = vi.fn()

  return {
    collection,
    doc,
    getDocs,
    query,
    where,
    serverTimestamp,
    runTransaction,
    addDoc,
    updateDoc,
    setDoc,
  }
})

vi.mock('../context/CampaignContext', () => ({
  useCampaign: () => ({
    activePhase: { id: 'live', allowPurchase: true, badge: 'STANDARD STORE' },
    activePhaseId: 'live',
  }),
}))

vi.mock('../context/ProductContext', () => ({
  useProducts: () => ({
    products: Array.from(store.products.entries()).map(([id, data]) => ({ id, ...data })),
  }),
}))

vi.mock('../utils/tracking', async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    getAttribution: () => ({}),
    trackInitiateCheckout: vi.fn(),
    trackPurchase: vi.fn(),
  }
})

import Checkout from '../pages/Checkout'
import { createOrderAtomic, submitCustomerOrderCancellation } from '../utils/inventory'

function renderCheckout({
  cart = [],
  clearCart = vi.fn(),
  currentUser = { uid: 'u1', displayName: 'Test Buyer', email: 'buyer@example.com' },
} = {}) {
  function OutletWrapper() {
    return <Outlet context={{ cart, clearCart, currentUser }} />
  }
  return render(
    <MemoryRouter initialEntries={['/checkout']}>
      <Routes>
        <Route element={<OutletWrapper />}>
          <Route path="/checkout" element={<Checkout />} />
          <Route path="/shop" element={<div>Shop Page</div>} />
        </Route>
      </Routes>
    </MemoryRouter>
  )
}

describe('ACID Inventory, Cancellation Concurrency & Checkout Recovery', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    sessionStorage.clear()
    store.products.clear()
    store.orders.clear()
    store.coupons.clear()
    mockState.txCount = 0
    mockState.txDelayMs = 0

    store.products.set('prod-1', {
      slug: 'multivitamin-gummies',
      name: 'Multivitamin Gummies',
      price: 580,
      stock: 5,
    })

    global.fetch = vi.fn((url) => {
      if (String(url).includes('/api/config/razorpay-key')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ keyId: null, configured: false }),
        })
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })
  })

  it('createOrderAtomic is atomic and idempotent for deterministic orderDocId', async () => {
    const payload = {
      name: 'Aarav',
      items: [{ slug: 'multivitamin-gummies', name: 'Multivitamin Gummies', price: 580, quantity: 2 }],
      total: 1160,
      paymentStatus: 'paid',
      paymentId: 'pay_atomic_1',
    }
    const productsList = [{ id: 'prod-1', slug: 'multivitamin-gummies', name: 'Multivitamin Gummies', stock: 5 }]

    const first = await createOrderAtomic(payload, {
      orderDocId: 'pay_atomic_1',
      productsList,
      allowBackorderOnPaid: true,
    })

    expect(first.orderId).toBe('pay_atomic_1')
    expect(first.alreadyExists).toBe(false)
    expect(first.stockDeducted).toBe(true)
    expect(store.products.get('prod-1').stock).toBe(3)
    expect(store.orders.get('pay_atomic_1').paymentId).toBe('pay_atomic_1')

    // Second call with same orderDocId must NOT double-deduct stock or overwrite order
    const second = await createOrderAtomic(payload, {
      orderDocId: 'pay_atomic_1',
      productsList,
      allowBackorderOnPaid: true,
    })

    expect(second.orderId).toBe('pay_atomic_1')
    expect(second.alreadyExists).toBe(true)
    expect(store.products.get('prod-1').stock).toBe(3)
  })

  it('createOrderAtomic aborts without creating order when stock is insufficient on COD', async () => {
    const payload = {
      name: 'Aarav',
      items: [{ slug: 'multivitamin-gummies', name: 'Multivitamin Gummies', price: 580, quantity: 10 }],
      total: 5800,
      paymentStatus: 'cod_pending',
    }
    const productsList = [{ id: 'prod-1', slug: 'multivitamin-gummies', name: 'Multivitamin Gummies', stock: 5 }]

    await expect(
      createOrderAtomic(payload, {
        orderDocId: 'cod_overdraw_1',
        productsList,
        allowBackorderOnPaid: false,
      })
    ).rejects.toMatchObject({ code: 'INSUFFICIENT_STOCK' })

    expect(store.orders.has('cod_overdraw_1')).toBe(false)
    expect(store.products.get('prod-1').stock).toBe(5)
  })

  it('submitCustomerOrderCancellation enforces live DB status and prevents double restock', async () => {
    const productsList = [{ id: 'prod-1', slug: 'multivitamin-gummies', name: 'Multivitamin Gummies', stock: 3 }]
    store.products.set('prod-1', { slug: 'multivitamin-gummies', name: 'Multivitamin Gummies', stock: 3 })
    store.orders.set('ord-live-1', {
      status: 'Shipped',
      stockDeducted: true,
      stockRestored: false,
      items: [{ slug: 'multivitamin-gummies', name: 'Multivitamin Gummies', quantity: 2 }],
    })

    // Client object is stale ('Processing'), but DB already transitioned to 'Shipped'
    await expect(
      submitCustomerOrderCancellation(
        {
          id: 'ord-live-1',
          status: 'Processing',
          stockDeducted: true,
          stockRestored: false,
          items: [{ slug: 'multivitamin-gummies', name: 'Multivitamin Gummies', quantity: 2 }],
        },
        'Changed my mind',
        productsList
      )
    ).rejects.toThrow(/already shipped or completed/i)
    expect(store.products.get('prod-1').stock).toBe(3)

    // Now test active Processing order -> single atomic restock & cancel
    store.orders.set('ord-live-2', {
      status: 'Processing',
      stockDeducted: true,
      stockRestored: false,
      items: [{ slug: 'multivitamin-gummies', name: 'Multivitamin Gummies', quantity: 2 }],
    })

    const res = await submitCustomerOrderCancellation(
      {
        id: 'ord-live-2',
        status: 'Processing',
        stockDeducted: true,
        stockRestored: false,
        items: [{ slug: 'multivitamin-gummies', name: 'Multivitamin Gummies', quantity: 2 }],
      },
      'Ordered wrong flavour',
      productsList
    )

    expect(res.status).toBe('Cancelled')
    expect(res.stockRestored).toBe(true)
    expect(store.products.get('prod-1').stock).toBe(5)
    expect(store.orders.get('ord-live-2').status).toBe('Cancelled')
    expect(store.orders.get('ord-live-2').stockRestored).toBe(true)

    // Re-running cancellation after DB transitioned to Cancelled must abort & NOT restock again
    await expect(
      submitCustomerOrderCancellation(
        {
          id: 'ord-live-2',
          status: 'Processing',
          stockDeducted: true,
          stockRestored: false,
          items: [{ slug: 'multivitamin-gummies', name: 'Multivitamin Gummies', quantity: 2 }],
        },
        'Retry cancel',
        productsList
      )
    ).rejects.toThrow(/already shipped or completed/i)
    expect(store.products.get('prod-1').stock).toBe(5)
  })

  it('renders pending paid order recovery popup even when cart is empty and recovers order on retry', async () => {
    localStorage.setItem(
      'pls_pending_paid_order',
      JSON.stringify({
        paymentId: 'pay_recover_empty_cart',
        razorpayOrderId: 'order_rzp_recover_1',
        payload: {
          name: 'Priya Sharma',
          email: 'priya@example.com',
          phone: '+919876543210',
          status: 'Processing',
          paymentStatus: 'paid',
          paymentMethod: 'Razorpay',
          paymentId: 'pay_recover_empty_cart',
          razorpayOrderId: 'order_rzp_recover_1',
          total: 1160,
          items: [{ slug: 'multivitamin-gummies', name: 'Multivitamin Gummies', price: 580, quantity: 2 }],
        },
      })
    )

    renderCheckout({ cart: [] })

    await waitFor(() =>
      expect(screen.getByRole('dialog')).toHaveTextContent(/Payment Received/i)
    )

    fireEvent.click(screen.getByRole('button', { name: /Retry Saving Order \(No Charge\)/i }))

    await waitFor(() => {
      expect(store.orders.has('pay_recover_empty_cart')).toBe(true)
    })
    expect(store.products.get('prod-1').stock).toBe(3)
    expect(localStorage.getItem('pls_pending_paid_order')).toBeNull()
  })

  it('prevents duplicate order submission on rapid double-click in COD checkout', async () => {
    mockState.txDelayMs = 40
    const clearCart = vi.fn()
    renderCheckout({
      clearCart,
      cart: [{ id: 'prod-1', slug: 'multivitamin-gummies', name: 'Multivitamin Gummies', price: 580, quantity: 1 }],
    })

    const submitBtn = await screen.findByRole('button', { name: /Place Order \(₹679\)/i })
    fireEvent.change(screen.getByPlaceholderText('+91 XXXXXXXXXX'), { target: { value: '+91 9876543210' } })
    fireEvent.change(screen.getByPlaceholderText('Flat/House No, Street, Area'), { target: { value: '123 Marine Drive' } })
    fireEvent.change(screen.getByPlaceholderText('Mumbai'), { target: { value: 'Mumbai' } })
    fireEvent.change(screen.getByPlaceholderText('400001'), { target: { value: '400001' } })

    // Rapid double click inside same tick before React state disables button
    fireEvent.click(submitBtn)
    fireEvent.click(submitBtn)

    await waitFor(() => {
      expect(store.orders.size).toBe(1)
    })
    expect(mockState.txCount).toBe(1)
    expect(store.products.get('prod-1').stock).toBe(4)
  })
})
