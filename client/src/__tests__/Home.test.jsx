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
  it('renders the evergreen luxury hero, trust credentials, bundles, and shop collection link', () => {
    render(
      <BrowserRouter>
        <CampaignProvider>
          <Home />
        </CampaignProvider>
      </BrowserRouter>
    )

    expect(screen.getByRole('heading', { level: 1, name: /Made to Fit\.\s*Formulated\s*to Matter\./i })).toBeInTheDocument()
    expect(screen.getByText(/Thoughtfully formulated gummy supplements that fit seamlessly into your everyday routine\./i)).toBeInTheDocument()
    expect(screen.getAllByText(/FSSAI Licensed/i).length).toBeGreaterThan(0)
    expect(screen.queryByRole('button', { name: /Get Early Access/i })).not.toBeInTheDocument()
    expect(screen.queryByLabelText(/From Dubai to India Launch Hero/i)).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /Shop by Your Wellness Goals/i })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /THE PROTECT STORY/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Shop the Collection/i })).toBeInTheDocument()
  })

  it('validates newsletter subscription form in Stay in the Loop section', async () => {
    render(
      <BrowserRouter>
        <CampaignProvider>
          <Home />
        </CampaignProvider>
      </BrowserRouter>
    )

    const emailInput = screen.getByLabelText(/Email address for updates/i)
    const form = emailInput.closest('form')

    fireEvent.change(emailInput, { target: { value: 'invalid-email' } })
    fireEvent.submit(form)
    await waitFor(() =>
      expect(screen.getByText(/Please enter a valid email address/i)).toBeInTheDocument()
    )

    fireEvent.change(emailInput, { target: { value: 'wellness@example.com' } })
    fireEvent.submit(form)
    await waitFor(() =>
      expect(screen.getByText(/Please enter a real personal or business email address/i)).toBeInTheDocument()
    )

    fireEvent.change(emailInput, { target: { value: 'riya.sharma@gmail.com' } })
    fireEvent.submit(form)
    await waitFor(() =>
      expect(screen.getByText(/Subscribed! Watch your inbox/i)).toBeInTheDocument()
    )
  })
})
