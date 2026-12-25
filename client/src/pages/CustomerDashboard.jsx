import React, { useEffect, useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import { db } from '../firebase'
import { collection, query, where, getDocs } from 'firebase/firestore'
import { useProducts } from '../context/ProductContext'
import {
  canCustomerCancelOrder,
  canCustomerRequestReturn,
  submitCustomerOrderCancellation,
  submitCustomerReturnRequest,
} from '../utils/inventory'
import { trackOrderCancelled } from '../utils/tracking'
import { useToast } from '../context/ToastContext'

const CANCEL_REASONS = [
  'Ordered by mistake',
  'Need to update delivery address / phone',
  'Changed my mind',
  'Delivery taking too long',
  'Other',
]

const RETURN_REASONS = [
  'Damaged bottle or broken seal',
  'Wrong item delivered',
  'Missing items from package',
  'Quality / flavour concern',
  'Other',
]

export default function CustomerDashboard() {
  const { currentUser, authReady } = useOutletContext() || {}
  const { products } = useProducts()
  const { showToast } = useToast()
  const [orders, setOrders] = useState([])
  const [loading, setLoading] = useState(true)
  const [activeAction, setActiveAction] = useState(null) // { orderId, type: 'cancel' | 'return' }
  const [selectedReason, setSelectedReason] = useState('')
  const [reasonDetails, setReasonDetails] = useState('')
  const [submittingAction, setSubmittingAction] = useState(false)
  const [feedback, setFeedback] = useState(null) // { type: 'success' | 'error', text }
  const [trackingByOrder, setTrackingByOrder] = useState({})
  const [trackingLoadingId, setTrackingLoadingId] = useState(null)

  const handleTrackShipment = async (order) => {
    setTrackingLoadingId(order.id)
    try {
      const qs = new URLSearchParams()
      if (order.bigshipOrderId) qs.set('customGlobalOrderId', order.bigshipOrderId)
      if (order.trackingNumber || order.trackingId) {
        qs.set('trackingNumber', order.trackingNumber || order.trackingId)
      }
      if (order.bigshipCourierId) qs.set('courierId', order.bigshipCourierId)
      const headers = {}
      try {
        const token = await currentUser?.getIdToken?.()
        if (token) headers.Authorization = `Bearer ${token}`
      } catch {
        // ignore in mock test envs
      }
      const res = await fetch(`/api/bigship/orders/track?${qs.toString()}`, { headers })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Live courier tracking not available yet.')
      }
      setTrackingByOrder((prev) => ({ ...prev, [order.id]: data.tracking }))
      showToast('Live shipment status updated.', 'info')
    } catch (err) {
      const msg = err?.message || 'Unable to fetch live tracking.'
      setFeedback({ type: 'error', text: msg })
      showToast(msg, 'warning')
    } finally {
      setTrackingLoadingId(null)
    }
  }

  const fetchOrders = async () => {
    if (authReady === false && !currentUser) {
    return (
      <section className="dashboard-page">
        <div className="dashboard-card">
          <h1>My Account</h1>
          <p>Checking account session...</p>
        </div>
      </section>
    )
  }

  if (!currentUser) { setLoading(false); return }
    try {
      const q = query(
        collection(db, 'orders'),
        where('userId', '==', currentUser.uid)
      )
      const snap = await getDocs(q)
      const userOrders = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
      userOrders.sort((a, b) => {
        const tA = a.createdAt?.seconds || 0
        const tB = b.createdAt?.seconds || 0
        return tB - tA
      })
      setOrders(userOrders)
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchOrders()
  }, [currentUser])

  const openActionModal = (orderId, type) => {
    setFeedback(null)
    setActiveAction({ orderId, type })
    setSelectedReason(type === 'cancel' ? CANCEL_REASONS[0] : RETURN_REASONS[0])
    setReasonDetails('')
  }

  const closeActionModal = () => {
    setActiveAction(null)
    setSelectedReason('')
    setReasonDetails('')
  }

  const handleConfirmOrderAction = async (order) => {
    if (!activeAction || submittingAction) return
    const combinedReason = [selectedReason, reasonDetails.trim()].filter(Boolean).join(' — ')
    setSubmittingAction(true)
    setFeedback(null)

    try {
      if (activeAction.type === 'cancel') {
        const res = await submitCustomerOrderCancellation(order, combinedReason, products)
        trackOrderCancelled({
          orderId: order.id,
          total: order.total || 0,
          reason: combinedReason,
          cancelledBy: 'customer',
        })
        if (order.bigshipOrderId) {
          const cancelHeaders = { 'Content-Type': 'application/json' }
          try {
            const token = await currentUser?.getIdToken?.()
            if (token) cancelHeaders.Authorization = `Bearer ${token}`
          } catch {
            // ignore
          }
          fetch('/api/bigship/orders/cancel', {
            method: 'POST',
            headers: cancelHeaders,
            body: JSON.stringify({
              customGlobalOrderId: order.bigshipOrderId,
              reason: combinedReason || 'Customer requested cancellation',
            }),
          }).catch(() => {})
        }
        setOrders((prev) =>
          prev.map((o) =>
            o.id === order.id
              ? { ...o, status: 'Cancelled', cancelReason: combinedReason, stockRestored: res.stockRestored }
              : o
          )
        )
        const cancelText = `Order #${order.id.slice(-6).toUpperCase()} cancelled cleanly and inventory stock updated.`
        setFeedback({ type: 'success', text: cancelText })
        showToast(cancelText, 'info')
      } else {
        await submitCustomerReturnRequest(order, combinedReason)
        setOrders((prev) =>
          prev.map((o) =>
            o.id === order.id
              ? { ...o, status: 'Return Requested', returnReason: combinedReason }
              : o
          )
        )
        const returnText = `Return request submitted for Order #${order.id.slice(-6).toUpperCase()}. Our team will review and coordinate pickup shortly.`
        setFeedback({ type: 'success', text: returnText })
        showToast('Return request submitted successfully.', 'success')
      }
      closeActionModal()
    } catch (err) {
      const errMsg = err?.message || 'Unable to update order right now. Please try again.'
      setFeedback({ type: 'error', text: errMsg })
      showToast(errMsg, 'error')
    } finally {
      setSubmittingAction(false)
    }
  }

  if (authReady === false && !currentUser) {
    return (
      <section className="dashboard-page">
        <div className="dashboard-card">
          <h1>My Account</h1>
          <p>Checking account session...</p>
        </div>
      </section>
    )
  }

  if (!currentUser) {
    return (
      <section className="dashboard-page">
        <div className="dashboard-card">
          <h1>My Account</h1>
          <p>Please <Link to="/login">log in</Link> to view your dashboard.</p>
        </div>
      </section>
    )
  }

  return (
    <section className="dashboard-page">
      <div className="dashboard-card">
        <Link className="pg-back-link" to="/" style={{ display: 'inline-block', marginBottom: '20px', color: 'var(--green-mid)', textDecoration: 'none', fontWeight: 600 }}>← Back to home</Link>
        <div className="dashboard-welcome">
          <div className="dashboard-avatar">{(currentUser.displayName || currentUser.email || 'U')[0].toUpperCase()}</div>
          <div>
            <h1>Welcome back{currentUser.displayName ? `, ${currentUser.displayName}` : ''}!</h1>
            <p>{currentUser.email}</p>
          </div>
        </div>

        <div className="dashboard-section">
          <h2>My Orders</h2>
          {feedback && (
            <div
              role="status"
              style={{
                marginBottom: '16px',
                padding: '12px 16px',
                borderRadius: '10px',
                fontSize: '13.5px',
                fontWeight: 500,
                background: feedback.type === 'error' ? 'rgba(185, 28, 28, 0.1)' : 'rgba(22, 163, 74, 0.12)',
                color: feedback.type === 'error' ? '#b91c1c' : '#15803d',
                border: `1px solid ${feedback.type === 'error' ? 'rgba(185, 28, 28, 0.25)' : 'rgba(22, 163, 74, 0.3)'}`,
              }}
            >
              {feedback.text}
            </div>
          )}
          {loading ? (
            <p>Loading orders...</p>
          ) : orders.length === 0 ? (
            <div className="dashboard-empty">
              <p>No orders yet.</p>
              <Link to="/shop" className="btn btn-gold">Start Shopping</Link>
            </div>
          ) : (
            <div className="dashboard-orders">
              {orders.map((order) => {
                const statusSlug = String(order.status || 'pending').toLowerCase().replace(/\s+/g, '-')
                const showCancel = canCustomerCancelOrder(order)
                const showReturn = canCustomerRequestReturn(order)
                const isEditingThis = activeAction?.orderId === order.id
                return (
                  <div key={order.id} className="dashboard-order-item" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '12px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
                      <div className="dashboard-order-info">
                        <h3 className="dashboard-order-id">Order #{order.id.slice(-6).toUpperCase()}</h3>
                        <p className="dashboard-order-date">
                          {(order.createdAt?.toDate
                            ? order.createdAt.toDate()
                            : order.createdAt?.seconds
                              ? new Date(order.createdAt.seconds * 1000)
                              : order.createdAt
                                ? new Date(order.createdAt)
                                : order.updatedAt
                                  ? new Date(order.updatedAt)
                                  : null
                          )?.toLocaleDateString('en-IN') || 'Recent'}
                          {order.courierPartner ? ` · ${order.courierPartner}` : ''}
                          {(order.trackingNumber || order.trackingId) ? ` · Tracking: ${order.trackingNumber || order.trackingId}` : ''}
                        </p>
                      </div>
                      <div className="dashboard-order-items">
                        {order.items?.map((item, idx) => (
                          <span key={item.slug || idx} className="dashboard-order-badge">{item.name} &times; {item.quantity}</span>
                        ))}
                      </div>
                      <div className="dashboard-order-total">
                        <strong>&#8377;{order.total?.toLocaleString()}</strong>
                        <span className={`dashboard-order-status status-${order.status} status-${statusSlug}`}>{order.status}</span>
                      </div>
                    </div>

                    {(order.cancelReason || order.returnReason || order.returnResolutionNote) && (
                      <div style={{ fontSize: '12.5px', color: '#4b5563', background: 'rgba(15, 23, 42, 0.04)', padding: '8px 12px', borderRadius: '8px' }}>
                        {order.cancelReason && <div><strong>Cancellation Reason:</strong> {order.cancelReason}</div>}
                        {order.returnReason && <div><strong>Return Reason:</strong> {order.returnReason}</div>}
                        {order.returnResolutionNote && <div><strong>Admin Update:</strong> {order.returnResolutionNote}</div>}
                      </div>
                    )}

                    {(showCancel || showReturn || order.bigshipOrderId || order.trackingNumber || order.trackingId) && !isEditingThis && (
                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', flexWrap: 'wrap' }}>
                        {(order.bigshipOrderId || order.trackingNumber || order.trackingId) && (
                          <button
                            type="button"
                            className="btn btn-outline-dark"
                            style={{ fontSize: '12px', padding: '7px 14px', borderColor: '#163829', color: '#163829' }}
                            disabled={trackingLoadingId === order.id}
                            onClick={() => handleTrackShipment(order)}
                          >
                            {trackingLoadingId === order.id ? 'Checking Tracking...' : 'Track Live Shipment'}
                          </button>
                        )}
                        {showCancel && (
                          <button
                            type="button"
                            className="btn btn-outline-dark"
                            style={{ fontSize: '12px', padding: '7px 14px', borderColor: '#dc2626', color: '#dc2626' }}
                            onClick={() => openActionModal(order.id, 'cancel')}
                          >
                            Cancel Order
                          </button>
                        )}
                        {showReturn && (
                          <button
                            type="button"
                            className="btn btn-outline-dark"
                            style={{ fontSize: '12px', padding: '7px 14px', borderColor: '#b45309', color: '#b45309' }}
                            onClick={() => openActionModal(order.id, 'return')}
                          >
                            Request Return
                          </button>
                        )}
                      </div>
                    )}

                    {trackingByOrder[order.id] && (
                      <div style={{ background: 'rgba(22, 56, 41, 0.06)', border: '1px solid rgba(22, 56, 41, 0.18)', borderRadius: '10px', padding: '12px 14px', fontSize: '12.5px', color: '#163829' }}>
                        <div>
                          <strong>Live Courier Status:</strong> {trackingByOrder[order.id].order_status || 'In Transit'} &bull;{' '}
                          <strong>Courier:</strong> {trackingByOrder[order.id].courier_name || order.courierPartner || 'Bigship'} &bull;{' '}
                          <strong>AWB:</strong> {trackingByOrder[order.id].tracking_number || order.trackingNumber || 'Assigned'}
                        </div>
                        {Array.isArray(trackingByOrder[order.id].checkpoints) && trackingByOrder[order.id].checkpoints.length > 0 && (
                          <ul style={{ margin: '8px 0 0', paddingLeft: '18px', color: '#374151' }}>
                            {trackingByOrder[order.id].checkpoints.slice(0, 5).map((cp, idx) => (
                              <li key={idx}>
                                {cp.order_status || cp.tag} — {cp.message}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}

                    {isEditingThis && (
                      <div style={{ background: 'rgba(22, 56, 41, 0.05)', border: '1px solid rgba(201, 168, 76, 0.4)', borderRadius: '10px', padding: '14px' }}>
                        <div style={{ fontSize: '13px', fontWeight: 700, marginBottom: '10px', color: '#163829' }}>
                          {activeAction.type === 'cancel' ? 'Confirm Order Cancellation' : 'Submit Return Request'}
                        </div>
                        <div style={{ display: 'grid', gap: '10px' }}>
                          <select
                            value={selectedReason}
                            onChange={(e) => setSelectedReason(e.target.value)}
                            style={{ padding: '9px 12px', borderRadius: '8px', border: '1px solid #d1d5db', fontSize: '13px', background: '#fff' }}
                          >
                            {(activeAction.type === 'cancel' ? CANCEL_REASONS : RETURN_REASONS).map((r) => (
                              <option key={r} value={r}>{r}</option>
                            ))}
                          </select>
                          <input
                            type="text"
                            value={reasonDetails}
                            onChange={(e) => setReasonDetails(e.target.value)}
                            placeholder="Additional details (optional)"
                            style={{ padding: '9px 12px', borderRadius: '8px', border: '1px solid #d1d5db', fontSize: '13px' }}
                          />
                          <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
                            <button
                              type="button"
                              className="btn btn-outline-dark"
                              style={{ fontSize: '12px', padding: '7px 14px' }}
                              onClick={closeActionModal}
                              disabled={submittingAction}
                            >
                              Keep Order
                            </button>
                            <button
                              type="button"
                              className="btn btn-gold"
                              style={{ fontSize: '12px', padding: '7px 16px' }}
                              onClick={() => handleConfirmOrderAction(order)}
                              disabled={submittingAction}
                            >
                              {submittingAction
                                ? 'Updating...'
                                : activeAction.type === 'cancel'
                                  ? 'Confirm Cancel'
                                  : 'Submit Return Request'}
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
        <div className="dashboard-section">
          <h2>Quick Actions</h2>
          <div className="dashboard-actions">
            <Link to="/shop" className="btn btn-outline-dark">Browse Products</Link>
            <Link to="/cart" className="btn btn-outline-dark">View Cart</Link>
            <Link to="/contact" className="btn btn-outline-dark">Contact Support</Link>
          </div>
        </div>

        <div className="dashboard-section" style={{ borderTop: '1px solid rgba(22, 56, 41, 0.12)', paddingTop: '20px' }}>
          <h2>Privacy &amp; Data Rights</h2>
          <p style={{ fontSize: '13.5px', color: '#4b5563', marginBottom: '14px' }}>
            Manage your analytics/marketing cookie preferences or submit a self-service request to erase your account and personal records.
          </p>
          <div className="dashboard-actions">
            <button
              type="button"
              className="btn btn-outline-dark"
              onClick={() => window.dispatchEvent(new Event('pls:open-cookie-settings'))}
            >
              Manage Cookie Settings
            </button>
            <Link
              to={`/data-deletion?email=${encodeURIComponent(currentUser.email || '')}&name=${encodeURIComponent(currentUser.displayName || '')}`}
              className="btn btn-outline-dark"
              style={{ borderColor: '#b91c1c', color: '#b91c1c' }}
            >
              Request Data Deletion
            </Link>
          </div>
        </div>
      </div>
    </section>
  )
}