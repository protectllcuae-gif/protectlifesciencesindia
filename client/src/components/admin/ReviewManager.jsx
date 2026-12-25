import React, { useState, useEffect, useCallback } from 'react'
import { Star, Check, Trash, QrCode, Download, RefreshCw, ShoppingBag, Database } from 'lucide-react'
import { collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore'
import { db } from '../../firebase'
import QRCode from 'qrcode'
import {
  isLegacySeedReview,
  parseEnquiryReview,
  parseStoredReview,
  REVIEW_TYPE_PRODUCT,
  REVIEW_TYPE_QR,
} from '../../utils/reviewStorage'

const PRODUCTION_REVIEW_URL = 'https://www.protectgummies.com/review'

function ReviewSectionList({
  title,
  subtitle,
  icon: Icon,
  items,
  emptyText,
  busyId,
  canDelete = true,
  onApprove,
  onDismiss,
  onDelete,
}) {
  return (
    <div
      style={{
        marginTop: '22px',
        padding: '18px',
        borderRadius: '14px',
        background: 'rgba(255, 255, 255, 0.03)',
        border: '1px solid rgba(16, 185, 129, 0.22)',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap', marginBottom: '6px' }}>
        <h3 style={{ margin: 0, fontSize: '16px', color: '#e8c872', display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
          {Icon && <Icon size={16} />}
          {title} ({items.length})
        </h3>
      </div>
      <p style={{ margin: '0 0 14px', fontSize: '12.5px', color: 'rgba(255,255,255,0.58)' }}>
        {subtitle}
      </p>

      {/* Desktop Table View */}
      <div className="admin-table-wrap admin-desktop-only">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Author &amp; Product</th>
              <th>Rating</th>
              <th>Comment</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {items.map((r) => (
              <tr key={r.id}>
                <td style={{ fontWeight: '600' }}>
                  <div>{r.author}</div>
                  {r.product && (
                    <div style={{ fontSize: '11px', color: '#e8c872', fontWeight: 500, marginTop: '2px' }}>
                      {r.product}
                    </div>
                  )}
                  {r.orderId && (
                    <div style={{ fontSize: '11px', color: '#a0beb0', fontWeight: 400 }}>
                      Order #{r.orderId.slice(-8).toUpperCase()}
                    </div>
                  )}
                </td>
                <td>
                  <div style={{ display: 'flex', gap: '2px', color: '#e8c872' }}>
                    {[...Array(5)].map((_, i) => (
                      <Star
                        key={i}
                        size={14}
                        fill={i < r.rating ? '#e8c872' : 'none'}
                        stroke="#e8c872"
                      />
                    ))}
                  </div>
                </td>
                <td style={{ maxWidth: '300px', whiteSpace: 'normal', wordBreak: 'break-word' }}>
                  {r.comment}
                </td>
                <td>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', alignItems: 'flex-start' }}>
                    <span className={`admin-badge ${r.approved ? 'admin-badge--green' : 'admin-badge--yellow'}`}>
                      {r.approved ? 'Approved' : 'Pending'}
                    </span>
                    <span style={{ fontSize: '10.5px', color: r.savedToDb ? '#86efac' : '#fcd34d' }}>
                      {r.savedToDb ? 'Firestore DB ✓' : 'Local Only'}
                    </span>
                  </div>
                </td>
                <td>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    {!r.approved && (
                      <button
                        className="admin-btn admin-btn--gold admin-btn--sm"
                        onClick={() => onApprove(r)}
                        disabled={busyId === r.id}
                        title="Approve Review"
                      >
                        <Check size={14} /> Approve
                      </button>
                    )}
                    {!r.approved && !canDelete && onDismiss && (
                      <button
                        className="admin-btn admin-btn--ghost admin-btn--sm"
                        onClick={() => onDismiss(r)}
                        disabled={busyId === r.id}
                        title="Dismiss Pending Review"
                      >
                        Dismiss
                      </button>
                    )}
                    {canDelete && (
                      <button
                        className="admin-btn admin-btn--danger admin-btn--sm"
                        onClick={() => onDelete(r)}
                        disabled={busyId === r.id}
                        title="Delete Review"
                      >
                        <Trash size={14} /> Delete
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {items.length === 0 && (
              <tr>
                <td colSpan="5" style={{ textAlign: 'center', padding: '20px', color: 'rgba(255,255,255,0.5)' }}>
                  {emptyText}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Mobile Cards View */}
      <div className="admin-mobile-only admin-review-cards">
        {items.map((r) => (
          <div key={r.id} className="admin-review-card">
            <div className="admin-review-card__header">
              <div>
                <strong className="admin-review-card__author">{r.author}</strong>
                {r.product && (
                  <div style={{ fontSize: '11px', color: '#e8c872', marginTop: '2px' }}>
                    {r.product}
                  </div>
                )}
                {r.orderId && (
                  <div style={{ fontSize: '11px', color: '#a0beb0', marginTop: '1px' }}>
                    Order #{r.orderId.slice(-8).toUpperCase()}
                  </div>
                )}
                <div style={{ display: 'flex', gap: '2px', color: '#e8c872', marginTop: '4px' }}>
                  {[...Array(5)].map((_, i) => (
                    <Star
                      key={i}
                      size={12}
                      fill={i < r.rating ? '#e8c872' : 'none'}
                      stroke="#e8c872"
                    />
                  ))}
                </div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '4px' }}>
                <span className={`admin-badge ${r.approved ? 'admin-badge--green' : 'admin-badge--yellow'}`}>
                  {r.approved ? 'Approved' : 'Pending'}
                </span>
                <span style={{ fontSize: '10.5px', color: r.savedToDb ? '#86efac' : '#fcd34d' }}>
                  {r.savedToDb ? 'Firestore DB ✓' : 'Local Only'}
                </span>
              </div>
            </div>

            <div className="admin-review-card__comment">
              {r.comment}
            </div>

            <div className="admin-review-card__divider"></div>

            <div className="admin-review-card__actions">
              {!r.approved && (
                <button
                  className="admin-btn admin-btn--gold admin-btn--sm"
                  onClick={() => onApprove(r)}
                  disabled={busyId === r.id}
                >
                  <Check size={14} /> Approve
                </button>
              )}
              {!r.approved && !canDelete && onDismiss && (
                <button
                  className="admin-btn admin-btn--ghost admin-btn--sm"
                  onClick={() => onDismiss(r)}
                  disabled={busyId === r.id}
                >
                  Dismiss
                </button>
              )}
              {canDelete && (
                <button
                  className="admin-btn admin-btn--danger admin-btn--sm"
                  onClick={() => onDelete(r)}
                  disabled={busyId === r.id}
                >
                  <Trash size={14} /> Delete
                </button>
              )}
            </div>
          </div>
        ))}
        {items.length === 0 && (
          <div style={{ textAlign: 'center', padding: '18px', color: 'rgba(255,255,255,0.45)', fontSize: '13px' }}>
            {emptyText}
          </div>
        )}
      </div>
    </div>
  )
}

export default function ReviewManager({ permissions = { canDelete: true, canManageSettings: true } } = {}) {
  const canDelete = permissions?.canDelete !== false
  const canManageSettings = permissions?.canManageSettings !== false
  const [sectionFilter, setSectionFilter] = useState('all')
  const [reviewUrl, setReviewUrl] = useState('')
  const [savingUrl, setSavingUrl] = useState(false)
  const [urlSavedMsg, setUrlSavedMsg] = useState('')
  const [urlErrorMsg, setUrlErrorMsg] = useState('')
  const [qrPreview, setQrPreview] = useState('')

  useEffect(() => {
    let active = true
    if (typeof doc !== 'function' || typeof getDoc !== 'function') return undefined
    getDoc(doc(db, 'settings', 'reviews'))
      .then((snap) => {
        if (!active || !snap?.exists?.()) return
        setReviewUrl(String(snap.data()?.reviewUrl || ''))
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [])

  const effectiveQrUrl = reviewUrl.trim() || PRODUCTION_REVIEW_URL

  useEffect(() => {
    let active = true
    QRCode.toString(effectiveQrUrl, {
      type: 'svg',
      margin: 2,
      width: 140,
      errorCorrectionLevel: 'H',
      color: { dark: '#163829', light: '#ffffff' },
    })
      .then((svg) => {
        if (active) setQrPreview(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [effectiveQrUrl])

  const downloadPrintQrSvg = async () => {
    try {
      const svg = await QRCode.toString(effectiveQrUrl, {
        type: 'svg',
        margin: 3,
        width: 1000,
        errorCorrectionLevel: 'H',
        color: { dark: '#163829', light: '#ffffff' },
      })
      const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = 'protect-gummies-review-qr-print.svg'
      a.click()
      URL.revokeObjectURL(url)
    } catch (err) {
      setUrlSavedMsg(err?.message || 'Could not export SVG QR code.')
    }
  }

  const downloadPrintQrPng = async () => {
    try {
      const dataUrl = await QRCode.toDataURL(effectiveQrUrl, {
        width: 1200,
        margin: 3,
        errorCorrectionLevel: 'H',
        color: { dark: '#163829', light: '#ffffff' },
      })
      const a = document.createElement('a')
      a.href = dataUrl
      a.download = 'protect-gummies-review-qr-1200px.png'
      a.click()
    } catch (err) {
      setUrlSavedMsg(err?.message || 'Could not export PNG QR code.')
    }
  }

  const handleSaveReviewUrl = async (e) => {
    e.preventDefault()
    if (!canManageSettings || savingUrl) return
    setSavingUrl(true)
    setUrlSavedMsg('')
    setUrlErrorMsg('')
    try {
      await setDoc(doc(db, 'settings', 'reviews'), { reviewUrl: reviewUrl.trim() }, { merge: true })
      setUrlSavedMsg('Saved! Checkout Thank You QR codes now point to this link.')
    } catch (err) {
      setUrlErrorMsg(err?.message || 'Could not save review link.')
    } finally {
      setSavingUrl(false)
    }
  }

  const [localReviews, setLocalReviews] = useState(() => {
    try {
      const local = localStorage.getItem('pls_reviews')
      const parsed = local ? JSON.parse(local) : []
      return Array.isArray(parsed) ? parsed.filter((item) => !isLegacySeedReview(item)) : []
    } catch {
      return []
    }
  })
  const [cloudReviews, setCloudReviews] = useState([])
  const [loadingReviews, setLoadingReviews] = useState(false)
  const [reviewError, setReviewError] = useState('')
  const [busyId, setBusyId] = useState(null)

  const fetchCloudReviews = useCallback(async () => {
    if (typeof getDocs !== 'function' || typeof collection !== 'function') return
    setLoadingReviews(true)
    setReviewError('')
    try {
      const [reviewsSnap, enquiriesSnap] = await Promise.all([
        getDocs(collection(db, 'reviews')),
        getDocs(collection(db, 'enquiries')),
      ])

      const approvedDocs = (reviewsSnap?.docs || []).map(parseStoredReview)
      const approvedIds = new Set(approvedDocs.map((r) => r.id))

      const pendingEnquiryDocs = (enquiriesSnap?.docs || [])
        .filter((d) => {
          const st = String(d.data()?.status || '').toLowerCase()
          return st !== 'approved_review' && st !== 'rejected_review'
        })
        .map(parseEnquiryReview)
        .filter((r) => r && !approvedIds.has(r.id))

      const combined = [...pendingEnquiryDocs, ...approvedDocs].sort(
        (a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0)
      )
      setCloudReviews(combined)
    } catch (err) {
      setReviewError(err?.message || 'Failed to load reviews from Firestore.')
    } finally {
      setLoadingReviews(false)
    }
  }, [])

  useEffect(() => {
    fetchCloudReviews()
  }, [fetchCloudReviews])

  useEffect(() => {
    try {
      localStorage.setItem('pls_reviews', JSON.stringify(localReviews))
    } catch {
      // Ignore storage quota errors
    }
  }, [localReviews])

  const cloudSignatures = new Set(
    cloudReviews.map((r) => `${r.author.toLowerCase()}::${r.comment.trim().toLowerCase()}`)
  )
  const unmergedLocalReviews = localReviews
    .filter(
      (r) =>
        !isLegacySeedReview(r) &&
        !cloudReviews.some((c) => c.id === r.id) &&
        !cloudSignatures.has(`${String(r.author || '').toLowerCase()}::${String(r.comment || '').trim().toLowerCase()}`)
    )
    .map((r) => ({
      ...r,
      reviewType:
        r.reviewType === REVIEW_TYPE_PRODUCT || r.reviewType === REVIEW_TYPE_QR
          ? r.reviewType
          : r.product && r.product !== 'General Experience' && !r.orderId
          ? REVIEW_TYPE_PRODUCT
          : REVIEW_TYPE_QR,
      savedToDb: Boolean(r.savedToDb),
    }))

  const allReviews = [...cloudReviews, ...unmergedLocalReviews]
  const productReviews = allReviews.filter((r) => r.reviewType === REVIEW_TYPE_PRODUCT)
  const qrReviews = allReviews.filter((r) => r.reviewType !== REVIEW_TYPE_PRODUCT)

  const handleApprove = async (review) => {
    if (busyId) return
    setBusyId(review.id)
    setReviewError('')
    try {
      await setDoc(
        doc(db, 'reviews', review.id),
        {
          author: review.author,
          email: review.email || '',
          product: review.product || 'General Experience',
          orderId: review.orderId || '',
          rating: review.rating,
          comment: review.comment,
          reviewType: review.reviewType || REVIEW_TYPE_QR,
          approved: true,
          createdAt: serverTimestamp(),
        },
        { merge: true }
      )
      if (review.source === 'enquiry') {
        if (canDelete) {
          await deleteDoc(doc(db, 'enquiries', review.id)).catch(() => {})
        } else {
          await updateDoc(doc(db, 'enquiries', review.id), {
            status: 'approved_review',
            updatedAt: new Date().toISOString(),
          }).catch(() => {})
        }
      }
      setLocalReviews((prev) => prev.filter((r) => r.id !== review.id))
      await fetchCloudReviews()
    } catch (err) {
      setReviewError(err?.message || 'Could not approve review.')
    } finally {
      setBusyId(null)
    }
  }

  const handleDismiss = async (review) => {
    if (busyId) return
    setBusyId(review.id)
    setReviewError('')
    try {
      if (review.source === 'enquiry') {
        await updateDoc(doc(db, 'enquiries', review.id), {
          status: 'rejected_review',
          updatedAt: new Date().toISOString(),
        })
        await fetchCloudReviews()
      }
      setLocalReviews((prev) => prev.filter((r) => r.id !== review.id))
    } catch (err) {
      setReviewError(err?.message || 'Could not dismiss review.')
    } finally {
      setBusyId(null)
    }
  }

  const handleDelete = async (review) => {
    if (busyId) return
    setBusyId(review.id)
    setReviewError('')
    try {
      if (review.source === 'enquiry') {
        await deleteDoc(doc(db, 'enquiries', review.id))
        await fetchCloudReviews()
      } else if (review.source === 'reviews') {
        await deleteDoc(doc(db, 'reviews', review.id))
        await fetchCloudReviews()
      }
      setLocalReviews((prev) => prev.filter((r) => r.id !== review.id))
    } catch (err) {
      setReviewError(err?.message || 'Could not delete review.')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="admin-panel">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '6px' }}>
        <h2 className="admin-panel__title" style={{ margin: 0, borderBottom: 'none', paddingBottom: 0 }}>
          Reviews &amp; Testimonials ({allReviews.length})
        </h2>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              fontSize: '11.5px',
              color: '#86efac',
              background: 'rgba(16, 185, 129, 0.14)',
              border: '1px solid rgba(16, 185, 129, 0.3)',
              borderRadius: '999px',
              padding: '4px 10px',
            }}
          >
            <Database size={12} /> {cloudReviews.length} in Firestore DB
          </span>
          <button
            type="button"
            onClick={fetchCloudReviews}
            disabled={loadingReviews}
            className="admin-btn admin-btn--ghost admin-btn--sm"
          >
            <RefreshCw size={13} /> {loadingReviews ? 'Refreshing...' : 'Refresh Reviews'}
          </button>
        </div>
      </div>

      <p style={{ color: 'rgba(255,255,255,0.58)', fontSize: '13px', marginBottom: '16px' }}>
        Separated into <strong>Product Reviews</strong> (submitted from product pages) and <strong>QR Reviews</strong> (submitted via post-order or poster QR codes).
      </p>

      {/* Section Switcher */}
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '18px' }}>
        <button
          type="button"
          onClick={() => setSectionFilter('all')}
          className={`admin-btn ${sectionFilter === 'all' ? 'admin-btn--gold' : 'admin-btn--ghost'} admin-btn--sm`}
        >
          All Sections ({allReviews.length})
        </button>
        <button
          type="button"
          onClick={() => setSectionFilter(REVIEW_TYPE_PRODUCT)}
          className={`admin-btn ${sectionFilter === REVIEW_TYPE_PRODUCT ? 'admin-btn--gold' : 'admin-btn--ghost'} admin-btn--sm`}
        >
          <ShoppingBag size={13} /> Product Reviews ({productReviews.length})
        </button>
        <button
          type="button"
          onClick={() => setSectionFilter(REVIEW_TYPE_QR)}
          className={`admin-btn ${sectionFilter === REVIEW_TYPE_QR ? 'admin-btn--gold' : 'admin-btn--ghost'} admin-btn--sm`}
        >
          <QrCode size={13} /> QR Reviews ({qrReviews.length})
        </button>
      </div>

      {reviewError && (
        <div role="alert" style={{ background: 'rgba(220,38,38,0.14)', border: '1px solid rgba(220,38,38,0.35)', color: '#fca5a5', padding: '10px 14px', borderRadius: '10px', marginBottom: '16px', fontSize: '13px' }}>
          {reviewError}
        </div>
      )}

      {/* Permanent QR Code Configuration */}
      <form
        onSubmit={handleSaveReviewUrl}
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: '16px',
          padding: '16px',
          borderRadius: '14px',
          background: 'rgba(16, 185, 129, 0.08)',
          border: '1px solid rgba(232, 200, 114, 0.25)',
          marginBottom: '6px',
        }}
      >
        {qrPreview && (
          <img
            src={qrPreview}
            alt="Review QR Code Preview"
            style={{ width: '84px', height: '84px', borderRadius: '10px', background: '#fff', padding: '4px', flexShrink: 0 }}
          />
        )}
        <div style={{ flex: '1 1 240px', minWidth: 0 }}>
          <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#e8c872', marginBottom: '6px' }}>
            <QrCode size={13} style={{ verticalAlign: 'middle', marginRight: '6px' }} />
            Post-Payment Review QR Code URL (e.g. Google Business Review link)
          </label>
          {canManageSettings ? (
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <input
                type="url"
                className="admin-input"
                placeholder="Leave blank to use built-in /review star rating page"
                value={reviewUrl}
                onChange={(e) => setReviewUrl(e.target.value)}
                style={{ flex: '1 1 220px', minWidth: 0 }}
              />
              <button type="submit" className="admin-btn admin-btn--gold admin-btn--sm" disabled={savingUrl}>
                {savingUrl ? 'Saving...' : 'Save QR Link'}
              </button>
            </div>
          ) : (
            <p style={{ margin: '2px 0 0', fontSize: '11.5px', color: '#a0beb0' }}>
              Read-only QR configuration (Super Admin role required to edit the target link).
            </p>
          )}
          <p style={{ margin: '8px 0 0', fontSize: '11.5px', color: 'rgba(255,255,255,0.68)', wordBreak: 'break-all' }}>
            Encoded link (permanent static QR): <strong style={{ color: '#e8c872' }}>{effectiveQrUrl}</strong>
          </p>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '10px' }}>
            <button
              type="button"
              onClick={downloadPrintQrSvg}
              className="admin-btn admin-btn--ghost admin-btn--sm"
            >
              <Download size={13} /> Download SVG (Poster / Banner Print)
            </button>
            <button
              type="button"
              onClick={downloadPrintQrPng}
              className="admin-btn admin-btn--ghost admin-btn--sm"
            >
              <Download size={13} /> Download PNG (1200×1200)
            </button>
          </div>
          {urlSavedMsg && (
            <p style={{ margin: '6px 0 0', fontSize: '12px', color: '#86efac' }}>{urlSavedMsg}</p>
          )}
          {urlErrorMsg && (
            <p role="alert" style={{ margin: '6px 0 0', fontSize: '12px', color: '#fca5a5' }}>{urlErrorMsg}</p>
          )}
        </div>
      </form>

      {/* Section 1: Product Reviews */}
      {(sectionFilter === 'all' || sectionFilter === REVIEW_TYPE_PRODUCT) && (
        <ReviewSectionList
          title="Product Reviews"
          subtitle="Reviews submitted directly on individual product pages. Approved reviews display live on those product pages."
          icon={ShoppingBag}
          items={productReviews}
          emptyText="No product reviews submitted yet."
          busyId={busyId}
          canDelete={canDelete}
          onApprove={handleApprove}
          onDismiss={handleDismiss}
          onDelete={handleDelete}
        />
      )}

      {/* Section 2: QR Reviews */}
      {(sectionFilter === 'all' || sectionFilter === REVIEW_TYPE_QR) && (
        <ReviewSectionList
          title="QR Code Reviews"
          subtitle="Feedback submitted from post-checkout Thank You QR codes and printed poster / banner QR scans (/review)."
          icon={QrCode}
          items={qrReviews}
          emptyText="No QR reviews submitted yet."
          busyId={busyId}
          canDelete={canDelete}
          onApprove={handleApprove}
          onDismiss={handleDismiss}
          onDelete={handleDelete}
        />
      )}
    </div>
  )
}
