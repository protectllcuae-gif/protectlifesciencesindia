/**
 * Shared Admin email whitelist and Firestore /admins/{uid} verification helper
 * across App, AuthPage, AdminLogin, and Admin dashboard.
 */
import { doc, getDoc, collection, query, where, getDocs } from 'firebase/firestore'

export const ADMIN_EMAILS = [
  'admin@protectgummies.com',
  'protectlifesciences@gmail.com',
  'protectllcuae@gmail.com',
  ...(import.meta.env.VITE_ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean),
  import.meta.env.VITE_ADMIN_EMAIL?.toLowerCase(),
].filter(Boolean)

export function isAdminEmail(email) {
  if (!email) return false
  return ADMIN_EMAILS.includes(String(email).trim().toLowerCase())
}

export async function checkIsAdminUser(user, db) {
  if (!user) return false
  const email = user.email?.trim().toLowerCase()
  if (isAdminEmail(email)) return true
  if (!db) return false

  try {
    const adminSnap = await getDoc(doc(db, 'admins', user.uid))
    if (adminSnap?.exists?.()) return true
  } catch {
    // ignore permission errors on admins doc
  }

  try {
    if (email) {
      const q = query(
        collection(db, 'team'),
        where('email', '==', email),
        where('isAdmin', '==', true)
      )
      const snap = await getDocs(q)
      if (!snap.empty) return true
    }
  } catch {
    // ignore permission errors on team collection
  }

  return false
}
