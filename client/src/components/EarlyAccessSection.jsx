import React, { useEffect, useState } from 'react'
import { Clock, CheckCircle2, ShieldCheck, ArrowRight } from 'lucide-react'
import { useCampaign, LAUNCH_UNLOCK_ISO } from '../context/CampaignContext'

function computeCountdown(targetIso) {
  const diff = Math.max(0, Date.parse(targetIso) - Date.now())
  const days = Math.floor(diff / 86_400_000)
  const hours = Math.floor((diff % 86_400_000) / 3_600_000)
  const minutes = Math.floor((diff % 3_600_000) / 60_000)
  const seconds = Math.floor((diff % 60_000) / 1_000)
  return { diff, days, hours, minutes, seconds }
}

export default function EarlyAccessSection({
  compact = false,
  eyebrow = 'DEC 25 LAUNCH · EARLY ACCESS',
  title = 'Ordering Opens December 25',
  subtitle = 'Explore our full nutraceutical gummy lineup today. Register for Early Access below to unlock your exclusive launch discount the moment checkout opens on Dec 25.',
  source = 'home_early_access',
}) {
  const { verifyAndRegisterLead } = useCampaign()
  const [timeLeft, setTimeLeft] = useState(() => computeCountdown(LAUNCH_UNLOCK_ISO))
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [whatsapp, setWhatsapp] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [registeredLead, setRegisteredLead] = useState(null)

  useEffect(() => {
    const id = setInterval(() => {
      setTimeLeft(computeCountdown(LAUNCH_UNLOCK_ISO))
    }, 1000)
    return () => clearInterval(id)
  }, [])

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (busy) return
    setError('')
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
        setError(res?.error || 'Please check your name, email, and 10-digit WhatsApp number.')
        return
      }
      setRegisteredLead(res.lead || { name: name.trim(), email: email.trim() })
      setName('')
      setEmail('')
      setWhatsapp('')
    } catch (err) {
      setError(err?.message || 'Could not save your Early Access spot right now. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  const pad = (n) => String(n).padStart(2, '0')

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

              <div className="ea-countdown" aria-label="Countdown to December 25 launch">
                {[
                  { label: 'Days', val: pad(timeLeft.days) },
                  { label: 'Hours', val: pad(timeLeft.hours) },
                  { label: 'Mins', val: pad(timeLeft.minutes) },
                  { label: 'Secs', val: pad(timeLeft.seconds) },
                ].map((unit) => (
                  <div key={unit.label} className="ea-countdown__box">
                    <div className="ea-countdown__val">{unit.val}</div>
                    <div className="ea-countdown__label">{unit.label}</div>
                  </div>
                ))}
              </div>

              <div className="ea-trust-note">
                <ShieldCheck size={15} aria-hidden="true" style={{ flexShrink: 0 }} />
                <span>Priority launch access &amp; exclusive Early Access discount on Dec 25</span>
              </div>
            </div>

            <div className="ea-form-card">
              {registeredLead ? (
                <div role="status" className="ea-success">
                  <CheckCircle2 size={36} color="#34d399" style={{ marginBottom: '10px' }} />
                  <h3>You&apos;re on the Early Access List</h3>
                  <p>
                    Thank you, <strong>{registeredLead.name || 'Member'}</strong>! We&apos;ll notify you on email &amp; WhatsApp with your exclusive discount as soon as ordering opens on <strong>December 25</strong>.
                  </p>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="ea-form">
                  <div className="ea-form__head">
                    <h3>Reserve Early Access</h3>
                    <p>Get notified first when buying opens on Dec 25.</p>
                  </div>

                  {error && (
                    <div role="alert" className="ea-error">
                      {error}
                    </div>
                  )}

                  <input
                    type="text"
                    required
                    aria-label="Full Name"
                    placeholder="Full Name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="ea-input"
                  />
                  <input
                    type="email"
                    required
                    aria-label="Email Address"
                    placeholder="Email Address"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="ea-input"
                  />
                  <input
                    type="tel"
                    required
                    aria-label="WhatsApp Number"
                    placeholder="WhatsApp Number (10-digit mobile)"
                    value={whatsapp}
                    onChange={(e) => setWhatsapp(e.target.value)}
                    className="ea-input"
                  />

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
