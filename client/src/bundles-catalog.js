import { getStockStatus } from './utils/inventory'

export const seedBundles = [
  {
    id: 'daily-essentials',
    slug: 'daily-essentials',
    title: 'Daily Essentials Stack',
    badge: 'Popular Routine',
    description:
      'Foundational everyday nutrition pairing Adult Multivitamin, Vitamin C immunity support, and calm Magnesium gummies.',
    image_url: '/images/banners/hero-product-collection.jpg',
    product_slugs: ['adult-multivitamin', 'vitamin-c', 'magnesium'],
    is_active: true,
    sort_order: 1,
  },
  {
    id: 'beauty-glow',
    slug: 'beauty-glow',
    title: 'Skin & Radiance Routine',
    badge: 'Beauty Stack',
    description:
      'Targeted glutathione, collagen, and Vitamin C antioxidant support crafted for brighter skin, elasticity, and daily glow.',
    image_url: '/images/banners/hero-skin-beauty.jpg',
    product_slugs: ['glutathione', 'collagen', 'vitamin-c'],
    is_active: true,
    sort_order: 2,
  },
  {
    id: 'energy-sleep',
    slug: 'energy-sleep',
    title: 'Vitality & Deep Sleep Trio',
    badge: 'Day to Night',
    description:
      'Clean stamina by day and restful sleep by night with Shilajit Stamina, Apple Cider Vinegar, and Melatonin Sleep.',
    image_url: '/images/banners/hero-stamina-sleep.jpg',
    product_slugs: ['shilajit', 'melatonin', 'apple-cider-vinegar'],
    is_active: true,
    sort_order: 3,
  },
]

/**
 * Matches bundle product slugs/keywords against live catalog products
 * and calculates stock availability and combined pricing.
 */
export function resolveBundleProducts(bundle, catalogProducts = []) {
  const allProds = Array.isArray(catalogProducts) ? catalogProducts : []
  const refs = Array.isArray(bundle?.product_slugs)
    ? bundle.product_slugs
    : Array.isArray(bundle?.matchers)
      ? bundle.matchers
      : []

  const matched = []
  const seenIds = new Set()

  for (const ref of refs) {
    const needle = String(ref || '').trim().toLowerCase()
    if (!needle) continue

    const exact = allProds.find(
      (p) =>
        String(p.slug || '').toLowerCase() === needle ||
        String(p.id || '').toLowerCase() === needle
    )
    const found =
      exact ||
      allProds.find((p) => {
        const hay = `${p.slug || ''} ${p.id || ''} ${p.name || ''}`.toLowerCase()
        return hay.includes(needle)
      })

    if (found) {
      const key = found.slug || found.id
      if (!seenIds.has(key)) {
        seenIds.add(key)
        matched.push(found)
      }
    }
  }

  const resolvedItems = matched.length > 0 ? matched : allProds.slice(0, 3)
  const subtitle = resolvedItems
    .map((it) => String(it.name || '').split(' - ')[0].replace(/ Gummies$/i, '').trim())
    .filter(Boolean)
    .join(' + ')

  const rawTotal = resolvedItems.reduce((sum, it) => sum + (Number(it.price) || 0), 0)
  const explicitPrice = Number(bundle?.price)
  const displayPrice =
    Number.isFinite(explicitPrice) && explicitPrice > 0 ? explicitPrice : rawTotal

  const bundleInStock =
    resolvedItems.length > 0 &&
    resolvedItems.every((it) => getStockStatus(it.stock).status !== 'out')

  return {
    resolvedItems,
    subtitle,
    rawTotal,
    displayPrice,
    bundleInStock,
  }
}
