import React from 'react'
import { Link } from 'react-router-dom'
import { Calendar, Eye, Users, Heart, CheckCircle2, Clock } from 'lucide-react'
import { useCampaign, getAutoPhaseByDate } from '../../context/CampaignContext'

export default function CampaignManager() {
  const { phases, mode, phaseId, setPhaseId, activePhase, registeredEmails, wishlistSlugs } = useCampaign()
  const autoPhaseId = getAutoPhaseByDate()

  return (
    <div>
      <div className="admin-stats-grid">
        <div className="admin-stat-card">
          <div className="admin-stat-card__label">Active Storefront Phase</div>
          <div className="admin-stat-card__value" style={{ fontSize: '22px' }}>
            {activePhase.label}
          </div>
          <div className="admin-stat-card__change positive">{activePhase.dates}</div>
        </div>
        <div className="admin-stat-card">
          <div className="admin-stat-card__label">Schedule Mode</div>
          <div className="admin-stat-card__value" style={{ fontSize: '22px' }}>
            {mode === 'auto' ? 'Auto by Date' : 'Manual Override'}
          </div>
          <div className="admin-stat-card__change">
            Calendar today: <strong>{autoPhaseId}</strong>
          </div>
        </div>
        <div className="admin-stat-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div className="admin-stat-card__label">VIP &amp; Early Reg Leads</div>
            <div className="admin-stat-card__value">{registeredEmails.length}</div>
          </div>
          <Users size={22} color="#10B981" />
        </div>
        <div className="admin-stat-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div className="admin-stat-card__label">Wishlisted SKUs</div>
            <div className="admin-stat-card__value">{wishlistSlugs.length}</div>
          </div>
          <Heart size={22} color="#e8c872" />
        </div>
      </div>

      <div
        className="admin-panel"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '14px',
          background: '#09281d',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <Clock size={22} color="#e8c872" />
          <div>
            <strong style={{ fontSize: '14px', color: '#ffffff' }}>Automatic Calendar Scheduling (Dec 5 – Jan 4)</strong>
            <div style={{ fontSize: '12.5px', color: '#a0beb0' }}>
              Auto-transition phases by date, or click any card below to override the live storefront immediately.
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => setPhaseId(autoPhaseId, 'auto')}
            className={`admin-btn ${mode === 'auto' ? 'admin-btn--gold' : 'admin-btn--ghost'} admin-btn--sm`}
          >
            <Calendar size={14} />
            {mode === 'auto' ? 'Auto-Schedule Active ✓' : 'Enable Auto-Schedule'}
          </button>
          <Link to="/" target="_blank" rel="noopener noreferrer" className="admin-btn admin-btn--gold admin-btn--sm" style={{ textDecoration: 'none' }}>
            <Eye size={14} /> Preview Storefront
          </Link>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 260px), 1fr))', gap: '16px' }}>
        {phases.map((phase) => {
          const isSelected = phase.id === phaseId
          return (
            <div
              key={phase.id}
              onClick={() => setPhaseId(phase.id, 'manual')}
              className="admin-panel"
              style={{
                marginBottom: 0,
                cursor: 'pointer',
                border: isSelected ? '2px solid #10B981' : '1px solid rgba(16, 185, 129, 0.15)',
                background: isSelected ? '#09281d' : '#061c14',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: '12px',
              }}
            >
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                  <span className={`admin-badge ${isSelected ? 'admin-badge--green' : 'admin-badge--yellow'}`}>
                    {phase.dates}
                  </span>
                  {isSelected && (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '11px', fontWeight: 700, color: '#10B981' }}>
                      <CheckCircle2 size={14} /> ACTIVE
                    </span>
                  )}
                </div>

                <h3 style={{ margin: '0 0 6px', fontFamily: '"Cormorant Garamond", serif', fontSize: '21px', color: '#ffffff' }}>
                  {phase.label}
                </h3>
                <p style={{ margin: 0, fontSize: '12.5px', color: '#a0beb0', lineHeight: 1.5 }}>{phase.goal}</p>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', paddingTop: '10px', borderTop: '1px solid rgba(16, 185, 129, 0.12)' }}>
                <span className={`admin-badge ${phase.hideProducts ? 'admin-badge--red' : 'admin-badge--green'}`}>
                  {phase.hideProducts ? 'Products Hidden' : 'Products Visible'}
                </span>
                <span className={`admin-badge ${phase.hidePrices ? 'admin-badge--yellow' : 'admin-badge--green'}`}>
                  {phase.hidePrices ? 'Prices Hidden' : 'Prices Visible'}
                </span>
                <span className={`admin-badge ${phase.allowPurchase ? 'admin-badge--blue' : 'admin-badge--yellow'}`}>
                  {phase.allowPurchase ? 'Checkout Live' : 'Pre-Launch'}
                </span>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
