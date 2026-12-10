import React, { useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import { useCampaign } from '../context/CampaignContext'
import { getStockStatus } from '../utils/inventory'

const HERO_SLUGS = ['garcinia-cambogia', 'magnesium', 'melatonin', 'kids-multivitamin']

export default function ProductCard({ product }) {
  const { activePhase, wishlistSlugs, toggleWishlist } = useCampaign()
  const { addToCart } = useOutletContext() || {}
  const [justAdded, setJustAdded] = useState(false)
  const isWishlisted = wishlistSlugs.includes(product.slug)
  const isHeroProduct = HERO_SLUGS.includes(product.slug)
  const stockInfo = getStockStatus(product.stock)
  const isOutOfStock = stockInfo.status === 'out'

  const handleQuickAdd = () => {
    if (!addToCart || isOutOfStock) return
    addToCart(product)
    setJustAdded(true)
    setTimeout(() => setJustAdded(false), 1600)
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
            {activePhase.id === 'curiosity' ? 'Revealing Soon' : 'Unlocking Dec 14'}
          </span>
          <h3 className="product-card-name" style={{ color: '#faf7f0' }}>
            {activePhase.id === 'curiosity' ? 'Mystery Wellness Drop' : 'Pharma-Grade Daily Essential'}
          </h3>
          <p className="product-card-desc" style={{ color: 'rgba(250,247,240,0.7)' }}>
            {activePhase.id === 'curiosity'
              ? 'Something pure is coming. Join the VIP list to unlock the reveal first.'
              : 'Crafted in Dubai to WHO-GMP & USFDA standards. Full product reveal on Dec 14.'}
          </p>
          <div className="product-card-footer">
            <strong className="price" style={{ color: '#e8c872', fontSize: '13px' }}>
              {activePhase.id === 'curiosity' ? 'Dec 25 Launch' : 'Reveal: Dec 14'}
            </strong>
            <Link to="/" className="btn btn-outline-dark" style={{ fontSize: '10px', padding: '9px 14px', color: '#e8c872', borderColor: 'rgba(232,200,114,0.4)' }}>
              Get Notified
            </Link>
          </div>
        </div>
      </article>
    )
  }

  return (
    <article className="product-card" style={{ position: 'relative' }}>
      {activePhase.showUrgency && (
        <span style={{ position: 'absolute', top: '12px', left: '12px', zIndex: 3, background: '#b91c1c', color: '#fff', fontSize: '10px', fontWeight: 700, padding: '4px 10px', borderRadius: '999px' }}>
          OFFER ENDS DEC 31
        </span>
      )}
      {activePhase.showHeroContent && isHeroProduct && (
        <span style={{ position: 'absolute', top: '12px', left: '12px', zIndex: 3, background: '#163829', color: '#e8c872', fontSize: '10px', fontWeight: 700, padding: '4px 10px', borderRadius: '999px', border: '1px solid #e8c872' }}>
          ★ BEST SELLER
        </span>
      )}
      {activePhase.showEarlyRegistration && (
        <span style={{ position: 'absolute', top: '12px', left: '12px', zIndex: 3, background: '#c9a84c', color: '#080d18', fontSize: '10px', fontWeight: 700, padding: '4px 10px', borderRadius: '999px' }}>
          EARLY ACCESS · DEC 25
        </span>
      )}
      {isOutOfStock ? (
        <span style={{ position: 'absolute', top: '12px', right: '12px', zIndex: 3, background: '#b91c1c', color: '#fff', fontSize: '10px', fontWeight: 700, padding: '4px 10px', borderRadius: '999px' }}>
          OUT OF STOCK
        </span>
      ) : stockInfo.status === 'low' ? (
        <span style={{ position: 'absolute', top: '12px', right: '12px', zIndex: 3, background: '#92400e', color: '#fde68a', fontSize: '10px', fontWeight: 700, padding: '4px 10px', borderRadius: '999px' }}>
          ONLY {stockInfo.stock} LEFT
        </span>
      ) : null}
      <Link
        to={`/product/${product.slug}`}
        className="product-card-image-link"
        aria-label={`View ${product.name}`}
        tabIndex={-1}
      >
        <div className="product-card-image">
          <img src={product.image_url} alt={product.name} loading="lazy" />
          {/* Hover overlay with CTA */}
          <div className="product-card-overlay" aria-hidden="true">
            <span className="product-card-overlay-btn">View Product</span>
          </div>
        </div>
      </Link>

      <div className="product-card-body">
        {product.category && (
          <span className="product-card-category">{product.category}</span>
        )}
        <h3 className="product-card-name">{product.name}</h3>
        <p className="product-card-desc">{product.short_description}</p>
        <div className="product-card-footer">
          {activePhase.hidePrices ? (
            <strong className="price" style={{ fontSize: '12px', color: '#8a6d1b' }}>
              Price Reveals Dec 20
            </strong>
          ) : (
            <strong className="price">₹{product.price?.toLocaleString()}</strong>
          )}

          {activePhase.showWishlistOnly ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <Link to={`/product/${product.slug}`} className="btn btn-outline-dark" style={{ fontSize: '10px', padding: '9px 12px' }}>
                Details →
              </Link>
              <button
                type="button"
                onClick={() => toggleWishlist(product.slug)}
                className="btn btn-outline-dark"
                style={{
                  fontSize: '10px',
                  padding: '9px 12px',
                  background: isWishlisted ? '#163829' : 'transparent',
                  color: isWishlisted ? '#e8c872' : undefined,
                }}
              >
                {isWishlisted ? 'Saved ✓' : 'Wishlist +'}
              </button>
            </div>
          ) : activePhase.allowPurchase && addToCart ? (
            <div className="product-card-actions">
              <button
                type="button"
                onClick={handleQuickAdd}
                disabled={isOutOfStock}
                className="btn btn-gold"
                style={{ fontSize: '10px', padding: '9px 12px', opacity: isOutOfStock ? 0.55 : 1, cursor: isOutOfStock ? 'not-allowed' : 'pointer' }}
              >
                {isOutOfStock ? 'Out of Stock' : justAdded ? 'Added ✓' : '+ Add to Cart'}
              </button>
              <Link to={`/product/${product.slug}`} className="btn btn-outline-dark" style={{ fontSize: '10px', padding: '9px 12px' }}>
                Details
              </Link>
            </div>
          ) : (
            <Link to={`/product/${product.slug}`} className="btn btn-outline-dark" style={{ fontSize: '10px', padding: '9px 18px' }}>
              {activePhase.showEarlyRegistration ? 'Preview & Register' : 'View Details'}
            </Link>
          )}
        </div>
      </div>
    </article>
  )
}