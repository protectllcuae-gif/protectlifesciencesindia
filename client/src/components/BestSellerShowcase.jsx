import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useOutletContext } from 'react-router-dom'
import {
  Award,
  ArrowRight,
  Check,
  Heart,
  ShieldCheck,
  ShoppingCart,
  Trash2,
  X,
} from 'lucide-react'
import ProductCard from './ProductCard'
import { useCampaign } from '../context/CampaignContext'
import { getStockStatus } from '../utils/inventory'

const SHOWCASE_FILTERS = [
  { id: 'all', label: 'All Best Sellers' },
  { id: 'daily', label: 'Daily Immunity' },
  { id: 'skin', label: 'Skin & Radiance' },
  { id: 'sleep', label: 'Sleep & Stamina' },
  { id: 'kids', label: 'Kids & Weight' },
]

function matchesShowcaseFilter(product, filterId) {
  if (filterId === 'all') return true
  const hay = `${product.slug || ''} ${product.name || ''} ${product.category || ''} ${product.benefits || ''}`.toLowerCase()
  if (filterId === 'daily') return /(multivitamin|vitamin-c|vitamin c|immunity)/.test(hay)
  if (filterId === 'skin') return /(glutathione|collagen|biotin|skin|hair)/.test(hay)
  if (filterId === 'sleep') return /(magnesium|melatonin|shilajit|sleep|stamina|energy)/.test(hay)
  if (filterId === 'kids') return /(kids|garcinia|apple cider|acv|weight)/.test(hay)
  return true
}

export default function BestSellerShowcase({ products = [], loading = false }) {
  const navigate = useNavigate()
  const { addToCart, removeFromCart, cart } = useOutletContext() || {}
  const { activePhase, wishlistSlugs, toggleWishlist } = useCampaign()

  const gridRef = useRef(null)
  const [selectedFilter, setSelectedFilter] = useState('all')
  const [sortBy, setSortBy] = useState('featured')
  const [bestsellerDot, setBestsellerDot] = useState(0)
  const [quickViewProduct, setQuickViewProduct] = useState(null)
  const [qvQty, setQvQty] = useState(1)
  const [qvAdded, setQvAdded] = useState(false)

  const baseBestsellers = useMemo(() => {
    const list = Array.isArray(products) ? products : []
    const featured = list.filter((p) => p.is_featured === 1 || p.is_featured === true)
    return featured.length > 0 ? featured : list
  }, [products])

  const displayedProducts = useMemo(() => {
    const source =
      selectedFilter === 'all'
        ? baseBestsellers
        : (Array.isArray(products) ? products : []).filter((p) =>
            matchesShowcaseFilter(p, selectedFilter)
          )

    const sorted = [...source]
    if (sortBy === 'price-asc') {
      sorted.sort((a, b) => (Number(a.price) || 0) - (Number(b.price) || 0))
    } else if (sortBy === 'price-desc') {
      sorted.sort((a, b) => (Number(b.price) || 0) - (Number(a.price) || 0))
    }

    if (selectedFilter === 'all' && sortBy === 'featured' && activePhase.id === 'live') {
      return sorted.slice(0, 4)
    }
    return sorted.slice(0, 8)
  }, [baseBestsellers, products, selectedFilter, sortBy, activePhase.id])

  useEffect(() => {
    if (!quickViewProduct) return undefined
    setQvQty(1)
    setQvAdded(false)
    const onKey = (e) => {
      if (e.key === 'Escape') setQuickViewProduct(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [quickViewProduct])

  if (activePhase.hideProducts) return null

  const qvStockInfo = quickViewProduct ? getStockStatus(quickViewProduct.stock) : null
  const qvInCart = quickViewProduct
    ? (cart || []).find(
        (c) => c.slug === quickViewProduct.slug || c.id === quickViewProduct.id
      )
    : null
  const qvMaxAdd =
    qvStockInfo && qvStockInfo.stock > 0
      ? Math.max(1, qvStockInfo.stock - (qvInCart?.quantity || 0))
      : 10
  const qvIsOut = qvStockInfo?.status === 'out'
  const qvParts = quickViewProduct ? String(quickViewProduct.name || '').split(' - ') : []
  const qvTitle = qvParts[0] || quickViewProduct?.name || ''
  const qvSubtitle = qvParts[1] ? qvParts[1].replace(', ', ' · ') : ''
  const qvBenefits = quickViewProduct?.benefits
    ? String(quickViewProduct.benefits).split('|').map((s) => s.trim()).filter(Boolean).slice(0, 4)
    : []
  const qvWishlisted = quickViewProduct ? wishlistSlugs.includes(quickViewProduct.slug) : false

  const handleQuickViewAdd = () => {
    if (!quickViewProduct || !addToCart || qvIsOut) return
    const ok = addToCart(quickViewProduct, qvQty)
    if (ok === false) return
    setQvAdded(true)
    setTimeout(() => setQvAdded(false), 1800)
  }

  const handleQuickViewBuy = () => {
    if (!quickViewProduct || !addToCart || qvIsOut) return
    addToCart(quickViewProduct, qvQty)
    setQuickViewProduct(null)
    navigate('/cart')
  }

  return (
    <section className="featured-products-band" id="featuredProductsSection">
      <div className="section container">
        <div className="section-head">
          <div>
            <p className="section-kicker">CUSTOMER FAVOURITES</p>
            <h2>
              {activePhase.showHeroContent
                ? 'Hero Products & Best Sellers'
                : activePhase.id === 'live'
                  ? 'The Ones Everyone’s Talking About.'
                  : 'Featured Products'}
            </h2>
          </div>
          <Link to="/shop" className="text-link">View All Products →</Link>
        </div>

        {/* Interactive Showcase Filter Tabs & Sort */}
        <div className="bestseller-controls">
          <div className="bestseller-filter-tabs" role="tablist" aria-label="Filter bestsellers by wellness goal">
            {SHOWCASE_FILTERS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selectedFilter === tab.id}
                className={`bestseller-filter-tab ${selectedFilter === tab.id ? 'is-active' : ''}`}
                onClick={() => {
                  setSelectedFilter(tab.id)
                  setBestsellerDot(0)
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="bestseller-sort-wrap">
            <label htmlFor="bestsellerSortSelect" className="bestseller-sort-label">
              Sort
            </label>
            <select
              id="bestsellerSortSelect"
              className="bestseller-sort-select"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
            >
              <option value="featured">Most Popular</option>
              <option value="price-asc">Price: Low to High</option>
              <option value="price-desc">Price: High to Low</option>
            </select>
          </div>
        </div>

        {loading ? (
          <div className="message" style={{ textAlign: 'center' }}>Loading best sellers...</div>
        ) : displayedProducts.length === 0 ? (
          <div className="bestseller-empty">
            <p>No best sellers match this focus yet.</p>
            <button
              type="button"
              className="bestseller-filter-tab is-active"
              onClick={() => setSelectedFilter('all')}
            >
              Show All Best Sellers
            </button>
          </div>
        ) : (
          <>
            <div
              ref={gridRef}
              className={`product-grid ${activePhase.id === 'live' ? 'product-grid--4col' : ''}`}
              onScroll={(e) => {
                const el = e.currentTarget
                const maxScroll = Math.max(1, el.scrollWidth - el.clientWidth)
                const pct = el.scrollLeft / maxScroll
                setBestsellerDot(Math.min(3, Math.max(0, Math.round(pct * 3))))
              }}
            >
              {displayedProducts.map((p) => (
                <ProductCard
                  key={p.id || p.slug}
                  product={p}
                  onQuickView={(selected) => setQuickViewProduct(selected)}
                />
              ))}
            </div>

            {displayedProducts.length > 1 && (
              <div className="mobile-bestseller-dots" role="tablist" aria-label="Featured products pagination">
                {[0, 1, 2, 3]
                  .slice(0, Math.min(4, displayedProducts.length))
                  .map((dotIdx) => (
                    <button
                      key={dotIdx}
                      type="button"
                      role="tab"
                      aria-selected={bestsellerDot === dotIdx}
                      aria-label={`View featured slide ${dotIdx + 1}`}
                      className={`mobile-bestseller-dot-btn ${bestsellerDot === dotIdx ? 'is-active' : ''}`}
                      onClick={() => {
                        setBestsellerDot(dotIdx)
                        const el = gridRef.current
                        if (!el) return
                        const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth)
                        el.scrollTo({ left: (maxScroll / 3) * dotIdx, behavior: 'smooth' })
                      }}
                    />
                  ))}
              </div>
            )}
          </>
        )}
      </div>

      {/* ── Interactive Quick View Modal ── */}
      {quickViewProduct && (
        <div
          className="qv-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`Quick view: ${qvTitle}`}
          onClick={() => setQuickViewProduct(null)}
        >
          <div className="qv-modal" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="qv-modal__close"
              onClick={() => setQuickViewProduct(null)}
              aria-label="Close quick view"
            >
              <X size={18} />
            </button>

            <div className="qv-modal__grid">
              <div className="qv-modal__media">
                <img src={quickViewProduct.image_url} alt={quickViewProduct.name} />
              </div>

              <div className="qv-modal__info">
                <span className="qv-modal__eyebrow">
                  <Award size={13} aria-hidden="true" /> Best Seller Spotlight
                </span>
                <h3>{qvTitle}</h3>
                {qvSubtitle && <p className="qv-modal__sub">{qvSubtitle}</p>}

                {!activePhase.hidePrices ? (
                  <div className="qv-modal__price-row">
                    <strong>₹{Number(quickViewProduct.price || 0).toLocaleString('en-IN')}</strong>
                    <span className={`qv-modal__stock ${qvIsOut ? 'is-out' : ''}`}>
                      {qvInCart
                        ? `${qvStockInfo.label} (${qvInCart.quantity} in bag)`
                        : qvStockInfo.label}
                    </span>
                  </div>
                ) : (
                  <p style={{ color: '#8a6d1b', fontWeight: 700, fontSize: '14px' }}>
                    Launch Price Reveals Dec 20
                  </p>
                )}

                {quickViewProduct.short_description && (
                  <p className="qv-modal__desc">{quickViewProduct.short_description}</p>
                )}

                {qvBenefits.length > 0 && (
                  <div className="qv-modal__benefits">
                    {qvBenefits.map((b) => (
                      <span key={b}>
                        <Check size={12} aria-hidden="true" /> {b}
                      </span>
                    ))}
                  </div>
                )}

                {quickViewProduct.ingredients && (
                  <div className="qv-modal__actives">
                    <ShieldCheck size={14} aria-hidden="true" />
                    <span>Key Actives: {quickViewProduct.ingredients}</span>
                  </div>
                )}

                {activePhase.allowPurchase && addToCart && (
                  <div className="qv-modal__actions">
                    <div className="pdp-qty-stepper" aria-label="Select quantity">
                      <button
                        type="button"
                        onClick={() => setQvQty((q) => Math.max(1, q - 1))}
                        aria-label="Decrease quantity"
                      >
                        −
                      </button>
                      <span>{qvQty}</span>
                      <button
                        type="button"
                        onClick={() => setQvQty((q) => Math.min(qvMaxAdd, q + 1))}
                        aria-label="Increase quantity"
                      >
                        +
                      </button>
                    </div>

                    <button
                      type="button"
                      disabled={qvIsOut}
                      onClick={handleQuickViewAdd}
                      className={`pdp-btn pdp-btn--cart qv-modal__btn ${qvAdded ? 'pdp-btn--added' : ''}`}
                    >
                      <ShoppingCart size={15} />
                      <span>{qvIsOut ? 'Out of Stock' : qvAdded ? 'Added to Cart ✓' : 'Add to Cart'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={qvIsOut}
                      onClick={handleQuickViewBuy}
                      className="pdp-btn pdp-btn--buy qv-modal__btn"
                    >
                      <span>Buy Now →</span>
                    </button>

                    {qvInCart && removeFromCart && (
                      <button
                        type="button"
                        onClick={() => {
                          removeFromCart(qvInCart.slug)
                          setQvAdded(false)
                        }}
                        className="qv-modal__remove"
                      >
                        <Trash2 size={14} aria-hidden="true" />
                        <span>Remove from Cart ({qvInCart.quantity})</span>
                      </button>
                    )}
                  </div>
                )}

                <div className="qv-modal__footer-links">
                  <button
                    type="button"
                    className={`qv-modal__wish ${qvWishlisted ? 'is-saved' : ''}`}
                    onClick={() => toggleWishlist(quickViewProduct.slug)}
                  >
                    <Heart size={14} fill={qvWishlisted ? 'currentColor' : 'none'} />
                    <span>{qvWishlisted ? 'Saved' : 'Wishlist'}</span>
                  </button>

                  <Link
                    to={`/product/${quickViewProduct.slug}`}
                    className="qv-modal__full-link"
                    onClick={() => setQuickViewProduct(null)}
                  >
                    <span>View Full Details</span>
                    <ArrowRight size={14} />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
