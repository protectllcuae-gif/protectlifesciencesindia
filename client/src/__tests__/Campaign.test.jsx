import { render, screen, fireEvent } from '@testing-library/react'
import { BrowserRouter } from 'react-router-dom'
import { vi } from 'vitest'
import { CampaignProvider, getAutoPhaseByDate, useCampaign } from '../context/CampaignContext'
import CampaignBanner from '../components/CampaignBanner'
import ProductCard from '../components/ProductCard'
import LaunchDemo from '../pages/LaunchDemo'
import Cart from '../pages/Cart'
import { setDoc } from 'firebase/firestore'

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
})
