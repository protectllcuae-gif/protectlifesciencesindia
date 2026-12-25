import React, { useEffect, useState } from 'react'
import { db } from '../../firebase'
import { collection, deleteDoc, doc, getDocs, updateDoc } from 'firebase/firestore'
import { Mail, Phone, Trash2, CheckCircle2, Clock } from 'lucide-react'
import { isReviewEnquiryCompany } from '../../utils/reviewStorage'

function formatEnquiryDate(raw) {
  if (!raw) return 'Recent'
  if (typeof raw?.toDate === 'function') return raw.toDate().toLocaleDateString('en-IN')
  if (raw?.seconds) return new Date(raw.seconds * 1000).toLocaleDateString('en-IN')
  const dt = new Date(raw)
  return Number.isNaN(dt.getTime()) ? 'Recent' : dt.toLocaleDateString('en-IN')
}

export default function EnquiriesManager({ permissions = { canDelete: true } } = {}) {
  const canDelete = permissions?.canDelete !== false
  const [enquiries, setEnquiries] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState(null)

  const fetchEnquiries = async () => {
    setError('')
    try {
      const snap = await getDocs(collection(db, 'enquiries'))
      const rows = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .filter((d) => !isReviewEnquiryCompany(d.company))
      rows.sort((a, b) => {
        const tA = a.createdAt?.seconds || (a.createdAt ? Date.parse(a.createdAt) / 1000 : 0) || 0
        const tB = b.createdAt?.seconds || (b.createdAt ? Date.parse(b.createdAt) / 1000 : 0) || 0
        return tB - tA
      })
      setEnquiries(rows)
    } catch (err) {
      setError(err?.message || 'Failed to load customer enquiries.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchEnquiries()
  }, [])

  const handleToggleStatus = async (item) => {
    if (busyId) return
    setBusyId(item.id)
    setError('')
    const nextStatus = item.status === 'resolved' ? 'new' : 'resolved'
    try {
      await updateDoc(doc(db, 'enquiries', item.id), {
        status: nextStatus,
        updatedAt: new Date().toISOString(),
      })
      setEnquiries((prev) => prev.map((e) => (e.id === item.id ? { ...e, status: nextStatus } : e)))
    } catch (err) {
      setError(err?.message || 'Failed to update enquiry status.')
    } finally {
      setBusyId(null)
    }
  }

  const handleDelete = async (id) => {
    if (busyId || !window.confirm('Delete this enquiry?')) return
    setBusyId(id)
    setError('')
    try {
      await deleteDoc(doc(db, 'enquiries', id))
      setEnquiries((prev) => prev.filter((e) => e.id !== id))
    } catch (err) {
      setError(err?.message || 'Failed to delete enquiry.')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div>
      {error && (
        <div role="alert" style={{ background: 'rgba(220,38,38,0.14)', border: '1px solid rgba(220,38,38,0.35)', color: '#fca5a5', padding: '12px 16px', borderRadius: '10px', marginBottom: '16px', fontSize: '13px' }}>
          {error}
        </div>
      )}

      <div className="admin-panel">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '10px' }}>
          <h2 className="admin-panel__title" style={{ margin: 0, borderBottom: 'none', paddingBottom: 0 }}>
            Customer Enquiries ({enquiries.length})
          </h2>
          <button type="button" className="admin-btn admin-btn--ghost admin-btn--sm" onClick={fetchEnquiries} disabled={loading}>
            Refresh
          </button>
        </div>

        {loading ? (
          <div className="spinner"></div>
        ) : enquiries.length === 0 ? (
          <p className="admin-new-empty-msg">No contact form enquiries submitted yet.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {enquiries.map((item) => {
              const isResolved = item.status === 'resolved'
              return (
                <div
                  key={item.id}
                  style={{
                    background: '#09281d',
                    borderRadius: '12px',
                    border: '1px solid rgba(16, 185, 129, 0.2)',
                    padding: '16px 18px',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', flexWrap: 'wrap' }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                        <strong style={{ color: '#e8c872', fontSize: '14px' }}>{item.name || 'Visitor'}</strong>
                        <span className={`admin-badge ${isResolved ? 'admin-badge--green' : 'admin-badge--yellow'}`}>
                          {isResolved ? 'Resolved' : 'New'}
                        </span>
                        <span style={{ fontSize: '11.5px', color: '#a0beb0' }}>{formatEnquiryDate(item.createdAt)}</span>
                      </div>
                      <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap', marginTop: '6px', fontSize: '12.5px', color: '#c8dad0' }}>
                        {item.company && (
                          <span style={{ color: '#e8c872', fontWeight: 600 }}>{item.company}</span>
                        )}
                        {item.email && (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                            <Mail size={13} /> {item.email}
                          </span>
                        )}
                        {item.phone && (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                            <Phone size={13} /> {item.phone}
                          </span>
                        )}
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => handleToggleStatus(item)}
                        className="admin-btn admin-btn--ghost admin-btn--sm"
                      >
                        {isResolved ? <Clock size={13} /> : <CheckCircle2 size={13} />}
                        {isResolved ? 'Reopen' : 'Mark Resolved'}
                      </button>
                      {canDelete && (
                        <button
                          type="button"
                          disabled={busyId === item.id}
                          onClick={() => handleDelete(item.id)}
                          className="admin-btn admin-btn--danger admin-btn--sm"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  </div>

                  {item.subject && (
                    <div style={{ marginTop: '10px', fontSize: '13px', fontWeight: 600, color: '#ffffff' }}>
                      {item.subject}
                    </div>
                  )}
                  <p style={{ margin: '6px 0 0', fontSize: '13px', color: '#d1fae5', lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>
                    {item.message || '—'}
                  </p>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
