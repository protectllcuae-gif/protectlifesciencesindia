import React, { useEffect, useState } from 'react'
import { Download, ChevronDown, ChevronUp, Trash2, Truck, Printer, FileText, X, RotateCcw, PackageCheck, RefreshCw, ExternalLink, CheckCircle2, Copy, Check, Loader2, AlertCircle, MessageCircle } from 'lucide-react'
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
  const [trackingMap, setTrackingMap] = useState({})
  const [notesMap, setNotesMap] = useState({})
  const [savingId, setSavingId] = useState(null)
  const [printOrders, setPrintOrders] = useState(null)
  const [pdfDownloading, setPdfDownloading] = useState(false)
  const [deletingAll, setDeletingAll] = useState(false)
  const [actionError, setActionError] = useState('')
  const [bigshipStatus, setBigshipStatus] = useState(null)
  const [bigshipRatesMap, setBigshipRatesMap] = useState({})
  const [bigshipSelectedCourier, setBigshipSelectedCourier] = useState({})
  const [bigshipTrackMap, setBigshipTrackMap] = useState({})
  const [bigshipBusyId, setBigshipBusyId] = useState(null)
  const [bigshipBusyStep, setBigshipBusyStep] = useState('')
  const [bigshipNotice, setBigshipNotice] = useState('')
  const [orderFeedbackMap, setOrderFeedbackMap] = useState({})
  const [copiedAwbId, setCopiedAwbId] = useState(null)
  const [waNotifyingId, setWaNotifyingId] = useState(null)

  const handleSendShippedWhatsApp = async (ord) => {
    setWaNotifyingId(ord.id)
    setActionError('')
    try {
      const headers = await getAdminAuthHeaders()
      const res = await fetch('/api/whatsapp/notify/order-event', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          eventType: 'order_shipped',
          order: { id: ord.id, ...ord },
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Could not send WhatsApp shipping alert.')
      }
      if (data.skipped) {
        setOrderFeedback(ord.id, 'error', 'Skipped — customer opted out of WhatsApp updates.')
      } else if (data.sent) {
        setOrderFeedback(ord.id, 'success', `Polite WhatsApp shipping alert sent to ${ord.phone || ord.customerPhone}.`)
      } else {
        setOrderFeedback(ord.id, 'success', 'WhatsApp alert previewed (Cloud API token not configured in this environment).')
      }
    } catch (err) {
      setOrderFeedback(ord.id, 'error', err?.message || 'WhatsApp shipping alert failed.')
    } finally {
      setWaNotifyingId(null)
    }
  }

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

  const setOrderFeedback = (orderId, type, text) => {
    setOrderFeedbackMap((prev) => ({ ...prev, [orderId]: { type, text } }))
    if (type === 'error') {
      setActionError(text)
    } else {
      setBigshipNotice(text)
    }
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
    try {
      const headers = await getAdminAuthHeaders()
      const res = await fetch('/api/bigship/status?live=1', { headers })
      if (res.ok) {
        const data = await res.json()
        setBigshipStatus(data)
      }
    } catch {
      // ignore transient network check on load
    }
  }

  useEffect(() => {
    if (!canShipBigship) return
    fetchBigshipStatus()
  }, [canShipBigship])

  const handleBigshipAutoShip = async (ord) => {
    setBigshipBusyId(ord.id)
    setBigshipBusyStep('Creating order in Bigship, selecting best courier & assigning AWB...')
    setActionError('')
    setBigshipNotice('')
    setOrderFeedbackMap((prev) => ({ ...prev, [ord.id]: null }))
    try {
      const headers = await getAdminAuthHeaders()
      const res = await fetch('/api/bigship/orders/ship', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          order: { id: ord.id, ...ord },
          courierId: bigshipSelectedCourier[ord.id] || null,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.ok) {
        // If Draft succeeded but Manifest failed on courier, preserve draft & show courier selector inline
        if (data.customGlobalOrderId) {
          await updateDoc(doc(db, 'orders', ord.id), {
            bigshipOrderId: data.customGlobalOrderId,
            bigshipCancelledAt: null,
            updatedAt: new Date().toISOString(),
          }).catch(() => {})
          if (Array.isArray(data.rates) && data.rates.length > 0) {
            setBigshipRatesMap((prev) => ({ ...prev, [ord.id]: data.rates }))
            setBigshipSelectedCourier((prev) => ({ ...prev, [ord.id]: String(data.rates[0].courierId) }))
          }
          if (onRefresh) await onRefresh()
        }
        throw new Error(data.error || `Failed to book shipment with Bigship (HTTP ${res.status}).`)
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
          courierPartner: data.courierName || 'Bigship',
          trackingNumber: data.awbAssigned || data.customGlobalOrderId,
          deliveryStatus: 'pickup_scheduled',
        },
        catalogProducts
      )
      setOrderFeedback(
        ord.id,
        'success',
        `Shipment booked successfully! Courier: ${data.courierName} • AWB: ${data.awbAssigned || data.customGlobalOrderId} • Bigship ID: ${data.customGlobalOrderId}`
      )
      if (onRefresh) await onRefresh()
    } catch (err) {
      setOrderFeedback(ord.id, 'error', err?.message || 'Bigship shipment booking failed.')
    } finally {
      setBigshipBusyId(null)
      setBigshipBusyStep('')
    }
  }

  const handleBigshipCreateAndQuote = async (ord) => {
    setBigshipBusyId(ord.id)
    setBigshipBusyStep('Creating Bigship draft & fetching live courier rates...')
    setActionError('')
    setBigshipNotice('')
    setOrderFeedbackMap((prev) => ({ ...prev, [ord.id]: null }))
    try {
      const headers = await getAdminAuthHeaders()
      const res = await fetch('/api/bigship/orders/create', {
        method: 'POST',
        headers,
        body: JSON.stringify({ order: { id: ord.id, ...ord } }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.ok) {
        throw new Error(data.error || `Failed to create draft order in Bigship (HTTP ${res.status}).`)
      }
      await updateDoc(doc(db, 'orders', ord.id), {
        bigshipOrderId: data.customGlobalOrderId,
        bigshipCancelledAt: null,
        updatedAt: new Date().toISOString(),
      })
      const rates = Array.isArray(data.rates) ? data.rates : []
      setBigshipRatesMap((prev) => ({ ...prev, [ord.id]: rates }))
      if (rates[0]?.courierId) {
        setBigshipSelectedCourier((prev) => ({ ...prev, [ord.id]: String(rates[0].courierId) }))
      }
      setOrderFeedback(
        ord.id,
        'success',
        `Draft created in Bigship (${data.customGlobalOrderId}) • ${rates.length} couriers available. Select one below and tap Assign AWB Now.`
      )
      if (onRefresh) await onRefresh()
    } catch (err) {
      setOrderFeedback(ord.id, 'error', err?.message || 'Bigship quote failed.')
    } finally {
      setBigshipBusyId(null)
      setBigshipBusyStep('')
    }
  }

  const handleBigshipManifestDraft = async (ord) => {
    const cid = bigshipSelectedCourier[ord.id]
    const bId = ord.bigshipOrderId
    if (!bId || !cid) return
    setBigshipBusyId(ord.id)
    setBigshipBusyStep('Assigning AWB with selected courier...')
    setActionError('')
    setOrderFeedbackMap((prev) => ({ ...prev, [ord.id]: null }))
    try {
      const headers = await getAdminAuthHeaders()
      const res = await fetch('/api/bigship/orders/manifest', {
        method: 'POST',
        headers,
        body: JSON.stringify({ customGlobalOrderId: bId, courierId: cid }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.ok) {
        throw new Error(data.error || `Failed to assign AWB via Bigship (HTTP ${res.status}).`)
      }
      const chosen = (bigshipRatesMap[ord.id] || []).find((r) => String(r.courierId) === String(cid))
      await updateAdminOrderWithInventory(
        ord,
        'Shipped',
        {
          bigshipOrderId: bId,
          bigshipReferenceNumber: data.referenceNumber || '',
          bigshipCourierId: String(cid),
          bigshipCancelledAt: null,
          courierPartner: chosen?.courierName || 'Bigship',
          bigshipFreight: Number(chosen?.total ?? chosen?.total_freight ?? 0),
          trackingNumber: data.awbAssigned || bId,
        },
        catalogProducts
      )
      setOrderFeedback(ord.id, 'success', `AWB assigned successfully (${chosen?.courierName || 'Bigship'}): ${data.awbAssigned || bId}`)
      if (onRefresh) await onRefresh()
    } catch (err) {
      setOrderFeedback(ord.id, 'error', err?.message || 'Manifest failed.')
    } finally {
      setBigshipBusyId(null)
      setBigshipBusyStep('')
    }
  }

  const handleBigshipTrack = async (ord) => {
    setBigshipBusyId(ord.id)
    setBigshipBusyStep('Fetching live courier tracking from Bigship...')
    setActionError('')
    setOrderFeedbackMap((prev) => ({ ...prev, [ord.id]: null }))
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
    setBigshipBusyStep('Generating official Bigship Label PDF...')
    setActionError('')
    try {
      const headers = await getAdminAuthHeaders()
      const res = await fetch(
        `/api/bigship/orders/document?customGlobalOrderId=${encodeURIComponent(ord.bigshipOrderId)}&documentType=${encodeURIComponent(documentType)}`,
        { headers }
      )
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.ok || !data.url) {
        throw new Error(data.error || `Bigship ${documentType} document not ready yet.`)
      }
      if (typeof data.url === 'string' && /^https:\/\//i.test(data.url)) {
        window.open(data.url, '_blank', 'noopener,noreferrer')
        setOrderFeedback(ord.id, 'success', 'Bigship Label PDF opened in a new tab.')
      } else {
        throw new Error('Invalid Bigship document URL received.')
      }
    } catch (err) {
      setOrderFeedback(ord.id, 'error', err?.message || 'Failed to download Bigship document.')
    } finally {
      setBigshipBusyId(null)
      setBigshipBusyStep('')
    }
  }

  const handleBigshipCancel = async (ord) => {
    if (!ord.bigshipOrderId) return
    if (!window.confirm(`Cancel Bigship shipment ${ord.bigshipOrderId}? (Only allowed before Rider-Assigned status)`)) return
    setBigshipBusyId(ord.id)
    setBigshipBusyStep('Sending cancellation request to Bigship...')
    setActionError('')
    try {
      const headers = await getAdminAuthHeaders()
      const res = await fetch('/api/bigship/orders/cancel', {
        method: 'POST',
        headers,
        body: JSON.stringify({ customGlobalOrderId: ord.bigshipOrderId, isAdminAction: true }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Could not cancel Bigship order.')
      }
      await updateDoc(doc(db, 'orders', ord.id), {
        bigshipCancelledAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      })
      setOrderFeedback(ord.id, 'success', `Cancelled Bigship shipment ${ord.bigshipOrderId} successfully.`)
      if (onRefresh) await onRefresh()
    } catch (err) {
      setOrderFeedback(ord.id, 'error', err?.message || 'Bigship cancellation failed.')
    } finally {
      setBigshipBusyId(null)
      setBigshipBusyStep('')
    }
  }

  useEffect(() => {
    if (!printOrders || printOrders.length === 0) return
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setPrintOrders(null)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [printOrders])

  const normalizeStatus = (s) => (s ? String(s).toLowerCase() : 'pending')

  const filtered = orders.filter((o) => {
    if (filter === 'All') return true
    return normalizeStatus(o.status) === filter.toLowerCase()
  })

  const handleStatusChange = async (ord, newStatus, extraFields = {}) => {
    setSavingId(ord.id)
    setActionError('')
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
          // Never mark prepaid order refunded until actual HDFC/Razorpay gateway refund completes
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
      if (onRefresh) await onRefresh()
    } catch (err) {
      setActionError(err?.message || 'Failed to update order status.')
    } finally {
      setSavingId(null)
    }
  }

  const handleSaveTracking = async (ord) => {
    const orderId = ord.id
    const tn = (trackingMap[orderId] ?? ord.trackingNumber ?? '').trim()
    const courierPartner = (ord.courierPartner || 'Bigship').trim()
    const dispatchNotes = (notesMap[orderId] ?? ord.dispatchNotes ?? '').trim()
    if (!tn && !dispatchNotes) return
    setSavingId(orderId)
    setActionError('')
    try {
      await updateDoc(doc(db, 'orders', orderId), {
        trackingNumber: tn,
        courierPartner: courierPartner || 'Bigship',
        dispatchNotes,
        updatedAt: new Date().toISOString(),
      })
      setOrderFeedback(orderId, 'success', 'Order shipping notes / AWB saved.')
      if (onRefresh) await onRefresh()
    } catch (err) {
      setOrderFeedback(orderId, 'error', err?.message || 'Failed to save shipping details.')
    } finally {
      setSavingId(null)
    }
  }

  const handleDeleteOrder = async (orderId) => {
    if (!window.confirm('Delete this order permanently?')) return
    setActionError('')
    try {
      await deleteDoc(doc(db, 'orders', orderId))
      if (onRefresh) await onRefresh()
    } catch (err) {
      setActionError(err?.message || 'Failed to delete order.')
    }
  }

  const handleDeleteAllVisible = async () => {
    const targets = filter === 'All' ? orders : filtered
    if (!targets || targets.length === 0 || deletingAll) return
    const label = filter === 'All' ? `all ${targets.length} order(s)` : `${targets.length} "${filter}" order(s)`
    if (!window.confirm(`Permanently delete ${label}? This cannot be undone.`)) return
    setDeletingAll(true)
    setActionError('')
    try {
      for (let i = 0; i < targets.length; i += 20) {
        const chunk = targets.slice(i, i + 20)
        await Promise.all(chunk.map((o) => deleteDoc(doc(db, 'orders', o.id))))
      }
      setExpandedId(null)
      if (onRefresh) await onRefresh()
    } catch (err) {
      setActionError(err?.message || 'Failed to delete orders.')
    } finally {
      setDeletingAll(false)
    }
  }

  const buildOverridesById = () => {
    const map = {}
    for (const o of orders) {
      map[o.id] = {
        courierPartner: o.courierPartner || 'Bigship',
        trackingNumber: trackingMap[o.id] ?? o.trackingNumber,
        dispatchNotes: notesMap[o.id] ?? o.dispatchNotes,
      }
    }
    return map
  }

  const handleDownloadDeliveryPdf = async (targetOrders) => {
    if (!targetOrders || targetOrders.length === 0 || pdfDownloading) return
    setPdfDownloading(true)
    try {
      const pdfBlob = await generateDeliverySheetsPdf(targetOrders, buildOverridesById())
      const url = URL.createObjectURL(pdfBlob)
      const a = document.createElement('a')
      const slug =
        targetOrders.length === 1
          ? `delivery_sheet_${targetOrders[0].id.slice(-8).toUpperCase()}.pdf`
          : `dispatch_delivery_sheets_${new Date().toISOString().slice(0, 10)}.pdf`
      a.href = url
      a.download = slug
      a.click()
      URL.revokeObjectURL(url)
    } catch (err) {
      setActionError(err?.message || 'Failed to generate delivery sheet PDF.')
    } finally {
      setPdfDownloading(false)
    }
  }

  const exportCSV = () => {
    const rows = [
      ['Order ID', 'Customer', 'Email', 'Phone', 'Shipping Address', 'Pincode', 'Items', 'Total', 'Payment Method', 'Payment ID', 'Status', 'Courier Partner', 'Tracking', 'Notes', 'Date'],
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
          sanitizeCsvCell(o.paymentMethod || 'WhatsApp / COD'),
          sanitizeCsvCell(o.paymentId || ''),
          sanitizeCsvCell(o.status || 'Pending'),
          sanitizeCsvCell(o.courierPartner || ''),
          sanitizeCsvCell(o.trackingNumber || o.trackingId || ''),
          sanitizeCsvCell(o.dispatchNotes || ''),
          sanitizeCsvCell(dateLabel),
        ]
      }),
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

  const overridesById = buildOverridesById()

  return (
    <div className="admin-panel">
      {actionError && (
        <div role="alert" style={{ background: 'rgba(220,38,38,0.14)', border: '1px solid rgba(220,38,38,0.35)', color: '#fca5a5', padding: '12px 16px', borderRadius: '10px', marginBottom: '16px', fontSize: '13px' }}>
          {actionError}
        </div>
      )}
      {bigshipNotice && (
        <div role="status" style={{ background: 'rgba(16,185,129,0.14)', border: '1px solid rgba(16,185,129,0.35)', color: '#a7f3d0', padding: '11px 16px', borderRadius: '10px', marginBottom: '16px', fontSize: '13px' }}>
          {bigshipNotice}
        </div>
      )}
      {bigshipStatus && (
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '10px', background: 'rgba(15, 45, 34, 0.85)', border: '1px solid rgba(201,168,76,0.28)', borderRadius: '10px', padding: '10px 14px', marginBottom: '16px', fontSize: '12.5px', color: '#e2ede8' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <PackageCheck size={16} color="#e8c872" />
            <strong>Bigship Direct Logistics:</strong>
            {bigshipStatus.mode && (
              <span
                style={{
                  fontSize: '10px',
                  fontWeight: 800,
                  letterSpacing: '0.06em',
                  textTransform: 'uppercase',
                  padding: '2px 7px',
                  borderRadius: '999px',
                  background: bigshipStatus.mode === 'sandbox' ? 'rgba(245, 158, 11, 0.2)' : 'rgba(16, 185, 129, 0.2)',
                  color: bigshipStatus.mode === 'sandbox' ? '#fde68a' : '#86efac',
                  border: bigshipStatus.mode === 'sandbox' ? '1px solid rgba(245, 158, 11, 0.45)' : '1px solid rgba(16, 185, 129, 0.45)',
                }}
              >
                {bigshipStatus.mode}
              </span>
            )}
            {bigshipStatus.connected ? (
              <span style={{ color: '#86efac' }}>
                Connected &bull; Wallet: {bigshipStatus.walletCurrency}{bigshipStatus.walletBalance ?? '0'} &bull; Pickup PIN: {bigshipStatus.sourcePincode}
              </span>
            ) : bigshipStatus.configured ? (
              <span style={{ color: '#fca5a5' }}>
                {bigshipStatus.connectionError || 'Check Bigship API / KYC'}
              </span>
            ) : (
              <span style={{ color: '#fde68a' }}>
                Access Key saved &mdash; add <code>BIGSHIP_PASSWORD</code> in <code>.env</code> to enable 1-click AWB &amp; live tracking
              </span>
            )}
          </div>
          <button type="button" onClick={fetchBigshipStatus} className="admin-btn admin-btn--ghost admin-btn--sm">
            <RefreshCw size={12} /> Refresh Bigship
          </button>
        </div>
      )}
      <div className="admin-orders-toolbar" style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '12px', marginBottom: '20px' }}>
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

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
          {filtered.length > 0 && (
            <button
              type="button"
              onClick={() => setPrintOrders(filtered)}
              className="admin-btn admin-btn--ghost admin-btn--sm"
            >
              <Printer size={14} /> Delivery Sheets ({filtered.length})
            </button>
          )}
          <button type="button" onClick={exportCSV} className="admin-btn admin-btn--gold admin-btn--sm">
            <Download size={14} /> Export Ledger CSV
          </button>
          {canDelete && filtered.length > 0 && (
            <button
              type="button"
              onClick={handleDeleteAllVisible}
              disabled={deletingAll}
              className="admin-btn admin-btn--danger admin-btn--sm"
            >
              <Trash2 size={14} />{' '}
              {deletingAll
                ? 'Deleting...'
                : filter === 'All'
                  ? `Delete All (${filtered.length})`
                  : `Delete ${filter} (${filtered.length})`}
            </button>
          )}
        </div>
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
            const isBigshipCancelled = Boolean(ord.bigshipCancelledAt)
            const isBigshipBooked = Boolean(ord.bigshipOrderId && ord.trackingNumber && !isBigshipCancelled)
            const isBigshipDraft = Boolean(ord.bigshipOrderId && !ord.trackingNumber && !isBigshipCancelled)
            const isBusy = bigshipBusyId === ord.id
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
                      {isBigshipBooked && (
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            fontSize: '10.5px',
                            fontWeight: 800,
                            padding: '2px 8px',
                            borderRadius: '999px',
                            background: 'rgba(16, 185, 129, 0.2)',
                            color: '#6ee7b7',
                            border: '1px solid rgba(52, 211, 153, 0.45)',
                          }}
                        >
                          <CheckCircle2 size={11} /> Bigship AWB
                        </span>
                      )}
                      {ord.paymentMethod && (
                        <span style={{ fontSize: '11px', color: '#a0beb0', fontWeight: 600 }}>
                          {ord.paymentMethod}
                        </span>
                      )}
                      {isBigshipBooked && ord.courierPartner && (
                        <span style={{ fontSize: '11px', color: '#86efac', fontWeight: 600 }}>
                          &bull; Bigship ({ord.courierPartner})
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
                        <div style={{ fontSize: '12.5px', color: '#c8dad0', marginTop: '6px', lineHeight: 1.6 }}>
                          Payment ID: <code style={{ color: '#e8c872' }}>{ord.paymentId || 'N/A'}</code><br />
                          Coupon: <strong>{ord.couponCode || 'None'}</strong><br />
                          Courier: <strong>{ord.courierPartner || 'Unassigned'}</strong><br />
                          AWB / Tracking: <code style={{ color: '#86efac' }}>{ord.trackingNumber || 'Pending'}</code><br />
                          {ord.bigshipOrderId && (
                            <>
                              Bigship Order ID: <code style={{ color: '#fde68a' }}>{ord.bigshipOrderId}</code><br />
                            </>
                          )}
                          WhatsApp Alerts: <strong style={{ color: ord.whatsappOptIn === false ? '#fca5a5' : '#86efac' }}>{ord.whatsappOptIn === false ? 'Opted Out' : 'Opted In'}</strong><br />
                          Inventory: <strong>{ord.stockRestored ? 'Restocked ✓' : ord.stockDeducted ? 'Deducted ✓' : 'Standard'}</strong>
                        </div>
                      </div>
                    </div>

                    <div
                      style={{
                        marginBottom: '14px',
                        padding: '14px',
                        borderRadius: '12px',
                        background: isBigshipBooked
                          ? 'rgba(16, 185, 129, 0.12)'
                          : isBigshipCancelled
                          ? 'rgba(239, 68, 68, 0.08)'
                          : 'rgba(16, 185, 129, 0.07)',
                        border: isBigshipBooked
                          ? '1px solid rgba(52, 211, 153, 0.45)'
                          : isBigshipCancelled
                          ? '1px solid rgba(248, 113, 113, 0.35)'
                          : '1px solid rgba(16, 185, 129, 0.25)',
                      }}
                    >
                      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '10px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <strong style={{ fontSize: '12px', color: '#a7f3d0', letterSpacing: '0.04em', textTransform: 'uppercase' }}>
                            Bigship Automated Dispatch
                          </strong>
                          {isBigshipBooked ? (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '10.5px', fontWeight: 800, padding: '3px 9px', borderRadius: '999px', background: 'rgba(16, 185, 129, 0.25)', color: '#6ee7b7', border: '1px solid rgba(52, 211, 153, 0.5)' }}>
                              <CheckCircle2 size={12} /> BOOKED &amp; READY FOR PICKUP
                            </span>
                          ) : isBigshipDraft ? (
                            <span style={{ fontSize: '10.5px', fontWeight: 800, padding: '3px 9px', borderRadius: '999px', background: 'rgba(59, 130, 246, 0.2)', color: '#93c5fd', border: '1px solid rgba(96, 165, 250, 0.45)' }}>
                              DRAFT SAVED (#{ord.bigshipOrderId})
                            </span>
                          ) : isBigshipCancelled ? (
                            <span style={{ fontSize: '10.5px', fontWeight: 800, padding: '3px 9px', borderRadius: '999px', background: 'rgba(239, 68, 68, 0.2)', color: '#fca5a5', border: '1px solid rgba(248, 113, 113, 0.45)' }}>
                              CANCELLED IN BIGSHIP
                            </span>
                          ) : (
                            <span style={{ fontSize: '10.5px', fontWeight: 800, padding: '3px 9px', borderRadius: '999px', background: 'rgba(245, 158, 11, 0.16)', color: '#fde68a', border: '1px solid rgba(251, 191, 36, 0.4)' }}>
                              READY TO DISPATCH
                            </span>
                          )}
                        </div>
                      </div>

                      {isBigshipBooked && (
                        <div
                          style={{
                            marginBottom: '12px',
                            padding: '10px 12px',
                            borderRadius: '10px',
                            background: 'rgba(4, 20, 14, 0.7)',
                            border: '1px solid rgba(52, 211, 153, 0.35)',
                            fontSize: '12.5px',
                            color: '#e2ede8',
                            lineHeight: 1.55,
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#6ee7b7', fontWeight: 700, marginBottom: '4px' }}>
                            <CheckCircle2 size={15} /> Order successfully booked in Bigship!
                          </div>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'center' }}>
                            <span>Courier: <strong style={{ color: '#fff' }}>{ord.courierPartner || 'Bigship'}</strong></span>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                              AWB: <code style={{ color: '#86efac', fontWeight: 700 }}>{ord.trackingNumber}</code>
                              <button
                                type="button"
                                onClick={() => handleCopyAwb(ord.id, ord.trackingNumber)}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                  padding: '2px 7px',
                                  fontSize: '11px',
                                  borderRadius: '6px',
                                  border: '1px solid rgba(134, 239, 172, 0.35)',
                                  background: 'rgba(16, 185, 129, 0.15)',
                                  color: '#a7f3d0',
                                  cursor: 'pointer',
                                }}
                              >
                                {copiedAwbId === ord.id ? <><Check size={11} /> Copied</> : <><Copy size={11} /> Copy AWB</>}
                              </button>
                            </span>
                            <span>Bigship ID: <code style={{ color: '#fde68a' }}>{ord.bigshipOrderId}</code></span>
                            {Number(ord.bigshipFreight) > 0 && (
                              <span>Freight: <strong>₹{Number(ord.bigshipFreight).toLocaleString('en-IN')}</strong></span>
                            )}
                          </div>
                          {canShipBigship && (
                            <div style={{ fontSize: '11.5px', color: '#9ec4b2', marginTop: '5px' }}>
                              Next step: Download &amp; print the Bigship Label PDF below, then hand the parcel to the pickup rider.
                            </div>
                          )}
                        </div>
                      )}

                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
                        {isBigshipBooked ? (
                          <>
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '6px',
                                padding: '7px 12px',
                                borderRadius: '8px',
                                fontSize: '12px',
                                fontWeight: 700,
                                background: 'rgba(16, 185, 129, 0.22)',
                                color: '#6ee7b7',
                                border: '1px solid rgba(52, 211, 153, 0.5)',
                              }}
                            >
                              <CheckCircle2 size={14} /> Shipped via Bigship
                            </span>
                            {canShipBigship && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleBigshipDocument(ord, 'label')}
                                className="admin-btn admin-btn--gold admin-btn--sm"
                              >
                                <ExternalLink size={13} /> {isBusy ? 'Opening Label...' : 'Download Bigship Label PDF'}
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleBigshipTrack(ord)}
                              className="admin-btn admin-btn--ghost admin-btn--sm"
                            >
                              Live Track
                            </button>
                            {canSendNotifications && ord.whatsappOptIn !== false && (
                              <button
                                type="button"
                                disabled={waNotifyingId === ord.id}
                                onClick={() => handleSendShippedWhatsApp(ord)}
                                className="admin-btn admin-btn--ghost admin-btn--sm"
                                style={{ borderColor: 'rgba(37, 211, 102, 0.45)', color: '#86efac' }}
                              >
                                <MessageCircle size={13} /> {waNotifyingId === ord.id ? 'Sending...' : 'Notify Shipped (WhatsApp)'}
                              </button>
                            )}
                            {canShipBigship && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleBigshipCancel(ord)}
                                className="admin-btn admin-btn--danger admin-btn--sm"
                              >
                                Cancel Bigship
                              </button>
                            )}
                          </>
                        ) : canShipBigship ? (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleBigshipAutoShip(ord)}
                              className="admin-btn admin-btn--gold admin-btn--sm"
                            >
                              {isBusy ? (
                                <><Loader2 size={13} style={{ animation: 'spin 1s linear infinite' }} /> Booking in Bigship...</>
                              ) : (
                                <><Truck size={13} /> {isBigshipCancelled ? 'Book Again via Bigship' : 'Ship via Bigship (Auto AWB)'}</>
                              )}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleBigshipCreateAndQuote(ord)}
                              className="admin-btn admin-btn--ghost admin-btn--sm"
                            >
                              Compare Couriers
                            </button>
                          </>
                        ) : (
                          <span style={{ fontSize: '12px', color: '#9ec4b2' }}>
                            View-only access — Operations or Super Admin role required to book Bigship shipments.
                          </span>
                        )}
                      </div>

                      {isBusy && bigshipBusyStep && (
                        <div
                          role="status"
                          style={{
                            marginTop: '10px',
                            padding: '9px 12px',
                            borderRadius: '8px',
                            fontSize: '12px',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px',
                            background: 'rgba(16, 185, 129, 0.14)',
                            border: '1px solid rgba(52, 211, 153, 0.35)',
                            color: '#a7f3d0',
                          }}
                        >
                          <Loader2 size={14} style={{ flexShrink: 0, animation: 'spin 1s linear infinite' }} />
                          <span>{bigshipBusyStep}</span>
                        </div>
                      )}

                      {orderFeedbackMap[ord.id] && (
                        <div
                          role={orderFeedbackMap[ord.id].type === 'error' ? 'alert' : 'status'}
                          style={{
                            marginTop: '10px',
                            padding: '10px 12px',
                            borderRadius: '8px',
                            fontSize: '12.5px',
                            lineHeight: 1.45,
                            display: 'flex',
                            alignItems: 'flex-start',
                            gap: '8px',
                            background:
                              orderFeedbackMap[ord.id].type === 'error'
                                ? 'rgba(220, 38, 38, 0.16)'
                                : 'rgba(16, 185, 129, 0.16)',
                            border:
                              orderFeedbackMap[ord.id].type === 'error'
                                ? '1px solid rgba(248, 113, 113, 0.45)'
                                : '1px solid rgba(52, 211, 153, 0.45)',
                            color: orderFeedbackMap[ord.id].type === 'error' ? '#fecaca' : '#a7f3d0',
                          }}
                        >
                          {orderFeedbackMap[ord.id].type === 'error' ? (
                            <AlertCircle size={15} style={{ flexShrink: 0, marginTop: '2px' }} />
                          ) : (
                            <CheckCircle2 size={15} style={{ flexShrink: 0, marginTop: '2px' }} />
                          )}
                          <span>{orderFeedbackMap[ord.id].text}</span>
                        </div>
                      )}

                      {Array.isArray(bigshipRatesMap[ord.id]) && bigshipRatesMap[ord.id].length > 0 && (
                        <div style={{ marginTop: '10px', display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
                          <select
                            aria-label="Select Bigship Courier"
                            value={bigshipSelectedCourier[ord.id] || ''}
                            onChange={(e) => setBigshipSelectedCourier((prev) => ({ ...prev, [ord.id]: e.target.value }))}
                            style={{ minWidth: '240px', padding: '7px 10px', borderRadius: '8px', background: '#071c14', color: '#fff', border: '1px solid rgba(255,255,255,0.2)' }}
                          >
                            {bigshipRatesMap[ord.id].map((r) => (
                              <option key={r.courierId} value={String(r.courierId)}>
                                {r.courierName} ({r.courierType || 'Surface'}) — ₹{r.total ?? r.total_freight ?? r.base_freight} ({r.tat ? `${r.tat}d ETA` : 'Standard'})
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={bigshipBusyId === ord.id}
                            onClick={() => handleBigshipManifestDraft(ord)}
                            className="admin-btn admin-btn--gold admin-btn--sm"
                          >
                            Assign AWB Now
                          </button>
                        </div>
                      )}

                      {bigshipTrackMap[ord.id] && (
                        <div style={{ marginTop: '10px', padding: '10px 12px', borderRadius: '8px', background: 'rgba(0,0,0,0.35)', fontSize: '12px', color: '#e2ede8' }}>
                          <div>
                            <strong>Status:</strong> {bigshipTrackMap[ord.id].order_status || 'In Progress'} &bull;{' '}
                            <strong>Courier:</strong> {bigshipTrackMap[ord.id].courier_name || ord.courierPartner} &bull;{' '}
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

                    {(ord.cancelReason || ord.returnReason || normalizeStatus(ord.status) === 'return requested') && (
                      <div
                        style={{
                          marginBottom: '14px',
                          padding: '12px 14px',
                          borderRadius: '10px',
                          background: 'rgba(245, 158, 11, 0.1)',
                          border: '1px solid rgba(245, 158, 11, 0.35)',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          flexWrap: 'wrap',
                          gap: '12px',
                        }}
                      >
                        <div style={{ fontSize: '12.5px', color: '#fde68a', lineHeight: 1.5 }}>
                          <strong style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                            <RotateCcw size={14} /> Customer {ord.returnReason ? 'Return Request' : 'Cancellation Note'}
                          </strong>
                          <div style={{ color: '#fef3c7', marginTop: '3px' }}>
                            {ord.returnReason || ord.cancelReason || 'Customer requested a return.'}
                          </div>
                        </div>
                        {canManageOrders && normalizeStatus(ord.status) === 'return requested' && (
                          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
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
                              Approve Return &amp; Restock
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
                              Reject Return
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    <div className="admin-form" style={{ display: 'flex', flexDirection: 'column', gap: '10px', paddingTop: '12px', borderTop: '1px solid rgba(16, 185, 129, 0.15)' }}>
                      {canManageOrders && (
                        <>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
                            <label style={{ width: 'auto', flexDirection: 'row', alignItems: 'center', gap: '8px' }}>
                              Status:
                              <select
                                value={ord.status || 'Pending'}
                                disabled={savingId === ord.id}
                                onChange={(e) => handleStatusChange(ord, e.target.value)}
                                style={{ width: 'auto' }}
                              >
                                {STATUS_OPTIONS.filter((s) => s !== 'All').map((s) => (
                                  <option key={s} value={s}>{s}</option>
                                ))}
                              </select>
                            </label>

                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '6px 10px', borderRadius: '8px', background: 'rgba(16, 185, 129, 0.1)', border: '1px solid rgba(16, 185, 129, 0.25)', fontSize: '12px', color: '#a7f3d0' }}>
                              <Truck size={14} color="#10B981" />
                              <span>
                                Shipping Provider: <strong style={{ color: '#fff' }}>Bigship</strong>
                                {isBigshipBooked && ord.courierPartner && ord.courierPartner !== 'Bigship' ? ` (${ord.courierPartner})` : ''}
                              </span>
                            </div>
                          </div>

                          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: '1 1 220px' }}>
                              <Truck size={15} color="#10B981" />
                              <input
                                type="text"
                                aria-label="Tracking ID"
                                placeholder={ord.trackingNumber || 'Enter tracking ID (e.g. EM123456789IN)'}
                                value={trackingMap[ord.id] ?? ord.trackingNumber ?? ''}
                                onChange={(e) => setTrackingMap({ ...trackingMap, [ord.id]: e.target.value })}
                              />
                            </div>
                            <input
                              type="text"
                              aria-label="Courier note or weight"
                              style={{ flex: '1 1 200px' }}
                              placeholder={ord.dispatchNotes || 'Courier note / weight (e.g. 250g · Fragile)'}
                              value={notesMap[ord.id] ?? ord.dispatchNotes ?? ''}
                              onChange={(e) => setNotesMap({ ...notesMap, [ord.id]: e.target.value })}
                            />
                            <button
                              type="button"
                              disabled={savingId === ord.id}
                              onClick={() => handleSaveTracking(ord)}
                              className="admin-btn admin-btn--gold admin-btn--sm"
                            >
                              Save
                            </button>
                          </div>
                        </>
                      )}

                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
                        <button
                          type="button"
                          onClick={() => setPrintOrders([ord])}
                          className="admin-btn admin-btn--ghost admin-btn--sm"
                          style={{ borderColor: 'rgba(232, 200, 114, 0.5)', color: '#fde68a' }}
                        >
                          <Printer size={13} /> Print Delivery Sheet
                        </button>
                        <button
                          type="button"
                          disabled={pdfDownloading}
                          onClick={() => handleDownloadDeliveryPdf([ord])}
                          className="admin-btn admin-btn--ghost admin-btn--sm"
                        >
                          <FileText size={13} /> {pdfDownloading ? 'Generating...' : 'Download Sheet PDF'}
                        </button>
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => handleDeleteOrder(ord.id)}
                            className="admin-btn admin-btn--danger admin-btn--sm"
                          >
                            <Trash2 size={13} /> Delete
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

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
                <strong>Courier Dispatch &amp; Delivery Sheet</strong>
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
                const s = formatOrderDeliverySheet(ord, overridesById[ord.id] || {})
                return (
                  <article key={s.id} className="delivery-sheet-page">
                    <header className="delivery-sheet-head">
                      <div>
                        <div className="delivery-sheet-brand">PROTECT LIFE SCIENCES</div>
                        <h2>Courier Dispatch &amp; Delivery Sheet</h2>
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
                          <div><dt>Courier Partner</dt><dd>{s.courierPartner}</dd></div>
                          <div><dt>Tracking / AWB ID</dt><dd>{s.trackingNumber}</dd></div>
                          <div><dt>Payment ID</dt><dd>{s.paymentId}</dd></div>
                          <div><dt>Instructions / Weight</dt><dd>{s.dispatchNotes}</dd></div>
                        </dl>
                      </section>
                    </div>

                    <div className="delivery-sheet-sender">
                      <strong>SHIP FROM / RETURN ADDRESS:</strong> Protect Life Sciences &bull; Dispatch &amp; Wellness Logistics Desk &bull; Support: +91 73850 60011 &bull; www.protectgummies.com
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
                      <span>Courier Pickup Sign / Stamp: ______________________</span>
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
