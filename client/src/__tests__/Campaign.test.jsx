import { render, screen, fireEvent } from '@testing-library/react'
import { BrowserRouter } from 'react-router-dom'
import { vi } from 'vitest'
import { CampaignProvider, getAutoPhaseByDate, useCampaign } from '../context/CampaignContext'
import CampaignBanner from '../components/CampaignBanner'
import ProductCard from '../components/ProductCard'
import LaunchDemo from '../pages/LaunchDemo'
import Cart from '../pages/Cart'
import Home from '../pages/Home'
import { setDoc } from 'firebase/firestore'

vi.mock('../context/ProductContext', () => ({
  useProducts: () => ({
    products: [
      { id: 'magnesium', slug: 'magnesium', name: 'Magnesium Gummies - Cherry Flavour', price: 1180, short_description: 'Sleep support', category: 'Minerals & Vitamins', is_featured: 1, image_url: '/images/products/magnesium.jpg' },
      { id: 'vitamin-c', slug: 'vitamin-c', name: 'Vitamin C Gummies - Orange Flavour', price: 580, short_description: 'Immunity support', category: 'Immunity', is_featured: 1, image_url: '/images/products/vitamin-c.jpg' },
    ],
    categories: ['All', 'Minerals & Vitamins', 'Immunity'],
    loading: false,
  }),
}))

vi.mock('../firebase', () => ({
  db: {},
  auth: { onAuthStateChanged: () => () => {} },
}))

vi.mock('firebase/firestore', () => ({
  doc: vi.fn(),
  onSnapshot: vi.fn(() => () => {}),
  setDoc: vi.fn(() => Promise.resolve()),
}))

describe('Launch Campaign Phases (Dec 5 - Jan 4)', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('maps calendar dates accurately to all 7 campaign phases', () => {
    expect(getAutoPhaseByDate(new Date('2026-12-05T12:00:00'))).toBe('curiosity')
    expect(getAutoPhaseByDate(new Date('2026-12-09T12:00:00'))).toBe('curiosity')
    expect(getAutoPhaseByDate(new Date('2026-12-10T12:00:00'))).toBe('brand')
    expect(getAutoPhaseByDate(new Date('2026-12-14T12:00:00'))).toBe('products')
    expect(getAutoPhaseByDate(new Date('2026-12-20T12:00:00'))).toBe('intent')
    expect(getAutoPhaseByDate(new Date('2026-12-25T12:00:00'))).toBe('launch')
    expect(getAutoPhaseByDate(new Date('2026-12-31T12:00:00'))).toBe('urgency')
    expect(getAutoPhaseByDate(new Date('2027-01-01T12:00:00'))).toBe('hero')
    expect(getAutoPhaseByDate(new Date('2027-01-04T12:00:00'))).toBe('hero')
    expect(getAutoPhaseByDate(new Date('2027-02-01T12:00:00'))).toBe('live')
  })

  it('hides product details and prices in curiosity phase and lets users peek clues', () => {
    localStorage.setItem('pls_demo_phase', 'curiosity')
    const sampleProduct = {
      id: 'magnesium',
      slug: 'magnesium',
      name: 'Magnesium Gummies',
      price: 1180,
      short_description: 'Sleep support',
      image_url: '/images/products/magnesium.jpg',
    }

    render(
      <BrowserRouter>
        <CampaignProvider>
          <CampaignBanner />
          <ProductCard product={sampleProduct} />
        </CampaignProvider>
      </BrowserRouter>
    )

    expect(screen.getByText(/Something Pure Is Arriving Dec 25/i)).toBeInTheDocument()
    expect(screen.queryByText(/Magnesium Gummies/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/1,180/)).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Tap to Peek a Clue/i }))
    expect(screen.getByText(/Formulated in Dubai/i)).toBeInTheDocument()
  })

  it('shows products without prices and allows wishlisting in products phase', () => {
    localStorage.setItem('pls_demo_phase', 'products')
    const sampleProduct = {
      id: 'magnesium',
      slug: 'magnesium',
      name: 'Magnesium Gummies',
      price: 1180,
      short_description: 'Sleep support',
      image_url: '/images/products/magnesium.jpg',
    }

    render(
      <BrowserRouter>
        <CampaignProvider>
          <ProductCard product={sampleProduct} />
        </CampaignProvider>
      </BrowserRouter>
    )

    expect(screen.getByText(/Magnesium Gummies/i)).toBeInTheDocument()
    expect(screen.getByText(/Price Reveals Dec 20/i)).toBeInTheDocument()

    const wishlistBtn = screen.getByRole('button', { name: /Wishlist \+/i })
    fireEvent.click(wishlistBtn)
    expect(screen.getByRole('button', { name: /Saved ✓/i })).toBeInTheDocument()
  })

  it('validates, rejects disposable/fake data, and deduplicates waitlist lead submissions cleanly', () => {
    function WaitlistProbe() {
      const { registerEmail, registeredEmails, registeredLeads } = useCampaign()
      return (
        <div>
          <button
            type="button"
            onClick={() => registerEmail({ name: 'Riya Patel', whatsapp: '9876543210', email: 'riya@tempmail.com' })}
          >
            Submit Bad
          </button>
          <button
            type="button"
            onClick={() => registerEmail({ name: 'Riya Patel', whatsapp: '9820098200', email: '  Riya.Patel@Gmail.COM  ' })}
          >
            Submit Good
          </button>
          <span data-testid="emails">{registeredEmails.join(',')}</span>
          <span data-testid="lead-wa">{registeredLeads[0]?.whatsapp || ''}</span>
        </div>
      )
    }

    render(
      <BrowserRouter>
        <CampaignProvider>
          <WaitlistProbe />
        </CampaignProvider>
      </BrowserRouter>
    )

    fireEvent.click(screen.getByText('Submit Bad'))
    expect(screen.getByTestId('emails').textContent).toBe('')

    fireEvent.click(screen.getByText('Submit Good'))
    expect(screen.getByTestId('emails').textContent).toBe('riya.patel@gmail.com')
    expect(screen.getByTestId('lead-wa').textContent).toBe('+91 9820098200')
  })

  it('keeps LaunchDemo phase switches local without writing Firestore and locks Cart in pre-launch phases', async () => {
    setDoc.mockClear()
    sessionStorage.clear()
    localStorage.setItem('pls_demo_phase', 'curiosity')

    render(
      <BrowserRouter>
        <CampaignProvider>
          <LaunchDemo />
          <Cart />
        </CampaignProvider>
      </BrowserRouter>
    )

    expect(screen.getByText(/Cart Unlocks Dec 25/i)).toBeInTheDocument()

    // Activate Intent phase locally in LaunchDemo — must NOT write to Firestore or show LAUNCH25
    const activateBtns = screen.getAllByRole('button', { name: /Activate Phase/i })
    fireEvent.click(activateBtns[3]) // Phase 4: intent
    expect(setDoc).not.toHaveBeenCalled()
    expect(screen.queryByText(/CODE: LAUNCH25/i)).not.toBeInTheDocument()
  })

  it('renders brand story subsections & dual reveal/Dec 25 timers in Phase 2 and hero slideshow in Phase 3', () => {
    localStorage.setItem('pls_demo_phase', 'brand')
    const { unmount } = render(
      <BrowserRouter>
        <CampaignProvider>
          <Home />
        </CampaignProvider>
      </BrowserRouter>
    )

    expect(screen.getByRole('heading', { level: 1, name: /Meet Protect Gummies\./i })).toBeInTheDocument()
    expect(screen.getAllByText(/An international wellness brand bringing a delicious new approach/i).length).toBeGreaterThan(0)
    expect(screen.getByRole('heading', { name: /THE PROTECT STORY/i })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /^Origin$/i })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /^Philosophy$/i })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /^Why Gummies$/i })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /^What Makes Protect Different$/i })).toBeInTheDocument()
    expect(screen.getAllByText(/Product Lineup Unlocks In/i).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/India Launch \(Dec 25\)/i).length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: /Get Early Access/i })).toBeInTheDocument()
    expect(screen.queryByLabelText(/Phase 3 Product Banner Slideshow/i)).not.toBeInTheDocument()
    unmount()

    localStorage.setItem('pls_demo_phase', 'products')
    render(
      <BrowserRouter>
        <CampaignProvider>
          <Home />
        </CampaignProvider>
      </BrowserRouter>
    )

    expect(screen.getByRole('heading', { level: 1, name: /Meet Your New/i })).toBeInTheDocument()
    expect(screen.getByText(/Nine delicious ways to make everyday wellness a little sweeter/i)).toBeInTheDocument()
    expect(screen.queryByLabelText(/Product Showcase Slideshow/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Launch Offers & Pricing In/i)).not.toBeInTheDocument()
    expect(screen.getAllByText(/India Launch \(Dec 25\)/i).length).toBeGreaterThan(0)
    expect(screen.getByLabelText(/Phase 3 Product Banner Slideshow/i)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /Daily Nutrition, Crafted in Dubai/i })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Next banner slide/i }))
    expect(screen.getByRole('heading', { name: /Shilajit Stamina, Magnesium & Melatonin/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Get Early Access/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Explore Products/i })).toBeInTheDocument()
  })
})
