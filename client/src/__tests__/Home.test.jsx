import { render, screen } from '@testing-library/react'
import { BrowserRouter } from 'react-router-dom'
import { vi } from 'vitest'
import Home from '../pages/Home'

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

    expect(screen.getByRole('heading', { name: /Something Sweet Is Coming/i })).toBeInTheDocument()
    expect(screen.getByText(/A delicious new approach to everyday wellness/i)).toBeInTheDocument()
    expect(screen.getByText('25.12.2026')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Get Early Access/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Explore Products/i })).toBeInTheDocument()
  })
})
