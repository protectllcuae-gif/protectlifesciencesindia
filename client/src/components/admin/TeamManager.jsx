import React, { useState, useEffect } from 'react'
import { Plus, Trash, Shield, CheckCircle2, AlertCircle } from 'lucide-react'
import { db } from '../../firebase'
import {
  collection,
  getDocs,
  addDoc,
  deleteDoc,
  updateDoc,
  setDoc,
  doc,
} from 'firebase/firestore'
import { STAFF_ROLES, STAFF_ROLE_LIST, getStaffRoleConfig } from '../../utils/adminConfig'

const ROLE_OPTIONS = [
  { key: 'none', label: 'No Dashboard Access (Directory Only)' },
  ...STAFF_ROLE_LIST.map((r) => ({ key: r.key, label: r.label })),
]

export default function TeamManager() {
  const [team, setTeam] = useState([])
  const [loading, setLoading] = useState(true)

  const [name, setName] = useState('')
  const [role, setRole] = useState('')
  const [email, setEmail] = useState('')
  const [accessRole, setAccessRole] = useState('operations')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  const syncStaffRoleDoc = async ({ memberEmail, memberName, memberDesignation, nextAccessRole }) => {
    const cleanEmail = String(memberEmail || '').trim().toLowerCase()
    if (!cleanEmail) return
    const roleDocRef = doc(db, 'staffRoles', cleanEmail)
    if (nextAccessRole && nextAccessRole !== 'none' && STAFF_ROLES[nextAccessRole]) {
      await setDoc(
        roleDocRef,
        {
          email: cleanEmail,
          name: memberName || '',
          designation: memberDesignation || '',
          role: nextAccessRole,
          active: true,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      )
    } else {
      await deleteDoc(roleDocRef).catch(() => {})
    }
  }

  const fetchTeam = async () => {
    setError('')
    try {
      const [teamSnap, rolesSnap] = await Promise.all([
        getDocs(collection(db, 'team')),
        getDocs(collection(db, 'staffRoles')).catch(() => null),
      ])
      const roleByEmail = new Map()
      if (rolesSnap) {
        rolesSnap.docs.forEach((d) => {
          const data = d.data() || {}
          const key = String(data.email || d.id || '').trim().toLowerCase()
          if (key && data.active !== false && STAFF_ROLES[data.role]) {
            roleByEmail.set(key, data.role)
          }
        })
      }
      const list = teamSnap.docs.map((d) => {
        const data = d.data() || {}
        const cleanEmail = String(data.email || '').trim().toLowerCase()
        const resolvedRole =
          roleByEmail.get(cleanEmail) ||
          (STAFF_ROLES[data.accessRole] ? data.accessRole : data.isAdmin ? 'operations' : 'none')
        return {
          id: d.id,
          ...data,
          email: cleanEmail,
          accessRole: resolvedRole,
          isAdmin: resolvedRole !== 'none',
        }
      })
      setTeam(list)
    } catch (err) {
      console.error('Error fetching team:', err)
      setError(err?.message || 'Failed to load staff profiles.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchTeam()
  }, [])

  const handleAdd = async (e) => {
    e.preventDefault()
    if (!name || !role || !email) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const cleanEmail = email.trim().toLowerCase()
      const hasAccess = accessRole !== 'none' && Boolean(STAFF_ROLES[accessRole])
      const existingMember = team.find((m) => String(m.email || '').trim().toLowerCase() === cleanEmail)
      const memberPayload = {
        name: name.trim(),
        role: role.trim(),
        email: cleanEmail,
        accessRole: hasAccess ? accessRole : 'none',
        isAdmin: hasAccess,
        updatedAt: new Date().toISOString(),
      }
      if (existingMember) {
        await updateDoc(doc(db, 'team', existingMember.id), memberPayload)
        setTeam((prev) => prev.map((m) => (m.id === existingMember.id ? { ...m, ...memberPayload } : m)))
      } else {
        const docRef = await addDoc(collection(db, 'team'), memberPayload)
        setTeam((prev) => [...prev, { id: docRef.id, ...memberPayload }])
      }
      await syncStaffRoleDoc({
        memberEmail: cleanEmail,
        memberName: memberPayload.name,
        memberDesignation: memberPayload.role,
        nextAccessRole: memberPayload.accessRole,
      })
      setName('')
      setRole('')
      setEmail('')
      setAccessRole('operations')
      const roleLabel = getStaffRoleConfig(memberPayload.accessRole)?.label || 'Directory Only'
      setNotice(
        `${existingMember ? 'Updated' : 'Saved'} ${memberPayload.name} (${cleanEmail}) with role: ${roleLabel}. They can now sign in at /admin-login using Email/Password or Google Sign-In.`
      )
    } catch (err) {
      console.error('Error adding team member:', err)
      setError(err?.message || 'Failed to add team member.')
    } finally {
      setBusy(false)
    }
  }

  const handleDelete = async (member) => {
    if (!window.confirm(`Delete ${member.name} and revoke any dashboard access?`)) return
    setError('')
    setNotice('')
    try {
      await deleteDoc(doc(db, 'team', member.id))
      await syncStaffRoleDoc({ memberEmail: member.email, nextAccessRole: 'none' })
      setTeam((prev) => prev.filter((t) => t.id !== member.id))
      setNotice(`Removed ${member.name} and revoked dashboard permissions.`)
    } catch (err) {
      console.error('Error deleting team member:', err)
      setError(err?.message || 'Failed to delete team member.')
    }
  }

  const handleRoleChange = async (member, nextAccessRole) => {
    setError('')
    setNotice('')
    try {
      const hasAccess = nextAccessRole !== 'none' && Boolean(STAFF_ROLES[nextAccessRole])
      await updateDoc(doc(db, 'team', member.id), {
        accessRole: hasAccess ? nextAccessRole : 'none',
        isAdmin: hasAccess,
        updatedAt: new Date().toISOString(),
      })
      await syncStaffRoleDoc({
        memberEmail: member.email,
        memberName: member.name,
        memberDesignation: member.role,
        nextAccessRole: hasAccess ? nextAccessRole : 'none',
      })
      setTeam((prev) =>
        prev.map((t) =>
          t.id === member.id
            ? { ...t, accessRole: hasAccess ? nextAccessRole : 'none', isAdmin: hasAccess }
            : t
        )
      )
      const label = getStaffRoleConfig(nextAccessRole)?.label || 'No Dashboard Access'
      setNotice(`Updated ${member.email} to "${label}". Enforced immediately in Firestore & Backend APIs.`)
    } catch (err) {
      console.error('Error updating role:', err)
      setError(err?.message || 'Failed to update staff role.')
    }
  }

  const selectedRolePreview = getStaffRoleConfig(accessRole)

  return (
    <div className="admin-panel">
      <h2 className="admin-panel__title">Role-Based Access Control (RBAC) &amp; Team</h2>
      <p style={{ color: 'rgba(255,255,255,0.62)', fontSize: '13px', marginBottom: '12px', lineHeight: 1.5 }}>
        Grant staff limited, least-privilege dashboard access. Roles are enforced across the Admin UI,
        Firebase Firestore Security Rules, Storage Rules, and Bigship / WhatsApp backend APIs.
      </p>
      <div
        style={{
          background: 'rgba(232, 200, 114, 0.1)',
          border: '1px solid rgba(232, 200, 114, 0.28)',
          borderRadius: '8px',
          padding: '10px 12px',
          marginBottom: '18px',
          fontSize: '12px',
          color: '#fde68a',
          lineHeight: 1.45,
        }}
      >
        <strong>How staff sign in:</strong> After assigning a role below, ask the staff member to open <code>/admin-login</code> and sign in using either <strong>Continue with Google</strong> (matching their assigned email) or their Firebase Email/Password account.
      </div>

      {/* Role Permission Reference Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
          gap: '10px',
          marginBottom: '22px',
        }}
      >
        {STAFF_ROLE_LIST.map((r) => (
          <div
            key={r.key}
            style={{
              background: '#082319',
              border: '1px solid rgba(16, 185, 129, 0.22)',
              borderRadius: '10px',
              padding: '12px',
            }}
          >
            <span className={`admin-badge ${r.badgeClass}`} style={{ fontSize: '9.5px', padding: '2px 7px' }}>
              {r.label}
            </span>
            <p style={{ margin: '8px 0 0', fontSize: '11.5px', color: '#bdd3c7', lineHeight: 1.45 }}>
              {r.description}
            </p>
          </div>
        ))}
      </div>

      {notice && (
        <div
          role="status"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            background: 'rgba(16,185,129,0.14)',
            border: '1px solid rgba(16,185,129,0.35)',
            color: '#a7f3d0',
            padding: '10px 14px',
            borderRadius: '8px',
            marginBottom: '16px',
            fontSize: '12.5px',
          }}
        >
          <CheckCircle2 size={15} /> {notice}
        </div>
      )}

      {error && (
        <div
          role="alert"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            background: 'rgba(220,38,38,0.14)',
            border: '1px solid rgba(220,38,38,0.35)',
            color: '#fca5a5',
            padding: '10px 14px',
            borderRadius: '8px',
            marginBottom: '16px',
            fontSize: '12.5px',
          }}
        >
          <AlertCircle size={15} /> {error}
        </div>
      )}

      {loading ? (
        <div className="spinner"></div>
      ) : (
        <div className="admin-form-grid-2">
          <div>
            <form className="admin-form" onSubmit={handleAdd}>
              <h3 style={{ fontSize: '16px', fontWeight: '600', marginBottom: '12px', color: '#e8c872' }}>
                Assign Staff Member &amp; Role
              </h3>

              <label>
                Full Name *
                <input
                  type="text"
                  placeholder="e.g. Priya Deshmukh"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </label>

              <label>
                Job Title / Designation *
                <input
                  type="text"
                  placeholder="e.g. Dispatch Manager"
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  required
                />
              </label>

              <label>
                Login Email Address *
                <input
                  type="email"
                  placeholder="e.g. dispatch@protectgummies.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </label>

              <label>
                Dashboard Access Role *
                <select value={accessRole} onChange={(e) => setAccessRole(e.target.value)}>
                  {ROLE_OPTIONS.map((opt) => (
                    <option key={opt.key} value={opt.key}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              {selectedRolePreview && (
                <div
                  style={{
                    fontSize: '11.5px',
                    color: '#a7f3d0',
                    background: 'rgba(16, 185, 129, 0.1)',
                    border: '1px solid rgba(16, 185, 129, 0.25)',
                    borderRadius: '8px',
                    padding: '9px 11px',
                    lineHeight: 1.45,
                  }}
                >
                  <strong>Permissions:</strong> {selectedRolePreview.description}
                </div>
              )}

              <button type="submit" className="admin-btn admin-btn--gold" style={{ marginTop: '8px' }} disabled={busy}>
                {busy ? 'Saving...' : <><Plus size={16} /> Add &amp; Assign Role</>}
              </button>
            </form>
          </div>

          <div>
            <h3 style={{ fontSize: '16px', fontWeight: '600', marginBottom: '16px', color: '#e6edf3' }}>
              Active Staff &amp; Permissions ({team.length})
            </h3>
            <div className="admin-table-wrap admin-desktop-only">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Staff Member</th>
                    <th>Assigned Access Role</th>
                    <th>Remove</th>
                  </tr>
                </thead>
                <tbody>
                  {team.map((t) => {
                    const cfg = getStaffRoleConfig(t.accessRole)
                    return (
                      <tr key={t.id}>
                        <td>
                          <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                            <Shield
                              size={18}
                              style={{ color: cfg ? '#e8c872' : 'rgba(255,255,255,0.35)', flexShrink: 0 }}
                            />
                            <div>
                              <strong style={{ display: 'block', fontSize: '13px', color: '#e6edf3' }}>
                                {t.name}
                              </strong>
                              <span style={{ display: 'block', fontSize: '11px', color: 'rgba(255,255,255,0.5)' }}>
                                {t.role} &bull; {t.email}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                            <select
                              aria-label={`Access role for ${t.name}`}
                              value={t.accessRole || 'none'}
                              onChange={(e) => handleRoleChange(t, e.target.value)}
                              style={{
                                padding: '6px 8px',
                                borderRadius: '6px',
                                background: '#071c14',
                                color: '#e6edf3',
                                border: '1px solid rgba(16,185,129,0.3)',
                                fontSize: '12px',
                              }}
                            >
                              {ROLE_OPTIONS.map((opt) => (
                                <option key={opt.key} value={opt.key}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                            {cfg && (
                              <span className={`admin-badge ${cfg.badgeClass}`} style={{ width: 'fit-content', fontSize: '8.5px', padding: '2px 6px' }}>
                                {cfg.allowedTabs.length} tab{cfg.allowedTabs.length === 1 ? '' : 's'}
                              </span>
                            )}
                          </div>
                        </td>
                        <td>
                          <button
                            type="button"
                            className="admin-btn admin-btn--danger admin-btn--sm"
                            onClick={() => handleDelete(t)}
                            title="Delete Profile & Revoke Access"
                            style={{ padding: '6px 8px' }}
                          >
                            <Trash size={12} />
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                  {team.length === 0 && (
                    <tr>
                      <td colSpan="3" style={{ textAlign: 'center', padding: '24px' }}>
                        No staff profiles added yet. Add a member on the left to grant limited dashboard access.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="admin-mobile-only admin-team-cards">
              {team.map((t) => {
                const cfg = getStaffRoleConfig(t.accessRole)
                return (
                  <div key={t.id} className="admin-team-card">
                    <div className="admin-team-card__header">
                      <div className="admin-team-card__profile">
                        <Shield size={18} style={{ color: cfg ? '#e8c872' : 'rgba(255,255,255,0.4)', flexShrink: 0 }} />
                        <div>
                          <strong className="admin-team-card__name">{t.name}</strong>
                          <span className="admin-team-card__email">{t.email}</span>
                        </div>
                      </div>
                      <div className="admin-team-card__actions">
                        <button
                          type="button"
                          className="admin-btn admin-btn--danger admin-btn--sm"
                          onClick={() => handleDelete(t)}
                          title="Delete Profile"
                          style={{ padding: '6px 8px' }}
                        >
                          <Trash size={12} />
                        </button>
                      </div>
                    </div>
                    <div className="admin-team-card__divider"></div>
                    <div className="admin-team-card__footer" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '8px' }}>
                      <span className="admin-team-card__role">{t.role}</span>
                      <select
                        aria-label={`Access role for ${t.name}`}
                        value={t.accessRole || 'none'}
                        onChange={(e) => handleRoleChange(t, e.target.value)}
                        style={{
                          padding: '7px 8px',
                          borderRadius: '6px',
                          background: '#071c14',
                          color: '#e6edf3',
                          border: '1px solid rgba(16,185,129,0.3)',
                          fontSize: '12px',
                        }}
                      >
                        {ROLE_OPTIONS.map((opt) => (
                          <option key={opt.key} value={opt.key}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )
              })}
              {team.length === 0 && (
                <div style={{ textAlign: 'center', padding: '24px', color: 'rgba(255,255,255,0.4)' }}>
                  No staff profiles added yet.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
