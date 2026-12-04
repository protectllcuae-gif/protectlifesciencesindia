import React, { useState } from 'react'
import { Download, ChevronDown, ChevronUp, Trash2, Truck } from 'lucide-react'
import { doc, updateDoc, deleteDoc } from 'firebase/firestore'
import { db } from '../../firebase'

const STATUS_OPTIONS = ['All', 'Pending', 'Processing', 'Shipped', 'Delivered', 'Cancelled']

const STATUS_BADGE_CLASS = {
  Pending: 'admin-badge--yellow',
  pending: 'admin-badge--yellow',
  Processing: 'admin-badge--blue',
  paid: 'admin-badge--green',
  Shipped: 'admin-badge--blue',
  Delivered: 'admin-badge--green',
  delivered: 'admin-badge--green',
  Cancelled: 'admin-badge--red',
  unpaid: 'admin-badge--red',
}

export default function OrdersManager({ orders, loading, onRefresh }) {
  const [filter, setFilter] = useState('All')
  const [expandedId, setExpandedId] = useState(null)
  const [trackingMap, setTrackingMap] = useState({})
  const [savingId, setSavingId] = useState(null)

  const normalizeStatus = (s) => (s ? String(s).toLowerCase() : 'pending')

  const filtered = orders.filter((o) => {
    if (filter === 'All') return true
    return normalizeStatus(o.status) === filter.toLowerCase()
  })

  const handleStatusChange = async (orderId, newStatus) => {
    setSavingId(orderId)
    try {
      await updateDoc(doc(db, 'orders', orderId), {
        status: newStatus,
        updatedAt: new Date().toISOString(),
      })
      if (onRefresh) await onRefresh()
    } catch (err) {
      console.error('Failed to update order status:', err)
    } finally {
      setSavingId(null)
    }
  }

  const handleSaveTracking = async (orderId) => {
    const tn = (trackingMap[orderId] || '').trim()
    if (!tn) return
    setSavingId(orderId)
    try {
      await updateDoc(doc(db, 'orders', orderId), {
        trackingNumber: tn,
        updatedAt: new Date().toISOString(),
      })
      if (onRefresh) await onRefresh()
    } catch (err) {
      console.error('Failed to save tracking number:', err)
    } finally {
      setSavingId(null)
    }
  }

  const handleDeleteOrder = async (orderId) => {
    if (!window.confirm('Delete this order permanently?')) return
    try {
      await deleteDoc(doc(db, 'orders', orderId))
      if (onRefresh) await onRefresh()
    } catch (err) {
      console.error('Failed to delete order:', err)
    }
  }

  const exportCSV = () => {
    const rows = [
      ['Order ID', 'Customer', 'Email', 'Phone', 'Items', 'Total', 'Payment Method', 'Payment ID', 'Status', 'Tracking', 'Date'],
      ...orders.map((o) => [
        o.id,
        `"${(o.name || o.customerName || '').replace(/"/g, '""')}"`,
        o.email || o.customerEmail || '',
        o.phone || o.customerPhone || '',
        `"${(o.items || []).map((i) => `${i.name} x${i.quantity}`).join(' | ').replace(/"/g, '""')}"`,
        o.total || 0,
        o.paymentMethod || 'WhatsApp / COD',
        o.paymentId || '',
        o.status || 'Pending',
        o.trackingNumber || '',
        o.createdAt?.toDate ? o.createdAt.toDate().toLocaleDateString('en-IN') : '—',
      ]),
    ]
    const csv = rows.map((r) => r.join(',')).join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'protect_life_sciences_orders.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="admin-panel">
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '12px', marginBottom: '20px' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
          {STATUS_OPTIONS.map((status) => {
            const count =
              status === 'All'
                ? orders.length
                : orders.filter((o) => normalizeStatus(o.status) === status.toLowerCase()).length
            const active = filter === status
            return (
              <button
                key={status}
                type="button"
                onClick={() => setFilter(status)}
                className={`admin-btn ${active ? 'admin-btn--gold' : 'admin-btn--ghost'} admin-btn--sm`}
              >
                {status} ({count})
              </button>
            )
          })}
        </div>

        <button type="button" onClick={exportCSV} className="admin-btn admin-btn--gold admin-btn--sm">
          <Download size={14} /> Export Ledger CSV
        </button>
      </div>

      {loading ? (
        <div className="admin-new-empty-msg">Loading orders...</div>
      ) : filtered.length === 0 ? (
        <div className="admin-new-empty-msg">No orders matching "{filter}".</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {filtered.map((ord) => {
            const isExpanded = expandedId === ord.id
            const badgeClass = STATUS_BADGE_CLASS[ord.status] || 'admin-badge--yellow'
            const customerName = ord.name || ord.customerName || 'Guest Customer'
            const customerEmail = ord.email || ord.customerEmail || '—'
            const dateStr = ord.createdAt?.toDate
              ? ord.createdAt.toDate().toLocaleDateString('en-IN')
              : ord.updatedAt
              ? new Date(ord.updatedAt).toLocaleDateString('en-IN')
              : '—'

            return (
              <div
                key={ord.id}
                style={{
                  background: '#09281d',
                  borderRadius: '12px',
                  border: '1px solid rgba(16, 185, 129, 0.2)',
                  overflow: 'hidden',
                }}
              >
                <div
                  onClick={() => setExpandedId(isExpanded ? null : ord.id)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '12px',
                    padding: '14px 18px',
                    cursor: 'pointer',
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ minWidth: '200px', flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                      <strong style={{ color: '#e8c872', fontSize: '13px' }}>
                        #{ord.id.slice(-8).toUpperCase()}
                      </strong>
                      <span className={`admin-badge ${badgeClass}`}>{ord.status || 'Pending'}</span>
                      {ord.paymentMethod && (
                        <span style={{ fontSize: '11px', color: '#a0beb0', fontWeight: 600 }}>
                          {ord.paymentMethod}
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: '12px', color: '#c8dad0', marginTop: '4px' }}>
                      {customerName} &bull; {customerEmail} &bull; {dateStr}
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '14px', color: '#ffffff' }}>
                    <strong style={{ fontSize: '15px' }}>
                      ₹{(ord.total || 0).toLocaleString('en-IN')}
                    </strong>
                    {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                  </div>
                </div>

                {isExpanded && (
                  <div style={{ padding: '16px 18px', borderTop: '1px solid rgba(16, 185, 129, 0.15)', background: '#04140e' }}>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px', marginBottom: '16px' }}>
                      <div>
                        <div style={{ fontSize: '10px', fontWeight: 700, color: '#10B981', textTransform: 'uppercase', letterSpacing: '1px' }}>
                          Shipping Address
                        </div>
                        <div style={{ fontSize: '13px', color: '#e2ede8', marginTop: '6px', lineHeight: 1.5 }}>
                          {ord.address || '—'}<br />
                          {ord.city}{ord.state ? `, ${ord.state}` : ''} {ord.pincode ? `- ${ord.pincode}` : ''}<br />
                          Phone: {ord.phone || ord.customerPhone || '—'}
                        </div>
                      </div>

                      <div>
                        <div style={{ fontSize: '10px', fontWeight: 700, color: '#10B981', textTransform: 'uppercase', letterSpacing: '1px' }}>
                          Items ({ord.items?.length || 0})
                        </div>
                        <ul style={{ margin: '6px 0 0', paddingLeft: '16px', fontSize: '13px', color: '#e2ede8' }}>
                          {(ord.items || []).map((item, idx) => (
                            <li key={idx}>
                              {item.name} &times; {item.quantity} (₹{(item.price || 0).toLocaleString('en-IN')})
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div>
                        <div style={{ fontSize: '10px', fontWeight: 700, color: '#10B981', textTransform: 'uppercase', letterSpacing: '1px' }}>
                          Payment &amp; Fulfillment
                        </div>
                        <div style={{ fontSize: '12.5px', color: '#c8dad0', marginTop: '6px' }}>
                          Payment ID: <code style={{ color: '#e8c872' }}>{ord.paymentId || 'N/A'}</code><br />
                          Coupon: <strong>{ord.couponCode || 'None'}</strong>
                        </div>
                      </div>
                    </div>

                    <div className="admin-form" style={{ display: 'flex', flexDirection: 'row', flexWrap: 'wrap', gap: '10px', alignItems: 'center', paddingTop: '12px', borderTop: '1px solid rgba(16, 185, 129, 0.15)' }}>
                      <label style={{ width: 'auto', flexDirection: 'row', alignItems: 'center', gap: '8px' }}>
                        Status:
                        <select
                          value={ord.status || 'Pending'}
                          disabled={savingId === ord.id}
                          onChange={(e) => handleStatusChange(ord.id, e.target.value)}
                          style={{ width: 'auto' }}
                        >
                          {STATUS_OPTIONS.filter((s) => s !== 'All').map((s) => (
                            <option key={s} value={s}>{s}</option>
                          ))}
                        </select>
                      </label>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: 1, minWidth: '220px' }}>
                        <Truck size={15} color="#10B981" />
                        <input
                          type="text"
                          placeholder={ord.trackingNumber || 'Enter tracking ID (e.g. EM123456789IN)'}
                          value={trackingMap[ord.id] ?? ord.trackingNumber ?? ''}
                          onChange={(e) => setTrackingMap({ ...trackingMap, [ord.id]: e.target.value })}
                        />
                        <button
                          type="button"
                          disabled={savingId === ord.id}
                          onClick={() => handleSaveTracking(ord.id)}
                          className="admin-btn admin-btn--gold admin-btn--sm"
                        >
                          Save
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleDeleteOrder(ord.id)}
                        className="admin-btn admin-btn--danger admin-btn--sm"
                      >
                        <Trash2 size={13} /> Delete
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
