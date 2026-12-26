import React, { useEffect, useMemo, useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import { Package, ShieldCheck, SlidersHorizontal, Trash2, Truck, CheckCircle2 } from 'lucide-react'
import { db } from '../firebase'
import { collection, query, where, getDocs } from 'firebase/firestore'
import { useProducts } from '../context/ProductContext'
import { useCampaign } from '../context/CampaignContext'
import {
  canCustomerCancelOrder,
  canCustomerRequestReturn,
  submitCustomerOrderCancellation,
  submitCustomerReturnRequest,
} from '../utils/inventory'
import { trackOrderCancelled } from '../utils/tracking'
import { useToast } from '../context/ToastContext'
import OrderStatusTracker, { resolveOrderStage } from '../components/OrderStatusTracker'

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

const ORDER_FILTERS = [
  { id: 'all', label: 'All Orders' },
  { id: 'active', label: 'In Progress' },
  { id: 'delivered', label: 'Delivered' },
  { id: 'closed', label: 'Cancelled & Returns' },
]

export default function CustomerDashboard() {
  const { currentUser, authReady, addToCart } = useOutletContext() || {}
  const { products } = useProducts()
  const { activePhase } = useCampaign()
  const { showToast } = useToast()

  const [orders, setOrders] = useState([])
  const [loading, setLoading] = useState(true)
  const [statusFilter, setStatusFilter] = useState('all')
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

  useEffect(() => {
    let mounted = true
    const loadOrders = async () => {
      if (!currentUser) {
        if (mounted) setLoading(false)
        return
      }
      setLoading(true)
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
        if (mounted) setOrders(userOrders)
      } catch (err) {
        console.error(err)
      } finally {
        if (mounted) setLoading(false)
      }
    }
    loadOrders()
    return () => {
      mounted = false
    }
  }, [currentUser])

  const orderBuckets = useMemo(() => {
    const counts = { all: orders.length, active: 0, delivered: 0, closed: 0 }
    for (const order of orders) {
      const stage = resolveOrderStage(order, trackingByOrder[order.id])
      if (stage.mode === 'special') counts.closed += 1
      else if (stage.stepIndex === 4) counts.delivered += 1
      else counts.active += 1
    }
    return counts
  }, [orders, trackingByOrder])

  const filteredOrders = useMemo(() => {
    if (statusFilter === 'all') return orders
    return orders.filter((order) => {
      const stage = resolveOrderStage(order, trackingByOrder[order.id])
      if (statusFilter === 'closed') return stage.mode === 'special'
      if (statusFilter === 'delivered') return stage.mode === 'normal' && stage.stepIndex === 4
      return stage.mode === 'normal' && stage.stepIndex < 4
    })
  }, [orders, statusFilter, trackingByOrder])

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
      let idToken = ''
      try {
        if (typeof currentUser?.getIdToken === 'function') {
          idToken = await currentUser.getIdToken()
        }
      } catch {
        idToken = ''
      }

      if (activeAction.type === 'cancel') {
        let res = null
        if (idToken) {
          try {
            const apiRes = await fetch(`/api/orders/${encodeURIComponent(order.id)}/cancel`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${idToken}`,
              },
              body: JSON.stringify({ reason: combinedReason }),
            })
            const apiData = await apiRes.json().catch(() => ({}))
            if (apiRes.ok && apiData?.ok) {
              res = apiData
              try {
                localStorage.removeItem('pls_products_cache')
              } catch {
                // ignore
              }
            } else if (apiRes.status !== 503 || apiData?.code !== 'SERVER_ADMIN_UNCONFIGURED') {
              throw new Error(apiData?.error || 'Unable to cancel order.')
            }
          } catch (apiErr) {
            if (apiErr?.message && !String(apiErr.message).includes('Failed to fetch')) {
              throw apiErr
            }
          }
        }
        if (!res) {
          res = await submitCustomerOrderCancellation(order, combinedReason, products)
        }
        trackOrderCancelled({
          orderId: order.id,
          total: order.total || 0,
          reason: combinedReason,
          cancelledBy: 'customer',
        })
        if (order.bigshipOrderId) {
          const cancelHeaders = { 'Content-Type': 'application/json' }
          if (idToken) cancelHeaders.Authorization = `Bearer ${idToken}`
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
        let handledByServer = false
        if (idToken) {
          try {
            const apiRes = await fetch(`/api/orders/${encodeURIComponent(order.id)}/return`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${idToken}`,
              },
              body: JSON.stringify({ reason: combinedReason }),
            })
            const apiData = await apiRes.json().catch(() => ({}))
            if (apiRes.ok && apiData?.ok) {
              handledByServer = true
            } else if (apiRes.status !== 503 || apiData?.code !== 'SERVER_ADMIN_UNCONFIGURED') {
              throw new Error(apiData?.error || 'Unable to submit return request.')
            }
          } catch (apiErr) {
            if (apiErr?.message && !String(apiErr.message).includes('Failed to fetch')) {
              throw apiErr
            }
          }
        }
        if (!handledByServer) {
          await submitCustomerReturnRequest(order, combinedReason)
        }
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

  const handleBuyAgain = (productObj) => {
    if (!addToCart || !productObj) return
    addToCart(productObj, 1)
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
        <div className="dashboard-card cd-guest-card">
          <h1>My Account</h1>
          <p className="cd-guest-sub">
            Sign in to view your profile, see live product delivery stages, and manage your orders.
          </p>
          <div className="dashboard-actions cd-guest-actions">
            <Link to="/login" className="btn btn-gold">
              Sign In to My Account
            </Link>
            <Link to="/login?mode=signup" className="btn btn-outline-dark">
              Create Free Account
            </Link>
          </div>
        </div>
      </section>
    )
  }

  return (
    <section className="dashboard-page">
      <div className="dashboard-card cd-shell">
        <Link className="pg-back-link cd-back-link" to="/">
          ← Back to home
        </Link>

        {/* Customer Profile Banner + Interactive KPI Pills */}
        <div className="cd-profile-banner">
          <div className="cd-profile-identity">
            <div className="dashboard-avatar cd-avatar">
              {(currentUser.displayName || currentUser.email || 'U')[0].toUpperCase()}
            </div>
            <div className="cd-profile-text">
              <span className="cd-member-pill">
                <ShieldCheck size={12} aria-hidden="true" />
                Verified Member
              </span>
              <h1>Welcome back{currentUser.displayName ? `, ${currentUser.displayName}` : ''}!</h1>
              <p>{currentUser.email}</p>
            </div>
          </div>

          <div className="cd-kpi-grid" role="group" aria-label="Order summary">
            <button
              type="button"
              className={`cd-kpi-card ${statusFilter === 'all' ? 'is-active' : ''}`}
              onClick={() => setStatusFilter('all')}
            >
              <Package size={16} aria-hidden="true" />
              <strong>{orderBuckets.all}</strong>
              <span>Total Orders</span>
            </button>
            <button
              type="button"
              className={`cd-kpi-card ${statusFilter === 'active' ? 'is-active' : ''}`}
              onClick={() => setStatusFilter('active')}
            >
              <Truck size={16} aria-hidden="true" />
              <strong>{orderBuckets.active}</strong>
              <span>In Progress</span>
            </button>
            <button
              type="button"
              className={`cd-kpi-card ${statusFilter === 'delivered' ? 'is-active' : ''}`}
              onClick={() => setStatusFilter('delivered')}
            >
              <CheckCircle2 size={16} aria-hidden="true" />
              <strong>{orderBuckets.delivered}</strong>
              <span>Delivered</span>
            </button>
          </div>
        </div>

        {/* Interactive Orders & Product State Section */}
        <div className="dashboard-section">
          <div className="cd-orders-head">
            <div>
              <h2>My Orders &amp; Product Status</h2>
              <p className="cd-orders-sub">
                Tap any stage on an order tracker to inspect live status, courier details, and product progress.
              </p>
            </div>
          </div>

          {orders.length > 0 && (
            <div className="cd-filter-tabs" role="tablist" aria-label="Filter orders by status">
              {ORDER_FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  role="tab"
                  aria-selected={statusFilter === f.id}
                  className={`cd-filter-tab ${statusFilter === f.id ? 'is-active' : ''}`}
                  onClick={() => setStatusFilter(f.id)}
                >
                  <span>{f.label}</span>
                  <span className="cd-filter-count">{orderBuckets[f.id]}</span>
                </button>
              ))}
            </div>
          )}

          {feedback && (
            <div
              role="status"
              className={`cd-feedback ${feedback.type === 'error' ? 'cd-feedback--error' : 'cd-feedback--success'}`}
            >
              {feedback.text}
            </div>
          )}

          {loading ? (
            <div className="cd-loading-state">Loading your orders and live product states...</div>
          ) : orders.length === 0 ? (
            <div className="dashboard-empty cd-empty-card">
              <Package size={32} color="#163829" aria-hidden="true" style={{ marginBottom: '10px', opacity: 0.7 }} />
              <p>You haven&apos;t placed any orders yet. Once you order, live product tracking will appear right here.</p>
              <Link to="/shop" className="btn btn-gold">Start Shopping</Link>
            </div>
          ) : filteredOrders.length === 0 ? (
            <div className="dashboard-empty cd-empty-card">
              <p>No orders match this status filter right now.</p>
              <button type="button" className="btn btn-outline-dark" onClick={() => setStatusFilter('all')}>
                Show All Orders ({orderBuckets.all})
              </button>
            </div>
          ) : (
            <div className="dashboard-orders">
              {filteredOrders.map((order) => {
                const isEditingThis = activeAction?.orderId === order.id
                return (
                  <OrderStatusTracker
                    key={order.id}
                    order={order}
                    catalogProducts={products}
                    liveTracking={trackingByOrder[order.id] || null}
                    trackingLoading={trackingLoadingId === order.id}
                    onTrackShipment={handleTrackShipment}
                    canCancel={canCustomerCancelOrder(order)}
                    canReturn={canCustomerRequestReturn(order)}
                    onOpenCancel={(id) => openActionModal(id, 'cancel')}
                    onOpenReturn={(id) => openActionModal(id, 'return')}
                    onBuyAgain={addToCart ? handleBuyAgain : null}
                    allowPurchase={Boolean(activePhase?.allowPurchase)}
                    isEditingAction={isEditingThis}
                    actionPanel={
                      isEditingThis ? (
                        <div className="ost-action-panel">
                          <div className="ost-action-panel__title">
                            {activeAction.type === 'cancel' ? 'Confirm Order Cancellation' : 'Submit Return Request'}
                          </div>
                          <div className="ost-action-panel__fields">
                            <select
                              value={selectedReason}
                              onChange={(e) => setSelectedReason(e.target.value)}
                              className="ost-action-input"
                              aria-label="Reason"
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
                              className="ost-action-input"
                            />
                            <div className="ost-action-panel__btns">
                              <button
                                type="button"
                                className="btn btn-outline-dark"
                                onClick={closeActionModal}
                                disabled={submittingAction}
                              >
                                Keep Order
                              </button>
                              <button
                                type="button"
                                className="btn btn-gold"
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
                      ) : null
                    }
                  />
                )
              })}
            </div>
          )}
        </div>

        {/* Quick Actions */}
        <div className="dashboard-section cd-footer-section">
          <h2>Quick Actions</h2>
          <div className="dashboard-actions">
            <Link to="/shop" className="btn btn-outline-dark">Browse Products</Link>
            <Link to="/cart" className="btn btn-outline-dark">View Cart</Link>
            <Link to="/contact" className="btn btn-outline-dark">Contact Support</Link>
          </div>
        </div>

        {/* Privacy & Data Rights */}
        <div className="dashboard-section cd-footer-section">
          <h2>Privacy &amp; Data Rights</h2>
          <p className="cd-privacy-sub">
            Manage your analytics/marketing cookie preferences or submit a self-service request to erase your account and personal records.
          </p>
          <div className="dashboard-actions">
            <button
              type="button"
              className="btn btn-outline-dark cd-icon-btn"
              onClick={() => window.dispatchEvent(new Event('pls:open-cookie-settings'))}
            >
              <SlidersHorizontal size={14} aria-hidden="true" />
              <span>Manage Cookie Settings</span>
            </button>
            <Link
              to={`/data-deletion?email=${encodeURIComponent(currentUser.email || '')}&name=${encodeURIComponent(currentUser.displayName || '')}`}
              className="btn btn-outline-dark cd-icon-btn cd-danger-link"
            >
              <Trash2 size={14} aria-hidden="true" />
              <span>Request Data Deletion</span>
            </Link>
          </div>
        </div>
      </div>
    </section>
  )
}
