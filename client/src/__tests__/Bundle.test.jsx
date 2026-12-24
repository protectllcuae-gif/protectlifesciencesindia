import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, Routes, Route, Outlet } from 'react-router-dom'
import { vi } from 'vitest'
import BundleDetail from '../pages/BundleDetail'
import Home from '../pages/Home'
import Shop from '../pages/Shop'
import { CampaignProvider } from '../context/CampaignContext'
import { seedBundles } from '../bundles-catalog'

vi.mock('../firebase', () => ({
  db: {},
  auth: { onAuthStateChanged: () => () => {} },
}))

vi.mock('firebase/firestore', () => ({
  doc: vi.fn(),
  onSnapshot: vi.fn(() => () => {}),
  setDoc: vi.fn(() => Promise.resolve()),
}))

const TEST_PRODUCTS = [
  {
    id: 'adult-multivitamin',
    slug: 'adult-multivitamin',
    name: 'Adult Multivitamin Gummies - Mango Flavour, 30 gummies',
    price: 880,
    stock: 25,
    short_description: 'Complete daily adult multivitamin.',
    image_url: '/images/products/adult-multivitamin.jpg',
  },
  {
    id: 'vitamin-c',
    slug: 'vitamin-c',
    name: 'Vitamin C Gummies - Orange Flavour, 30 gummies',
    price: 680,
    stock: 30,
    short_description: 'Antioxidant immunity boost.',
    image_url: '/images/products/vitamin-c.jpg',
  },
  {
    id: 'magnesium',
    slug: 'magnesium',
    name: 'Magnesium Gummies - Cherry Flavour, 30 gummies',
    price: 1180,
    stock: 20,
    short_description: 'Supports deep sleep & recovery.',
    image_url: '/images/products/magnesium.jpg',
  },
  {
    id: 'glutathione',
    slug: 'glutathione',
    name: 'Glutathione Gummies - Blueberry Flavour, 30 gummies',
    price: 1580,
    stock: 20,
    short_description: 'Skin radiance & antioxidant detox.',
    image_url: '/images/products/glutathione.jpg',
  },
  {
    id: 'collagen',
    slug: 'collagen',
    name: 'Collagen Gummies - Cranberry Flavour, 30 gummies',
    price: 1480,
    stock: 20,
    short_description: 'Supports youthful skin elasticity.',
    image_url: '/images/products/collagen.jpg',
  },
]

vi.mock('../context/ProductContext', () => ({
  useProducts: () => ({
    products: TEST_PRODUCTS,
    bundles: seedBundles,
    categories: ['All'],
    loading: false,
    error: null,
  }),
}))

function MockOutlet({ context }) {
  return <Outlet context={context} />
}

describe('Curated Bundles & BundleDetail page', () => {
  it('renders all included bundle products on /bundle/:slug instead of a single product', () => {
    const addToCart = vi.fn(() => true)

    render(
      <CampaignProvider>
        <MemoryRouter initialEntries={['/bundle/daily-essentials']}>
          <Routes>
            <Route element={<MockOutlet context={{ addToCart, cart: [] }} />}>
              <Route path="/bundle/:slug" element={<BundleDetail />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </CampaignProvider>
    )

    expect(screen.getByRole('heading', { level: 1, name: /Daily Essentials Stack/i })).toBeInTheDocument()
    expect(screen.getByText(/Products Included in This Bundle \(3\)/i)).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3, name: /Adult Multivitamin Gummies/i })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3, name: /Vitamin C Gummies/i })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3, name: /Magnesium Gummies/i })).toBeInTheDocument()
    expect(screen.getByText('₹2,740')).toBeInTheDocument()

    const addAllBtn = screen.getByRole('button', { name: /Add Complete Bundle \(3 Items\)/i })
    fireEvent.click(addAllBtn)
    expect(addToCart).toHaveBeenCalledTimes(3)
    expect(screen.getByText(/All 3 Products Added ✓/i)).toBeInTheDocument()
  })

  it('links Home bundle cards to /bundle/:slug rather than single product detail', () => {
    render(
      <CampaignProvider>
        <MemoryRouter>
          <Home />
        </MemoryRouter>
      </CampaignProvider>
    )

    const bundleLinks = screen.getAllByRole('link', { name: /Daily Essentials Stack/i })
    expect(bundleLinks.length).toBeGreaterThanOrEqual(2)
    bundleLinks.forEach((link) => {
      expect(link).toHaveAttribute('href', '/bundle/daily-essentials')
    })
  })

  it('includes Glutathione + Collagen + Vitamin C in Skin & Radiance Routine and shows Bundles tab on /shop', () => {
    const addToCart = vi.fn(() => true)

    render(
      <CampaignProvider>
        <MemoryRouter initialEntries={['/shop']}>
          <Routes>
            <Route element={<MockOutlet context={{ addToCart, removeFromCart: vi.fn(), cart: [] }} />}>
              <Route path="/shop" element={<Shop />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </CampaignProvider>
    )

    const bundlesTab = screen.getByRole('tab', { name: /Bundles/i })
    expect(bundlesTab).toBeInTheDocument()
    fireEvent.click(bundlesTab)

    expect(screen.getByRole('heading', { name: /Skin & Radiance Routine/i })).toBeInTheDocument()
    expect(screen.getByText(/Glutathione \+ Collagen \+ Vitamin C/i)).toBeInTheDocument()
    expect(screen.getByText('₹3,740')).toBeInTheDocument()
  })
})
