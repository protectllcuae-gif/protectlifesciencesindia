import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Routes, Route, Outlet } from 'react-router-dom'
import { vi } from 'vitest'
import { CampaignProvider } from '../context/CampaignContext'
import Product from '../pages/Product'
import Checkout from '../pages/Checkout'
import Admin from '../pages/Admin'
import SEO from '../components/SEO'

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

    expect(screen.getByText(/LAUNCH25 applied \(25% Launch Offer\)/i)).toBeInTheDocument()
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

  it('supports guest checkout without hook errors and strips query params from canonical SEO', async () => {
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
      expect(screen.getByText(/Pay Online via Razorpay/i)).toBeInTheDocument()
    )
    const canonical = document.querySelector('link[rel="canonical"]')
    expect(canonical?.getAttribute('href')).toBe(`${window.location.origin}/checkout`)
  })
})
