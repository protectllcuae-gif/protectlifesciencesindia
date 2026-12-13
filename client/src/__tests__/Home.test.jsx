import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { BrowserRouter } from 'react-router-dom'
import { vi } from 'vitest'
import Home from '../pages/Home'
import { CampaignProvider } from '../context/CampaignContext'

vi.mock('../firebase', () => ({ db: {}, auth: { onAuthStateChanged: () => () => {} } }))
vi.mock('firebase/firestore', () => ({ doc: vi.fn(), onSnapshot: vi.fn(() => () => {}), setDoc: vi.fn() }))

vi.mock('../context/ProductContext', () => ({
  useProducts: () => ({
    products: [
      { id: '1', name: 'Kids Multivitamin', price: 999, slug: 'kids-multivitamin', category: 'Kids', is_featured: true, image_url: '' }
    ],
    categories: ['All', 'Kids'],
    loading: false,
  }),
  ProductProvider: ({ children }) => <div>{children}</div>
}))

describe('Home page', () => {
  it('renders the hero heading and explore products button', () => {
    render(
      <BrowserRouter>
        <Home />
      </BrowserRouter>
    )

    expect(screen.getByRole('heading', { level: 1, name: /Meet Protect Gummies\./i })).toBeInTheDocument()
    expect(screen.getAllByText(/An international wellness brand bringing a delicious new approach/i).length).toBeGreaterThan(0)
    expect(screen.getByText('NOW AVAILABLE IN INDIA')).toBeInTheDocument()
    expect(screen.queryByLabelText(/Product Showcase Slideshow/i)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Get Early Access/i })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /THE PROTECT STORY/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Explore Products/i })).toBeInTheDocument()
  })

  it('validates fake/duplicate email & phone inputs and opens clean VIP confirmation modal without offer', async () => {
    localStorage.clear()
    localStorage.setItem('pls_demo_phase', 'curiosity')
    render(
      <BrowserRouter>
        <CampaignProvider>
          <Home />
        </CampaignProvider>
      </BrowserRouter>
    )

    // 1. Reject repeated-digit fake WhatsApp number
    fireEvent.change(screen.getByLabelText(/Enter your full name/i), { target: { value: 'Aarav Sharma' } })
    fireEvent.change(screen.getByLabelText(/Enter your WhatsApp number/i), { target: { value: '9999999999' } })
    fireEvent.change(screen.getByLabelText(/Enter your email for early access/i), { target: { value: 'aarav@gmail.com' } })
    fireEvent.click(screen.getByRole('button', { name: /Get Early Access/i }))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/valid real WhatsApp number/i))

    // 2. Reject typo domain with correction suggestion
    fireEvent.change(screen.getByLabelText(/Enter your WhatsApp number/i), { target: { value: '9820145678' } })
    fireEvent.change(screen.getByLabelText(/Enter your email for early access/i), { target: { value: 'aarav@gmial.com' } })
    fireEvent.click(screen.getByRole('button', { name: /Get Early Access/i }))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/Did you mean aarav@gmail\.com/i))

    // 3. Reject dummy/fake email
    fireEvent.change(screen.getByLabelText(/Enter your email for early access/i), { target: { value: 'test@gmail.com' } })
    fireEvent.click(screen.getByRole('button', { name: /Get Early Access/i }))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/real personal or business email/i))

    // 4. Accept valid lead and open confirmation modal (no promo offer)
    fireEvent.change(screen.getByLabelText(/Enter your email for early access/i), { target: { value: 'aarav.sharma@gmail.com' } })
    fireEvent.click(screen.getByRole('button', { name: /Get Early Access/i }))

    await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument())
    expect(screen.getByText(/VIP EARLY ACCESS CONFIRMED/i)).toBeInTheDocument()
    expect(screen.getByText(/Welcome to the Inner Circle/i)).toBeInTheDocument()
    expect(screen.getAllByText(/\+91 9820145678/).length).toBeGreaterThan(0)
    expect(screen.getByText('aarav.sharma@gmail.com')).toBeInTheDocument()
    expect(screen.queryByText(/LAUNCH25/i)).not.toBeInTheDocument()

    // 5. Close modal and confirm duplicate email/WhatsApp shows friendly VIP notice (not an error alert)
    fireEvent.click(screen.getByRole('button', { name: /Close confirmation dialog/i }))
    fireEvent.change(screen.getByLabelText(/Enter your full name/i), { target: { value: 'Aarav Sharma' } })
    fireEvent.change(screen.getByLabelText(/Enter your WhatsApp number/i), { target: { value: '9820145678' } })
    fireEvent.change(screen.getByLabelText(/Enter your email for early access/i), { target: { value: 'aarav.sharma@gmail.com' } })
    fireEvent.click(screen.getByRole('button', { name: /Get Early Access/i }))

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/already on the VIP Early Access list/i))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  }, 15000)
})
