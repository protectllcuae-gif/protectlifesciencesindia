import React, { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { CheckCircle2, MessageCircle, Mail, User, Sparkles, X } from 'lucide-react'

/**
 * Luxury VIP Early Access confirmation dialog shown right after a visitor
 * submits their Name, WhatsApp number, and Email.
 */
export default function WaitlistConfirmModal({ lead, onClose }) {
  useEffect(() => {
    if (!lead) return undefined
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [lead, onClose])

  if (!lead) return null

  const firstName = (lead.name || '').trim().split(/\s+/)[0] || 'VIP Member'
  const rawNumber = import.meta.env.VITE_WHATSAPP_NUMBER || '917385060011'
  const cleanNumber = rawNumber.replace(/\D/g, '')
  const greetingText = `Hi Protect Gummies! I just registered for the Dec 25 India Launch Early Access.\nName: ${lead.name || 'VIP Member'}\nWhatsApp: ${lead.whatsapp || '-'}\nEmail: ${lead.email}`
  const whatsappHref = `https://wa.me/${cleanNumber}?text=${encodeURIComponent(greetingText)}`

  const modalTree = (
    <div
      className="vip-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="vipConfirmTitle"
      onClick={onClose}
    >
      <div className="vip-modal-card" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          className="vip-modal-close"
          onClick={onClose}
          aria-label="Close confirmation dialog"
        >
          <X size={18} />
        </button>

        <div className="vip-modal-badge">
          <Sparkles size={13} />
          <span>VIP EARLY ACCESS CONFIRMED</span>
        </div>

        <div className="vip-modal-check">
          <CheckCircle2 size={36} strokeWidth={2} />
        </div>

        <h2 id="vipConfirmTitle" className="vip-modal-title">
          Welcome to the Inner Circle, <span>{firstName}</span>!
        </h2>

        <p className="vip-modal-desc">
          Your spot for the <strong>Protect Gummies India Launch (25.12.2026)</strong> is confirmed. We&apos;ll notify you first on WhatsApp and email when early access opens.
        </p>

        <div className="vip-modal-details">
          {lead.name && (
            <div className="vip-modal-detail-row">
              <span className="vip-modal-detail-label">
                <User size={15} />
                <span>Name</span>
              </span>
              <strong>{lead.name}</strong>
            </div>
          )}
          {lead.whatsapp && (
            <div className="vip-modal-detail-row">
              <span className="vip-modal-detail-label">
                <MessageCircle size={15} />
                <span>WhatsApp</span>
              </span>
              <strong className="vip-modal-detail-nowrap">{lead.whatsapp}</strong>
            </div>
          )}
          <div className="vip-modal-detail-row">
            <span className="vip-modal-detail-label">
              <Mail size={15} />
              <span>Email</span>
            </span>
            <strong>{lead.email}</strong>
          </div>
        </div>

        <div className="vip-modal-actions">
          <a
            href={whatsappHref}
            target="_blank"
            rel="noopener noreferrer"
            className="vip-modal-wa-btn"
          >
            <MessageCircle size={16} />
            <span>Get Instant WhatsApp Alerts</span>
          </a>
          <Link to="/shop" className="vip-modal-explore-btn" onClick={onClose}>
            Explore Formulations →
          </Link>
        </div>
      </div>
    </div>
  )

  return typeof document !== 'undefined' ? createPortal(modalTree, document.body) : modalTree
}
