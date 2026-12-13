import React from 'react'
import { useNavigate } from 'react-router-dom'
import { useCampaign } from '../context/CampaignContext'
import SEO from '../components/SEO'

const PHASE_DETAILS = {
  live: {
    storefrontChanges: ['Full catalog & pricing visible', 'Cart & Checkout active', 'Standard Dubai-to-India brand hero'],
    cta: 'Shop Now / Add to Cart',
  },
  curiosity: {
    storefrontChanges: [
      'Products & brand details hidden behind classified mystery silhouettes',
      'Hero transforms into a Dec 25 mystery countdown',
      'VIP Early Waitlist form captures high-intent leads',
    ],
    cta: 'Join Mystery Waitlist',
  },
  brand: {
    storefrontChanges: [
      'Protect Life Sciences story, Dubai origin & WHO-GMP/USFDA trust take center stage',
      '"Why Choose Us" & pharmaceutical quality pillars highlighted',
      'Products remain teased as "Formulations Unlocking Dec 14"',
    ],
    cta: 'Explore Brand Story & Get Notified',
  },
  products: {
    storefrontChanges: [
      'All gummy SKUs, flavors, ingredients & benefits revealed',
      'Prices hidden ("Launch Price Revealing Dec 20")',
      'Cart/Buy replaced by Wishlist / Notify Me to measure product demand',
    ],
    cta: 'Save to Wishlist / Notify Me',
  },
  intent: {
    storefrontChanges: [
      'Full ₹ pricing revealed ahead of the Dec 25 launch',
      'Early-Bird Registration banner unlocks 24h early access on Dec 25',
      'Pre-launch countdown builds urgency for Dec 25 checkout',
    ],
    cta: 'Register Early for 24h Early Access',
  },
  launch: {
    storefrontChanges: [
      '"WE ARE LIVE!" celebratory launch banner across Home & Shop',
      'Full Cart & Checkout unlocked immediately',
      'Direct Buy Now & Cart experience live on all products',
    ],
    cta: 'Add to Cart & Buy Now',
  },
  urgency: {
    storefrontChanges: [
      'High-urgency Dec 31 midnight countdown banner ("Offer Ends Soon")',
      'Urgency badges on product cards ("Launch Batch • Ends Dec 31")',
      'Aggressive purchase CTAs to close year-end buyers',
    ],
    cta: 'Claim Launch Offer Before Dec 31',
  },
  hero: {
    storefrontChanges: [
      'Best Sellers & Hero Product badges on top SKUs (Magnesium, Garcinia, Melatonin, Kids Multivitamin)',
      'New "Hero Products & Science Content" spotlight section on Home',
      'Content-led merchandising to sustain post-launch organic growth',
    ],
    cta: 'Explore Best Sellers & Guides',
  },
}

export default function LaunchDemo() {
  const { phases, phaseId, previewPhaseId, resetPreviewPhase, isLocalPreview, activePhase, registeredEmails, wishlistSlugs } = useCampaign()
  const navigate = useNavigate()

  const previewOnPage = (id, path) => {
    previewPhaseId(id)
    navigate(path)
  }

  return (
    <div style={{ background: '#faf7f0', minHeight: '100vh', paddingBottom: '80px' }}>
      <SEO
        title="Launch Campaign Review & Interactive Demo"
        description="Interactive 7-phase Dec 5 to Jan 4 launch campaign demo for Protect Life Sciences."
      />

      <section
        style={{
          background: 'linear-gradient(135deg, #080d18 0%, #163829 100%)',
          color: '#faf7f0',
          padding: '120px 24px 64px',
        }}
      >
        <div className="container" style={{ maxWidth: '1100px', margin: '0 auto' }}>
          <p style={{ color: '#e8c872', fontSize: '12px', fontWeight: 700, letterSpacing: '0.14em', textTransform: 'uppercase', marginBottom: '12px' }}>
            Client Campaign Review & Live Demo
          </p>
          <h1 style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: 'clamp(2rem, 4vw, 3.2rem)', marginBottom: '16px', lineHeight: 1.15, color: '#faf7f0' }}>
            Protect Life Sciences: Dec 5 – Jan 4 Phased Launch
          </h1>
          <p style={{ maxWidth: '720px', color: 'rgba(250, 247, 240, 0.82)', fontSize: '16px', lineHeight: 1.6 }}>
            Select any phase below to switch the live storefront into that campaign state, or click
            <strong> Preview Home / Shop</strong> to walk through the exact customer experience.
          </p>

          <div
            style={{
              marginTop: '24px',
              display: 'flex',
              flexWrap: 'wrap',
              gap: '12px',
              alignItems: 'center',
              background: 'rgba(255,255,255,0.06)',
              border: '1px solid rgba(232, 200, 114, 0.3)',
              borderRadius: '12px',
              padding: '14px 18px',
            }}
          >
            <span style={{ fontSize: '13px', color: '#e8c872', fontWeight: 700 }}>
              Active Demo Mode: {activePhase.label} ({activePhase.dates})
            </span>
            <span style={{ fontSize: '13px', color: 'rgba(250,247,240,0.75)' }}>
              • Demo Signups: <strong>{registeredEmails.length}</strong> • Wishlisted SKUs: <strong>{wishlistSlugs.length}</strong>
            </span>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', flex: '1 1 100%', maxWidth: '100%', justifyContent: 'flex-start' }}>
              <button
                type="button"
                onClick={() => navigate('/')}
                className="btn btn-gold"
                style={{ padding: '10px 14px', fontSize: '11.5px', maxWidth: '100%', whiteSpace: 'normal', textAlign: 'center' }}
              >
                Open Home in This Phase →
              </button>
              <button
                type="button"
                onClick={() => navigate('/shop')}
                className="btn btn-outline-dark"
                style={{ padding: '10px 14px', fontSize: '11.5px', maxWidth: '100%', color: '#faf7f0', borderColor: 'rgba(255,255,255,0.3)' }}
              >
                Open Shop →
              </button>
              {isLocalPreview && (
                <button
                  type="button"
                  onClick={resetPreviewPhase}
                  className="btn btn-outline-dark"
                  style={{ padding: '10px 14px', fontSize: '11.5px', maxWidth: '100%', color: '#e8c872', borderColor: 'rgba(232, 200, 114, 0.45)' }}
                >
                  Reset to Live Storefront
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      <section className="container" style={{ maxWidth: '1100px', margin: '32px auto 0', padding: '0 16px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 300px), 1fr))', gap: '18px' }}>
          {phases.map((phase) => {
            const isSelected = phase.id === phaseId
            const details = PHASE_DETAILS[phase.id]
            return (
              <article
                key={phase.id}
                style={{
                  background: '#ffffff',
                  borderRadius: '16px',
                  padding: '22px',
                  border: isSelected ? '2px solid #c9a84c' : '1px solid rgba(26,26,26,0.1)',
                  boxShadow: isSelected ? '0 16px 36px rgba(201, 168, 76, 0.18)' : '0 6px 20px rgba(10, 14, 26, 0.05)',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                }}
              >
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                    <span
                      style={{
                        fontSize: '11px',
                        fontWeight: 700,
                        letterSpacing: '0.06em',
                        textTransform: 'uppercase',
                        padding: '4px 10px',
                        borderRadius: '999px',
                        background: isSelected ? '#163829' : '#faf3e0',
                        color: isSelected ? '#e8c872' : '#8a6d1b',
                      }}
                    >
                      {phase.dates}
                    </span>
                    {isSelected && (
                      <span style={{ fontSize: '11px', fontWeight: 700, color: '#2d6a4f' }}>● ACTIVE</span>
                    )}
                  </div>

                  <h2 style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: '24px', marginBottom: '8px', color: '#111111' }}>
                    {phase.label}
                  </h2>
                  <p style={{ fontSize: '13.5px', color: '#5a6068', lineHeight: 1.5, marginBottom: '14px' }}>
                    {phase.goal}
                  </p>

                  <div style={{ fontSize: '12px', fontWeight: 700, color: '#163829', marginBottom: '6px' }}>
                    Storefront Behavior:
                  </div>
                  <ul style={{ paddingLeft: '18px', margin: '0 0 14px', fontSize: '13px', color: '#2b3036', lineHeight: 1.55 }}>
                    {details.storefrontChanges.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                  <div style={{ fontSize: '12px', color: '#5a6068', marginBottom: '16px' }}>
                    <strong>Primary CTA:</strong> {details.cta}
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={() => previewPhaseId(phase.id)}
                    style={{
                      flex: 1,
                      padding: '9px 12px',
                      borderRadius: '8px',
                      border: 'none',
                      background: isSelected ? '#163829' : '#c9a84c',
                      color: isSelected ? '#e8c872' : '#080d18',
                      fontWeight: 700,
                      fontSize: '12px',
                      cursor: 'pointer',
                    }}
                  >
                    {isSelected ? 'Selected' : 'Activate Phase'}
                  </button>
                  <button
                    type="button"
                    onClick={() => previewOnPage(phase.id, '/')}
                    style={{
                      padding: '9px 12px',
                      borderRadius: '8px',
                      border: '1px solid rgba(22, 56, 41, 0.25)',
                      background: '#fff',
                      color: '#163829',
                      fontWeight: 600,
                      fontSize: '12px',
                      cursor: 'pointer',
                    }}
                  >
                    Home
                  </button>
                  <button
                    type="button"
                    onClick={() => previewOnPage(phase.id, '/shop')}
                    style={{
                      padding: '9px 12px',
                      borderRadius: '8px',
                      border: '1px solid rgba(22, 56, 41, 0.25)',
                      background: '#fff',
                      color: '#163829',
                      fontWeight: 600,
                      fontSize: '12px',
                      cursor: 'pointer',
                    }}
                  >
                    Shop
                  </button>
                </div>
              </article>
            )
          })}
        </div>
      </section>
    </div>
  )
}
