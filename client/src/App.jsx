import React, { useEffect, useRef, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { auth } from './firebase'
import Navbar from './components/Navbar'
import Footer from './components/Footer'
import WhatsappBotWidget from './components/WhatsappBotWidget'
import { captureUtmParams, initMetaPixel, trackAddToCart, trackPageView } from './utils/tracking'
import { isAdminEmail } from './utils/adminConfig'
import { DEFAULT_INITIAL_STOCK, normalizeStock } from './utils/inventory'

export default function App() {
  const location = useLocation()
  const isHomePage = location.pathname === '/'

  const [currentUser, setCurrentUser] = useState(null)
  const [userRole, setUserRole] = useState(null)
  const [authReady, setAuthReady] = useState(false)

  const isInitialRouteRef = useRef(true)

  useEffect(() => {
    captureUtmParams()
    initMetaPixel()
  }, [])

  useEffect(() => {
    // Avoid firing a duplicate PageView on initial load since index.html tracks the landing PageView.
    if (isInitialRouteRef.current) {
      isInitialRouteRef.current = false
      if (typeof window !== 'undefined' && typeof window.fbq === 'function') return
    }
    trackPageView()
  }, [location.pathname])

  useEffect(() => {
    const unsubscribe = auth.onAuthStateChanged(async (user) => {
      setCurrentUser(user)
      if (user) {
        let resolvedRole = 'customer'
        if (isAdminEmail(user.email)) {
          resolvedRole = 'admin'
        } else {
          try {
            const [{ db }, { doc, getDoc }] = await Promise.all([
              import('./firebase'),
              import('firebase/firestore'),
            ])
            const snap = await getDoc(doc(db, 'admins', user.uid))
            if (snap.exists()) resolvedRole = 'admin'
          } catch {
            // default cleanly to customer
          }
        }
        setUserRole(resolvedRole)
      } else {
        setUserRole(null)
        localStorage.removeItem('userRole')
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
  }, [cart])

  const addToCart = (product, quantityToAdd = 1) => {
    const maxStock = normalizeStock(product?.stock, DEFAULT_INITIAL_STOCK)
    if (maxStock <= 0) return false
    const safeAdd = Math.max(1, Math.floor(Number(quantityToAdd) || 1))
    const currentItem = cart.find((item) => item.slug === product.slug || item.id === product.id)
    if (currentItem && currentItem.quantity >= maxStock) return false

    trackAddToCart(product)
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
    return true
  }

  const removeFromCart = (slug) => {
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

  return (
    <div className={`app-shell ${isHomePage ? 'home-page' : ''} ${isAdminPage ? 'admin-page-shell' : ''}`}>
      {/* Premium Header Component */}
      {!isAdminPage && <Navbar cart={cart} currentUser={currentUser} userRole={userRole} />}

      {/* Page Content */}
      <main className="page-content">
        <Outlet context={{ cart, addToCart, removeFromCart, updateQuantity, clearCart, currentUser, userRole, authReady }} />
      </main>

      {/* Footer */}
      {!isAdminPage && <Footer />}

      {/* Floating Smart WhatsApp Assistant & Handoff */}
      {!isAdminPage && <WhatsappBotWidget cart={cart} addToCart={addToCart} />}
    </div>
  )
}