import React, { useEffect, useState } from 'react'
import '../assets/admin.css'
import { Link } from 'react-router-dom'
import { auth, db } from '../firebase'
import { signOut } from 'firebase/auth'
import { collection, getDocs } from 'firebase/firestore'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Ticket,
  Users,
  BarChart3,
  ShoppingCart,
  LayoutDashboard,
  FileText,
  Star,
  ArrowLeft,
  LogOut,
  Tag,
  Award,
  Layers,
  Video,
  Gift,
  BookOpen,
  MessageSquare,
  Package,
  Film,
  Bell
} from 'lucide-react'

// Modular Components
import ProductManager from '../components/admin/ProductManager'
import BundlesManager from '../components/admin/BundlesManager'
import VideosManager from '../components/admin/VideosManager'
import AnalyticsDashboard from '../components/admin/AnalyticsDashboard'
import CouponManager from '../components/admin/CouponManager'
import ReviewManager from '../components/admin/ReviewManager'
import BlogManager from '../components/admin/BlogManager'
import TeamManager from '../components/admin/TeamManager'
import OrdersManager from '../components/admin/OrdersManager'
import CategoriesManager from '../components/admin/CategoriesManager'
import BrandsManager from '../components/admin/BrandsManager'
import HeroSlidesManager from '../components/admin/HeroSlidesManager'
import CelebritiesManager from '../components/admin/CelebritiesManager'
import CampaignManager from '../components/admin/CampaignManager'
import BrochureManager from '../components/admin/BrochureManager'
import EnquiriesManager from '../components/admin/EnquiriesManager'
import NotificationsManager from '../components/admin/NotificationsManager'
import { getStaffRoleForUser, getStaffRoleConfig, STAFF_ROLES } from '../utils/adminConfig'

const NAV_TABS = [
  { id: 'analytics',     label: 'Dashboard',       icon: BarChart3 },
  { id: 'campaign',      label: 'Early Access',    icon: Gift },
  { id: 'notifications', label: 'WhatsApp Alerts', icon: Bell },
  { id: 'products',      label: 'Products',        icon: ShoppingCart },
  { id: 'bundles',     label: 'Bundles',     icon: Package },
  { id: 'videos',      label: 'Videos',      icon: Film },
  { id: 'brochure',    label: 'Brochure',    icon: BookOpen },
  { id: 'orders',      label: 'Orders',      icon: LayoutDashboard },
  { id: 'enquiries',   label: 'Enquiries',   icon: MessageSquare },
  { id: 'categories',  label: 'Categories',  icon: Tag },
  { id: 'brands',      label: 'Brands',      icon: Award },
  { id: 'coupons',     label: 'Coupons',     icon: Ticket },
  { id: 'slides',      label: 'Hero Slides', icon: Layers },
  { id: 'celebrities', label: 'Celebrities', icon: Video },
  { id: 'reviews',     label: 'Reviews',     icon: Star },
  { id: 'blogs',       label: 'Blog',        icon: FileText },
  { id: 'team',        label: 'Team',        icon: Users },
]

export default function Admin() {
  const [activeTab, setActiveTab] = useState('analytics')
  const [user, setUser] = useState(null)
  const [staffRole, setStaffRole] = useState(null)
  const [loading, setLoading] = useState(true)
  const [orders, setOrders] = useState([])
  const [ordersLoading, setOrdersLoading] = useState(false)
  const [ordersError, setOrdersError] = useState('')

  const roleConfig = getStaffRoleConfig(staffRole)
  const isAdmin = Boolean(roleConfig)
  const visibleTabs = roleConfig
    ? NAV_TABS.filter((tab) => roleConfig.allowedTabs.includes(tab.id))
    : []

  useEffect(() => {
    const unsubscribe = auth.onAuthStateChanged(async (currentUser) => {
      setUser(currentUser)
      if (currentUser) {
        const resolvedRole = await getStaffRoleForUser(currentUser, db)
        setStaffRole(resolvedRole)
        const cfg = getStaffRoleConfig(resolvedRole)
        if (cfg && !cfg.allowedTabs.includes(activeTab)) {
          setActiveTab(cfg.allowedTabs[0] || 'analytics')
        }
      } else {
        setStaffRole(null)
      }
      setLoading(false)
    })
    return () => unsubscribe()
  }, [])

  useEffect(() => {
    if (roleConfig && !roleConfig.allowedTabs.includes(activeTab)) {
      setActiveTab(roleConfig.allowedTabs[0] || 'analytics')
    }
  }, [roleConfig, activeTab])

  const fetchOrders = async () => {
    setOrdersLoading(true)
    setOrdersError('')
    try {
      const snap = await getDocs(collection(db, 'orders'))
      const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
      rows.sort((a, b) => {
        const tA = a.createdAt?.seconds || (a.createdAt ? Date.parse(a.createdAt) / 1000 : 0) || (a.updatedAt ? Date.parse(a.updatedAt) / 1000 : 0) || 0
        const tB = b.createdAt?.seconds || (b.createdAt ? Date.parse(b.createdAt) / 1000 : 0) || (b.updatedAt ? Date.parse(b.updatedAt) / 1000 : 0) || 0
        return tB - tA
      })
      setOrders(rows)
    } catch (err) {
      setOrdersError(err?.message || 'Failed to load orders from Firestore.')
    } finally {
      setOrdersLoading(false)
    }
  }

  useEffect(() => {
    if (!isAdmin || (activeTab !== 'orders' && activeTab !== 'notifications')) return
    fetchOrders()
  }, [isAdmin, activeTab])

  const handleSignOut = async () => {
    try {
      await signOut(auth)
    } catch (err) {
      console.error(err)
    }
  }

  if (loading) {
    return (
      <div className="admin-new-access">
        <div className="admin-new-access-card" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '16px' }}>
          <div className="spinner" style={{ borderTopColor: '#10B981' }}></div>
          <p className="admin-new-access-msg" style={{ margin: 0 }}>Verifying access...</p>
        </div>
      </div>
    )
  }

  if (!user) {
    return (
      <div className="admin-new-access">
        <div className="admin-new-access-card">
          <div className="admin-new-access-logo">PLS Admin</div>
          <p className="admin-new-access-sub">Admin Dashboard</p>
          <p className="admin-new-access-msg">Please log in with your admin account to access the dashboard.</p>
          <Link to="/admin-login" className="admin-new-btn admin-new-btn--gold" style={{ display: 'inline-flex', width: '100%', textDecoration: 'none' }}>
            Go to Admin Login
          </Link>
        </div>
      </div>
    )
  }

  if (!isAdmin) {
    return (
      <div className="admin-new-access">
        <div className="admin-new-access-card">
          <div className="admin-new-access-logo">Access Denied</div>
          <p className="admin-new-access-sub">Unauthorized</p>
          <p className="admin-new-access-msg">Your account ({user.email}) does not have admin privileges.</p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '16px' }}>
            <Link to="/" className="admin-new-btn admin-new-btn--ghost" style={{ textDecoration: 'none' }}>
              Return to Website
            </Link>
            <button className="admin-new-btn admin-new-btn--danger" onClick={handleSignOut}>
              Sign Out
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="admin-new-shell">
      <div className="admin-new-sticky-top">
      {/* Redesigned Top Header */}
      <header className="admin-new-header">
        <div className="admin-new-header-container">
          <div className="admin-new-header-left">
            <Link to="/" className="admin-new-back-btn" title="Back to Website">
              <ArrowLeft size={18} />
            </Link>
            <div className="admin-new-divider"></div>
            <div className="admin-new-brand">
              <img src="/images/protect-logo.png" alt="Protect Logo" className="admin-new-logo-img" />
              <span className="admin-new-logo-badge">Admin Suite</span>
            </div>
          </div>
          <div className="admin-new-header-right">
            <div className="admin-new-profile">
              <div className="admin-new-profile-avatar">
                {user.email ? user.email.slice(0, 2).toUpperCase() : 'AD'}
              </div>
              <div className="admin-new-profile-info">
                <span className="admin-new-profile-name">{user.email}</span>
                <span className="admin-new-profile-role">{roleConfig?.label || 'Administrator'}</span>
              </div>
            </div>
            <button className="admin-new-logout-btn" onClick={handleSignOut} title="Sign Out">
              <LogOut size={18} />
            </button>
          </div>
        </div>
      </header>

      {/* Redesigned Tab Navigation Bar */}
      <div style={{ background: '#061C14', paddingBottom: '16px', paddingTop: '4px' }}>
        <div className="admin-new-tabs-container">
          <div className="admin-new-tabs" role="navigation" aria-label="Admin sections">
            {visibleTabs.map((tab) => {
              const TabIcon = tab.icon
              const isActive = activeTab === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  className={`admin-new-tab ${isActive ? 'admin-new-tab--active' : ''}`}
                  onClick={(e) => {
                    setActiveTab(tab.id)
                    e.currentTarget?.scrollIntoView?.({
                      behavior: 'smooth',
                      inline: 'center',
                      block: 'nearest',
                    })
                  }}
                >
                  <TabIcon size={14} />
                  <span>{tab.label}</span>
                </button>
              )
            })}
          </div>
        </div>
      </div>
      </div>

      {/* Redesigned Canvas and Content Area */}
      <main className="admin-new-main">
        <div className="admin-new-main-container">
          <div className="admin-new-section-header">
            <h1 className="admin-new-section-title">
              {NAV_TABS.find((t) => t.id === activeTab)?.label || 'Dashboard'}
            </h1>
            <p className="admin-new-section-subtitle">
              {activeTab === 'analytics' && 'Real-time sales tracking, visitor stats, and catalog performance metrics.'}
              {activeTab === 'campaign' && 'View preserved Early Access signups from Firebase, activate an exclusive discount code, and send thank-you emails or WhatsApp messages.'}
              {activeTab === 'notifications' && 'Respectful, opt-in WhatsApp order alerts & gentle Day-25 refill reminders with quiet hours, 21-day cooldowns, and instant STOP opt-out.'}
              {activeTab === 'products' && 'Create, edit, and organize Protect catalog items and inventory details.'}
              {activeTab === 'bundles' && 'Create, edit, and sync curated multi-product bundles stored in Firebase DB.'}
              {activeTab === 'videos' && 'Upload or link vertical (9:16) and horizontal (16:9) showcase videos.'}
              {activeTab === 'brochure' && 'Preview and download a print-ready A4 product marketing brochure PDF for store salesmen.'}
              {activeTab === 'orders' && 'Track and verify customer purchases, delivery status, and order details.'}
              {activeTab === 'enquiries' && 'Review and respond to customer contact form messages and wholesale enquiries.'}
              {activeTab === 'categories' && 'Organize gummy categories, display order, and storefront visibility.'}
              {activeTab === 'brands' && 'Manage brand lines, partner labels, and accent styling.'}
              {activeTab === 'coupons' && 'Create and manage promotional discounts, customer codes, and special pricing.'}
              {activeTab === 'slides' && 'Manage homepage hero banners, headlines, and call-to-action links.'}
              {activeTab === 'celebrities' && 'Manage celebrity and creator endorsements linked to hero products.'}
              {activeTab === 'reviews' && 'Moderate customer testimonials, star ratings, and product feedback.'}
              {activeTab === 'blogs' && 'Write, edit, and publish health, lifestyle, and product knowledge articles.'}
              {activeTab === 'team' && 'Manage administrative permissions, invite dashboard editors, and inspect accounts.'}
            </p>
          </div>

          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.18 }}
            >
              {activeTab === 'analytics' && roleConfig.allowedTabs.includes('analytics') && <AnalyticsDashboard />}
              {activeTab === 'campaign' && roleConfig.allowedTabs.includes('campaign') && <CampaignManager permissions={roleConfig} />}
              {activeTab === 'notifications' && roleConfig.allowedTabs.includes('notifications') && (
                <NotificationsManager orders={orders} loading={ordersLoading} onRefreshOrders={fetchOrders} permissions={roleConfig} />
              )}
              {activeTab === 'products' && roleConfig.allowedTabs.includes('products') && (
                <ProductManager
                  permissions={roleConfig}
                  onOpenBrochure={roleConfig.allowedTabs.includes('brochure') ? () => setActiveTab('brochure') : undefined}
                />
              )}
              {activeTab === 'bundles' && roleConfig.allowedTabs.includes('bundles') && <BundlesManager />}
              {activeTab === 'videos' && roleConfig.allowedTabs.includes('videos') && <VideosManager />}
              {activeTab === 'brochure' && roleConfig.allowedTabs.includes('brochure') && <BrochureManager />}
              {activeTab === 'categories' && roleConfig.allowedTabs.includes('categories') && <CategoriesManager />}
              {activeTab === 'brands' && roleConfig.allowedTabs.includes('brands') && <BrandsManager />}
              {activeTab === 'coupons' && roleConfig.allowedTabs.includes('coupons') && <CouponManager />}
              {activeTab === 'slides' && roleConfig.allowedTabs.includes('slides') && <HeroSlidesManager />}
              {activeTab === 'celebrities' && roleConfig.allowedTabs.includes('celebrities') && <CelebritiesManager />}
              {activeTab === 'reviews' && roleConfig.allowedTabs.includes('reviews') && <ReviewManager permissions={roleConfig} />}
              {activeTab === 'blogs' && roleConfig.allowedTabs.includes('blogs') && <BlogManager />}
              {activeTab === 'team' && roleConfig.allowedTabs.includes('team') && <TeamManager />}
              {activeTab === 'enquiries' && roleConfig.allowedTabs.includes('enquiries') && <EnquiriesManager permissions={roleConfig} />}
              {activeTab === 'orders' && roleConfig.allowedTabs.includes('orders') && (
                <>
                  {ordersError && (
                    <div role="alert" style={{ background: 'rgba(220,38,38,0.14)', border: '1px solid rgba(220,38,38,0.35)', color: '#fca5a5', padding: '12px 16px', borderRadius: '10px', marginBottom: '16px', fontSize: '13px' }}>
                      {ordersError}
                    </div>
                  )}
                  <OrdersManager orders={orders} loading={ordersLoading} onRefresh={fetchOrders} permissions={roleConfig || STAFF_ROLES.super_admin} />
                </>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      </main>
    </div>
  )
}