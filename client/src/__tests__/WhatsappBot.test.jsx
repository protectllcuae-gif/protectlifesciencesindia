import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { vi } from 'vitest'
import WhatsappBotWidget from '../components/WhatsappBotWidget'
import { CampaignProvider } from '../context/CampaignContext'

vi.mock('../firebase', () => ({
  auth: { onAuthStateChanged: vi.fn(() => () => {}) },
  db: {},
}))

vi.mock('firebase/firestore', () => ({
  doc: vi.fn(),
  getDoc: vi.fn(() => Promise.resolve({ exists: () => false })),
}))

const MOCK_PRODUCTS = [
  {
    id: 'sleep-gummies',
    slug: 'melatonin',
    name: 'Melatonin Sleep Gummies - Vanilla Flavour, 30 gummies',
    price: 680,
    category: 'Wellness',
    benefits: 'Deep & Restful Sleep',
    ingredients: 'Melatonin 5mg',
    image_url: '/images/products/melatonin.jpg',
  },
  {
    id: 'acv',
    slug: 'apple-cider-vinegar',
    name: 'Apple Cider Vinegar Gummies - Apple Flavour, 30 gummies',
    price: 580,
    category: 'Weight Management',
    benefits: 'Digestion & Gut Health',
    ingredients: 'ACV 50mg',
    image_url: '/images/products/apple-cider-vinegar.jpg',
  },
]

vi.mock('../context/ProductContext', () => ({
  useProducts: () => ({
    products: MOCK_PRODUCTS,
    categories: ['All', 'Wellness', 'Weight Management'],
    loading: false,
  }),
}))

describe('Website Smart WhatsApp Concierge Bot', () => {
  beforeEach(() => {
    localStorage.clear()
    global.fetch = vi.fn(() => Promise.resolve({ ok: false }))
  })

  it('opens concierge widget, recommends products by goal, adds to cart, and builds WhatsApp handoff URL', async () => {
    const addToCart = vi.fn()
    localStorage.setItem('pls_demo_phase', 'live')

    render(
      <MemoryRouter>
        <CampaignProvider>
          <WhatsappBotWidget cart={[]} addToCart={addToCart} />
        </CampaignProvider>
      </MemoryRouter>
    )

    fireEvent.click(screen.getByRole('button', { name: /Chat with Protect Wellness Assistant/i }))
    expect(screen.getByRole('dialog', { name: /Protect Wellness WhatsApp Assistant/i })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /^Sleep & Calm$/i }))

    await waitFor(() =>
      expect(screen.getByText(/Melatonin Sleep Gummies/i)).toBeInTheDocument()
    )
    expect(screen.getByText(/₹680/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Add/i }))
    expect(addToCart).toHaveBeenCalledTimes(1)
    expect(addToCart.mock.calls[0][0].slug).toBe('melatonin')

    const handoffLink = screen.getByRole('link', { name: /Continue on WhatsApp/i })
    expect(handoffLink.getAttribute('href')).toContain('https://wa.me/')
    expect(handoffLink.getAttribute('href')).toContain('Melatonin%20Sleep%20Gummies')
  })

  it('respects curiosity phase lock and hides product catalog inside bot responses', async () => {
    localStorage.setItem('pls_demo_phase', 'curiosity')

    render(
      <MemoryRouter>
        <CampaignProvider>
          <WhatsappBotWidget cart={[]} addToCart={vi.fn()} />
        </CampaignProvider>
      </MemoryRouter>
    )

    fireEvent.click(screen.getByRole('button', { name: /Chat with Protect Wellness Assistant/i }))
    fireEvent.change(screen.getByLabelText(/Ask Protect Wellness Assistant/i), {
      target: { value: 'show me sleep gummies' },
    })
    fireEvent.submit(screen.getByLabelText(/Ask Protect Wellness Assistant/i).closest('form'))

    await waitFor(() =>
      expect(screen.getByText(/formulations are currently under wraps/i)).toBeInTheDocument()
    )
    expect(screen.queryByText(/Melatonin Sleep Gummies/i)).not.toBeInTheDocument()
  })
})
