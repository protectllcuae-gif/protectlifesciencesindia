/**
 * Shared Admin email whitelist across App, AuthPage, and Admin dashboard.
 */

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
