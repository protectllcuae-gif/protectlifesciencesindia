import React, { useEffect, useState, useMemo } from 'react'
import { Link } from 'react-router-dom'
import ProductCard from '../components/ProductCard'
import CampaignBanner from '../components/CampaignBanner'
import { useProducts } from '../context/ProductContext'
import { useCampaign } from '../context/CampaignContext'
import SEO from '../components/SEO'

export default function Shop() {
  const { products: contextProducts, categories: contextCategories, loading, error } = useProducts()
  const { activePhase } = useCampaign()
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedCategory, setSelectedCategory] = useState('All')

  const categoriesList = useMemo(() => contextCategories || ['All'], [contextCategories])

  const filteredProducts = useMemo(() => {
    if (!contextProducts) return []
    let result = contextProducts
    if (selectedCategory !== 'All') {
      result = result.filter((p) => p.category === selectedCategory)
    }
    if (searchQuery.trim() !== '') {
      const query = searchQuery.toLowerCase()
      result = result.filter(
        (p) =>
          p.name.toLowerCase().includes(query) ||
          (p.short_description && p.short_description.toLowerCase().includes(query)) ||
          (p.full_description && p.full_description.toLowerCase().includes(query))
      )
    }
    return result
  }, [searchQuery, selectedCategory, contextProducts])

  useEffect(() => {
    if (loading) return
    const targets = Array.from(document.querySelectorAll('.product-card'))
    targets.forEach((el) => {
      el.classList.remove('reveal-on-scroll')
      el.classList.add('is-visible')
      el.style.removeProperty('--reveal-delay')
    })
  }, [loading, filteredProducts])

  return (
    <div className="shop-page">
      <SEO 
        title="Shop Gummies | Premium Nutraceutical Catalog"
        description="Explore the complete range of scientific health and wellness gummies from Protect Life Sciences. Shop Vitamin C, Biotin, Melatonin, Shilajit, and more."
        keywords="shop gummies, buy nutraceutical gummies, multivitamin gummies, biotin, melatonin sleep, shilajit gummies"
      />
      <section className="pg-page-hero" aria-label="Gummy Catalog Hero">
        <div className="container">
          <Link className="pg-back-link" to="/" style={{ display: 'inline-block', marginBottom: '16px', color: '#e8c872', textDecoration: 'none' }}>← Back to home</Link>
          <p className="eyebrow">Shop</p>
          <h1>The Science of Health. The Joy of Taste.</h1>
          <p>Explore our complete nutraceutical gummy range for Indian consumers.</p>
        </div>
      </section>

      <CampaignBanner compact />

      <div className="section container">
        {!activePhase.hideProducts && (
          <>
            <div className="search-bar-container">
              <div className="search-input-wrapper">
                <input
                  type="text"
                  aria-label="Search gummies by name or benefits"
                  className="search-input"
                  placeholder="Search gummies by name or benefits..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
            </div>

            {categoriesList && categoriesList.length > 1 && (
              <div className="category-tabs">
                {categoriesList.map((category) => (
                  <button
                    key={category}
                    type="button"
                    aria-pressed={selectedCategory === category}
                    className={`category-tab ${selectedCategory === category ? 'active' : ''}`}
                    onClick={() => setSelectedCategory(category)}
                  >
                    {category}
                  </button>
                ))}
              </div>
            )}
          </>
        )}

        {error && (
          <div role="alert" style={{ marginBottom: '20px', padding: '12px 16px', borderRadius: '10px', background: 'rgba(185,28,28,0.08)', color: '#b91c1c', border: '1px solid rgba(185,28,28,0.2)', textAlign: 'center', fontSize: '14px' }}>
            {error}
          </div>
        )}

        {loading ? (
          <div className="message" style={{ textAlign: 'center' }}>Loading catalog...</div>
        ) : activePhase.hideProducts ? (
          <div className="product-grid">
            {(contextProducts?.length > 0
              ? contextProducts.slice(0, 4)
              : Array.from({ length: 4 }, (_, idx) => ({ id: `locked-${idx}`, slug: `locked-${idx}` }))
            ).map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="message" style={{ textAlign: 'center', padding: '40px 0' }}>
            No gummies found matching your criteria.
          </div>
        ) : (
          <div className="product-grid">
            {filteredProducts.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}