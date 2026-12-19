import React, { useEffect, useState, useRef, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Calendar, Mail, Gem, Building2, Leaf, Candy, Plane, ArrowRight, User, MessageCircle, ChevronLeft, ChevronRight } from 'lucide-react'
import ProductCard from '../components/ProductCard'
import CampaignBanner from '../components/CampaignBanner'
import WaitlistConfirmModal from '../components/WaitlistConfirmModal'
import { useProducts } from '../context/ProductContext'
import { useCampaign } from '../context/CampaignContext'
import SEO from '../components/SEO'

const PROTECT_STORY_CHAPTERS = [
  {
    key: 'origin',
    eyebrow: '01 · ORIGIN',
    title: 'Origin',
    body: 'Born in Dubai under Protect Life Sciences FZE LLC, crafted to bring globally trusted pharmaceutical-grade nutraceutical wellness to India.',
  },
  {
    key: 'philosophy',
    eyebrow: '02 · PHILOSOPHY',
    title: 'Philosophy',
    body: 'We believe everyday nutrition should feel effortless—combining clinically backed bioavailable actives with pure, sugar-free taste people actually enjoy.',
  },
  {
    key: 'why-gummies',
    eyebrow: '03 · WHY GUMMIES',
    title: 'Why Gummies',
    body: 'Capsules and chalky tablets get forgotten. A delicious, chewable daily gummy turns essential vitamins and botanicals into a ritual you look forward to.',
  },
  {
    key: 'what-makes-different',
    eyebrow: '04 · THE PROTECT STANDARD',
    title: 'What Makes Protect Different',
    body: 'Formulated under technical guidance from our USA team in WHO-GMP & USFDA standard facilities—100% vegetarian, zero artificial colours, and lab-tested purity.',
  },
]

const PHASE3_BANNER_SLIDES = [
  {
    image: '/images/banners/hero-product-collection.jpg',
    eyebrow: 'NEW INDIA LINEUP · DEC 14 – 19 REVEAL',
    title: 'Daily Nutrition, Crafted in Dubai',
    subtitle: 'Nine pharma-grade, sugar-free gummy formulations unlocking across India.',
    cta: 'Explore All Formulations',
    to: '/shop',
  },
  {
    image: '/images/banners/hero-stamina-sleep.jpg',
    eyebrow: 'STRENGTH & RESTORATIVE SLEEP',
    title: 'Shilajit Stamina, Magnesium & Melatonin',
    subtitle: 'Targeted daily energy, calm recovery, and deep sleep without artificial colours.',
    cta: 'View Vitality Range',
    to: '/shop',
  },
  {
    image: '/images/banners/hero-skin-beauty.jpg',
    eyebrow: 'SKIN RADIANCE & BEAUTY',
    title: 'Glutathione & Collagen Gummies',
    subtitle: 'Delicious blueberry and cranberry actives designed for inner glow and skin elasticity.',
    cta: 'View Beauty Range',
    to: '/shop',
  },
  {
    image: '/images/banners/hero-immunity-wellness.jpg',
    eyebrow: 'IMMUNITY & METABOLIC CARE',
    title: 'Vitamin C, Garcinia & ACV Gummies',
    subtitle: 'High-potency antioxidant protection and everyday metabolic wellness in tasty bites.',
    cta: 'View Immunity Range',
    to: '/shop',
  },
]

function useLiveTimer(targetIso) {
  const [left, setLeft] = useState(null)
  useEffect(() => {
    if (!targetIso) {
      setLeft(null)
      return undefined
    }
    const tick = () => {
      const diff = new Date(targetIso).getTime() - Date.now()
      if (diff <= 0) {
        setLeft({ days: 0, hours: 0, minutes: 0, seconds: 0 })
        return
      }
      setLeft({
        days: Math.floor(diff / (1000 * 60 * 60 * 24)),
        hours: Math.floor((diff / (1000 * 60 * 60)) % 24),
        minutes: Math.floor((diff / (1000 * 60)) % 60),
        seconds: Math.floor((diff / 1000) % 60),
      })
    }
    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [targetIso])
  return left
}

function GoldMapPin({ gradId }) {
  return (
    <svg className="ref-hero__pin-svg" viewBox="0 0 28 38" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#fde68a" />
          <stop offset="50%" stopColor="#e8c872" />
          <stop offset="100%" stopColor="#b88928" />
        </linearGradient>
      </defs>
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M14 1C6.82 1 1 6.82 1 14c0 9.1 13 23 13 23s13-13.9 13-23C27 6.82 21.18 1 14 1zm0 8.2a4.8 4.8 0 1 0 0 9.6 4.8 4.8 0 1 0 0-9.6z"
        fill={`url(#${gradId})`}
      />
    </svg>
  )
}

export default function Home() {
  const [bannerIndex, setBannerIndex] = useState(0)
  const rawNumber = import.meta.env.VITE_WHATSAPP_NUMBER || '917385060011'
  const cleanNumber = rawNumber.replace(/\D/g, '')
  const whatsappUrl = `https://wa.me/${cleanNumber}`

  const heroRef = useRef(null)
  const bgRef = useRef(null)

  useEffect(() => {
    const hero = heroRef.current
    const bg = bgRef.current
    if (!hero || !bg) return

    let targetX = 0, targetY = 0, currentX = 0, currentY = 0, rafId = null

    const applyTransform = () => {
      if (window.innerWidth <= 900) {
        bg.style.transform = 'none'
        return
      }
      const scrollOffset = Math.min(window.scrollY, hero.offsetHeight) * 0.04
      bg.style.transform = `translate3d(${currentX * 0.5}px, ${currentY * 0.5 + scrollOffset}px, 0)`
    }
    const tick = () => {
      currentX += (targetX - currentX) * 0.08
      currentY += (targetY - currentY) * 0.08
      applyTransform()
      if (Math.abs(targetX - currentX) > 0.1 || Math.abs(targetY - currentY) > 0.1) {
        rafId = requestAnimationFrame(tick)
      } else {
        rafId = null
      }
    }
    const queueTick = () => { if (rafId === null) rafId = requestAnimationFrame(tick) }
    const handleMouseMove = (e) => {
      const rect = hero.getBoundingClientRect()
      targetX = ((e.clientX - rect.left) / rect.width - 0.5) * 18
      targetY = ((e.clientY - rect.top) / rect.height - 0.5) * 12
      queueTick()
    }
    const handleMouseLeave = () => { targetX = 0; targetY = 0; queueTick() }
    const handleScroll = () => queueTick()

    hero.addEventListener('mousemove', handleMouseMove, { passive: true })
    hero.addEventListener('mouseleave', handleMouseLeave, { passive: true })
    window.addEventListener('scroll', handleScroll, { passive: true })
    applyTransform()
    return () => {
      hero.removeEventListener('mousemove', handleMouseMove)
      hero.removeEventListener('mouseleave', handleMouseLeave)
      window.removeEventListener('scroll', handleScroll)
      if (rafId) cancelAnimationFrame(rafId)
    }
  }, [])

  const { products: contextProducts, loading } = useProducts()
  const { activePhase, verifyAndRegisterLead } = useCampaign()
  const revealTimer = useLiveTimer(activePhase.targetDate)
  const launchTimer = useLiveTimer(activePhase.launchTargetDate)
  const [heroName, setHeroName] = useState('')
  const [heroWhatsapp, setHeroWhatsapp] = useState('')
  const [heroEmail, setHeroEmail] = useState('')
  const [heroError, setHeroError] = useState('')
  const [duplicateNotice, setDuplicateNotice] = useState(false)
  const [heroSubmitting, setHeroSubmitting] = useState(false)
  const [confirmedLead, setConfirmedLead] = useState(null)
  const [lastLead, setLastLead] = useState(null)

  const handleHeroAccess = async (e) => {
    e.preventDefault()
    if (heroSubmitting) return
    setHeroError('')
    setDuplicateNotice(false)
    setHeroSubmitting(true)
    try {
      const outcome = await verifyAndRegisterLead(
        { name: heroName, whatsapp: heroWhatsapp, email: heroEmail },
        'hero_waitlist'
      )
      if (!outcome.valid) {
        if (outcome.duplicate && outcome.existingLead) {
          setDuplicateNotice(true)
          setLastLead(outcome.existingLead)
        } else {
          setHeroError(outcome.error)
        }
        return
      }
      setConfirmedLead(outcome.lead)
      setLastLead(outcome.lead)
      setHeroName('')
      setHeroWhatsapp('')
      setHeroEmail('')
    } finally {
      setHeroSubmitting(false)
    }
  }

  const featuredProducts = useMemo(() => {
    if (!contextProducts || contextProducts.length === 0) return []
    const feat = contextProducts.filter((p) => p.is_featured === 1 || p.is_featured === true)
    return feat.length > 0 ? feat : contextProducts.slice(0, 4)
  }, [contextProducts])

  useEffect(() => {
    if (loading) return
    // Keep product sections & product cards immediately visible (never trapped at opacity: 0)
    const immediate = Array.from(document.querySelectorAll('.section, .product-card'))
    immediate.forEach((el) => {
      el.classList.remove('reveal-on-scroll')
      el.classList.add('is-visible')
      el.style.removeProperty('--reveal-delay')
    })

    const selectors = ['.trust-bar', '.brand-strip', '.cta-band', '.feature-tile', '.why-choose-hero']
    const targets = Array.from(document.querySelectorAll(selectors.join(',')))
    targets.forEach((el, index) => {
      el.classList.add('reveal-on-scroll')
      el.style.setProperty('--reveal-delay', `${Math.min((index % 6) * 70, 350)}ms`)
    })
    if (!window.IntersectionObserver) { targets.forEach((t) => t.classList.add('is-visible')); return }
    const observer = new IntersectionObserver(
      (entries) => entries.forEach((entry) => {
        if (entry.isIntersecting) { entry.target.classList.add('is-visible'); observer.unobserve(entry.target) }
      }),
      { threshold: 0.02, rootMargin: '120px 0px' }
    )
    targets.forEach((t) => observer.observe(t))
    const fallbackTimer = setTimeout(() => {
      targets.forEach((t) => t.classList.add('is-visible'))
    }, 1000)
    return () => {
      clearTimeout(fallbackTimer)
      observer.disconnect()
    }
  }, [loading, featuredProducts])

  const activePhaseId = activePhase.id
  useEffect(() => {
    if (activePhaseId !== 'products') return undefined
    const timer = setInterval(() => {
      setBannerIndex((prev) => (prev + 1) % PHASE3_BANNER_SLIDES.length)
    }, 4500)
    return () => clearInterval(timer)
  }, [activePhaseId])

  const activeBannerSlide = PHASE3_BANNER_SLIDES[bannerIndex % PHASE3_BANNER_SLIDES.length]
  const handlePrevBanner = () =>
    setBannerIndex((prev) => (prev - 1 + PHASE3_BANNER_SLIDES.length) % PHASE3_BANNER_SLIDES.length)
  const handleNextBanner = () =>
    setBannerIndex((prev) => (prev + 1) % PHASE3_BANNER_SLIDES.length)

  const formatTimer = (t) =>
    t ? `${String(t.days).padStart(2, '0')}d : ${String(t.hours).padStart(2, '0')}h : ${String(t.minutes).padStart(2, '0')}m : ${String(t.seconds).padStart(2, '0')}s` : ''

  return (
    <div className="home-wrapper">
      <SEO
        title="Premium Scientific Nutraceutical Gummies"
        description="Discover the science of wellness with Protect Life Sciences. Premium nutraceutical gummies formulated with scientific backing, crafted for taste and health."
        keywords="nutraceutical, gummies, health gummies, stamina gummies, vitamin c, melatonine sleep, garcinia cambogia, protect life sciences"
      />
      <section
        className={`ref-hero is-ready ${activePhase.id !== 'curiosity' ? 'ref-hero--compact' : ''}`}
        id="homeHero"
        ref={heroRef}
        aria-label="From Dubai to India Launch Hero"
      >
        <div className="ref-hero__stage">
          <div className="ref-hero__bg" id="heroParallaxBg" ref={bgRef} aria-hidden="true">
            <img
              src="/images/hero-burj-khalifa.webp"
              alt=""
              fetchpriority="high"
              decoding="async"
              className="ref-hero__landmark ref-hero__landmark--dubai"
            />
            <img
              src="/images/hero-india-gate.webp"
              alt=""
              fetchpriority="high"
              decoding="async"
              className="ref-hero__landmark ref-hero__landmark--india"
            />
            <div className="ref-hero__clouds" />
            <div className="ref-hero__beacon ref-hero__beacon--dubai" />
            <div className="ref-hero__beacon ref-hero__beacon--india" />
            <div className="ref-hero__scrim" />
            <div className="ref-hero__water">
              <div className="ref-hero__water-shimmer ref-hero__water-shimmer--left" />
              <div className="ref-hero__water-shimmer ref-hero__water-shimmer--right" />
            </div>
          </div>

          <div className="container ref-hero__inner">
            {/* Top Centered Editorial Copy */}
            <p className="ref-hero__eyebrow hero-animate">FROM DUBAI TO INDIA</p>
            <h1 className="ref-hero__title hero-animate hero-animate--delay-1">
              {activePhase.id === 'brand' || activePhase.id === 'live' ? (
                <>
                  Meet Protect Gummies.
                  <br />
                  A <span className="ref-hero__title-italic">Sweeter Way</span> to Wellness.
                </>
              ) : activePhase.id === 'products' ? (
                <>
                  Meet Your New
                  <br />
                  <span className="ref-hero__title-italic">Daily Dose</span> of Goodness.
                </>
              ) : (
                <>
                  Something <span className="ref-hero__title-italic">Sweet</span>
                  <br />
                  Is Coming.
                </>
              )}
            </h1>
            <p className="ref-hero__subtitle hero-animate hero-animate--delay-2">
              {activePhase.id === 'brand' || activePhase.id === 'live'
                ? 'An international wellness brand bringing a delicious new approach to everyday nutrition from Dubai to India.'
                : activePhase.id === 'products'
                  ? 'Nine delicious ways to make everyday wellness a little sweeter.'
                  : 'A delicious new approach to everyday wellness.'}
            </p>

            {/* Dubai -> India Dotted Golden Flight Arc */}
            <div className="ref-hero__route hero-animate hero-animate--delay-2" aria-hidden="true">
              <div className="ref-hero__pin ref-hero__pin--dubai">
                <GoldMapPin gradId="goldPinDubai" />
                <span>DUBAI</span>
              </div>

              <div className="ref-hero__arc-wrap">
                <svg className="ref-hero__arc-svg" viewBox="0 0 400 105" fill="none" preserveAspectRatio="none">
                  <defs>
                    <linearGradient id="flightDotGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor="#fde68a" stopOpacity="0.95" />
                      <stop offset="50%" stopColor="#fffbeb" stopOpacity="1" />
                      <stop offset="100%" stopColor="#f5c96a" stopOpacity="0.95" />
                    </linearGradient>
                    <radialGradient id="flightNodeGlow" cx="50%" cy="50%" r="50%">
                      <stop offset="0%" stopColor="#ffffff" stopOpacity="1" />
                      <stop offset="35%" stopColor="#fde68a" stopOpacity="0.95" />
                      <stop offset="100%" stopColor="#d4af37" stopOpacity="0" />
                    </radialGradient>
                    <filter id="flightGlow" x="-20%" y="-40%" width="140%" height="180%">
                      <feGaussianBlur stdDeviation="2.2" result="blur" />
                      <feMerge>
                        <feMergeNode in="blur" />
                        <feMergeNode in="SourceGraphic" />
                      </feMerge>
                    </filter>
                  </defs>
                  <path
                    d="M 10 92 Q 200 -18 390 92"
                    stroke="url(#flightDotGrad)"
                    strokeWidth="3.2"
                    strokeDasharray="0.1 8.5"
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                    filter="url(#flightGlow)"
                  />
                  <circle cx="10" cy="92" r="9" fill="url(#flightNodeGlow)" />
                  <circle cx="10" cy="92" r="3" fill="#fffbeb" />
                  <circle cx="390" cy="92" r="9" fill="url(#flightNodeGlow)" />
                  <circle cx="390" cy="92" r="3" fill="#fffbeb" />
                </svg>

                <div className="ref-hero__plane">
                  <Plane size={28} fill="currentColor" strokeWidth={1.6} />
                </div>
              </div>

              <div className="ref-hero__pin ref-hero__pin--india">
                <GoldMapPin gradId="goldPinIndia" />
                <span>INDIA</span>
              </div>
            </div>

            {/* Launch Date Badge + Timers + Waitlist or Product Slideshow */}
            <div className="ref-hero__launch-block hero-animate hero-animate--delay-3">
              <span className="ref-hero__launch-label">
                {activePhase.allowPurchase ? 'NOW AVAILABLE IN INDIA' : 'LAUNCHING IN INDIA'}
              </span>
              {!activePhase.allowPurchase && (
                <div className="ref-hero__date-pill">
                  <Calendar size={16} />
                  <span>25.12.2026</span>
                </div>
              )}

              {(revealTimer || launchTimer) && (
                <div className="ref-hero__dual-timers" aria-label="Launch and Reveal Countdowns">
                  {revealTimer && (
                    <span className="ref-hero__timer-chip">
                      <span className="ref-hero__timer-label">{activePhase.countdownLabel || 'Next Reveal'}:</span>
                      <strong className="ref-hero__timer-val">{formatTimer(revealTimer)}</strong>
                    </span>
                  )}
                  {launchTimer && activePhase.launchTargetDate !== activePhase.targetDate && (
                    <span className="ref-hero__timer-chip ref-hero__timer-chip--gold">
                      <span className="ref-hero__timer-label">{activePhase.launchCountdownLabel || 'India Launch (Dec 25)'}:</span>
                      <strong className="ref-hero__timer-val">{formatTimer(launchTimer)}</strong>
                    </span>
                  )}
                </div>
              )}

              <form className="ref-hero__access-form ref-hero__access-form--multi" onSubmit={handleHeroAccess} noValidate>
                    <div className="ref-hero__form-top">
                      <div className="ref-hero__input-wrap ref-hero__input-wrap--pill">
                        <User size={15} className="ref-hero__mail-icon" />
                        <input
                          type="text"
                          required
                          placeholder="Full Name"
                          value={heroName}
                          onChange={(e) => setHeroName(e.target.value)}
                          aria-label="Enter your full name"
                        />
                      </div>
                      <div className="ref-hero__input-wrap ref-hero__input-wrap--pill">
                        <MessageCircle size={15} className="ref-hero__mail-icon" />
                        <input
                          type="tel"
                          inputMode="tel"
                          required
                          placeholder="WhatsApp No."
                          value={heroWhatsapp}
                          onChange={(e) => setHeroWhatsapp(e.target.value)}
                          aria-label="Enter your WhatsApp number"
                        />
                      </div>
                    </div>
                    <div className="ref-hero__form-bottom">
                      <div className="ref-hero__input-wrap">
                        <Mail size={16} className="ref-hero__mail-icon" />
                        <input
                          type="email"
                          required
                          placeholder="Enter your email"
                          value={heroEmail}
                          onChange={(e) => setHeroEmail(e.target.value)}
                          aria-label="Enter your email for early access"
                        />
                      </div>
                      <button type="submit" className="ref-hero__access-btn" disabled={heroSubmitting}>
                        {heroSubmitting ? 'Verifying...' : 'Get Early Access'} {!heroSubmitting && <ArrowRight size={15} />}
                      </button>
                    </div>
                  </form>

                  {heroError && (
                    <p className="ref-hero__form-error" role="alert">{heroError}</p>
                  )}

                  {lastLead && (
                    <div
                      className={duplicateNotice ? 'ref-hero__vip-notice' : 'ref-hero__success'}
                      role="status"
                    >
                      <span>
                        {duplicateNotice ? (
                          <>
                            ✦ You&apos;re already on the VIP Early Access list, <strong>{lastLead.name || 'VIP Member'}</strong>!
                          </>
                        ) : (
                          <>
                            ✓ VIP Pass Confirmed for <strong>{lastLead.name}</strong> ({lastLead.whatsapp})
                          </>
                        )}
                      </span>
                      <button
                        type="button"
                        className="ref-hero__view-pass"
                        onClick={() => setConfirmedLead(lastLead)}
                      >
                        View VIP Pass
                      </button>
                    </div>
                  )}

                  <WaitlistConfirmModal
                    lead={confirmedLead}
                    onClose={() => setConfirmedLead(null)}
                  />

              <p className="ref-hero__micro">
                {activePhase.allowPurchase
                  ? 'Shop UAE-crafted, WHO-GMP certified gummies delivered across India.'
                  : activePhase.showWishlistOnly
                    ? 'Explore all revealed formulations and build your wishlist.'
                    : 'Be the first to know, taste and shop Protect.'}{' '}
                <Link to="/shop" className="ref-hero__inline-link">Explore Products →</Link>
              </p>
            </div>
          </div>
        </div>

        {/* Bottom 4 Brand Pillars */}
        <div className="ref-hero__pillars-wrap">
          <div className="container ref-hero__pillars">
            <div className="ref-hero__pillar">
              <Gem size={22} />
              <span>Under technical guidance from<br />USA team</span>
            </div>
            <div className="ref-hero__pillar">
              <Building2 size={22} />
              <span>Global wellness<br />Standards</span>
            </div>
            <div className="ref-hero__pillar">
              <Leaf size={22} />
              <span>Everyday Nutrition</span>
            </div>
            <div className="ref-hero__pillar">
              <Candy size={22} />
              <span>In a Delicious<br />Gummy Format</span>
            </div>
          </div>
        </div>
      </section>

      <CampaignBanner />

      <section className="trust-bar">
        <div className="trust-marquee">
          <div className="trust-marquee__track">
            <span className="trust-marquee__item">◆ International Brand · Made in the UAE</span>
            <span className="trust-marquee__item">◆ Everyday Wellness · Delicious Gummy Format</span>
            <span className="trust-marquee__item">◆ WHO-GMP certified · USFDA standards</span>
            <span className="trust-marquee__item">◆ Free shipping above ₹999 across India</span>
            <span className="trust-marquee__item">◆ International Brand · Made in the UAE</span>
            <span className="trust-marquee__item">◆ Everyday Wellness · Delicious Gummy Format</span>
            <span className="trust-marquee__item">◆ WHO-GMP certified · USFDA standards</span>
            <span className="trust-marquee__item">◆ Free shipping above ₹999 across India</span>
          </div>
        </div>
      </section>

      {activePhase.id === 'products' && (
        <section className="phase3-banner-showcase" aria-label="Phase 3 Product Banner Slideshow">
          <div className="container">
            <div className="phase3-banner__frame">
              <div className="phase3-banner__media">
                <img
                  src={activeBannerSlide.image}
                  alt={activeBannerSlide.title}
                  className="phase3-banner__img"
                />
                <div className="phase3-banner__scrim" aria-hidden="true" />
              </div>

              <div className="phase3-banner__content">
                <span className="phase3-banner__eyebrow">{activeBannerSlide.eyebrow}</span>
                <h2 className="phase3-banner__title">{activeBannerSlide.title}</h2>
                <p className="phase3-banner__sub">{activeBannerSlide.subtitle}</p>
                <Link to={activeBannerSlide.to} className="phase3-banner__cta">
                  {activeBannerSlide.cta} <ArrowRight size={14} />
                </Link>
              </div>

              <button
                type="button"
                className="phase3-banner__nav phase3-banner__nav--prev"
                onClick={handlePrevBanner}
                aria-label="Previous banner slide"
              >
                <ChevronLeft size={20} />
              </button>
              <button
                type="button"
                className="phase3-banner__nav phase3-banner__nav--next"
                onClick={handleNextBanner}
                aria-label="Next banner slide"
              >
                <ChevronRight size={20} />
              </button>

              <div className="phase3-banner__dots" role="tablist" aria-label="Select product banner">
                {PHASE3_BANNER_SLIDES.map((slide, idx) => (
                  <button
                    key={slide.image}
                    type="button"
                    role="tab"
                    aria-selected={idx === bannerIndex}
                    aria-label={`Banner ${idx + 1}: ${slide.title}`}
                    className={`phase3-banner__dot ${idx === bannerIndex ? 'is-active' : ''}`}
                    onClick={() => setBannerIndex(idx)}
                  />
                ))}
              </div>
            </div>
          </div>
        </section>
      )}

      {!activePhase.hideProducts && (
        <section className="featured-products-band" id="featuredProductsSection">
          <div className="section container">
            <div className="section-head">
              <h2>
                {activePhase.showHeroContent
                  ? 'Hero Products & Best Sellers'
                  : 'Featured Products'}
              </h2>
              <Link to="/shop" className="text-link">View all products</Link>
            </div>
            {loading ? (
              <div className="message" style={{ textAlign: 'center' }}>Loading featured products...</div>
            ) : (
              <div className="product-grid">
                {featuredProducts.map((p) => (<ProductCard key={p.id} product={p} />))}
              </div>
            )}
          </div>
        </section>
      )}

      {activePhase.showBrandFocus && (
        <section className="protect-story-section" id="protectStory" aria-label="The Protect Story">
          <div className="container">
            <div className="protect-story__header">
              <span className="protect-story__eyebrow">DUBAI TO INDIA · BRAND CHAPTER</span>
              <h2 className="protect-story__title">THE PROTECT STORY</h2>
              <p className="protect-story__lead">
                An international wellness brand bringing a delicious new approach to everyday nutrition from Dubai to India.
              </p>
            </div>
            <div className="protect-story__grid">
              {PROTECT_STORY_CHAPTERS.map((chapter) => (
                <article key={chapter.key} className="protect-story__card">
                  <span className="protect-story__card-num">{chapter.eyebrow}</span>
                  <h3 className="protect-story__card-title">{chapter.title}</h3>
                  <p className="protect-story__card-body">{chapter.body}</p>
                </article>
              ))}
            </div>
          </div>
        </section>
      )}

      {activePhase.hideProducts && (
        <section className="featured-products-band">
          <div className="section container">
            <div className="section-head">
              <h2>Formulations Under Wraps</h2>
              <Link to="/shop" className="text-link">View all products</Link>
            </div>
            {loading ? (
              <div className="message" style={{ textAlign: 'center' }}>Loading featured products...</div>
            ) : (
              <div className="product-grid">
                {featuredProducts.map((p) => (<ProductCard key={p.id} product={p} />))}
              </div>
            )}
          </div>
        </section>
      )}

      <section className="brand-strip">
        <div className="container"><p>Born in Dubai. Trusted Globally. Now in India.</p></div>
      </section>

      <section className="why-choose-hero">
        <div className="why-choose-hero__bg"></div>
        <div className="why-choose-hero__overlay"></div>
        <div className="container why-choose-hero__inner">
          <div className="why-choose-hero__content">
            <p className="why-choose-hero__eyebrow">The Science of Health</p>
            <h2 className="why-choose-hero__title">Why Choose Us</h2>
            <p className="why-choose-hero__tagline">Born in Dubai. Trusted Globally. Now in India.</p>
          </div>
          <div className="why-choose-hero__carousel-wrap">
            <div className="why-choose-hero__flowing-carousel" aria-label="Why choose us reasons">
              <div className="why-choose-hero__flowing-track">
                {[
                  { title: 'Manufacturing Excellence', desc: 'Built on pharmaceutical quality systems and strict process controls.' },
                  { title: 'Global Export Expertise', desc: 'Trusted logistics and compliance across international markets.' },
                  { title: 'Innovation-Driven', desc: 'Modern nutraceutical formats designed for real-world adherence.' },
                  { title: 'End-to-End Reliability', desc: 'From R&D to final packaging, quality is protected at every step.' },
                  { title: 'Manufacturing Excellence', desc: 'Built on pharmaceutical quality systems and strict process controls.' },
                  { title: 'Global Export Expertise', desc: 'Trusted logistics and compliance across international markets.' },
                  { title: 'Innovation-Driven', desc: 'Modern nutraceutical formats designed for real-world adherence.' },
                  { title: 'End-to-End Reliability', desc: 'From R&D to final packaging, quality is protected at every step.' }
                ].map((item, i) => (
                  <article key={i} className="why-choose-hero__flowing-slide">
                    <div className="why-choose-hero__slide-header"><h3>{item.title}</h3></div>
                    <p>{item.desc}</p>
                  </article>
                ))}
              </div>
            </div>
          </div>
        </div>
        <div className="coming-soon-banner">
          <span className="coming-soon-badge">
            {activePhase.allowPurchase ? '✦ Now Live Across India' : '🎉 Coming Soon'}
          </span>
          <p>
            {activePhase.allowPurchase
              ? 'Shop our WHO-GMP certified UAE gummy range with fast nationwide delivery.'
              : 'New formulations and exciting products launching soon!'}
          </p>
        </div>
      </section>

      {activePhase.showHeroContent && (
        <section className="section container" style={{ paddingTop: '10px' }}>
          <div className="section-head">
            <h2>Science &amp; Wellness Content Hub (Jan 1 – 4)</h2>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '18px' }}>
            {[
              { tag: 'Best Seller Guide', title: 'Why Elemental Magnesium 220mg Supports Deeper Sleep & Recovery', keyword: 'magnesium' },
              { tag: 'Weight Management', title: 'Garcinia Cambogia vs. ACV Gummies: Building Your Daily Routine', keyword: 'garcinia' },
              { tag: 'Family Wellness', title: 'Inside Our Sugar-Free, Pharma-Grade Kids Multivitamin Formula', keyword: 'kids' },
            ].map((post) => {
              const matched = contextProducts?.find(
                (p) => p.slug?.toLowerCase().includes(post.keyword) || p.name?.toLowerCase().includes(post.keyword)
              )
              const targetTo = matched ? `/product/${matched.slug}` : '/shop'
              return (
                <article key={post.keyword} style={{ background: '#fff', borderRadius: '14px', padding: '20px', border: '1px solid rgba(26,26,26,0.1)' }}>
                  <span style={{ fontSize: '11px', fontWeight: 700, color: '#2d6a4f', textTransform: 'uppercase' }}>{post.tag}</span>
                  <h3 style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: '21px', margin: '8px 0 12px' }}>{post.title}</h3>
                  <Link to={targetTo} className="text-link" style={{ fontSize: '13px' }}>
                    {matched ? 'Explore Hero Product →' : 'Explore Catalog →'}
                  </Link>
                </article>
              )
            })}
          </div>
        </section>
      )}

      <section className="cta-band">
        <div className="container cta-wrap">
          <h2>The Science of Health. The Joy of Taste.</h2>
          {activePhase.allowPurchase ? (
            <Link to="/shop" className="btn btn-gold">Shop Now</Link>
          ) : activePhase.hideProducts ? (
            <a href="#homeHero" className="btn btn-gold">Join VIP Early Access</a>
          ) : (
            <Link to="/shop" className="btn btn-gold">Explore Lineup</Link>
          )}
        </div>
      </section>
    </div>
  )
}