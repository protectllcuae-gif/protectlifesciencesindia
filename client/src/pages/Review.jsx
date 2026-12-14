import React, { useState, useEffect, useMemo } from 'react'
import { Link, useSearchParams, useOutletContext } from 'react-router-dom'
import { Star, CheckCircle2, ArrowRight, UserCheck } from 'lucide-react'
import { useProducts } from '../context/ProductContext'
import SEO from '../components/SEO'
import { db } from '../firebase'
import { REVIEW_TYPE_PRODUCT, REVIEW_TYPE_QR, submitCustomerReviewToDb } from '../utils/reviewStorage'

function readStoredPrefill() {
  try {
    const sessionRaw = sessionStorage.getItem('pls_last_order_thankyou')
    if (sessionRaw) {
      const parsed = JSON.parse(sessionRaw)
      return {
        name: parsed?.customerName || '',
        email: parsed?.customerEmail || '',
        orderId: parsed?.orderInfo?.orderId || '',
        product: parsed?.primaryProduct || parsed?.orderInfo?.primaryProduct || '',
      }
    }
  } catch {
    // ignore session storage error
  }
  try {
    const localRaw = localStorage.getItem('pls_last_review_prefill')
    if (localRaw) {
      const parsed = JSON.parse(localRaw)
      return {
        name: parsed?.name || '',
        email: parsed?.email || '',
        orderId: parsed?.orderId || '',
        product: parsed?.product || '',
      }
    }
  } catch {
    // ignore local storage error
  }
  return { name: '', email: '', orderId: '', product: '' }
}

export default function Review() {
  const [searchParams] = useSearchParams()
  const { currentUser } = useOutletContext() || {}
  const { products } = useProducts()

  const storedPrefill = useMemo(() => readStoredPrefill(), [])

  const initialName =
    searchParams.get('name') || storedPrefill.name || currentUser?.displayName || ''
  const initialEmail =
    searchParams.get('email') || storedPrefill.email || currentUser?.email || ''
  const initialOrderId =
    searchParams.get('order') || storedPrefill.orderId || ''
  const initialProduct =
    searchParams.get('product') || storedPrefill.product || 'General Experience'
  const reviewType =
    searchParams.get('source') === REVIEW_TYPE_PRODUCT ? REVIEW_TYPE_PRODUCT : REVIEW_TYPE_QR

  const [rating, setRating] = useState(5)
  const [hoverRating, setHoverRating] = useState(0)
  const [author, setAuthor] = useState(initialName)
  const [email, setEmail] = useState(initialEmail)
  const [orderId, setOrderId] = useState(initialOrderId)
  const [productName, setProductName] = useState(initialProduct)
  const [editingDetails, setEditingDetails] = useState(false)
  const [comment, setComment] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [submittedReview, setSubmittedReview] = useState(null)

  useEffect(() => {
    if (!author && currentUser?.displayName) setAuthor(currentUser.displayName)
    if (!email && currentUser?.email) setEmail(currentUser.email)
  }, [currentUser, author, email])

  const hasPrefilledIdentity = Boolean(author.trim() && email.trim())
  const showIdentitySummary = hasPrefilledIdentity && !editingDetails

  const productOptions = useMemo(() => {
    const names = products.map((p) => p.name).filter(Boolean)
    if (productName && productName !== 'General Experience' && !names.includes(productName)) {
      return [productName, ...names]
    }
    return names
  }, [products, productName])

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (submitting) return
    const cleanAuthor = author.trim()
    const cleanComment = comment.trim()

    if (!cleanAuthor || cleanAuthor.length < 2) {
      setError('Please enter your name.')
      return
    }
    if (!cleanComment || cleanComment.length < 5) {
      setError('Please write a short review (at least 5 characters).')
      return
    }

    setError('')
    setSubmitting(true)

    try {
      const savedReview = await submitCustomerReviewToDb(db, {
        author: cleanAuthor,
        email,
        rating,
        productName,
        orderId,
        comment: cleanComment,
        reviewType,
      })
      setSubmittedReview(savedReview)
    } catch (err) {
      setError(err?.message || 'Could not save your review to the database. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section className="pg-checkout-page">
      <SEO
        title="Share Your Review | Protect Gummies"
        description="Rate your Protect Gummies experience and share your feedback with our wellness community."
      />
      <div className="pg-checkout-hero">
        <div className="container">
          <p className="eyebrow">CUSTOMER FEEDBACK</p>
          <h1>Thank You for Choosing Us!</h1>
          <p>We&apos;d love to hear about your experience with Protect Gummies.</p>
        </div>
      </div>

      <div className="container" style={{ maxWidth: '640px', padding: '44px 16px 72px' }}>
        {submittedReview ? (
          <div className="pg-thankyou-card" style={{ margin: 0 }}>
            <div className="pg-success-icon" aria-hidden="true">
              <CheckCircle2 size={36} />
            </div>
            <p className="pg-thankyou-eyebrow">REVIEW RECEIVED</p>
            <h2 style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: '34px', color: 'var(--green-dark)', marginBottom: '10px' }}>
              Thank You for Your {submittedReview.rating}-Star Review!
            </h2>
            <p style={{ color: 'var(--text-muted)', marginBottom: '24px' }}>
              Your feedback helps us craft even better wellness formulations for our Dubai &amp; India community.
            </p>
            <div className="pg-thankyou-actions">
              <Link to="/shop" className="btn btn-gold" style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', textDecoration: 'none' }}>
                Explore Products <ArrowRight size={15} />
              </Link>
              <Link to="/" className="btn btn-outline-dark" style={{ textDecoration: 'none' }}>
                Back to Home
              </Link>
            </div>
          </div>
        ) : (
          <form className="pg-checkout-form pg-review-card" onSubmit={handleSubmit} noValidate>
            <h2>Rate Your Experience</h2>
            {error && <div className="form-error" role="alert">{error}</div>}

            {showIdentitySummary && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '12px',
                  flexWrap: 'wrap',
                  padding: '12px 14px',
                  borderRadius: '12px',
                  background: '#f4f8f5',
                  border: '1px solid rgba(22, 56, 41, 0.14)',
                  textAlign: 'left',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', minWidth: 0, flex: '1 1 220px' }}>
                  <UserCheck size={18} color="#163829" style={{ flexShrink: 0, marginTop: '2px' }} />
                  <div style={{ fontSize: '13px', color: '#1b4332', lineHeight: 1.45, wordBreak: 'break-word' }}>
                    <div>
                      Reviewing as <strong>{author}</strong> ({email})
                    </div>
                    <div style={{ fontSize: '12px', color: '#4b5563', marginTop: '2px' }}>
                      Product: <strong>{productName}</strong>
                      {orderId ? ` · Order ${orderId}` : ''}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingDetails(true)}
                  style={{
                    background: 'transparent',
                    border: '1px solid rgba(22, 56, 41, 0.25)',
                    color: '#163829',
                    borderRadius: '999px',
                    padding: '4px 12px',
                    fontSize: '11.5px',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Change
                </button>
              </div>
            )}

            <div>
              <span className="pg-review-label">Your Rating</span>
              <div className="pg-review-stars" role="radiogroup" aria-label="Star rating">
                {[1, 2, 3, 4, 5].map((value) => {
                  const active = (hoverRating || rating) >= value
                  return (
                    <button
                      key={value}
                      type="button"
                      className="pg-review-star-btn"
                      onClick={() => setRating(value)}
                      onMouseEnter={() => setHoverRating(value)}
                      onMouseLeave={() => setHoverRating(0)}
                      aria-label={`${value} Star${value > 1 ? 's' : ''}`}
                      aria-checked={rating === value}
                      role="radio"
                    >
                      <Star
                        size={30}
                        fill={active ? '#c9a84c' : 'none'}
                        stroke={active ? '#c9a84c' : '#9ca3af'}
                      />
                    </button>
                  )
                })}
              </div>
            </div>

            {!showIdentitySummary && (
              <>
                <div className="pg-form-grid-2">
                  <label>
                    Your Name
                    <input
                      type="text"
                      required
                      value={author}
                      onChange={(e) => setAuthor(e.target.value)}
                      placeholder="Enter your name"
                    />
                  </label>
                  <label>
                    Email (Optional)
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="your@email.com"
                    />
                  </label>
                </div>

                <div className="pg-form-grid-2">
                  <label>
                    Product Purchased
                    <select value={productName} onChange={(e) => setProductName(e.target.value)}>
                      <option value="General Experience">General Experience</option>
                      {productOptions.map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Order ID (Optional)
                    <input
                      type="text"
                      value={orderId}
                      onChange={(e) => setOrderId(e.target.value)}
                      placeholder="Order reference"
                    />
                  </label>
                </div>
              </>
            )}

            <label>
              Your Review
              <textarea
                rows={4}
                required
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Tell us what you loved about the taste, quality, or delivery..."
              />
            </label>

            <button type="submit" className="btn btn-gold" disabled={submitting}>
              {submitting ? 'Submitting Review...' : 'Submit Review ★'}
            </button>
          </form>
        )}
      </div>
    </section>
  )
}
