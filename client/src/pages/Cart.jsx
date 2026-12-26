import React, { useEffect } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import { Trash2 } from 'lucide-react'
import { useCampaign } from '../context/CampaignContext'
import EarlyAccessSection from '../components/EarlyAccessSection'
import { useProducts } from '../context/ProductContext'
import { DEFAULT_INITIAL_STOCK, normalizeStock } from '../utils/inventory'
import { trackViewCart } from '../utils/tracking'

export default function Cart() {
  const { cart, addToCart, removeFromCart, updateQuantity, currentUser } = useOutletContext() || { cart: [] }
  const { activePhase } = useCampaign()
  const { products } = useProducts()

  const total = cart ? cart.reduce((sum, item) => sum + item.price * item.quantity, 0) : 0
  const shipping = total >= 999 ? 0 : 99
  const grandTotal = total + shipping

  useEffect(() => {
    if (activePhase.allowPurchase && cart && cart.length > 0) {
      trackViewCart(cart, grandTotal)
    }
  }, [activePhase.allowPurchase, cart?.length, grandTotal])

  if (!activePhase.allowPurchase) {
    return (
      <section className="dashboard-page">
        <div className="container" style={{ paddingTop: '24px', paddingBottom: '48px' }}>
          <EarlyAccessSection
            compact
            title="Ordering Coming Soon"
            subtitle="Online ordering is coming soon. Register for Early Access below to receive your exclusive launch discount the moment checkout goes live."
            source="cart_early_access"
          />
          <div style={{ textAlign: 'center', marginTop: '14px' }}>
            <Link to="/shop" className="btn btn-outline-dark">
              ← Explore Products
            </Link>
          </div>
        </div>
      </section>
    )
  }

  const cartSlugs = new Set((cart || []).map((c) => c.slug || c.id))
  const recommendedUpsells = (products || [])
    .filter((p) => !cartSlugs.has(p.slug) && !cartSlugs.has(p.id) && normalizeStock(p.stock, DEFAULT_INITIAL_STOCK) > 0)
    .slice(0, 3)

  if (!cart || cart.length === 0) {
    return (
      <section className="dashboard-page">
        <div className="dashboard-card" style={{ textAlign: 'center', padding: '60px 40px' }}>
          <div style={{ fontSize: '64px', marginBottom: '16px' }}>🛒</div>
          <h1>Your Cart is Empty</h1>
          <p style={{ marginTop: '12px', opacity: 0.7 }}>Add some products to get started.</p>
          <Link to="/shop" className="btn btn-gold" style={{ marginTop: '24px', display: 'inline-block' }}>
            Browse Products
          </Link>
        </div>
      </section>
    )
  }

  return (
    <section className="pg-checkout-page">
      <div className="pg-checkout-hero">
        <div className="container">
          <Link className="pg-back-link" to="/shop" style={{ display: 'inline-block', marginBottom: '16px', color: '#e8c872', textDecoration: 'none' }}>← Back to shop</Link>
          <p className="eyebrow">Review</p>
          <h1>Shopping Cart</h1>
          <p>{cart.length} item{cart.length !== 1 ? 's' : ''} in your cart</p>
        </div>
      </div>

      <div className="section container pg-checkout-grid">
        <div className="pg-cart-list">
          {cart.map((item) => {
            const matchedProduct = products.find((p) => p.slug === item.slug || p.id === item.id)
            const availableStock = normalizeStock(matchedProduct?.stock ?? item.stock, DEFAULT_INITIAL_STOCK)
            const atMaxStock = item.quantity >= availableStock
            return (
              <div key={item.slug} className="pg-cart-item">
                <div className="pg-cart-img">
                  <img src={item.image_url} alt={item.name} />
                </div>
                <div className="pg-cart-info">
                  <h3>{item.name}</h3>
                  <p className="pg-cart-unit">
                    ₹{item.price?.toLocaleString()} per unit
                    {availableStock <= 10 ? ` · Only ${availableStock} left` : ''}
                  </p>
                  <div className="pg-cart-qty">
                    <button
                      type="button"
                      onClick={() => updateQuantity(item.slug, item.quantity - 1, availableStock)}
                      aria-label={`Decrease quantity of ${item.name}`}
                    >−</button>
                    <span>{item.quantity}</span>
                    <button
                      type="button"
                      disabled={atMaxStock}
                      style={{ opacity: atMaxStock ? 0.45 : 1, cursor: atMaxStock ? 'not-allowed' : 'pointer' }}
                      onClick={() => updateQuantity(item.slug, item.quantity + 1, availableStock)}
                      aria-label={`Increase quantity of ${item.name}`}
                    >+</button>
                  </div>
                </div>
                <div className="pg-cart-subtotal">
                  <strong>₹{(item.price * item.quantity).toLocaleString()}</strong>
                  <button
                    type="button"
                    className="pg-cart-remove"
                    onClick={() => removeFromCart(item.slug)}
                    aria-label={`Remove ${item.name} from cart`}
                    title="Remove item"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            )
          })}
        </div>

        <div className="pg-order-summary">
          <h2>Order Summary</h2>
          <div className="pg-summary-row">
            <span>Subtotal</span>
            <strong>₹{total.toLocaleString()}</strong>
          </div>
          <div className="pg-summary-row">
            <span>Shipping</span>
            <span>{shipping === 0 ? 'Free 🎉' : `₹${shipping}`}</span>
          </div>
          {shipping > 0 && (
            <p className="pg-free-shipping-note">Add ₹{(999 - total).toLocaleString()} more for free shipping</p>
          )}
          <div className="pg-summary-row pg-summary-total">
            <span>Total</span>
            <strong>₹{grandTotal.toLocaleString()}</strong>
          </div>
          <Link
            to={currentUser ? '/checkout' : '/login?redirect=/checkout'}
            className="btn btn-gold"
            style={{ width: '100%', marginTop: '24px', display: 'block', textAlign: 'center', fontSize: '11px', letterSpacing: '2px' }}
          >
            {currentUser ? 'Proceed to Checkout →' : 'Sign In to Checkout →'}
          </Link>
          <Link to="/shop" className="pg-continue-link">← Continue Shopping</Link>
        </div>
      </div>

      {recommendedUpsells.length > 0 && addToCart && (
        <div className="container pg-cart-upsell-wrap">
          <div className="pg-cart-upsell-head">
            <h3>Pair With Your Routine</h3>
            {shipping > 0 && <span>Add ₹{(999 - total).toLocaleString()} more to unlock Free Shipping</span>}
          </div>
          <div className="pg-cart-upsell-grid">
            {recommendedUpsells.map((rec) => (
              <div key={rec.slug} className="pg-cart-upsell-card">
                <Link to={`/product/${rec.slug}`} className="pg-cart-upsell-img">
                  <img src={rec.image_url} alt={rec.name} width="120" height="120" loading="lazy" />
                </Link>
                <div className="pg-cart-upsell-info">
                  <Link to={`/product/${rec.slug}`}>
                    <strong>{rec.name.split(' - ')[0]}</strong>
                  </Link>
                  <span>₹{rec.price?.toLocaleString()}</span>
                </div>
                <button type="button" className="pg-cart-upsell-btn" onClick={() => addToCart(rec)}>
                  + Add
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  )
}