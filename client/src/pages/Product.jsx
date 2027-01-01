import React, { useEffect, useState, useMemo, useRef } from 'react'
import { Link, useParams, useOutletContext, useNavigate } from 'react-router-dom'
import { useProducts } from '../context/ProductContext'
import { useCampaign } from '../context/CampaignContext'
import ProductCard from '../components/ProductCard'
import ProductReviewsSection from '../components/ProductReviewsSection'
import { Check, ShoppingCart, CreditCard, Star, ShieldCheck, Truck, Award, Sun, Zap, Heart, Trash2 } from 'lucide-react'
import SEO from '../components/SEO'
import { getStockStatus } from '../utils/inventory'
import {
  trackAddToWishlist,
  trackProductImageClick,
  trackProductQuantitySelect,
  trackProductReviewsView,
  trackProductSectionExpand,
  trackViewItem,
} from '../utils/tracking'

export default function Product() {
  const { slug } = useParams()
  const navigate  = useNavigate()
  const [addedToCart, setAddedToCart] = useState(false)
  const [bundleAdded, setBundleAdded] = useState(false)
  const [activeImage, setActiveImage] = useState('')
  const [quantity, setQuantity] = useState(1)
  const [activeTab, setActiveTab] = useState('overview')

  const outletCtx      = useOutletContext()
  const cart           = outletCtx?.cart || []
  const addToCart      = outletCtx?.addToCart
  const removeFromCart = outletCtx?.removeFromCart
  const currentUser    = outletCtx?.currentUser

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

  const reviewsAnchorRef = useRef(null)
  const reviewsTrackedSlugRef = useRef('')

  useEffect(() => {
    if (product) {
      setActiveImage(product.image_url || (product.image_urls && product.image_urls[0]) || '')
      trackViewItem(product)
    }
  }, [product?.slug])

  useEffect(() => {
    if (!product || typeof IntersectionObserver === 'undefined') return undefined
    const el = reviewsAnchorRef.current
    if (!el) return undefined
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting) && reviewsTrackedSlugRef.current !== product.slug) {
          reviewsTrackedSlugRef.current = product.slug
          trackProductReviewsView(product)
          observer.disconnect()
        }
      },
      { threshold: 0.4 }
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [product?.slug])

  useEffect(() => {
    setQuantity(1)
    setAddedToCart(false)
  }, [slug])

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
  const stockInfo = getStockStatus(product.stock)
  const existingCartQty = (cart.find((c) => c.slug === product.slug || c.id === product.id)?.quantity) || 0
  const remainingAddable = Math.max(0, stockInfo.stock - existingCartQty)
  const isOutOfStock = stockInfo.status === 'out' || remainingAddable <= 0

  const handleAddToCart = () => {
    if (isOutOfStock) return
    const qtyToAdd = Math.max(1, Math.min(quantity, remainingAddable))
    if (addToCart) {
      addToCart(product, qtyToAdd)
    }
    setAddedToCart(true)
    setTimeout(() => setAddedToCart(false), 2000)
  }

  const handleBuyNow = () => {
    if (isOutOfStock) return
    const qtyToAdd = Math.max(1, Math.min(quantity, remainingAddable))
    if (addToCart) {
      addToCart(product, qtyToAdd)
    }
    navigate('/cart')
  }

  const bundleItems = relatedProducts.slice(0, 3)
  const bundleRawTotal = bundleItems.reduce((sum, item) => sum + (Number(item.price) || 0), 0)
  const bundleDiscountedTotal = Math.round(bundleRawTotal * 0.9)
  const bundleSavings = Math.max(0, bundleRawTotal - bundleDiscountedTotal)

  const handleAddBundle = () => {
    if (!addToCart || bundleItems.length === 0) return
    bundleItems.forEach((item) => addToCart(item))
    setBundleAdded(true)
    setTimeout(() => setBundleAdded(false), 2200)
  }

  const galleryThumbs =
    product.image_urls && product.image_urls.length > 0
      ? product.image_urls
      : [product.image_url].filter(Boolean)

  const extractedFlavour = cleanSubtitle ? cleanSubtitle.split('·')[0].replace(/flavour/i, '').trim() : 'Natural Botanical'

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
          <nav className="pdp-breadcrumb" aria-label="Breadcrumb">
            <Link to="/">Home</Link>
            <span>›</span>
            <Link to="/shop">{product.category || 'Collection'}</Link>
            <span>›</span>
            <strong>{title}</strong>
          </nav>
        </div>

        <div className="container product-detail-grid">
          <div className="product-detail-gallery">
            <div className="product-image-thumbnails">
              {galleryThumbs.map((url, i) => (
                <button
                  key={`${url}-${i}`}
                  type="button"
                  className={`product-thumbnail-btn ${activeImage === url ? 'active' : ''}`}
                  onClick={() => {
                    setActiveImage(url)
                    trackProductImageClick(product, i)
                  }}
                  aria-label={`View image ${i + 1}`}
                >
                  <img src={url} alt={`${product.name} thumbnail ${i + 1}`} />
                </button>
              ))}
            </div>
            <div className="main-image-wrapper" onClick={() => trackProductImageClick(product, 0)}>
              <img src={activeImage} alt={product.name} />
            </div>
          </div>

          <div className="product-detail-info">
            <h1 className="pdp-main-title">{title}</h1>
            <p className="product-detail-short">{product.short_description}</p>

            <div className="pdp-price-rating-row">
              {activePhase.hidePrices ? (
                <span className="pdp-price-current" style={{ fontSize: '18px', color: '#8a6d1b' }}>
                  Launch Price Coming Soon
                </span>
              ) : (
                <span className="pdp-price-current">₹{numericPrice.toLocaleString('en-IN')}</span>
              )}
              <a href="#productReviewsAnchor" className="pdp-rating-line" style={{ textDecoration: 'none' }}>
                <span className="pdp-pack-note">Zero Added Sugar · 30 Gummies</span>
                <span className="pdp-rating-count" style={{ color: '#2b5e47', fontWeight: 600 }}>Reviews ↓</span>
              </a>
            </div>

            {extractedFlavour && (
              <div className="pdp-flavour-wrap">
                <div className="pdp-flavour-label">
                  Flavour: <strong>{extractedFlavour}</strong>
                </div>
                <span className="pdp-flavour-chip is-active">{extractedFlavour}</span>
              </div>
            )}

            {activePhase.allowPurchase && (
              <div className="pdp-qty-row">
                <div className="pdp-qty-stepper" aria-label="Select quantity">
                  <button
                    type="button"
                    onClick={() =>
                      setQuantity((q) => {
                        const next = Math.max(1, q - 1)
                        if (next !== q) trackProductQuantitySelect(product, next)
                        return next
                      })
                    }
                    aria-label="Decrease quantity"
                  >
                    −
                  </button>
                  <span>{quantity}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setQuantity((q) => {
                        const next = Math.min(Math.max(1, remainingAddable), q + 1)
                        if (next !== q) trackProductQuantitySelect(product, next)
                        return next
                      })
                    }
                    aria-label="Increase quantity"
                  >
                    +
                  </button>
                </div>
                <span className="pdp-stock-inline" data-stock-status={stockInfo.status}>
                  {existingCartQty > 0
                    ? `${stockInfo.label} (${existingCartQty} in cart)`
                    : stockInfo.label}
                </span>
              </div>
            )}

            <div className="pdp-actions-container pdp-actions-container--stacked">
              {activePhase.showWishlistOnly ? (
                <button
                  type="button"
                  className="pdp-btn pdp-btn--cart"
                  onClick={() => toggleWishlist(product.slug)}
                >
                  <span>{wishlistSlugs.includes(product.slug) ? 'Saved to Wishlist ✓' : 'Save to Wishlist +'}</span>
                </button>
              ) : !activePhase.allowPurchase ? (
                <a href="/#early-access" className="pdp-btn pdp-btn--buy" style={{ textDecoration: 'none', justifyContent: 'center' }}>
                  <span>Coming Soon · Join Early Access →</span>
                </a>
              ) : (
                <>
                  <button
                    className={`pdp-btn pdp-btn--cart ${addedToCart ? 'pdp-btn--added' : ''}`}
                    onClick={handleAddToCart}
                    disabled={isOutOfStock}
                    aria-label={isOutOfStock ? 'Out of Stock' : addedToCart ? 'Added to Cart' : existingCartQty > 0 ? `Add More to Cart (${existingCartQty} in Cart)` : 'Add to Cart'}
                    style={{ opacity: isOutOfStock ? 0.55 : 1, cursor: isOutOfStock ? 'not-allowed' : 'pointer' }}
                    id="addToCartBtn"
                  >
                    <ShoppingCart size={16} />
                    <span>{isOutOfStock ? 'Out of Stock' : addedToCart ? 'Added ✓' : existingCartQty > 0 ? `Add More (${existingCartQty})` : 'Add to Cart'}</span>
                  </button>
                  {existingCartQty > 0 && removeFromCart && (
                    <button
                      type="button"
                      className="pdp-btn pdp-btn--remove"
                      aria-label="Remove from Cart"
                      onClick={() => {
                        const cartMatch = cart.find((c) => c.slug === product.slug || c.id === product.id)
                        removeFromCart(cartMatch?.slug || product.slug)
                        setAddedToCart(false)
                      }}
                      id="removeFromCartBtn"
                    >
                      <Trash2 size={15} />
                      <span>Remove</span>
                    </button>
                  )}
                  <button
                    className="pdp-btn pdp-btn--outline-dark"
                    onClick={handleBuyNow}
                    disabled={isOutOfStock}
                    style={{ opacity: isOutOfStock ? 0.55 : 1, cursor: isOutOfStock ? 'not-allowed' : 'pointer' }}
                    id="buyNowBtn"
                  >
                    <span>{isOutOfStock ? 'Unavailable' : 'Buy Now'}</span>
                  </button>
                  <button
                    type="button"
                    className={`pdp-btn pdp-btn--wish ${wishlistSlugs.includes(product.slug) ? 'is-saved' : ''}`}
                    onClick={() => {
                      if (!wishlistSlugs.includes(product.slug)) trackAddToWishlist(product)
                      toggleWishlist(product.slug)
                    }}
                  >
                    <Heart size={15} fill={wishlistSlugs.includes(product.slug) ? 'currentColor' : 'none'} />
                    <span>{wishlistSlugs.includes(product.slug) ? 'Saved in Wishlist' : 'Add to Wishlist'}</span>
                  </button>
                </>
              )}
            </div>

            {!currentUser && (
              <div className="pg-pdp-login-nudge">
                <ShieldCheck size={14} aria-hidden="true" style={{ color: 'var(--gold)', flexShrink: 0 }} />
                <span>
                  Fast checkout · <Link to="/login">Sign in</Link> with Email or Google to place &amp; track your order
                </span>
              </div>
            )}
          </div>
        </div>

        {/* ── 4-Column Benefit Icon Strip (matches reference right panel) ── */}
        <div className="container pdp-four-pillars">
          <div className="pdp-pillar-card">
            <Sun size={20} strokeWidth={1.6} aria-hidden="true" />
            <span>Daily Wellness</span>
          </div>
          <div className="pdp-pillar-card">
            <ShieldCheck size={20} strokeWidth={1.6} aria-hidden="true" />
            <span>Immunity Support</span>
          </div>
          <div className="pdp-pillar-card">
            <Zap size={20} strokeWidth={1.6} aria-hidden="true" />
            <span>Energy &amp; Vitality</span>
          </div>
          <div className="pdp-pillar-card">
            <Heart size={20} strokeWidth={1.6} aria-hidden="true" />
            <span>Convenient &amp; Tasty</span>
          </div>
        </div>

        {/* ── Tabbed Editorial Details (Overview, Ingredients, How to Use, Nutritional Info, Reviews) ── */}
        <div className="container pdp-tabs-section">
          <div className="pdp-tabs-bar-wrap">
          <div className="pdp-tabs-bar" role="tablist" aria-label="Product details">
            {[
              { id: 'overview', label: 'Overview' },
              { id: 'ingredients', label: 'Ingredients' },
              { id: 'howto', label: 'How to Use' },
              { id: 'nutrition', label: 'Quality & Standards' },
              { id: 'reviews', label: 'Customer Reviews' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.id}
                className={`pdp-tab-btn ${activeTab === tab.id ? 'is-active' : ''}`}
                onClick={() => {
                  setActiveTab(tab.id)
                  trackProductSectionExpand(product, tab.id)
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>
          </div>

          <div className="pdp-tab-panel">
              {activeTab === 'overview' && (
              <div className="pdp-overview-split" style={{ gridTemplateColumns: '1fr' }}>
                <div className="pdp-overview-copy">
                  <h2>A Complete Daily Ritual, Now in a Delicious Gummy.</h2>
                  <p>
                    {product.full_description ||
                      product.short_description ||
                      'A balanced blend of essential vitamins and bioavailable actives to support daily wellness, energy, and overall vitality in a gummy you will actually look forward to.'}
                  </p>
                  {benefits.length > 0 && (
                    <ul className="pdp-overview-list">
                      {benefits.map((item) => (
                        <li key={item}>
                          <Check size={14} strokeWidth={2.5} aria-hidden="true" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}

            {activeTab === 'ingredients' && (
              <div className="pdp-simple-tab">
                <h3>Key Active Ingredients</h3>
                <p>{product.ingredients || 'Clinically backed vitamins, botanical extracts, and clean-label pectin base with zero artificial colours.'}</p>
              </div>
            )}

            {activeTab === 'howto' && (
              <div className="pdp-simple-tab">
                <h3>Recommended Daily Usage</h3>
                <p>Chew 1–2 gummies daily after a meal, or as directed by your healthcare professional. Do not exceed the recommended daily serving.</p>
              </div>
            )}

            {activeTab === 'nutrition' && (
              <div className="pdp-simple-tab">
                <h3>Quality &amp; Nutritional Standards</h3>
                <p>Manufactured in pharma-grade, lab-tested facilities. FSSAI Licensed, Zero Added Sugar, Gluten-Free, Lab-Tested.</p>
              </div>
            )}

            {activeTab === 'reviews' && (
              <div className="pdp-simple-tab">
                <h3>Verified Customer Reviews</h3>
                <p>Read real buyer feedback below or share your own experience with {title}.</p>
                <a href="#productReviewsAnchor" className="pdp-jump-reviews-link">
                  Jump to Reviews &amp; Submit Yours ↓
                </a>
              </div>
            )}
          </div>
        </div>

        {/* ── Dark Emerald Bundle Routine Card (matches reference right panel bottom) ── */}
        {bundleItems.length >= 3 && (
          <div className="container">
            <div className="pdp-bundle-card">
              <div className="pdp-bundle-head">
                <h3>Complete Your Wellness Routine</h3>
                <p>Often bought together for better daily results.</p>
              </div>
              <div className="pdp-bundle-body">
                <div className="pdp-bundle-items">
                  {bundleItems.map((item, idx) => (
                    <React.Fragment key={item.id}>
                      {idx > 0 && <span className="pdp-bundle-plus" aria-hidden="true">+</span>}
                      <Link to={`/product/${item.slug}`} className="pdp-bundle-item">
                        <img src={item.image_url} alt={item.name} loading="lazy" />
                        <span className="pdp-bundle-item-name">{item.name.split(' - ')[0]}</span>
                        <strong>₹{Number(item.price || 0).toLocaleString('en-IN')}</strong>
                      </Link>
                    </React.Fragment>
                  ))}
                </div>

                <div className="pdp-bundle-summary">
                  <span className="pdp-bundle-label">Bundle Price</span>
                  <div className="pdp-bundle-prices">
                    <strong>₹{bundleDiscountedTotal.toLocaleString()}</strong>
                    <span>₹{bundleRawTotal.toLocaleString()}</span>
                  </div>
                  <div className="pdp-bundle-save">Save ₹{bundleSavings.toLocaleString()} (10%)</div>
                  {activePhase.allowPurchase ? (
                    <button type="button" className="pdp-bundle-cta" onClick={handleAddBundle}>
                      {bundleAdded ? 'Bundle Added ✓' : 'Add Bundle to Cart'}
                    </button>
                  ) : (
                    <Link to="/" className="pdp-bundle-cta">
                      Register for Launch
                    </Link>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </article>

      <div id="productReviewsAnchor" ref={reviewsAnchorRef}>
        <ProductReviewsSection product={product} currentUser={currentUser} />
      </div>

      {/* Related Products Grid */}
      {relatedProducts.length > 0 && (
        <section className="product-related-section container">
          <div className="product-related-head">
            <p className="eyebrow">CURATED FOR YOU</p>
            <h2>You May Also Like</h2>
          </div>
          <div className="product-grid product-grid--4col">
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