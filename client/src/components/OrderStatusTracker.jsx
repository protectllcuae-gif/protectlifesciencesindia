import React, { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Copy,
  FileText,
  MapPin,
  Package,
  RefreshCw,
  RotateCcw,
  ShoppingBag,
  Truck,
  XCircle,
} from 'lucide-react'
import { useToast } from '../context/ToastContext'
import { openPrintableOrderInvoice } from '../utils/invoiceGenerator'

export const ORDER_JOURNEY_STEPS = [
  {
    key: 'placed',
    label: 'Order Placed',
    shortLabel: 'Placed',
    productState: 'Order Confirmed',
    icon: ClipboardCheck,
    description: 'We have received your order and reserved your bottles from our fresh batch.',
  },
  {
    key: 'packed',
    label: 'Packed & Ready',
    shortLabel: 'Packed',
    productState: 'Being Packed',
    icon: Package,
    description: 'Quality-checked and securely packed at our Pune dispatch hub for courier pickup.',
  },
  {
    key: 'shipped',
    label: 'Shipped',
    shortLabel: 'Shipped',
    productState: 'In Transit',
    icon: Truck,
    description: 'Handed over to our Bigship courier partner and on the way to your city.',
  },
  {
    key: 'out_for_delivery',
    label: 'Out for Delivery',
    shortLabel: 'Out Today',
    productState: 'Out for Delivery',
    icon: MapPin,
    description: 'Your parcel is with the local delivery executive — please keep your phone handy.',
  },
  {
    key: 'delivered',
    label: 'Delivered',
    shortLabel: 'Delivered',
    productState: 'Delivered',
    icon: CheckCircle2,
    description: 'Successfully delivered! Enjoy your daily Protect Gummies wellness routine.',
  },
]

export function resolveOrderStage(order, liveTracking = null) {
  const status = String(order?.status || 'Pending').trim().toLowerCase()
  const delivery = String(order?.deliveryStatus || '').trim().toLowerCase()
  const live = String(liveTracking?.order_status || order?.bigshipStatus || '').trim().toLowerCase()
  const combined = `${status} ${delivery} ${live}`

  if (status === 'cancelled' || status === 'canceled') {
    return {
      mode: 'special',
      specialType: 'cancelled',
      stepIndex: -1,
      badgeLabel: 'Cancelled',
      productState: 'Cancelled',
      headline: 'Order Cancelled',
      detail: order?.cancelReason
        ? `Reason: ${order.cancelReason}. Inventory has been released and any prepaid amount is refunded within 5–7 business days.`
        : 'This order was cancelled before delivery. Any prepaid amount is refunded within 5–7 business days.',
    }
  }

  if (status === 'returned' || status === 'refunded') {
    return {
      mode: 'special',
      specialType: 'returned',
      stepIndex: 4,
      badgeLabel: 'Returned',
      productState: 'Returned / Refunded',
      headline: 'Return Completed',
      detail:
        order?.returnResolutionNote ||
        'Your return has been completed and processed according to our refund policy.',
    }
  }

  if (status === 'return requested') {
    return {
      mode: 'special',
      specialType: 'return_requested',
      stepIndex: 4,
      badgeLabel: 'Return Requested',
      productState: 'Return Under Review',
      headline: 'Return Request Submitted',
      detail: order?.returnReason
        ? `Reason: ${order.returnReason}. Our support team is reviewing your request and will coordinate pickup shortly.`
        : 'Our support team is reviewing your return request and will contact you shortly.',
    }
  }

  if (combined.includes('rto')) {
    return {
      mode: 'special',
      specialType: 'rto',
      stepIndex: 2,
      badgeLabel: 'Return to Origin',
      productState: 'Returning to Hub',
      headline: 'Shipment Returning to Hub (RTO)',
      detail: 'The courier was unable to complete delivery and is returning the parcel. Please contact support for redelivery or refund.',
    }
  }

  if (status === 'delivered' || live.includes('delivered') || delivery === 'delivered') {
    return {
      mode: 'normal',
      stepIndex: 4,
      badgeLabel: 'Delivered',
      productState: 'Delivered',
    }
  }

  if (combined.includes('out for delivery') || combined.includes('out_for_delivery')) {
    return {
      mode: 'normal',
      stepIndex: 3,
      badgeLabel: 'Out for Delivery',
      productState: 'Out for Delivery',
    }
  }

  if (
    status === 'shipped' ||
    combined.includes('in transit') ||
    combined.includes('in_transit') ||
    combined.includes('dispatched') ||
    combined.includes('manifest')
  ) {
    return {
      mode: 'normal',
      stepIndex: 2,
      badgeLabel: 'Shipped',
      productState: order?.courierPartner ? `In Transit · ${order.courierPartner}` : 'In Transit',
    }
  }

  if (
    status === 'processing' ||
    status === 'confirmed' ||
    combined.includes('packed') ||
    combined.includes('pickup') ||
    combined.includes('awb') ||
    Boolean(order?.trackingNumber || order?.trackingId || order?.bigshipOrderId)
  ) {
    return {
      mode: 'normal',
      stepIndex: 1,
      badgeLabel: 'Packed & Processing',
      productState: 'Packed & Ready',
    }
  }

  return {
    mode: 'normal',
    stepIndex: 0,
    badgeLabel: 'Order Placed',
    productState: 'Order Placed',
  }
}

function formatOrderDate(order) {
  const dt = order.createdAt?.toDate
    ? order.createdAt.toDate()
    : order.createdAt?.seconds
      ? new Date(order.createdAt.seconds * 1000)
      : order.createdAt
        ? new Date(order.createdAt)
        : order.updatedAt
          ? new Date(order.updatedAt)
          : null
  if (!dt || Number.isNaN(dt.getTime())) return 'Recent'
  return dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

export default function OrderStatusTracker({
  order,
  catalogProducts = [],
  liveTracking = null,
  trackingLoading = false,
  onTrackShipment,
  canCancel = false,
  canReturn = false,
  onOpenCancel,
  onOpenReturn,
  onBuyAgain,
  allowPurchase = true,
  isEditingAction = false,
  actionPanel = null,
}) {
  const { showToast } = useToast()
  const stage = useMemo(() => resolveOrderStage(order, liveTracking), [order, liveTracking])
  const [selectedStepIdx, setSelectedStepIdx] = useState(null)
  const [detailsOpen, setDetailsOpen] = useState(false)

  const shortOrderCode = String(order.id || '').slice(-6).toUpperCase()
  const awbCode = liveTracking?.tracking_number || order.trackingNumber || order.trackingId || ''
  const courierName = liveTracking?.courier_name || order.courierPartner || (order.bigshipOrderId ? 'Bigship Logistics' : '')
  const isPaid = String(order.paymentStatus || '').toLowerCase() === 'paid'
  const activeStepIdx = stage.mode === 'normal' ? stage.stepIndex : -1
  const inspectedIdx = selectedStepIdx !== null ? selectedStepIdx : activeStepIdx
  const inspectedStep = inspectedIdx >= 0 ? ORDER_JOURNEY_STEPS[inspectedIdx] : null

  const copyValue = async (value, label) => {
    try {
      await navigator.clipboard.writeText(value)
      showToast(`${label} copied: ${value}`, 'info')
    } catch {
      showToast(`${label}: ${value}`, 'info')
    }
  }

  const resolveProductMeta = (item) => {
    const matched = catalogProducts.find(
      (p) =>
        (item?.slug && p.slug === item.slug) ||
        (item?.id && p.id === item.id) ||
        (item?.name && p.name?.toLowerCase() === item.name.toLowerCase())
    )
    return {
      slug: item?.slug || matched?.slug || '',
      image: item?.image_url || item?.image || matched?.image_url || matched?.image || '/images/protect-logo.png',
      productObj: matched || item,
    }
  }

  const getStepInsightText = () => {
    if (!inspectedStep) return ''
    if (inspectedIdx < activeStepIdx) {
      return `Completed — ${inspectedStep.description}`
    }
    if (inspectedIdx === activeStepIdx) {
      if (inspectedIdx === 2 && awbCode) {
        return `Currently in transit${courierName ? ` via ${courierName}` : ''} (AWB: ${awbCode}). Tap "Track Live Shipment" for the latest courier scan.`
      }
      if (inspectedIdx === 1 && courierName) {
        return `Packed & assigned to ${courierName}${awbCode ? ` (AWB: ${awbCode})` : ''}. Preparing for dispatch.`
      }
      return `Current Stage — ${inspectedStep.description}`
    }
    return `Upcoming — ${inspectedStep.description}`
  }

  const statusTone =
    stage.specialType === 'cancelled' || stage.specialType === 'rto'
      ? 'danger'
      : stage.specialType === 'return_requested' || stage.specialType === 'returned'
        ? 'warn'
        : activeStepIdx === 4
          ? 'success'
          : 'active'

  return (
    <article className={`ost-card ost-card--${statusTone}`} aria-label={`Order ${shortOrderCode}`}>
      {/* Header Row */}
      <div className="ost-header">
        <div className="ost-header__left">
          <div className="ost-id-row">
            <h3 className="ost-order-id">Order #{shortOrderCode}</h3>
            <button
              type="button"
              className="ost-copy-chip"
              onClick={() => copyValue(order.id, 'Order ID')}
              title="Copy full Order ID"
              aria-label={`Copy order ID ${shortOrderCode}`}
            >
              <Copy size={11} aria-hidden="true" />
              <span>Copy ID</span>
            </button>
          </div>
          <p className="ost-meta-line">
            <span>Placed {formatOrderDate(order)}</span>
            {courierName && <span>&bull; {courierName}</span>}
          </p>
        </div>

        <div className="ost-header__right">
          <div className="ost-price-block">
            <strong className="ost-total">₹{Number(order.total || 0).toLocaleString('en-IN')}</strong>
            <span className={`ost-pay-pill ${isPaid ? 'is-paid' : 'is-cod'}`}>
              {isPaid ? 'Prepaid · Paid' : 'COD · Pay on Delivery'}
            </span>
          </div>
          <span className={`ost-status-pill ost-status-pill--${statusTone}`}>
            {stage.badgeLabel}
          </span>
        </div>
      </div>

      {/* Interactive Product Journey Stepper OR Special Banner */}
      {stage.mode === 'normal' ? (
        <div className="ost-tracker">
          <div className="ost-stepper" role="tablist" aria-label="Order progress stages">
            {ORDER_JOURNEY_STEPS.map((step, idx) => {
              const Icon = step.icon
              const isCompleted = idx < activeStepIdx
              const isCurrent = idx === activeStepIdx
              const isSelected = idx === inspectedIdx

              return (
                <button
                  key={step.key}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  className={`ost-step ${isCompleted ? 'is-done' : ''} ${isCurrent ? 'is-current' : ''} ${isSelected ? 'is-selected' : ''}`}
                  onClick={() => setSelectedStepIdx(idx)}
                >
                  <span className="ost-step__track" aria-hidden="true">
                    {idx > 0 && (
                      <span className={`ost-step__line ost-step__line--left ${idx <= activeStepIdx ? 'is-filled' : ''}`} />
                    )}
                    <span className="ost-step__node">
                      {isCompleted ? <Check size={13} strokeWidth={2.8} /> : <Icon size={13} />}
                    </span>
                    {idx < ORDER_JOURNEY_STEPS.length - 1 && (
                      <span className={`ost-step__line ost-step__line--right ${idx < activeStepIdx ? 'is-filled' : ''}`} />
                    )}
                  </span>
                  <span className="ost-step__label ost-step__label--full">{step.label}</span>
                  <span className="ost-step__label ost-step__label--short">{step.shortLabel}</span>
                </button>
              )
            })}
          </div>

          {inspectedStep && (
            <div className="ost-stage-insight" role="tabpanel" aria-live="polite">
              <div className="ost-stage-insight__head">
                <strong>{inspectedStep.label}</strong>
                <span className={`ost-stage-tag ${inspectedIdx === activeStepIdx ? 'is-now' : inspectedIdx < activeStepIdx ? 'is-done' : ''}`}>
                  {inspectedIdx === activeStepIdx
                    ? 'Current Stage'
                    : inspectedIdx < activeStepIdx
                      ? 'Completed'
                      : 'Next Step'}
                </span>
              </div>
              <p>{getStepInsightText()}</p>
            </div>
          )}
        </div>
      ) : (
        <div className={`ost-special-banner ost-special-banner--${statusTone}`} role="status">
          <span className="ost-special-banner__icon" aria-hidden="true">
            {stage.specialType === 'cancelled' ? (
              <XCircle size={18} />
            ) : stage.specialType === 'rto' ? (
              <AlertTriangle size={18} />
            ) : (
              <RotateCcw size={18} />
            )}
          </span>
          <div>
            <strong>{stage.headline}</strong>
            <p>{stage.detail}</p>
          </div>
        </div>
      )}

      {/* Per-Product Visual State List */}
      <div className="ost-products">
        <div className="ost-products__title">
          Products in this Order ({Array.isArray(order.items) ? order.items.length : 0})
        </div>
        <div className="ost-product-list">
          {(order.items || []).map((item, idx) => {
            const meta = resolveProductMeta(item)
            const unitPrice = Number(item.price || 0)
            const qty = Math.max(1, Number(item.quantity || 1))
            return (
              <div key={`${item.slug || item.name || idx}-${idx}`} className="ost-product-row">
                <img
                  src={meta.image}
                  alt={item.name || 'Protect Gummies product'}
                  className="ost-product-thumb"
                  loading="lazy"
                />
                <div className="ost-product-info">
                  {meta.slug ? (
                    <Link to={`/product/${meta.slug}`} className="ost-product-name">
                      {item.name}
                    </Link>
                  ) : (
                    <span className="ost-product-name">{item.name}</span>
                  )}
                  <div className="ost-product-sub">
                    <span>Qty {qty}</span>
                    {unitPrice > 0 && <span>&bull; ₹{(unitPrice * qty).toLocaleString('en-IN')}</span>}
                  </div>
                </div>
                <div className="ost-product-right">
                  <span className={`ost-product-state ost-product-state--${statusTone}`}>
                    <span className="ost-product-state__dot" aria-hidden="true" />
                    {stage.productState}
                  </span>
                  {allowPurchase && onBuyAgain && (
                    <button
                      type="button"
                      className="ost-buy-again-btn"
                      onClick={() => onBuyAgain(meta.productObj)}
                    >
                      <ShoppingBag size={12} aria-hidden="true" />
                      <span>Buy Again</span>
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* Live Tracking Checkpoints (if fetched) */}
      {liveTracking && (
        <div className="ost-live-box" role="status">
          <div className="ost-live-box__head">
            <span>
              <strong>Live Courier Update:</strong> {liveTracking.order_status || 'In Transit'}
              {courierName ? ` · ${courierName}` : ''}
            </span>
            {awbCode && (
              <button
                type="button"
                className="ost-copy-chip"
                onClick={() => copyValue(awbCode, 'AWB Number')}
              >
                <Copy size={11} aria-hidden="true" />
                <span>AWB: {awbCode}</span>
              </button>
            )}
          </div>
          {Array.isArray(liveTracking.checkpoints) && liveTracking.checkpoints.length > 0 && (
            <ul className="ost-checkpoints">
              {liveTracking.checkpoints.slice(0, 5).map((cp, idx) => (
                <li key={idx}>
                  <span className="ost-checkpoint-dot" aria-hidden="true" />
                  <div>
                    <strong>{cp.order_status || cp.tag || 'Update'}</strong>
                    <span>{cp.message}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Expandable Delivery & Payment Details */}
      {detailsOpen && (
        <div className="ost-details-drawer">
          <div className="ost-details-grid">
            <div>
              <span className="ost-details-label">Delivery Address</span>
              <p>
                {order.name || order.customerName || 'Customer'}
                {order.address ? `, ${order.address}` : ''}
                {order.city ? `, ${order.city}` : ''}
                {order.state ? `, ${order.state}` : ''}
                {order.pincode ? ` - ${order.pincode}` : ''}
              </p>
            </div>
            <div>
              <span className="ost-details-label">Payment &amp; Tracking</span>
              <p>
                Method: <strong>{order.paymentMethod || 'Standard'}</strong>
                {order.couponCode ? ` · Coupon: ${order.couponCode}` : ''}
              </p>
              {awbCode ? (
                <p>
                  Tracking AWB: <strong>{awbCode}</strong>{' '}
                  <button
                    type="button"
                    className="ost-inline-copy"
                    onClick={() => copyValue(awbCode, 'AWB Number')}
                  >
                    Copy
                  </button>
                </p>
              ) : (
                <p>Tracking AWB will appear here as soon as courier pickup is assigned.</p>
              )}
            </div>
          </div>

          {(order.cancelReason || order.returnReason || order.returnResolutionNote) && (
            <div className="ost-notes-box">
              {order.cancelReason && <div><strong>Cancellation Reason:</strong> {order.cancelReason}</div>}
              {order.returnReason && <div><strong>Return Reason:</strong> {order.returnReason}</div>}
              {order.returnResolutionNote && <div><strong>Support Update:</strong> {order.returnResolutionNote}</div>}
            </div>
          )}
        </div>
      )}

      {/* Action Footer */}
      {!isEditingAction && (
        <div className="ost-actions">
          <div className="ost-actions__left">
            <button
              type="button"
              className="ost-action-btn ost-action-btn--muted"
              onClick={() => setDetailsOpen((prev) => !prev)}
              aria-expanded={detailsOpen}
            >
              {detailsOpen ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
              <span>{detailsOpen ? 'Hide Details' : 'Order Details'}</span>
            </button>
            <button
              type="button"
              className="ost-action-btn ost-action-btn--muted"
              onClick={() => {
                const opened = openPrintableOrderInvoice(order)
                if (opened) {
                  showToast('Receipt opened — tap Print / Save as PDF.', 'info')
                } else {
                  showToast('Pop-up blocked — allow pop-ups to open your invoice.', 'warning')
                }
              }}
            >
              <FileText size={13} aria-hidden="true" />
              <span>Invoice / Receipt</span>
            </button>
          </div>

          <div className="ost-actions__right">
            {(order.bigshipOrderId || awbCode) && (
              <button
                type="button"
                className="ost-action-btn ost-action-btn--primary"
                disabled={trackingLoading}
                onClick={() => onTrackShipment(order)}
              >
                <RefreshCw size={13} className={trackingLoading ? 'ost-spin' : ''} aria-hidden="true" />
                <span>{trackingLoading ? 'Checking...' : 'Track Live Shipment'}</span>
              </button>
            )}
            {canCancel && (
              <button
                type="button"
                className="ost-action-btn ost-action-btn--danger"
                onClick={() => onOpenCancel(order.id)}
              >
                Cancel Order
              </button>
            )}
            {canReturn && (
              <button
                type="button"
                className="ost-action-btn ost-action-btn--warn"
                onClick={() => onOpenReturn(order.id)}
              >
                Request Return
              </button>
            )}
          </div>
        </div>
      )}

      {isEditingAction && actionPanel}
    </article>
  )
}
