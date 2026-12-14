import React, { useEffect, useState } from 'react'
import { Star, CheckCircle2 } from 'lucide-react'
import { collection, getDocs } from 'firebase/firestore'
import { db } from '../firebase'
import { parseStoredReview, REVIEW_TYPE_PRODUCT, submitCustomerReviewToDb } from '../utils/reviewStorage'

export default function ProductReviewsSection({ product, currentUser }) {
  const [reviews, setReviews] = useState([])
  const [rating, setRating] = useState(5)
  const [author, setAuthor] = useState(() => currentUser?.displayName || '')
  const [email, setEmail] = useState(() => currentUser?.email || '')
  const [comment, setComment] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [submitted, setSubmitted] = useState(false)

  useEffect(() => {
    if (!author && currentUser?.displayName) setAuthor(currentUser.displayName)
    if (!email && currentUser?.email) setEmail(currentUser.email)
  }, [currentUser, author, email])

  useEffect(() => {
    let active = true
    if (!product?.name) return undefined

    if (typeof collection !== 'function' || typeof getDocs !== 'function') return undefined

    getDocs(collection(db, 'reviews'))
      .then((snap) => {
        if (!active || !snap?.docs) return
        const targetName = String(product.name || '').toLowerCase()
        const targetSlug = String(product.slug || '').toLowerCase()
        const matched = snap.docs
          .map(parseStoredReview)
          .filter((r) => {
            if (!r.approved) return false
            const rProd = r.product.toLowerCase()
            const rSlug = r.productSlug.toLowerCase()
            return (
              (targetSlug && rSlug === targetSlug) ||
              rProd === targetName ||
              (rProd && targetName.includes(rProd))
            )
          })
          .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0))
        setReviews(matched)
      })
      .catch(() => {})

    return () => {
      active = false
    }
  }, [product?.name, product?.slug])

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (submitting) return
    const cleanAuthor = author.trim()
    const cleanComment = comment.trim()
    if (cleanAuthor.length < 2) {
      setError('Please enter your name.')
      return
    }
    if (cleanComment.length < 5) {
      setError('Please write a short review (at least 5 characters).')
      return
    }
    setError('')
    setSubmitting(true)
    try {
      await submitCustomerReviewToDb(db, {
        author: cleanAuthor,
        email,
        rating,
        productName: product.name,
        comment: cleanComment,
        reviewType: REVIEW_TYPE_PRODUCT,
      })
      setComment('')
      setSubmitted(true)
    } catch (err) {
      setError(err?.message || 'Could not save your product review to the database. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section
      className="container"
      aria-label="Customer Product Reviews"
      style={{
        marginTop: '56px',
        borderTop: '1px solid var(--line-soft)',
        paddingTop: '48px',
      }}
    >
      <div style={{ maxWidth: '880px', margin: '0 auto' }}>
        <p className="eyebrow" style={{ textAlign: 'center' }}>VERIFIED FEEDBACK</p>
        <h2
          style={{
            fontFamily: '"Cormorant Garamond", serif',
            fontSize: '32px',
            color: 'var(--green-dark)',
            textAlign: 'center',
            marginBottom: '28px',
          }}
        >
          Customer Reviews for This Product
        </h2>

        {reviews.length > 0 ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '16px', marginBottom: '32px' }}>
            {reviews.map((r) => (
              <div
                key={r.id}
                style={{
                  background: '#ffffff',
                  border: '1px solid rgba(22, 56, 41, 0.12)',
                  borderRadius: '14px',
                  padding: '18px',
                }}
              >
                <div style={{ display: 'flex', gap: '3px', marginBottom: '8px' }}>
                  {[...Array(5)].map((_, i) => (
                    <Star key={i} size={14} fill={i < r.rating ? '#c9a84c' : 'none'} stroke="#c9a84c" />
                  ))}
                </div>
                <p style={{ margin: '0 0 10px', color: '#1b4332', fontSize: '14px', lineHeight: 1.55 }}>
                  &ldquo;{r.comment}&rdquo;
                </p>
                <div style={{ fontSize: '12px', fontWeight: 700, color: '#6b7280' }}>{r.author}</div>
              </div>
            ))}
          </div>
        ) : (
          <p style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: '14px', marginBottom: '28px' }}>
            Be the first to share a verified review for this product.
          </p>
        )}

        {submitted ? (
          <div
            style={{
              background: '#f0fdf4',
              border: '1px solid #bbf7d0',
              borderRadius: '14px',
              padding: '20px',
              textAlign: 'center',
              color: '#166534',
            }}
          >
            <CheckCircle2 size={24} style={{ marginBottom: '6px' }} />
            <div style={{ fontWeight: 700, fontSize: '15px' }}>Thank you for your product review!</div>
            <div style={{ fontSize: '13px', marginTop: '4px' }}>
              Your review has been saved to our database and will appear once approved by our team.
            </div>
          </div>
        ) : (
          <form
            onSubmit={handleSubmit}
            noValidate
            style={{
              background: '#ffffff',
              border: '1px solid rgba(22, 56, 41, 0.12)',
              borderRadius: '16px',
              padding: '22px',
              display: 'grid',
              gap: '12px',
            }}
          >
            <h3 style={{ margin: 0, fontSize: '17px', color: 'var(--green-dark)' }}>Write a Product Review</h3>
            {error && <div className="form-error" role="alert">{error}</div>}
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ fontSize: '13px', fontWeight: 600, color: '#374151', marginRight: '6px' }}>Rating:</span>
              {[1, 2, 3, 4, 5].map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setRating(val)}
                  aria-label={`Rate ${val} star${val > 1 ? 's' : ''}`}
                  style={{ background: 'none', border: 'none', padding: '2px', cursor: 'pointer' }}
                >
                  <Star size={20} fill={rating >= val ? '#c9a84c' : 'none'} stroke={rating >= val ? '#c9a84c' : '#9ca3af'} />
                </button>
              ))}
            </div>
            <div className="pg-form-grid-2">
              <input
                type="text"
                placeholder="Your Name"
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                required
                style={{ width: '100%', padding: '10px 12px', borderRadius: '10px', border: '1px solid rgba(22,56,41,0.2)', fontFamily: 'inherit', fontSize: '14px' }}
              />
              <input
                type="email"
                placeholder="Email (Optional)"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                style={{ width: '100%', padding: '10px 12px', borderRadius: '10px', border: '1px solid rgba(22,56,41,0.2)', fontFamily: 'inherit', fontSize: '14px' }}
              />
            </div>
            <textarea
              rows={3}
              placeholder="Share your experience with taste, quality, and results..."
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              required
              style={{ width: '100%', padding: '10px 12px', borderRadius: '10px', border: '1px solid rgba(22,56,41,0.2)', fontFamily: 'inherit', fontSize: '14px' }}
            />
            <div>
              <button type="submit" className="btn btn-gold" disabled={submitting}>
                {submitting ? 'Submitting...' : 'Submit Product Review'}
              </button>
            </div>
          </form>
        )}
      </div>
    </section>
  )
}
