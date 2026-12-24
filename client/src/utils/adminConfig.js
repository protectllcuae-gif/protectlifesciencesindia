/**
 * Shared Admin email whitelist, 5-role RBAC configuration, and Firestore
 * /staffRoles/{email} + legacy /admins/{uid} verification helpers.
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

export const STAFF_ROLES = {
  super_admin: {
    key: 'super_admin',
    label: 'Super Admin',
    badgeClass: 'admin-badge--green',
    description: 'Full access to all dashboard tabs, team roles, launch gate, Bigship dispatch, and deletions.',
    allowedTabs: [
      'analytics',
      'campaign',
      'notifications',
      'products',
      'bundles',
      'videos',
      'brochure',
      'orders',
      'enquiries',
      'categories',
      'brands',
      'coupons',
      'slides',
      'celebrities',
      'reviews',
      'blogs',
      'team',
    ],
    canDelete: true,
    canManageTeam: true,
    canManageSettings: true,
    canShipBigship: true,
    canManageOrders: true,
    canSendNotifications: true,
  },
  operations: {
    key: 'operations',
    label: 'Operations & Dispatch',
    badgeClass: 'admin-badge--blue',
    description: 'Manage orders, book Bigship AWB shipments, print delivery sheets, and update product stock. No deletions or team/settings changes.',
    allowedTabs: ['analytics', 'orders', 'products'],
    canDelete: false,
    canManageTeam: false,
    canManageSettings: false,
    canShipBigship: true,
    canManageOrders: true,
    canSendNotifications: true,
  },
  marketing: {
    key: 'marketing',
    label: 'Marketing & Content',
    badgeClass: 'admin-badge--yellow',
    description: 'Manage catalog, bundles, videos, coupons, hero slides, blogs, Early Access leads, and respectful WhatsApp reminders. No order edits or team/launch changes.',
    allowedTabs: [
      'analytics',
      'campaign',
      'notifications',
      'products',
      'bundles',
      'videos',
      'brochure',
      'categories',
      'brands',
      'coupons',
      'slides',
      'celebrities',
      'blogs',
    ],
    canDelete: false,
    canManageTeam: false,
    canManageSettings: false,
    canShipBigship: false,
    canManageOrders: false,
    canSendNotifications: true,
  },
  support: {
    key: 'support',
    label: 'Customer Support',
    badgeClass: 'admin-badge--blue',
    description: 'View orders & live Bigship tracking, moderate customer reviews, and respond to enquiries. No order dispatch, edits, or deletions.',
    allowedTabs: ['orders', 'enquiries', 'reviews'],
    canDelete: false,
    canManageTeam: false,
    canManageSettings: false,
    canShipBigship: false,
    canManageOrders: false,
    canSendNotifications: false,
  },
  viewer: {
    key: 'viewer',
    label: 'Analytics Viewer',
    badgeClass: 'admin-badge--yellow',
    description: 'Strictly read-only access to the Analytics Dashboard.',
    allowedTabs: ['analytics'],
    canDelete: false,
    canManageTeam: false,
    canManageSettings: false,
    canShipBigship: false,
    canManageOrders: false,
    canSendNotifications: false,
  },
}

export const STAFF_ROLE_LIST = Object.values(STAFF_ROLES)

export function getStaffRoleConfig(roleKey) {
  const normalized = String(roleKey || '').trim().toLowerCase()
  return STAFF_ROLES[normalized] || null
}

export function isAdminEmail(email) {
  if (!email) return false
  return ADMIN_EMAILS.includes(String(email).trim().toLowerCase())
}

/**
 * Resolves the active RBAC staff role for a signed-in Firebase user.
 * Returns a role key ('super_admin' | 'operations' | 'marketing' | 'support' | 'viewer') or null.
 */
export async function getStaffRoleForUser(user, db) {
  if (!user) return null
  const email = user.email?.trim().toLowerCase()
  if (isAdminEmail(email)) return 'super_admin'
  if (!db) return null

  if (email) {
    try {
      const roleSnap = await getDoc(doc(db, 'staffRoles', email))
      if (roleSnap?.exists?.()) {
        const data = roleSnap.data()
        if (data?.active !== false && STAFF_ROLES[data?.role]) {
          return data.role
        }
      }
    } catch {
      // ignore permission errors on staffRoles lookup
    }
  }

  try {
    const adminSnap = await getDoc(doc(db, 'admins', user.uid))
    if (adminSnap?.exists?.()) {
      const roleFromDoc = adminSnap.data()?.role
      return STAFF_ROLES[roleFromDoc] ? roleFromDoc : 'super_admin'
    }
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
      if (!snap.empty) {
        const docData = snap.docs[0]?.data?.() || {}
        return STAFF_ROLES[docData.accessRole] ? docData.accessRole : 'operations'
      }
    }
  } catch {
    // ignore permission errors on team collection
  }

  return null
}

export async function checkIsAdminUser(user, db) {
  const role = await getStaffRoleForUser(user, db)
  return Boolean(role)
}
