import React from 'react'
import { Link } from 'react-router-dom'
import { Sparkles } from 'lucide-react'

const MARQUEE_ITEMS = [
  'EARLY ACCESS OFFER: 20% OFF FOR FIRST 200 CUSTOMERS',
  'EXCLUSIVE LAUNCH CODE: EARLY20',
  'LIMITED TO FIRST 200 EARLY ACCESS MEMBERS',
  'PRIORITY DISPATCH ON OUR INAUGURAL INDIA BATCH',
]

export default function EarlyAccessMarquee({ to = '/#early-access' }) {
  return (
    <div className="ea-marquee-bar" role="region" aria-label="Early Access 20% Off Offer">
      <Link to={to} className="ea-marquee-bar__link">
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
      </Link>
    </div>
  )
}
