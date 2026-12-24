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
  eyebrow = 'DECEMBER 25 LAUNCH · EARLY ACCESS',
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
      style={{
        padding: compact ? '28px 0' : '56px 0',
        background: compact
          ? 'transparent'
          : 'linear-gradient(180deg, #071e15 0%, #0b2b1e 50%, #071e15 100%)',
      }}
    >
      <div className={compact ? '' : 'container'}>
        <div
          style={{
            background: 'linear-gradient(145deg, #0b2a1e 0%, #061912 100%)',
            border: '1px solid rgba(201, 168, 76, 0.36)',
            borderRadius: '20px',
            padding: compact ? '28px 22px' : '38px 34px',
            color: '#f5f2e9',
            boxShadow: '0 24px 60px rgba(0, 0, 0, 0.28)',
            maxWidth: compact ? '760px' : '100%',
            marginInline: 'auto',
          }}
        >
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: compact ? '1fr' : 'repeat(auto-fit, minmax(300px, 1fr))',
              gap: '28px',
              alignItems: 'center',
            }}
          >
            <div>
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '7px',
                  fontSize: '11px',
                  fontWeight: 700,
                  letterSpacing: '0.14em',
                  textTransform: 'uppercase',
                  color: '#e8c872',
                  padding: '5px 12px',
                  borderRadius: '999px',
                  background: 'rgba(201, 168, 76, 0.12)',
                  border: '1px solid rgba(201, 168, 76, 0.3)',
                  marginBottom: '14px',
                }}
              >
                <Clock size={13} aria-hidden="true" />
                <span>{eyebrow}</span>
              </div>

              <h2
                style={{
                  margin: 0,
                  fontSize: compact ? 'clamp(24px, 4vw, 32px)' : 'clamp(26px, 3.4vw, 38px)',
                  lineHeight: 1.15,
                  color: '#ffffff',
                  fontFamily: 'var(--font-serif, Georgia, serif)',
                  fontWeight: 600,
                }}
              >
                {title}
              </h2>

              <p
                style={{
                  marginTop: '12px',
                  marginBottom: '20px',
                  fontSize: '14.5px',
                  lineHeight: 1.6,
                  color: 'rgba(245, 242, 233, 0.82)',
                  maxWidth: '540px',
                }}
              >
                {subtitle}
              </p>

              <div
                aria-label="Countdown to December 25 launch"
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: '10px',
                  marginBottom: '16px',
                }}
              >
                {[
                  { label: 'Days', val: pad(timeLeft.days) },
                  { label: 'Hours', val: pad(timeLeft.hours) },
                  { label: 'Mins', val: pad(timeLeft.minutes) },
                  { label: 'Secs', val: pad(timeLeft.seconds) },
                ].map((unit) => (
                  <div
                    key={unit.label}
                    style={{
                      minWidth: '68px',
                      padding: '10px 12px',
                      borderRadius: '12px',
                      background: 'rgba(255, 255, 255, 0.05)',
                      border: '1px solid rgba(201, 168, 76, 0.28)',
                      textAlign: 'center',
                    }}
                  >
                    <div
                      style={{
                        fontSize: '22px',
                        fontWeight: 700,
                        color: '#e8c872',
                        lineHeight: 1.1,
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {unit.val}
                    </div>
                    <div
                      style={{
                        fontSize: '10px',
                        letterSpacing: '0.1em',
                        textTransform: 'uppercase',
                        color: 'rgba(245, 242, 233, 0.65)',
                        marginTop: '4px',
                      }}
                    >
                      {unit.label}
                    </div>
                  </div>
                ))}
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  fontSize: '12.5px',
                  color: '#a7f3d0',
                }}
              >
                <ShieldCheck size={15} aria-hidden="true" />
                <span>Priority launch access &amp; exclusive Early Access discount on Dec 25</span>
              </div>
            </div>

            <div
              style={{
                background: 'rgba(4, 18, 13, 0.72)',
                border: '1px solid rgba(16, 185, 129, 0.25)',
                borderRadius: '16px',
                padding: '22px 20px',
              }}
            >
              {registeredLead ? (
                <div role="status" style={{ textAlign: 'center', padding: '14px 8px' }}>
                  <CheckCircle2 size={36} color="#34d399" style={{ marginBottom: '10px' }} />
                  <h3 style={{ margin: 0, color: '#ffffff', fontSize: '20px' }}>
                    You&apos;re on the Early Access List
                  </h3>
                  <p style={{ marginTop: '10px', color: 'rgba(245,242,233,0.82)', fontSize: '13.5px', lineHeight: 1.55 }}>
                    Thank you, <strong>{registeredLead.name || 'Member'}</strong>! We&apos;ll notify you on email &amp; WhatsApp with your exclusive discount as soon as ordering opens on <strong>December 25</strong>.
                  </p>
                </div>
              ) : (
                <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <div>
                    <h3 style={{ margin: 0, fontSize: '17px', color: '#ffffff', fontWeight: 600 }}>
                      Reserve Early Access
                    </h3>
                    <p style={{ margin: '4px 0 0', fontSize: '12.5px', color: 'rgba(245,242,233,0.7)' }}>
                      Get notified first when buying opens on Dec 25.
                    </p>
                  </div>

                  {error && (
                    <div
                      role="alert"
                      style={{
                        padding: '9px 12px',
                        borderRadius: '8px',
                        background: 'rgba(220, 38, 38, 0.16)',
                        border: '1px solid rgba(248, 113, 113, 0.45)',
                        color: '#fecaca',
                        fontSize: '12.5px',
                      }}
                    >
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
                    style={{
                      width: '100%',
                      padding: '11px 13px',
                      borderRadius: '10px',
                      border: '1px solid rgba(255,255,255,0.18)',
                      background: 'rgba(255,255,255,0.06)',
                      color: '#ffffff',
                      fontSize: '14px',
                    }}
                  />
                  <input
                    type="email"
                    required
                    aria-label="Email Address"
                    placeholder="Email Address"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '11px 13px',
                      borderRadius: '10px',
                      border: '1px solid rgba(255,255,255,0.18)',
                      background: 'rgba(255,255,255,0.06)',
                      color: '#ffffff',
                      fontSize: '14px',
                    }}
                  />
                  <input
                    type="tel"
                    required
                    aria-label="WhatsApp Number"
                    placeholder="WhatsApp Number (10-digit Indian mobile)"
                    value={whatsapp}
                    onChange={(e) => setWhatsapp(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '11px 13px',
                      borderRadius: '10px',
                      border: '1px solid rgba(255,255,255,0.18)',
                      background: 'rgba(255,255,255,0.06)',
                      color: '#ffffff',
                      fontSize: '14px',
                    }}
                  />

                  <button
                    type="submit"
                    disabled={busy}
                    className="btn btn-gold"
                    style={{
                      width: '100%',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '8px',
                      padding: '13px 18px',
                      fontWeight: 700,
                    }}
                  >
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
