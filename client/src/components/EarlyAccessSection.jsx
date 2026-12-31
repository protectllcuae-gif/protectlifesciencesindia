import React, { useState } from 'react'
import { Link } from 'react-router-dom'
import { Clock, CheckCircle2, ShieldCheck, ArrowRight, BellRing, Tag } from 'lucide-react'
import { useCampaign } from '../context/CampaignContext'
import { useToast } from '../context/ToastContext'

export default function EarlyAccessSection({
  compact = false,
  eyebrow = 'COMING SOON · EARLY ACCESS',
  title = 'Launching Soon — Join Early Access',
  subtitle = 'Explore our full nutraceutical gummy lineup today. Register for Early Access below to be notified the moment ordering opens — the first 200 Early Access customers get 20% OFF at launch.',
  source = 'home_early_access',
}) {
  const { verifyAndRegisterLead } = useCampaign()
  const { showToast } = useToast()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [whatsapp, setWhatsapp] = useState('')
  const [ageConsent, setAgeConsent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [registeredLead, setRegisteredLead] = useState(null)

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (busy) return
    setError('')
    if (!ageConsent) {
      const msg = 'Please confirm you are 18+ (or a parent/guardian) to join Early Access.'
      setError(msg)
      showToast(msg, 'warning')
      return
    }
    setBusy(true)
    try {
      const res = await verifyAndRegisterLead(
        {
          name: name.trim(),
          email: email.trim(),
          whatsapp: whatsapp.trim(),
        },
        source
      )
      if (!res?.valid) {
        const msg = res?.error || 'Please check your name, email, and 10-digit WhatsApp number.'
        setError(msg)
        showToast(msg, 'warning')
        return
      }
      const savedLead = res.lead || { name: name.trim(), email: email.trim() }
      setRegisteredLead(savedLead)
      if (!import.meta.env?.VITEST && res.welcomeToken) {
        fetch('/api/email/notify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            type: 'early_access_welcome',
            welcomeToken: res.welcomeToken,
            lead: { name: savedLead.name || name.trim(), email: savedLead.email || email.trim() },
          }),
        }).catch(() => {})
      }
      showToast('You are on the Early Access list! First 200 Early Access customers get 20% OFF at launch.', 'success')
      setName('')
      setEmail('')
      setWhatsapp('')
      setAgeConsent(false)
    } catch (err) {
      const msg = err?.message || 'Could not save your Early Access spot right now. Please try again.'
      setError(msg)
      showToast(msg, 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section
      id="early-access"
      aria-label="Early Access Registration"
      className={`ea-section ${compact ? 'ea-section--compact' : ''}`}
    >
      <div className={compact ? 'ea-compact-wrap' : 'container'}>
        <div className={`ea-card ${compact ? 'ea-card--compact' : ''}`}>
          <div className={`ea-grid ${compact ? 'ea-grid--compact' : ''}`}>
            <div className="ea-info">
              <div className="ea-badge">
                <Clock size={13} aria-hidden="true" style={{ flexShrink: 0 }} />
                <span>{eyebrow}</span>
              </div>

              <h2 className="ea-title">{title}</h2>

              <p className="ea-subtitle">{subtitle}</p>

              <div className="ea-perks" aria-label="Early Access Benefits">
                <div className="ea-perk-item">
                  <BellRing size={15} aria-hidden="true" style={{ flexShrink: 0, color: '#e8c872' }} />
                  <span>First-to-know WhatsApp &amp; Email alert when ordering opens</span>
                </div>
                <div className="ea-perk-item">
                  <Tag size={15} aria-hidden="true" style={{ flexShrink: 0, color: '#e8c872' }} />
                  <span><strong>20% OFF at launch</strong> for the first 200 Early Access customers</span>
                </div>
                <div className="ea-perk-item">
                  <ShieldCheck size={15} aria-hidden="true" style={{ flexShrink: 0, color: '#6ee7b7' }} />
                  <span>Priority dispatch on our inaugural India batch</span>
                </div>
              </div>
            </div>

            <div className="ea-form-card">
              {registeredLead ? (
                <div role="status" className="ea-success">
                  <CheckCircle2 size={36} color="#34d399" style={{ marginBottom: '10px' }} />
                  <h3>You&apos;re on the Early Access List</h3>
                  <p>
                    Thank you, <strong>{registeredLead.name || 'Member'}</strong>! We&apos;ll notify you on email &amp; WhatsApp as soon as ordering goes live — our first 200 Early Access customers unlock <strong>20% OFF</strong> at launch.
                  </p>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="ea-form">
                  <div className="ea-form__head">
                    <h3>Reserve Early Access</h3>
                    <p>Be the first to know when ordering opens.</p>
                  </div>

                  {error && (
                    <div role="alert" className="ea-error">
                      {error}
                    </div>
                  )}

                  <input
                    id="eaFullName"
                    name="name"
                    type="text"
                    required
                    autoComplete="name"
                    aria-label="Full Name"
                    placeholder="Full Name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="ea-input"
                  />
                  <input
                    id="eaEmail"
                    name="email"
                    type="email"
                    required
                    autoComplete="email"
                    aria-label="Email Address"
                    placeholder="Email Address"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="ea-input"
                  />
                  <input
                    id="eaWhatsApp"
                    name="whatsapp"
                    type="tel"
                    required
                    autoComplete="tel"
                    aria-label="WhatsApp Number"
                    placeholder="WhatsApp Number (10 digits)"
                    value={whatsapp}
                    onChange={(e) => setWhatsapp(e.target.value)}
                    className="ea-input"
                  />

                  <label className="ea-consent-check" htmlFor="eaAgeConsent">
                    <input
                      id="eaAgeConsent"
                      name="ageConsent"
                      type="checkbox"
                      checked={ageConsent}
                      onChange={(e) => {
                        setAgeConsent(e.target.checked)
                        if (error) setError('')
                      }}
                    />
                    <span>
                      I confirm I am <strong>18+</strong> (or parent/guardian) and agree to receive launch alerts under the{' '}
                      <Link to="/privacy-policy">Privacy Policy</Link>.
                    </span>
                  </label>

                  <button type="submit" disabled={busy} className="btn btn-gold ea-submit">
                    <span>{busy ? 'Registering...' : 'Join Early Access'}</span>
                    {!busy && <ArrowRight size={15} aria-hidden="true" />}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
