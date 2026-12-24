import { describe, it, expect, vi } from 'vitest'
import { STAFF_ROLES, getStaffRoleConfig, getStaffRoleForUser, isAdminEmail } from '../utils/adminConfig'

vi.mock('firebase/firestore', () => ({
  doc: vi.fn((_db, col, id) => ({ col, id })),
  getDoc: vi.fn(async (ref) => {
    if (ref?.col === 'staffRoles' && ref?.id === 'ops@protectgummies.com') {
      return { exists: () => true, data: () => ({ email: 'ops@protectgummies.com', role: 'operations', active: true }) }
    }
    if (ref?.col === 'staffRoles' && ref?.id === 'revoked@protectgummies.com') {
      return { exists: () => true, data: () => ({ email: 'revoked@protectgummies.com', role: 'operations', active: false }) }
    }
    return { exists: () => false, data: () => ({}) }
  }),
  collection: vi.fn(),
  query: vi.fn(),
  where: vi.fn(),
  getDocs: vi.fn(async () => ({ empty: true, docs: [] })),
}))

describe('Admin RBAC (Role-Based Access Control)', () => {
  it('enforces least-privilege permissions across all 5 staff roles', () => {
    expect(STAFF_ROLES.super_admin.canDelete).toBe(true)
    expect(STAFF_ROLES.super_admin.canManageTeam).toBe(true)
    expect(STAFF_ROLES.super_admin.canManageSettings).toBe(true)
    expect(STAFF_ROLES.super_admin.allowedTabs).toContain('team')
    expect(STAFF_ROLES.super_admin.allowedTabs).toContain('notifications')

    expect(STAFF_ROLES.operations.canShipBigship).toBe(true)
    expect(STAFF_ROLES.operations.canDelete).toBe(false)
    expect(STAFF_ROLES.operations.canManageTeam).toBe(false)
    expect(STAFF_ROLES.operations.allowedTabs).not.toContain('team')
    expect(STAFF_ROLES.operations.allowedTabs).not.toContain('coupons')

    expect(STAFF_ROLES.marketing.canSendNotifications).toBe(true)
    expect(STAFF_ROLES.marketing.canShipBigship).toBe(false)
    expect(STAFF_ROLES.marketing.canManageSettings).toBe(false)
    expect(STAFF_ROLES.marketing.allowedTabs).toContain('notifications')
    expect(STAFF_ROLES.marketing.allowedTabs).not.toContain('orders')
    expect(STAFF_ROLES.marketing.allowedTabs).not.toContain('team')

    expect(STAFF_ROLES.support.canShipBigship).toBe(false)
    expect(STAFF_ROLES.support.canManageOrders).toBe(false)
    expect(STAFF_ROLES.support.canDelete).toBe(false)
    expect(STAFF_ROLES.support.allowedTabs).toEqual(['orders', 'enquiries', 'reviews'])

    expect(STAFF_ROLES.viewer.allowedTabs).toEqual(['analytics'])
    expect(STAFF_ROLES.viewer.canDelete).toBe(false)
  })

  it('resolves super_admin for whitelisted emails and Firestore role for staff accounts', async () => {
    expect(isAdminEmail('protectllcuae@gmail.com')).toBe(true)
    expect(await getStaffRoleForUser({ email: 'protectllcuae@gmail.com', uid: 'u1' }, {})).toBe('super_admin')
    expect(await getStaffRoleForUser({ email: 'ops@protectgummies.com', uid: 'u2' }, {})).toBe('operations')
    expect(await getStaffRoleForUser({ email: 'revoked@protectgummies.com', uid: 'u3' }, {})).toBe(null)
    expect(await getStaffRoleForUser({ email: 'random@gmail.com', uid: 'u4' }, {})).toBe(null)
    expect(getStaffRoleConfig('unknown')).toBe(null)
  })
})
