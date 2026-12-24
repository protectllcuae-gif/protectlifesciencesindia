import React, { useMemo, useState } from 'react'
import { Link, useNavigate, useOutletContext, useParams } from 'react-router-dom'
import { ArrowRight, CheckCircle2, Leaf, Package, ShoppingCart } from 'lucide-react'
import SEO from '../components/SEO'
import { useProducts } from '../context/ProductContext'
import { useCampaign } from '../context/CampaignContext'
import { resolveBundleProducts, seedBundles } from '../bundles-catalog'
import { getStockStatus } from '../utils/inventory'

export default function BundleDetail() {
  const { slug } = useParams()
  const navigate = useNavigate()
  const { addToCart, cart } = useOutletContext() || {}
  const { products: contextProducts, bundles: contextBundles, loading } = useProducts()
  const { activePhase } = useCampaign()

  const [bundleAdded, setBundleAdded] = useState(false)
  const [addedItemSlug, setAddedItemSlug] = useState('')

  const availableBundles = useMemo(
    () => (Array.isArray(contextBundles) && contextBundles.length > 0 ? contextBundles : seedBundles),
    [contextBundles]
  )

  const bundle = useMemo(() => {
    const cleanSlug = String(slug || '').toLowerCase()
    return (
      availableBundles.find(
        (b) => String(b.slug || b.id || '').toLowerCase() === cleanSlug
      ) || null
    )
  }, [availableBundles, slug])

  if (loading && !bundle) {
    return (
      <section className="section container" style={{ paddingTop: '140px', textAlign: 'center' }}>
        <p style={{ color: 'var(--text-muted)' }}>Loading bundle details...</p>
      </section>
    )
  }

  if (!bundle) {
    return (
      <section className="section container" style={{ paddingTop: '140px', textAlign: 'center' }}>
        <h1 style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: '36px', color: 'var(--green-dark)' }}>
          Bundle Not Found
        </h1>
        <p style={{ marginTop: '10px', color: 'var(--text-muted)' }}>
          This wellness bundle is currently unavailable or moved.
        </p>
        <div style={{ display: 'flex', justifyContent: 'center', gap: '12px', marginTop: '24px', flexWrap: 'wrap' }}>
          <Link to="/" className="btn btn-gold">
            ← Back to Home
          </Link>
          <Link to="/shop" className="btn btn-outline-dark">
            Browse All Gummies
          </Link>
        </div>
      </section>
    )
  }

  const {
    resolvedItems,
    subtitle,
    rawTotal,
    displayPrice,
    bundleInStock,
  } = resolveBundleProducts(bundle, contextProducts)

  const handleAddEntireBundle = () => {
    if (!addToCart || !bundleInStock || resolvedItems.length === 0) return
    resolvedItems.forEach((item) => addToCart(item, 1))
    setBundleAdded(true)
    setTimeout(() => setBundleAdded(false), 2200)
  }

  const handleBuyBundleNow = () => {
    if (!addToCart || !bundleInStock || resolvedItems.length === 0) return
    resolvedItems.forEach((item) => addToCart(item, 1))
    navigate('/cart')
  }

  const handleAddSingleItem = (item) => {
    if (!addToCart) return
    const ok = addToCart(item, 1)
    if (ok === false) return
    setAddedItemSlug(item.slug)
    setTimeout(() => setAddedItemSlug(''), 1600)
  }

  return (
    <>
      <SEO
        title={`${bundle.title} | Curated Wellness Bundle`}
        description={bundle.description || subtitle}
      />

      <div className="product-page-shell">
        <article className="bundle-detail-page">
          <div className="container bundle-detail-breadcrumb">
            <nav className="pdp-breadcrumb" aria-label="Breadcrumb">
              <Link to="/">Home</Link>
              <span>›</span>
              <Link to="/#highValueBundles">Bundles</Link>
              <span>›</span>
              <strong>{bundle.title}</strong>
            </nav>
          </div>

          <div className="container bundle-detail-hero">
            <div className="bundle-detail-media">
              <img
                src={bundle.image_url || '/images/banners/hero-product-collection.jpg'}
                alt={`${bundle.title} — ${subtitle}`}
              />
              {bundle.badge && <span className="bundle-detail-badge">{bundle.badge}</span>}
            </div>

            <div className="bundle-detail-summary">
              <span className="bundle-detail-kicker">
                <Package size={14} aria-hidden="true" />
                {resolvedItems.length} Full-Size Bottles Included
              </span>
              <h1>{bundle.title}</h1>
              <p className="bundle-detail-stack-line">{subtitle}</p>
              {bundle.description && <p className="bundle-detail-desc">{bundle.description}</p>}

              <div className="bundle-detail-price-box">
                <div>
                  <span className="bundle-detail-price-label">Complete Bundle Total</span>
                  {!activePhase.hidePrices && displayPrice > 0 ? (
                    <strong className="bundle-detail-price">
                      ₹{displayPrice.toLocaleString('en-IN')}
                    </strong>
                  ) : (
                    <strong className="bundle-detail-price" style={{ fontSize: '18px', color: '#8a6d1b' }}>
                      Price Reveals Dec 20
                    </strong>
                  )}
                  {rawTotal > displayPrice && !activePhase.hidePrices && (
                    <span className="bundle-detail-compare">₹{rawTotal.toLocaleString('en-IN')}</span>
                  )}
                </div>
                <span
                  className={`bundle-detail-stock ${bundleInStock ? 'is-in' : 'is-out'}`}
                >
                  {bundleInStock ? 'All Products In Stock ✓' : 'One or More Items Out of Stock'}
                </span>
              </div>

              {activePhase.allowPurchase && addToCart ? (
                <div className="bundle-detail-actions">
                  <button
                    type="button"
                    disabled={!bundleInStock}
                    onClick={handleAddEntireBundle}
                    className={`pdp-btn pdp-btn--cart ${bundleAdded ? 'pdp-btn--added' : ''}`}
                    style={{
                      opacity: !bundleInStock ? 0.55 : 1,
                      cursor: !bundleInStock ? 'not-allowed' : 'pointer',
                    }}
                  >
                    <ShoppingCart size={16} />
                    <span>
                      {!bundleInStock
                        ? 'Currently Out of Stock'
                        : bundleAdded
                          ? `All ${resolvedItems.length} Products Added ✓`
                          : `Add Complete Bundle (${resolvedItems.length} Items)`}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={!bundleInStock}
                    onClick={handleBuyBundleNow}
                    className="pdp-btn pdp-btn--buy"
                    style={{
                      opacity: !bundleInStock ? 0.55 : 1,
                      cursor: !bundleInStock ? 'not-allowed' : 'pointer',
                    }}
                  >
                    <span>Buy Bundle Now →</span>
                  </button>
                </div>
              ) : (
                <div className="bundle-detail-actions">
                  <Link to="/shop" className="pdp-btn pdp-btn--cart" style={{ textDecoration: 'none' }}>
                    <span>Explore All Products →</span>
                  </Link>
                </div>
              )}

              <div className="bundle-detail-highlights">
                <span><CheckCircle2 size={14} aria-hidden="true" /> Pharma-Grade Formulations</span>
                <span><Leaf size={14} aria-hidden="true" /> Zero Added Sugar · 30 Gummies Each</span>
              </div>
            </div>
          </div>

          <section className="container bundle-items-section" aria-label="Included Bundle Products">
            <div className="bundle-items-head">
              <h2>Products Included in This Bundle ({resolvedItems.length})</h2>
              <p>Click any gummy below to view full supplement facts, or add individual bottles to your cart.</p>
            </div>

            <div className="bundle-items-grid">
              {resolvedItems.map((item, idx) => {
                const parts = String(item.name || '').split(' - ')
                const shortName = parts[0] || item.name
                const subInfo = parts[1] ? parts[1].replace(', ', ' · ') : item.category || ''
                const stockInfo = getStockStatus(item.stock)
                const isItemOut = stockInfo.status === 'out'
                const inCart = (cart || []).find((c) => c.slug === item.slug || c.id === item.id)
                const isSingleAdded = addedItemSlug === item.slug

                return (
                  <article key={item.slug || item.id} className="bundle-item-card">
                    <div className="bundle-item-card__step">Item {idx + 1} of {resolvedItems.length}</div>
                    <Link to={`/product/${item.slug}`} className="bundle-item-card__img-wrap">
                      <img src={item.image_url} alt={item.name} />
                    </Link>

                    <div className="bundle-item-card__body">
                      <Link to={`/product/${item.slug}`} className="bundle-item-card__title">
                        <h3>{shortName}</h3>
                      </Link>
                      {subInfo && <span className="bundle-item-card__sub">{subInfo}</span>}
                      {item.short_description && (
                        <p className="bundle-item-card__desc">{item.short_description}</p>
                      )}

                      <div className="bundle-item-card__meta">
                        {!activePhase.hidePrices ? (
                          <strong className="bundle-item-card__price">
                            ₹{Number(item.price || 0).toLocaleString('en-IN')}
                          </strong>
                        ) : (
                          <span style={{ fontSize: '12px', color: '#8a6d1b', fontWeight: 600 }}>
                            Price Reveals Dec 20
                          </span>
                        )}
                        <span className={`bundle-item-card__stock ${isItemOut ? 'is-out' : ''}`}>
                          {stockInfo.label}
                        </span>
                      </div>

                      <div className="bundle-item-card__actions">
                        <Link to={`/product/${item.slug}`} className="bundle-item-card__view-btn">
                          <span>View Product</span>
                          <ArrowRight size={14} />
                        </Link>
                        {activePhase.allowPurchase && addToCart && (
                          <button
                            type="button"
                            disabled={isItemOut}
                            onClick={() => handleAddSingleItem(item)}
                            className={`bundle-item-card__add-btn ${isSingleAdded ? 'is-added' : ''}`}
                          >
                            {isItemOut
                              ? 'Out of Stock'
                              : isSingleAdded
                                ? 'Added ✓'
                                : inCart
                                  ? `Add + (${inCart.quantity})`
                                  : '+ Add Item'}
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>
          </section>
        </article>
      </div>
    </>
  )
}
