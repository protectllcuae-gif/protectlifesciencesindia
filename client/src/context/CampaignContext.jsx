import React, { createContext, useContext, useState, useEffect } from 'react'
import { getAttribution, trackLead } from '../utils/tracking'

export const CAMPAIGN_PHASES = [
  {
    id: 'live',
    label: 'Default Store (Live)',
    dates: 'Standard Mode',
    shortTitle: 'Standard Store',
    badge: 'STANDARD STORE',
    goal: 'Normal evergreen storefront experience without campaign overrides.',
    hideProducts: false,
    hideBrandIntro: false,
    hidePrices: false,
    allowPurchase: true,
    showMysteryTeaser: false,
    showBrandFocus: false,
    showWishlistOnly: false,
    showEarlyRegistration: false,
    showLaunchLive: false,
    showUrgency: false,
    showHeroContent: false,
    targetDate: null,
  },
  {
    id: 'curiosity',
    label: 'Phase 1: Curiosity',
    dates: 'Dec 5 – Dec 9',
    shortTitle: 'Mystery Teaser',
    badge: 'DEC 5 – 9 · CURIOSITY DROP',
    goal: 'Build intrigue without revealing the product. Capture early VIP waitlist signups.',
    hideProducts: true,
    hideBrandIntro: true,
    hidePrices: true,
    allowPurchase: false,
    showMysteryTeaser: true,
    showBrandFocus: false,
    showWishlistOnly: false,
    showEarlyRegistration: false,
    showLaunchLive: false,
    showUrgency: false,
    showHeroContent: false,
    targetDate: '2026-12-14T00:00:00+05:30',
    countdownLabel: 'First Reveal In',
  },
  {
    id: 'brand',
    label: 'Phase 2: Brand Intro',
    dates: 'Dec 10 – Dec 13',
    shortTitle: 'Introduce Brand',
    badge: 'DEC 10 – 13 · BRAND STORY',
    goal: 'Introduce Protect Life Sciences, Dubai origin, WHO-GMP/USFDA quality—before revealing SKUs.',
    hideProducts: true,
    hideBrandIntro: false,
    hidePrices: true,
    allowPurchase: false,
    showMysteryTeaser: false,
    showBrandFocus: true,
    showWishlistOnly: false,
    showEarlyRegistration: false,
    showLaunchLive: false,
    showUrgency: false,
    showHeroContent: false,
    targetDate: '2026-12-14T00:00:00+05:30',
    countdownLabel: 'Product Lineup Unlocks In',
  },
  {
    id: 'products',
    label: 'Phase 3: Show Products',
    dates: 'Dec 14 – Dec 19',
    shortTitle: 'Product Reveal',
    badge: 'DEC 14 – 19 · PRODUCT REVEAL',
    goal: 'Reveal the full gummy lineup, flavors, ingredients, and benefits without pricing yet.',
    hideProducts: false,
    hideBrandIntro: false,
    hidePrices: true,
    allowPurchase: false,
    showMysteryTeaser: false,
    showBrandFocus: false,
    showWishlistOnly: true,
    showEarlyRegistration: false,
    showLaunchLive: false,
    showUrgency: false,
    showHeroContent: false,
    targetDate: '2026-12-20T00:00:00+05:30',
    countdownLabel: 'Launch Offers & Pricing In',
  },
  {
    id: 'intent',
    label: 'Phase 4: Purchase Intent',
    dates: 'Dec 20 – Dec 24',
    shortTitle: 'Offers & Early Reg',
    badge: 'DEC 20 – 24 · EARLY ACCESS & OFFERS',
    goal: 'Reveal pricing, launch offers (LAUNCH25), and early-bird registration to build purchase intent.',
    hideProducts: false,
    hideBrandIntro: false,
    hidePrices: false,
    allowPurchase: false,
    showMysteryTeaser: false,
    showBrandFocus: false,
    showWishlistOnly: false,
    showEarlyRegistration: true,
    showLaunchLive: false,
    showUrgency: false,
    showHeroContent: false,
    targetDate: '2026-12-25T00:00:00+05:30',
    countdownLabel: 'Grand Launch Countdown',
  },
  {
    id: 'launch',
    label: 'Phase 5: Launch Day',
    dates: 'Dec 25',
    shortTitle: 'Grand Launch',
    badge: 'DEC 25 · GRAND LAUNCH LIVE',
    goal: 'Go live! Unlock full cart & checkout with celebratory launch-day messaging.',
    hideProducts: false,
    hideBrandIntro: false,
    hidePrices: false,
    allowPurchase: true,
    showMysteryTeaser: false,
    showBrandFocus: false,
    showWishlistOnly: false,
    showEarlyRegistration: false,
    showLaunchLive: true,
    showUrgency: false,
    showHeroContent: false,
    targetDate: '2026-12-31T23:59:59+05:30',
    countdownLabel: 'Launch Offer Active For',
  },
  {
    id: 'urgency',
    label: 'Phase 6: Aggressive Push',
    dates: 'Dec 25 – Dec 31',
    shortTitle: 'Offer Ends Urgency',
    badge: 'DEC 25 – 31 · OFFER ENDS SOON',
    goal: 'Drive aggressive year-end conversions with countdown urgency before launch offer expires.',
    hideProducts: false,
    hideBrandIntro: false,
    hidePrices: false,
    allowPurchase: true,
    showMysteryTeaser: false,
    showBrandFocus: false,
    showWishlistOnly: false,
    showEarlyRegistration: false,
    showLaunchLive: false,
    showUrgency: true,
    showHeroContent: false,
    targetDate: '2026-12-31T23:59:59+05:30',
    countdownLabel: 'Launch Offer Ends In',
  },
  {
    id: 'hero',
    label: 'Phase 7: Hero & Content',
    dates: 'Jan 1 – Jan 4',
    shortTitle: 'Best Sellers & Content',
    badge: 'JAN 1 – 4 · HERO PRODUCTS & CONTENT',
    goal: 'Spotlight top-performing hero products, best sellers, and science-backed wellness content.',
    hideProducts: false,
    hideBrandIntro: false,
    hidePrices: false,
    allowPurchase: true,
    showMysteryTeaser: false,
    showBrandFocus: false,
    showWishlistOnly: false,
    showEarlyRegistration: false,
    showLaunchLive: false,
    showUrgency: false,
    showHeroContent: true,
    targetDate: null,
  },
]

export function getAutoPhaseByDate(now = new Date()) {
  const m = now.getMonth() + 1
  const d = now.getDate()
  if (m === 12) {
    if (d >= 5 && d <= 9) return 'curiosity'
    if (d >= 10 && d <= 13) return 'brand'
    if (d >= 14 && d <= 19) return 'products'
    if (d >= 20 && d <= 24) return 'intent'
    if (d === 25) return 'launch'
    if (d >= 26 && d <= 31) return 'urgency'
  }
  if (m === 1 && d >= 1 && d <= 4) return 'hero'
  return 'live'
}

const CampaignContext = createContext(null)

const isTestEnv = Boolean(import.meta.env?.VITEST || import.meta.env?.MODE === 'test')
const DEFAULT_CAMPAIGN_PHASE = isTestEnv ? 'live' : 'curiosity'

export function CampaignProvider({ children }) {
  const [mode, setMode] = useState('manual') // 'auto' | 'manual'
  const [phaseId, setPhaseIdState] = useState(() => {
    try {
      return localStorage.getItem('pls_demo_phase') || DEFAULT_CAMPAIGN_PHASE
    } catch {
      return DEFAULT_CAMPAIGN_PHASE
    }
  })

  const [registeredEmails, setRegisteredEmails] = useState(() => {
    try {
      const saved = localStorage.getItem('pls_campaign_emails')
      return saved ? JSON.parse(saved) : []
    } catch {
      return []
    }
  })
  const [wishlistSlugs, setWishlistSlugs] = useState([])

  // Fetch settings/campaign cleanly with short session cache instead of holding 1M open WebSocket streams
  useEffect(() => {
    if (import.meta.env?.VITEST || import.meta.env?.MODE === 'test') return undefined
    let active = true
    const SETTINGS_CACHE_KEY = 'pls_campaign_settings_cache'
    const SETTINGS_TTL_MS = 2 * 60 * 1000

    try {
      const cachedRaw = sessionStorage.getItem(SETTINGS_CACHE_KEY)
      if (cachedRaw) {
        const cached = JSON.parse(cachedRaw)
        if (cached.timestamp && Date.now() - cached.timestamp < SETTINGS_TTL_MS) {
          if (cached.mode) setMode(cached.mode)
          if (cached.mode === 'auto') {
            setPhaseIdState(getAutoPhaseByDate())
          } else if (cached.activePhaseId) {
            setPhaseIdState(cached.activePhaseId)
          }
          return undefined
        }
      }
    } catch {
      // ignore sessionStorage failures
    }

    Promise.all([import('../firebase'), import('firebase/firestore')])
      .then(([{ db }, { doc, getDoc }]) => getDoc(doc(db, 'settings', 'campaign')))
      .then((snap) => {
        if (!active || !snap?.exists?.()) return
        const data = snap.data()
        try {
          sessionStorage.setItem(
            SETTINGS_CACHE_KEY,
            JSON.stringify({ ...data, timestamp: Date.now() })
          )
        } catch {
          // ignore
        }
        if (data.mode) setMode(data.mode)
        if (data.mode === 'auto') {
          setPhaseIdState(getAutoPhaseByDate())
        } else if (data.activePhaseId) {
          setPhaseIdState(data.activePhaseId)
        }
      })
      .catch(() => {})

    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    try {
      localStorage.setItem('pls_demo_phase', phaseId)
    } catch {
      // ignore
    }
  }, [phaseId])

  const setPhaseId = async (nextId, nextMode = 'manual') => {
    const resolvedId = nextMode === 'auto' ? getAutoPhaseByDate() : nextId
    setMode(nextMode)
    setPhaseIdState(resolvedId)
    try {
      sessionStorage.setItem(
        'pls_campaign_settings_cache',
        JSON.stringify({ mode: nextMode, activePhaseId: resolvedId, timestamp: Date.now() })
      )
    } catch {
      // ignore
    }
    if (import.meta.env?.VITEST || import.meta.env?.MODE === 'test') return
    try {
      const [{ db }, { doc, setDoc }] = await Promise.all([
        import('../firebase'),
        import('firebase/firestore'),
      ])
      await setDoc(
        doc(db, 'settings', 'campaign'),
        {
          mode: nextMode,
          activePhaseId: resolvedId,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      )
    } catch (err) {
      console.warn('Could not persist campaign phase to Firestore:', err.message)
    }
  }

  const activePhase = CAMPAIGN_PHASES.find((p) => p.id === phaseId) || CAMPAIGN_PHASES[0]

  const registerEmail = (email, source = 'hero_waitlist') => {
    if (!email || !email.trim()) return false
    const clean = email.trim().toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) return false

    setRegisteredEmails((prev) => {
      const next = prev.includes(clean) ? prev : [...prev, clean]
      try {
        localStorage.setItem('pls_campaign_emails', JSON.stringify(next))
      } catch {
        // ignore
      }
      return next
    })

    trackLead({ source, phase: phaseId })

    if (!(import.meta.env?.VITEST || import.meta.env?.MODE === 'test')) {
      Promise.all([import('../firebase'), import('firebase/firestore')])
        .then(([{ db }, { collection, addDoc, serverTimestamp }]) =>
          addDoc(collection(db, 'waitlist'), {
            email: clean,
            phaseId,
            source,
            ...getAttribution(),
            createdAt: serverTimestamp(),
          })
        )
        .catch((err) => {
          console.warn('Could not persist waitlist signup to Firestore:', err.message)
        })
    }
    return true
  }

  const toggleWishlist = (slug) => {
    setWishlistSlugs((prev) =>
      prev.includes(slug) ? prev.filter((s) => s !== slug) : [...prev, slug]
    )
  }

  return (
    <CampaignContext.Provider
      value={{
        phases: CAMPAIGN_PHASES,
        mode,
        phaseId,
        setPhaseId,
        activePhase,
        isDemoActive: phaseId !== 'live',
        registeredEmails,
        registerEmail,
        wishlistSlugs,
        toggleWishlist,
      }}
    >
      {children}
    </CampaignContext.Provider>
  )
}

export function useCampaign() {
  const ctx = useContext(CampaignContext)
  if (!ctx) {
    return {
      phases: CAMPAIGN_PHASES,
      mode: 'manual',
      phaseId: 'live',
      setPhaseId: () => {},
      activePhase: CAMPAIGN_PHASES[0],
      isDemoActive: false,
      registeredEmails: [],
      registerEmail: () => false,
      wishlistSlugs: [],
      toggleWishlist: () => {},
    }
  }
  return ctx
}
