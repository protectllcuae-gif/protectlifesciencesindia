import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Cookie, ShieldCheck, SlidersHorizontal, X } from 'lucide-react'
import {
  getAnalyticsConsent,
  hasStoredAnalyticsConsent,
  initAnalytics,
  setAnalyticsConsent,
  trackPageView,
} from '../utils/tracking'
import { useToast } from '../context/ToastContext'

const isTestEnv = Boolean(import.meta.env?.VITEST || import.meta.env?.MODE === 'test')

export default function CookieConsentBanner() {
  const { showToast } = useToast()
  const [visible, setVisible] = useState(() => !isTestEnv && !hasStoredAnalyticsConsent())
  const [manageOpen, setManageOpen] = useState(false)
  const [analyticsOn, setAnalyticsOn] = useState(() => getAnalyticsConsent().analytics)
  const [marketingOn, setMarketingOn] = useState(() => getAnalyticsConsent().marketing)

  useEffect(() => {
    const onOpenSettings = () => {
      const current = getAnalyticsConsent()
      setAnalyticsOn(current.analytics)
      setMarketingOn(current.marketing)
      setManageOpen(true)
      setVisible(true)
    }
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && manageOpen) {
        setManageOpen(false)
      }
    }
    window.addEventListener('pls:open-cookie-settings', onOpenSettings)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('pls:open-cookie-settings', onOpenSettings)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [manageOpen])

  if (!visible) return null

  const savePreferences = (nextAnalytics, nextMarketing, label) => {
    setAnalyticsConsent({ analytics: nextAnalytics, marketing: nextMarketing })
    setAnalyticsOn(nextAnalytics)
    setMarketingOn(nextMarketing)
    setVisible(false)
    setManageOpen(false)
    if (nextAnalytics || nextMarketing) {
      initAnalytics()
      trackPageView()
    }
    showToast(label || 'Cookie preferences saved.', 'info')
  }

  return (
    <aside
      className="pls-cookie-wrap"
      role="dialog"
      aria-modal={manageOpen ? 'true' : 'false'}
      aria-label="Cookie preferences"
    >
      <div className="pls-cookie-bar">
        <div className="pls-cookie-bar__top">
          <div className="pls-cookie-bar__lead">
            <span className="pls-cookie-bar__icon" aria-hidden="true">
              <Cookie size={18} />
            </span>
            <div>
              <h2 className="pls-cookie-bar__title">Your Privacy &amp; Cookie Choices</h2>
              <p className="pls-cookie-bar__text">
                We use essential cookies to keep your cart and login working, plus optional analytics (Google Analytics) and marketing (Meta Pixel) cookies to improve Protect Gummies. Read our{' '}
                <Link to="/cookie-policy" className="pls-cookie-bar__link">
                  Cookie Policy
                </Link>{' '}
                and{' '}
                <Link to="/privacy-policy" className="pls-cookie-bar__link">
                  Privacy Policy
                </Link>
                .
              </p>
            </div>
          </div>

          {hasStoredAnalyticsConsent() && (
            <button
              type="button"
              className="pls-cookie-bar__close"
              onClick={() => {
                setVisible(false)
                setManageOpen(false)
              }}
              aria-label="Close cookie preferences"
            >
              <X size={16} />
            </button>
          )}
        </div>

        {manageOpen && (
          <div className="pls-cookie-prefs">
            <div className="pls-cookie-pref-row">
              <div>
                <strong>Strictly Necessary Cookies</strong>
                <p>Required for cart items, account login, checkout security, and fraud prevention.</p>
              </div>
              <span className="pls-cookie-always">
                <ShieldCheck size={13} aria-hidden="true" /> Always Active
              </span>
            </div>

            <label className="pls-cookie-pref-row pls-cookie-pref-row--toggle" htmlFor="cookiePrefAnalytics">
              <div>
                <strong>Analytics &amp; Performance (Google Analytics 4)</strong>
                <p>Helps us understand which products and pages are most helpful to shoppers.</p>
              </div>
              <input
                id="cookiePrefAnalytics"
                name="analyticsConsent"
                type="checkbox"
                checked={analyticsOn}
                onChange={(e) => setAnalyticsOn(e.target.checked)}
                aria-label="Enable analytics cookies"
              />
            </label>

            <label className="pls-cookie-pref-row pls-cookie-pref-row--toggle" htmlFor="cookiePrefMarketing">
              <div>
                <strong>Marketing &amp; Attribution (Meta Pixel)</strong>
                <p>Measures campaign relevance so we do not show irrelevant ads.</p>
              </div>
              <input
                id="cookiePrefMarketing"
                name="marketingConsent"
                type="checkbox"
                checked={marketingOn}
                onChange={(e) => setMarketingOn(e.target.checked)}
                aria-label="Enable marketing cookies"
              />
            </label>
          </div>
        )}

        <div className="pls-cookie-actions">
          <button
            type="button"
            className="pls-cookie-btn pls-cookie-btn--ghost"
            onClick={() => savePreferences(false, false, 'Essential cookies only enabled.')}
          >
            Essential Only
          </button>

          {manageOpen ? (
            <button
              type="button"
              className="pls-cookie-btn pls-cookie-btn--outline"
              onClick={() => savePreferences(analyticsOn, marketingOn, 'Custom cookie preferences saved.')}
            >
              Save Preferences
            </button>
          ) : (
            <button
              type="button"
              className="pls-cookie-btn pls-cookie-btn--outline"
              onClick={() => setManageOpen(true)}
            >
              <SlidersHorizontal size={13} aria-hidden="true" />
              <span>Manage</span>
            </button>
          )}

          <button
            type="button"
            className="pls-cookie-btn pls-cookie-btn--gold"
            onClick={() => savePreferences(true, true, 'All cookies accepted. Thank you!')}
          >
            Accept All
          </button>
        </div>
      </div>
    </aside>
  )
}
