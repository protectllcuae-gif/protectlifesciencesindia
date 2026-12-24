import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { vi } from 'vitest'
import Shop from '../pages/Shop'

vi.mock('../firebase', () => ({ db: {}, auth: { onAuthStateChanged: () => () => {} } }))
vi.mock('firebase/firestore', () => ({ doc: vi.fn(), onSnapshot: vi.fn(() => () => {}), setDoc: vi.fn() }))

vi.mock('../context/ProductContext', () => ({
  useProducts: () => ({
    products: [
      {
        id: 'gummy-1',
        name: 'Immune Gummies - Orange Flavour',
        price: 49,
        slug: 'immune-gummies',
        image_url: 'https://example.com/image.png',
        short_description: 'Daily immune support gummy.',
        category: 'Immunity',
      },
      {
        id: 'gummy-2',
        name: 'Glutathione Gummies - Blueberry Flavour',
        price: 780,
        slug: 'glutathione',
        image_url: 'https://example.com/glut.png',
        short_description: 'Skin radiance.',
        category: 'Hair & Skin',
      },
    ],
    categories: ['All', 'Immunity', 'Hair & Skin'],
    loading: false,
  }),
  ProductProvider: ({ children }) => <div>{children}</div>
}))

describe('Shop page', () => {
  it('renders product cards when products exist', async () => {
    render(
      <MemoryRouter initialEntries={['/shop']}>
        <Routes>
          <Route path="/shop" element={<Shop />} />
        </Routes>
      </MemoryRouter>
    )

    await waitFor(() => expect(screen.getAllByRole('link', { name: /Immune Gummies/i }).length).toBeGreaterThan(0))
    expect(screen.getByRole('img', { name: /Immune Gummies/i })).toBeInTheDocument()
    expect(screen.getAllByText(/₹49/).length).toBeGreaterThan(0)
  })

  it('deep-links cleanly via ?goal= and ?flavour= query params', async () => {
    render(
      <MemoryRouter initialEntries={['/shop?goal=skin&flavour=Blueberry']}>
        <Routes>
          <Route path="/shop" element={<Shop />} />
        </Routes>
      </MemoryRouter>
    )

    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Goal: Skin & Radiance/i })).toBeInTheDocument()
    )
    expect(screen.getByRole('button', { name: /Flavour: Blueberry/i })).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: /Glutathione Gummies/i }).length).toBeGreaterThan(0)
    expect(screen.queryByRole('link', { name: /Immune Gummies/i })).not.toBeInTheDocument()
  })
})
