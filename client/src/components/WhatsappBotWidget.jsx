import React, { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { X, Send, MessageCircle, ExternalLink, ShoppingBag, ArrowRight, Sparkles } from 'lucide-react'
import { useProducts } from '../context/ProductContext'
import { useCampaign } from '../context/CampaignContext'
import { buildClientBotResponse, buildWhatsappHandoffUrl } from '../utils/whatsappConcierge'

export default function WhatsappBotWidget({ cart = [], addToCart }) {
  const { products } = useProducts()
  const { activePhase } = useCampaign()

  const [isOpen, setIsOpen] = useState(false)
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [lastTopic, setLastTopic] = useState('')
  const [lastMatched, setLastMatched] = useState([])
  const [messages, setMessages] = useState(() => [
    {
      id: 'welcome-1',
      sender: 'bot',
      ...buildClientBotResponse('hi', { products: [], activePhase }),
    },
  ])

  const bodyRef = useRef(null)

  useEffect(() => {
    setMessages((prev) => {
      if (prev.length !== 1 || prev[0].id !== 'welcome-1') return prev
      return [{ id: 'welcome-1', sender: 'bot', ...buildClientBotResponse('hi', { products, activePhase }) }]
    })
  }, [activePhase?.id, activePhase?.hideProducts])

  useEffect(() => {
    if (!isOpen) return undefined
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setIsOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isOpen])

  useEffect(() => {
    if (bodyRef.current) {
      bodyRef.current.scrollTop = bodyRef.current.scrollHeight
    }
  }, [messages, isOpen])

  const sendQuery = async (rawText) => {
    const clean = String(rawText || '').trim()
    if (!clean || busy) return

    const userMsg = { id: `u_${Date.now()}`, sender: 'user', text: clean }
    setMessages((prev) => [...prev, userMsg])
    setInput('')
    setLastTopic(clean)
    setBusy(true)

    const localReply = buildClientBotResponse(clean, { products, activePhase })

    try {
      // Only query backend when products are unlocked and not in unit-test environment without mock
      let botPayload = localReply
      if (!activePhase?.hideProducts && typeof fetch === 'function') {
        const res = await fetch('/api/whatsapp/bot-reply', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: clean,
            catalog: products.slice(0, 15).map((p) => ({
              id: p.id || p.slug,
              slug: p.slug,
              name: p.name,
              category: p.category,
              benefits: p.benefits,
              ingredients: p.ingredients,
              price: p.price,
              image_url: p.image_url,
            })),
          }),
        }).catch(() => null)

        if (res?.ok) {
          const data = await res.json().catch(() => null)
          if (data?.reply) {
            botPayload = {
              text: String(data.reply).replace(/\*/g, ''),
              quickReplies: Array.isArray(data.quickReplies) && data.quickReplies.length > 0
                ? data.quickReplies
                : localReply.quickReplies,
              matchedProducts: Array.isArray(data.matchedProducts) && data.matchedProducts.length > 0
                ? data.matchedProducts
                : localReply.matchedProducts,
            }
          }
        }
      }

      setLastMatched(botPayload.matchedProducts || [])
      setMessages((prev) => [
        ...prev,
        {
          id: `b_${Date.now()}`,
          sender: 'bot',
          text: botPayload.text,
          quickReplies: botPayload.quickReplies || [],
          matchedProducts: botPayload.matchedProducts || [],
        },
      ])
    } finally {
      setBusy(false)
    }
  }

  const handleSubmit = (e) => {
    e.preventDefault()
    sendQuery(input)
  }

  const whatsappUrl = buildWhatsappHandoffUrl({
    topic: lastTopic,
    cart,
    matchedProducts: lastMatched,
  })

  return (
    <>
      {isOpen && (
        <section
          className="pg-wa-bot-panel"
          role="dialog"
          aria-label="Protect Wellness WhatsApp Assistant"
        >
          <header className="pg-wa-bot-header">
            <div className="pg-wa-bot-header-info">
              <div className="pg-wa-bot-avatar" aria-hidden="true">
                <Sparkles size={16} />
              </div>
              <div>
                <div className="pg-wa-bot-title">Protect Wellness Assistant</div>
                <div className="pg-wa-bot-status">Online · Instant Answers &amp; WhatsApp</div>
              </div>
            </div>
            <button
              type="button"
              className="pg-wa-bot-close"
              onClick={() => setIsOpen(false)}
              aria-label="Close WhatsApp Assistant"
            >
              <X size={18} />
            </button>
          </header>

          <div className="pg-wa-bot-body" ref={bodyRef}>
            {messages.map((msg) => (
              <div key={msg.id} className={`pg-wa-msg pg-wa-msg--${msg.sender}`}>
                <div className="pg-wa-bubble">
                  <p style={{ margin: 0, whiteSpace: 'pre-line' }}>{msg.text}</p>

                  {Array.isArray(msg.matchedProducts) && msg.matchedProducts.length > 0 && (
                    <div className="pg-wa-products">
                      {msg.matchedProducts.map((p) => (
                        <div key={p.slug || p.id} className="pg-wa-product-card">
                          {p.image_url && (
                            <img src={p.image_url} alt={p.name} className="pg-wa-product-img" />
                          )}
                          <div className="pg-wa-product-meta">
                            <div className="pg-wa-product-name">{p.name}</div>
                            <div className="pg-wa-product-price">
                              {activePhase?.hidePrices
                                ? 'Price Reveals Dec 20'
                                : `₹${Number(p.price || 0).toLocaleString('en-IN')}`}
                            </div>
                            <div className="pg-wa-product-actions">
                              <Link
                                to={`/product/${p.slug}`}
                                className="pg-wa-product-link"
                                onClick={() => setIsOpen(false)}
                              >
                                View <ArrowRight size={11} />
                              </Link>
                              {activePhase?.allowPurchase && typeof addToCart === 'function' && (
                                <button
                                  type="button"
                                  className="pg-wa-product-add"
                                  onClick={() => addToCart(p)}
                                >
                                  <ShoppingBag size={11} /> Add
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {msg.sender === 'bot' && Array.isArray(msg.quickReplies) && msg.quickReplies.length > 0 && (
                  <div className="pg-wa-chips">
                    {msg.quickReplies.map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        className="pg-wa-chip"
                        onClick={() => sendQuery(chip)}
                        disabled={busy}
                      >
                        {chip}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="pg-wa-bot-footer">
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="pg-wa-handoff-btn"
            >
              <MessageCircle size={15} />
              <span>Continue on WhatsApp</span>
              <ExternalLink size={12} />
            </a>

            <form className="pg-wa-input-row" onSubmit={handleSubmit}>
              <input
                type="text"
                placeholder="Ask about gummies, sleep, price, or orders..."
                value={input}
                onChange={(e) => setInput(e.target.value)}
                aria-label="Ask Protect Wellness Assistant"
                disabled={busy}
              />
              <button
                type="submit"
                className="pg-wa-send-btn"
                aria-label="Send message"
                disabled={busy || !input.trim()}
              >
                <Send size={15} />
              </button>
            </form>
          </div>
        </section>
      )}

      <button
        type="button"
        className="whatsapp-float-btn"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-label={isOpen ? 'Close WhatsApp Assistant' : 'Chat with Protect Wellness Assistant'}
        aria-expanded={isOpen}
      >
        {isOpen ? (
          <X size={24} />
        ) : (
          <svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
            <path d="M12.031 2c-5.516 0-9.969 4.453-9.969 9.969 0 1.766.469 3.484 1.344 5l-1.406 5.156 5.281-1.391c1.469.797 3.125 1.219 4.75 1.219 5.516 0 9.969-4.453 9.969-9.969S17.547 2 12.031 2zm5.844 14.125c-.25.703-1.422 1.344-1.969 1.422-.516.078-1.156.109-1.859-.109-.422-.141-.969-.312-1.672-.625-2.969-1.297-4.906-4.297-5.047-4.484-.141-.203-1.203-1.594-1.203-3.047s.75-2.156 1.031-2.469c.281-.312.609-.391.812-.391s.406 0 .578.016c.188.016.438-.078.688.531.25.609.859 2.094.938 2.25.078.156.125.344.031.547-.094.203-.141.328-.281.5-.141.172-.297.391-.422.516-.141.141-.281.297-.125.578.156.281.703 1.156 1.516 1.875.953.844 1.766 1.109 2.047 1.25.281.141.438.109.594-.062.156-.172.688-.797.875-1.078.188-.281.375-.234.625-.141.25.094 1.594.75 1.875.891.281.141.469.203.531.312.062.109.062.641-.188 1.344z" />
          </svg>
        )}
      </button>
    </>
  )
}
