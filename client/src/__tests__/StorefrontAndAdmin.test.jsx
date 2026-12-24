import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Routes, Route, Outlet } from 'react-router-dom'
import { vi } from 'vitest'
import { CampaignProvider } from '../context/CampaignContext'
import Product from '../pages/Product'
import Checkout from '../pages/Checkout'
import Review from '../pages/Review'
import Admin from '../pages/Admin'
import SEO from '../components/SEO'
import { addDoc, getDocs, setDoc, deleteDoc } from 'firebase/firestore'
import { buildPdfBytesFromJpegPages, buildPdfFromJpegPages } from '../utils/brochurePdf'
import OrdersManager from '../components/admin/OrdersManager'
import AnalyticsDashboard from '../components/admin/AnalyticsDashboard'
import ReviewManager from '../components/admin/ReviewManager'
import ProductReviewsSection from '../components/ProductReviewsSection'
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

    expect(screen.getByRole('heading', { level: 1, name: /Magnesium Gummies/i })).toBeInTheDocument()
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
      expect(screen.getByRole('button', { name: /Early Access/i })).toBeInTheDocument()
    )

    for (const label of [
      'Dashboard',
      'Early Access',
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
      expect(screen.getByRole('heading', { name: /Thank You for Choosing Us!/i })).toBeInTheDocument()
      expect(screen.getByText('pay_sim_1')).toBeInTheDocument()
      expect(screen.getByText('₹1,180')).toBeInTheDocument()
      await waitFor(() =>
        expect(screen.getByAltText(/Scan QR code to leave a Protect Gummies review/i)).toBeInTheDocument()
      )
      expect(screen.getByRole('link', { name: /Leave a Review/i })).toBeInTheDocument()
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

  it('switches to Reviews tab in Admin and exposes print-ready SVG & PNG QR download buttons', async () => {
    render(
      <MemoryRouter initialEntries={['/admin']}>
        <CampaignProvider>
          <Admin />
        </CampaignProvider>
      </MemoryRouter>
    )

    const reviewsTab = await screen.findByRole('button', { name: /^Reviews$/i })
    fireEvent.click(reviewsTab)

    expect(await screen.findByText(/https:\/\/www\.protectgummies\.com\/review/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Download SVG \(Poster \/ Banner Print\)/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Download PNG \(1200×1200\)/i })).toBeInTheDocument()
  })

  it('collects customer review on /review page (QR destination) and saves to pls_reviews', async () => {
    localStorage.clear()
    sessionStorage.clear()
    render(
      <MemoryRouter initialEntries={['/review?order=ord_demo_1&name=Riya']}>
        <Routes>
          <Route path="/review" element={<Review />} />
        </Routes>
      </MemoryRouter>
    )

    expect(screen.getByDisplayValue('Riya')).toBeInTheDocument()
    expect(screen.getByDisplayValue('ord_demo_1')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('radio', { name: /5 Stars/i }))
    fireEvent.change(screen.getByPlaceholderText(/Tell us what you loved/i), {
      target: { value: 'Loved the taste and fast delivery across Mumbai!' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Submit Review/i }))

    await waitFor(() =>
      expect(screen.getByText(/Thank You for Your 5-Star Review!/i)).toBeInTheDocument()
    )

    const saved = JSON.parse(localStorage.getItem('pls_reviews') || '[]')
    expect(saved.length).toBe(1)
    expect(saved[0].author).toBe('Riya')
    expect(saved[0].rating).toBe(5)
    expect(saved[0].orderId).toBe('ord_demo_1')
  })

  it('auto-fills checkout customer & purchased product on /review without making user re-type name or email', async () => {
    localStorage.clear()
    sessionStorage.clear()
    sessionStorage.setItem(
      'pls_last_order_thankyou',
      JSON.stringify({
        customerName: 'Rahim Shaikh',
        customerEmail: 'rahim@example.com',
        primaryProduct: 'Shilajit Stamina Gummies - Dark Chocolate Flavour, 30 gummies',
        orderInfo: { orderId: 'ord_auto_99', primaryProduct: 'Shilajit Stamina Gummies - Dark Chocolate Flavour, 30 gummies' },
      })
    )

    render(
      <MemoryRouter initialEntries={['/review']}>
        <Routes>
          <Route path="/review" element={<Review />} />
        </Routes>
      </MemoryRouter>
    )

    expect(screen.getByText(/Reviewing as/i)).toHaveTextContent('Rahim Shaikh (rahim@example.com)')
    expect(screen.getByText(/Shilajit Stamina Gummies - Dark Chocolate Flavour, 30 gummies/i)).toBeInTheDocument()
    expect(screen.queryByPlaceholderText('Enter your name')).not.toBeInTheDocument()
    expect(screen.queryByPlaceholderText('your@email.com')).not.toBeInTheDocument()

    fireEvent.change(screen.getByPlaceholderText(/Tell us what you loved/i), {
      target: { value: 'Super tasty and fast delivery!' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Submit Review/i }))

    await waitFor(() =>
      expect(screen.getByText(/Thank You for Your 5-Star Review!/i)).toBeInTheDocument()
    )
    const saved = JSON.parse(localStorage.getItem('pls_reviews') || '[]')
    expect(saved[0].author).toBe('Rahim Shaikh')
    expect(saved[0].product).toBe('Shilajit Stamina Gummies - Dark Chocolate Flavour, 30 gummies')
    expect(saved[0].orderId).toBe('ord_auto_99')
  })

  it('syncs customer reviews from Firestore enquiries into Admin ReviewManager and promotes on Approve', async () => {
    localStorage.clear()
    vi.mocked(getDocs)
      .mockResolvedValueOnce({ docs: [] })
      .mockResolvedValueOnce({
        docs: [
          {
            id: 'rev-enq-1',
            data: () => ({
              name: 'Neha Verma',
              company: 'Customer Review (5/5★ · Biotin Hair Gummies)',
              email: 'neha@example.com',
              message: 'Great taste and shine! [Order: ORD123456]',
            }),
          },
        ],
      })

    render(<ReviewManager />)

    await waitFor(() => expect(screen.getAllByText('Neha Verma').length).toBeGreaterThan(0))
    expect(screen.getAllByText('Biotin Hair Gummies').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Great taste and shine!').length).toBeGreaterThan(0)

    fireEvent.click(screen.getAllByRole('button', { name: /Approve/i })[0])

    await waitFor(() => {
      expect(setDoc).toHaveBeenCalled()
      expect(deleteDoc).toHaveBeenCalled()
    })
  })

  it('bulk deletes all demo orders when Delete All is confirmed in OrdersManager', async () => {
    vi.mocked(deleteDoc).mockClear()
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true)
    const onRefresh = vi.fn(() => Promise.resolve())
    const demoOrders = [
      { id: 'ord-demo-1', name: 'Demo One', total: 580, status: 'Pending', items: [] },
      { id: 'ord-demo-2', name: 'Demo Two', total: 679, status: 'Processing', items: [] },
    ]

    render(<OrdersManager orders={demoOrders} loading={false} onRefresh={onRefresh} />)

    fireEvent.click(screen.getByRole('button', { name: /Delete All \(2\)/i }))

    await waitFor(() => {
      expect(deleteDoc).toHaveBeenCalledTimes(2)
      expect(onRefresh).toHaveBeenCalled()
    })
    confirmSpy.mockRestore()
  })

  it('separates Product Reviews and QR Reviews cleanly in Admin ReviewManager and ignores legacy dummy samples', async () => {
    localStorage.setItem(
      'pls_reviews',
      JSON.stringify([
        { id: '1', author: 'Aman Sharma', rating: 5, comment: 'Old local seed', approved: true },
      ])
    )
    vi.mocked(getDocs)
      .mockResolvedValueOnce({
        docs: [
          {
            id: 'rev-prod-approved',
            data: () => ({
              author: 'Kabir Sen',
              product: 'Magnesium Gummies',
              rating: 5,
              comment: 'Helped my sleep within a week.',
              reviewType: 'product',
              approved: true,
            }),
          },
        ],
      })
      .mockResolvedValueOnce({
        docs: [
          {
            id: 'rev-qr-pending',
            data: () => ({
              name: 'Ananya Rao',
              company: 'QR Review (5/5★ · General Experience)',
              email: 'ananya@example.com',
              message: 'Seamless checkout and cute packaging! [Order: ORD778899]',
            }),
          },
        ],
      })

    render(<ReviewManager />)

    await waitFor(() => expect(screen.getAllByText('Kabir Sen').length).toBeGreaterThan(0))
    expect(screen.getAllByText('Ananya Rao').length).toBeGreaterThan(0)
    expect(screen.queryByText('Aman Sharma')).not.toBeInTheDocument()

    expect(screen.getByRole('heading', { name: /Product Reviews \(1\)/i })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /QR Code Reviews \(1\)/i })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /^Product Reviews \(1\)/i }))
    expect(screen.getByRole('heading', { name: /Product Reviews \(1\)/i })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /QR Code Reviews \(1\)/i })).not.toBeInTheDocument()
  })

  it('stores ProductReviewsSection submission to Firestore enquiries with valid rule schema fields', async () => {
    vi.mocked(addDoc).mockClear()
    vi.mocked(getDocs).mockResolvedValueOnce({ docs: [] })

    render(
      <ProductReviewsSection
        product={{ name: 'Magnesium Gummies - Cherry Flavour', slug: 'magnesium' }}
        currentUser={{ displayName: 'Meera Kapoor', email: 'meera@example.com' }}
      />
    )

    fireEvent.change(screen.getByPlaceholderText(/Share your experience with taste, quality, and results/i), {
      target: { value: 'Tasty cherry flavour and no artificial aftertaste.' },
    })
    fireEvent.submit(screen.getByRole('button', { name: /Submit Product Review/i }).closest('form'))

    await waitFor(() =>
      expect(screen.getByText(/Thank you for your product review!/i)).toBeInTheDocument()
    )

    expect(addDoc).toHaveBeenCalledTimes(1)
    const payload = vi.mocked(addDoc).mock.calls[0][1]
    expect(Object.keys(payload).sort()).toEqual(['company', 'createdAt', 'email', 'message', 'name'])
    expect(payload.company).toMatch(/^Product Review \(5\/5★ · Magnesium Gummies/)
    expect(payload.email).toBe('meera@example.com')
  })

  it('filters Admin Analytics across 1 Week, 15 Days, 1/2/3 Months, and custom calendar range', async () => {
    const now = new Date()
    const daysAgo = (n) => {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - n, 12, 0, 0)
      return d.toISOString()
    }
    const toInput = (n) => {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - n)
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    }

    vi.mocked(getDocs)
      .mockResolvedValueOnce({
        docs: [
          {
            id: 'ord-today',
            data: () => ({
              name: 'Recent Buyer',
              total: 500,
              status: 'Processing',
              paymentStatus: 'paid',
              paymentMethod: 'HDFC SmartGateway',
              createdAt: daysAgo(1),
              items: [{ name: 'Vitamin C Gummies', category: 'Immunity', quantity: 1 }],
            }),
          },
          {
            id: 'ord-45d',
            data: () => ({
              name: 'Earlier Buyer',
              total: 1200,
              status: 'Delivered',
              paymentStatus: 'paid',
              paymentMethod: 'Razorpay',
              createdAt: daysAgo(45),
              items: [{ name: 'Shilajit Gummies', category: 'Vitality', quantity: 2 }],
            }),
          },
        ],
      })
      .mockResolvedValueOnce({
        docs: [
          { id: 'p1', data: () => ({ name: 'Vitamin C Gummies', stock: 25 }) },
          { id: 'p2', data: () => ({ name: 'Shilajit Gummies', stock: 4 }) },
        ],
      })

    render(<AnalyticsDashboard />)

    await waitFor(() => expect(screen.getByText(/Revenue Trend \(Last 7 Days\)/i)).toBeInTheDocument())
    expect(screen.getAllByText(/₹500/).length).toBeGreaterThan(0)
    expect(screen.queryByText('Earlier Buyer')).not.toBeInTheDocument()

    // Switch to 2 Months -> includes order from 45 days ago
    fireEvent.click(screen.getByRole('button', { name: '2 Months' }))
    expect(screen.getByText(/Revenue Trend \(Last 60 Days\)/i)).toBeInTheDocument()
    expect(screen.getByText('Earlier Buyer')).toBeInTheDocument()
    expect(screen.getAllByText(/₹1,700/).length).toBeGreaterThan(0)

    // Verify 3 Months and 15 Days & 1 Month buttons exist
    expect(screen.getByRole('button', { name: '15 Days' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '1 Month' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '3 Months' }))
    expect(screen.getByText(/Revenue Trend \(Last 90 Days\)/i)).toBeInTheDocument()

    // Switch to Custom Calendar and scope only to 40-50 days ago
    fireEvent.click(screen.getByRole('button', { name: 'Calendar' }))
    fireEvent.change(screen.getByLabelText('From date'), { target: { value: toInput(50) } })
    fireEvent.change(screen.getByLabelText('To date'), { target: { value: toInput(40) } })

    expect(screen.getByText('Earlier Buyer')).toBeInTheDocument()
    expect(screen.queryByText('Recent Buyer')).not.toBeInTheDocument()
    expect(screen.getAllByText(/₹1,200/).length).toBeGreaterThan(0)
  })
})
