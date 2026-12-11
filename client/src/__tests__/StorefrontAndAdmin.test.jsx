import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Routes, Route, Outlet } from 'react-router-dom'
import { vi } from 'vitest'
import { CampaignProvider } from '../context/CampaignContext'
import Product from '../pages/Product'
import Checkout from '../pages/Checkout'
import Admin from '../pages/Admin'
import SEO from '../components/SEO'
import { addDoc } from 'firebase/firestore'
import { buildPdfBytesFromJpegPages, buildPdfFromJpegPages } from '../utils/brochurePdf'
import OrdersManager from '../components/admin/OrdersManager'
import { formatOrderDeliverySheet } from '../utils/deliverySheetPdf'

vi.mock('../firebase', () => ({
  auth: {
    onAuthStateChanged: vi.fn((cb) => {
      cb({ uid: 'admin-1', email: 'admin@protectgummies.com', displayName: 'Admin' })
      return () => {}
    }),
  },
  db: {},
  storage: {},
}))

vi.mock('firebase/auth', () => ({
  signOut: vi.fn(() => Promise.resolve()),
}))

vi.mock('firebase/storage', () => ({
  ref: vi.fn(),
  uploadBytes: vi.fn(),
  getDownloadURL: vi.fn(),
}))

vi.mock('firebase/firestore', () => ({
  collection: vi.fn(),
  getDoc: vi.fn(() => Promise.resolve({ exists: () => false })),
  getDocs: vi.fn(() => Promise.resolve({ docs: [], size: 0 })),
  query: vi.fn(),
  orderBy: vi.fn(),
  where: vi.fn(),
  doc: vi.fn(),
  onSnapshot: vi.fn(() => () => {}),
  setDoc: vi.fn(() => Promise.resolve()),
  addDoc: vi.fn(() => Promise.resolve({ id: 'order-abc' })),
  updateDoc: vi.fn(() => Promise.resolve()),
  deleteDoc: vi.fn(() => Promise.resolve()),
  runTransaction: vi.fn(async (_db, fn) => fn({ get: async () => ({ exists: () => false }), update: vi.fn() })),
  serverTimestamp: vi.fn(),
}))

const MOCK_PRODUCTS = [
  {
    id: 'magnesium',
    slug: 'magnesium',
    name: 'Magnesium Gummies - Cherry Flavour, 30 gummies',
    price: 1180,
    category: 'Minerals & Vitamins',
    short_description: 'Essential mineral support.',
    benefits: 'Restful Sleep|Sugar Free',
    image_url: '/images/products/magnesium.jpg',
  },
]
const MOCK_CATEGORIES = ['All', 'Minerals & Vitamins']

vi.mock('../context/ProductContext', () => ({
  useProducts: () => ({
    products: MOCK_PRODUCTS,
    categories: MOCK_CATEGORIES,
    loading: false,
  }),
}))

function MockOutlet({ context }) {
  return <Outlet context={context} />
}

describe('Product, Checkout & Admin End-to-End Logic', () => {
  beforeEach(() => {
    localStorage.clear()
    global.fetch = vi.fn(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ keyId: 'rzp_test_123', configured: true }),
      })
    )
  })

  it('locks Product detail page during curiosity phase and hides price in products phase', () => {
    localStorage.setItem('pls_demo_phase', 'curiosity')
    const { unmount } = render(
      <MemoryRouter initialEntries={['/product/magnesium']}>
        <CampaignProvider>
          <Routes>
            <Route element={<MockOutlet context={{ currentUser: null }} />}>
              <Route path="/product/:slug" element={<Product />} />
            </Route>
          </Routes>
        </CampaignProvider>
      </MemoryRouter>
    )

    expect(screen.getByText(/Formulation Under Wraps/i)).toBeInTheDocument()
    expect(screen.queryByText(/Magnesium Gummies/i)).not.toBeInTheDocument()
    unmount()

    localStorage.setItem('pls_demo_phase', 'products')
    render(
      <MemoryRouter initialEntries={['/product/magnesium']}>
        <CampaignProvider>
          <Routes>
            <Route element={<MockOutlet context={{ currentUser: null }} />}>
              <Route path="/product/:slug" element={<Product />} />
            </Route>
          </Routes>
        </CampaignProvider>
      </MemoryRouter>
    )

    expect(screen.getByText(/Magnesium Gummies/i)).toBeInTheDocument()
    expect(screen.getByText(/Launch Price Revealing Dec 20/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Save to Wishlist/i })).toBeInTheDocument()
  })

  it('applies LAUNCH25 coupon and detects Razorpay gateway on Checkout', async () => {
    render(
      <MemoryRouter initialEntries={['/checkout']}>
        <Routes>
          <Route
            element={
              <MockOutlet
                context={{
                  currentUser: { uid: 'u1', email: 'buyer@example.com', displayName: 'Buyer' },
                  cart: [{ id: 'magnesium', slug: 'magnesium', name: 'Magnesium Gummies', price: 1000, quantity: 1 }],
                  clearCart: vi.fn(),
                }}
              />
            }
          >
            <Route path="/checkout" element={<Checkout />} />
          </Route>
        </Routes>
      </MemoryRouter>
    )

    await waitFor(() =>
      expect(screen.getByText(/Pay Online via Razorpay/i)).toBeInTheDocument()
    )

    const couponInput = screen.getByPlaceholderText(/Coupon code/i)
    fireEvent.change(couponInput, { target: { value: 'LAUNCH25' } })
    fireEvent.click(screen.getByRole('button', { name: /Apply/i }))

    await waitFor(() =>
      expect(screen.getByText(/LAUNCH25 applied \(25% Launch Offer\)/i)).toBeInTheDocument()
    )
    expect(screen.getByText(/Pay ₹750 with Razorpay/i)).toBeInTheDocument()
  })

  it('renders all ZKperfumes-parity Admin tabs including Campaign, Categories, Brands, Hero Slides, Celebrities & Orders', async () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={['/admin']}>
        <CampaignProvider>
          <Admin />
        </CampaignProvider>
      </MemoryRouter>
    )

    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Campaign/i })).toBeInTheDocument()
    )

    for (const label of [
      'Dashboard',
      'Campaign',
      'Products',
      'Brochure',
      'Orders',
      'Categories',
      'Brands',
      'Coupons',
      'Hero Slides',
      'Celebrities',
      'Reviews',
      'Blog',
      'Team',
    ]) {
      expect(screen.getByRole('button', { name: new RegExp(`^${label}$`, 'i') })).toBeInTheDocument()
    }
    unmount()
  })

  it('requires login before Checkout without hook errors and strips query params from canonical SEO', async () => {
    window.history.pushState({}, '', '/checkout?fbclid=meta123&utm_source=fb')
    render(
      <MemoryRouter initialEntries={['/checkout']}>
        <SEO title="Checkout" />
        <Routes>
          <Route
            element={
              <MockOutlet
                context={{
                  currentUser: null,
                  cart: [{ id: 'magnesium', slug: 'magnesium', name: 'Magnesium Gummies', price: 1000, quantity: 1 }],
                  clearCart: vi.fn(),
                }}
              />
            }
          >
            <Route path="/checkout" element={<Checkout />} />
          </Route>
        </Routes>
      </MemoryRouter>
    )

    await waitFor(() =>
      expect(screen.getByText(/Sign In Required to Checkout/i)).toBeInTheDocument()
    )
    expect(screen.getByRole('link', { name: /Sign In \/ Create Account/i })).toHaveAttribute(
      'href',
      '/login?redirect=/checkout'
    )
    expect(screen.queryByText(/Pay Online via Razorpay/i)).not.toBeInTheDocument()
    const canonical = document.querySelector('link[rel="canonical"]')
    expect(canonical?.getAttribute('href')).toBe(`${window.location.origin}/checkout`)
  })

  it('switches to Brochure tab in Admin and builds valid multi-page PDF binary', async () => {
    render(
      <MemoryRouter initialEntries={['/admin']}>
        <CampaignProvider>
          <Admin />
        </CampaignProvider>
      </MemoryRouter>
    )

    await waitFor(() =>
      expect(screen.getByRole('button', { name: /^Brochure$/i })).toBeInTheDocument()
    )
    fireEvent.click(screen.getByRole('button', { name: /^Brochure$/i }))

    await waitFor(() =>
      expect(screen.getByText(/Brochure Preview \(12 Products/i)).toBeInTheDocument()
    )
    expect(screen.getByRole('button', { name: /Download Brochure PDF/i })).toBeInTheDocument()

    const pages = [
      { width: 1240, height: 1754, jpegBytes: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]) },
    ]
    const pdfBlob = buildPdfFromJpegPages(pages)
    expect(pdfBlob.type).toBe('application/pdf')
    const headerText = new TextDecoder().decode(buildPdfBytesFromJpegPages(pages))
    expect(headerText.startsWith('%PDF-1.4')).toBe(true)
    expect(headerText).toContain('/Type /Pages')
    expect(headerText.trim().endsWith('%%EOF')).toBe(true)
  })

  it('completes simulated Razorpay Checkout flow and displays confirmed payment ID', async () => {
    const clearCart = vi.fn()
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
          json: () => Promise.resolve({ id: 'order_sim_1', amount: 118000, currency: 'INR' }),
        })
      }
      if (String(url).includes('/api/checkout/verify')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              status: 'success',
              verified: true,
              verificationToken: 'a'.repeat(64),
              paymentId: 'pay_sim_1',
            }),
        })
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    })

    window.Razorpay = function MockRazorpay(options) {
      return {
        on: vi.fn(),
        open: () => {
          setTimeout(() => {
            options.handler({
              razorpay_payment_id: 'pay_sim_1',
              razorpay_order_id: 'order_sim_1',
              razorpay_signature: 'sig_sim_valid',
            })
          }, 0)
        },
      }
    }

    try {
      render(
        <MemoryRouter initialEntries={['/checkout']}>
          <Routes>
            <Route
              element={
                <MockOutlet
                  context={{
                    currentUser: { uid: 'u1', email: 'buyer@example.com', displayName: 'Buyer' },
                    cart: [{ id: 'magnesium', slug: 'magnesium', name: 'Magnesium Gummies', price: 1180, quantity: 1 }],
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

      await waitFor(() =>
        expect(screen.getByRole('button', { name: /Pay ₹1,180 with Razorpay/i })).toBeInTheDocument()
      )

      fireEvent.change(screen.getByPlaceholderText('+91 XXXXXXXXXX'), { target: { value: '9876543210' } })
      fireEvent.change(screen.getByPlaceholderText('400001'), { target: { value: '400001' } })
      fireEvent.change(screen.getByPlaceholderText('Flat/House No, Street, Area'), { target: { value: '123 Marine Drive' } })
      fireEvent.change(screen.getByPlaceholderText('Mumbai'), { target: { value: 'Mumbai' } })

      fireEvent.click(screen.getByRole('button', { name: /Pay ₹1,180 with Razorpay/i }))

      await waitFor(() =>
        expect(screen.getByText(/Order Confirmed!/i)).toBeInTheDocument()
      )
      expect(screen.getByText('pay_sim_1')).toBeInTheDocument()
      expect(addDoc).toHaveBeenCalled()
      expect(clearCart).toHaveBeenCalled()
    } finally {
      delete window.Razorpay
    }
  })

  it('opens printable Courier Delivery Sheet in OrdersManager with courier details and Prepaid/COD banners', async () => {
    const sampleOrder = {
      id: 'ord_9SIDU5H6',
      customerName: 'Shaikh',
      customerEmail: 'test@gmail.com',
      customerPhone: '+918623082784',
      address: 'Choudhari Wasti behind rakshak nagar',
      city: 'Pune city',
      state: 'Maharashtra',
      pincode: '411014',
      status: 'Processing',
      paymentMethod: 'Razorpay',
      paymentStatus: 'paid',
      paymentId: 'pay_UA2b0RWQGigkv3',
      subtotal: 580,
      shipping: 99,
      discount: 0,
      total: 679,
      items: [{ name: 'Adult Multivitamin Gummies - Mango Flavour, 30 gummies', price: 580, quantity: 1 }],
    }

    const codSheet = formatOrderDeliverySheet({
      ...sampleOrder,
      paymentMethod: 'WhatsApp / COD',
      paymentStatus: 'cod_pending',
    })
    expect(codSheet.paymentModeLabel).toContain('CASH ON DELIVERY — COLLECT ₹679')

    render(<OrdersManager orders={[sampleOrder]} loading={false} onRefresh={vi.fn()} />)

    fireEvent.click(screen.getByText('#9SIDU5H6'))
    fireEvent.change(screen.getByLabelText('Courier Partner'), { target: { value: 'Blue Dart' } })
    fireEvent.change(screen.getByPlaceholderText(/Enter tracking ID/i), { target: { value: 'BD99887766IN' } })
    fireEvent.click(screen.getByRole('button', { name: /Print Delivery Sheet/i }))

    const dialog = await screen.findByRole('dialog', { name: /Printable Courier Delivery Sheet/i })
    expect(dialog).toHaveTextContent('DELIVER TO (RECIPIENT)')
    expect(dialog).toHaveTextContent('COURIER & FULFILLMENT DETAILS')
    expect(dialog).toHaveTextContent('Blue Dart')
    expect(dialog).toHaveTextContent('BD99887766IN')
    expect(dialog).toHaveTextContent('PREPAID ONLINE (DO NOT COLLECT CASH)')
    expect(dialog).toHaveTextContent('PIN: 411014')
    expect(screen.getByRole('button', { name: /Print Sheet/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Download PDF/i })).toBeInTheDocument()
  })
})
