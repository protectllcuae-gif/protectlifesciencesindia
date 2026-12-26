import React, { useEffect, useMemo, useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import {
  CheckCircle2,
  Heart,
  MapPin,
  Package,
  Save,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Trash2,
  Truck,
} from 'lucide-react'
import { db } from '../firebase'
import { collection, doc, getDoc, getDocs, query, serverTimestamp, setDoc, where } from 'firebase/firestore'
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

const INDIAN_STATES = [
  'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Delhi', 'Goa',
  'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jammu and Kashmir', 'Jharkhand', 'Karnataka',
  'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland',
  'Odisha', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura',
  'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
]

export default function CustomerDashboard() {
  const { currentUser, authReady, addToCart } = useOutletContext() || {}
  const { products } = useProducts()
  const { activePhase, wishlistSlugs, toggleWishlist } = useCampaign()
  const { showToast } = useToast()

  const [activeTab, setActiveTab] = useState('orders') // 'orders' | 'address' | 'wishlist' | 'privacy'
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

  const [addressForm, setAddressForm] = useState({
    name: '',
    phone: '',
    address: '',
    city: '',
    state: 'Maharashtra',
    pincode: '',
  })
  const [addressLoading, setAddressLoading] = useState(false)
  const [addressSaving, setAddressSaving] = useState(false)
  const [addressError, setAddressError] = useState('')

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
    const loadProfileAndOrders = async () => {
      if (!currentUser) {
        if (mounted) setLoading(false)
        return
      }
      setLoading(true)
      setAddressLoading(true)
      try {
        const [ordersSnap, profileSnap] = await Promise.all([
          getDocs(query(collection(db, 'orders'), where('userId', '==', currentUser.uid))),
          getDoc(doc(db, 'customers', currentUser.uid)).catch(() => null),
        ])
        if (!mounted) return

        const userOrders = ordersSnap.docs.map((d) => ({ id: d.id, ...d.data() }))
        userOrders.sort((a, b) => {
          const tA = a.createdAt?.seconds || 0
          const tB = b.createdAt?.seconds || 0
          return tB - tA
        })
        setOrders(userOrders)

        const profileData = profileSnap?.exists?.() ? profileSnap.data() : {}
        const latestOrder = userOrders[0] || {}
        setAddressForm({
          name: profileData.name || currentUser.displayName || latestOrder.name || '',
          phone: profileData.phone || latestOrder.phone || '',
          address: profileData.address || latestOrder.address || '',
          city: profileData.city || latestOrder.city || '',
          state: profileData.state || latestOrder.state || 'Maharashtra',
          pincode: profileData.pincode || latestOrder.pincode || '',
        })
      } catch (err) {
        console.error(err)
      } finally {
        if (mounted) {
          setLoading(false)
          setAddressLoading(false)
        }
      }
    }
    loadProfileAndOrders()
    return () => {
      mounted = false
    }
  }, [currentUser])

  const handleSaveAddress = async (e) => {
    e.preventDefault()
    setAddressError('')
    const cleanName = addressForm.name.trim()
    const cleanPhone = addressForm.phone.trim()
    const cleanAddress = addressForm.address.trim()
    const cleanCity = addressForm.city.trim()
    const cleanPincode = addressForm.pincode.trim()
    const cleanState = addressForm.state.trim() || 'Maharashtra'

    if (cleanName.length < 2) {
      setAddressError('Please enter your full name.')
      return
    }
    const phoneDigits = cleanPhone.replace(/\D/g, '')
    if (phoneDigits.length < 10 || phoneDigits.length > 15) {
      setAddressError('Please enter a valid 10-digit mobile number.')
      return
    }
    if (cleanAddress.length < 5) {
      setAddressError('Please enter your complete street address.')
      return
    }
    if (cleanCity.length < 2) {
      setAddressError('Please enter your city.')
      return
    }
    if (!/^[1-9][0-9]{5}$/.test(cleanPincode)) {
      setAddressError('Please enter a valid 6-digit Indian pincode.')
      return
    }

    setAddressSaving(true)
    try {
      await setDoc(
        doc(db, 'customers', currentUser.uid),
        {
          name: cleanName.slice(0, 120),
          email: (currentUser.email || '').toLowerCase(),
          phone: cleanPhone.slice(0, 30),
          address: cleanAddress.slice(0, 480),
          city: cleanCity.slice(0, 120),
          state: cleanState.slice(0, 120),
          pincode: cleanPincode.slice(0, 20),
          role: 'customer',
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      )
      showToast('Shipping address saved! It will auto-fill at Checkout.', 'success')
    } catch (err) {
      const msg = err?.message || 'Could not save address right now. Please try again.'
      setAddressError(msg)
      showToast(msg, 'error')
    } finally {
      setAddressSaving(false)
    }
  }

  const wishlistProducts = useMemo(() => {
    if (!Array.isArray(wishlistSlugs) || wishlistSlugs.length === 0) return []
    return wishlistSlugs
      .map((slug) => products.find((p) => p.slug === slug || p.id === slug))
      .filter(Boolean)
  }, [wishlistSlugs, products])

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
                {currentUser.emailVerified ? 'Verified Member' : 'Member Account'}
              </span>
              <h1>Welcome back{currentUser.displayName ? `, ${currentUser.displayName}` : ''}!</h1>
              <p>{currentUser.email}</p>
            </div>
          </div>

          <div className="cd-kpi-grid" role="group" aria-label="Order summary">
            <button
              type="button"
              className={`cd-kpi-card ${activeTab === 'orders' && statusFilter === 'all' ? 'is-active' : ''}`}
              onClick={() => {
                setActiveTab('orders')
                setStatusFilter('all')
              }}
            >
              <Package size={16} aria-hidden="true" />
              <strong>{orderBuckets.all}</strong>
              <span>Total Orders</span>
            </button>
            <button
              type="button"
              className={`cd-kpi-card ${activeTab === 'orders' && statusFilter === 'active' ? 'is-active' : ''}`}
              onClick={() => {
                setActiveTab('orders')
                setStatusFilter('active')
              }}
            >
              <Truck size={16} aria-hidden="true" />
              <strong>{orderBuckets.active}</strong>
              <span>In Progress</span>
            </button>
            <button
              type="button"
              className={`cd-kpi-card ${activeTab === 'orders' && statusFilter === 'delivered' ? 'is-active' : ''}`}
              onClick={() => {
                setActiveTab('orders')
                setStatusFilter('delivered')
              }}
            >
              <CheckCircle2 size={16} aria-hidden="true" />
              <strong>{orderBuckets.delivered}</strong>
              <span>Delivered</span>
            </button>
          </div>
        </div>

        {/* Account Section Navigation */}
        <div className="cd-main-tabs" role="tablist" aria-label="Account sections">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'orders'}
            className={`cd-main-tab ${activeTab === 'orders' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('orders')}
          >
            <Package size={15} aria-hidden="true" />
            <span>Orders ({orderBuckets.all})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'address'}
            className={`cd-main-tab ${activeTab === 'address' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('address')}
          >
            <MapPin size={15} aria-hidden="true" />
            <span>Saved Address</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'wishlist'}
            className={`cd-main-tab ${activeTab === 'wishlist' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('wishlist')}
          >
            <Heart size={15} aria-hidden="true" />
            <span>Wishlist ({wishlistProducts.length})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'privacy'}
            className={`cd-main-tab ${activeTab === 'privacy' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('privacy')}
          >
            <ShieldCheck size={15} aria-hidden="true" />
            <span>Privacy &amp; Rights</span>
          </button>
        </div>

        {/* TAB 1: ORDERS & PRODUCT STATE TRACKER */}
        {activeTab === 'orders' && (
          <div className="dashboard-section" style={{ marginTop: '20px' }}>
            <div className="cd-orders-head">
              <div>
                <h2>My Orders &amp; Product Status</h2>
                <p className="cd-orders-sub">
                  Tap any stage on an order tracker to inspect live status, download your receipt, or view courier details.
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
        )}

        {/* TAB 2: SAVED SHIPPING ADDRESS (AUTO-FILLS CHECKOUT) */}
        {activeTab === 'address' && (
          <div className="dashboard-section" style={{ marginTop: '20px' }}>
            <h2>Saved Shipping Address</h2>
            <p className="cd-orders-sub">
              Save your default Indian delivery details once — Checkout will auto-fill them automatically on your next order.
            </p>
            {addressLoading ? (
              <div className="cd-loading-state">Loading saved address...</div>
            ) : (
              <form className="cd-address-form" onSubmit={handleSaveAddress} noValidate>
                {addressError && (
                  <div role="alert" className="cd-feedback cd-feedback--error">
                    {addressError}
                  </div>
                )}
                <div className="ddr-grid">
                  <label className="ddr-label">
                    Full Name *
                    <input
                      type="text"
                      value={addressForm.name}
                      onChange={(e) => setAddressForm((p) => ({ ...p, name: e.target.value }))}
                      placeholder="e.g. Aarav Sharma"
                      className="ddr-input"
                    />
                  </label>
                  <label className="ddr-label">
                    Mobile / WhatsApp Number *
                    <input
                      type="tel"
                      value={addressForm.phone}
                      onChange={(e) => setAddressForm((p) => ({ ...p, phone: e.target.value }))}
                      placeholder="10-digit mobile number"
                      className="ddr-input"
                    />
                  </label>
                </div>

                <label className="ddr-label">
                  Street Address, Flat / Building, Landmark *
                  <input
                    type="text"
                    value={addressForm.address}
                    onChange={(e) => setAddressForm((p) => ({ ...p, address: e.target.value }))}
                    placeholder="House / Flat No., Street, Area"
                    className="ddr-input"
                  />
                </label>

                <div className="cd-address-grid-3">
                  <label className="ddr-label">
                    City *
                    <input
                      type="text"
                      value={addressForm.city}
                      onChange={(e) => setAddressForm((p) => ({ ...p, city: e.target.value }))}
                      placeholder="e.g. Pune"
                      className="ddr-input"
                    />
                  </label>
                  <label className="ddr-label">
                    State *
                    <select
                      value={addressForm.state}
                      onChange={(e) => setAddressForm((p) => ({ ...p, state: e.target.value }))}
                      className="ddr-input"
                    >
                      {INDIAN_STATES.map((st) => (
                        <option key={st} value={st}>{st}</option>
                      ))}
                    </select>
                  </label>
                  <label className="ddr-label">
                    Pincode *
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={addressForm.pincode}
                      onChange={(e) => setAddressForm((p) => ({ ...p, pincode: e.target.value.replace(/\D/g, '').slice(0, 6) }))}
                      placeholder="411001"
                      className="ddr-input"
                    />
                  </label>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-start', marginTop: '4px' }}>
                  <button
                    type="submit"
                    className="btn btn-gold cd-icon-btn"
                    disabled={addressSaving}
                  >
                    <Save size={15} aria-hidden="true" />
                    <span>{addressSaving ? 'Saving Address...' : 'Save Default Address'}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        )}

        {/* TAB 3: SAVED WISHLIST */}
        {activeTab === 'wishlist' && (
          <div className="dashboard-section" style={{ marginTop: '20px' }}>
            <h2>Saved Wishlist</h2>
            <p className="cd-orders-sub">
              Your favourite Protect Gummies saved for quick reordering.
            </p>
            {wishlistProducts.length === 0 ? (
              <div className="dashboard-empty cd-empty-card">
                <Heart size={30} color="#163829" aria-hidden="true" style={{ marginBottom: '10px', opacity: 0.65 }} />
                <p>No products saved to your wishlist yet.</p>
                <Link to="/shop" className="btn btn-gold">Explore Gummies</Link>
              </div>
            ) : (
              <div className="cd-wishlist-grid">
                {wishlistProducts.map((product) => (
                  <div key={product.slug || product.id} className="cd-wishlist-card">
                    <Link to={`/product/${product.slug}`} className="cd-wishlist-media">
                      <img src={product.image_url || '/images/protect-logo.png'} alt={product.name} loading="lazy" />
                    </Link>
                    <div className="cd-wishlist-body">
                      <Link to={`/product/${product.slug}`} className="cd-wishlist-title">
                        {product.name}
                      </Link>
                      <div className="cd-wishlist-price">₹{Number(product.price || 0).toLocaleString('en-IN')}</div>
                      <div className="cd-wishlist-actions">
                        {activePhase?.allowPurchase && addToCart && (
                          <button
                            type="button"
                            className="btn btn-gold cd-wishlist-add"
                            onClick={() => addToCart(product, 1)}
                          >
                            <ShoppingBag size={13} aria-hidden="true" />
                            <span>Add to Cart</span>
                          </button>
                        )}
                        <button
                          type="button"
                          className="ost-action-btn ost-action-btn--danger"
                          onClick={() => toggleWishlist(product.slug)}
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 4: PRIVACY & DATA RIGHTS */}
        {activeTab === 'privacy' && (
          <div className="dashboard-section" style={{ marginTop: '20px' }}>
            <h2>Privacy &amp; Data Rights</h2>
            <p className="cd-privacy-sub">
              Manage your analytics/marketing cookie preferences or submit a self-service request to erase your account and personal records under India&apos;s DPDP Act.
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
        )}

        {/* Quick Actions Footer */}
        <div className="dashboard-section cd-footer-section">
          <h2>Quick Actions</h2>
          <div className="dashboard-actions">
            <Link to="/shop" className="btn btn-outline-dark">Browse Products</Link>
            <Link to="/cart" className="btn btn-outline-dark">View Cart</Link>
            <Link to="/contact" className="btn btn-outline-dark">Contact Support</Link>
          </div>
        </div>
      </div>
    </section>
  )
}
