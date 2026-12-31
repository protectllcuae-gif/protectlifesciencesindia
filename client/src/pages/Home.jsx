import React, { useEffect, useState, useRef } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import { SakuraRain } from 'sakura-rain'
import {
  Leaf,
  ArrowRight,
  ShieldCheck,
  Award,
  CheckCircle2,
  ShoppingBag,
  Heart,
  PackageCheck,
} from 'lucide-react'
import WellnessGoalsAndStories from '../components/WellnessGoalsAndStories'
import BestSellerShowcase from '../components/BestSellerShowcase'
import EarlyAccessSection from '../components/EarlyAccessSection'
import EarlyAccessMarquee from '../components/EarlyAccessMarquee'
import { useProducts } from '../context/ProductContext'
import { useCampaign } from '../context/CampaignContext'
import { resolveBundleProducts, seedBundles } from '../bundles-catalog'
import SEO from '../components/SEO'

const PROTECT_STORY_CHAPTERS = [
  {
    key: 'origin',
    eyebrow: '01 · ORIGIN',
    title: 'Origin',
    body: 'Created under Protect Life Sciences to bring globally trusted pharmaceutical-grade nutraceutical wellness across India.',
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
    body: 'Formulated under technical guidance from our USA team in pharma-grade clean-label facilities—zero added sugar, zero artificial colours, and lab-tested purity.',
  },
]

const FLAVOUR_EXPLORER_ITEMS = [
  { flavour: 'Mango', product: 'Multivitamin', color: '#f59e0b' },
  { flavour: 'Orange', product: 'Vitamin C', color: '#ea580c' },
  { flavour: 'Blueberry', product: 'Glutathione', color: '#6366f1' },
  { flavour: 'Dark Chocolate', product: 'Shilajit', color: '#5c3a21' },
  { flavour: 'Cherry', product: 'Magnesium', color: '#be123c' },
  { flavour: 'Vanilla', product: 'Melatonin', color: '#d4b475' },
  { flavour: 'Apple', product: 'ACV', color: '#dc2626' },
  { flavour: 'Strawberry', product: 'Garcinia', color: '#e11d48' },
]

export default function Home() {
  const [addedBundleId, setAddedBundleId] = useState('')
  const [loopEmail, setLoopEmail] = useState('')
  const [loopStatus, setLoopStatus] = useState('')

  const sakuraContainerRef = useRef(null)
  const { addToCart } = useOutletContext() || {}
  const { products: contextProducts, bundles: contextBundles, loading } = useProducts()
  const { activePhase, verifyAndRegisterLead } = useCampaign()
  const isEarlyAccessOpen = !activePhase.allowPurchase || activePhase.showEarlyRegistration

  useEffect(() => {
    const container = sakuraContainerRef.current
    if (!container) return undefined
    let rain = null
    try {
      const isCompact = typeof window !== 'undefined' && window.innerWidth <= 820
      rain = new SakuraRain({
        container,
        count: isCompact ? 26 : 44,
        speed: 0.72,
        wind: 0.28,
        size: isCompact ? [9, 18] : [11, 22],
        colors: ['#ffd6e0', '#ffb7c9', '#ffe8ee', '#f9a8c0', '#fff0f3'],
        opacity: [0.45, 0.85],
        zIndex: 3,
        interactive: true,
        respectReducedMotion: true,
      })
    } catch {
      // Ignore canvas unavailability in headless/non-canvas environments
    }
    return () => {
      try {
        rain?.destroy()
      } catch {
        // ignore cleanup errors
      }
    }
  }, [])

  useEffect(() => {
    if (loading) return
    const immediate = Array.from(document.querySelectorAll('.section, .product-card'))
    immediate.forEach((el) => {
      el.classList.remove('reveal-on-scroll')
      el.classList.add('is-visible')
      el.style.removeProperty('--reveal-delay')
    })

    const targets = Array.from(document.querySelectorAll('.cta-band, .feature-tile'))
    targets.forEach((el, index) => {
      el.classList.add('reveal-on-scroll')
      el.style.setProperty('--reveal-delay', `${Math.min((index % 6) * 70, 350)}ms`)
    })
    if (!window.IntersectionObserver) {
      targets.forEach((t) => t.classList.add('is-visible'))
      return
    }
    const observer = new IntersectionObserver(
      (entries) =>
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible')
            observer.unobserve(entry.target)
          }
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
  }, [loading])

  const handleLoopSubmit = async (e) => {
    e.preventDefault()
    const trimmed = loopEmail.trim()
    if (!trimmed || !trimmed.includes('@')) {
      setLoopStatus('Please enter a valid email address.')
      return
    }
    try {
      const res = await verifyAndRegisterLead?.(
        { name: 'Newsletter Subscriber', whatsapp: '', email: trimmed },
        'newsletter'
      )
      if (res && !res.valid) {
        setLoopStatus(res.error || 'Please enter a valid email address.')
        return
      }
      setLoopStatus('Subscribed! Watch your inbox for new arrivals & wellness offers.')
      setLoopEmail('')
    } catch {
      setLoopStatus('Could not subscribe right now. Please try again in a moment.')
    }
  }

  const activeBundles = (
    Array.isArray(contextBundles) && contextBundles.length > 0 ? contextBundles : seedBundles
  ).filter((b) => b.is_active !== false)

  return (
    <div className="home-wrapper">
      <SEO
        title="Premium Scientific Nutraceutical Gummies"
        description="Discover the science of wellness with Protect Life Sciences. Premium nutraceutical gummies formulated with scientific backing, crafted for taste and health."
        keywords="nutraceutical, gummies, health gummies, stamina gummies, vitamin c, melatonin sleep, garcinia cambogia, protect life sciences"
      />

      <section className="hero-d2c" id="homeHero" aria-label="Protect Life Sciences Hero">
        <div className="hero-d2c__stage" ref={sakuraContainerRef}>
          <div className="hero-d2c__media" aria-hidden="true">
            <img
              src="/images/hero-luxury-desktop.jpg"
              alt=""
              fetchpriority="high"
              decoding="async"
              className="hero-d2c__bg-img"
            />
            <div className="hero-d2c__scrim" />
          </div>

          <div className="container hero-d2c__inner">
            <div className="hero-d2c__copy">
              <span className="hero-d2c__eyebrow">GUMMY SUPPLEMENTS EDITION</span>
              <h1 className="hero-d2c__title">
                Made to Fit.
                <br />
                <span className="hero-d2c__title-accent">
                  Formulated
                  <br className="hero-d2c__desktop-br" />{' '}
                  to Matter.
                </span>
              </h1>
              <p className="hero-d2c__subtitle">
                Thoughtfully formulated gummy supplements that fit seamlessly into your everyday routine. Great taste, convenient nutrition and a smarter way to supplement.
              </p>
              <div className="hero-d2c__actions">
                {isEarlyAccessOpen ? (
                  <>
                    <a href="#early-access" className="hero-d2c__btn-primary">
                      <span>Join Early Access</span>
                      <ArrowRight size={16} aria-hidden="true" />
                    </a>
                    <Link to="/shop" className="hero-d2c__btn-secondary">
                      <ShoppingBag size={15} aria-hidden="true" />
                      <span>Preview Collection</span>
                    </Link>
                  </>
                ) : (
                  <>
                    <Link to="/shop" className="hero-d2c__btn-primary">
                      <span>Shop the Collection</span>
                      <ArrowRight size={16} aria-hidden="true" />
                    </Link>
                    <a href="#highValueBundles" className="hero-d2c__btn-secondary">
                      <ShoppingBag size={15} aria-hidden="true" />
                      <span>Shop Bundles &amp; Save</span>
                    </a>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="hero-d2c__mobile-visual" aria-hidden="true">
            <img
              src="/images/hero-luxury-mobile.jpg"
              alt="Protect Gummies luxury collection — Adult Multivitamin, Shilajit Stamina, Glutathione, Vitamin C"
              decoding="async"
            />
          </div>
        </div>

        <div className="hero-d2c__trust-bar">
          <div className="container hero-d2c__trust-grid">
            <div className="hero-d2c__trust-item">
              <ShieldCheck size={18} strokeWidth={1.7} aria-hidden="true" />
              <span>Pharma-Grade Nutraceuticals</span>
            </div>
            <div className="hero-d2c__trust-item">
              <Award size={18} strokeWidth={1.7} aria-hidden="true" />
              <span>FSSAI Licensed</span>
            </div>
            <div className="hero-d2c__trust-item">
              <Leaf size={18} strokeWidth={1.7} aria-hidden="true" />
              <span>Zero Added Sugar · Clean Label</span>
            </div>
            <div className="hero-d2c__trust-item">
              <CheckCircle2 size={18} strokeWidth={1.7} aria-hidden="true" />
              <span>Free Shipping ₹999+</span>
            </div>
          </div>
        </div>
      </section>

      <EarlyAccessMarquee to="/#early-access" />

      {isEarlyAccessOpen && <EarlyAccessSection source="home_early_access" />}

      <WellnessGoalsAndStories />

      <BestSellerShowcase products={contextProducts} loading={loading} />

      <section
        className="protect-story-section protect-story-section--light"
        id="protectStory"
        aria-label="The Protect Story"
      >
        <div className="container">
          <div className="editorial-settle-banner">
            <div className="editorial-settle-banner__media">
              <img src="/images/stories/story-ritual.jpg" alt="Daily gummy supplement ritual" loading="lazy" />
            </div>
            <div className="editorial-settle-banner__body">
              <span className="protect-story__eyebrow">THE PROTECT PHILOSOPHY · OUR CRAFT</span>
              <h2 className="protect-story__title">THE PROTECT STORY</h2>
              <p className="protect-story__lead">
                Why settle for ordinary pills? Every gummy pairs pharmaceutical rigour with clean botanical flavour so healthy consistency feels effortless.
              </p>
              <div className="editorial-pillars-mini">
                <div className="editorial-pillar-chip">
                  <Award size={15} aria-hidden="true" />
                  <span>Great Taste</span>
                </div>
                <div className="editorial-pillar-chip">
                  <PackageCheck size={15} aria-hidden="true" />
                  <span>Easy to Carry</span>
                </div>
                <div className="editorial-pillar-chip">
                  <Heart size={15} aria-hidden="true" />
                  <span>Sugar-Free Actives</span>
                </div>
                <div className="editorial-pillar-chip">
                  <ShieldCheck size={15} aria-hidden="true" />
                  <span>FSSAI Licensed</span>
                </div>
              </div>
              <Link to="/about" className="editorial-story-link">
                Read Our Full Story <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </div>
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

      <section className="bundles-showcase-band" id="highValueBundles" aria-label="Curated Wellness Bundles">
        <div className="container">
          <div className="section-head bundles-showcase__head">
            <div>
              <p className="section-kicker">BETTER TOGETHER</p>
              <h2>High-Value Wellness Bundles</h2>
              <p className="bundles-showcase__sub">
                Curated daily stacks built from our core formulas—add a full routine in one click.
              </p>
            </div>
            <Link to="/shop?tab=bundles" className="text-link">
              View All Bundles →
            </Link>
          </div>

          <div className="bundles-showcase-grid">
            {activeBundles.map((bundle) => {
              const bundleSlug = bundle.slug || bundle.id
              const { resolvedItems, subtitle, displayPrice, bundleInStock } = resolveBundleProducts(
                bundle,
                contextProducts
              )
              const isAdded = addedBundleId === (bundle.id || bundleSlug)
              const bundleImg = bundle.image_url || bundle.image || '/images/banners/hero-product-collection.jpg'
              return (
                <article key={bundle.id || bundleSlug} className="bundle-card">
                  <div className="bundle-card__top">
                    <span className="bundle-card__badge">{bundle.badge || 'Curated Stack'}</span>
                  </div>
                  <Link
                    to={`/bundle/${bundleSlug}`}
                    className="bundle-card__media"
                    title={`View all ${resolvedItems.length} products in ${bundle.title}`}
                  >
                    <img
                      src={bundleImg}
                      alt={`${bundle.title} — ${subtitle || 'Protect Gummies Bundle'}`}
                      className="bundle-card__img"
                      loading="lazy"
                    />
                  </Link>
                  <div className="bundle-card__body">
                    <h3>
                      <Link to={`/bundle/${bundleSlug}`} className="bundle-card__title-link">
                        {bundle.title}
                      </Link>
                    </h3>
                    <p>{subtitle || bundle.description || 'Curated daily gummy stack'}</p>
                    <div className="bundle-card__footer">
                      <div className="bundle-card__price-col">
                        <span className="bundle-card__items-count">
                          {resolvedItems.length} full-size bottle{resolvedItems.length === 1 ? '' : 's'} ·{' '}
                          <Link to={`/bundle/${bundleSlug}`} className="bundle-card__view-link">
                            View items
                          </Link>
                        </span>
                        <strong className="bundle-card__price">₹{displayPrice.toLocaleString('en-IN')}</strong>
                      </div>
                      {activePhase.allowPurchase && addToCart && resolvedItems.length > 0 ? (
                        <button
                          type="button"
                          disabled={!bundleInStock}
                          className={`bundle-card__btn ${isAdded ? 'is-added' : ''}`}
                          style={{
                            opacity: !bundleInStock ? 0.55 : 1,
                            cursor: !bundleInStock ? 'not-allowed' : 'pointer',
                          }}
                          onClick={() => {
                            if (!bundleInStock) return
                            resolvedItems.forEach((it) => addToCart(it, 1))
                            setAddedBundleId(bundle.id || bundleSlug)
                            setTimeout(() => setAddedBundleId(''), 2000)
                          }}
                        >
                          {!bundleInStock ? 'Out of Stock' : isAdded ? 'Bundle Added ✓' : 'Add Bundle →'}
                        </button>
                      ) : (
                        <Link to={`/bundle/${bundleSlug}`} className="bundle-card__btn">
                          View Bundle →
                        </Link>
                      )}
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
        </div>
      </section>

      <section className="flavour-strip-band" id="flavourExplorer" aria-label="Explore by Flavour">
        <div className="container">
          <div className="flavour-strip__head">
            <h2>A Flavour for Every Kind of You.</h2>
            <p>Pick your favourite botanical flavour to filter the collection instantly.</p>
          </div>
          <div className="flavour-strip__grid">
            {FLAVOUR_EXPLORER_ITEMS.map((item) => (
              <Link
                key={item.flavour}
                to={`/shop?flavour=${encodeURIComponent(item.flavour)}`}
                className="flavour-pill-card"
              >
                <span className="flavour-pill-card__gem" style={{ backgroundColor: item.color }} aria-hidden="true" />
                <span className="flavour-pill-card__text">
                  <strong>{item.flavour}</strong>
                  <small>{item.product}</small>
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="stay-in-loop-band" aria-label="Newsletter signup">
        <div className="container">
          <div className="stay-in-loop-card">
            <div className="stay-in-loop-card__content">
              <h2>Stay in the Loop</h2>
              <p>Subscribe to our newsletter and be the first to know about new arrivals and wellness offers.</p>
              <form className="stay-in-loop-card__form" onSubmit={handleLoopSubmit}>
                <input
                  id="newsletterEmail"
                  name="email"
                  type="email"
                  autoComplete="email"
                  value={loopEmail}
                  onChange={(e) => setLoopEmail(e.target.value)}
                  placeholder="Enter your email address"
                  aria-label="Email address for updates"
                />
                <button type="submit">Subscribe</button>
              </form>
              {loopStatus && <p className="stay-in-loop-card__status">{loopStatus}</p>}
            </div>
            <div className="stay-in-loop-card__media" aria-hidden="true">
              <img src="/images/banners/hero-product-collection.jpg" alt="" loading="lazy" />
            </div>
          </div>
        </div>
      </section>

      <section className="cta-band">
        <div className="container cta-wrap">
          <h2>The Science of Health. The Joy of Taste.</h2>
          {activePhase.allowPurchase ? (
            <Link to="/shop" className="btn btn-gold">
              Shop Now
            </Link>
          ) : (
            <a href="#early-access" className="btn btn-gold">
              Join Early Access
            </a>
          )}
        </div>
      </section>
    </div>
  )
}
