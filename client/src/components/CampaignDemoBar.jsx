import React, { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useCampaign } from '../context/CampaignContext'

export default function CampaignDemoBar() {
  const { phases, phaseId, setPhaseId, activePhase, isDemoActive } = useCampaign()
  const [expanded, setExpanded] = useState(false)
  const location = useLocation()

  if (location.pathname.toLowerCase().includes('admin')) {
    return null
  }

  return (
    <div
      style={{
        position: 'fixed',
        bottom: '16px',
        left: '14px',
        zIndex: 9999,
        fontFamily: "'DM Sans', sans-serif",
        maxWidth: 'calc(100vw - 88px)',
      }}
    >
      {!expanded ? (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            background: '#080d18',
            color: '#faf7f0',
            border: '1px solid rgba(201, 168, 76, 0.45)',
            borderRadius: '999px',
            padding: '8px 14px',
            boxShadow: '0 12px 32px rgba(8, 13, 24, 0.35)',
            fontSize: '12px',
          }}
        >
          <span
            style={{
              width: '8px',
              height: '8px',
              borderRadius: '50%',
              background: isDemoActive ? '#e8c872' : '#40916c',
              display: 'inline-block',
            }}
          />
          <span style={{ fontWeight: 600, color: '#e8c872' }}>
            {isDemoActive ? activePhase.badge : 'Campaign Demo'}
          </span>
          <button
            type="button"
            onClick={() => setExpanded(true)}
            style={{
              background: 'rgba(232, 200, 114, 0.16)',
              color: '#e8c872',
              border: '1px solid rgba(232, 200, 114, 0.35)',
              borderRadius: '999px',
              padding: '4px 10px',
              fontSize: '11px',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Switch Phase
          </button>
          <Link
            to="/launch-demo"
            style={{
              color: '#faf7f0',
              textDecoration: 'underline',
              fontSize: '11px',
              marginLeft: '4px',
            }}
          >
            Review Plan
          </Link>
        </div>
      ) : (
          <div
            style={{
              background: '#080d18',
              color: '#faf7f0',
              border: '1px solid rgba(201, 168, 76, 0.45)',
              borderRadius: '16px',
              padding: '14px',
              boxShadow: '0 20px 48px rgba(8, 13, 24, 0.45)',
              width: 'min(640px, calc(100vw - 28px))',
              maxHeight: '75vh',
              overflowY: 'auto',
            }}
          >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: '10px',
              gap: '12px',
            }}
          >
            <div>
              <div style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.08em', color: '#e8c872', fontWeight: 700 }}>
                Launch Campaign Demo Switcher (Dec 5 – Jan 4)
              </div>
              <div style={{ fontSize: '12px', color: 'rgba(250, 247, 240, 0.78)', marginTop: '2px' }}>
                {activePhase.goal}
              </div>
            </div>
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              <Link
                to="/launch-demo"
                onClick={() => setExpanded(false)}
                style={{
                  background: '#c9a84c',
                  color: '#080d18',
                  padding: '6px 12px',
                  borderRadius: '999px',
                  fontSize: '11px',
                  fontWeight: 700,
                  textDecoration: 'none',
                  whiteSpace: 'nowrap',
                }}
              >
                Full Review Page
              </Link>
              <button
                type="button"
                onClick={() => setExpanded(false)}
                aria-label="Minimize demo switcher"
                style={{
                  background: 'transparent',
                  color: '#faf7f0',
                  border: '1px solid rgba(255,255,255,0.2)',
                  borderRadius: '999px',
                  width: '28px',
                  height: '28px',
                  cursor: 'pointer',
                  fontSize: '14px',
                }}
              >
                ×
              </button>
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))',
              gap: '8px',
            }}
          >
            {phases.map((p) => {
              const active = p.id === phaseId
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPhaseId(p.id)}
                  style={{
                    textAlign: 'left',
                    padding: '8px 10px',
                    borderRadius: '10px',
                    border: active ? '1px solid #e8c872' : '1px solid rgba(255,255,255,0.12)',
                    background: active ? 'rgba(232, 200, 114, 0.16)' : 'rgba(255,255,255,0.04)',
                    color: '#faf7f0',
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ fontSize: '10px', color: '#e8c872', fontWeight: 700 }}>{p.dates}</div>
                  <div style={{ fontSize: '12px', fontWeight: 600, marginTop: '2px' }}>{p.shortTitle}</div>
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
