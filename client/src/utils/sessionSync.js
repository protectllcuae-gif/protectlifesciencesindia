/**
 * First-party Firestore cart & checkout session sync for accurate abandoned-cart (60 min)
 * and abandoned-checkout (30 min) detection without exposing PII publicly.
 */
import { doc, setDoc } from 'firebase/firestore'
import { db } from '../firebase'
import {
  getAttribution,
  getCanonicalProductId,
  getVisitorSessionContext,
} from './tracking'

const isTestEnv = () =>
  typeof import.meta !== 'undefined' &&
  Boolean(import.meta.env?.VITEST || import.meta.env?.MODE === 'test')

/**
 * Persists or updates the visitor's active cart/checkout session in Firestore `cartSessions/{sessionId}`.
 * Only writes non-sensitive items, stage, status, attribution, and contact info when the user enters it
 * during checkout (with explicit marketingConsent flag).
 */
export async function syncCartSessionToFirestore({
  items = [],
  stage = 'cart',
  status = 'active_cart',
  user = null,
  email = '',
  phone = '',
  marketingConsent = false,
  paymentErrorCode = null,
  orderId = null,
} = {}) {
  if (typeof window === 'undefined' || isTestEnv() || !db) return
  try {
    const ctx = getVisitorSessionContext()
    const sessionId = ctx.session_id
    if (!sessionId || sessionId === 'server') return

    const compactItems = (Array.isArray(items) ? items : []).slice(0, 25).map((item) => ({
      productId: getCanonicalProductId(item),
      name: String(item.name || '').slice(0, 120),
      price: Number(item.price) || 0,
      quantity: Math.max(1, Math.floor(Number(item.quantity) || 1)),
    }))
    const cartValue = compactItems.reduce((sum, i) => sum + i.price * i.quantity, 0)
    const itemCount = compactItems.reduce((sum, i) => sum + i.quantity, 0)
    const attribution = getAttribution()
    const nowIso = new Date().toISOString()

    const payload = {
      sessionId,
      visitorId: ctx.visitor_id,
      userId: user?.uid || null,
      stage: String(stage || 'cart').slice(0, 40),
      status: String(status || 'active_cart').slice(0, 40),
      items: compactItems,
      cartValue: Math.round(cartValue),
      itemCount,
      marketingConsent: Boolean(marketingConsent),
      updatedAt: nowIso,
      ...(email ? { email: String(email).trim().toLowerCase().slice(0, 254) } : {}),
      ...(phone ? { phone: String(phone).trim().slice(0, 30) } : {}),
      ...(paymentErrorCode ? { paymentErrorCode: String(paymentErrorCode).slice(0, 60) } : {}),
      ...(orderId ? { orderId: String(orderId).slice(0, 120) } : {}),
      ...(attribution.utm_source ? { utm_source: attribution.utm_source } : {}),
      ...(attribution.utm_medium ? { utm_medium: attribution.utm_medium } : {}),
      ...(attribution.utm_campaign ? { utm_campaign: attribution.utm_campaign } : {}),
      ...(attribution.utm_content ? { utm_content: attribution.utm_content } : {}),
      ...(attribution.utm_term ? { utm_term: attribution.utm_term } : {}),
      ...(attribution.fbclid ? { fbclid: attribution.fbclid } : {}),
    }

    await setDoc(doc(db, 'cartSessions', sessionId), payload, { merge: true })
  } catch {
    // Never interrupt storefront shopping if Firestore session sync fails
  }
}
