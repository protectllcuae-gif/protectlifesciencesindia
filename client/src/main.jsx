import React, { Suspense, lazy } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Routes, Route } from 'react-router-dom'
import App from './App'
import Home from './pages/Home'
import ErrorBoundary from './components/ErrorBoundary'
import ScrollToTop from './components/ScrollToTop'
import { ProductProvider } from './context/ProductContext'
import { CampaignProvider } from './context/CampaignContext'
import './assets/styles.css'
import './assets/hero.css'
import './assets/animations.css'
import './assets/admin.css'

const Shop = lazy(() => import('./pages/Shop'))
const Product = lazy(() => import('./pages/Product'))
const About = lazy(() => import('./pages/About'))
const Contact = lazy(() => import('./pages/Contact'))
const Cart = lazy(() => import('./pages/Cart'))
const Checkout = lazy(() => import('./pages/Checkout'))
const AuthPage = lazy(() => import('./pages/AuthPage'))
const CustomerDashboard = lazy(() => import('./pages/CustomerDashboard'))
const Admin = lazy(() => import('./pages/Admin'))
const AdminLogin = lazy(() => import('./pages/AdminLogin'))
const LaunchDemo = lazy(() => import('./pages/LaunchDemo'))
const NotFound = lazy(() => import('./pages/NotFound'))

function PageFallback() {
  return (
    <div style={{ minHeight: '60vh', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#1b4332' }}>
      Loading...
    </div>
  )
}

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary>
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
                  <Route path="about" element={<About />} />
                  <Route path="contact" element={<Contact />} />
                  <Route path="cart" element={<Cart />} />
                  <Route path="checkout" element={<Checkout />} />
                  {/* Unified auth: /login and /signup both render AuthPage */}
                  <Route path="login" element={<AuthPage />} />
                  <Route path="signup" element={<AuthPage />} />
                  <Route path="customer-dashboard" element={<CustomerDashboard />} />
                  <Route path="dashboard" element={<CustomerDashboard />} />
                  <Route path="admin" element={<Admin />} />
                  <Route path="admin-login" element={<AdminLogin />} />
                  <Route path="launch-demo" element={<LaunchDemo />} />
                  <Route path="*" element={<NotFound />} />
                </Route>
              </Routes>
            </Suspense>
          </BrowserRouter>
        </ProductProvider>
      </CampaignProvider>
    </ErrorBoundary>
  </React.StrictMode>
)
