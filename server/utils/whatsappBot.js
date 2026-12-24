const { seedProducts } = require('../db/products-catalog')

const STORE_BASE_URL = 'https://www.protectgummies.com'

const GOAL_KEYWORDS = [
  {
    goal: 'Sleep & Calm',
    keywords: ['sleep', 'insomnia', 'melatonin', 'calm', 'stress', 'anxiety', 'magnesium', 'night', 'relax'],
    slugs: ['melatonin', 'magnesium'],
  },
  {
    goal: 'Weight & Digestion',
    keywords: ['weight', 'fat', 'slim', 'acv', 'apple cider', 'garcinia', 'metabolism', 'gut', 'digestion'],
    slugs: ['garcinia-cambogia', 'apple-cider-vinegar'],
  },
  {
    goal: 'Skin, Hair & Glow',
    keywords: ['skin', 'glow', 'hair', 'nail', 'biotin', 'glutathione', 'collagen', 'beauty', 'anti-aging'],
    slugs: ['biotin-hair-nails', 'glutathione', 'collagen', 'biotin'],
  },
  {
    goal: 'Energy & Stamina',
    keywords: ['stamina', 'energy', 'shilajit', 'strength', 'vitality', 'gym', 'workout', 'fatigue'],
    slugs: ['shilajit', 'adult-multivitamin'],
  },
  {
    goal: 'Immunity & Daily Nutrition',
    keywords: ['immunity', 'immune', 'vitamin c', 'multivitamin', 'adult', 'kids', 'child', 'children', 'zinc'],
    slugs: ['vitamin-c', 'adult-multivitamin', 'kids-multivitamin'],
  },
]

function normalizeProducts(catalog = seedProducts) {
  return Array.isArray(catalog) && catalog.length > 0 ? catalog : seedProducts
}

const STOP_WORDS = new Set(['for', 'the', 'and', 'with', 'are', 'you', 'can', 'how', 'much', 'what', 'price', 'gummy', 'gummies', 'show', 'recommend', 'suggest', 'best'])

function findMatchingProducts(text, catalog = seedProducts) {
  const query = String(text || '').toLowerCase().trim()
  const products = normalizeProducts(catalog)
  if (!query) return []

  const tokens = query.split(/\s+/).filter((w) => w.length >= 3 && !STOP_WORDS.has(w))
  if (tokens.length > 0) {
    const scored = products
      .map((p) => {
        const title = `${p.name || ''} ${p.slug || ''}`.toLowerCase()
        const body = `${p.category || ''} ${p.benefits || ''} ${p.ingredients || ''}`.toLowerCase()
        let score = 0
        for (const token of tokens) {
          if (title.includes(token)) score += 3
          else if (body.includes(token)) score += 1
        }
        return { product: p, score }
      })
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score)

    if (scored.length > 0) return scored.slice(0, 3).map((item) => item.product)
  }

  for (const group of GOAL_KEYWORDS) {
    if (group.keywords.some((kw) => query.includes(kw))) {
      const matched = products.filter((p) =>
        group.slugs.some((s) => String(p.slug || p.id || '').includes(s))
      )
      if (matched.length > 0) return matched.slice(0, 3)
    }
  }
  return []
}

function formatProductLine(p) {
  const priceText = Number(p.price) > 0 ? ` — ₹${Number(p.price).toLocaleString('en-IN')}` : ''
  return `• *${p.name}*${priceText}\n  ${STORE_BASE_URL}/product/${p.slug}`
}

/**
 * Generates a structured customer service / shopping reply for both
 * Meta WhatsApp Cloud API messages and the website concierge widget.
 */
function generateBotReply(rawMessage, options = {}) {
  const text = String(rawMessage || '').trim()
  const lower = text.toLowerCase()
  const products = normalizeProducts(options.catalog)

  if (text === '__attachment__') {
    return {
      intent: 'attachment',
      reply:
        'Thanks for sending that to *Protect Life Sciences*! 🌿\n\n' +
        'Our automated assistant reads text messages. Please type your question or choose an option below to get started:',
      quickReplies: ['Products & Prices', 'Recommend by Goal', 'Track Order', 'Talk to Team'],
      buttons: [
        { id: 'btn_products', title: 'Browse Gummies' },
        { id: 'btn_track', title: 'Track Order' },
        { id: 'btn_team', title: 'Talk to Team' },
      ],
      matchedProducts: [],
    }
  }

  if (/^(stop|unsubscribe|opt[\s-]?out|mute|no reminders|cancel reminders)$/i.test(lower)) {
    return {
      intent: 'opt_out',
      optOutChange: 'opt_out',
      reply:
        'You have been unsubscribed from *Protect Gummies* reminders. ' +
        'We respect your privacy and will not send refill or promotional notifications.\n\n' +
        'You can still message us anytime for order support, or reply *START* if you ever want updates again.',
      quickReplies: ['Track Order', 'Talk to Team'],
      buttons: [],
      matchedProducts: [],
    }
  }

  if (/^(resubscribe|opt[\s-]?in|enable reminders)$/i.test(lower)) {
    return {
      intent: 'opt_in',
      optOutChange: 'opt_in',
      reply:
        'Welcome back! You are re-subscribed to *Protect Gummies* order updates and gentle refill reminders. Reply *STOP* anytime to opt out.',
      quickReplies: ['Browse Gummies', 'Track Order'],
      buttons: [{ id: 'btn_products', title: 'Browse Gummies' }],
      matchedProducts: [],
    }
  }

  if (/^(reorder|refill|buy again|repeat order)$/i.test(lower)) {
    return {
      intent: 'reorder',
      reply:
        'Great to have you back with *Protect Gummies*!\n\n' +
        `Order your fresh 30-day refill directly here:\n${STORE_BASE_URL}/shop\n\n` +
        'Or reply with the gummy name (e.g. *Glutathione*, *Vitamin C*, *Shilajit*, *Magnesium*) and I will send the direct product link right away.',
      quickReplies: ['Browse Gummies', 'Track Order', 'Talk to Team'],
      buttons: [
        { id: 'btn_products', title: 'Browse Gummies' },
        { id: 'btn_team', title: 'Talk to Team' },
      ],
      matchedProducts: [],
    }
  }

  const matched = findMatchingProducts(text, products)

  if (!text || /^(hi|hello|hey|namaste|start|menu|help|0)$/i.test(lower)) {
    return {
      intent: 'menu',
      reply:
        'Welcome to *Protect Life Sciences* (Protect Gummies)! 🌿\n\n' +
        'Pharma-grade, FSSAI-licensed, 100% vegetarian & sugar-free gummies delivered across India.\n\n' +
        'Reply with an option or topic:\n' +
        '1️⃣ *Products & Prices*\n' +
        '2️⃣ *Recommend by Goal* (Sleep, Weight, Skin, Energy, Kids)\n' +
        '3️⃣ *Track Order*\n' +
        '4️⃣ *Shipping & Offers*\n' +
        '5️⃣ *Talk to Team*',
      quickReplies: ['Products & Prices', 'Recommend for Sleep', 'Track Order', 'Shipping & Offers'],
      buttons: [
        { id: 'btn_products', title: 'Browse Gummies' },
        { id: 'btn_track', title: 'Track Order' },
        { id: 'btn_team', title: 'Talk to Team' },
      ],
      matchedProducts: [],
    }
  }

  if (lower === '3' || lower === 'btn_track' || /(track|order status|shipping status|delivery|courier|where is my order|return|cancel)/i.test(lower)) {
    return {
      intent: 'track_order',
      reply:
        '📦 *Order Tracking & Returns*\n\n' +
        `1. Sign in and open your dashboard: ${STORE_BASE_URL}/dashboard\n` +
        '2. You can view live status, courier partner, and tracking ID—or cancel / request a return directly.\n\n' +
        'Need help with a specific order? Share your *Order ID* (e.g. #8F3A21) or tap *Talk to Team* below.',
      quickReplies: ['Shipping & Offers', 'Browse Gummies', 'Talk to Team'],
      buttons: [
        { id: 'btn_products', title: 'Browse Gummies' },
        { id: 'btn_team', title: 'Talk to Team' },
      ],
      matchedProducts: [],
    }
  }

  if (lower === '4' || /(shipping|offer|discount|coupon|cod|cash on delivery|payment|razorpay|free delivery)/i.test(lower)) {
    return {
      intent: 'shipping_offers',
      reply:
        '🚚 *Shipping, Offers & Payments*\n\n' +
        '• *Free pan-India shipping* on orders ₹999+ (₹99 standard below ₹999)\n' +
        '• Try code *LAUNCH25* or *PROTECT10* at checkout (subject to active offers)\n' +
        '• Cash on Delivery / WhatsApp & Online UPI/Card checkout available.\n\n' +
        `Shop now: ${STORE_BASE_URL}/shop`,
      quickReplies: ['Browse Gummies', 'Track Order', 'Talk to Team'],
      buttons: [
        { id: 'btn_products', title: 'Browse Gummies' },
        { id: 'btn_track', title: 'Track Order' },
      ],
      matchedProducts: [],
    }
  }

  if (lower === '5' || lower === 'btn_team' || /(human|agent|support|team|contact|call|wholesale|bulk|distributor)/i.test(lower)) {
    const rawSupport = String(process.env.VITE_WHATSAPP_NUMBER || '917385060011').replace(/\D/g, '') || '917385060011'
    return {
      intent: 'human_handoff',
      reply:
        '👋 *Connect With Our Wellness Team*\n\n' +
        `Tap here to chat directly with our team on WhatsApp: https://wa.me/${rawSupport}\n` +
        'Or email us at *sales@protectgummies.com*.\n\n' +
        `For wholesale / retail partnerships: ${STORE_BASE_URL}/contact`,
      quickReplies: ['Browse Gummies', 'Shipping & Offers'],
      buttons: [{ id: 'btn_products', title: 'Browse Gummies' }],
      matchedProducts: [],
    }
  }

  if (/(certif|veg|vegetarian|sugar|gmp|fda|halal|safe|ingredients|dubai|uae)/i.test(lower)) {
    return {
      intent: 'quality',
      reply:
        '🛡️ *The Protect Standard*\n\n' +
        '• Pharma-grade nutraceuticals crafted under USA technical guidance\n' +
        '• FSSAI licensed, 100% vegetarian pectin, and zero added sugar\n' +
        '• Lab-tested purity with zero artificial colours.\n\n' +
        'Which wellness goal are you shopping for (*Sleep*, *Weight*, *Skin/Hair*, *Energy*, or *Immunity*)?',
      quickReplies: ['Sleep & Calm', 'Weight Care', 'Skin & Hair', 'Energy & Stamina'],
      buttons: [{ id: 'btn_products', title: 'Browse Gummies' }],
      matchedProducts: [],
    }
  }

  if (matched.length > 0 && !/^(1|2|btn_products)$/i.test(lower)) {
    return {
      intent: 'product_match',
      reply:
        '🌿 *Recommended Protect Gummies for You:*\n\n' +
        matched.map(formatProductLine).join('\n\n') +
        '\n\nReply *Menu* anytime to see all options or *Talk to Team* for personal guidance.',
      quickReplies: ['Shipping & Offers', 'Track Order', 'Talk to Team'],
      buttons: [
        { id: 'btn_products', title: 'All Gummies' },
        { id: 'btn_team', title: 'Talk to Team' },
      ],
      matchedProducts: matched,
    }
  }

  if (lower === '1' || lower === 'btn_products' || /(all products|browse|catalog|list|products & prices|gummies list|^price$|^prices$)/i.test(lower)) {
    const featured = products.slice(0, 5)
    return {
      intent: 'catalog',
      reply:
        'Here are our top *Protect Gummies* formulations:\n\n' +
        featured.map(formatProductLine).join('\n\n') +
        `\n\nView all formulations: ${STORE_BASE_URL}/shop`,
      quickReplies: ['Sleep & Calm', 'Weight Care', 'Skin & Hair', 'Energy & Stamina'],
      buttons: [
        { id: 'btn_sleep', title: 'Sleep & Calm' },
        { id: 'btn_weight', title: 'Weight Care' },
        { id: 'btn_team', title: 'Talk to Team' },
      ],
      matchedProducts: featured,
    }
  }

  if (lower === '2' || /(recommend|suggest|goal|best for)/i.test(lower)) {
    return {
      intent: 'goal_prompt',
      reply:
        'Tell me your daily wellness goal and I will recommend the best gummy for you:\n\n' +
        '• *Sleep & Calm* (Melatonin, Magnesium)\n' +
        '• *Weight & Gut Care* (Garcinia Cambogia, ACV)\n' +
        '• *Skin, Hair & Glow* (Biotin, Glutathione, Collagen)\n' +
        '• *Energy & Stamina* (Shilajit, Multivitamin)\n' +
        '• *Kids & Immunity* (Kids Multivitamin, Vitamin C)',
      quickReplies: ['Sleep & Calm', 'Weight Care', 'Skin & Hair', 'Energy & Stamina'],
      buttons: [
        { id: 'btn_sleep', title: 'Sleep & Calm' },
        { id: 'btn_weight', title: 'Weight Care' },
      ],
      matchedProducts: [],
    }
  }

  return {
    intent: 'fallback',
    reply:
      'Thanks for messaging *Protect Life Sciences*! 🌿\n\n' +
      'I can help you pick the right gummy (*Sleep*, *Weight*, *Skin*, *Energy*, *Kids*), check *Shipping & Offers*, or *Track Order*.\n\n' +
      `You can also explore our full catalog at ${STORE_BASE_URL}/shop or connect directly with our team.`,
    quickReplies: ['Browse Gummies', 'Recommend by Goal', 'Track Order', 'Talk to Team'],
    buttons: [
      { id: 'btn_products', title: 'Browse Gummies' },
      { id: 'btn_track', title: 'Track Order' },
      { id: 'btn_team', title: 'Talk to Team' },
    ],
    matchedProducts: [],
  }
}

module.exports = {
  findMatchingProducts,
  generateBotReply,
}
