import React, { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Copy, Check, Sparkles, Lock, Flame, Award } from 'lucide-react'
import { useCampaign } from '../context/CampaignContext'

const MYSTERY_HINTS = [
  'Hint #1: Formulated in Dubai with 100% pharmaceutical-grade purity.',
  'Hint #2: Zero added sugar · Delicious natural fruit & botanical extracts.',
  'Hint #3: 30 daily wellness rituals per jar — unveiling Dec 14.',
]

function useCountdown(targetDate) {
  const [timeLeft, setTimeLeft] = useState(null)

  useEffect(() => {
    if (!targetDate) {
      setTimeLeft(null)
      return
    }
    const update = () => {
      const diff = new Date(targetDate).getTime() - Date.now()
      if (diff <= 0) {
        setTimeLeft({ days: 0, hours: 0, minutes: 0, seconds: 0 })
        return
      }
      setTimeLeft({
        days: Math.floor(diff / (1000 * 60 * 60 * 24)),
        hours: Math.floor((diff / (1000 * 60 * 60)) % 24),
        minutes: Math.floor((diff / (1000 * 60)) % 60),
        seconds: Math.floor((diff / 1000) % 60),
      })
    }
    update()
    const timer = setInterval(update, 1000)
    return () => clearInterval(timer)
  }, [targetDate])

  return timeLeft
}

export default function CampaignBanner({ compact = false }) {
  const { activePhase, isDemoActive, registerEmail, registeredEmails } = useCampaign()
  const [email, setEmail] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const [copiedCode, setCopiedCode] = useState(false)
  const [hintIndex, setHintIndex] = useState(0)
  const [hintRevealed, setHintRevealed] = useState(false)

  const countdown = useCountdown(activePhase.targetDate)

  if (!isDemoActive) return null

  const handleSubmit = (e) => {
    e.preventDefault()
    if (registerEmail(email)) {
      setSubmitted(true)
      setEmail('')
    }
  }

  const handleCopyCoupon = () => {
    navigator.clipboard?.writeText('LAUNCH25')
    setCopiedCode(true)
    setTimeout(() => setCopiedCode(false), 2200)
  }

  const showEmailForm =
    activePhase.showMysteryTeaser ||
    activePhase.showBrandFocus ||
    activePhase.showEarlyRegistration

  const showCouponPill =
    activePhase.showEarlyRegistration || activePhase.showLaunchLive || activePhase.showUrgency

  return (
    <motion.section
      key={activePhase.id}
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: 'easeOut' }}
      aria-label="Campaign Phase Banner"
      style={{
        background: activePhase.showUrgency
          ? 'linear-gradient(120deg, #450a0a 0%, #991b1b 50%, #7f1d1d 100%)'
          : activePhase.showLaunchLive
          ? 'linear-gradient(120deg, #061c14 0%, #163829 55%, #2d6a4f 100%)'
          : 'linear-gradient(135deg, #080d18 0%, #10251c 60%, #163829 100%)',
        color: '#faf7f0',
        padding: compact ? '22px 24px' : '32px 24px',
        borderBottom: '1px solid rgba(232, 200, 114, 0.4)',
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      <div
        className="container"
        style={{
          maxWidth: '1160px',
          margin: '0 auto',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '22px',
          position: 'relative',
          zIndex: 2,
        }}
      >
        <div style={{ maxWidth: '620px', flex: '1 1 320px' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                fontSize: '11px',
                fontWeight: 700,
                letterSpacing: '0.1em',
                textTransform: 'uppercase',
                padding: '4px 12px',
                borderRadius: '999px',
                background: 'rgba(232, 200, 114, 0.14)',
                border: '1px solid rgba(232, 200, 114, 0.45)',
                color: activePhase.showUrgency ? '#fef08a' : '#e8c872',
              }}
            >
              {activePhase.showUrgency ? <Flame size={12} /> : activePhase.hideProducts ? <Lock size={12} /> : activePhase.showHeroContent ? <Award size={12} /> : <Sparkles size={12} />}
              {activePhase.badge}
            </span>
          </div>

          <h2
            style={{
              fontFamily: "'Cormorant Garamond', serif",
              fontSize: compact ? '26px' : '34px',
              margin: '0 0 8px',
              color: '#ffffff',
              lineHeight: 1.15,
            }}
          >
            {activePhase.id === 'curiosity' && 'Something Pure Is Arriving Dec 25. Products Under Wraps.'}
            {activePhase.id === 'brand' && 'Meet Protect Life Sciences — Born in Dubai, Trusted Globally.'}
            {activePhase.id === 'products' && 'The Formulations Are Revealed. Launch Pricing Unlocks Dec 20.'}
            {activePhase.id === 'intent' && 'Early-Bird Launch Offer: 25% OFF — Lock Your VIP Access Now'}
            {activePhase.id === 'launch' && '🎉 We Are Live! Official India Launch — Shop Now'}
            {activePhase.id === 'urgency' && '⏳ Final Hours: Launch Offer Ends Dec 31 Midnight!'}
            {activePhase.id === 'hero' && '★ Best Sellers & Science Guides — Discover Our Hero Formulations'}
          </h2>

          <p style={{ margin: '0 0 14px', fontSize: '14px', color: 'rgba(250, 247, 240, 0.85)', lineHeight: 1.55 }}>
            {activePhase.goal}
          </p>

          {/* Interactive Mystery Clue in Phases 1 & 2 */}
          {activePhase.hideProducts && (
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '10px' }}>
              <button
                type="button"
                onClick={() => {
                  setHintRevealed(true)
                  setHintIndex((prev) => (hintRevealed ? (prev + 1) % MYSTERY_HINTS.length : 0))
                }}
                style={{
                  padding: '7px 14px',
                  borderRadius: '999px',
                  border: '1px solid rgba(232, 200, 114, 0.55)',
                  background: 'rgba(232, 200, 114, 0.15)',
                  color: '#e8c872',
                  fontSize: '12px',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {hintRevealed ? 'Next Secret Clue →' : '✨ Tap to Peek a Clue'}
              </button>
              {hintRevealed && (
                <span style={{ fontSize: '12.5px', color: '#fef3c7', fontStyle: 'italic' }}>
                  {MYSTERY_HINTS[hintIndex]}
                </span>
              )}
            </div>
          )}

          {/* Interactive Copyable Coupon Pill in Phases 4, 5, 6 */}
          {showCouponPill && (
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={handleCopyCoupon}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '8px 16px',
                  borderRadius: '10px',
                  border: '1px dashed #e8c872',
                  background: 'rgba(201, 168, 76, 0.16)',
                  color: '#fef3c7',
                  fontSize: '13px',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                <span>CODE: LAUNCH25 (25% OFF)</span>
                {copiedCode ? <Check size={14} color="#86efac" /> : <Copy size={14} />}
                {copiedCode && <span style={{ color: '#86efac', fontSize: '11px' }}>Copied!</span>}
              </button>
            </div>
          )}
        </div>

        {/* Right Side: Live Countdown + Lead Form / CTA */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', alignItems: 'flex-start', flex: '1 1 280px', maxWidth: '100%' }}>
          {countdown && (
            <div style={{ width: '100%' }}>
              <div style={{ fontSize: '10.5px', textTransform: 'uppercase', letterSpacing: '0.1em', color: '#e8c872', fontWeight: 700, marginBottom: '6px' }}>
                {activePhase.countdownLabel}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '8px', maxWidth: '280px' }}>
                {[
                  { label: 'Days', val: countdown.days },
                  { label: 'Hrs', val: countdown.hours },
                  { label: 'Min', val: countdown.minutes },
                  { label: 'Sec', val: countdown.seconds },
                ].map((unit) => (
                  <div
                    key={unit.label}
                    style={{
                      padding: '8px 4px',
                      borderRadius: '10px',
                      background: 'rgba(255,255,255,0.08)',
                      border: '1px solid rgba(232, 200, 114, 0.3)',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ fontSize: '18px', fontWeight: 700, color: '#fff', lineHeight: 1 }}>
                      {String(unit.val).padStart(2, '0')}
                    </div>
                    <div style={{ fontSize: '9.5px', color: '#e8c872', textTransform: 'uppercase', marginTop: '3px' }}>
                      {unit.label}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {showEmailForm ? (
            <form onSubmit={handleSubmit} style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center', width: '100%' }}>
              <input
                type="email"
                required
                placeholder={
                  activePhase.showEarlyRegistration
                    ? 'Enter email for 24h early access...'
                    : 'Enter email for VIP reveal...'
                }
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                style={{
                  padding: '10px 14px',
                  borderRadius: '8px',
                  border: '1px solid rgba(232, 200, 114, 0.45)',
                  background: 'rgba(255,255,255,0.1)',
                  color: '#fff',
                  fontSize: '14px',
                  flex: '1 1 200px',
                  minWidth: 0,
                  minHeight: '44px',
                }}
              />
              <button
                type="submit"
                style={{
                  padding: '10px 18px',
                  borderRadius: '8px',
                  border: 'none',
                  background: '#c9a84c',
                  color: '#080d18',
                  fontWeight: 700,
                  fontSize: '13px',
                  cursor: 'pointer',
                }}
              >
                {activePhase.showEarlyRegistration ? 'Register Early' : 'Notify Me'}
              </button>
              {submitted && (
                <span style={{ fontSize: '12px', color: '#86efac', width: '100%' }}>
                  ✓ Registered! ({registeredEmails.length} VIPs in list)
                </span>
              )}
            </form>
          ) : (
            <Link
              to="/shop"
              className="btn btn-gold"
              style={{ padding: '11px 22px', fontSize: '12px' }}
            >
              {activePhase.showWishlistOnly ? 'Explore & Save Wishlist →' : 'Shop Launch Catalog →'}
            </Link>
          )}
        </div>
      </div>
    </motion.section>
  )
}
