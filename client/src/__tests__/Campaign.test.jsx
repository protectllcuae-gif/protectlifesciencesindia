import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { BrowserRouter } from 'react-router-dom'
import { vi } from 'vitest'
import { CampaignProvider, useCampaign } from '../context/CampaignContext'
import CampaignManager from '../components/admin/CampaignManager'

vi.mock('../firebase', () => ({
  db: {},
  auth: { onAuthStateChanged: () => () => {} },
}))

vi.mock('firebase/firestore', () => ({
  collection: vi.fn(),
  doc: vi.fn(),
  query: vi.fn(),
  orderBy: vi.fn(),
  serverTimestamp: vi.fn(),
  getDocs: vi.fn(() =>
    Promise.resolve({
      docs: [
        {
          id: 'lead-1',
          data: () => ({
            name: 'Aarav Sharma',
            email: 'aarav.sharma@gmail.com',
            whatsapp: '+91 9820145678',
            source: 'hero_waitlist',
          }),
        },
      ],
    })
  ),
  setDoc: vi.fn(() => Promise.resolve()),
}))

describe('Evergreen Live Storefront & Preserved Early Access Leads', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('defaults storefront to live mode with purchases enabled', () => {
    function PhaseProbe() {
      const { activePhase } = useCampaign()
      return (
        <div>
          <span data-testid="phase-id">{activePhase.id}</span>
          <span data-testid="allow-purchase">{String(activePhase.allowPurchase)}</span>
        </div>
      )
    }

    render(
      <BrowserRouter>
        <CampaignProvider>
          <PhaseProbe />
        </CampaignProvider>
      </BrowserRouter>
    )

    expect(screen.getByTestId('phase-id').textContent).toBe('live')
    expect(screen.getByTestId('allow-purchase').textContent).toBe('true')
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

  it('loads preserved Early Access waitlist leads in Admin and prepares Thank-You email & discount tools', async () => {
    render(
      <BrowserRouter>
        <CampaignProvider>
          <CampaignManager />
        </CampaignProvider>
      </BrowserRouter>
    )

    await waitFor(() => {
      expect(screen.getByText('Aarav Sharma')).toBeInTheDocument()
    })
    expect(screen.getByText('aarav.sharma@gmail.com')).toBeInTheDocument()
    expect(screen.getByText(/\+91 9820145678/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Activate "EARLY25" in Firebase/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Open Bulk Email/i })).toHaveAttribute(
      'href',
      expect.stringContaining('aarav.sharma%40gmail.com')
    )
  })
})
