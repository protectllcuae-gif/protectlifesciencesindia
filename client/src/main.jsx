import React, { Suspense, lazy } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Routes, Route } from 'react-router-dom'
import App from './App'
import Home from './pages/Home'
import ErrorBoundary from './components/ErrorBoundary'
import ScrollToTop from './components/ScrollToTop'
import { ProductProvider } from './context/ProductContext'
import { CampaignProvider } from './context/CampaignContext'
import { ToastProvider } from './context/ToastContext'
import './assets/styles.css'
import './assets/hero.css'
import './assets/animations.css'

const Shop = lazy(() => import('./pages/Shop'))
const Product = lazy(() => import('./pages/Product'))
const BundleDetail = lazy(() => import('./pages/BundleDetail'))
const About = lazy(() => import('./pages/About'))
const Contact = lazy(() => import('./pages/Contact'))
const Cart = lazy(() => import('./pages/Cart'))
const Checkout = lazy(() => import('./pages/Checkout'))
const ThankYou = lazy(() => import('./pages/ThankYou'))
const Review = lazy(() => import('./pages/Review'))
const AuthPage = lazy(() => import('./pages/AuthPage'))
const CustomerDashboard = lazy(() => import('./pages/CustomerDashboard'))
const Admin = lazy(() => import('./pages/Admin'))
const AdminLogin = lazy(() => import('./pages/AdminLogin'))
const PrivacyPolicy = lazy(() => import('./pages/LegalPages').then((m) => ({ default: m.PrivacyPolicy })))
const Terms = lazy(() => import('./pages/LegalPages').then((m) => ({ default: m.Terms })))
const ShippingPolicy = lazy(() => import('./pages/LegalPages').then((m) => ({ default: m.ShippingPolicy })))
const RefundPolicy = lazy(() => import('./pages/LegalPages').then((m) => ({ default: m.RefundPolicy })))
const CookiePolicy = lazy(() => import('./pages/LegalPages').then((m) => ({ default: m.CookiePolicy })))
const DataDeletionPage = lazy(() => import('./pages/LegalPages').then((m) => ({ default: m.DataDeletionPage })))
const NotFound = lazy(() => import('./pages/NotFound'))

function PageFallback() {
  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#1b4332' }}>
      Loading...
    </div>
  )
}

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary>
      <ToastProvider>
        <CampaignProvider>
          <ProductProvider>
            <BrowserRouter>
              <ScrollToTop />
              <Suspense fallback={<PageFallback />}>
                <Routes>
                  <Route path="/" element={<App />}>
                    <Route index element={<Home />} />
                    <Route path="shop" element={<Shop />} />
                    <Route path="product/:slug" element={<Product />} />
                    <Route path="bundle/:slug" element={<BundleDetail />} />
                    <Route path="about" element={<About />} />
                    <Route path="contact" element={<Contact />} />
                    <Route path="cart" element={<Cart />} />
                    <Route path="checkout" element={<Checkout />} />
                    <Route path="thank-you" element={<ThankYou />} />
                    <Route path="review" element={<Review />} />
                    {/* Unified auth: /login and /signup both render AuthPage */}
                    <Route path="login" element={<AuthPage />} />
                    <Route path="signup" element={<AuthPage />} />
                    <Route path="customer-dashboard" element={<CustomerDashboard />} />
                    <Route path="dashboard" element={<CustomerDashboard />} />
                    <Route path="admin" element={<Admin />} />
                    <Route path="admin-login" element={<AdminLogin />} />
                    <Route path="launch-demo" element={<Home />} />
                    <Route path="privacy-policy" element={<PrivacyPolicy />} />
                    <Route path="terms" element={<Terms />} />
                    <Route path="shipping-policy" element={<ShippingPolicy />} />
                    <Route path="refund-policy" element={<RefundPolicy />} />
                    <Route path="cookie-policy" element={<CookiePolicy />} />
                    <Route path="data-deletion" element={<DataDeletionPage />} />
                    <Route path="*" element={<NotFound />} />
                  </Route>
                </Routes>
              </Suspense>
            </BrowserRouter>
          </ProductProvider>
        </CampaignProvider>
      </ToastProvider>
    </ErrorBoundary>
  </React.StrictMode>
)
