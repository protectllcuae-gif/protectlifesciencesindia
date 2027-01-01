import React, { useEffect, useState, useMemo } from 'react'
import { Link, useOutletContext, useSearchParams } from 'react-router-dom'
import { ArrowRight, Package, ShoppingBag, SlidersHorizontal, Trash2, X } from 'lucide-react'
import ProductCard from '../components/ProductCard'
import EarlyAccessMarquee from '../components/EarlyAccessMarquee'
import { useProducts } from '../context/ProductContext'
import { useCampaign } from '../context/CampaignContext'
import { resolveBundleProducts, seedBundles } from '../bundles-catalog'
import SEO from '../components/SEO'
import { trackSearch, trackViewItemList } from '../utils/tracking'

const GOAL_FILTER_OPTIONS = [
  { id: 'All', label: 'All Products', match: () => true },
  {
    id: 'everyday',
    label: 'Everyday Wellness',
    match: (p) => /multivitamin|vitamin c|immunity|everyday|omega/i.test(`${p.name} ${p.category}`),
  },
  {
    id: 'skin',
    label: 'Skin & Radiance',
    match: (p) => /glutathione|collagen|biotin|skin|hair/i.test(`${p.name} ${p.category}`),
  },
  {
    id: 'energy',
    label: 'Energy & Stamina',
    match: (p) => /shilajit|garcinia|acv|apple cider|weight|stamina/i.test(`${p.name} ${p.category}`),
  },
  {
    id: 'sleep',
    label: 'Sleep & Relaxation',
    match: (p) => /melatonin|magnesium|sleep/i.test(`${p.name} ${p.category}`),
  },
  {
    id: 'kids',
    label: 'Kids Wellness',
    match: (p) => /kids/i.test(`${p.name} ${p.category}`),
  },
]

const FLAVOUR_OPTIONS = [
  'Mango',
  'Orange',
  'Blueberry',
  'Chocolate',
  'Dark Chocolate',
  'Coffee',
  'Cherry',
  'Vanilla',
  'Apple',
  'Strawberry',
  'Cranberry',
]

export default function Shop() {
  const { products: contextProducts, bundles: contextBundles, loading, error } = useProducts()
  const { activePhase } = useCampaign()
  const { cart, addToCart, removeFromCart } = useOutletContext() || {}
  const [searchParams, setSearchParams] = useSearchParams()
  const initialQuery = searchParams.get('q') || ''
  const initialGoal = searchParams.get('goal') || 'All'
  const initialFlavour = searchParams.get('flavour')
  const initialTab = searchParams.get('tab') === 'bundles' ? 'bundles' : 'products'

  const [activeCatalogTab, setActiveCatalogTab] = useState(initialTab)
  const [addedBundleId, setAddedBundleId] = useState('')
  const [searchQuery, setSearchQuery] = useState(initialQuery)
  const [selectedGoal, setSelectedGoal] = useState(
    GOAL_FILTER_OPTIONS.some((g) => g.id === initialGoal) ? initialGoal : 'All'
  )
  const [selectedFlavours, setSelectedFlavours] = useState(() =>
    initialFlavour && FLAVOUR_OPTIONS.some((f) => f.toLowerCase() === initialFlavour.toLowerCase())
      ? [FLAVOUR_OPTIONS.find((f) => f.toLowerCase() === initialFlavour.toLowerCase())]
      : []
  )
  const [maxPrice, setMaxPrice] = useState(2000)
  const [sortBy, setSortBy] = useState('bestselling')
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false)

  useEffect(() => {
    const qParam = searchParams.get('q')
    const goalParam = searchParams.get('goal')
    const flavourParam = searchParams.get('flavour')
    const tabParam = searchParams.get('tab')
    if (tabParam === 'bundles') {
      setActiveCatalogTab('bundles')
    } else if (tabParam === 'products') {
      setActiveCatalogTab('products')
    }
    if (qParam !== null) {
      setSearchQuery(qParam)
      setSelectedGoal('All')
      setActiveCatalogTab('products')
    }
    if (goalParam && GOAL_FILTER_OPTIONS.some((g) => g.id === goalParam)) {
      setSelectedGoal(goalParam)
      setActiveCatalogTab('products')
      if (!qParam) setSearchQuery('')
    }
    if (flavourParam) {
      const matched = FLAVOUR_OPTIONS.find((f) => f.toLowerCase() === flavourParam.toLowerCase())
      if (matched) {
        setSelectedFlavours([matched])
        setActiveCatalogTab('products')
      }
    }
  }, [searchParams])

  const shopBundles = useMemo(() => {
    const source =
      Array.isArray(contextBundles) && contextBundles.length > 0 ? contextBundles : seedBundles
    return source
      .filter((b) => b && b.is_active !== false)
      .map((bundle) => ({
        ...bundle,
        ...resolveBundleProducts(bundle, contextProducts || []),
      }))
  }, [contextBundles, contextProducts])

  const handleTabSwitch = (nextTab) => {
    setActiveCatalogTab(nextTab)
    const nextParams = new URLSearchParams(searchParams)
    if (nextTab === 'bundles') {
      nextParams.set('tab', 'bundles')
    } else {
      nextParams.delete('tab')
    }
    setSearchParams(nextParams, { replace: true })
  }

  const handleAddShopBundle = (bundle) => {
    if (!addToCart || !bundle.bundleInStock) return
    let addedAny = false
    bundle.resolvedItems.forEach((item) => {
      if (addToCart(item, 1) !== false) addedAny = true
    })
    if (addedAny) {
      setAddedBundleId(bundle.slug || bundle.id)
      setTimeout(() => setAddedBundleId(''), 1800)
    }
  }

  const handleRemoveShopBundle = (bundle) => {
    if (!removeFromCart) return
    bundle.resolvedItems.forEach((item) => {
      removeFromCart(item.slug)
    })
    setAddedBundleId('')
  }

  const priceBounds = useMemo(() => {
    if (!contextProducts || contextProducts.length === 0) return { min: 400, max: 2000 }
    const prices = contextProducts.map((p) => Number(p.price) || 0).filter((n) => n > 0)
    if (prices.length === 0) return { min: 400, max: 2000 }
    return { min: Math.min(...prices), max: Math.max(...prices) }
  }, [contextProducts])

  useEffect(() => {
    setMaxPrice(priceBounds.max)
  }, [priceBounds.max])

  const goalCounts = useMemo(() => {
    const list = contextProducts || []
    return Object.fromEntries(
      GOAL_FILTER_OPTIONS.map((g) => [g.id, list.filter(g.match).length])
    )
  }, [contextProducts])

  const toggleFlavour = (flavour) => {
    setSelectedFlavours((prev) =>
      prev.includes(flavour) ? prev.filter((f) => f !== flavour) : [...prev, flavour]
    )
  }

  const filteredProducts = useMemo(() => {
    if (!contextProducts) return []
    let result = [...contextProducts]

    if (selectedGoal !== 'All') {
      const goalObj = GOAL_FILTER_OPTIONS.find((g) => g.id === selectedGoal)
      if (goalObj) result = result.filter(goalObj.match)
    }

    if (selectedFlavours.length > 0) {
      result = result.filter((p) =>
        selectedFlavours.some((fl) => p.name?.toLowerCase().includes(fl.toLowerCase()))
      )
    }

    result = result.filter((p) => (Number(p.price) || 0) <= maxPrice)

    if (searchQuery.trim() !== '') {
      const query = searchQuery.toLowerCase()
      result = result.filter(
        (p) =>
          p.name?.toLowerCase().includes(query) ||
          (p.short_description && p.short_description.toLowerCase().includes(query)) ||
          (p.full_description && p.full_description.toLowerCase().includes(query))
      )
    }

    if (sortBy === 'price-asc') {
      result.sort((a, b) => (Number(a.price) || 0) - (Number(b.price) || 0))
    } else if (sortBy === 'price-desc') {
      result.sort((a, b) => (Number(b.price) || 0) - (Number(a.price) || 0))
    }

    return result
  }, [searchQuery, selectedGoal, selectedFlavours, maxPrice, sortBy, contextProducts])

  useEffect(() => {
    if (loading || activeCatalogTab !== 'products' || filteredProducts.length === 0) return
    const listLabel = selectedGoal !== 'All' ? `Shop - ${selectedGoal}` : 'Shop - All Products'
    trackViewItemList(filteredProducts, listLabel)
  }, [loading, activeCatalogTab, selectedGoal, filteredProducts.length])

  useEffect(() => {
    const clean = searchQuery.trim()
    if (clean.length < 2) return undefined
    const timer = setTimeout(() => {
      trackSearch(clean, filteredProducts.length)
    }, 650)
    return () => clearTimeout(timer)
  }, [searchQuery, filteredProducts.length])

  useEffect(() => {
    if (loading) return
    const targets = Array.from(document.querySelectorAll('.product-card'))
    targets.forEach((el) => {
      el.classList.remove('reveal-on-scroll')
      el.classList.add('is-visible')
      el.style.removeProperty('--reveal-delay')
    })
  }, [loading, filteredProducts])

  const hasActiveFilters =
    selectedGoal !== 'All' ||
    selectedFlavours.length > 0 ||
    searchQuery.trim() !== '' ||
    maxPrice < priceBounds.max

  const clearAllFilters = () => {
    setSelectedGoal('All')
    setSelectedFlavours([])
    setMaxPrice(priceBounds.max)
    setSearchQuery('')
    if (Array.from(searchParams.keys()).length > 0) {
      setSearchParams({}, { replace: true })
    }
  }

  return (
    <div className="shop-page">
      <SEO
        title="Shop Gummies | The Full Protect Collection"
        description="Explore the complete range of scientific health and wellness gummies from Protect Life Sciences."
        keywords="shop gummies, buy nutraceutical gummies, multivitamin gummies, biotin, melatonin sleep, shilajit gummies"
      />

      {/* ── Collection Hero Banner ── */}
      <section className="shop-collection-hero" aria-label="Gummy Catalog Hero">
        <div className="shop-collection-hero__bg" aria-hidden="true">
          <img src="/images/banners/hero-product-collection.jpg" alt="" />
          <div className="shop-collection-hero__scrim" />
        </div>
        <div className="container shop-collection-hero__inner">
          <h1>
            The Protect
            <br />
            Collection
          </h1>
          <p>Thoughtfully formulated gummies for everyday immunity, energy, beauty, and rest.</p>
        </div>
      </section>

      <EarlyAccessMarquee />

      <div className="shop-catalog-wrap container">
        {!activePhase.hideProducts && (
          <>
            <div className="shop-mode-tabs" role="tablist" aria-label="Browse Products or Curated Bundles">
              <button
                type="button"
                role="tab"
                aria-selected={activeCatalogTab === 'products'}
                className={`shop-mode-tab ${activeCatalogTab === 'products' ? 'is-active' : ''}`}
                onClick={() => handleTabSwitch('products')}
              >
                <ShoppingBag size={15} aria-hidden="true" />
                <span>All Products</span>
                <span className="shop-mode-tab__count">{(contextProducts || []).length}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeCatalogTab === 'bundles'}
                className={`shop-mode-tab ${activeCatalogTab === 'bundles' ? 'is-active' : ''}`}
                onClick={() => handleTabSwitch('bundles')}
              >
                <Package size={15} aria-hidden="true" />
                <span>Bundles</span>
                <span className="shop-mode-tab__count">{shopBundles.length}</span>
              </button>
            </div>

            {activeCatalogTab === 'bundles' ? (
              <section className="shop-bundles-section" aria-label="Curated Gummy Bundles">
                <div className="shop-bundles-head">
                  <div>
                    <h2 className="shop-count-heading">
                      Curated Bundles <span>({shopBundles.length})</span>
                    </h2>
                    <p className="shop-bundles-sub">
                      Targeted multi-bottle routines crafted for everyday wellness, radiant skin, and restorative sleep.
                    </p>
                  </div>
                </div>

                <div className="shop-bundles-grid">
                  {shopBundles.map((bundle) => {
                    const bundleKey = bundle.slug || bundle.id
                    const bundleInCart =
                      bundle.resolvedItems.length > 0 &&
                      bundle.resolvedItems.every((item) =>
                        (cart || []).some((c) => c.slug === item.slug || c.id === item.id)
                      )
                    const isJustAdded = addedBundleId === bundleKey

                    return (
                      <article key={bundleKey} className="bundle-card shop-bundle-card">
                        <div className="bundle-card__top">
                          <span className="bundle-card__badge">{bundle.badge || 'Curated Bundle'}</span>
                        </div>
                        <Link
                          to={`/bundle/${bundle.slug}`}
                          className="bundle-card__visual bundle-card__visual--single"
                          aria-label={`View all products in ${bundle.title}`}
                        >
                          <img
                            src={bundle.image_url || bundle.resolvedItems[0]?.image_url || '/images/banners/hero-product-collection.jpg'}
                            alt={`${bundle.title} — ${bundle.subtitle}`}
                            loading="lazy"
                            className="bundle-card__banner-img"
                          />
                        </Link>
                        <Link to={`/bundle/${bundle.slug}`} className="bundle-card__title-link">
                          <h3>{bundle.title}</h3>
                        </Link>
                        <p className="bundle-card__items">{bundle.subtitle}</p>
                        {bundle.description && (
                          <p className="shop-bundle-card__desc">{bundle.description}</p>
                        )}
                        <div className="bundle-card__footer shop-bundle-card__footer">
                          <div>
                            <span className="bundle-card__count">
                              {bundle.resolvedItems.length} full-size bottles
                            </span>
                            {!activePhase.hidePrices && (
                              <strong className="bundle-card__price">
                                ₹{bundle.displayPrice.toLocaleString('en-IN')}
                              </strong>
                            )}
                          </div>
                          <div className="shop-bundle-card__actions">
                            <Link to={`/bundle/${bundle.slug}`} className="shop-bundle-view-btn">
                              <span>View Items</span>
                            </Link>
                            {activePhase.allowPurchase && addToCart && (
                              bundleInCart && removeFromCart ? (
                                <button
                                  type="button"
                                  className="shop-bundle-remove-btn"
                                  onClick={() => handleRemoveShopBundle(bundle)}
                                  aria-label={`Remove ${bundle.title} from cart`}
                                >
                                  <Trash2 size={13} aria-hidden="true" />
                                  <span>{isJustAdded ? 'Added ✓' : 'Remove'}</span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  className={`bundle-card__btn ${isJustAdded ? 'is-added' : ''}`}
                                  disabled={!bundle.bundleInStock}
                                  onClick={() => handleAddShopBundle(bundle)}
                                >
                                  <span>
                                    {!bundle.bundleInStock
                                      ? 'Sold Out'
                                      : isJustAdded
                                        ? 'Added ✓'
                                        : 'Add Bundle'}
                                  </span>
                                  {!isJustAdded && bundle.bundleInStock && <ArrowRight size={14} />}
                                </button>
                              )
                            )}
                          </div>
                        </div>
                      </article>
                    )
                  })}
                </div>
              </section>
            ) : (
          <div className="shop-catalog-layout">
            {/* ── Left Sidebar Filters ── */}
            <aside
              className={`shop-sidebar ${mobileFiltersOpen ? 'is-open' : ''}`}
              aria-label="Filter products"
            >
              <div className="shop-sidebar__mobile-head">
                <strong>Filter Collection</strong>
                <button
                  type="button"
                  onClick={() => setMobileFiltersOpen(false)}
                  aria-label="Close filters"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="shop-filter-group">
                <h3>Wellness Goal</h3>
                <div className="shop-filter-list">
                  {GOAL_FILTER_OPTIONS.map((goal) => (
                    <label key={goal.id} className="shop-filter-check">
                      <input
                        type="checkbox"
                        checked={selectedGoal === goal.id}
                        onChange={() =>
                          setSelectedGoal((prev) => (prev === goal.id && goal.id !== 'All' ? 'All' : goal.id))
                        }
                      />
                      <span>
                        {goal.label} <small className="shop-filter-count">({goalCounts[goal.id] ?? 0})</small>
                      </span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="shop-filter-group">
                <h3>Price</h3>
                <input
                  type="range"
                  min={priceBounds.min}
                  max={priceBounds.max}
                  value={maxPrice}
                  onChange={(e) => setMaxPrice(Number(e.target.value))}
                  className="shop-price-slider"
                  aria-label="Maximum price"
                />
                <div className="shop-price-range-labels">
                  <span>₹{priceBounds.min.toLocaleString()}</span>
                  <span>Up to ₹{maxPrice.toLocaleString()}</span>
                </div>
              </div>

              <div className="shop-filter-group">
                <h3>Flavour</h3>
                <div className="shop-filter-list">
                  {FLAVOUR_OPTIONS.map((flavour) => (
                    <label key={flavour} className="shop-filter-check">
                      <input
                        type="checkbox"
                        checked={selectedFlavours.includes(flavour)}
                        onChange={() => toggleFlavour(flavour)}
                      />
                      <span>{flavour}</span>
                    </label>
                  ))}
                </div>
              </div>

              {hasActiveFilters && (
                <button type="button" className="shop-clear-btn" onClick={clearAllFilters}>
                  Reset All Filters
                </button>
              )}
            </aside>

            {/* ── Main Product Column ── */}
            <div className="shop-catalog-main">
              <div className="shop-toolbar">
                <div className="shop-toolbar__left">
                  <button
                    type="button"
                    className="shop-mobile-filter-btn"
                    onClick={() => setMobileFiltersOpen(true)}
                  >
                    <SlidersHorizontal size={15} />
                    <span>Filters</span>
                  </button>
                  <h2 className="shop-count-heading">
                    All Products <span>({filteredProducts.length})</span>
                  </h2>
                </div>

                <div className="shop-toolbar__right">
                  <input
                    type="text"
                    aria-label="Search gummies by name or benefits"
                    className="shop-inline-search"
                    placeholder="Search gummies..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                  <select
                    aria-label="Sort products"
                    className="shop-sort-select"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value)}
                  >
                    <option value="bestselling">Sort by: Bestselling</option>
                    <option value="price-asc">Price: Low to High</option>
                    <option value="price-desc">Price: High to Low</option>
                  </select>
                </div>
              </div>

              {hasActiveFilters && (
                <div className="shop-active-pills" aria-label="Active filters">
                  {selectedGoal !== 'All' && (
                    <button
                      type="button"
                      className="shop-active-pill"
                      onClick={() => setSelectedGoal('All')}
                    >
                      Goal: {GOAL_FILTER_OPTIONS.find((g) => g.id === selectedGoal)?.label}
                      <X size={12} aria-hidden="true" />
                    </button>
                  )}
                  {selectedFlavours.map((fl) => (
                    <button
                      key={fl}
                      type="button"
                      className="shop-active-pill"
                      onClick={() => toggleFlavour(fl)}
                    >
                      Flavour: {fl}
                      <X size={12} aria-hidden="true" />
                    </button>
                  ))}
                  {maxPrice < priceBounds.max && (
                    <button
                      type="button"
                      className="shop-active-pill"
                      onClick={() => setMaxPrice(priceBounds.max)}
                    >
                      Under ₹{maxPrice.toLocaleString()}
                      <X size={12} aria-hidden="true" />
                    </button>
                  )}
                  {searchQuery.trim() !== '' && (
                    <button
                      type="button"
                      className="shop-active-pill"
                      onClick={() => setSearchQuery('')}
                    >
                      Search: &ldquo;{searchQuery.trim()}&rdquo;
                      <X size={12} aria-hidden="true" />
                    </button>
                  )}
                  <button type="button" className="shop-active-pill shop-active-pill--clear" onClick={clearAllFilters}>
                    Clear All
                  </button>
                </div>
              )}

              {loading && (
                <div className="message" style={{ textAlign: 'center', padding: '48px 0' }}>
                  Loading products...
                </div>
              )}
              {error && (
                <div className="message error" style={{ textAlign: 'center', padding: '48px 0' }}>
                  {error}
                </div>
              )}

              {!loading && !error && (
                <div className="product-grid product-grid--3col">
                  {filteredProducts.length > 0 ? (
                    filteredProducts.map((p) => <ProductCard key={p.id} product={p} />)
                  ) : (
                    <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: '60px 20px' }}>
                      <p style={{ fontSize: '18px', color: 'var(--text-muted)', marginBottom: '16px' }}>
                        No gummies match your current filters.
                      </p>
                      <button type="button" className="btn btn-gold" onClick={clearAllFilters}>
                        Reset Filters
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
