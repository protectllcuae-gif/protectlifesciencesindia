import { addDoc, collection, serverTimestamp } from 'firebase/firestore'

export const REVIEW_TYPE_PRODUCT = 'product'
export const REVIEW_TYPE_QR = 'qr'

const QR_PREFIX = 'QR Review ('
const PRODUCT_PREFIX = 'Product Review ('
const LEGACY_PREFIX = 'Customer Review ('

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

const LEGACY_DUMMY_SIGNATURES = new Set([
  '1::aman sharma',
  '2::priya patel',
  '3::rahul mehta',
])

export function isLegacySeedReview(review) {
  if (!review) return false
  const sig = `${String(review.id || '').trim()}::${String(review.author || '').trim().toLowerCase()}`
  return LEGACY_DUMMY_SIGNATURES.has(sig)
}

export function isReviewEnquiryCompany(company) {
  const value = String(company || '')
  return (
    value.startsWith(QR_PREFIX) ||
    value.startsWith(PRODUCT_PREFIX) ||
    value.startsWith(LEGACY_PREFIX)
  )
}

export function sanitizeReviewEmail(email) {
  const trimmed = String(email || '').trim()
  if (trimmed.length >= 5 && trimmed.length <= 254 && EMAIL_PATTERN.test(trimmed)) {
    return trimmed
  }
  return 'customer-review@protectgummies.com'
}

export function parseEnquiryReview(snap) {
  const data = snap?.data ? snap.data() : snap
  const company = String(data?.company || '')
  if (!isReviewEnquiryCompany(company)) return null

  const reviewType = company.startsWith(PRODUCT_PREFIX)
    ? REVIEW_TYPE_PRODUCT
    : REVIEW_TYPE_QR

  const ratingMatch = company.match(/(?:QR|Product|Customer) Review \((\d)\/5/)
  const rating = ratingMatch ? Math.min(5, Math.max(1, Number(ratingMatch[1]))) : 5
  const productMatch = company.match(/(?:QR|Product|Customer) Review \(\d\/5★\s*·\s*(.+)\)$/)
  const product = productMatch ? productMatch[1].trim() : 'General Experience'

  const rawMessage = String(data?.message || '')
  const orderMatch = rawMessage.match(/\s*\[Order:\s*([^\]]+)\]\s*$/)
  const orderId = orderMatch ? orderMatch[1].trim() : ''
  const comment = orderMatch ? rawMessage.slice(0, orderMatch.index).trim() : rawMessage.trim()

  const createdMs = data?.createdAt?.seconds
    ? data.createdAt.seconds * 1000
    : data?.createdAt
    ? Date.parse(data.createdAt) || 0
    : 0

  return {
    id: snap.id,
    author: String(data?.name || 'Customer'),
    email: String(data?.email || ''),
    product,
    orderId,
    rating,
    comment,
    approved: false,
    reviewType,
    source: 'enquiry',
    savedToDb: true,
    createdAtMs: createdMs,
  }
}

export function parseStoredReview(snap) {
  const data = snap?.data ? snap.data() : snap
  const createdMs = data?.createdAt?.seconds
    ? data.createdAt.seconds * 1000
    : data?.createdAt
    ? Date.parse(data.createdAt) || 0
    : 0
  const product = String(data?.product || 'General Experience')
  const orderId = String(data?.orderId || '')
  const explicitType = data?.reviewType
  const reviewType =
    explicitType === REVIEW_TYPE_PRODUCT || explicitType === REVIEW_TYPE_QR
      ? explicitType
      : product !== 'General Experience' && !orderId
      ? REVIEW_TYPE_PRODUCT
      : REVIEW_TYPE_QR

  return {
    id: snap.id,
    author: String(data?.author || data?.name || 'Customer'),
    email: String(data?.email || ''),
    product,
    productSlug: String(data?.productSlug || ''),
    orderId,
    rating: Math.min(5, Math.max(1, Number(data?.rating) || 5)),
    comment: String(data?.comment || ''),
    approved: data?.approved !== false,
    reviewType,
    source: 'reviews',
    savedToDb: true,
    createdAtMs: createdMs,
  }
}

export async function submitCustomerReviewToDb(db, payload) {
  const {
    author,
    email = '',
    rating = 5,
    productName = 'General Experience',
    orderId = '',
    comment,
    reviewType = REVIEW_TYPE_QR,
  } = payload

  const cleanAuthor = String(author || '').trim().slice(0, 150)
  const cleanComment = String(comment || '').trim()
  const cleanOrderId = String(orderId || '').trim()
  const cleanProduct = String(productName || 'General Experience').trim()
  const safeRating = Math.min(5, Math.max(1, Number(rating) || 5))
  const safeEmail = sanitizeReviewEmail(email)
  const label = reviewType === REVIEW_TYPE_PRODUCT ? 'Product Review' : 'QR Review'

  const docData = {
    name: cleanAuthor,
    company: `${label} (${safeRating}/5★ · ${cleanProduct})`.slice(0, 200),
    email: safeEmail,
    message: `${cleanComment}${cleanOrderId ? ` [Order: ${cleanOrderId}]` : ''}`.slice(0, 3000),
    createdAt: serverTimestamp(),
  }

  let docId = `rev_${Date.now()}`
  let savedToDb = false

  if (typeof collection === 'function' && typeof addDoc === 'function') {
    const ref = await addDoc(collection(db, 'enquiries'), docData)
    if (ref?.id) docId = ref.id
    savedToDb = true
  }

  const record = {
    id: docId,
    author: cleanAuthor,
    email: safeEmail,
    product: cleanProduct,
    orderId: cleanOrderId,
    rating: safeRating,
    comment: cleanComment,
    reviewType,
    date: new Date().toISOString().slice(0, 10),
    approved: false,
    savedToDb,
  }

  try {
    const existingRaw = localStorage.getItem('pls_reviews')
    const existing = existingRaw ? JSON.parse(existingRaw) : []
    const cleaned = Array.isArray(existing)
      ? existing.filter((item) => !isLegacySeedReview(item) && item.id !== record.id)
      : []
    localStorage.setItem('pls_reviews', JSON.stringify([record, ...cleaned]))
  } catch {
    // Ignore browser storage errors
  }

  return record
}
