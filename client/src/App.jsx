import React, { useEffect, useRef, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { auth } from './firebase'
import Navbar from './components/Navbar'
import Footer from './components/Footer'
import WhatsappBotWidget from './components/WhatsappBotWidget'
import CookieConsentBanner from './components/CookieConsentBanner'
import { useToast } from './context/ToastContext'
import {
  initAnalytics,
  setAnalyticsUser,
  setupScrollDepthTracking,
  trackAddToCart,
  trackPageView,
  trackRemoveFromCart,
  trackSessionExit,
} from './utils/tracking'
import { syncCartSessionToFirestore } from './utils/sessionSync'
import { checkIsAdminUser } from './utils/adminConfig'
import { DEFAULT_INITIAL_STOCK, normalizeStock } from './utils/inventory'

export default function App() {
  const location = useLocation()
  const isHomePage = location.pathname === '/'
  const { showToast } = useToast()

  const [currentUser, setCurrentUser] = useState(null)
  const [userRole, setUserRole] = useState(null)
  const [authReady, setAuthReady] = useState(false)

  const pathnameRef = useRef(location.pathname)
  pathnameRef.current = location.pathname

  useEffect(() => {
    initAnalytics()
    const onPageHide = () => trackSessionExit(pathnameRef.current)
    window.addEventListener('pagehide', onPageHide)
    return () => window.removeEventListener('pagehide', onPageHide)
  }, [])

  useEffect(() => {
    trackPageView(location.pathname)
    return setupScrollDepthTracking(location.pathname)
  }, [location.pathname])

  useEffect(() => {
    const unsubscribe = auth.onAuthStateChanged(async (user) => {
      setCurrentUser(user)
      setAnalyticsUser(user)
      if (user) {
        let resolvedRole = 'customer'
        try {
          const { db } = await import('./firebase')
          const hasStaffAccess = await checkIsAdminUser(user, db)
          if (hasStaffAccess) resolvedRole = 'admin'
        } catch {
          // default cleanly to customer
        }
        setUserRole(resolvedRole)
      } else {
        setUserRole(null)
        try {
          ;[
            'userRole',
            'pls_pending_hdfc_order',
            'pls_pending_paid_order',
            'pls_last_review_prefill',
            'pls_campaign_emails',
            'pls_campaign_leads',
          ].forEach((key) => {
            localStorage.removeItem(key)
            sessionStorage.removeItem(key)
          })
        } catch {
          // ignore storage cleanup errors
        }
      }
      setAuthReady(true)
    })
    return () => unsubscribe()
  }, [])

  const [cart, setCart] = useState(() => {
    try {
      const saved = localStorage.getItem('pls_cart')
      return saved ? JSON.parse(saved) : []
    } catch {
      return []
    }
  })

  useEffect(() => {
    localStorage.setItem('pls_cart', JSON.stringify(cart))
    if (cart.length > 0) {
      syncCartSessionToFirestore({
        items: cart,
        stage: location.pathname === '/checkout' ? 'checkout_started' : 'cart',
        status: 'active_cart',
        user: currentUser,
      })
    }
  }, [cart, currentUser, location.pathname])

  const addToCart = (product, quantityToAdd = 1) => {
    const maxStock = normalizeStock(product?.stock, DEFAULT_INITIAL_STOCK)
    if (maxStock <= 0) {
      showToast(`${product?.name || 'This item'} is currently out of stock.`, 'warning')
      return false
    }
    const safeAdd = Math.max(1, Math.floor(Number(quantityToAdd) || 1))
    const currentItem = cart.find((item) => item.slug === product.slug || item.id === product.id)
    if (currentItem && currentItem.quantity >= maxStock) {
      showToast(`Maximum available stock (${maxStock}) already in your cart.`, 'warning')
      return false
    }

    trackAddToCart(product, safeAdd)
    setCart((prev) => {
      const existing = prev.find((item) => item.slug === product.slug || item.id === product.id)
      if (existing) {
        const nextQty = Math.min(maxStock, existing.quantity + safeAdd)
        return prev.map((item) =>
          item.slug === existing.slug ? { ...item, stock: maxStock, quantity: nextQty } : item
        )
      }
      return [...prev, { ...product, stock: maxStock, quantity: Math.min(maxStock, safeAdd) }]
    })
    showToast(
      `Added ${product?.name || 'item'}${safeAdd > 1 ? ` (×${safeAdd})` : ''} to your cart.`,
      'success'
    )
    return true
  }

  const removeFromCart = (slug) => {
    const removed = cart.find((item) => item.slug === slug || item.id === slug)
    if (removed) {
      trackRemoveFromCart(removed, removed.quantity || 1)
      showToast(`Removed ${removed.name || 'item'} from your cart.`, 'info')
    }
    setCart((prev) => prev.filter((item) => item.slug !== slug))
  }

  const updateQuantity = (slug, quantity, maxStockLimit = null) => {
    if (quantity <= 0) {
      removeFromCart(slug)
      return
    }
    setCart((prev) =>
      prev.map((item) => {
        if (item.slug !== slug) return item
        const ceiling = maxStockLimit !== null ? maxStockLimit : normalizeStock(item.stock, DEFAULT_INITIAL_STOCK)
        return { ...item, quantity: Math.max(1, Math.min(quantity, Math.max(1, ceiling))) }
      })
    )
  }

  const clearCart = () => {
    setCart([])
  }

  const isAdminPage = location.pathname.toLowerCase().includes('admin')
  const isStagingEnv = String(import.meta.env?.VITE_APP_ENV || '').trim().toLowerCase() === 'staging'

  useEffect(() => {
    if (!isStagingEnv || typeof document === 'undefined') return
    let meta = document.querySelector('meta[name="robots"]')
    if (!meta) {
      meta = document.createElement('meta')
      meta.name = 'robots'
      document.head.appendChild(meta)
    }
    meta.content = 'noindex, nofollow'
  }, [isStagingEnv])

  return (
    <div className={`app-shell ${isHomePage ? 'home-page' : ''} ${isAdminPage ? 'admin-page-shell' : ''} ${isStagingEnv ? 'has-staging-banner' : ''}`}>
      <a href="#main-content" className="skip-to-content">
        Skip to main content
      </a>
      {isStagingEnv && (
        <div role="status" className="pls-staging-banner">
          <span className="pls-staging-banner__full">
            STAGING / TESTING ENVIRONMENT &bull; Sandbox Logistics &amp; Isolated Test Database (No Real Orders)
          </span>
          <span className="pls-staging-banner__short">
            STAGING ENV &bull; Sandbox &amp; Test DB (No Real Orders)
          </span>
        </div>
      )}
      {/* Premium Header Component */}
      {!isAdminPage && <Navbar cart={cart} currentUser={currentUser} userRole={userRole} />}

      {/* Page Content */}
      <main id="main-content" tabIndex={-1} className="page-content">
        <Outlet context={{ cart, addToCart, removeFromCart, updateQuantity, clearCart, currentUser, userRole, authReady }} />
      </main>

      {/* Footer */}
      {!isAdminPage && <Footer />}

      {/* Cookie Consent & Preferences */}
      {!isAdminPage && <CookieConsentBanner />}

      {/* Floating Smart WhatsApp Assistant & Handoff */}
      {!isAdminPage && <WhatsappBotWidget cart={cart} addToCart={addToCart} />}
    </div>
  )
}