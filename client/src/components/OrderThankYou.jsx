import React, { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import QRCode from 'qrcode'
import { CheckCircle2, QrCode, Star, ExternalLink, ShoppingBag, Package } from 'lucide-react'
import SEO from './SEO'

export default function OrderThankYou({
  orderInfo,
  customerName = '',
  customerEmail = '',
  total = null,
  whatsappLink = '',
}) {
  const [configuredReviewUrl, setConfiguredReviewUrl] = useState(
    () => (import.meta.env.VITE_REVIEW_URL || '').trim()
  )
  const [qrDataUri, setQrDataUri] = useState('')

  useEffect(() => {
    let active = true
    Promise.all([import('../firebase'), import('firebase/firestore')])
      .then(([{ db }, { doc, getDoc }]) => {
        if (typeof doc !== 'function' || typeof getDoc !== 'function') return null
        return getDoc(doc(db, 'settings', 'reviews'))
      })
      .then((snap) => {
        if (!active || !snap?.exists?.()) return
        const remoteUrl = String(snap.data()?.reviewUrl || '').trim()
        if (remoteUrl) setConfiguredReviewUrl(remoteUrl)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [])

  const internalReviewPath = useMemo(() => {
    const params = new URLSearchParams()
    if (orderInfo?.orderId) params.set('order', orderInfo.orderId)
    if (customerName) params.set('name', customerName)
    if (customerEmail) params.set('email', customerEmail)
    if (orderInfo?.primaryProduct) params.set('product', orderInfo.primaryProduct)
    const qs = params.toString()
    return qs ? `/review?${qs}` : '/review'
  }, [orderInfo?.orderId, orderInfo?.primaryProduct, customerName, customerEmail])

  const reviewTargetUrl = useMemo(() => {
    if (configuredReviewUrl) return configuredReviewUrl
    const origin = typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://www.protectgummies.com'
    return `${origin}${internalReviewPath}`
  }, [configuredReviewUrl, internalReviewPath])

  const isExternalReviewUrl = /^https?:\/\//i.test(configuredReviewUrl)

  useEffect(() => {
    let active = true
    QRCode.toString(reviewTargetUrl, {
      type: 'svg',
      margin: 2,
      width: 200,
      errorCorrectionLevel: 'H',
      color: { dark: '#163829', light: '#ffffff' },
    })
      .then((svg) => {
        if (!active) return
        setQrDataUri(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`)
      })
      .catch(() => {
        if (active) setQrDataUri('')
      })
    return () => {
      active = false
    }
  }, [reviewTargetUrl])

  return (
    <section className="pg-checkout-page">
      <SEO
        title="Thank You for Your Order"
        description="Your Protect Gummies order is confirmed. Scan the QR code to share your feedback and review."
      />
      <div className="container">
        <div className="pg-thankyou-card">
          <div className="pg-thankyou-header">
            <div className="pg-success-icon" aria-hidden="true">
              <CheckCircle2 size={36} strokeWidth={2.2} />
            </div>
            <p className="pg-thankyou-eyebrow">ORDER CONFIRMED!</p>
            <h1>Thank You for Choosing Us!</h1>
            <p className="pg-thankyou-sub">
              {customerName ? `Thank you, ${customerName}! ` : 'Thank you! '}
              We truly appreciate you choosing <strong>Protect Life Sciences</strong> for your daily wellness journey.
            </p>
          </div>

          {orderInfo?.orderId && (
            <div className="pg-thankyou-receipt">
              <div className="pg-thankyou-receipt-row">
                <span>Order ID</span>
                <strong>{orderInfo.orderId}</strong>
              </div>
              {orderInfo.method && (
                <div className="pg-thankyou-receipt-row">
                  <span>Payment Method</span>
                  <strong>{orderInfo.method}</strong>
                </div>
              )}
              {orderInfo.paymentId && (
                <div className="pg-thankyou-receipt-row">
                  <span>Payment ID</span>
                  <code>{orderInfo.paymentId}</code>
                </div>
              )}
              {typeof total === 'number' && total > 0 && (
                <div className="pg-thankyou-receipt-row">
                  <span>Order Total</span>
                  <strong>₹{total.toLocaleString('en-IN')}</strong>
                </div>
              )}
            </div>
          )}

          {whatsappLink && (
            <div style={{ marginBottom: '24px' }}>
              <a
                href={whatsappLink}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-gold"
                style={{ display: 'inline-flex', textDecoration: 'none' }}
              >
                💬 Complete Order on WhatsApp
              </a>
            </div>
          )}

          <div className="pg-thankyou-qr-box" role="region" aria-label="Customer Review QR Code">
            <div className="pg-thankyou-qr-frame">
              {qrDataUri ? (
                <img
                  src={qrDataUri}
                  alt="Scan QR code to leave a Protect Gummies review"
                  className="pg-thankyou-qr-img"
                />
              ) : (
                <div className="pg-thankyou-qr-fallback">
                  <QrCode size={64} color="#163829" />
                </div>
              )}
            </div>

            <div className="pg-thankyou-qr-info">
              <div className="pg-thankyou-stars" aria-label="5 Star Rating">
                {[...Array(5)].map((_, i) => (
                  <Star key={i} size={18} fill="#c9a84c" stroke="#c9a84c" />
                ))}
              </div>
              <h2>Share Your Review With Us</h2>
              <p>
                Scan this QR code with your phone camera (or tap the button below) to rate your experience and help others discover Protect Gummies.
              </p>

              {isExternalReviewUrl ? (
                <a
                  href={reviewTargetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-gold"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', textDecoration: 'none' }}
                >
                  Leave a Review <ExternalLink size={15} />
                </a>
              ) : (
                <Link
                  to={internalReviewPath}
                  className="btn btn-gold"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', textDecoration: 'none' }}
                >
                  Leave a Review ★
                </Link>
              )}
            </div>
          </div>

          <div className="pg-thankyou-actions">
            <Link
              to="/dashboard"
              className="btn btn-outline-dark"
              style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', textDecoration: 'none' }}
            >
              <Package size={15} /> Track Order
            </Link>
            <Link
              to="/shop"
              className="btn btn-outline-dark"
              style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', textDecoration: 'none' }}
            >
              <ShoppingBag size={15} /> Continue Shopping
            </Link>
          </div>
        </div>
      </div>
    </section>
  )
}

