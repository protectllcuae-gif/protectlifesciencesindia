import React from 'react'
import { Link } from 'react-router-dom'
import { Phone, Mail, MessageCircle } from 'lucide-react'
import { useCampaign } from '../context/CampaignContext'

export default function Footer() {
  const { activePhase } = useCampaign()
  const rawNumber = import.meta.env.VITE_WHATSAPP_NUMBER || '917385060011'
  const cleanNumber = rawNumber.replace(/\D/g, '')
  const whatsappUrl = `https://wa.me/${cleanNumber}`

  return (
    <footer className="footer" role="contentinfo">
      <div className="footer__inner container">
        <div className="footer__brand">
          <Link to="/" className="footer__logo" aria-label="Protect Life Sciences home">
            <div className="footer__logo-img-wrap">
              <img
                src="/images/protect-logo.png"
                alt="Protect Life Sciences Logo"
              />
            </div>
          </Link>
          <p className="footer__tagline">Trusted Globally. Now in India.</p>
        </div>

        <div className="footer__col">
          <h4>Quick Links</h4>
          <Link to="/">Home</Link>
          <Link to="/shop">Shop</Link>
          <Link to="/about">About Us</Link>
          <Link to="/contact">Contact</Link>
        </div>

        <div className="footer__col">
          <h4>Customer &amp; Policies</h4>
          <Link to="/dashboard">My Account</Link>
          {activePhase.allowPurchase && <Link to="/cart">Cart</Link>}
          {activePhase.allowPurchase && <Link to="/checkout">Checkout</Link>}
          <Link to="/privacy-policy">Privacy Policy</Link>
          <Link to="/terms">Terms &amp; Conditions</Link>
          <Link to="/shipping-policy">Shipping Policy</Link>
          <Link to="/refund-policy">Cancellation &amp; Refunds</Link>
          <Link to="/cookie-policy">Cookie Policy</Link>
          <Link to="/data-deletion">Data Deletion Request</Link>
          <button
            type="button"
            className="footer__cookie-btn"
            onClick={() => window.dispatchEvent(new Event('pls:open-cookie-settings'))}
          >
            Cookie Settings
          </button>
        </div>

        <div className="footer__col">
          <h4>Contact &amp; Business</h4>
          <p className="footer__contact-row"><Phone size={13} aria-hidden="true" /> <span>+91 7385060011</span></p>
          <p className="footer__contact-row"><Mail size={13} aria-hidden="true" /> <span>sales@protectgummies.com</span></p>
          <p className="footer__biz-meta">Operated in India by <strong>AS MEDCONNECT</strong> (GSTIN: 27JGYPK6322L3ZE)</p>
          <p className="footer__biz-meta">Reg. Office: Flat C-1501, Elina Living, Mohammad Wadi, Pune 411060 · Dispatch: Shop 23, The Vue, NIBM Road, Pune 411048</p>
          <p className="footer__biz-meta">Grievance &amp; Privacy Officer: sales@protectgummies.com</p>
          <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className="footer__wa">
            <MessageCircle size={14} aria-hidden="true" />
            <span>WhatsApp Concierge</span>
          </a>
        </div>
      </div>
      <div className="footer__bottom">
        <p>&copy; {new Date().getFullYear()} Protect Life Sciences · Operated in India by AS MEDCONNECT. All rights reserved. Nutraceuticals are not intended to diagnose, treat, cure, or prevent any disease.</p>
      </div>
    </footer>
  )
}