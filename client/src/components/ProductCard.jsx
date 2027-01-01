import React, { useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import { Eye, Heart, Minus, Plus, Trash2 } from 'lucide-react'
import { useCampaign } from '../context/CampaignContext'
import { getStockStatus } from '../utils/inventory'
import { trackAddToWishlist, trackSelectItem } from '../utils/tracking'

const HERO_SLUGS = ['garcinia-cambogia', 'magnesium', 'melatonin', 'kids-multivitamin']

export default function ProductCard({ product, onQuickView }) {
  const { activePhase, wishlistSlugs, toggleWishlist } = useCampaign()
  const { addToCart, removeFromCart, updateQuantity, cart } = useOutletContext() || {}
  const [justAdded, setJustAdded] = useState(false)
  const isWishlisted = wishlistSlugs.includes(product.slug)
  const isHeroProduct = HERO_SLUGS.includes(product.slug)
  const stockInfo = getStockStatus(product.stock)
  const isOutOfStock = stockInfo.status === 'out'
  const existingCartItem = (cart || []).find((c) => c.slug === product.slug || c.id === product.id)
  const maxStockLimit = stockInfo.stock
  const isAtCartLimit = Boolean(existingCartItem && maxStockLimit > 0 && existingCartItem.quantity >= maxStockLimit)

  const handleQuickAdd = () => {
    if (!addToCart || isOutOfStock || isAtCartLimit) return
    const ok = addToCart(product, 1)
    if (ok === false) return
    setJustAdded(true)
    setTimeout(() => setJustAdded(false), 1400)
  }

  const handleDecrement = () => {
    if (!existingCartItem) return
    const nextQty = existingCartItem.quantity - 1
    if (nextQty <= 0) {
      if (removeFromCart) removeFromCart(existingCartItem.slug)
      else if (updateQuantity) updateQuantity(existingCartItem.slug, 0, maxStockLimit)
      setJustAdded(false)
      return
    }
    if (updateQuantity) {
      updateQuantity(existingCartItem.slug, nextQty, maxStockLimit)
    }
  }

  const handleRemove = () => {
    if (!existingCartItem) return
    if (removeFromCart) removeFromCart(existingCartItem.slug)
    else if (updateQuantity) updateQuantity(existingCartItem.slug, 0, maxStockLimit)
    setJustAdded(false)
  }

  if (activePhase.hideProducts) {
    return (
      <article className="product-card" style={{ background: '#080d18', color: '#faf7f0', border: '1px solid rgba(201,168,76,0.35)' }}>
        <div
          className="product-card-image"
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: '220px',
            background: 'radial-gradient(circle at center, rgba(201,168,76,0.18), #080d18)',
            padding: '24px',
            textAlign: 'center',
          }}
        >
          <span style={{ fontSize: '36px', marginBottom: '10px' }}>🔒</span>
          <span style={{ fontSize: '11px', letterSpacing: '0.12em', textTransform: 'uppercase', color: '#e8c872', fontWeight: 700 }}>
            {activePhase.id === 'curiosity' ? 'Classified Formulation' : 'Protect Life Sciences Formulation'}
          </span>
        </div>
        <div className="product-card-body">
          <span className="product-card-category" style={{ color: '#e8c872' }}>
            Coming Soon
          </span>
          <h3 className="product-card-name" style={{ color: '#faf7f0' }}>
            {activePhase.id === 'curiosity' ? 'Mystery Wellness Drop' : 'Pharma-Grade Daily Essential'}
          </h3>
          <p className="product-card-desc" style={{ color: 'rgba(250,247,240,0.7)' }}>
            {activePhase.id === 'curiosity'
              ? 'Something pure is coming. Join the VIP list to unlock the reveal first.'
              : 'Formulated to pharmaceutical standards. Full reveal coming soon.'}
          </p>
          <div className="product-card-footer">
            <strong className="price" style={{ color: '#e8c872', fontSize: '13px' }}>
              Coming Soon
            </strong>
            <Link to="/" className="btn btn-outline-dark" style={{ fontSize: '10px', padding: '9px 14px', color: '#e8c872', borderColor: 'rgba(232,200,114,0.4)' }}>
              Get Notified
            </Link>
          </div>
        </div>
      </article>
    )
  }

  const nameParts = String(product.name || '').split(' - ')
  const displayTitle = nameParts[0] || product.name
  const displaySubtitle = nameParts[1]
    ? nameParts[1].replace(/\s*Flavour,\s*/i, ' · ').replace(', ', ' · ')
    : product.category || ''

  return (
    <article className="product-card" style={{ position: 'relative' }}>
      {activePhase.showUrgency && (
        <span className="product-card-badge product-card-badge--urgency">
          Limited Launch Offer
        </span>
      )}
      {activePhase.showHeroContent && isHeroProduct && (
        <span className="product-card-badge product-card-badge--featured">
          Best Seller
        </span>
      )}
      {activePhase.showEarlyRegistration && (
        <span className="product-card-badge product-card-badge--early">
          Coming Soon
        </span>
      )}
      {isOutOfStock ? (
        <span className="product-card-badge product-card-badge--stock-out">
          Out of Stock
        </span>
      ) : stockInfo.status === 'low' ? (
        <span className="product-card-badge product-card-badge--stock-low">
          Only {stockInfo.stock} Left
        </span>
      ) : null}
      <div className="product-card-media-wrap">
        <button
          type="button"
          className={`product-card-wish-btn ${isWishlisted ? 'is-active' : ''}`}
          onClick={(e) => {
            e.preventDefault()
            e.stopPropagation()
            if (!isWishlisted) trackAddToWishlist(product)
            toggleWishlist(product.slug)
          }}
          aria-label={isWishlisted ? `Remove ${displayTitle} from wishlist` : `Save ${displayTitle} to wishlist`}
          aria-pressed={isWishlisted}
          title={isWishlisted ? 'Saved in Wishlist' : 'Save to Wishlist'}
        >
          <Heart size={15} fill={isWishlisted ? 'currentColor' : 'none'} strokeWidth={1.9} />
        </button>
        {typeof onQuickView === 'function' && (
          <button
            type="button"
            className="product-card-qv-btn"
            onClick={(e) => {
              e.preventDefault()
              e.stopPropagation()
              onQuickView(product)
            }}
            aria-label={`Quick view ${displayTitle}`}
            title={`Quick view ${displayTitle}`}
          >
            <Eye size={13} strokeWidth={2} aria-hidden="true" />
            <span>Quick View</span>
          </button>
        )}
        <Link
          to={`/product/${product.slug}`}
          className="product-card-image-link"
          aria-label={`View ${product.name}`}
          tabIndex={-1}
          onClick={() => trackSelectItem(product, 'Product Grid')}
        >
          <div className="product-card-image">
            <img src={product.image_url} alt={product.name} loading="lazy" />
          </div>
        </Link>
      </div>

      <div className="product-card-body">
        <Link
          to={`/product/${product.slug}`}
          className="product-card-title-link"
          onClick={() => trackSelectItem(product, 'Product Grid')}
        >
          <h3 className="product-card-name" title={product.name}>{displayTitle}</h3>
          {displaySubtitle && <span className="product-card-sub">{displaySubtitle}</span>}
        </Link>

        <div className="product-card-meta-row">
          {activePhase.hidePrices ? (
            <strong className="price" style={{ fontSize: '12.5px', color: '#8a6d1b' }}>
              Price Coming Soon
            </strong>
          ) : (
            <strong className="price">₹{product.price?.toLocaleString()}</strong>
          )}
        </div>

        <div className="product-card-footer">
          {activePhase.showWishlistOnly ? (
            <div className="product-card-actions">
              <button
                type="button"
                onClick={() => toggleWishlist(product.slug)}
                className="btn product-card-primary-btn"
                style={{
                  background: isWishlisted ? '#0a241b' : '#ffffff',
                  color: isWishlisted ? '#e8c872' : '#0a241b',
                  border: '1px solid #0a241b',
                }}
              >
                {isWishlisted ? 'Saved ✓' : 'Wishlist +'}
              </button>
              <Link to={`/product/${product.slug}`} className="btn btn-outline-dark product-card-cta-btn">
                Details
              </Link>
            </div>
          ) : activePhase.allowPurchase && addToCart ? (
            existingCartItem && !isOutOfStock ? (
              <div className={`product-card-cart-ctrl ${justAdded ? 'is-added' : ''}`} aria-live="polite">
                <div className="product-card-qty-pill" role="group" aria-label={`Quantity in cart for ${displayTitle}`}>
                  <button
                    type="button"
                    className="product-card-qty-btn"
                    onClick={handleDecrement}
                    aria-label={
                      existingCartItem.quantity <= 1
                        ? `Remove ${displayTitle} from cart`
                        : `Decrease ${displayTitle} quantity`
                    }
                    title={existingCartItem.quantity <= 1 ? 'Remove from cart' : 'Decrease quantity'}
                  >
                    <Minus size={13} strokeWidth={2.4} aria-hidden="true" />
                  </button>
                  <span className="product-card-qty-val">
                    {justAdded ? `✓ ${existingCartItem.quantity}` : existingCartItem.quantity}
                  </span>
                  <button
                    type="button"
                    className="product-card-qty-btn"
                    onClick={handleQuickAdd}
                    disabled={isAtCartLimit}
                    aria-label={`Add one more ${displayTitle}`}
                    title={isAtCartLimit ? 'Maximum stock in cart' : 'Add one more'}
                  >
                    <Plus size={13} strokeWidth={2.4} aria-hidden="true" />
                  </button>
                </div>
                <button
                  type="button"
                  className="product-card-remove-btn"
                  onClick={handleRemove}
                  aria-label={`Remove ${displayTitle} from cart`}
                  title="Remove from Cart"
                >
                  <Trash2 size={13} strokeWidth={2.1} aria-hidden="true" />
                  <span>Remove</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleQuickAdd}
                disabled={isOutOfStock}
                className={`btn product-card-primary-btn ${justAdded ? 'is-added' : ''}`}
                aria-live="polite"
                style={{
                  opacity: isOutOfStock ? 0.55 : 1,
                  cursor: isOutOfStock ? 'not-allowed' : 'pointer',
                }}
              >
                {isOutOfStock ? 'Out of Stock' : justAdded ? 'Added to Cart ✓' : 'Add to Cart'}
              </button>
            )
          ) : (
            <Link to={`/product/${product.slug}`} className="btn product-card-primary-btn">
              {activePhase.showEarlyRegistration ? 'Preview & Register' : 'View Details'}
            </Link>
          )}
        </div>
      </div>
    </article>
  )
}