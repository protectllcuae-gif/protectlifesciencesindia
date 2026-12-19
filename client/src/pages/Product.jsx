import React, { useEffect, useState, useMemo } from 'react'
import { Link, useParams, useOutletContext, useNavigate } from 'react-router-dom'
import { useProducts } from '../context/ProductContext'
import { useCampaign } from '../context/CampaignContext'
import ProductCard from '../components/ProductCard'
import ProductReviewsSection from '../components/ProductReviewsSection'
import { Check, ShoppingCart, CreditCard, Star, ShieldCheck, Truck, Award } from 'lucide-react'
import SEO from '../components/SEO'
import { getStockStatus } from '../utils/inventory'

export default function Product() {
  const { slug } = useParams()
  const navigate  = useNavigate()
  const [addedToCart, setAddedToCart] = useState(false)
  const [activeImage, setActiveImage] = useState('')

  const outletCtx   = useOutletContext()
  const addToCart   = outletCtx?.addToCart
  const currentUser = outletCtx?.currentUser

  const { products: contextProducts, loading, error } = useProducts()
  const { activePhase, wishlistSlugs, toggleWishlist } = useCampaign()

  const product = useMemo(() => {
    if (!contextProducts || contextProducts.length === 0) return null
    return contextProducts.find((p) => p.slug === slug || p.id === slug) || null
  }, [slug, contextProducts])

  const relatedProducts = useMemo(() => {
    if (!product || !contextProducts) return []
    const filtered = contextProducts.filter((p) => p.slug !== product.slug && p.id !== product.id)
    return [...filtered]
      .sort((a, b) => {
        if (a.category === product.category && b.category !== product.category) return -1
        if (a.category !== product.category && b.category === product.category) return 1
        return 0
      })
      .slice(0, 4)
  }, [slug, product, contextProducts])

  useEffect(() => {
    if (product) {
      setActiveImage(product.image_url || (product.image_urls && product.image_urls[0]) || '')
    }
  }, [product])

  if (loading) return <div className="message" style={{ padding: '80px 0', textAlign: 'center' }}>Loading product...</div>
  if (activePhase.hideProducts) {
    return (
      <section className="dashboard-page">
        <div className="dashboard-card" style={{ textAlign: 'center', background: '#080d18', color: '#faf7f0', border: '1px solid rgba(201,168,76,0.4)' }}>
          <div style={{ fontSize: '44px', marginBottom: '12px' }}>🔒</div>
          <p style={{ color: '#e8c872', fontSize: '12px', fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase' }}>
            {activePhase.badge}
          </p>
          <h1 style={{ color: '#fff', marginTop: '8px' }}>Formulation Under Wraps</h1>
          <p style={{ color: 'rgba(250,247,240,0.8)', maxWidth: '460px', margin: '12px auto 24px' }}>
            {activePhase.id === 'curiosity'
              ? 'Our products are classified until December 14. Join the VIP list on the home page to unlock the first reveal.'
              : 'Meet Protect Life Sciences first — full product formulations unlock December 14.'}
          </p>
          <Link to="/" className="btn btn-gold">← Return to Preview</Link>
        </div>
      </section>
    )
  }
  if (!product) return (
    <div className="message" style={{ padding: '80px 0', textAlign: 'center' }}>
      <p>{error || 'Product not found.'}</p>
      <Link to="/shop" className="btn btn-gold" style={{ marginTop: '20px', display: 'inline-block' }}>Back to Shop</Link>
    </div>
  )

  const benefits = product.benefits
    ? product.benefits.split('|').map((item) => item.trim()).filter(Boolean)
    : []

  const parseProductName = (fullName) => {
    if (!fullName) return { title: '', subtitle: '' }
    const parts = fullName.split(' - ')
    if (parts.length > 1) {
      return {
        title: parts[0],
        subtitle: parts[1]
      }
    }
    return {
      title: fullName,
      subtitle: ''
    }
  }

  const { title, subtitle } = parseProductName(product.name)
  const cleanSubtitle = subtitle ? subtitle.replace(', ', ' · ') : ''
  const numericPrice = Number(product.price) || 0
  const originalPrice = numericPrice > 0 ? Math.round((numericPrice / 0.8) / 10) * 10 : 0
  const stockInfo = getStockStatus(product.stock)
  const isOutOfStock = stockInfo.status === 'out'

  const handleAddToCart = () => {
    if (isOutOfStock) return
    if (addToCart) addToCart(product)
    setAddedToCart(true)
    setTimeout(() => setAddedToCart(false), 2000)
  }

  const handleBuyNow = () => {
    if (isOutOfStock) return
    if (addToCart) addToCart(product)
    navigate('/cart')
  }

  return (
    <>
      <SEO 
        title={product.name}
        description={product.short_description || product.full_description?.slice(0, 150)}
        keywords={`${product.name}, ${product.category || 'Gummies'}, health supplement, buy online, protect life sciences`}
      />

      <div className="product-page-shell">
      <article className="product-detail">
        <div className="product-detail-meta container">
          <Link className="pg-back-link" to="/shop">← BACK TO SHOP</Link>
          {product.category && <span className="product-category">{product.category}</span>}
        </div>

        <div className="container product-detail-grid">
          <div className="product-detail-image">
            <div className="main-image-wrapper">
              <img src={activeImage} alt={product.name} />
            </div>
            {product.image_urls && product.image_urls.length > 1 && (
              <div className="product-image-thumbnails">
                {product.image_urls.map((url, i) => (
                  <button
                    key={i}
                    type="button"
                    className={`product-thumbnail-btn ${activeImage === url ? 'active' : ''}`}
                    onClick={() => setActiveImage(url)}
                  >
                    <img src={url} alt={`${product.name} thumbnail ${i + 1}`} />
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="product-detail-info">
            <div className="pdp-rating-line">
              <div className="pdp-rating-stars">
                {[...Array(5)].map((_, i) => (
                  <Star key={i} size={14} fill="#c9a84c" stroke="#c9a84c" />
                ))}
              </div>
              <span className="pdp-rating-val">4.9/5</span>
              <span className="pdp-rating-count">Loved by 5,000+ customers</span>
            </div>

            <h1 className="pdp-main-title">{title}</h1>
            {cleanSubtitle && <div className="pdp-subtitle-badge">{cleanSubtitle}</div>}

            <div className="pdp-price-container">
              {activePhase.hidePrices ? (
                <span className="pdp-price-current" style={{ fontSize: '18px', color: '#8a6d1b' }}>
                  Launch Price Revealing Dec 20
                </span>
              ) : (
                <>
                  <span className="pdp-price-current">₹{numericPrice}</span>
                  {originalPrice > numericPrice && (
                    <>
                      <span className="pdp-price-original">₹{originalPrice}</span>
                      <span className="pdp-price-discount">20% OFF</span>
                    </>
                  )}
                </>
              )}
            </div>

            <div className="pdp-certifications">
              <span className="pdp-cert pdp-cert--gmp">
                <ShieldCheck size={12} /> WHO-GMP Certified
              </span>
              <span className="pdp-cert pdp-cert--veg">
                <Check size={12} /> 100% Veg
              </span>
              <span className="pdp-cert pdp-cert--fda">
                <Award size={12} /> USFDA Standard
              </span>
              <span
                className="pdp-cert"
                style={{
                  background: isOutOfStock ? 'rgba(185,28,28,0.12)' : stockInfo.status === 'low' ? 'rgba(217,119,6,0.14)' : 'rgba(22,163,74,0.12)',
                  color: isOutOfStock ? '#b91c1c' : stockInfo.status === 'low' ? '#b45309' : '#15803d',
                  borderColor: isOutOfStock ? 'rgba(185,28,28,0.35)' : stockInfo.status === 'low' ? 'rgba(217,119,6,0.35)' : 'rgba(22,163,74,0.35)',
                }}
              >
                {stockInfo.label}
              </span>
            </div>

            <p className="product-detail-short">{product.short_description}</p>
            {product.full_description && (
              <p className="product-detail-full">{product.full_description}</p>
            )}

            {product.ingredients && (
              <div
                className="pdp-ingredients-box"
                style={{
                  margin: '14px 0 18px',
                  padding: '12px 16px',
                  borderRadius: '12px',
                  background: 'rgba(22, 56, 41, 0.06)',
                  border: '1px solid rgba(201, 168, 76, 0.35)',
                }}
              >
                <div style={{ fontSize: '11px', fontWeight: 700, letterSpacing: '1.2px', textTransform: 'uppercase', color: '#8a6d1b', marginBottom: '4px' }}>
                  Key Active Ingredients
                </div>
                <div style={{ fontSize: '13.5px', color: '#1b4332', fontWeight: 600 }}>
                  {product.ingredients}
                </div>
              </div>
            )}

            {benefits.length > 0 && (
              <div className="pdp-benefits-section">
                <h3 className="pdp-section-title">Key Benefits</h3>
                <div className="pdp-benefits-grid">
                  {benefits.map((item) => (
                    <div key={item} className="pdp-benefit-card">
                      <div className="pdp-benefit-icon">
                        <Check size={10} strokeWidth={3} />
                      </div>
                      <span className="pdp-benefit-text">{item}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="pdp-actions-container">
              {activePhase.showWishlistOnly ? (
                <button
                  type="button"
                  className="pdp-btn pdp-btn--cart"
                  onClick={() => toggleWishlist(product.slug)}
                >
                  <span>{wishlistSlugs.includes(product.slug) ? 'Saved to Wishlist ✓' : 'Save to Wishlist +'}</span>
                </button>
              ) : !activePhase.allowPurchase ? (
                <Link to="/" className="pdp-btn pdp-btn--buy" style={{ textDecoration: 'none', justifyContent: 'center' }}>
                  <span>Register Early for Dec 25 Launch →</span>
                </Link>
              ) : (
                <>
                  <button
                    className={`pdp-btn pdp-btn--cart ${addedToCart ? 'pdp-btn--added' : ''}`}
                    onClick={handleAddToCart}
                    disabled={isOutOfStock}
                    style={{ opacity: isOutOfStock ? 0.55 : 1, cursor: isOutOfStock ? 'not-allowed' : 'pointer' }}
                    id="addToCartBtn"
                  >
                    <ShoppingCart size={16} />
                    <span>{isOutOfStock ? 'Out of Stock' : addedToCart ? 'Added! ✓' : 'Add to Cart'}</span>
                  </button>
                  <button
                    className="pdp-btn pdp-btn--buy"
                    onClick={handleBuyNow}
                    disabled={isOutOfStock}
                    style={{ opacity: isOutOfStock ? 0.55 : 1, cursor: isOutOfStock ? 'not-allowed' : 'pointer' }}
                    id="buyNowBtn"
                  >
                    <CreditCard size={16} />
                    <span>{isOutOfStock ? 'Unavailable' : 'Buy Now'}</span>
                  </button>
                </>
              )}
            </div>

            {/* Optional sign-in nudge for order tracking — does not block guest checkout */}
            {!currentUser && (
              <div className="pg-pdp-login-nudge">
                <span>⚡</span>
                <span>
                  Guest checkout enabled · <Link to="/login">Sign in</Link> to save order history
                </span>
              </div>
            )}

            <div className="pdp-trust-section">
              <div className="pdp-trust-item">
                <ShieldCheck size={16} />
                <span>Secure Checkout</span>
              </div>
              <div className="pdp-trust-item">
                <Truck size={16} />
                <span>Free shipping above ₹999</span>
              </div>
              <div className="pdp-trust-item">
                <Award size={16} />
                <span>Pharma-grade quality</span>
              </div>
            </div>
          </div>
        </div>
      </article>

      <ProductReviewsSection product={product} currentUser={currentUser} />

      {/* Related Products Grid */}
      {relatedProducts.length > 0 && (
        <section className="product-related-section container" style={{ marginTop: '80px', borderTop: '1px solid var(--line-soft)', paddingTop: '60px', paddingBottom: '80px' }}>
          <h2 style={{ fontFamily: '"Cormorant Garamond", serif', fontSize: '32px', marginBottom: '40px', color: 'var(--green-dark)', textAlign: 'center' }}>You May Also Like</h2>
          <div className="product-grid">
            {relatedProducts.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}
      </div>
    </>
  )
}