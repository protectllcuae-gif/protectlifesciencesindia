import React, { useState, useEffect, useRef } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { signOut } from 'firebase/auth'
import { auth } from '../firebase'
import { Home as HomeIcon, ShoppingBag, Info, Phone, Shield, User } from 'lucide-react'
import { useCampaign } from '../context/CampaignContext'
import { useToast } from '../context/ToastContext'

const NAV_LINKS = [
  { name: 'Home',    path: '/',        icon: HomeIcon },
  { name: 'Shop',    path: '/shop',    icon: ShoppingBag },
  { name: 'About',   path: '/about',   icon: Info },
  { name: 'Contact', path: '/contact', icon: Phone },
]

export default function Navbar({ cart, currentUser, userRole }) {
  const [menuOpen, setMenuOpen]   = useState(false)
  const [cartOpen, setCartOpen]   = useState(false)
  const [scrolled, setScrolled]   = useState(false)
  const cartRef    = useRef(null)
  const navRef     = useRef(null)
  const navigate   = useNavigate()
  const location   = useLocation()
  const { activePhase } = useCampaign()
  const { showToast } = useToast()
  const itemCount  = cart ? cart.reduce((s, i) => s + i.quantity, 0) : 0

  /* ── scroll listener ── */
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 20)
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  /* ── close cart & mobile menu on outside interaction or Escape ── */
  useEffect(() => {
    const onClickOutside = (e) => {
      if (cartRef.current && !cartRef.current.contains(e.target)) setCartOpen(false)
      if (navRef.current && !navRef.current.contains(e.target)) setMenuOpen(false)
    }
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setCartOpen(false)
        setMenuOpen(false)
      }
    }
    document.addEventListener('pointerdown', onClickOutside)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onClickOutside)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [])

  /* ── close mobile menu & cart on route change and sync scroll state ── */
  useEffect(() => {
    setMenuOpen(false)
    setCartOpen(false)
    setScrolled(window.scrollY > 20)
  }, [location.pathname])

  const toggleCart = () => {
    setMenuOpen(false)
    setCartOpen((prev) => !prev)
  }

  const toggleMenu = () => {
    setCartOpen(false)
    setMenuOpen((prev) => !prev)
  }

  const handleLogout = async () => {
    try {
      await signOut(auth)
      showToast('Signed out successfully.', 'info')
      navigate('/')
    } catch {
      showToast('Could not sign out right now. Please try again.', 'error')
    }
  }

  return (
    <header className="navbar-wrapper" role="banner" aria-label="Site header">
      {(menuOpen || cartOpen) && (
        <div
          className="navbar-mobile-backdrop"
          onClick={() => { setMenuOpen(false); setCartOpen(false) }}
          aria-hidden="true"
        />
      )}
      <div className="navbar-outer" ref={navRef}>

        {/* ── Floating pill container ── */}
        <div className={`navbar-pill ${scrolled ? 'navbar-pill--scrolled' : ''}`}>

          {/* ── Logo ── */}
          <Link to="/" className="navbar-pill__logo" aria-label="Protect Life Sciences home">
            <img 
              src="/images/protect-logo.png" 
              alt="Protect Gummies Logo" 
              style={{ height: '44px', width: '44px', objectFit: 'contain' }} 
            />
          </Link>

          {/* ── Desktop nav ── */}
          <nav className="navbar-pill__nav" aria-label="Main navigation">
            {NAV_LINKS.map((link) => {
              const isActive = link.path === '/'
                ? location.pathname === '/'
                : location.pathname.startsWith(link.path)
              return (
                <Link
                  key={link.name}
                  to={link.path}
                  className={`navbar-pill__link ${isActive ? 'navbar-pill__link--active' : ''}`}
                >
                  {link.name}
                </Link>
              )
            })}
            {currentUser && (
              <Link
                to="/dashboard"
                className={`navbar-pill__link ${location.pathname === '/dashboard' || location.pathname === '/customer-dashboard' ? 'navbar-pill__link--active' : ''}`}
              >
                My Account
              </Link>
            )}
            {currentUser && userRole === 'admin' && (
              <Link
                to="/admin"
                className={`navbar-pill__link ${location.pathname === '/admin' ? 'navbar-pill__link--active' : ''}`}
              >
                Admin
              </Link>
            )}
          </nav>

          {/* ── Actions ── */}
          <div className="navbar-pill__actions">

            {/* Cart button (hidden while Coming Soon mode is active) */}
            {activePhase.allowPurchase && (
            <div className="navbar-pill__cart-wrap" ref={cartRef}>
              <button
                id="cartToggleBtn"
                className="navbar-pill__cart-btn"
                onClick={toggleCart}
                aria-label={`Open cart (${itemCount} items)`}
                aria-expanded={cartOpen}
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none"
                  stroke="currentColor" strokeWidth="2" strokeLinecap="round"
                  strokeLinejoin="round" aria-hidden="true">
                  <circle cx="9" cy="21" r="1" /><circle cx="20" cy="21" r="1" />
                  <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
                </svg>
                {itemCount > 0 && (
                  <span className="navbar-pill__cart-badge" aria-label={`${itemCount} items`}>
                    {itemCount}
                  </span>
                )}
              </button>

              {/* Cart dropdown */}
              {cartOpen && (
                <div
                  className="navbar-pill__cart-dropdown"
                  id="cartDropdown"
                  role="dialog"
                  aria-label="Cart preview"
                >
                  <div className="navbar-pill__cart-header">
                    <h3>Cart</h3>
                    <button type="button" className="navbar-pill__cart-close" onClick={() => setCartOpen(false)} aria-label="Close cart">&times;</button>
                  </div>
                  {!activePhase.allowPurchase ? (
                    <div style={{ padding: '16px', textAlign: 'center' }}>
                      <p className="navbar-pill__cart-empty" style={{ marginBottom: '12px' }}>
                        Ordering is coming soon — first 200 Early Access customers get 20% OFF at launch.
                      </p>
                      <a href="/#early-access" className="btn btn-gold navbar-pill__cart-view" onClick={() => setCartOpen(false)}>
                        Join Early Access
                      </a>
                    </div>
                  ) : !cart || cart.length === 0 ? (
                    <p className="navbar-pill__cart-empty">Your cart is empty.</p>
                  ) : (
                    <>
                      <ul className="navbar-pill__cart-items">
                        {cart.map((item) => (
                          <li key={item.slug} className="navbar-pill__cart-item">
                            <img src={item.image_url} alt={item.name} />
                            <div>
                              <p>{item.name}</p>
                              <span>₹{item.price} × {item.quantity}</span>
                            </div>
                          </li>
                        ))}
                      </ul>
                      <div className="navbar-pill__cart-footer">
                        <strong>Total: ₹{cart.reduce((s, i) => s + i.price * i.quantity, 0).toLocaleString()}</strong>
                        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                          <Link to="/cart" className="btn btn-outline-dark navbar-pill__cart-view" onClick={() => setCartOpen(false)}>
                            View Cart
                          </Link>
                          {activePhase.allowPurchase && (
                            <Link
                              to={currentUser ? '/checkout' : '/login?redirect=/checkout'}
                              className="btn btn-gold navbar-pill__cart-view"
                              onClick={() => setCartOpen(false)}
                            >
                              Checkout →
                            </Link>
                          )}
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
            )}

            {/* Auth CTA */}
            {currentUser ? (
              <button className="navbar-pill__cta" onClick={handleLogout}>Logout</button>
            ) : (
              <Link to="/login" className="navbar-pill__cta">Login</Link>
            )}

            {/* Hamburger */}
            <button
              id="navHamburger"
              className={`navbar-pill__hamburger ${menuOpen ? 'navbar-pill__hamburger--open' : ''}`}
              onClick={toggleMenu}
              aria-label={menuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={menuOpen}
            >
              <span /><span /><span />
            </button>
          </div>
        </div>

        {/* ── Mobile menu ── */}
        {menuOpen && (
          <div
            className="navbar-mobile"
            id="mobileNavMenu"
            aria-label="Mobile navigation"
          >
            <div className="navbar-mobile__inner">
                <nav className="navbar-mobile__links">
                  {NAV_LINKS.map((link) => {
                    const isActive = link.path === '/'
                      ? location.pathname === '/'
                      : location.pathname.startsWith(link.path)
                    const Icon = link.icon
                    return (
                      <Link
                        key={link.name}
                        to={link.path}
                        className={`navbar-mobile__link ${isActive ? 'navbar-mobile__link--active' : ''}`}
                        onClick={() => setMenuOpen(false)}
                      >
                        <Icon size={17} />
                        <span>{link.name}</span>
                      </Link>
                    )
                  })}
                  {currentUser && userRole === 'admin' && (
                    <Link to="/admin" className="navbar-mobile__link" onClick={() => setMenuOpen(false)}>
                      <Shield size={17} />
                      <span>Admin</span>
                    </Link>
                  )}
                  {currentUser && (
                    <Link to="/dashboard" className="navbar-mobile__link" onClick={() => setMenuOpen(false)}>
                      <User size={17} />
                      <span>My Account</span>
                    </Link>
                  )}
                </nav>
                <div className="navbar-mobile__footer">
                  {currentUser ? (
                    <button className="navbar-mobile__cta" onClick={() => { handleLogout(); setMenuOpen(false) }}>Logout</button>
                  ) : (
                    <Link to="/login" className="navbar-mobile__cta" onClick={() => setMenuOpen(false)}>Login / Sign Up</Link>
                  )}
                  <p className="navbar-mobile__note">Protect Life Sciences · Protect Gummies</p>
                </div>
            </div>
          </div>
        )}

      </div>

      {/* ── Apple Liquid Glass Floating Mobile Island Nav ── */}
      <nav className="mobile-bottom-nav" aria-label="Mobile quick tabs">
        {NAV_LINKS.map((link) => {
          const isActive = link.path === '/'
            ? location.pathname === '/'
            : location.pathname.startsWith(link.path)
          const Icon = link.icon
          return (
            <Link
              key={link.name}
              to={link.path}
              className={`mobile-bottom-nav__tab ${isActive ? 'is-active' : ''}`}
              aria-current={isActive ? 'page' : undefined}
            >
              {isActive && (
                <motion.span
                  layoutId="mobileNavGlassPill"
                  className="mobile-bottom-nav__glass-pill"
                  aria-hidden="true"
                  transition={{
                    type: 'spring',
                    stiffness: 500,
                    damping: 38,
                    mass: 0.7,
                  }}
                />
              )}
              <motion.span
                className="mobile-bottom-nav__content"
                whileTap={{ scale: 0.94 }}
                transition={{ duration: 0.12 }}
              >
                <Icon size={18} strokeWidth={isActive ? 2.2 : 1.75} aria-hidden="true" />
                <span>{link.name}</span>
              </motion.span>
            </Link>
          )
        })}
      </nav>
    </header>
  )
}