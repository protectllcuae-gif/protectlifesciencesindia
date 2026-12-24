import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, Outlet, Routes, Route } from 'react-router-dom'
import { vi } from 'vitest'
import { CampaignProvider } from '../context/CampaignContext'
import VideoShowcase from '../components/VideoShowcase'
import BestSellerShowcase from '../components/BestSellerShowcase'
import { seedVideos } from '../videos-catalog'

vi.mock('../firebase', () => ({
  db: {},
  auth: { onAuthStateChanged: () => () => {} },
}))

vi.mock('firebase/firestore', () => ({
  doc: vi.fn(),
  onSnapshot: vi.fn(() => () => {}),
  setDoc: vi.fn(() => Promise.resolve()),
}))

const SHOWCASE_PRODUCTS = [
  {
    id: 'adult-multivitamin',
    slug: 'adult-multivitamin',
    name: 'Adult Multivitamin Gummies - Mango Flavour, 30 gummies',
    price: 880,
    stock: 20,
    category: 'Immunity & Daily',
    is_featured: 1,
    ingredients: 'Vitamin A, C, D3, E, B-Complex',
    benefits: 'Daily Immunity|Zero Sugar',
    short_description: 'Complete daily adult multivitamin.',
    image_url: '/images/products/adult-multivitamin.jpg',
  },
  {
    id: 'glutathione',
    slug: 'glutathione',
    name: 'Glutathione Gummies - Blueberry Flavour, 30 gummies',
    price: 1580,
    stock: 15,
    category: 'Hair & Skin',
    is_featured: 1,
    ingredients: 'Glutathione 250mg, Vitamin C',
    benefits: 'Skin Radiance|Antioxidant',
    short_description: 'Brighter skin & antioxidant glow.',
    image_url: '/images/products/glutathione.jpg',
  },
  {
    id: 'magnesium',
    slug: 'magnesium',
    name: 'Magnesium Gummies - Cherry Flavour, 30 gummies',
    price: 1180,
    stock: 12,
    category: 'Minerals & Vitamins',
    is_featured: 1,
    ingredients: 'Elemental Magnesium 220mg',
    benefits: 'Restful Sleep|Calm Nerves',
    short_description: 'Deep sleep & recovery support.',
    image_url: '/images/products/magnesium.jpg',
  },
]

vi.mock('../context/ProductContext', () => ({
  useProducts: () => ({
    products: SHOWCASE_PRODUCTS,
    videos: seedVideos,
    categories: ['All'],
    loading: false,
    error: null,
  }),
}))

function MockOutlet({ context }) {
  return <Outlet context={context} />
}

describe('Interactive Video Showcase & Best Seller Showcase', () => {
  it('renders clean side-scroll vertical & horizontal video cards without format filter/upload buttons and opens modal playing on click', () => {
    const addToCart = vi.fn(() => true)

    render(
      <CampaignProvider>
        <MemoryRouter>
          <Routes>
            <Route element={<MockOutlet context={{ addToCart, cart: [] }} />}>
              <Route path="/" element={<VideoShowcase />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </CampaignProvider>
    )

    // Filter tabs & upload button removed as requested
    expect(screen.queryByRole('tab', { name: /All Videos/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('tab', { name: /Vertical \(9:16\)/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('tab', { name: /Horizontal \(16:9\)/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Play Your Video/i })).not.toBeInTheDocument()

    // Both vertical & horizontal cards exist side-by-side in the carousel
    const verticalCard = screen.getByRole('button', { name: /Play video: The Drawer of Shame\? Switch to Daily Gummies/i })
    const horizontalCard = screen.getByRole('button', { name: /Play video: Inside Our Formulation Craft/i })
    expect(verticalCard).toHaveClass('vs-video-card--vertical')
    expect(horizontalCard).toHaveClass('vs-video-card--horizontal')

    // Click horizontal card -> opens player dialog immediately in playing state
    fireEvent.click(horizontalCard)
    const dialog = screen.getByRole('dialog', { name: /Inside Our Formulation Craft/i })
    expect(dialog).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Pause video/i })).toBeInTheDocument()

    // Like & add featured product directly from video player modal
    const likeBtn = screen.getByRole('button', { name: /Like video/i })
    fireEvent.click(likeBtn)
    expect(likeBtn).toHaveAttribute('aria-pressed', 'true')

    fireEvent.click(screen.getByRole('button', { name: /^Add$/i }))
    expect(addToCart).toHaveBeenCalledTimes(1)
  })

  it('filters bestsellers interactively and supports Quick View modal Add to Cart', () => {
    const addToCart = vi.fn(() => true)

    render(
      <CampaignProvider>
        <MemoryRouter>
          <Routes>
            <Route element={<MockOutlet context={{ addToCart, cart: [] }} />}>
              <Route path="/" element={<BestSellerShowcase products={SHOWCASE_PRODUCTS} loading={false} />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </CampaignProvider>
    )

    expect(screen.getByText(/Adult Multivitamin Gummies/i)).toBeInTheDocument()
    expect(screen.getByText(/Glutathione Gummies/i)).toBeInTheDocument()

    // Filter by Skin & Radiance
    fireEvent.click(screen.getByRole('tab', { name: /Skin & Radiance/i }))
    expect(screen.getByText(/Glutathione Gummies/i)).toBeInTheDocument()
    expect(screen.queryByText(/Adult Multivitamin Gummies/i)).not.toBeInTheDocument()

    // Open Quick View modal for Glutathione Gummies
    fireEvent.click(screen.getByRole('button', { name: /Quick view Glutathione Gummies/i }))
    const modal = screen.getByRole('dialog', { name: /Quick view: Glutathione Gummies/i })
    expect(modal).toBeInTheDocument()
    expect(screen.getByText(/Key Actives: Glutathione 250mg, Vitamin C/i)).toBeInTheDocument()

    // Increment quantity to 2 and add to cart from modal
    fireEvent.click(screen.getByRole('button', { name: /Increase quantity/i }))
    const modalAddButtons = screen.getAllByRole('button', { name: /Add to Cart/i })
    fireEvent.click(modalAddButtons[modalAddButtons.length - 1])
    expect(addToCart).toHaveBeenCalledWith(expect.objectContaining({ slug: 'glutathione' }), 2)
  })

  it('reveals quantity stepper and Remove from Cart button after clicking Add to Cart on a ProductCard', () => {
    function StatefulCartWrapper() {
      const [cart, setCart] = React.useState([])
      const addToCart = (product, qty = 1) => {
        setCart((prev) => {
          const existing = prev.find((i) => i.slug === product.slug)
          if (existing) {
            return prev.map((i) => (i.slug === product.slug ? { ...i, quantity: i.quantity + qty } : i))
          }
          return [...prev, { ...product, quantity: qty }]
        })
        return true
      }
      const removeFromCart = (slug) => setCart((prev) => prev.filter((i) => i.slug !== slug))
      const updateQuantity = (slug, qty) => {
        if (qty <= 0) return removeFromCart(slug)
        setCart((prev) => prev.map((i) => (i.slug === slug ? { ...i, quantity: qty } : i)))
      }
      return <Outlet context={{ cart, addToCart, removeFromCart, updateQuantity }} />
    }

    render(
      <CampaignProvider>
        <MemoryRouter>
          <Routes>
            <Route element={<StatefulCartWrapper />}>
              <Route path="/" element={<BestSellerShowcase products={[SHOWCASE_PRODUCTS[0]]} loading={false} />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </CampaignProvider>
    )

    // Initially shows Add to Cart
    fireEvent.click(screen.getByRole('button', { name: /Add to Cart/i }))

    // Now shows quantity controls and Remove button
    const removeButtons = screen.getAllByRole('button', { name: /Remove Adult Multivitamin Gummies from cart/i })
    expect(removeButtons.length).toBeGreaterThan(0)

    // Increment to 2
    fireEvent.click(screen.getByRole('button', { name: /Add one more Adult Multivitamin Gummies/i }))
    expect(screen.getByText(/2/)).toBeInTheDocument()

    // Click dedicated Remove button to remove item from cart completely
    fireEvent.click(screen.getByRole('button', { name: /Remove Adult Multivitamin Gummies from cart/i }))
    expect(screen.getByRole('button', { name: /^Add to Cart$/i })).toBeInTheDocument()
  })
})
