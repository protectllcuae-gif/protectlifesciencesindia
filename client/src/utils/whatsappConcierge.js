const DEFAULT_WHATSAPP_BOT_NUMBER = '917248999735'

const GOAL_SLUGS = [
  {
    keywords: ['sleep', 'insomnia', 'melatonin', 'calm', 'stress', 'anxiety', 'magnesium', 'night', 'relax'],
    slugs: ['melatonin', 'magnesium'],
  },
  {
    keywords: ['weight', 'fat', 'slim', 'acv', 'apple cider', 'garcinia', 'metabolism', 'gut', 'digestion'],
    slugs: ['garcinia-cambogia', 'apple-cider-vinegar'],
  },
  {
    keywords: ['skin', 'glow', 'hair', 'nail', 'biotin', 'glutathione', 'collagen', 'beauty'],
    slugs: ['biotin', 'glutathione', 'collagen'],
  },
  {
    keywords: ['stamina', 'energy', 'shilajit', 'strength', 'vitality', 'gym', 'fatigue'],
    slugs: ['shilajit', 'adult-multivitamin'],
  },
  {
    keywords: ['immunity', 'immune', 'vitamin c', 'multivitamin', 'adult', 'kids', 'child', 'zinc'],
    slugs: ['vitamin-c', 'adult-multivitamin', 'kids-multivitamin'],
  },
]

export function getCleanWhatsappNumber() {
  const raw =
    (typeof import.meta !== 'undefined' && import.meta.env?.VITE_WHATSAPP_BOT_NUMBER) ||
    DEFAULT_WHATSAPP_BOT_NUMBER
  return String(raw).replace(/\D/g, '') || DEFAULT_WHATSAPP_BOT_NUMBER
}

export function buildWhatsappHandoffUrl({ topic = '', cart = [], matchedProducts = [] } = {}) {
  const phone = getCleanWhatsappNumber()
  const lines = ['Hi Protect Life Sciences team!']
  if (topic) lines.push(`I need help with: ${topic}`)
  if (Array.isArray(matchedProducts) && matchedProducts.length > 0) {
    lines.push(`Interested in: ${matchedProducts.map((p) => p.name).join(', ')}`)
  }
  if (Array.isArray(cart) && cart.length > 0) {
    lines.push(`My cart (${cart.length} item${cart.length > 1 ? 's' : ''}): ${cart.map((i) => `${i.name} x${i.quantity}`).join(', ')}`)
  }
  if (lines.length === 1) {
    lines.push('I would like guidance on Protect Gummies.')
  }
  return `https://wa.me/${phone}?text=${encodeURIComponent(lines.join('\n'))}`
}

function matchProductsByQuery(text, products) {
  const lower = String(text || '').toLowerCase().trim()
  if (!lower || !Array.isArray(products)) return []

  const tokens = lower.split(/\s+/).filter((w) => w.length >= 3)
  const direct = products.filter((p) => {
    const hay = `${p.name || ''} ${p.slug || ''} ${p.category || ''} ${p.benefits || ''} ${p.ingredients || ''}`.toLowerCase()
    return tokens.some((tok) => hay.includes(tok))
  })
  if (direct.length > 0) return direct.slice(0, 3)

  for (const group of GOAL_SLUGS) {
    if (group.keywords.some((kw) => lower.includes(kw))) {
      const matched = products.filter((p) =>
        group.slugs.some((s) => String(p.slug || p.id || '').includes(s))
      )
      if (matched.length > 0) return matched.slice(0, 3)
    }
  }
  return []
}

export function buildClientBotResponse(rawMessage, { products = [], activePhase = {} } = {}) {
  const text = String(rawMessage || '').trim()
  const lower = text.toLowerCase()
  const hideProducts = Boolean(activePhase?.hideProducts)

  if (!text || /^(hi|hello|hey|namaste|start|menu|help)$/i.test(lower)) {
    return {
      text: hideProducts
        ? 'Welcome to Protect Life Sciences! Our Dubai-to-India wellness launch arrives Dec 25. Ask me about VIP Early Access, certifications, or connect directly on WhatsApp.'
        : 'Welcome to Protect Life Sciences! Tell me your health goal (Sleep, Weight Care, Skin & Hair, Energy, Kids) or pick a quick topic below.',
      quickReplies: hideProducts
        ? ['Early Access Info', 'Quality & Certifications', 'Talk to Team']
        : ['Browse Gummies', 'Sleep & Calm', 'Weight Care', 'Skin & Hair', 'Track Order', 'Shipping & Offers'],
      matchedProducts: [],
    }
  }

  if (/(early access|launch|dec 25|vip|waitlist)/i.test(lower)) {
    return {
      text: 'Our India launch takes place on December 25, 2026! Register on the home page VIP Early Access form with your WhatsApp number to get priority updates.',
      quickReplies: ['Quality & Certifications', 'Talk to Team'],
      matchedProducts: [],
    }
  }

  if (/(track|order|delivery|courier|return|cancel)/i.test(lower)) {
    return {
      text: 'To track, cancel, or request a return for an order, open My Account / Dashboard after signing in—or continue on WhatsApp with your Order ID and our team will assist right away.',
      quickReplies: ['Shipping & Offers', 'Talk to Team'],
      matchedProducts: [],
    }
  }

  if (/(shipping|offer|discount|coupon|cod|payment|free)/i.test(lower)) {
    return {
      text: 'Orders ₹999+ ship free across India (₹99 standard below ₹999). Both Cash on Delivery / WhatsApp orders and online payments are supported.',
      quickReplies: hideProducts ? ['Early Access Info', 'Talk to Team'] : ['Browse Gummies', 'Track Order', 'Talk to Team'],
      matchedProducts: [],
    }
  }

  if (/(certif|veg|vegetarian|sugar|gmp|fda|dubai|uae|quality|ingredients)/i.test(lower)) {
    return {
      text: 'All Protect Gummies are formulated in the UAE under technical guidance from our USA team in WHO-GMP & USFDA standard facilities—100% vegetarian with zero artificial colours.',
      quickReplies: hideProducts ? ['Early Access Info', 'Talk to Team'] : ['Browse Gummies', 'Sleep & Calm', 'Skin & Hair'],
      matchedProducts: [],
    }
  }

  if (/(human|agent|support|team|contact|call|wholesale|bulk)/i.test(lower)) {
    return {
      text: 'Tap "Continue on WhatsApp" below to message our team directly, or reach us at sales@protectgummies.com.',
      quickReplies: hideProducts ? ['Early Access Info'] : ['Browse Gummies', 'Track Order'],
      matchedProducts: [],
    }
  }

  if (hideProducts) {
    return {
      text: 'Our product formulations are currently under wraps ahead of our Dec 14–25 India launch! Join VIP Early Access on the home page or tap "Continue on WhatsApp" below.',
      quickReplies: ['Early Access Info', 'Quality & Certifications', 'Talk to Team'],
      matchedProducts: [],
    }
  }

  if (/(browse|all products|catalog|gummies list|shop)/i.test(lower)) {
    const top = Array.isArray(products) ? products.slice(0, 3) : []
    return {
      text: 'Here are some of our most popular Protect Gummies formulations:',
      quickReplies: ['Sleep & Calm', 'Weight Care', 'Skin & Hair', 'Energy & Stamina'],
      matchedProducts: top,
    }
  }

  const matched = matchProductsByQuery(text, products)
  if (matched.length > 0) {
    return {
      text: 'Here are the best Protect Gummies for your goal:',
      quickReplies: ['Browse Gummies', 'Shipping & Offers', 'Talk to Team'],
      matchedProducts: matched,
    }
  }

  return {
    text: 'I can help you find gummies for Sleep, Weight Care, Skin & Hair, Energy, or Kids—or help with Order Tracking & Shipping. Tap any option below or continue on WhatsApp!',
    quickReplies: ['Browse Gummies', 'Sleep & Calm', 'Track Order', 'Talk to Team'],
    matchedProducts: [],
  }
}
