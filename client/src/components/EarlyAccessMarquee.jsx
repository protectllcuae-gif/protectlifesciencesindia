import React from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Sparkles } from 'lucide-react'
import { useCampaign } from '../context/CampaignContext'
import { useToast } from '../context/ToastContext'

const MARQUEE_ITEMS = [
  'EARLY ACCESS OFFER: 20% OFF FOR FIRST 200 CUSTOMERS',
  'EXCLUSIVE CODE: EARLY20',
  'LIMITED TO FIRST 200 EARLY ACCESS MEMBERS',
  'PRIORITY DISPATCH ON OUR INAUGURAL INDIA BATCH',
]

export default function EarlyAccessMarquee() {
  const { activePhase } = useCampaign()
  const { showToast } = useToast()
  const navigate = useNavigate()
  const location = useLocation()

  const isEarlyAccessOpen = !activePhase.allowPurchase || activePhase.showEarlyRegistration
  const targetHref = isEarlyAccessOpen ? '/#early-access' : '/shop'

  const handleClick = (e) => {
    e.preventDefault()

    if (isEarlyAccessOpen) {
      if (location.pathname === '/') {
        const el = document.getElementById('early-access')
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' })
          return
        }
      }
      navigate('/#early-access')
      return
    }

    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText('EARLY20').catch(() => {})
    }
    showToast('Code EARLY20 copied! Apply at checkout for 20% OFF (first 200 customers).', 'success')

    if (location.pathname !== '/shop') {
      navigate('/shop')
    }
  }

  return (
    <div className="ea-marquee-bar" role="region" aria-label="Early Access 20% Off Offer">
      <a href={targetHref} onClick={handleClick} className="ea-marquee-bar__link">
        <div className="ea-marquee-bar__track">
          <div className="ea-marquee-bar__group">
            {MARQUEE_ITEMS.map((item, idx) => (
              <span key={`a-${idx}`} className="ea-marquee-bar__item">
                <Sparkles size={13} aria-hidden="true" className="ea-marquee-bar__icon" />
                <span>{item}</span>
              </span>
            ))}
          </div>
          <div className="ea-marquee-bar__group" aria-hidden="true">
            {MARQUEE_ITEMS.map((item, idx) => (
              <span key={`b-${idx}`} className="ea-marquee-bar__item">
                <Sparkles size={13} aria-hidden="true" className="ea-marquee-bar__icon" />
                <span>{item}</span>
              </span>
            ))}
          </div>
        </div>
      </a>
    </div>
  )
}
