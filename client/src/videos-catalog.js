/**
 * Default Vertical (9:16) and Horizontal (16:9) video showcase catalog
 * plus URL parser for MP4/WebM, YouTube (including Shorts), and Vimeo.
 */

export const seedVideos = [
  {
    id: 'drawer-of-shame-vertical',
    title: 'The Drawer of Shame? Switch to Daily Gummies',
    orientation: 'vertical',
    aspectLabel: '9:16 Reel',
    category: 'Daily Habit',
    duration: '0:24',
    durationSec: 24,
    productSlug: 'adult-multivitamin',
    description:
      'Most pill bottles end up forgotten in a drawer. Watch how turning 10 daily actives into one tasty mango gummy makes consistency effortless.',
    posterUrl: '/images/stories/story-drawer.jpg',
    scenes: [
      { image: '/images/stories/story-drawer.jpg', caption: 'Forgotten pill jars at the back of your drawer?' },
      { image: '/images/products/adult-multivitamin.jpg', caption: 'Meet Adult Multivitamin Gummies — Zero Added Sugar' },
      { image: '/images/goals/goal-everyday.jpg', caption: 'Real mango flavour. Clean daily nutrition.' },
    ],
    videoUrl: '',
    likes: 184,
    sort_order: 1,
    is_active: true,
  },
  {
    id: 'pharma-craft-horizontal',
    title: 'Inside Our Formulation Craft: Pure Pectin, Zero Sugar',
    orientation: 'horizontal',
    aspectLabel: '16:9 Brand Film',
    category: 'Quality & Craft',
    duration: '0:36',
    durationSec: 36,
    productSlug: 'vitamin-c',
    description:
      'A widescreen look inside how Protect Life Sciences blends standardized botanicals and immunity vitamins with zero synthetic dyes.',
    posterUrl: '/images/banners/hero-product-collection.jpg',
    scenes: [
      { image: '/images/banners/hero-product-collection.jpg', caption: 'Crafted under strict quality & stability standards' },
      { image: '/images/stories/story-macro.jpg', caption: '100% vegetarian pectin base — zero gelatin' },
      { image: '/images/products/vitamin-c.jpg', caption: 'Vitamin C + Zinc Immunity Defense every morning' },
    ],
    videoUrl: '',
    likes: 246,
    sort_order: 2,
    is_active: true,
  },
  {
    id: 'blindfold-taste-vertical',
    title: 'Blindfold Flavour Challenge: First Reactions',
    orientation: 'vertical',
    aspectLabel: '9:16 Reel',
    category: 'Taste Test',
    duration: '0:28',
    durationSec: 28,
    productSlug: 'glutathione',
    description:
      'Real first-bite taste reactions across Blueberry Glutathione, Dark Chocolate Shilajit, and Cherry Magnesium.',
    posterUrl: '/images/stories/story-splash.jpg',
    scenes: [
      { image: '/images/stories/story-splash.jpg', caption: 'Guess the flavour — zero medicinal aftertaste!' },
      { image: '/images/products/glutathione.jpg', caption: 'Glutathione + Vitamin C — Blueberry Radiance' },
      { image: '/images/goals/goal-skin.jpg', caption: 'Antioxidant glow support in two daily bites' },
    ],
    videoUrl: '',
    likes: 312,
    sort_order: 3,
    is_active: true,
  },
  {
    id: 'stamina-sleep-horizontal',
    title: 'Day Energy to Deep Rest: How to Stack Shilajit & Magnesium',
    orientation: 'horizontal',
    aspectLabel: '16:9 Routine Guide',
    category: 'Routine Guide',
    duration: '0:32',
    durationSec: 32,
    productSlug: 'magnesium',
    description:
      'See the full morning-to-bedtime routine pairing Dark Chocolate Shilajit Gummies with Cherry Magnesium & Vanilla Melatonin.',
    posterUrl: '/images/banners/hero-stamina-sleep.jpg',
    scenes: [
      { image: '/images/banners/hero-stamina-sleep.jpg', caption: 'Day stamina & nighttime calm in one clean stack' },
      { image: '/images/products/shilajit-stamina-pack.jpg', caption: 'Morning: Himalayan Shilajit Stamina (Dark Chocolate)' },
      { image: '/images/products/magnesium.jpg', caption: 'Evening: Elemental Magnesium 220mg (Cherry)' },
    ],
    videoUrl: '',
    likes: 209,
    sort_order: 4,
    is_active: true,
  },
]

/**
 * Resolves a video URL into either an embed iframe URL (YouTube/Shorts/Vimeo),
 * a direct HTML5 video source (.mp4/.webm/Storage), or null (animated interactive scenes).
 */
export function resolveVideoPlaybackSource(rawUrl) {
  const url = String(rawUrl || '').trim()
  if (!url) return { kind: 'interactive', src: '' }

  // YouTube standard, youtu.be, and Shorts
  const ytMatch = url.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/i
  )
  if (ytMatch && ytMatch[1]) {
    return {
      kind: 'iframe',
      src: `https://www.youtube.com/embed/${ytMatch[1]}?autoplay=1&rel=0&modestbranding=1`,
    }
  }

  // Vimeo
  const vimeoMatch = url.match(/vimeo\.com\/(?:video\/)?(\d+)/i)
  if (vimeoMatch && vimeoMatch[1]) {
    return {
      kind: 'iframe',
      src: `https://player.vimeo.com/video/${vimeoMatch[1]}?autoplay=1`,
    }
  }

  return { kind: 'video', src: url }
}
