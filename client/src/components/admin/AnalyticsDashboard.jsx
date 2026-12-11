import React, { useEffect, useState } from 'react'
import { db } from '../../firebase'
import { collection, getDocs } from 'firebase/firestore'
import { TrendingUp, ShoppingBag, Package, Clock, RotateCcw, AlertTriangle } from 'lucide-react'
import { DEFAULT_INITIAL_STOCK, LOW_STOCK_THRESHOLD, isNonRevenueStatus, normalizeStock } from '../../utils/inventory'

export default function AnalyticsDashboard() {
  const [stats, setStats] = useState({
    orders: 0,
    revenue: 0,
    products: 0,
    pendingOrders: 0,
    returnRequests: 0,
    cancelledOrReturned: 0,
  })
  const [recentOrders, setRecentOrders] = useState([])
  const [revenueSeries, setRevenueSeries] = useState([])
  const [categorySales, setCategorySales] = useState([])
  const [topProducts, setTopProducts] = useState([])
  const [lowStockProducts, setLowStockProducts] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [ordersSnap, productsSnap] = await Promise.all([
          getDocs(collection(db, 'orders')),
          getDocs(collection(db, 'products')),
        ])

        const orderDocs = ordersSnap.docs.map((d) => ({ id: d.id, ...d.data() }))
        orderDocs.sort((a, b) => {
          const tA = a.createdAt?.seconds || (a.createdAt ? Date.parse(a.createdAt) / 1000 : 0) || (a.updatedAt ? Date.parse(a.updatedAt) / 1000 : 0) || 0
          const tB = b.createdAt?.seconds || (b.createdAt ? Date.parse(b.createdAt) / 1000 : 0) || (b.updatedAt ? Date.parse(b.updatedAt) / 1000 : 0) || 0
          return tB - tA
        })
        const productDocs = productsSnap.docs.map((d) => ({ id: d.id, ...d.data() }))

        const validOrders = orderDocs.filter((o) => !isNonRevenueStatus(o.status))
        const revenue = validOrders.reduce((sum, o) => sum + (Number(o.total || o.totalAmount) || 0), 0)
        const pendingOrders = orderDocs.filter((o) => String(o.status || 'pending').toLowerCase() === 'pending').length
        const returnRequests = orderDocs.filter((o) => String(o.status || '').toLowerCase() === 'return requested').length
        const cancelledOrReturned = orderDocs.filter((o) => isNonRevenueStatus(o.status)).length

        const lowStock = productDocs
          .map((p) => ({
            id: p.id,
            name: p.name || p.slug,
            stock: normalizeStock(p.stock, DEFAULT_INITIAL_STOCK),
          }))
          .filter((p) => p.stock <= LOW_STOCK_THRESHOLD)
          .sort((a, b) => a.stock - b.stock)
        setLowStockProducts(lowStock)

        const toIsoDayKey = (dt) => {
          const y = dt.getFullYear()
          const m = String(dt.getMonth() + 1).padStart(2, '0')
          const d = String(dt.getDate()).padStart(2, '0')
          return `${y}-${m}-${d}`
        }
        const dayMap = new Map()
        for (let i = 6; i >= 0; i -= 1) {
          const d = new Date()
          d.setDate(d.getDate() - i)
          dayMap.set(toIsoDayKey(d), {
            date: d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
            amount: 0,
          })
        }
        validOrders.forEach((o) => {
          const dt = o.createdAt?.toDate ? o.createdAt.toDate() : o.createdAt ? new Date(o.createdAt) : o.updatedAt ? new Date(o.updatedAt) : null
          if (!dt || Number.isNaN(dt.getTime())) return
          const key = toIsoDayKey(dt)
          if (dayMap.has(key)) {
            dayMap.get(key).amount += Number(o.total || o.totalAmount) || 0
          }
        })
        setRevenueSeries(Array.from(dayMap.values()))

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

        setCategorySales(
          Array.from(catCounts.entries())
            .map(([category, count]) => ({ category, count }))
            .sort((a, b) => b.count - a.count)
            .slice(0, 5)
        )
        setTopProducts(
          Array.from(prodCounts.entries())
            .map(([name, count]) => ({ name, count }))
            .sort((a, b) => b.count - a.count)
            .slice(0, 5)
        )

        setStats({
          orders: orderDocs.length,
          revenue,
          products: productDocs.length,
          pendingOrders,
          returnRequests,
          cancelledOrReturned,
        })
        setRecentOrders(orderDocs.slice(0, 6))
      } catch (err) {
        setError(err?.message || 'Failed to load analytics data.')
      } finally {
        setLoading(false)
      }
    }
    fetchData()
  }, [])

  const kpis = [
    { label: 'Gross Revenue', value: `₹${stats.revenue.toLocaleString('en-IN')}`, icon: TrendingUp },
    { label: 'Total Orders', value: stats.orders, icon: ShoppingBag },
    { label: 'Catalog Size', value: stats.products, icon: Package },
    { label: 'Pending Orders', value: stats.pendingOrders, icon: Clock },
    {
      label: 'Returns / Cancels',
      value: stats.returnRequests > 0 ? `${stats.returnRequests} req / ${stats.cancelledOrReturned}` : stats.cancelledOrReturned,
      icon: RotateCcw,
    },
  ]

  const maxRevenue = Math.max(...revenueSeries.map((d) => d.amount), 1)
  const maxCatCount = Math.max(...categorySales.map((c) => c.count), 1)

  if (loading) {
    return <div className="admin-new-empty-msg">Loading analytics...</div>
  }

  return (
    <div>
      {error && (
        <div role="alert" style={{ background: 'rgba(220,38,38,0.14)', border: '1px solid rgba(220,38,38,0.35)', color: '#fca5a5', padding: '12px 16px', borderRadius: '10px', marginBottom: '16px', fontSize: '13px' }}>
          {error}
        </div>
      )}
      <div className="admin-stats-grid">
        {kpis.map((kpi) => {
          const Icon = kpi.icon
          return (
            <div key={kpi.label} className="admin-stat-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <div className="admin-stat-card__label">{kpi.label}</div>
                <div className="admin-stat-card__value">{kpi.value}</div>
              </div>
              <div style={{ width: '38px', height: '38px', borderRadius: '10px', background: 'rgba(16, 185, 129, 0.14)', color: '#10B981', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Icon size={18} />
              </div>
            </div>
          )
        })}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))', gap: '20px' }}>
        <div className="admin-panel" style={{ marginBottom: 0 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <h3 className="admin-panel__title" style={{ marginBottom: 0, borderBottom: 'none', paddingBottom: 0 }}>Revenue Trend (Last 7 Days)</h3>
            <span style={{ fontSize: '11px', color: '#10B981', fontWeight: 700 }}>INR</span>
          </div>
          <div style={{ height: '160px', display: 'flex', alignItems: 'flex-end', gap: '10px', borderBottom: '1px solid rgba(16, 185, 129, 0.2)', paddingBottom: '8px' }}>
            {revenueSeries.map((d) => {
              const pct = Math.max(8, (d.amount / maxRevenue) * 100)
              return (
                <div key={d.date} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px', height: '100%', justifyContent: 'flex-end' }}>
                  <span style={{ fontSize: '10px', color: '#a0beb0', fontWeight: 600 }}>
                    {d.amount > 0 ? `₹${d.amount.toLocaleString('en-IN')}` : ''}
                  </span>
                  <div
                    style={{
                      width: '100%',
                      maxWidth: '28px',
                      height: `${pct}%`,
                      borderRadius: '6px 6px 0 0',
                      background: 'linear-gradient(180deg, #e8c872 0%, #10B981 100%)',
                    }}
                  />
                  <span style={{ fontSize: '10px', color: '#a0beb0', fontWeight: 700 }}>{d.date}</span>
                </div>
              )
            })}
          </div>
        </div>

        <div className="admin-panel" style={{ marginBottom: 0 }}>
          <h3 className="admin-panel__title">Category Sales Distribution</h3>
          {categorySales.length === 0 ? (
            <p className="admin-new-empty-msg">No order items recorded yet.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {categorySales.map((c) => (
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
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))', gap: '20px', marginTop: '20px' }}>
        <div className="admin-panel" style={{ marginBottom: 0 }}>
          <h3 className="admin-panel__title">Recent Orders</h3>
          {recentOrders.length === 0 ? (
            <p className="admin-new-empty-msg">No orders yet.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {recentOrders.map((ord) => (
                <div key={ord.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: '10px', borderBottom: '1px solid rgba(16, 185, 129, 0.12)' }}>
                  <div>
                    <strong style={{ fontSize: '13px', color: '#10B981' }}>#{ord.id.slice(-6).toUpperCase()}</strong>
                    <div style={{ fontSize: '12px', color: '#a0beb0' }}>{ord.name || ord.customerName || 'Customer'}</div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <strong style={{ fontSize: '13.5px', color: '#ffffff' }}>₹{(Number(ord.total || ord.totalAmount) || 0).toLocaleString('en-IN')}</strong>
                    <div style={{ fontSize: '11px', color: '#e8c872' }}>{ord.status || 'Pending'}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="admin-panel" style={{ marginBottom: 0 }}>
          <h3 className="admin-panel__title">Top Selling Gummies</h3>
          {topProducts.length === 0 ? (
            <p className="admin-new-empty-msg">No product sales recorded yet.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {topProducts.map((p, idx) => (
                <div key={p.name} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: '10px', borderBottom: '1px solid rgba(16, 185, 129, 0.12)' }}>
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
          {lowStockProducts.length === 0 ? (
            <p className="admin-new-empty-msg" style={{ color: '#86efac' }}>
              All catalog products are well stocked (&gt; {LOW_STOCK_THRESHOLD} units).
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {lowStockProducts.map((p) => (
                <div key={p.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: '10px', borderBottom: '1px solid rgba(16, 185, 129, 0.12)' }}>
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
