import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { db } from '../../firebase'
import { collection, getDocs } from 'firebase/firestore'
import {
  TrendingUp,
  ShoppingBag,
  Package,
  Clock,
  RotateCcw,
  AlertTriangle,
  Calendar,
  RefreshCw,
  Truck,
  CreditCard,
} from 'lucide-react'
import {
  DEFAULT_INITIAL_STOCK,
  LOW_STOCK_THRESHOLD,
  isNonRevenueStatus,
  normalizeStock,
} from '../../utils/inventory'

const RANGE_PRESETS = [
  { id: '7d', label: '1 Week', days: 7 },
  { id: '15d', label: '15 Days', days: 15 },
  { id: '30d', label: '1 Month', days: 30 },
  { id: '60d', label: '2 Months', days: 60 },
  { id: '90d', label: '3 Months', days: 90 },
  { id: 'custom', label: 'Calendar', days: null },
]

function toIsoInputDate(dt) {
  const y = dt.getFullYear()
  const m = String(dt.getMonth() + 1).padStart(2, '0')
  const d = String(dt.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function parseInputDate(str, endOfDay = false) {
  if (!str) return null
  const parts = String(str).split('-').map(Number)
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null
  const [y, m, d] = parts
  return endOfDay ? new Date(y, m - 1, d, 23, 59, 59, 999) : new Date(y, m - 1, d, 0, 0, 0, 0)
}

function extractOrderDate(order) {
  if (!order) return null
  if (typeof order.createdAt?.toDate === 'function') {
    const dt = order.createdAt.toDate()
    return Number.isNaN(dt?.getTime?.()) ? null : dt
  }
  if (typeof order.createdAt?.seconds === 'number') {
    const dt = new Date(order.createdAt.seconds * 1000)
    return Number.isNaN(dt.getTime()) ? null : dt
  }
  const raw = order.createdAt || order.updatedAt
  if (!raw) return null
  const dt = new Date(raw)
  return Number.isNaN(dt.getTime()) ? null : dt
}

function resolveDateRange(presetId, customStart, customEnd) {
  const now = new Date()
  const preset = RANGE_PRESETS.find((p) => p.id === presetId) || RANGE_PRESETS[0]

  if (preset.id === 'custom') {
    const parsedStart = parseInputDate(customStart, false)
    const parsedEnd = parseInputDate(customEnd, true)
    const fallbackStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29, 0, 0, 0, 0)
    const fallbackEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999)
    let start = parsedStart || fallbackStart
    let end = parsedEnd || fallbackEnd
    if (start > end) {
      const swap = new Date(end.getFullYear(), end.getMonth(), end.getDate(), 0, 0, 0, 0)
      end = new Date(start.getFullYear(), start.getMonth(), start.getDate(), 23, 59, 59, 999)
      start = swap
    }
    const spanDays = Math.max(1, Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1)
    return {
      start,
      end,
      spanDays,
      titleLabel: `${start.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })} – ${end.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}`,
    }
  }

  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999)
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (preset.days - 1), 0, 0, 0, 0)
  return {
    start,
    end,
    spanDays: preset.days,
    titleLabel: `Last ${preset.days} Days`,
  }
}

function buildRevenueBuckets(validOrders, start, end, spanDays) {
  const useWeekly = spanDays > 31
  const buckets = []

  if (!useWeekly) {
    const dayMap = new Map()
    const cursor = new Date(start.getFullYear(), start.getMonth(), start.getDate())
    const endDay = new Date(end.getFullYear(), end.getMonth(), end.getDate())
    while (cursor <= endDay) {
      const key = toIsoInputDate(cursor)
      const entry = {
        key,
        date: cursor.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
        shortLabel:
          spanDays > 15
            ? cursor.getDate() % 3 === 1 || key === toIsoInputDate(endDay)
              ? cursor.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })
              : ''
            : cursor.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
        amount: 0,
        orders: 0,
      }
      dayMap.set(key, entry)
      buckets.push(entry)
      cursor.setDate(cursor.getDate() + 1)
    }

    validOrders.forEach((o) => {
      const dt = extractOrderDate(o)
      if (!dt) return
      const entry = dayMap.get(toIsoInputDate(dt))
      if (entry) {
        entry.amount += Number(o.total || o.totalAmount) || 0
        entry.orders += 1
      }
    })
    return { buckets, granularity: 'Daily' }
  }

  let cursor = new Date(start.getFullYear(), start.getMonth(), start.getDate(), 0, 0, 0, 0)
  const endMs = end.getTime()
  while (cursor.getTime() <= endMs) {
    const bucketStart = new Date(cursor)
    const bucketEnd = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 6, 23, 59, 59, 999)
    if (bucketEnd.getTime() > endMs) bucketEnd.setTime(endMs)
    const label = `${bucketStart.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}`
    buckets.push({
      key: toIsoInputDate(bucketStart),
      startMs: bucketStart.getTime(),
      endMs: bucketEnd.getTime(),
      date: `${label} – ${bucketEnd.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}`,
      shortLabel: label,
      amount: 0,
      orders: 0,
    })
    cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 7, 0, 0, 0, 0)
  }

  validOrders.forEach((o) => {
    const dt = extractOrderDate(o)
    if (!dt) return
    const ms = dt.getTime()
    const bucket = buckets.find((b) => ms >= b.startMs && ms <= b.endMs)
    if (bucket) {
      bucket.amount += Number(o.total || o.totalAmount) || 0
      bucket.orders += 1
    }
  })

  return { buckets, granularity: 'Weekly' }
}

export default function AnalyticsDashboard() {
  const [rawOrders, setRawOrders] = useState([])
  const [rawProducts, setRawProducts] = useState([])
  const [rangePreset, setRangePreset] = useState('7d')
  const [customStart, setCustomStart] = useState(() => {
    const d = new Date()
    d.setDate(d.getDate() - 29)
    return toIsoInputDate(d)
  })
  const [customEnd, setCustomEnd] = useState(() => toIsoInputDate(new Date()))
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')

  const fetchData = useCallback(async ({ isManualRefresh = false } = {}) => {
    if (isManualRefresh) setRefreshing(true)
    else setLoading(true)
    setError('')
    try {
      const [ordersSnap, productsSnap] = await Promise.all([
        getDocs(collection(db, 'orders')),
        getDocs(collection(db, 'products')),
      ])

      const orderDocs = ordersSnap.docs.map((d) => ({ id: d.id, ...d.data() }))
      orderDocs.sort((a, b) => {
        const dtA = extractOrderDate(a)?.getTime() || 0
        const dtB = extractOrderDate(b)?.getTime() || 0
        return dtB - dtA
      })
      const productDocs = productsSnap.docs.map((d) => ({ id: d.id, ...d.data() }))

      setRawOrders(orderDocs)
      setRawProducts(productDocs)
    } catch (err) {
      setError(err?.message || 'Failed to load analytics data.')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    fetchData()
  }, [fetchData])

  const analytics = useMemo(() => {
    const { start, end, spanDays, titleLabel } = resolveDateRange(rangePreset, customStart, customEnd)
    const startMs = start.getTime()
    const endMs = end.getTime()

    const ordersInRange = rawOrders.filter((o) => {
      const dt = extractOrderDate(o)
      if (!dt) return false
      const ms = dt.getTime()
      return ms >= startMs && ms <= endMs
    })

    const validOrders = ordersInRange.filter((o) => !isNonRevenueStatus(o.status))
    // Separate Collected Revenue (paid prepaid + delivered/remitted COD) from pending COD orders
    const collectedRevenue = validOrders.reduce((sum, o) => {
      const amount = Number(o.total || o.totalAmount) || 0
      const isCod =
        /cod|whatsapp/i.test(String(o.paymentMethod || '')) ||
        String(o.paymentStatus || '').toLowerCase() === 'cod_pending'
      if (!isCod) {
        return String(o.paymentStatus || 'paid').toLowerCase() === 'paid' ? sum + amount : sum
      }
      const st = String(o.status || '').toLowerCase()
      const remit = String(o.codRemittanceStatus || '').toLowerCase()
      return st === 'delivered' || remit === 'remitted' || remit === 'collected_pending_remittance'
        ? sum + amount
        : sum
    }, 0)
    const revenue = collectedRevenue
    const avgOrderValue = validOrders.length > 0 ? Math.round(revenue / validOrders.length) : 0
    const pendingOrders = ordersInRange.filter(
      (o) => String(o.status || 'pending').toLowerCase() === 'pending'
    ).length
    const returnRequests = ordersInRange.filter(
      (o) => String(o.status || '').toLowerCase() === 'return requested'
    ).length
    const cancelledOrReturned = ordersInRange.filter((o) => isNonRevenueStatus(o.status)).length

    const prepaidCount = ordersInRange.filter(
      (o) =>
        o.paymentStatus === 'paid' ||
        String(o.paymentMethod || '').toLowerCase().includes('hdfc') ||
        String(o.paymentMethod || '').toLowerCase().includes('razorpay')
    ).length
    const codCount = Math.max(0, ordersInRange.length - prepaidCount)
    const bigshipShipped = ordersInRange.filter((o) => Boolean(o.bigshipOrderId)).length

    const { buckets: revenueSeries, granularity } = buildRevenueBuckets(validOrders, start, end, spanDays)

    const catCounts = new Map()
    const prodCounts = new Map()
    validOrders.forEach((o) => {
      ;(o.items || []).forEach((item) => {
        const qty = Number(item.quantity) || 1
        const cat = item.category || 'Wellness'
        catCounts.set(cat, (catCounts.get(cat) || 0) + qty)
        const name = item.name || item.slug || 'Product'
        prodCounts.set(name, (prodCounts.get(name) || 0) + qty)
      })
    })

    const categorySales = Array.from(catCounts.entries())
      .map(([category, count]) => ({ category, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5)

    const topProducts = Array.from(prodCounts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5)

    const lowStockProducts = rawProducts
      .map((p) => ({
        id: p.id,
        name: p.name || p.slug,
        stock: normalizeStock(p.stock, DEFAULT_INITIAL_STOCK),
      }))
      .filter((p) => p.stock <= LOW_STOCK_THRESHOLD)
      .sort((a, b) => a.stock - b.stock)

    return {
      titleLabel,
      granularity,
      spanDays,
      revenueSeries,
      categorySales,
      topProducts,
      lowStockProducts,
      recentOrders: ordersInRange.slice(0, 6),
      stats: {
        orders: ordersInRange.length,
        revenue,
        avgOrderValue,
        products: rawProducts.length,
        pendingOrders,
        returnRequests,
        cancelledOrReturned,
        prepaidCount,
        codCount,
        bigshipShipped,
      },
    }
  }, [rawOrders, rawProducts, rangePreset, customStart, customEnd])

  const kpis = [
    {
      label: 'Gross Revenue',
      value: `₹${analytics.stats.revenue.toLocaleString('en-IN')}`,
      sub: analytics.stats.avgOrderValue > 0 ? `Avg ₹${analytics.stats.avgOrderValue.toLocaleString('en-IN')}/order` : analytics.titleLabel,
      icon: TrendingUp,
    },
    {
      label: 'Total Orders',
      value: analytics.stats.orders,
      sub:
        analytics.stats.orders === 0 && rawOrders.length > 0
          ? `${rawOrders.length} older order(s) — expand range`
          : `${analytics.stats.prepaidCount} Prepaid · ${analytics.stats.codCount} COD`,
      icon: ShoppingBag,
    },
    {
      label: 'Bigship Dispatched',
      value: analytics.stats.bigshipShipped,
      sub: `${analytics.stats.products} active SKUs`,
      icon: Truck,
    },
    {
      label: 'Pending Orders',
      value: analytics.stats.pendingOrders,
      sub: analytics.titleLabel,
      icon: Clock,
    },
    {
      label: 'Returns / Cancels',
      value:
        analytics.stats.returnRequests > 0
          ? `${analytics.stats.returnRequests} req / ${analytics.stats.cancelledOrReturned}`
          : analytics.stats.cancelledOrReturned,
      sub: `${analytics.stats.products} catalog products`,
      icon: RotateCcw,
    },
  ]

  const maxRevenue = Math.max(...analytics.revenueSeries.map((d) => d.amount), 1)
  const maxCatCount = Math.max(...analytics.categorySales.map((c) => c.count), 1)

  if (loading) {
    return <div className="admin-new-empty-msg">Loading analytics...</div>
  }

  return (
    <div>
      {error && (
        <div
          role="alert"
          style={{
            background: 'rgba(220,38,38,0.14)',
            border: '1px solid rgba(220,38,38,0.35)',
            color: '#fca5a5',
            padding: '12px 16px',
            borderRadius: '10px',
            marginBottom: '16px',
            fontSize: '13px',
          }}
        >
          {error}
        </div>
      )}

      {/* Timeframe & Calendar Filter Bar */}
      <div
        className="admin-panel"
        style={{
          marginBottom: '20px',
          padding: '14px 18px',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              fontSize: '12px',
              fontWeight: 800,
              color: '#e8c872',
              textTransform: 'uppercase',
              letterSpacing: '0.06em',
              marginRight: '4px',
            }}
          >
            <Calendar size={14} /> Insights Window:
          </span>
          <div role="group" aria-label="Analytics time range" style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
            {RANGE_PRESETS.map((preset) => {
              const active = rangePreset === preset.id
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setRangePreset(preset.id)}
                  aria-pressed={active}
                  style={{
                    padding: '6px 12px',
                    borderRadius: '8px',
                    border: active ? '1px solid #e8c872' : '1px solid rgba(16, 185, 129, 0.25)',
                    background: active ? 'linear-gradient(135deg, #10B981, #059669)' : 'rgba(4, 20, 14, 0.7)',
                    color: active ? '#ffffff' : '#a0beb0',
                    fontSize: '12px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    transition: 'all 0.15s ease',
                  }}
                >
                  {preset.label}
                </button>
              )
            })}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          {rangePreset === 'custom' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
              <input
                type="date"
                aria-label="From date"
                value={customStart}
                max={customEnd}
                onChange={(e) => {
                  setCustomStart(e.target.value)
                  setRangePreset('custom')
                }}
                style={{
                  background: '#04140e',
                  border: '1px solid rgba(232, 200, 114, 0.35)',
                  color: '#ffffff',
                  borderRadius: '8px',
                  padding: '5px 8px',
                  fontSize: '12px',
                }}
              />
              <span style={{ color: '#a0beb0', fontSize: '12px' }}>to</span>
              <input
                type="date"
                aria-label="To date"
                value={customEnd}
                min={customStart}
                onChange={(e) => {
                  setCustomEnd(e.target.value)
                  setRangePreset('custom')
                }}
                style={{
                  background: '#04140e',
                  border: '1px solid rgba(232, 200, 114, 0.35)',
                  color: '#ffffff',
                  borderRadius: '8px',
                  padding: '5px 8px',
                  fontSize: '12px',
                }}
              />
            </div>
          )}
          <span style={{ fontSize: '11.5px', color: '#a0beb0', fontWeight: 600 }}>
            {analytics.titleLabel} · {analytics.granularity}
            {analytics.stats.orders === 0 && rawOrders.length > 0 ? ` (${rawOrders.length} all-time)` : ''}
          </span>
          <button
            type="button"
            onClick={() => fetchData({ isManualRefresh: true })}
            disabled={refreshing}
            aria-label="Refresh analytics"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              padding: '6px 10px',
              borderRadius: '8px',
              border: '1px solid rgba(16, 185, 129, 0.28)',
              background: 'rgba(16, 185, 129, 0.12)',
              color: '#86efac',
              fontSize: '12px',
              fontWeight: 700,
              cursor: refreshing ? 'wait' : 'pointer',
            }}
          >
            <RefreshCw size={13} /> {refreshing ? 'Syncing...' : 'Refresh'}
          </button>
        </div>
      </div>

      <div className="admin-stats-grid">
        {kpis.map((kpi) => {
          const Icon = kpi.icon
          return (
            <div
              key={kpi.label}
              className="admin-stat-card"
              style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}
            >
              <div>
                <div className="admin-stat-card__label">{kpi.label}</div>
                <div className="admin-stat-card__value">{kpi.value}</div>
                <div style={{ fontSize: '11px', color: '#8bb3a0', marginTop: '4px' }}>{kpi.sub}</div>
              </div>
              <div
                style={{
                  width: '38px',
                  height: '38px',
                  borderRadius: '10px',
                  background: 'rgba(16, 185, 129, 0.14)',
                  color: '#10B981',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <Icon size={18} />
              </div>
            </div>
          )
        })}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))', gap: '20px' }}>
        <div className="admin-panel" style={{ marginBottom: 0 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', gap: '8px', flexWrap: 'wrap' }}>
            <h3 className="admin-panel__title" style={{ marginBottom: 0, borderBottom: 'none', paddingBottom: 0 }}>
              Revenue Trend ({analytics.titleLabel})
            </h3>
            <span style={{ fontSize: '11px', color: '#10B981', fontWeight: 700 }}>
              {analytics.granularity} · INR
            </span>
          </div>
          <div
            style={{
              height: '170px',
              display: 'flex',
              alignItems: 'flex-end',
              gap: analytics.revenueSeries.length > 16 ? '4px' : '10px',
              borderBottom: '1px solid rgba(16, 185, 129, 0.2)',
              paddingBottom: '8px',
              overflowX: 'auto',
            }}
          >
            {analytics.revenueSeries.map((d) => {
              const pct = d.amount > 0 ? Math.max(10, (d.amount / maxRevenue) * 100) : 4
              const compact = analytics.revenueSeries.length > 16
              return (
                <div
                  key={d.key}
                  title={`${d.date}: ₹${d.amount.toLocaleString('en-IN')} (${d.orders} order${d.orders === 1 ? '' : 's'})`}
                  style={{
                    flex: compact ? '1 0 14px' : '1 1 0',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: '6px',
                    height: '100%',
                    justifyContent: 'flex-end',
                  }}
                >
                  {!compact && (
                    <span style={{ fontSize: '10px', color: '#a0beb0', fontWeight: 600, whiteSpace: 'nowrap' }}>
                      {d.amount > 0 ? `₹${d.amount.toLocaleString('en-IN')}` : ''}
                    </span>
                  )}
                  <div
                    style={{
                      width: '100%',
                      maxWidth: compact ? '18px' : '28px',
                      height: `${pct}%`,
                      borderRadius: '6px 6px 0 0',
                      background:
                        d.amount > 0
                          ? 'linear-gradient(180deg, #e8c872 0%, #10B981 100%)'
                          : 'rgba(16, 185, 129, 0.14)',
                    }}
                  />
                  <span style={{ fontSize: '9.5px', color: '#a0beb0', fontWeight: 700, whiteSpace: 'nowrap', minHeight: '13px' }}>
                    {d.shortLabel}
                  </span>
                </div>
              )
            })}
          </div>
        </div>

        <div className="admin-panel" style={{ marginBottom: 0 }}>
          <h3 className="admin-panel__title">Category Sales Distribution</h3>
          {analytics.categorySales.length === 0 ? (
            <p className="admin-new-empty-msg">No order items recorded in {analytics.titleLabel.toLowerCase()}.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {analytics.categorySales.map((c) => (
                <div key={c.category}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12.5px', marginBottom: '5px', color: '#e2ede8' }}>
                    <strong>{c.category}</strong>
                    <span style={{ color: '#a0beb0' }}>{c.count} units</span>
                  </div>
                  <div style={{ height: '8px', borderRadius: '999px', background: '#04140e', overflow: 'hidden' }}>
                    <div
                      style={{
                        width: `${(c.count / maxCatCount) * 100}%`,
                        height: '100%',
                        background: 'linear-gradient(90deg, #10B981, #e8c872)',
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          <div
            style={{
              marginTop: '16px',
              paddingTop: '12px',
              borderTop: '1px solid rgba(16, 185, 129, 0.15)',
              display: 'flex',
              justifyContent: 'space-between',
              gap: '10px',
              fontSize: '12px',
              color: '#a0beb0',
              flexWrap: 'wrap',
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
              <CreditCard size={13} color="#10B981" /> Prepaid: <strong style={{ color: '#fff' }}>{analytics.stats.prepaidCount}</strong>
            </span>
            <span>
              COD: <strong style={{ color: '#fff' }}>{analytics.stats.codCount}</strong>
            </span>
            <span>
              Catalog: <strong style={{ color: '#fff' }}>{analytics.stats.products}</strong>
            </span>
          </div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))', gap: '20px', marginTop: '20px' }}>
        <div className="admin-panel" style={{ marginBottom: 0 }}>
          <h3 className="admin-panel__title">Recent Orders ({analytics.titleLabel})</h3>
          {analytics.recentOrders.length === 0 ? (
            <p className="admin-new-empty-msg">No orders in this date window.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {analytics.recentOrders.map((ord) => (
                <div
                  key={ord.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    paddingBottom: '10px',
                    borderBottom: '1px solid rgba(16, 185, 129, 0.12)',
                  }}
                >
                  <div>
                    <strong style={{ fontSize: '13px', color: '#10B981' }}>
                      #{ord.id.slice(-6).toUpperCase()}
                    </strong>
                    <div style={{ fontSize: '12px', color: '#a0beb0' }}>
                      {ord.name || ord.customerName || 'Customer'}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <strong style={{ fontSize: '13.5px', color: '#ffffff' }}>
                      ₹{(Number(ord.total || ord.totalAmount) || 0).toLocaleString('en-IN')}
                    </strong>
                    <div style={{ fontSize: '11px', color: '#e8c872' }}>{ord.status || 'Pending'}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="admin-panel" style={{ marginBottom: 0 }}>
          <h3 className="admin-panel__title">Top Selling Gummies</h3>
          {analytics.topProducts.length === 0 ? (
            <p className="admin-new-empty-msg">No product sales recorded in this range.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {analytics.topProducts.map((p, idx) => (
                <div
                  key={p.name}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    paddingBottom: '10px',
                    borderBottom: '1px solid rgba(16, 185, 129, 0.12)',
                  }}
                >
                  <span style={{ fontSize: '13px', color: '#e2ede8' }}>
                    <strong style={{ color: '#e8c872', marginRight: '8px' }}>#{idx + 1}</strong>
                    {p.name}
                  </span>
                  <strong style={{ fontSize: '12.5px', color: '#10B981' }}>{p.count} sold</strong>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="admin-panel" style={{ marginBottom: 0 }}>
          <h3 className="admin-panel__title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <AlertTriangle size={15} color="#f59e0b" /> Low Stock Inventory Alert
          </h3>
          {analytics.lowStockProducts.length === 0 ? (
            <p className="admin-new-empty-msg" style={{ color: '#86efac' }}>
              All catalog products are well stocked (&gt; {LOW_STOCK_THRESHOLD} units).
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {analytics.lowStockProducts.map((p) => (
                <div
                  key={p.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    paddingBottom: '10px',
                    borderBottom: '1px solid rgba(16, 185, 129, 0.12)',
                  }}
                >
                  <span style={{ fontSize: '13px', color: '#e2ede8' }}>{p.name}</span>
                  <span className={`admin-badge ${p.stock <= 0 ? 'admin-badge--red' : 'admin-badge--yellow'}`}>
                    {p.stock <= 0 ? 'Out of Stock' : `${p.stock} left`}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
