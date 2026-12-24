import React, { createContext, useContext, useState, useEffect } from 'react'
import { getAttribution, trackLead } from '../utils/tracking'
import { validateWaitlistEmail, validateWaitlistLead } from '../utils/waitlistValidation'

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
    showBrandFocus: true,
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
    goal: 'Introduce Protect Life Sciences, Dubai origin & pharma-grade quality—before revealing SKUs.',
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
    launchTargetDate: '2026-12-25T00:00:00+05:30',
    launchCountdownLabel: 'India Launch (Dec 25)',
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
    targetDate: null,
    launchTargetDate: '2026-12-25T00:00:00+05:30',
    launchCountdownLabel: 'India Launch (Dec 25)',
  },
  {
    id: 'intent',
    label: 'Coming Soon · Early Access',
    dates: 'Coming Soon',
    shortTitle: 'Coming Soon & Early Access',
    badge: 'COMING SOON · EARLY ACCESS',
    goal: 'Explore our full lineup today and register for Early Access ahead of our upcoming India launch.',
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
    targetDate: null,
    countdownLabel: 'Coming Soon',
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

export function resolveLaunchGatePhase(gateMode = 'early_access') {
  if (gateMode === 'live') return 'live'
  return 'intent'
}

export function getAutoPhaseByDate(now = new Date()) {
  const istMs = now.getTime() + (now.getTimezoneOffset() + 330) * 60_000
  const istDate = new Date(istMs)
  const m = istDate.getMonth() + 1
  const d = istDate.getDate()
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
const DEFAULT_CAMPAIGN_PHASE = 'live'
const LOCAL_PREVIEW_FLAG_KEY = 'pls_campaign_local_preview'
const LAUNCH_GATE_CACHE_KEY = 'pls_launch_gate_mode_cache'
const PRIVATE_CHECKOUT_TEST_KEY = 'pls_private_checkout_test'

function readPrivateCheckoutPreviewFlag() {
  if (typeof window === 'undefined') return false
  try {
    const params = new URLSearchParams(window.location.search)
    const param = params.get('preview_checkout')
    if (param === '1' || param === 'true') {
      sessionStorage.setItem(PRIVATE_CHECKOUT_TEST_KEY, '1')
      return true
    }
    if (param === '0' || param === 'false') {
      sessionStorage.removeItem(PRIVATE_CHECKOUT_TEST_KEY)
      return false
    }
    return sessionStorage.getItem(PRIVATE_CHECKOUT_TEST_KEY) === '1'
  } catch {
    return false
  }
}

export function CampaignProvider({ children }) {
  const [mode, setMode] = useState('manual') // 'auto' | 'manual'
  const [isPrivateCheckoutTest] = useState(() => (isTestEnv ? false : readPrivateCheckoutPreviewFlag()))
  const [launchGateMode, setLaunchGateModeState] = useState(() => {
    if (isTestEnv) return 'live'
    try {
      const cached = sessionStorage.getItem(LAUNCH_GATE_CACHE_KEY)
      if (cached === 'early_access' || cached === 'live') return cached
    } catch {
      // ignore
    }
    return 'early_access'
  })
  const [isLocalPreview, setIsLocalPreview] = useState(() => {
    if (!isTestEnv) return false
    try {
      return sessionStorage.getItem(LOCAL_PREVIEW_FLAG_KEY) === '1'
    } catch {
      return false
    }
  })
  const [phaseId, setPhaseIdState] = useState(() => {
    if (!isTestEnv) {
      if (readPrivateCheckoutPreviewFlag()) return 'live'
      let cachedGate = 'early_access'
      try {
        const c = sessionStorage.getItem(LAUNCH_GATE_CACHE_KEY)
        if (c === 'early_access' || c === 'live') cachedGate = c
      } catch {
        // ignore
      }
      return resolveLaunchGatePhase(cachedGate)
    }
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
  const [registeredLeads, setRegisteredLeads] = useState(() => {
    try {
      const saved = localStorage.getItem('pls_campaign_leads')
      return saved ? JSON.parse(saved) : []
    } catch {
      return []
    }
  })
  const [wishlistSlugs, setWishlistSlugs] = useState(() => {
    try {
      const saved = localStorage.getItem('pls_wishlist')
      return saved ? JSON.parse(saved) : []
    } catch {
      return []
    }
  })

  // Sync Admin launch gate override from Firestore (defaults to 'early_access' Coming Soon until Admin opens live checkout)
  useEffect(() => {
    if (isTestEnv) return undefined
    let active = true
    ;(async () => {
      try {
        const [{ db }, { doc, getDoc }] = await Promise.all([
          import('../firebase'),
          import('firebase/firestore'),
        ])
        const snap = await getDoc(doc(db, 'settings', 'launchGate'))
        if (!active) return
        if (snap?.exists?.()) {
          const savedMode = snap.data()?.launchMode
          const normalized = savedMode === 'live' ? 'live' : 'early_access'
          setLaunchGateModeState(normalized)
          if (!isPrivateCheckoutTest) {
            setPhaseIdState(resolveLaunchGatePhase(normalized))
          }
          try {
            sessionStorage.setItem(LAUNCH_GATE_CACHE_KEY, normalized)
          } catch {
            // ignore
          }
        }
      } catch {
        // default 'early_access' stays active if Firestore settings doc does not exist yet
      }
    })()
    return () => {
      active = false
    }
  }, [])

  const setLaunchGateMode = async (nextGateMode) => {
    const valid = nextGateMode === 'live' ? 'live' : 'early_access'
    setLaunchGateModeState(valid)
    setPhaseIdState(resolveLaunchGatePhase(valid))
    try {
      sessionStorage.setItem(LAUNCH_GATE_CACHE_KEY, valid)
    } catch {
      // ignore
    }
    if (isTestEnv) return
    const [{ db }, { doc, setDoc }] = await Promise.all([
      import('../firebase'),
      import('firebase/firestore'),
    ])
    await setDoc(
      doc(db, 'settings', 'launchGate'),
      {
        launchMode: valid,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    )
  }

  useEffect(() => {
    try {
      localStorage.setItem('pls_demo_phase', phaseId)
    } catch {
      // ignore
    }
  }, [phaseId])

  useEffect(() => {
    if (isTestEnv || isLocalPreview || mode !== 'auto') return undefined
    const intervalId = setInterval(() => {
      const next = getAutoPhaseByDate()
      setPhaseIdState((prev) => (prev === next ? prev : next))
    }, 60_000)
    return () => clearInterval(intervalId)
  }, [mode, isLocalPreview])

  const previewPhaseId = (nextId) => {
    setMode('manual')
    setIsLocalPreview(true)
    setPhaseIdState(nextId)
    try {
      sessionStorage.setItem(LOCAL_PREVIEW_FLAG_KEY, '1')
    } catch {
      // ignore
    }
  }

  const resetPreviewPhase = async () => {
    setIsLocalPreview(false)
    try {
      sessionStorage.removeItem(LOCAL_PREVIEW_FLAG_KEY)
      localStorage.removeItem('pls_demo_phase')
    } catch {
      // ignore
    }
    if (isTestEnv) {
      setPhaseIdState(DEFAULT_CAMPAIGN_PHASE)
      return
    }
    try {
      const [{ db }, { doc, getDoc }] = await Promise.all([
        import('../firebase'),
        import('firebase/firestore'),
      ])
      const snap = await getDoc(doc(db, 'settings', 'campaign'))
      if (snap?.exists?.()) {
        const data = snap.data()
        if (data.mode) setMode(data.mode)
        if (data.mode === 'auto') {
          setPhaseIdState(getAutoPhaseByDate())
          return
        }
        if (data.activePhaseId) {
          setPhaseIdState(data.activePhaseId)
          return
        }
      }
    } catch {
      // ignore
    }
    setPhaseIdState(DEFAULT_CAMPAIGN_PHASE)
  }

  const setPhaseId = async (nextId, nextMode = 'manual') => {
    const resolvedId = nextMode === 'auto' ? getAutoPhaseByDate() : nextId
    setIsLocalPreview(false)
    setMode(nextMode)
    setPhaseIdState(resolvedId)
    try {
      sessionStorage.removeItem(LOCAL_PREVIEW_FLAG_KEY)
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

  const findExistingLead = (email, whatsapp = '') => {
    const cleanEmail = String(email || '').trim().toLowerCase()
    const cleanDigits = String(whatsapp || '').replace(/\D/g, '')
    const normalizedWa =
      cleanDigits.length === 10
        ? `+91 ${cleanDigits}`
        : cleanDigits.length === 11 && cleanDigits.startsWith('0')
          ? `+91 ${cleanDigits.slice(1)}`
          : cleanDigits.length === 12 && cleanDigits.startsWith('91')
            ? `+91 ${cleanDigits.slice(2)}`
            : String(whatsapp || '').trim()

    const byLead = registeredLeads.find(
      (item) =>
        (cleanEmail && item.email === cleanEmail) ||
        (normalizedWa && item.whatsapp === normalizedWa)
    )
    if (byLead) return byLead
    if (cleanEmail && registeredEmails.includes(cleanEmail)) {
      return { name: 'VIP Member', email: cleanEmail, whatsapp: '', phaseId }
    }
    return null
  }

  const registerEmail = (input, source = 'hero_waitlist') => {
    const isPayloadObj = typeof input === 'object' && input !== null
    let leadRecord

    if (isPayloadObj) {
      const check = validateWaitlistLead(input)
      if (!check.valid) return false
      leadRecord = {
        ...check.lead,
        authProvider: input.authProvider || 'form',
        emailVerified: Boolean(input.emailVerified),
        phaseId,
        source,
        registeredAt: new Date().toISOString(),
      }
    } else {
      const check = validateWaitlistEmail(input)
      if (!check.valid) return false
      leadRecord = {
        name: '',
        whatsapp: '',
        email: check.email,
        authProvider: 'form',
        emailVerified: false,
        phaseId,
        source,
        registeredAt: new Date().toISOString(),
      }
    }

    if (findExistingLead(leadRecord.email, leadRecord.whatsapp)) {
      return false
    }

    setRegisteredEmails((prev) => {
      const next = prev.includes(leadRecord.email) ? prev : [...prev, leadRecord.email]
      try {
        localStorage.setItem('pls_campaign_emails', JSON.stringify(next))
      } catch {
        // ignore
      }
      return next
    })

    setRegisteredLeads((prev) => {
      const next = [leadRecord, ...prev]
      try {
        localStorage.setItem('pls_campaign_leads', JSON.stringify(next))
      } catch {
        // ignore
      }
      return next
    })

    trackLead({ source, phase: phaseId })
    return leadRecord
  }

  const persistLeadToFirestore = async (leadRecord, source) => {
    if (isTestEnv) return
    const [{ db }, { collection, addDoc, serverTimestamp }] = await Promise.all([
      import('../firebase'),
      import('firebase/firestore'),
    ])
    await addDoc(collection(db, 'waitlist'), {
      name: leadRecord.name,
      whatsapp: leadRecord.whatsapp,
      email: leadRecord.email,
      authProvider: leadRecord.authProvider || 'form',
      emailVerified: Boolean(leadRecord.emailVerified),
      phaseId,
      source,
      ...getAttribution(),
      createdAt: serverTimestamp(),
    })
  }

  const verifyAndRegisterLead = async (input, source = 'hero_waitlist') => {
    const check = validateWaitlistLead(input)
    if (!check.valid) {
      return { valid: false, error: check.error }
    }

    const existingDuplicate = findExistingLead(check.lead.email, check.lead.whatsapp)
    if (existingDuplicate) {
      return {
        valid: false,
        duplicate: true,
        existingLead: existingDuplicate,
        error: 'This email or WhatsApp number is already registered for VIP Early Access.',
      }
    }

    if (!isTestEnv && !input?.emailVerified) {
      try {
        const controller = new AbortController()
        const timer = setTimeout(() => controller.abort(), 4500)
        const res = await fetch('/api/waitlist/validate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({ email: check.lead.email }),
        })
        clearTimeout(timer)
        if (res.status === 400 || res.status === 429) {
          const data = await res.json().catch(() => ({}))
          return { valid: false, error: data.error || 'Please check your email address.' }
        }
      } catch {
        // Fail open when backend API/DNS is unreachable
      }
    }

    const lead = registerEmail(
      {
        ...check.lead,
        authProvider: input?.authProvider || 'form',
        emailVerified: Boolean(input?.emailVerified),
      },
      source
    )
    if (!lead) {
      return { valid: false, error: 'This email or WhatsApp number is already registered.' }
    }
    try {
      await persistLeadToFirestore(lead, source)
    } catch (err) {
      console.warn('Could not persist waitlist signup to Firestore:', err?.message || err)
      return {
        valid: false,
        error: 'Could not save your VIP spot right now. Please try again in a moment.',
      }
    }
    return { valid: true, lead }
  }

  const toggleWishlist = (slug) => {
    setWishlistSlugs((prev) => {
      const next = prev.includes(slug) ? prev.filter((s) => s !== slug) : [...prev, slug]
      try {
        localStorage.setItem('pls_wishlist', JSON.stringify(next))
      } catch {
        // ignore
      }
      return next
    })
  }

  return (
    <CampaignContext.Provider
      value={{
        phases: CAMPAIGN_PHASES,
        mode,
        launchGateMode,
        setLaunchGateMode,
        phaseId,
        setPhaseId,
        previewPhaseId,
        resetPreviewPhase,
        isLocalPreview,
        activePhase,
        isDemoActive: phaseId !== 'live',
        registeredEmails,
        registeredLeads,
        findExistingLead,
        registerEmail,
        verifyAndRegisterLead,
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
      launchGateMode: 'live',
      setLaunchGateMode: async () => {},
      phaseId: 'live',
      setPhaseId: () => {},
      previewPhaseId: () => {},
      resetPreviewPhase: () => {},
      isLocalPreview: false,
      activePhase: CAMPAIGN_PHASES[0],
      isDemoActive: false,
      registeredEmails: [],
      registeredLeads: [],
      findExistingLead: () => null,
      registerEmail: () => false,
      verifyAndRegisterLead: async () => ({ valid: false, error: 'Waitlist unavailable.' }),
      wishlistSlugs: [],
      toggleWishlist: () => {},
    }
  }
  return ctx
}
