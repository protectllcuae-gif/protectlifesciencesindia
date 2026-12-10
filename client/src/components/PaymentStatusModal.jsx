import React, { useEffect } from 'react'
import { AlertTriangle, ShieldAlert, CheckCircle2, RefreshCw, MessageCircle, X, ShoppingBag } from 'lucide-react'

export default function PaymentStatusModal({
  modal,
  loading,
  onClose,
  onRetryPayment,
  onRetryRecoverySave,
  onSwitchToCod,
}) {
  useEffect(() => {
    if (!modal) return
    const handleKey = (e) => {
      if (e.key === 'Escape' && modal.severity !== 'recovery') {
        onClose?.()
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [modal, onClose])

  if (!modal) return null

  const Icon =
    modal.severity === 'recovery'
      ? CheckCircle2
      : modal.severity === 'warning'
      ? AlertTriangle
      : ShieldAlert

  return (
    <div
      className="vip-modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && modal.severity !== 'recovery') {
          onClose?.()
        }
      }}
    >
      <div
        className={`vip-modal-card payment-modal-card payment-modal-card--${modal.severity || 'error'}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="paymentStatusModalTitle"
      >
        <button
          type="button"
          className="vip-modal-close"
          onClick={onClose}
          aria-label="Close payment status dialog"
        >
          <X size={16} />
        </button>

        <div className="vip-modal-badge">{modal.badge || 'PAYMENT STATUS'}</div>

        <div className={`payment-modal-icon payment-modal-icon--${modal.severity || 'error'}`}>
          <Icon size={28} />
        </div>

        <h2 className="vip-modal-title" id="paymentStatusModalTitle">
          {modal.title}
        </h2>

        <p className="vip-modal-desc">{modal.message}</p>

        {modal.hint && (
          <div className="payment-modal-hint">
            <strong>What you can do:</strong> {modal.hint}
          </div>
        )}

        {(modal.paymentId || modal.razorpayOrderId) && (
          <div className="vip-modal-details">
            {modal.paymentId && (
              <div className="vip-modal-detail-row">
                <span className="vip-modal-detail-label">Payment ID</span>
                <code>{modal.paymentId}</code>
              </div>
            )}
            {modal.razorpayOrderId && (
              <div className="vip-modal-detail-row">
                <span className="vip-modal-detail-label">Razorpay Order ID</span>
                <code>{modal.razorpayOrderId}</code>
              </div>
            )}
          </div>
        )}

        <div className="payment-modal-actions">
          {modal.canSaveRecovery && (
            <button
              type="button"
              className="btn btn-gold payment-modal-btn"
              disabled={loading}
              onClick={onRetryRecoverySave}
            >
              <RefreshCw size={15} />
              {loading ? 'Saving Order...' : 'Retry Saving Order (No Charge)'}
            </button>
          )}

          {modal.canRetry && (
            <button
              type="button"
              className="btn btn-gold payment-modal-btn"
              disabled={loading}
              onClick={onRetryPayment}
            >
              <RefreshCw size={15} />
              Try Online Payment Again
            </button>
          )}

          {modal.canSwitchCod && (
            <button
              type="button"
              className="payment-modal-btn payment-modal-btn--secondary"
              disabled={loading}
              onClick={onSwitchToCod}
            >
              <ShoppingBag size={15} />
              Switch to Cash on Delivery / WhatsApp
            </button>
          )}

          {modal.whatsappSupportUrl && (
            <a
              href={modal.whatsappSupportUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="payment-modal-btn payment-modal-btn--whatsapp"
            >
              <MessageCircle size={15} />
              {modal.severity === 'recovery' ? 'Send Receipt on WhatsApp' : 'Contact Support on WhatsApp'}
            </a>
          )}
        </div>
      </div>
    </div>
  )
}
