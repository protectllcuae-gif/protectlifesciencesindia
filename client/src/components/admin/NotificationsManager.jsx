import React, { useEffect, useMemo, useState } from 'react'
import {
  Bell,
  Clock,
  Copy,
  Check,
  Send,
  ShieldCheck,
  RefreshCw,
  MessageCircle,
  Eye,
  Save,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react'
import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore'
import { auth, db } from '../../firebase'

const DEFAULT_SETTINGS = {
  orderConfirmedEnabled: true,
  orderShippedEnabled: true,
  refillReminderEnabled: true,
  refillDaysAfterOrder: 25,
  refillMaxWindowDays: 35,
  minCooldownDays: 21,
  quietHoursStartIst: '20:30',
  quietHoursEndIst: '09:30',
  templates: {
    orderConfirmed: 'protect_order_confirmed',
    orderShipped: 'protect_order_shipped',
    refillReminder: 'protect_gentle_refill',
  },
}

const FALLBACK_TEMPLATES = [
  {
    key: 'orderConfirmed',
    name: 'protect_order_confirmed',
    category: 'UTILITY',
    language: 'en',
    purpose: 'Sent once right after a customer places an order.',
    body: 'Hi {{1}}, thank you for choosing Protect Gummies. Your order #{{2}} ({{3}}) for ₹{{4}} is confirmed. We will share your tracking link once dispatched. Reply STOP anytime to pause updates.',
  },
  {
    key: 'orderShipped',
    name: 'protect_order_shipped',
    category: 'UTILITY',
    language: 'en',
    purpose: 'Sent once when Bigship assigns a courier AWB.',
    body: 'Hi {{1}}, good news — your Protect Gummies order #{{2}} has been dispatched via {{3}}. Tracking AWB: {{4}}. Reply TRACK anytime to check delivery status, or STOP to opt out.',
  },
  {
    key: 'refillReminder',
    name: 'protect_gentle_refill',
    category: 'MARKETING',
    language: 'en',
    purpose: 'Sent at most once around Day 25 of a 30-day bottle (strictly outside quiet hours, never to opted-out users).',
    body: 'Hi {{1}}, hope you are enjoying your {{2}} from Protect Gummies. Your 30-day routine may be nearing a refill — reply REORDER if you would like a quick reorder link, or STOP anytime to opt out of reminders.',
  },
]

function cleanPhone(raw) {
  const digits = String(raw || '').replace(/\D/g, '')
  if (!digits) return ''
  if (digits.length === 10) return `91${digits}`
  return digits
}

function getOrderTimestampMs(ord) {
  if (ord?.createdAt?.toDate) return ord.createdAt.toDate().getTime()
  if (typeof ord?.createdAt?.seconds === 'number') return ord.createdAt.seconds * 1000
  const parsed = Date.parse(ord?.createdAt || ord?.updatedAt || '')
  return Number.isNaN(parsed) ? null : parsed
}

export default function NotificationsManager({ orders = [], loading = false, onRefreshOrders }) {
  const [settings, setSettings] = useState(DEFAULT_SETTINGS)
  const [templates, setTemplates] = useState(FALLBACK_TEMPLATES)
  const [quietHoursActive, setQuietHoursActive] = useState(false)
  const [savingSettings, setSavingSettings] = useState(false)
  const [dryRunResult, setDryRunResult] = useState(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [copiedKey, setCopiedKey] = useState('')

  const getAuthHeaders = async () => {
    const headers = { 'Content-Type': 'application/json' }
    try {
      const token = await auth?.currentUser?.getIdToken?.()
      if (token) headers.Authorization = `Bearer ${token}`
    } catch {
      // ignore
    }
    return headers
  }

  useEffect(() => {
    let active = true
    ;(async () => {
      try {
        const snap = await getDoc(doc(db, 'settings', 'notifications'))
        if (active && snap?.exists?.()) {
          const data = snap.data() || {}
          setSettings({
            ...DEFAULT_SETTINGS,
            ...data,
            templates: {
              ...DEFAULT_SETTINGS.templates,
              ...(data.templates || {}),
            },
          })
        }
      } catch {
        // default settings remain
      }

      try {
        const headers = await getAuthHeaders()
        const res = await fetch('/api/whatsapp/notify/templates', { headers })
        if (active && res.ok) {
          const data = await res.json()
          if (Array.isArray(data.templates) && data.templates.length > 0) {
            setTemplates(data.templates)
          }
          setQuietHoursActive(Boolean(data.quietHoursActive))
        }
      } catch {
        // fallback templates already set
      }
    })()
    return () => {
      active = false
    }
  }, [])

  const optedOutCount = useMemo(
    () => orders.filter((o) => o.whatsappOptIn === false).length,
    [orders]
  )

  const localEligibleOrders = useMemo(() => {
    const now = Date.now()
    const minDays = Math.max(14, Number(settings.refillDaysAfterOrder || 25))
    const maxDays = Math.max(minDays + 3, Number(settings.refillMaxWindowDays || 35))
    const cooldownMs = Math.max(14, Number(settings.minCooldownDays || 21)) * 86_400_000

    // Compute most recent refill reminder timestamp per phone across all orders
    const lastNotifiedByPhone = new Map()
    for (const ord of orders) {
      if (!ord.refillReminderSentAt) continue
      const p = cleanPhone(ord.phone || ord.customerPhone)
      const sentMs = Date.parse(String(ord.refillReminderSentAt))
      if (p && !Number.isNaN(sentMs)) {
        const prev = lastNotifiedByPhone.get(p) || 0
        if (sentMs > prev) lastNotifiedByPhone.set(p, sentMs)
      }
    }

    const seenPhones = new Set()
    const list = []

    for (const ord of orders) {
      if (ord.whatsappOptIn === false) continue
      if (ord.refillReminderSentAt) continue
      const st = String(ord.status || '').toLowerCase()
      if (st === 'cancelled' || st === 'returned' || st === 'return requested') continue
      const phone = cleanPhone(ord.phone || ord.customerPhone)
      if (phone.length < 10 || seenPhones.has(phone)) continue
      const lastSentMs = lastNotifiedByPhone.get(phone)
      if (lastSentMs && now - lastSentMs < cooldownMs) continue
      const ts = getOrderTimestampMs(ord)
      if (!ts) continue
      const ageDays = Math.floor((now - ts) / 86_400_000)
      if (ageDays < minDays || ageDays > maxDays) continue
      seenPhones.add(phone)
      list.push({
        order: ord,
        phone,
        ageDays,
        firstName: String(ord.name || ord.customerName || 'there').trim().split(/\s+/)[0] || 'there',
        primaryProduct: ord.items?.[0]?.name || 'Protect Gummies',
      })
    }
    return list
  }, [orders, settings.refillDaysAfterOrder, settings.refillMaxWindowDays, settings.minCooldownDays])

  const handleSaveSettings = async (e) => {
    e.preventDefault()
    setSavingSettings(true)
    setNotice('')
    setError('')
    try {
      await setDoc(
        doc(db, 'settings', 'notifications'),
        {
          ...settings,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      )
      setNotice('Notification preferences and anti-spam guardrails saved to Firebase.')
    } catch (err) {
      setError(err?.message || 'Could not save notification settings.')
    } finally {
      setSavingSettings(false)
    }
  }

  const runRefillEvaluation = async (dryRun = true) => {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const headers = await getAuthHeaders()
      const lastNotifiedByPhone = {}
      for (const o of orders) {
        if (!o.refillReminderSentAt) continue
        const p = cleanPhone(o.phone || o.customerPhone)
        const sentMs = Date.parse(String(o.refillReminderSentAt))
        if (p && !Number.isNaN(sentMs) && (!lastNotifiedByPhone[p] || sentMs > lastNotifiedByPhone[p])) {
          lastNotifiedByPhone[p] = sentMs
        }
      }
      // Strip heavy Base64 image_url fields from items to stay well under the 100kb API body limit
      const serializedOrders = orders.map((o) => ({
        id: o.id,
        name: o.name || o.customerName || '',
        phone: o.phone || o.customerPhone || '',
        status: o.status || 'Pending',
        items: (Array.isArray(o.items) ? o.items : []).slice(0, 10).map((it) => ({
          name: String(it?.name || 'Protect Gummies').slice(0, 120),
          quantity: Number(it?.quantity || 1),
        })),
        whatsappOptIn: o.whatsappOptIn !== false,
        refillReminderSentAt: o.refillReminderSentAt || null,
        createdAt: getOrderTimestampMs(o) ? new Date(getOrderTimestampMs(o)).toISOString() : o.createdAt || null,
      }))
      const res = await fetch('/api/whatsapp/notify/refill-reminders', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          orders: serializedOrders,
          lastNotifiedByPhone,
          settings,
          dryRun,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.ok) {
        throw new Error(data.error || `Request failed (HTTP ${res.status}).`)
      }

      if (dryRun) {
        setDryRunResult(data)
        setQuietHoursActive(Boolean(data.quietHoursActive))
        setNotice(
          `Dry Run complete: ${data.eligibleCount} customer(s) eligible for a gentle Day-${settings.refillDaysAfterOrder} refill check-in (${data.skippedCount} skipped by anti-spam rules).`
        )
      } else {
        const sentIds = (data.results || []).filter((r) => r.ok && r.sent).map((r) => r.orderId)
        let stampFailures = 0
        for (const orderId of sentIds) {
          try {
            await updateDoc(doc(db, 'orders', orderId), {
              refillReminderSentAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            })
          } catch {
            stampFailures += 1
          }
        }
        if (stampFailures > 0) {
          setError(`Warning: ${stampFailures} order(s) could not be marked as reminded in Firestore.`)
        }
        setNotice(
          `Refill batch processed: ${data.sentCount} of ${data.attempted} template reminder(s) delivered via Meta WhatsApp Cloud API.`
        )
        if (onRefreshOrders) await onRefreshOrders()
      }
    } catch (err) {
      setError(err?.message || 'Refill reminder request failed.')
    } finally {
      setBusy(false)
    }
  }

  const handleMarkManualReminderSent = async (ord) => {
    try {
      await updateDoc(doc(db, 'orders', ord.id), {
        refillReminderSentAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      })
      setNotice(`Marked order #${ord.id.slice(-8).toUpperCase()} as reminded (prevents duplicate reminders).`)
      if (onRefreshOrders) await onRefreshOrders()
    } catch (err) {
      setError(err?.message || 'Could not record refill reminder timestamp.')
    }
  }

  const copyTemplate = async (key, text) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedKey(key)
      setTimeout(() => setCopiedKey(''), 2000)
    } catch {
      // ignore
    }
  }

  return (
    <div>
      {/* Anti-Spam Guardrail Banner */}
      <div
        className="admin-panel"
        style={{
          marginBottom: '20px',
          background: 'rgba(9, 40, 29, 0.92)',
          border: '1px solid rgba(16, 185, 129, 0.3)',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
            <ShieldCheck size={22} color="#6ee7b7" style={{ flexShrink: 0, marginTop: '2px' }} />
            <div>
              <h3 style={{ margin: 0, fontSize: '15px', color: '#e8c872' }}>
                Non-Intrusive Customer Notification Guardrails
              </h3>
              <p style={{ margin: '4px 0 0', fontSize: '12.5px', color: '#c8dad0', lineHeight: 1.5 }}>
                Max <strong>1 gentle refill check-in per order</strong> &bull; <strong>{settings.minCooldownDays}-day cooldown</strong> per customer &bull;
                Strict <strong>IST Quiet Hours ({settings.quietHoursStartIst} – {settings.quietHoursEndIst})</strong> &bull;
                Instant <strong>STOP</strong> opt-out built into the WhatsApp Bot &amp; Checkout.
              </p>
            </div>
          </div>
          <span
            className={`admin-badge ${quietHoursActive ? 'admin-badge--yellow' : 'admin-badge--green'}`}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '6px 10px' }}
          >
            <Clock size={12} />
            {quietHoursActive ? 'Quiet Hours Active (Sends Paused)' : 'Sending Window Open (IST)'}
          </span>
        </div>
      </div>

      {/* KPI Row */}
      <div className="admin-stats-grid">
        <div className="admin-stat-card">
          <div className="admin-stat-card__label">Orders Scanned</div>
          <div className="admin-stat-card__value">{loading ? '...' : orders.length}</div>
          <div className="admin-stat-card__change">Live from Firestore</div>
        </div>
        <div className="admin-stat-card">
          <div className="admin-stat-card__label">Eligible for Day-{settings.refillDaysAfterOrder} Refill</div>
          <div className="admin-stat-card__value" style={{ color: '#6ee7b7' }}>
            {loading ? '...' : localEligibleOrders.length}
          </div>
          <div className="admin-stat-card__change positive">Deduplicated by phone</div>
        </div>
        <div className="admin-stat-card">
          <div className="admin-stat-card__label">Opted-Out Customers</div>
          <div className="admin-stat-card__value">{loading ? '...' : optedOutCount}</div>
          <div className="admin-stat-card__change">Always skipped</div>
        </div>
        <div className="admin-stat-card">
          <div className="admin-stat-card__label">Cooldown Protection</div>
          <div className="admin-stat-card__value" style={{ fontSize: '20px', color: '#e8c872' }}>
            {settings.minCooldownDays} Days
          </div>
          <div className="admin-stat-card__change">Zero spam guarantee</div>
        </div>
      </div>

      {notice && (
        <div
          role="status"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            background: 'rgba(16,185,129,0.14)',
            border: '1px solid rgba(16,185,129,0.35)',
            color: '#a7f3d0',
            padding: '11px 14px',
            borderRadius: '8px',
            marginBottom: '16px',
            fontSize: '12.5px',
          }}
        >
          <CheckCircle2 size={15} /> {notice}
        </div>
      )}
      {error && (
        <div
          role="alert"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            background: 'rgba(220,38,38,0.14)',
            border: '1px solid rgba(220,38,38,0.35)',
            color: '#fca5a5',
            padding: '11px 14px',
            borderRadius: '8px',
            marginBottom: '16px',
            fontSize: '12.5px',
          }}
        >
          <AlertCircle size={15} /> {error}
        </div>
      )}

      {/* Automation Settings */}
      <div className="admin-panel" style={{ marginBottom: '20px' }}>
        <h3 style={{ margin: '0 0 14px', fontSize: '16px', color: '#ffffff', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Bell size={16} color="#e8c872" /> Automation Rules &amp; Meta Template Names
        </h3>
        <form className="admin-form" onSubmit={handleSaveSettings} style={{ display: 'grid', gap: '14px' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '18px' }}>
            {[
              { key: 'orderConfirmedEnabled', label: 'Order Confirmed Alert (Utility)' },
              { key: 'orderShippedEnabled', label: 'Order Shipped + Bigship AWB Alert (Utility)' },
              { key: 'refillReminderEnabled', label: 'Gentle Day-25 Refill Check-In (Marketing)' },
            ].map((item) => (
              <label
                key={item.key}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: '8px',
                  width: 'auto',
                  textTransform: 'none',
                  letterSpacing: 'normal',
                  fontSize: '12.5px',
                  color: '#e6edf3',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={Boolean(settings[item.key])}
                  onChange={(e) => setSettings((prev) => ({ ...prev, [item.key]: e.target.checked }))}
                  style={{ width: '16px', height: '16px' }}
                />
                {item.label}
              </label>
            ))}
          </div>

          <div className="admin-form-grid-2">
            <label>
              Send Refill Reminder After (Days)
              <input
                type="number"
                min="15"
                max="60"
                value={settings.refillDaysAfterOrder}
                onChange={(e) => setSettings((prev) => ({ ...prev, refillDaysAfterOrder: Number(e.target.value) || 25 }))}
              />
            </label>
            <label>
              Minimum Cooldown Between Reminders (Days)
              <input
                type="number"
                min="14"
                max="90"
                value={settings.minCooldownDays}
                onChange={(e) => setSettings((prev) => ({ ...prev, minCooldownDays: Number(e.target.value) || 21 }))}
              />
            </label>
          </div>

          <div className="admin-form-grid-2">
            <label>
              Order Shipped Meta Template Name
              <input
                type="text"
                value={settings.templates.orderShipped}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    templates: { ...prev.templates, orderShipped: e.target.value.trim() },
                  }))
                }
              />
            </label>
            <label>
              Gentle Refill Meta Template Name
              <input
                type="text"
                value={settings.templates.refillReminder}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    templates: { ...prev.templates, refillReminder: e.target.value.trim() },
                  }))
                }
              />
            </label>
          </div>

          <div>
            <button type="submit" disabled={savingSettings} className="admin-btn admin-btn--gold admin-btn--sm">
              <Save size={14} /> {savingSettings ? 'Saving...' : 'Save Guardrail Settings'}
            </button>
          </div>
        </form>
      </div>

      {/* Day-25 Eligible Refill Queue */}
      <div className="admin-panel" style={{ marginBottom: '20px' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '10px', marginBottom: '14px' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '16px', color: '#ffffff' }}>
              Refill Reminder Queue ({localEligibleOrders.length} Ready)
            </h3>
            <p style={{ margin: '4px 0 0', fontSize: '12.5px', color: '#a0beb0' }}>
              Only shows opted-in customers whose 30-day bottle is between Day {settings.refillDaysAfterOrder} and Day {settings.refillMaxWindowDays} and who have not been reminded yet.
            </p>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            <button
              type="button"
              disabled={busy}
              onClick={() => runRefillEvaluation(true)}
              className="admin-btn admin-btn--ghost admin-btn--sm"
            >
              <Eye size={13} /> Preview Eligible (Dry Run)
            </button>
            <button
              type="button"
              disabled={busy || localEligibleOrders.length === 0 || quietHoursActive}
              onClick={() => runRefillEvaluation(false)}
              className="admin-btn admin-btn--gold admin-btn--sm"
            >
              <Send size={13} /> {busy ? 'Processing...' : `Send via Meta Template (${localEligibleOrders.length})`}
            </button>
            {onRefreshOrders && (
              <button type="button" onClick={onRefreshOrders} disabled={loading} className="admin-btn admin-btn--ghost admin-btn--sm">
                <RefreshCw size={13} /> Refresh
              </button>
            )}
          </div>
        </div>

        {dryRunResult && (
          <div style={{ background: 'rgba(16,185,129,0.08)', border: '1px solid rgba(16,185,129,0.22)', borderRadius: '8px', padding: '10px 12px', marginBottom: '12px', fontSize: '12px', color: '#c8dad0' }}>
            <strong>Server Dry-Run Verification:</strong> {dryRunResult.eligibleCount} eligible &bull; {dryRunResult.skippedCount} protected/skipped
            {dryRunResult.quietHoursActive ? ' • Quiet Hours active (live sends automatically paused).' : ' • Sending window open.'}
          </div>
        )}

        {localEligibleOrders.length === 0 ? (
          <p style={{ margin: 0, fontSize: '13px', color: '#a0beb0' }}>
            No orders are currently in the Day {settings.refillDaysAfterOrder}–{settings.refillMaxWindowDays} refill window.
            When orders reach Day {settings.refillDaysAfterOrder}, they will automatically appear here.
          </p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px', color: '#e5efe9' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid rgba(16, 185, 129, 0.2)', textAlign: 'left', color: '#e8c872' }}>
                  <th style={{ padding: '8px' }}>Customer</th>
                  <th style={{ padding: '8px' }}>Product Purchased</th>
                  <th style={{ padding: '8px' }}>Order Age</th>
                  <th style={{ padding: '8px', textAlign: 'right' }}>Polite Action</th>
                </tr>
              </thead>
              <tbody>
                {localEligibleOrders.map(({ order, phone, ageDays, firstName, primaryProduct }) => {
                  const politeMsg = `Hi ${firstName}, hope you are enjoying your ${primaryProduct} from Protect Gummies. Your 30-day routine may be nearing a refill — reply REORDER if you would like a quick reorder link, or reply STOP anytime to opt out of reminders.`
                  const waHref = `https://wa.me/${phone}?text=${encodeURIComponent(politeMsg)}`
                  return (
                    <tr key={order.id} style={{ borderBottom: '1px solid rgba(16, 185, 129, 0.1)' }}>
                      <td style={{ padding: '8px' }}>
                        <strong>{order.name || order.customerName || 'Customer'}</strong>
                        <div style={{ fontSize: '11px', color: '#a0beb0' }}>+{phone}</div>
                      </td>
                      <td style={{ padding: '8px' }}>{primaryProduct}</td>
                      <td style={{ padding: '8px' }}>Day {ageDays}</td>
                      <td style={{ padding: '8px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'inline-flex', gap: '6px' }}>
                          <a
                            href={waHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => handleMarkManualReminderSent(order)}
                            className="admin-btn admin-btn--gold admin-btn--sm"
                            style={{ textDecoration: 'none' }}
                          >
                            <MessageCircle size={12} /> Send Gentle Check-In
                          </a>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Meta Business Manager Approved Template Library */}
      <div className="admin-panel">
        <h3 style={{ margin: '0 0 6px', fontSize: '16px', color: '#ffffff' }}>
          Meta Business Manager WhatsApp Templates (Ready to Submit)
        </h3>
        <p style={{ margin: '0 0 14px', fontSize: '12.5px', color: '#a0beb0', lineHeight: 1.5 }}>
          Meta requires pre-approved templates for proactive WhatsApp messages sent after 24 hours.
          Copy these 3 professional, non-pushy templates into <strong>Meta WhatsApp Manager &rarr; Message Templates</strong>.
        </p>

        <div style={{ display: 'grid', gap: '12px' }}>
          {templates.map((tpl) => (
            <div
              key={tpl.key || tpl.name}
              style={{
                background: '#082319',
                border: '1px solid rgba(16, 185, 129, 0.22)',
                borderRadius: '10px',
                padding: '14px',
              }}
            >
              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <code style={{ color: '#e8c872', fontSize: '13px', fontWeight: 700 }}>{tpl.name}</code>
                  <span className={`admin-badge ${tpl.category === 'UTILITY' ? 'admin-badge--green' : 'admin-badge--blue'}`}>
                    {tpl.category}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => copyTemplate(tpl.name, tpl.body)}
                  className="admin-btn admin-btn--ghost admin-btn--sm"
                >
                  {copiedKey === tpl.name ? <Check size={12} /> : <Copy size={12} />}
                  {copiedKey === tpl.name ? 'Copied!' : 'Copy Body'}
                </button>
              </div>
              <p style={{ margin: '0 0 8px', fontSize: '12px', color: '#9ec4b2' }}>{tpl.purpose}</p>
              <div
                style={{
                  background: '#04140e',
                  border: '1px solid rgba(255,255,255,0.08)',
                  borderRadius: '8px',
                  padding: '10px 12px',
                  fontSize: '12.5px',
                  color: '#e6edf3',
                  lineHeight: 1.5,
                }}
              >
                {tpl.body}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
