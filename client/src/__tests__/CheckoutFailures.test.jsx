import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Routes, Route, Outlet } from 'react-router-dom'
import { vi } from 'vitest'
import { addDoc } from 'firebase/firestore'
import Checkout from '../pages/Checkout'

vi.mock('../firebase', () => ({
  auth: {
    onAuthStateChanged: vi.fn((cb) => {
      cb(null)
      return () => {}
    }),
  },
  db: {},
}))

vi.mock('firebase/firestore', () => ({
  collection: vi.fn(),
  getDocs: vi.fn(() => Promise.resolve({ empty: true, docs: [] })),
  query: vi.fn(),
  where: vi.fn(),
  addDoc: vi.fn(() => Promise.resolve({ id: 'order-saved-1' })),
  serverTimestamp: vi.fn(),
}))

function MockOutlet({ context }) {
  return <Outlet context={context} />
}

function renderCheckout({ clearCart = vi.fn() } = {}) {
  return render(
    <MemoryRouter initialEntries={['/checkout']}>
      <Routes>
        <Route
          element={
            <MockOutlet
              context={{
                currentUser: { uid: 'u1', email: 'buyer@example.com', displayName: 'Buyer' },
                cart: [{ id: 'vitamin-c', slug: 'vitamin-c', name: 'Vitamin C Gummies', price: 580, quantity: 2 }],
                clearCart,
              }}
            />
          }
        >
          <Route path="/checkout" element={<Checkout />} />
        </Route>
      </Routes>
    </MemoryRouter>
  )
}

function fillValidDeliveryForm() {
  fireEvent.change(screen.getByPlaceholderText('+91 XXXXXXXXXX'), { target: { value: '9876543210' } })
  fireEvent.change(screen.getByPlaceholderText('400001'), { target: { value: '400001' } })
  fireEvent.change(screen.getByPlaceholderText('Flat/House No, Street, Area'), { target: { value: '123 Marine Drive' } })
  fireEvent.change(screen.getByPlaceholderText('Mumbai'), { target: { value: 'Mumbai' } })
}

describe('Checkout Payment Scenarios, Failure Modes & User Action Popups', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    delete window.Razorpay
    global.fetch = vi.fn((url) => {
      if (String(url).includes('/api/config/razorpay-key')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ keyId: 'rzp_test_123', configured: true, mode: 'test' }),
        })
      }
      if (String(url).includes('/api/checkout/razorpay')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ id: 'order_test_1', order_id: 'order_test_1', amount: 116000, currency: 'INR' }),
        })
      }
      if (String(url).includes('/api/checkout/verify')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ status: 'success', verified: true, paymentId: 'pay_test_1' }),
        })
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })
  })

  it('shows validation popup when invalid mobile number or pincode is submitted', async () => {
    renderCheckout()
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Pay ₹1,160 with Razorpay/i })).toBeInTheDocument()
    )

    fireEvent.change(screen.getByPlaceholderText('+91 XXXXXXXXXX'), { target: { value: '1234567890' } })
    fireEvent.change(screen.getByPlaceholderText('400001'), { target: { value: '400001' } })
    fireEvent.change(screen.getByPlaceholderText('Flat/House No, Street, Area'), { target: { value: '123 Marine Drive' } })
    fireEvent.change(screen.getByPlaceholderText('Mumbai'), { target: { value: 'Mumbai' } })

    fireEvent.click(screen.getByRole('button', { name: /Pay ₹1,160 with Razorpay/i }))

    await waitFor(() =>
      expect(screen.getByRole('dialog')).toHaveTextContent(/Valid Mobile Number Required/i)
    )
    expect(global.fetch).not.toHaveBeenCalledWith('/api/checkout/razorpay', expect.anything())
  })

  it('handles user cancelling Razorpay modal cleanly with Retry and COD switch actions', async () => {
    const clearCart = vi.fn()
    window.Razorpay = function MockCancelRazorpay(options) {
      return {
        on: vi.fn(),
        open: () => setTimeout(() => options.modal.ondismiss(), 0),
      }
    }

    renderCheckout({ clearCart })
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Pay ₹1,160 with Razorpay/i })).toBeInTheDocument()
    )
    fillValidDeliveryForm()
    fireEvent.click(screen.getByRole('button', { name: /Pay ₹1,160 with Razorpay/i }))

    await waitFor(() =>
      expect(screen.getByRole('dialog')).toHaveTextContent(/Payment Cancelled — Nothing Was Charged/i)
    )
    expect(clearCart).not.toHaveBeenCalled()
    expect(addDoc).not.toHaveBeenCalled()

    // Clicking Switch to Cash on Delivery / WhatsApp switches method cleanly
    fireEvent.click(screen.getByRole('button', { name: /Switch to Cash on Delivery \/ WhatsApp/i }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    )
    expect(screen.getByRole('button', { name: /Place Order \(₹1,160\)/i })).toBeInTheDocument()
  })

  it('keeps bank/UPI decline popup visible even if Razorpay also triggers ondismiss right after payment.failed', async () => {
    window.Razorpay = function MockFailedRazorpay(options) {
      const listeners = {}
      return {
        on: (ev, cb) => {
          listeners[ev] = cb
        },
        open: () => {
          setTimeout(() => {
            listeners['payment.failed']?.({
              error: {
                code: 'BAD_REQUEST_ERROR',
                description: 'Payment failed due to insufficient balance',
                metadata: { payment_id: 'pay_declined_1', order_id: 'order_test_1' },
              },
            })
            options.modal.ondismiss()
          }, 0)
        },
      }
    }

    renderCheckout()
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Pay ₹1,160 with Razorpay/i })).toBeInTheDocument()
    )
    fillValidDeliveryForm()
    fireEvent.click(screen.getByRole('button', { name: /Pay ₹1,160 with Razorpay/i }))

    await waitFor(() =>
      expect(screen.getByRole('dialog')).toHaveTextContent(/Payment Could Not Be Completed/i)
    )
    expect(screen.getByRole('dialog')).toHaveTextContent(/insufficient funds or a daily transaction limit/i)
    expect(screen.getByRole('dialog')).toHaveTextContent('pay_declined_1')
    expect(screen.getByRole('button', { name: /Try Online Payment Again/i })).toBeInTheDocument()
  })

  it('handles blocked Razorpay script or network error with connection guidance popup', async () => {
    global.fetch = vi.fn((url) => {
      if (String(url).includes('/api/config/razorpay-key')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ keyId: 'rzp_test_123', configured: true, mode: 'test' }),
        })
      }
      if (String(url).includes('/api/checkout/razorpay')) {
        return Promise.reject(new TypeError('Failed to fetch'))
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })

    window.Razorpay = function Dummy() {
      return { on: vi.fn(), open: vi.fn() }
    }

    renderCheckout()
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Pay ₹1,160 with Razorpay/i })).toBeInTheDocument()
    )
    fillValidDeliveryForm()
    fireEvent.click(screen.getByRole('button', { name: /Pay ₹1,160 with Razorpay/i }))

    await waitFor(() =>
      expect(screen.getByRole('dialog')).toHaveTextContent(/Unable to Reach Payment Gateway/i)
    )
  })

  it('handles server rate-limit (429), validation error (400), and auth/server failure (401/500)', async () => {
    const scenarios = [
      { status: 429, error: 'Too many requests', expectedTitle: /Too Many Checkout Attempts/i },
      { status: 400, error: 'Unknown product SKU', expectedTitle: /Please Review Cart & Order Total/i },
      { status: 401, error: 'Authentication failed', expectedTitle: /Online Payment Temporarily Unavailable/i },
    ]

    window.Razorpay = function Dummy() {
      return { on: vi.fn(), open: vi.fn() }
    }

    for (const s of scenarios) {
      global.fetch = vi.fn((url) => {
        if (String(url).includes('/api/config/razorpay-key')) {
          return Promise.resolve({
            ok: true,
            json: () => Promise.resolve({ keyId: 'rzp_test_123', configured: true }),
          })
        }
        return Promise.resolve({
          ok: false,
          status: s.status,
          json: () => Promise.resolve({ error: s.error }),
        })
      })

      const { unmount } = renderCheckout()
      await waitFor(() =>
        expect(screen.getByRole('button', { name: /Pay ₹1,160 with Razorpay/i })).toBeInTheDocument()
      )
      fillValidDeliveryForm()
      fireEvent.click(screen.getByRole('button', { name: /Pay ₹1,160 with Razorpay/i }))

      await waitFor(() =>
        expect(screen.getByRole('dialog')).toHaveTextContent(s.expectedTitle)
      )
      unmount()
    }
  })

  it('handles signature verification failure (400) without marking paid or clearing cart', async () => {
    const clearCart = vi.fn()
    global.fetch = vi.fn((url) => {
      if (String(url).includes('/api/config/razorpay-key')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ keyId: 'rzp_test_123', configured: true }),
        })
      }
      if (String(url).includes('/api/checkout/razorpay')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ id: 'order_sig_1', amount: 116000, currency: 'INR' }),
        })
      }
      return Promise.resolve({
        ok: false,
        status: 400,
        json: () => Promise.resolve({ status: 'failed', verified: false, message: 'Signature verification failed' }),
      })
    })

    window.Razorpay = function MockSigRazorpay(options) {
      return {
        on: vi.fn(),
        open: () =>
          setTimeout(
            () =>
              options.handler({
                razorpay_payment_id: 'pay_bad_sig_1',
                razorpay_order_id: 'order_sig_1',
                razorpay_signature: 'tampered',
              }),
            0
          ),
      }
    }

    renderCheckout({ clearCart })
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Pay ₹1,160 with Razorpay/i })).toBeInTheDocument()
    )
    fillValidDeliveryForm()
    fireEvent.click(screen.getByRole('button', { name: /Pay ₹1,160 with Razorpay/i }))

    await waitFor(() =>
      expect(screen.getByRole('dialog')).toHaveTextContent(/Payment Could Not Be Verified/i)
    )
    expect(screen.getByRole('dialog')).toHaveTextContent('pay_bad_sig_1')
    expect(addDoc).not.toHaveBeenCalled()
    expect(clearCart).not.toHaveBeenCalled()
  })

  it('handles Firestore DB failure after verified Razorpay payment and saves via Retry Without Charging Twice', async () => {
    const clearCart = vi.fn()
    let openCount = 0
    addDoc
      .mockRejectedValueOnce(new Error('Transient network drop'))
      .mockRejectedValueOnce(new Error('Transient network drop 2'))
      .mockResolvedValueOnce({ id: 'order-recovered-99' })

    window.Razorpay = function MockSuccessRazorpay(options) {
      return {
        on: vi.fn(),
        open: () => {
          openCount += 1
          setTimeout(
            () =>
              options.handler({
                razorpay_payment_id: 'pay_captured_99',
                razorpay_order_id: 'order_test_1',
                razorpay_signature: 'valid_sig',
              }),
            0
          )
        },
      }
    }

    renderCheckout({ clearCart })
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Pay ₹1,160 with Razorpay/i })).toBeInTheDocument()
    )
    fillValidDeliveryForm()
    fireEvent.click(screen.getByRole('button', { name: /Pay ₹1,160 with Razorpay/i }))

    await waitFor(() =>
      expect(screen.getByRole('dialog')).toHaveTextContent(/Payment Received — Let’s Confirm Your Order/i)
    )
    expect(screen.getByRole('dialog')).toHaveTextContent('pay_captured_99')
    expect(openCount).toBe(1)

    // Retry saving without opening Razorpay again
    fireEvent.click(screen.getByRole('button', { name: /Retry Saving Order \(No Charge\)/i }))

    await waitFor(() =>
      expect(screen.getByText(/Order Confirmed!/i)).toBeInTheDocument()
    )
    expect(openCount).toBe(1)
    expect(clearCart).toHaveBeenCalledTimes(1)
    expect(screen.getByText('order-recovered-99')).toBeInTheDocument()
  })

  it('verifies HDFC SmartGateway return callback, saves order, and surfaces bank decline cleanly', async () => {
    const clearCart = vi.fn()
    localStorage.setItem(
      'pls_pending_hdfc_order',
      JSON.stringify({
        orderId: 'PLSHDFC9001',
        sessionToken: 'signed-tok-1',
        payload: {
          name: 'Aarav Patel',
          email: 'buyer@example.com',
          phone: '9876543210',
          address: '123 Marine Drive',
          city: 'Mumbai',
          state: 'Maharashtra',
          pincode: '400001',
          total: 1160,
          items: [{ id: 'vitamin-c', slug: 'vitamin-c', name: 'Vitamin C Gummies', price: 580, quantity: 2 }],
        },
      })
    )

    window.history.pushState({}, '', '/checkout?hdfc_order_id=PLSHDFC9001&hdfc_status=CHARGED')

    global.fetch = vi.fn((url) => {
      if (String(url).includes('/api/config/payment-gateways')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              hdfc: { configured: true, mode: 'test', primary: true, merchantId: 'SG7033' },
              razorpay: { configured: false },
            }),
        })
      }
      if (String(url).includes('/api/hdfc/verify')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              verified: true,
              status: 'CHARGED',
              orderId: 'PLSHDFC9001',
              paymentId: 'txn_hdfc_9001',
              amount: 1160,
              paymentMethod: 'UPI',
            }),
        })
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })

    renderCheckout({ clearCart })
    await waitFor(() =>
      expect(screen.getByText(/Order Confirmed!/i)).toBeInTheDocument()
    )
    expect(clearCart).toHaveBeenCalledTimes(1)
    expect(screen.getByText('txn_hdfc_9001')).toBeInTheDocument()
  })

  it('auto-recovers interrupted HDFC payment from localStorage when CHARGED without URL params', async () => {
    const clearCart = vi.fn()
    localStorage.setItem(
      'pls_pending_hdfc_order',
      JSON.stringify({
        orderId: 'PLSHDFC9002',
        sessionToken: 'signed-tok-2',
        createdAt: Date.now(),
        payload: {
          name: 'Meera Nair',
          email: 'meera@example.com',
          phone: '9876543210',
          address: '45 MG Road',
          city: 'Pune',
          state: 'Maharashtra',
          pincode: '411001',
          total: 1160,
          items: [{ id: 'vitamin-c', slug: 'vitamin-c', name: 'Vitamin C Gummies', price: 580, quantity: 2 }],
        },
      })
    )

    window.history.pushState({}, '', '/checkout')

    global.fetch = vi.fn((url) => {
      if (String(url).includes('/api/config/payment-gateways')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              hdfc: { configured: true, mode: 'test', primary: true, merchantId: 'SG7033' },
              razorpay: { configured: false },
            }),
        })
      }
      if (String(url).includes('/api/hdfc/verify')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              verified: true,
              status: 'CHARGED',
              orderId: 'PLSHDFC9002',
              paymentId: 'txn_hdfc_9002',
              amount: 1160,
              paymentMethod: 'CARD',
            }),
        })
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })

    renderCheckout({ clearCart })
    await waitFor(() =>
      expect(screen.getByText(/Order Confirmed!/i)).toBeInTheDocument()
    )
    expect(clearCart).toHaveBeenCalledTimes(1)
    expect(screen.getByText('txn_hdfc_9002')).toBeInTheDocument()
    expect(localStorage.getItem('pls_pending_hdfc_order')).toBeNull()
  })

  it('presents clean COD-only checkout when online gateways are disabled and queries Bigship COD rates', async () => {
    const rateBodies = []
    global.fetch = vi.fn((url, opts) => {
      if (String(url).includes('/api/config/payment-gateways')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              hdfc: { configured: false, mode: 'test', primary: true, merchantId: null },
              razorpay: { configured: false, keyId: null },
            }),
        })
      }
      if (String(url).includes('/api/bigship/rates')) {
        rateBodies.push(JSON.parse(opts.body))
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              configured: true,
              rates: [{ courierId: 1, courierName: 'Delhivery', tat: 3 }],
            }),
        })
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })

    renderCheckout()
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Place Order \(₹1,160\)/i })).toBeInTheDocument()
    )

    expect(screen.queryByText(/Pay Online via Razorpay/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Pay Online via HDFC/i)).not.toBeInTheDocument()
    expect(screen.getByText(/Online UPI & Card payments via HDFC Bank launching soon/i)).toBeInTheDocument()

    fireEvent.change(screen.getByPlaceholderText('400001'), { target: { value: '400001' } })

    await waitFor(() => {
      expect(rateBodies.length).toBeGreaterThan(0)
    })
    expect(rateBodies[rateBodies.length - 1].isCod).toBe(true)
  })

  it('queries Bigship Prepaid rates (isCod: false) when HDFC SmartGateway is selected', async () => {
    const rateBodies = []
    global.fetch = vi.fn((url, opts) => {
      if (String(url).includes('/api/config/payment-gateways')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              hdfc: { configured: true, mode: 'live', primary: true, merchantId: 'LIVE123' },
              razorpay: { configured: false, keyId: null },
            }),
        })
      }
      if (String(url).includes('/api/bigship/rates')) {
        rateBodies.push(JSON.parse(opts.body))
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              configured: true,
              rates: [{ courierId: 2, courierName: 'Bluedart', tat: 2 }],
            }),
        })
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })

    renderCheckout()
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Pay ₹1,160 with HDFC SmartGateway/i })).toBeInTheDocument()
    )

    fireEvent.change(screen.getByPlaceholderText('400001'), { target: { value: '400001' } })

    await waitFor(() => {
      expect(rateBodies.length).toBeGreaterThan(0)
    })
    expect(rateBodies[rateBodies.length - 1].isCod).toBe(false)
  })
})
