import React, { useEffect, useMemo, useState } from 'react'
import { Users, Download, Mail, Copy, Check, MessageCircle, Ticket, RefreshCw, Search } from 'lucide-react'
import { collection, doc, getDocs, orderBy, query, serverTimestamp, setDoc } from 'firebase/firestore'
import { db } from '../../firebase'
import { useCampaign } from '../../context/CampaignContext'

function escapeCsvCell(value) {
  const str = String(value ?? '')
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str
  return `"${safe.replace(/"/g, '""')}"`
}

function cleanPhoneForWa(raw) {
  const digits = String(raw || '').replace(/\D/g, '')
  if (!digits) return ''
  if (digits.length === 10) return `91${digits}`
  return digits
}

export default function CampaignManager({ permissions = { canManageSettings: true } }) {
  const canManageSettings = permissions?.canManageSettings !== false
  const { registeredEmails, registeredLeads, launchGateMode, setLaunchGateMode, activePhase } = useCampaign()
  const [waitlistLeads, setWaitlistLeads] = useState([])
  const [gateSaving, setGateSaving] = useState(false)
  const [gateNotice, setGateNotice] = useState('')
  const [leadsLoading, setLeadsLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [searchTerm, setSearchTerm] = useState('')

  const [discountCode, setDiscountCode] = useState('EARLY20')
  const [discountPercent, setDiscountPercent] = useState('20')
  const [discountMaxUses, setDiscountMaxUses] = useState('200')
  const [emailSubject, setEmailSubject] = useState(
    'Thank You for Choosing Protect Gummies! Your Exclusive 20% OFF Early Access Discount'
  )
  const [emailBody, setEmailBody] = useState(
    'Hi {{name}},\n\nThank you so much for registering early and choosing Protect Gummies! We are officially live and thrilled to welcome you.\n\nAs a token of appreciation for our first 200 Early Access customers, enjoy {{discount}}% OFF your order using your exclusive code: {{code}} (limited to the first 200 redemptions).\n\nShop the collection here: https://www.protectgummies.com/shop\n\nWarm regards,\nTeam Protect Life Sciences\n\n---\nYou received this email because you registered for Protect Gummies Early Access.\nTo unsubscribe from future marketing emails, reply UNSUBSCRIBE or visit https://www.protectgummies.com/data-deletion'
  )

  const [creatingCoupon, setCreatingCoupon] = useState(false)
  const [couponNotice, setCouponNotice] = useState('')
  const [couponError, setCouponError] = useState('')
  const [copiedState, setCopiedState] = useState('')

  const loadWaitlist = async () => {
    setLeadsLoading(true)
    setLoadError('')
    try {
      let snap
      try {
        snap = await getDocs(query(collection(db, 'waitlist'), orderBy('createdAt', 'desc')))
      } catch {
        snap = await getDocs(collection(db, 'waitlist'))
      }
      const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
      setWaitlistLeads(rows)
    } catch (err) {
      setLoadError(err?.message || 'Could not load Early Access records from Firestore.')
    } finally {
      setLeadsLoading(false)
    }
  }

  useEffect(() => {
    loadWaitlist()
  }, [])

  const allLeads = useMemo(() => {
    if (waitlistLeads.length > 0) return waitlistLeads
    if (registeredLeads.length > 0) return registeredLeads
    return registeredEmails.map((email, idx) => ({
      id: `local-${idx}`,
      name: '',
      whatsapp: '',
      email,
      source: 'local_cache',
    }))
  }, [waitlistLeads, registeredLeads, registeredEmails])

  const filteredLeads = useMemo(() => {
    const q = searchTerm.trim().toLowerCase()
    if (!q) return allLeads
    return allLeads.filter((l) =>
      `${l.name || ''} ${l.email || ''} ${l.whatsapp || ''} ${l.utm_source || ''} ${l.source || ''}`
        .toLowerCase()
        .includes(q)
    )
  }, [allLeads, searchTerm])

  const uniqueEmails = useMemo(() => {
    const seen = new Set()
    const list = []
    for (const l of allLeads) {
      const em = String(l.email || '').trim().toLowerCase()
      if (em && em.includes('@') && !seen.has(em)) {
        seen.add(em)
        list.push(em)
      }
    }
    return list
  }, [allLeads])

  const whatsappCount = useMemo(
    () => allLeads.filter((l) => cleanPhoneForWa(l.whatsapp).length >= 10).length,
    [allLeads]
  )

  const formatMessageForLead = (leadName = 'Valued Member') => {
    const cleanCode = discountCode.trim().toUpperCase() || 'EARLY20'
    const pct = String(discountPercent || '20').trim()
    return emailBody
      .replace(/\{\{name\}\}/gi, leadName || 'Valued Member')
      .replace(/\{\{code\}\}/gi, cleanCode)
      .replace(/\{\{discount\}\}/gi, pct)
  }

  const copyText = async (value, label) => {
    try {
      await navigator.clipboard.writeText(value)
      setCopiedState(label)
      setTimeout(() => setCopiedState(''), 2000)
    } catch {
      setCopiedState('')
    }
  }

  const handleActivateEarlyCoupon = async () => {
    const cleanCode = discountCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '')
    const pct = Math.min(90, Math.max(1, Number(discountPercent) || 20))
    const parsedMaxUses = Math.max(0, parseInt(discountMaxUses, 10) || 0)
    if (!cleanCode) {
      setCouponError('Please enter a valid coupon code (letters and numbers).')
      return
    }
    setCreatingCoupon(true)
    setCouponError('')
    setCouponNotice('')
    try {
      await setDoc(
        doc(db, 'coupons', cleanCode),
        {
          code: cleanCode,
          discount: pct,
          type: 'percentage',
          minOrder: 0,
          maxUses: parsedMaxUses,
          usedCount: 0,
          active: true,
          audience: 'early_access',
          description:
            parsedMaxUses > 0
              ? `Early Access Launch Discount (${pct}% OFF · First ${parsedMaxUses} customers)`
              : `Early Access Thank-You Discount (${pct}% OFF)`,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      )
      setDiscountCode(cleanCode)
      setCouponNotice(
        parsedMaxUses > 0
          ? `Coupon "${cleanCode}" (${pct}% OFF, limited to first ${parsedMaxUses} customers) is active in Firebase and ready for checkout!`
          : `Coupon "${cleanCode}" (${pct}% OFF) is active in Firebase and ready for checkout!`
      )
    } catch (err) {
      setCouponError(err?.message || 'Failed to save coupon to Firestore.')
    } finally {
      setCreatingCoupon(false)
    }
  }

  const exportWaitlistCsv = () => {
    if (allLeads.length === 0) return
    const headers = ['Name', 'Email', 'WhatsApp', 'Source', 'UTM Source', 'UTM Campaign', 'Registered At']
    const csvLines = [
      headers.map(escapeCsvCell).join(','),
      ...allLeads.map((r) =>
        [
          r.name || '',
          r.email || '',
          r.whatsapp || '',
          r.source || '',
          r.utm_source || '',
          r.utm_campaign || '',
          r.createdAt?.toDate?.()?.toISOString?.() || r.createdAt || r.registeredAt || '',
        ]
          .map(escapeCsvCell)
          .join(',')
      ),
    ]
    const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `protect-gummies-early-access-${new Date().toISOString().slice(0, 10)}.csv`
    link.click()
    URL.revokeObjectURL(url)
  }

  const bulkMailtoHref =
    uniqueEmails.length > 0
      ? `mailto:?bcc=${encodeURIComponent(uniqueEmails.join(','))}&subject=${encodeURIComponent(
          emailSubject
        )}&body=${encodeURIComponent(formatMessageForLead('Early Access Member'))}`
      : '#'

  const handleGateChange = async (nextMode) => {
    setGateSaving(true)
    setGateNotice('')
    try {
      await setLaunchGateMode(nextMode)
      const labelMap = {
        early_access: 'Coming Soon / Early Access active — payments and ordering are hidden until you open the store.',
        live: 'Store is OPEN — Checkout & payments are live immediately.',
      }
      setGateNotice(labelMap[nextMode] || 'Launch mode updated.')
    } catch (err) {
      setGateNotice(err?.message || 'Could not save launch mode.')
    } finally {
      setGateSaving(false)
    }
  }

  return (
    <div>
      <div
        className="admin-panel"
        style={{
          marginBottom: '20px',
          border: '1px solid rgba(201, 168, 76, 0.35)',
          background: 'rgba(9, 40, 29, 0.9)',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '12px', marginBottom: '12px' }}>
          <div>
            <h3 style={{ margin: 0, color: '#e8c872', fontSize: '15px' }}>Store Checkout &amp; Early Access Control</h3>
            <p style={{ margin: '4px 0 0', fontSize: '12.5px', color: '#c8dad0' }}>
              Current Status:{' '}
              <strong style={{ color: activePhase?.allowPurchase ? '#6ee7b7' : '#fde68a' }}>
                {activePhase?.allowPurchase ? 'OPEN FOR ORDERS (Checkout Live)' : 'COMING SOON · EARLY ACCESS (Payments Hidden)'}
              </strong>
            </p>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            {canManageSettings ? (
              [
                { id: 'early_access', label: 'Coming Soon · Early Access (Hide Payment)' },
                { id: 'live', label: 'Open Store Now (Live Checkout)' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={gateSaving}
                  onClick={() => handleGateChange(opt.id)}
                  className={`admin-btn admin-btn--sm ${launchGateMode === opt.id ? 'admin-btn--gold' : 'admin-btn--ghost'}`}
                >
                  {opt.label}
                </button>
              ))
            ) : (
              <span style={{ fontSize: '12px', color: '#a0beb0' }}>
                Super Admin role required to open or close storefront checkout.
              </span>
            )}
          </div>
        </div>
        {gateNotice && (
          <div role="status" style={{ fontSize: '12.5px', color: '#a7f3d0', marginTop: '6px' }}>
            {gateNotice}
          </div>
        )}
      </div>

      <div className="admin-stats-grid">
        <div className="admin-stat-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div className="admin-stat-card__label">Early Access Signups</div>
            <div className="admin-stat-card__value">{leadsLoading ? '...' : allLeads.length}</div>
            <div className="admin-stat-card__change positive">Preserved in Firebase DB</div>
          </div>
          <Users size={22} color="#10B981" />
        </div>
        <div className="admin-stat-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div className="admin-stat-card__label">Email Addresses Ready</div>
            <div className="admin-stat-card__value">{leadsLoading ? '...' : uniqueEmails.length}</div>
            <div className="admin-stat-card__change">Unique verified emails</div>
          </div>
          <Mail size={22} color="#e8c872" />
        </div>
        <div className="admin-stat-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div className="admin-stat-card__label">WhatsApp Contacts</div>
            <div className="admin-stat-card__value">{leadsLoading ? '...' : whatsappCount}</div>
            <div className="admin-stat-card__change">Ready for 1-click message</div>
          </div>
          <MessageCircle size={22} color="#25D366" />
        </div>
        <div className="admin-stat-card">
          <div className="admin-stat-card__label">Storefront Mode</div>
          <div className="admin-stat-card__value" style={{ fontSize: '20px', color: activePhase?.allowPurchase ? '#86efac' : '#fde68a' }}>
            {activePhase?.allowPurchase ? 'Checkout Live' : 'Coming Soon'}
          </div>
          <div className="admin-stat-card__change">
            {activePhase?.allowPurchase ? 'Accepting live orders' : 'Early Access registration active'}
          </div>
        </div>
      </div>

      {/* Exclusive Discount + Thank-You Email Toolkit */}
      <div className="admin-panel" style={{ marginBottom: '20px', background: '#09281d' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '14px' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '16px', color: '#ffffff' }}>
              Early Access Discount &amp; Thank-You Email Toolkit
            </h3>
            <p style={{ margin: '4px 0 0', fontSize: '12.5px', color: '#a0beb0' }}>
              Activate an exclusive coupon in Firebase, then email or WhatsApp your Early Access members to thank them for choosing Protect Gummies.
            </p>
          </div>
          <button
            type="button"
            onClick={handleActivateEarlyCoupon}
            disabled={creatingCoupon}
            className="admin-btn admin-btn--gold admin-btn--sm"
          >
            <Ticket size={14} /> {creatingCoupon ? 'Saving...' : `Activate "${discountCode.trim().toUpperCase() || 'EARLY20'}" in Firebase`}
          </button>
        </div>

        {couponNotice && (
          <div role="status" style={{ background: 'rgba(16,185,129,0.14)', border: '1px solid rgba(16,185,129,0.35)', color: '#a7f3d0', padding: '10px 14px', borderRadius: '8px', marginBottom: '14px', fontSize: '12.5px' }}>
            {couponNotice}
          </div>
        )}
        {couponError && (
          <div role="alert" style={{ background: 'rgba(220,38,38,0.14)', border: '1px solid rgba(220,38,38,0.35)', color: '#fca5a5', padding: '10px 14px', borderRadius: '8px', marginBottom: '14px', fontSize: '12.5px' }}>
            {couponError}
          </div>
        )}

        <div className="admin-form" style={{ display: 'grid', gap: '12px' }}>
          <div className="admin-form-grid-2">
            <label>
              Exclusive Coupon Code
              <input
                type="text"
                value={discountCode}
                onChange={(e) => setDiscountCode(e.target.value.toUpperCase())}
                placeholder="EARLY20"
              />
            </label>
            <label>
              Discount Percentage (%)
              <input
                type="number"
                min="1"
                max="90"
                value={discountPercent}
                onChange={(e) => setDiscountPercent(e.target.value)}
                placeholder="20"
              />
            </label>
            <label>
              Max Uses (First N Customers · 0 = unlimited)
              <input
                type="number"
                min="0"
                value={discountMaxUses}
                onChange={(e) => setDiscountMaxUses(e.target.value)}
                placeholder="200"
              />
            </label>
          </div>

          <label>
            Email Subject
            <input
              type="text"
              value={emailSubject}
              onChange={(e) => setEmailSubject(e.target.value)}
            />
          </label>

          <label>
            Thank-You Email / WhatsApp Message Template (uses {'{{name}}'}, {'{{code}}'}, {'{{discount}}'})
            <textarea
              rows={5}
              value={emailBody}
              onChange={(e) => setEmailBody(e.target.value)}
            />
          </label>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
            <a
              href={bulkMailtoHref}
              onClick={(e) => {
                if (uniqueEmails.length === 0) e.preventDefault()
              }}
              className="admin-btn admin-btn--gold admin-btn--sm"
              style={{
                textDecoration: 'none',
                opacity: uniqueEmails.length === 0 ? 0.5 : 1,
                pointerEvents: uniqueEmails.length === 0 ? 'none' : 'auto',
              }}
            >
              <Mail size={14} /> Open Bulk Email (BCC {uniqueEmails.length})
            </a>

            <button
              type="button"
              onClick={() => copyText(uniqueEmails.join(', '), 'emails')}
              disabled={uniqueEmails.length === 0}
              className="admin-btn admin-btn--ghost admin-btn--sm"
            >
              {copiedState === 'emails' ? <Check size={14} /> : <Copy size={14} />}
              {copiedState === 'emails' ? 'Emails Copied!' : `Copy All Emails (${uniqueEmails.length})`}
            </button>

            <button
              type="button"
              onClick={() => copyText(`Subject: ${emailSubject}\n\n${formatMessageForLead('Early Access Member')}`, 'template')}
              className="admin-btn admin-btn--ghost admin-btn--sm"
            >
              {copiedState === 'template' ? <Check size={14} /> : <Copy size={14} />}
              {copiedState === 'template' ? 'Template Copied!' : 'Copy Email Template'}
            </button>

            <button
              type="button"
              onClick={exportWaitlistCsv}
              disabled={allLeads.length === 0}
              className="admin-btn admin-btn--ghost admin-btn--sm"
            >
              <Download size={14} /> Export CSV ({allLeads.length})
            </button>
          </div>
        </div>
      </div>

      {/* Preserved Early Access People Table */}
      <div className="admin-panel">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '14px' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '16px', color: '#ffffff' }}>
              Early Access Members ({filteredLeads.length})
            </h3>
            <p style={{ margin: '4px 0 0', fontSize: '12.5px', color: '#a0beb0' }}>
              All Early Access registrations safely preserved in Firebase <code>waitlist</code> collection.
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
              <Search size={14} style={{ position: 'absolute', left: '10px', color: '#9ab4a6' }} />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search name, email, phone..."
                style={{
                  padding: '7px 10px 7px 30px',
                  borderRadius: '8px',
                  border: '1px solid rgba(16,185,129,0.25)',
                  background: '#051710',
                  color: '#fff',
                  fontSize: '12.5px',
                }}
              />
            </div>
            <button type="button" onClick={loadWaitlist} disabled={leadsLoading} className="admin-btn admin-btn--ghost admin-btn--sm">
              <RefreshCw size={13} /> Refresh
            </button>
          </div>
        </div>

        {loadError && (
          <div role="alert" style={{ background: 'rgba(220,38,38,0.14)', border: '1px solid rgba(220,38,38,0.35)', color: '#fca5a5', padding: '10px 14px', borderRadius: '8px', marginBottom: '12px', fontSize: '12.5px' }}>
            {loadError}
          </div>
        )}

        {filteredLeads.length === 0 ? (
          <p style={{ margin: 0, fontSize: '13px', color: '#a0beb0' }}>
            {leadsLoading ? 'Loading Early Access members from Firebase...' : 'No Early Access members found.'}
          </p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px', color: '#e5efe9' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid rgba(16, 185, 129, 0.2)', textAlign: 'left', color: '#e8c872' }}>
                  <th style={{ padding: '8px' }}>Name</th>
                  <th style={{ padding: '8px' }}>Email</th>
                  <th style={{ padding: '8px' }}>WhatsApp</th>
                  <th style={{ padding: '8px' }}>Source</th>
                  <th style={{ padding: '8px', textAlign: 'right' }}>Send Thank-You</th>
                </tr>
              </thead>
              <tbody>
                {filteredLeads.map((lead) => {
                  const waDigits = cleanPhoneForWa(lead.whatsapp)
                  const personalBody = formatMessageForLead(lead.name || 'Valued Member')
                  const mailHref = lead.email
                    ? `mailto:${encodeURIComponent(lead.email)}?subject=${encodeURIComponent(
                        emailSubject
                      )}&body=${encodeURIComponent(personalBody)}`
                    : null
                  const waHref =
                    waDigits.length >= 10
                      ? `https://wa.me/${waDigits}?text=${encodeURIComponent(personalBody)}`
                      : null

                  return (
                    <tr key={lead.id} style={{ borderBottom: '1px solid rgba(16, 185, 129, 0.1)' }}>
                      <td style={{ padding: '8px', fontWeight: 600 }}>{lead.name || '—'}</td>
                      <td style={{ padding: '8px' }}>{lead.email || '—'}</td>
                      <td style={{ padding: '8px' }}>{lead.whatsapp || '—'}</td>
                      <td style={{ padding: '8px', color: '#a0beb0' }}>{lead.utm_source || lead.source || 'direct'}</td>
                      <td style={{ padding: '8px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'inline-flex', gap: '6px' }}>
                          {mailHref && (
                            <a
                              href={mailHref}
                              className="admin-btn admin-btn--ghost admin-btn--sm"
                              style={{ textDecoration: 'none' }}
                              title={`Email ${lead.email}`}
                            >
                              <Mail size={12} /> Email
                            </a>
                          )}
                          {waHref && (
                            <a
                              href={waHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="admin-btn admin-btn--gold admin-btn--sm"
                              style={{ textDecoration: 'none' }}
                              title={`WhatsApp ${lead.whatsapp}`}
                            >
                              <MessageCircle size={12} /> WhatsApp
                            </a>
                          )}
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
    </div>
  )
}
