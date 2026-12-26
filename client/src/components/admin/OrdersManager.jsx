import React, { useEffect, useState } from 'react'
import {
  Download,
  ChevronDown,
  ChevronUp,
  Trash2,
  Truck,
  Printer,
  X,
  RotateCcw,
  PackageCheck,
  RefreshCw,
  ExternalLink,
  CheckCircle2,
  Copy,
  Check,
  Loader2,
  AlertCircle,
  MessageCircle,
  MapPin,
} from 'lucide-react'
import { doc, updateDoc, deleteDoc } from 'firebase/firestore'
import { auth, db } from '../../firebase'
import { useProducts } from '../../context/ProductContext'
import {
  formatOrderDeliverySheet,
  generateDeliverySheetsPdf,
} from '../../utils/deliverySheetPdf'
import { ORDER_STATUS_OPTIONS, updateAdminOrderWithInventory } from '../../utils/inventory'
import { trackOrderCancelled, trackRefund } from '../../utils/tracking'

const sanitizeCsvCell = (val) => {
  const s = String(val ?? '')
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s
  return `"${safe.replace(/"/g, '""')}"`
}

const STATUS_OPTIONS = ORDER_STATUS_OPTIONS
const PRIMARY_FILTERS = new Set(['All', 'Pending', 'Shipped', 'Delivered'])

const STATUS_BADGE_CLASS = {
  Pending: 'admin-badge--yellow',
  pending: 'admin-badge--yellow',
  Processing: 'admin-badge--blue',
  processing: 'admin-badge--blue',
  paid: 'admin-badge--green',
  Shipped: 'admin-badge--blue',
  shipped: 'admin-badge--blue',
  Delivered: 'admin-badge--green',
  delivered: 'admin-badge--green',
  'Return Requested': 'admin-badge--yellow',
  'return requested': 'admin-badge--yellow',
  Returned: 'admin-badge--red',
  returned: 'admin-badge--red',
  Cancelled: 'admin-badge--red',
  cancelled: 'admin-badge--red',
  unpaid: 'admin-badge--red',
}

const DEFAULT_ORDER_PERMISSIONS = {
  canDelete: true,
  canShipBigship: true,
  canManageOrders: true,
  canSendNotifications: true,
}

export default function OrdersManager({ orders, loading, onRefresh, permissions = DEFAULT_ORDER_PERMISSIONS }) {
  const canDelete = permissions?.canDelete !== false
  const canShipBigship = permissions?.canShipBigship !== false
  const canManageOrders = permissions?.canManageOrders !== false
  const canSendNotifications = permissions?.canSendNotifications !== false
  const { products: catalogProducts } = useProducts()

  const [filter, setFilter] = useState('All')
  const [expandedId, setExpandedId] = useState(null)
  const [savingId, setSavingId] = useState(null)
  const [printOrders, setPrintOrders] = useState(null)
  const [pdfDownloading, setPdfDownloading] = useState(false)
  const [deletingAll, setDeletingAll] = useState(false)
  const [globalError, setGlobalError] = useState('')
  const [bigshipStatus, setBigshipStatus] = useState(null)
  const [bigshipRefreshing, setBigshipRefreshing] = useState(false)
  const [bigshipTrackMap, setBigshipTrackMap] = useState({})
  const [bigshipBusyId, setBigshipBusyId] = useState(null)
  const [bigshipBusyStep, setBigshipBusyStep] = useState('')
  const [orderFeedbackMap, setOrderFeedbackMap] = useState({})
  const [copiedAwbId, setCopiedAwbId] = useState(null)
  const [waNotifyingId, setWaNotifyingId] = useState(null)

  const setOrderFeedback = (orderId, type, text) => {
    setOrderFeedbackMap((prev) => ({ ...prev, [orderId]: { type, text } }))
  }

  const clearOrderFeedback = (orderId) => {
    setOrderFeedbackMap((prev) => {
      const next = { ...prev }
      delete next[orderId]
      return next
    })
  }

  const getAdminAuthHeaders = async () => {
    const headers = { 'Content-Type': 'application/json' }
    try {
      const token = await auth?.currentUser?.getIdToken?.()
      if (token) headers.Authorization = `Bearer ${token}`
    } catch {
      // ignore in test mocks without getIdToken
    }
    return headers
  }

  const fetchBigshipStatus = async () => {
    setBigshipRefreshing(true)
    try {
      const headers = await getAdminAuthHeaders()
      const res = await fetch('/api/bigship/status?live=1', { headers })
      if (res.ok) {
        const data = await res.json()
        setBigshipStatus(data)
      }
    } catch {
      // ignore transient network check on load
    } finally {
      setBigshipRefreshing(false)
    }
  }

  useEffect(() => {
    if (!canShipBigship) return
    fetchBigshipStatus()
  }, [canShipBigship])

  useEffect(() => {
    if (!printOrders || printOrders.length === 0) return
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setPrintOrders(null)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [printOrders])

  const handleCopyAwb = async (ordId, awb) => {
    if (!awb) return
    try {
      await navigator.clipboard?.writeText?.(String(awb))
      setCopiedAwbId(ordId)
      setTimeout(() => setCopiedAwbId((prev) => (prev === ordId ? null : prev)), 2000)
    } catch {
      // ignore clipboard errors on restricted contexts
    }
  }

  const handleBigshipAutoShip = async (ord) => {
    setBigshipBusyId(ord.id)
    setBigshipBusyStep('Booking shipment & generating AWB via Bigship...')
    clearOrderFeedback(ord.id)
    try {
      const headers = await getAdminAuthHeaders()
      const res = await fetch('/api/bigship/orders/ship', {
        method: 'POST',
        headers,
        body: JSON.stringify({ order: { id: ord.id, ...ord } }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.ok) {
        if (data.customGlobalOrderId) {
          await updateDoc(doc(db, 'orders', ord.id), {
            bigshipOrderId: data.customGlobalOrderId,
            bigshipCancelledAt: null,
            updatedAt: new Date().toISOString(),
          }).catch(() => {})
          if (onRefresh) await onRefresh()
        }
        throw new Error(data.error || `Bigship booking failed (HTTP ${res.status}).`)
      }
      await updateAdminOrderWithInventory(
        ord,
        'Shipped',
        {
          bigshipOrderId: data.customGlobalOrderId,
          bigshipReferenceNumber: data.referenceNumber || '',
          bigshipFreight: data.freightTotal || 0,
          bigshipCourierId: data.courierId || '',
          bigshipCancelledAt: null,
          courierPartner: 'Bigship',
          trackingNumber: data.awbAssigned || data.customGlobalOrderId,
          deliveryStatus: 'pickup_scheduled',
        },
        catalogProducts
      )
      setOrderFeedback(
        ord.id,
        'success',
        `Booked via Bigship • AWB: ${data.awbAssigned || data.customGlobalOrderId}`
      )
      if (onRefresh) await onRefresh()
    } catch (err) {
      setOrderFeedback(ord.id, 'error', err?.message || 'Bigship booking failed.')
    } finally {
      setBigshipBusyId(null)
      setBigshipBusyStep('')
    }
  }

  const handleBigshipTrack = async (ord) => {
    setBigshipBusyId(ord.id)
    setBigshipBusyStep('Fetching live Bigship tracking...')
    clearOrderFeedback(ord.id)
    try {
      const headers = await getAdminAuthHeaders()
      const qs = new URLSearchParams()
      if (ord.bigshipOrderId) qs.set('customGlobalOrderId', ord.bigshipOrderId)
      if (ord.trackingNumber) qs.set('trackingNumber', ord.trackingNumber)
      if (ord.bigshipCourierId) qs.set('courierId', ord.bigshipCourierId)
      const res = await fetch(`/api/bigship/orders/track?${qs.toString()}`, { headers })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Could not fetch Bigship tracking.')
      }
      setBigshipTrackMap((prev) => ({ ...prev, [ord.id]: data.tracking }))
    } catch (err) {
      setOrderFeedback(ord.id, 'error', err?.message || 'Bigship tracking unavailable.')
    } finally {
      setBigshipBusyId(null)
      setBigshipBusyStep('')
    }
  }

  const handleBigshipDocument = async (ord, documentType = 'label') => {
    if (!ord.bigshipOrderId) return
    setBigshipBusyId(ord.id)
    setBigshipBusyStep('Opening Bigship Label PDF...')
    clearOrderFeedback(ord.id)
    try {
      const headers = await getAdminAuthHeaders()
      const res = await fetch(
        `/api/bigship/orders/document?customGlobalOrderId=${encodeURIComponent(ord.bigshipOrderId)}&documentType=${encodeURIComponent(documentType)}`,
        { headers }
      )
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.ok || !data.url) {
        throw new Error(data.error || 'Bigship Label PDF is not ready yet.')
      }
      if (typeof data.url === 'string' && /^https:\/\//i.test(data.url)) {
        window.open(data.url, '_blank', 'noopener,noreferrer')
        setOrderFeedback(ord.id, 'success', 'Bigship Label PDF opened in a new tab.')
      } else {
        throw new Error('Invalid Bigship document URL received.')
      }
    } catch (err) {
      setOrderFeedback(ord.id, 'error', err?.message || 'Failed to open Bigship label.')
    } finally {
      setBigshipBusyId(null)
      setBigshipBusyStep('')
    }
  }

  const handleBigshipCancel = async (ord) => {
    if (!ord.bigshipOrderId) return
    if (!window.confirm(`Cancel Bigship shipment ${ord.bigshipOrderId}?`)) return
    setBigshipBusyId(ord.id)
    setBigshipBusyStep('Cancelling Bigship shipment...')
    clearOrderFeedback(ord.id)
    try {
      const headers = await getAdminAuthHeaders()
      const res = await fetch('/api/bigship/orders/cancel', {
        method: 'POST',
        headers,
        body: JSON.stringify({ customGlobalOrderId: ord.bigshipOrderId, isAdminAction: true }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Could not cancel Bigship shipment.')
      }
      await updateDoc(doc(db, 'orders', ord.id), {
        bigshipCancelledAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      })
      setOrderFeedback(ord.id, 'success', `Bigship shipment ${ord.bigshipOrderId} cancelled.`)
      if (onRefresh) await onRefresh()
    } catch (err) {
      setOrderFeedback(ord.id, 'error', err?.message || 'Bigship cancellation failed.')
    } finally {
      setBigshipBusyId(null)
      setBigshipBusyStep('')
    }
  }

  const handleSendShippedWhatsApp = async (ord) => {
    setWaNotifyingId(ord.id)
    clearOrderFeedback(ord.id)
    try {
      const headers = await getAdminAuthHeaders()
      const res = await fetch('/api/whatsapp/notify/order-event', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          eventType: 'order_shipped',
          order: { id: ord.id, ...ord, courierPartner: 'Bigship' },
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Could not send WhatsApp alert.')
      }
      if (data.skipped) {
        setOrderFeedback(ord.id, 'error', 'Customer opted out of WhatsApp alerts.')
      } else if (data.sent) {
        setOrderFeedback(ord.id, 'success', `WhatsApp shipping alert sent to ${ord.phone || ord.customerPhone}.`)
      } else {
        setOrderFeedback(ord.id, 'success', 'WhatsApp alert previewed (Cloud API token not configured).')
      }
    } catch (err) {
      setOrderFeedback(ord.id, 'error', err?.message || 'WhatsApp alert failed.')
    } finally {
      setWaNotifyingId(null)
    }
  }

  const normalizeStatus = (s) => (s ? String(s).toLowerCase() : 'pending')

  const filtered = orders.filter((o) => {
    if (filter === 'All') return true
    return normalizeStatus(o.status) === filter.toLowerCase()
  })

  const visibleFilterOptions = STATUS_OPTIONS.filter((status) => {
    if (PRIMARY_FILTERS.has(status) || filter === status) return true
    return orders.some((o) => normalizeStatus(o.status) === status.toLowerCase())
  })

  const handleStatusChange = async (ord, newStatus, extraFields = {}) => {
    setSavingId(ord.id)
    clearOrderFeedback(ord.id)
    try {
      const normalized = String(newStatus || '').toLowerCase()
      const isCod = /cod|whatsapp/i.test(String(ord.paymentMethod || '')) || ord.paymentStatus === 'cod_pending'
      const lifecycleFields = { ...extraFields }
      if (normalized === 'delivered') {
        lifecycleFields.deliveryStatus = 'delivered'
        if (isCod) {
          lifecycleFields.paymentStatus = 'cod_collected'
          lifecycleFields.codRemittanceStatus = ord.codRemittanceStatus === 'remitted' ? 'remitted' : 'collected_pending_remittance'
        }
      } else if (normalized === 'cancelled') {
        lifecycleFields.deliveryStatus = 'cancelled'
        if (isCod) {
          lifecycleFields.paymentStatus = 'cod_not_collected'
          lifecycleFields.codRemittanceStatus = 'not_collected_cancelled_rto'
        }
      } else if (normalized === 'returned') {
        lifecycleFields.deliveryStatus = 'rto_completed'
        if (isCod) {
          lifecycleFields.paymentStatus = 'cod_not_collected'
          lifecycleFields.codRemittanceStatus = 'not_collected_cancelled_rto'
        } else {
          lifecycleFields.refundStatus = 'refund_pending'
          lifecycleFields.refundPendingAt = new Date().toISOString()
        }
      } else if (normalized === 'shipped') {
        lifecycleFields.deliveryStatus = ord.deliveryStatus && ord.deliveryStatus !== 'unshipped' ? ord.deliveryStatus : 'dispatched'
      }

      await updateAdminOrderWithInventory(ord, newStatus, lifecycleFields, catalogProducts)
      if (normalized === 'cancelled') {
        trackOrderCancelled({ orderId: ord.id, total: ord.total || 0, reason: 'admin_cancelled', cancelledBy: 'admin' })
      } else if (normalized === 'returned') {
        trackRefund({ orderId: ord.id, total: ord.total || 0, items: ord.items || [] })
      }
      setOrderFeedback(ord.id, 'success', `Order status updated to ${newStatus}.`)
      if (onRefresh) await onRefresh()
    } catch (err) {
      setOrderFeedback(ord.id, 'error', err?.message || 'Failed to update order status.')
    } finally {
      setSavingId(null)
    }
  }

  const handleDeleteOrder = async (orderId) => {
    if (!window.confirm('Delete this order permanently?')) return
    setGlobalError('')
    try {
      await deleteDoc(doc(db, 'orders', orderId))
      if (onRefresh) await onRefresh()
    } catch (err) {
      setGlobalError(err?.message || 'Failed to delete order.')
    }
  }

  const handleDeleteAllVisible = async () => {
    const targets = filter === 'All' ? orders : filtered
    if (!targets || targets.length === 0 || deletingAll) return
    const label = filter === 'All' ? `all ${targets.length} order(s)` : `${targets.length} "${filter}" order(s)`
    if (!window.confirm(`Permanently delete ${label}? This cannot be undone.`)) return
    setDeletingAll(true)
    setGlobalError('')
    try {
      for (let i = 0; i < targets.length; i += 20) {
        const chunk = targets.slice(i, i + 20)
        await Promise.all(chunk.map((o) => deleteDoc(doc(db, 'orders', o.id))))
      }
      setExpandedId(null)
      if (onRefresh) await onRefresh()
    } catch (err) {
      setGlobalError(err?.message || 'Failed to delete orders.')
    } finally {
      setDeletingAll(false)
    }
  }

  const handleDownloadDeliveryPdf = async (targetOrders) => {
    if (!targetOrders || targetOrders.length === 0 || pdfDownloading) return
    setPdfDownloading(true)
    try {
      const overrides = {}
      for (const o of targetOrders) {
        overrides[o.id] = { courierPartner: 'Bigship', trackingNumber: o.trackingNumber }
      }
      const pdfBlob = await generateDeliverySheetsPdf(targetOrders, overrides)
      const url = URL.createObjectURL(pdfBlob)
      const a = document.createElement('a')
      const slug =
        targetOrders.length === 1
          ? `delivery_sheet_${targetOrders[0].id.slice(-8).toUpperCase()}.pdf`
          : `bigship_delivery_sheets_${new Date().toISOString().slice(0, 10)}.pdf`
      a.href = url
      a.download = slug
      a.click()
      URL.revokeObjectURL(url)
    } catch (err) {
      setGlobalError(err?.message || 'Failed to generate delivery sheet PDF.')
    } finally {
      setPdfDownloading(false)
    }
  }

  const exportCSV = () => {
    const rows = [
      ['Order ID', 'Customer', 'Email', 'Phone', 'Shipping Address', 'Pincode', 'Items', 'Total', 'Payment Method', 'Payment ID', 'Status', 'Logistics', 'Bigship AWB', 'Date'],
      ...filtered.map((o) => {
        const dt = o.createdAt?.toDate
          ? o.createdAt.toDate()
          : o.createdAt
          ? new Date(o.createdAt)
          : o.updatedAt
          ? new Date(o.updatedAt)
          : null
        const dateLabel = dt && !Number.isNaN(dt.getTime()) ? dt.toLocaleDateString('en-IN') : '—'
        return [
          sanitizeCsvCell(o.id),
          sanitizeCsvCell(o.name || o.customerName || ''),
          sanitizeCsvCell(o.email || o.customerEmail || ''),
          sanitizeCsvCell(o.phone || o.customerPhone || ''),
          sanitizeCsvCell([o.address, o.city, o.state].filter(Boolean).join(', ')),
          sanitizeCsvCell(o.pincode || ''),
          sanitizeCsvCell((o.items || []).map((i) => `${i.name} x${i.quantity}`).join(' | ')),
          Number(o.total || o.totalAmount || 0),
          sanitizeCsvCell(o.paymentMethod || 'COD'),
          sanitizeCsvCell(o.paymentId || ''),
          sanitizeCsvCell(o.status || 'Pending'),
          sanitizeCsvCell('Bigship'),
          sanitizeCsvCell(o.trackingNumber || o.trackingId || ''),
          sanitizeCsvCell(dateLabel),
        ]
      }),
    ]
    const csv = rows.map((r) => r.join(',')).join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'protect_gummies_orders.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="admin-panel" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      {globalError && (
        <div
          role="alert"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
            background: 'rgba(220,38,38,0.14)',
            border: '1px solid rgba(220,38,38,0.35)',
            color: '#fca5a5',
            padding: '10px 14px',
            borderRadius: '10px',
            fontSize: '12.5px',
          }}
        >
          <span>{globalError}</span>
          <button
            type="button"
            onClick={() => setGlobalError('')}
            aria-label="Dismiss error"
            style={{ background: 'none', border: 'none', color: '#fca5a5', cursor: 'pointer', padding: '2px' }}
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Compact Single-Line Bigship Logistics Strip */}
      {bigshipStatus && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
            flexWrap: 'wrap',
            background: 'rgba(9, 40, 29, 0.85)',
            border: '1px solid rgba(16, 185, 129, 0.25)',
            borderRadius: '12px',
            padding: '10px 14px',
            fontSize: '12.5px',
            color: '#d9eae1',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <PackageCheck size={15} color="#e8c872" />
            <strong style={{ color: '#fff' }}>Bigship</strong>
            {bigshipStatus.mode && (
              <span
                style={{
                  fontSize: '10px',
                  fontWeight: 800,
                  letterSpacing: '0.06em',
                  textTransform: 'uppercase',
                  padding: '2px 7px',
                  borderRadius: '999px',
                  background: bigshipStatus.mode === 'sandbox' ? 'rgba(245, 158, 11, 0.18)' : 'rgba(16, 185, 129, 0.2)',
                  color: bigshipStatus.mode === 'sandbox' ? '#fde68a' : '#86efac',
                  border: bigshipStatus.mode === 'sandbox' ? '1px solid rgba(245, 158, 11, 0.4)' : '1px solid rgba(16, 185, 129, 0.4)',
                }}
              >
                {bigshipStatus.mode}
              </span>
            )}
            {bigshipStatus.connected ? (
              <span style={{ color: '#86efac' }}>
                Wallet {bigshipStatus.walletCurrency}{bigshipStatus.walletBalance ?? '0'} &bull; Pickup {bigshipStatus.sourcePincode}
              </span>
            ) : bigshipStatus.configured ? (
              <span style={{ color: '#fca5a5' }}>{bigshipStatus.connectionError || 'Connection issue'}</span>
            ) : (
              <span style={{ color: '#fde68a' }}>Not configured</span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <button
              type="button"
              onClick={fetchBigshipStatus}
              disabled={bigshipRefreshing}
              className="admin-btn admin-btn--ghost admin-btn--sm"
              title="Refresh Bigship status"
            >
              <RefreshCw size={12} style={bigshipRefreshing ? { animation: 'spin 1s linear infinite' } : undefined} />
              <span>Sync</span>
            </button>
          </div>
        </div>
      )}

      {/* Minimal Single-Row Status Filter Pills + Actions */}
      <div
        className="admin-orders-toolbar"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '10px',
          flexWrap: 'wrap',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            overflowX: 'auto',
            paddingBottom: '2px',
            WebkitOverflowScrolling: 'touch',
            flex: '1 1 auto',
          }}
        >
          {visibleFilterOptions.map((status) => {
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
                style={{ flexShrink: 0, whiteSpace: 'nowrap' }}
              >
                {status} ({count})
              </button>
            )
          })}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
          <button type="button" onClick={exportCSV} className="admin-btn admin-btn--ghost admin-btn--sm">
            <Download size={12} /> CSV
          </button>
          {canDelete && filtered.length > 0 && (
            <button
              type="button"
              onClick={handleDeleteAllVisible}
              disabled={deletingAll}
              className="admin-btn admin-btn--danger admin-btn--sm"
            >
              <Trash2 size={12} /> {deletingAll ? '...' : `Delete All (${filtered.length})`}
            </button>
          )}
        </div>
      </div>

      {/* Orders List */}
      {loading ? (
        <div className="admin-new-empty-msg">Loading orders...</div>
      ) : filtered.length === 0 ? (
        <div className="admin-new-empty-msg">No orders in "{filter}".</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {filtered.map((ord) => {
            const isExpanded = expandedId === ord.id
            const badgeClass = STATUS_BADGE_CLASS[ord.status] || 'admin-badge--yellow'
            const customerName = ord.name || ord.customerName || 'Customer'
            const customerPhone = ord.phone || ord.customerPhone || '—'
            const isBigshipCancelled = Boolean(ord.bigshipCancelledAt)
            const isBigshipBooked = Boolean(ord.bigshipOrderId && ord.trackingNumber && !isBigshipCancelled)
            const isBusy = bigshipBusyId === ord.id
            const isPaid =
              String(ord.paymentStatus || '').toLowerCase() === 'paid' ||
              /hdfc|razorpay|prepaid/i.test(String(ord.paymentMethod || ''))
            const dateStr = ord.createdAt?.toDate
              ? ord.createdAt.toDate().toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })
              : ord.updatedAt
              ? new Date(ord.updatedAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })
              : '—'

            return (
              <div
                key={ord.id}
                style={{
                  background: '#09281d',
                  borderRadius: '12px',
                  border: isExpanded
                    ? '1px solid rgba(201, 168, 76, 0.45)'
                    : '1px solid rgba(16, 185, 129, 0.2)',
                  overflow: 'hidden',
                }}
              >
                {/* Clean Collapsed Header */}
                <div
                  role="button"
                  tabIndex={0}
                  aria-expanded={isExpanded}
                  onClick={() => setExpandedId(isExpanded ? null : ord.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      setExpandedId(isExpanded ? null : ord.id)
                    }
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                    padding: '13px 16px',
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <strong style={{ color: '#e8c872', fontSize: '13px' }}>
                        #{ord.id.slice(-8).toUpperCase()}
                      </strong>
                      <span className={`admin-badge ${badgeClass}`}>{ord.status || 'Pending'}</span>
                      <span
                        style={{
                          fontSize: '10.5px',
                          fontWeight: 700,
                          padding: '2px 7px',
                          borderRadius: '999px',
                          background: isPaid ? 'rgba(16, 185, 129, 0.16)' : 'rgba(245, 158, 11, 0.14)',
                          color: isPaid ? '#86efac' : '#fde68a',
                        }}
                      >
                        {isPaid ? 'Paid' : 'COD'}
                      </span>
                      {isBigshipBooked && (
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            fontSize: '10.5px',
                            fontWeight: 700,
                            padding: '2px 7px',
                            borderRadius: '999px',
                            background: 'rgba(16, 185, 129, 0.2)',
                            color: '#6ee7b7',
                          }}
                        >
                          <CheckCircle2 size={10} /> Bigship
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: '12px', color: '#b7d1c4', marginTop: '4px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {customerName} &bull; {ord.pincode || '—'} &bull; {dateStr}
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', color: '#fff', flexShrink: 0 }}>
                    <strong style={{ fontSize: '14.5px' }}>
                      ₹{(ord.total || 0).toLocaleString('en-IN')}
                    </strong>
                    {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                  </div>
                </div>

                {/* Minimal Expanded Body */}
                {isExpanded && (
                  <div
                    style={{
                      padding: '14px 16px',
                      borderTop: '1px solid rgba(16, 185, 129, 0.15)',
                      background: '#051912',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '14px',
                    }}
                  >
                    {/* 2-Column Clean Summary */}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px' }}>
                      <div>
                        <div style={{ fontSize: '10.5px', fontWeight: 700, color: '#6ee7b7', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '4px' }}>
                          Deliver To
                        </div>
                        <div style={{ fontSize: '13px', color: '#e2ede8', lineHeight: 1.5 }}>
                          <strong>{customerName}</strong> ({customerPhone})<br />
                          {ord.address || '—'}<br />
                          {[ord.city, ord.state].filter(Boolean).join(', ')} {ord.pincode ? `— ${ord.pincode}` : ''}
                        </div>
                      </div>

                      <div>
                        <div style={{ fontSize: '10.5px', fontWeight: 700, color: '#6ee7b7', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '4px' }}>
                          Items ({ord.items?.length || 0})
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '13px', color: '#e2ede8' }}>
                          {(ord.items || []).map((item, idx) => (
                            <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
                              <span>{item.quantity} &times; {item.name}</span>
                              <span style={{ color: '#cbd5e1', whiteSpace: 'nowrap' }}>
                                ₹{((Number(item.price) || 0) * (Number(item.quantity) || 1)).toLocaleString('en-IN')}
                              </span>
                            </div>
                          ))}
                          {ord.couponCode && (
                            <div style={{ fontSize: '11.5px', color: '#86efac', marginTop: '2px' }}>
                              Coupon applied: <strong>{ord.couponCode}</strong>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Return / Cancellation Notice (only when applicable) */}
                    {(ord.cancelReason || ord.returnReason || normalizeStatus(ord.status) === 'return requested') && (
                      <div
                        style={{
                          padding: '10px 12px',
                          borderRadius: '10px',
                          background: 'rgba(245, 158, 11, 0.1)',
                          border: '1px solid rgba(245, 158, 11, 0.35)',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          flexWrap: 'wrap',
                          gap: '10px',
                        }}
                      >
                        <div style={{ fontSize: '12.5px', color: '#fde68a' }}>
                          <strong style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                            <RotateCcw size={13} /> {ord.returnReason ? 'Return Request:' : 'Cancellation:'}
                          </strong>{' '}
                          <span style={{ color: '#fef3c7' }}>{ord.returnReason || ord.cancelReason}</span>
                        </div>
                        {canManageOrders && normalizeStatus(ord.status) === 'return requested' && (
                          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              disabled={savingId === ord.id}
                              onClick={() =>
                                handleStatusChange(ord, 'Returned', {
                                  returnResolutionNote: 'Return approved and stock restocked by Admin.',
                                })
                              }
                              className="admin-btn admin-btn--gold admin-btn--sm"
                            >
                              Approve Return
                            </button>
                            <button
                              type="button"
                              disabled={savingId === ord.id}
                              onClick={() =>
                                handleStatusChange(ord, 'Delivered', {
                                  returnResolutionNote: 'Return request declined after review.',
                                })
                              }
                              className="admin-btn admin-btn--ghost admin-btn--sm"
                            >
                              Decline
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Unified Minimal Bigship Action Bar */}
                    <div
                      style={{
                        padding: '12px',
                        borderRadius: '10px',
                        background: 'rgba(16, 185, 129, 0.08)',
                        border: '1px solid rgba(16, 185, 129, 0.22)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '10px',
                      }}
                    >
                      {isBigshipBooked && (
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', fontSize: '12.5px', color: '#d9eae1' }}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                            <CheckCircle2 size={14} color="#6ee7b7" />
                            <span>Bigship AWB:</span>
                            <code style={{ color: '#86efac', fontWeight: 700 }}>{ord.trackingNumber}</code>
                            <button
                              type="button"
                              onClick={() => handleCopyAwb(ord.id, ord.trackingNumber)}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '3px',
                                padding: '2px 7px',
                                fontSize: '11px',
                                borderRadius: '6px',
                                border: '1px solid rgba(134, 239, 172, 0.35)',
                                background: 'rgba(16, 185, 129, 0.15)',
                                color: '#a7f3d0',
                                cursor: 'pointer',
                              }}
                            >
                              {copiedAwbId === ord.id ? <><Check size={11} /> Copied</> : <><Copy size={11} /> Copy</>}
                            </button>
                          </span>
                          <span style={{ fontSize: '11.5px', color: '#9ec4b2' }}>
                            ID: #{ord.bigshipOrderId}
                          </span>
                        </div>
                      )}

                      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
                        {isBigshipBooked ? (
                          <>
                            {canShipBigship && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleBigshipDocument(ord, 'label')}
                                className="admin-btn admin-btn--gold admin-btn--sm"
                              >
                                <ExternalLink size={13} /> Label PDF
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleBigshipTrack(ord)}
                              className="admin-btn admin-btn--ghost admin-btn--sm"
                            >
                              <MapPin size={13} /> Track
                            </button>
                            {canSendNotifications && ord.whatsappOptIn !== false && (
                              <button
                                type="button"
                                disabled={waNotifyingId === ord.id}
                                onClick={() => handleSendShippedWhatsApp(ord)}
                                className="admin-btn admin-btn--ghost admin-btn--sm"
                              >
                                <MessageCircle size={13} /> {waNotifyingId === ord.id ? 'Sending...' : 'WhatsApp'}
                              </button>
                            )}
                            {canShipBigship && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleBigshipCancel(ord)}
                                className="admin-btn admin-btn--danger admin-btn--sm"
                              >
                                Cancel Shipment
                              </button>
                            )}
                          </>
                        ) : canShipBigship ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleBigshipAutoShip(ord)}
                            className="admin-btn admin-btn--gold admin-btn--sm"
                          >
                            {isBusy ? (
                              <><Loader2 size={13} style={{ animation: 'spin 1s linear infinite' }} /> Booking...</>
                            ) : (
                              <><Truck size={13} /> Ship via Bigship</>
                            )}
                          </button>
                        ) : null}

                        {canManageOrders && (
                          <select
                            aria-label="Order status"
                            value={ord.status || 'Pending'}
                            disabled={savingId === ord.id}
                            onChange={(e) => handleStatusChange(ord, e.target.value)}
                            style={{
                              padding: '6px 10px',
                              borderRadius: '8px',
                              background: '#082018',
                              color: '#fff',
                              border: '1px solid rgba(255,255,255,0.18)',
                              fontSize: '12px',
                              fontWeight: 600,
                            }}
                          >
                            {STATUS_OPTIONS.filter((s) => s !== 'All').map((s) => (
                              <option key={s} value={s}>{s}</option>
                            ))}
                          </select>
                        )}

                        <button
                          type="button"
                          onClick={() => setPrintOrders([ord])}
                          className="admin-btn admin-btn--ghost admin-btn--sm"
                        >
                          <Printer size={13} /> Print Delivery Sheet
                        </button>

                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => handleDeleteOrder(ord.id)}
                            className="admin-btn admin-btn--danger admin-btn--sm"
                            style={{ marginLeft: 'auto' }}
                            title="Delete order"
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>

                      {/* Inline Busy Indicator */}
                      {isBusy && bigshipBusyStep && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', color: '#a7f3d0' }}>
                          <Loader2 size={13} style={{ animation: 'spin 1s linear infinite' }} />
                          <span>{bigshipBusyStep}</span>
                        </div>
                      )}

                      {/* Inline Per-Order Feedback (Dismissible) */}
                      {orderFeedbackMap[ord.id] && (
                        <div
                          role={orderFeedbackMap[ord.id].type === 'error' ? 'alert' : 'status'}
                          style={{
                            padding: '9px 11px',
                            borderRadius: '8px',
                            fontSize: '12px',
                            lineHeight: 1.45,
                            display: 'flex',
                            alignItems: 'flex-start',
                            justifyContent: 'space-between',
                            gap: '8px',
                            background:
                              orderFeedbackMap[ord.id].type === 'error'
                                ? 'rgba(220, 38, 38, 0.16)'
                                : 'rgba(16, 185, 129, 0.16)',
                            border:
                              orderFeedbackMap[ord.id].type === 'error'
                                ? '1px solid rgba(248, 113, 113, 0.4)'
                                : '1px solid rgba(52, 211, 153, 0.4)',
                            color: orderFeedbackMap[ord.id].type === 'error' ? '#fecaca' : '#a7f3d0',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '7px' }}>
                            {orderFeedbackMap[ord.id].type === 'error' ? (
                              <AlertCircle size={14} style={{ flexShrink: 0, marginTop: '2px' }} />
                            ) : (
                              <CheckCircle2 size={14} style={{ flexShrink: 0, marginTop: '2px' }} />
                            )}
                            <span>{orderFeedbackMap[ord.id].text}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => clearOrderFeedback(ord.id)}
                            aria-label="Dismiss notice"
                            style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', padding: '0 2px' }}
                          >
                            <X size={13} />
                          </button>
                        </div>
                      )}

                      {/* Live Tracking Panel */}
                      {bigshipTrackMap[ord.id] && (
                        <div style={{ padding: '10px 12px', borderRadius: '8px', background: 'rgba(0,0,0,0.3)', fontSize: '12px', color: '#e2ede8' }}>
                          <div>
                            <strong>Bigship Status:</strong> {bigshipTrackMap[ord.id].order_status || 'In Progress'} &bull;{' '}
                            <strong>AWB:</strong> {bigshipTrackMap[ord.id].tracking_number || ord.trackingNumber}
                          </div>
                          {Array.isArray(bigshipTrackMap[ord.id].checkpoints) && bigshipTrackMap[ord.id].checkpoints.length > 0 && (
                            <ul style={{ margin: '6px 0 0', paddingLeft: '16px', color: '#b7d4c6' }}>
                              {bigshipTrackMap[ord.id].checkpoints.slice(0, 4).map((cp, idx) => (
                                <li key={idx}>
                                  {cp.order_status || cp.tag} — {cp.message} ({cp.checkpoint_time})
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* Printable Delivery Sheet Modal */}
      {printOrders && printOrders.length > 0 && (
        <div
          className="delivery-sheet-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Printable Courier Delivery Sheet"
        >
          <div className="delivery-sheet-modal-shell">
            <div className="delivery-sheet-modal-bar">
              <div>
                <strong>Bigship Dispatch &amp; Delivery Sheet</strong>
                <span> ({printOrders.length} {printOrders.length === 1 ? 'Order' : 'Orders'})</span>
              </div>
              <div className="delivery-sheet-modal-actions">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="admin-btn admin-btn--gold admin-btn--sm"
                >
                  <Printer size={14} /> Print Sheet
                </button>
                <button
                  type="button"
                  disabled={pdfDownloading}
                  onClick={() => handleDownloadDeliveryPdf(printOrders)}
                  className="admin-btn admin-btn--ghost admin-btn--sm"
                >
                  <Download size={14} /> {pdfDownloading ? 'Creating PDF...' : 'Download PDF'}
                </button>
                <button
                  type="button"
                  onClick={() => setPrintOrders(null)}
                  className="admin-btn admin-btn--danger admin-btn--sm"
                  aria-label="Close delivery sheet"
                >
                  <X size={14} /> Close
                </button>
              </div>
            </div>

            <div className="delivery-sheet-print-area" id="courierDeliveryPrintSheet">
              {printOrders.map((ord) => {
                const s = formatOrderDeliverySheet(ord, { courierPartner: 'Bigship', trackingNumber: ord.trackingNumber })
                return (
                  <article key={s.id} className="delivery-sheet-page">
                    <header className="delivery-sheet-head">
                      <div>
                        <div className="delivery-sheet-brand">PROTECT LIFE SCIENCES</div>
                        <h2>Bigship Dispatch &amp; Delivery Sheet</h2>
                      </div>
                      <div className="delivery-sheet-meta">
                        <strong>Order {s.orderRef}</strong>
                        <span>Date: {s.dateStr} &bull; {s.status}</span>
                      </div>
                    </header>

                    <div className={`delivery-sheet-pay-banner ${s.isPrepaid ? 'is-prepaid' : 'is-cod'}`}>
                      <strong>{s.paymentModeLabel}</strong>
                      <span>Method: {s.paymentMethod}</span>
                    </div>

                    <div className="delivery-sheet-grid">
                      <section className="delivery-sheet-box">
                        <h3>DELIVER TO (RECIPIENT)</h3>
                        <p className="delivery-sheet-recipient">{s.customerName}</p>
                        <p>{s.addressLine}</p>
                        <p><strong>{s.cityStatePin}</strong></p>
                        <p><strong>Phone:</strong> {s.customerPhone}</p>
                        <p><strong>Email:</strong> {s.customerEmail}</p>
                      </section>

                      <section className="delivery-sheet-box">
                        <h3>COURIER &amp; FULFILLMENT DETAILS</h3>
                        <dl className="delivery-sheet-dl">
                          <div><dt>Logistics Partner</dt><dd>Bigship</dd></div>
                          <div><dt>Bigship AWB</dt><dd>{s.trackingNumber}</dd></div>
                          <div><dt>Payment ID</dt><dd>{s.paymentId}</dd></div>
                        </dl>
                      </section>
                    </div>

                    <div className="delivery-sheet-sender">
                      <strong>SHIP FROM / RETURN ADDRESS:</strong> Protect Life Sciences &bull; Pune Dispatch Desk (411048) &bull; Support: +91 73850 60011 &bull; www.protectgummies.com
                    </div>

                    <table className="delivery-sheet-table">
                      <thead>
                        <tr>
                          <th>Product / SKU Description</th>
                          <th>Qty</th>
                          <th>MRP</th>
                          <th>Amount</th>
                        </tr>
                      </thead>
                      <tbody>
                        {s.items.map((item, idx) => {
                          const qty = Number(item.quantity || 1)
                          const price = Number(item.price || 0)
                          return (
                            <tr key={idx}>
                              <td>{item.name}</td>
                              <td>{qty}</td>
                              <td>₹{price.toLocaleString('en-IN')}</td>
                              <td>₹{(qty * price).toLocaleString('en-IN')}</td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>

                    <div className="delivery-sheet-totals">
                      <div><span>Subtotal</span><strong>₹{s.subtotal.toLocaleString('en-IN')}</strong></div>
                      <div><span>Discount ({s.couponCode})</span><strong>-₹{s.discount.toLocaleString('en-IN')}</strong></div>
                      <div><span>Shipping</span><strong>{s.shipping === 0 ? 'Free' : `₹${s.shipping}`}</strong></div>
                      <div className="delivery-sheet-grand"><span>Grand Total</span><strong>₹{s.total.toLocaleString('en-IN')}</strong></div>
                    </div>

                    <footer className="delivery-sheet-foot">
                      <span>Packed By: ______________________</span>
                      <span>Bigship Pickup Sign / Stamp: ______________________</span>
                    </footer>
                  </article>
                )
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
