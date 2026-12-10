import React, { useEffect, useMemo, useState } from 'react'
import { collection, getDocs } from 'firebase/firestore'
import { Download, Printer, BookOpen, CheckCircle2, Eye, EyeOff } from 'lucide-react'
import { db } from '../../firebase'
import { seedProducts } from '../../products-catalog'
import { generateBrochurePdf } from '../../utils/brochurePdf'

export default function BrochureManager() {
  const defaultWa = (import.meta.env.VITE_WHATSAPP_NUMBER || '917385060011').replace(/\D/g, '')
  const [products, setProducts] = useState([])
  const [loading, setLoading] = useState(true)
  const [includePrices, setIncludePrices] = useState(true)
  const [selectedCategory, setSelectedCategory] = useState('All')
  const [title, setTitle] = useState('Protect Gummies')
  const [subtitle, setSubtitle] = useState('Science-Backed Nutraceutical Catalog')
  const [contactText, setContactText] = useState(`Orders & Wholesale WhatsApp: +${defaultWa}`)
  const [generating, setGenerating] = useState(false)
  const [statusMsg, setStatusMsg] = useState('')
  const [errorMsg, setErrorMsg] = useState('')

  useEffect(() => {
    let active = true
    const load = async () => {
      try {
        const snap = await getDocs(collection(db, 'products'))
        if (!active) return
        const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
        setProducts(docs.length > 0 ? docs : seedProducts.map((p) => ({ id: p.slug, ...p })))
      } catch {
        if (active) {
          setProducts(seedProducts.map((p) => ({ id: p.slug, ...p })))
        }
      } finally {
        if (active) setLoading(false)
      }
    }
    load()
    return () => {
      active = false
    }
  }, [])

  const categories = useMemo(() => {
    const unique = Array.from(new Set(products.map((p) => p.category).filter(Boolean)))
    return ['All', ...unique]
  }, [products])

  const filteredProducts = useMemo(() => {
    if (selectedCategory === 'All') return products
    return products.filter((p) => p.category === selectedCategory)
  }, [products, selectedCategory])

  const handleDownloadPdf = async () => {
    if (generating || filteredProducts.length === 0) return
    setGenerating(true)
    setStatusMsg('')
    setErrorMsg('')
    try {
      const result = await generateBrochurePdf(filteredProducts, {
        includePrices,
        title: title.trim() || 'Protect Gummies',
        subtitle: subtitle.trim() || 'Science-Backed Nutraceutical Catalog',
        contactText: contactText.trim() || `Orders & Wholesale WhatsApp: +${defaultWa}`,
      })
      setStatusMsg(
        `Downloaded ${result.filename} (${result.pageCount} pages, ${result.productCount} products)`
      )
    } catch (err) {
      setErrorMsg(err?.message || 'Could not generate PDF brochure.')
    } finally {
      setGenerating(false)
    }
  }

  return (
    <div>
      {/* Controls Card */}
      <div className="admin-panel">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '14px',
            marginBottom: '18px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <BookOpen size={22} color="#e8c872" />
            <div>
              <h2 className="admin-panel__title" style={{ margin: 0 }}>
                Salesman &amp; Retail Marketing Brochure (PDF)
              </h2>
              <p style={{ margin: '4px 0 0', fontSize: '12.5px', color: '#a0beb0' }}>
                Generate a print-ready A4 product book with photos, ingredients, benefits, and optional MRP prices for store visits.
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="admin-btn admin-btn--gold"
              onClick={handleDownloadPdf}
              disabled={generating || loading || filteredProducts.length === 0}
            >
              <Download size={15} />
              {generating ? 'Generating PDF...' : 'Download Brochure PDF'}
            </button>
            <button
              type="button"
              className="admin-btn admin-btn--ghost"
              onClick={() => window.print()}
              disabled={loading || filteredProducts.length === 0}
            >
              <Printer size={15} />
              Print View
            </button>
          </div>
        </div>

        <div className="admin-form">
          <div className="admin-form-grid-3">
            <label>
              Cover Title
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Protect Gummies"
              />
            </label>
            <label>
              Cover Subtitle
              <input
                type="text"
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                placeholder="Science-Backed Nutraceutical Catalog"
              />
            </label>
            <label>
              Category Filter
              <select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
              >
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat === 'All' ? `All Categories (${products.length})` : cat}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="admin-form-grid-2" style={{ marginTop: '12px', alignItems: 'end' }}>
            <label>
              Salesman / Distributor Contact Line (Cover &amp; Footer)
              <input
                type="text"
                value={contactText}
                onChange={(e) => setContactText(e.target.value)}
                placeholder="Orders & Wholesale WhatsApp: +91 7385060011"
              />
            </label>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', paddingBottom: '6px' }}>
              <button
                type="button"
                className={`admin-btn ${includePrices ? 'admin-btn--gold' : 'admin-btn--ghost'} admin-btn--sm`}
                onClick={() => setIncludePrices((prev) => !prev)}
                aria-pressed={includePrices}
              >
                {includePrices ? <Eye size={14} /> : <EyeOff size={14} />}
                {includePrices ? 'MRP Prices: Shown in PDF' : 'MRP Prices: Hidden in PDF'}
              </button>
            </div>
          </div>
        </div>

        {statusMsg && (
          <div
            role="status"
            style={{
              marginTop: '14px',
              padding: '10px 14px',
              borderRadius: '10px',
              background: 'rgba(16, 185, 129, 0.14)',
              border: '1px solid rgba(134, 239, 172, 0.4)',
              color: '#86efac',
              fontSize: '13px',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
            }}
          >
            <CheckCircle2 size={16} />
            <span>{statusMsg}</span>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            style={{
              marginTop: '14px',
              padding: '10px 14px',
              borderRadius: '10px',
              background: 'rgba(239, 68, 68, 0.14)',
              border: '1px solid rgba(252, 165, 165, 0.4)',
              color: '#fca5a5',
              fontSize: '13px',
            }}
          >
            {errorMsg}
          </div>
        )}
      </div>

      {/* Live Preview Grid */}
      <div className="admin-panel brochure-print-sheet">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '10px',
            marginBottom: '18px',
            borderBottom: '1px solid rgba(232, 200, 114, 0.22)',
            paddingBottom: '14px',
          }}
        >
          <div>
            <h3 style={{ margin: 0, color: '#ffffff', fontSize: '18px' }}>
              Brochure Preview ({filteredProducts.length} Products · {1 + Math.ceil(filteredProducts.length / 4)} PDF Pages)
            </h3>
            <span style={{ fontSize: '12px', color: '#a0beb0' }}>
              Includes 1 Cover Page + 4 products per A4 page
            </span>
          </div>
          <span className="admin-badge admin-badge--yellow">
            {includePrices ? 'With MRP Prices' : 'Store Presentation (No Price)'}
          </span>
        </div>

        {loading ? (
          <p style={{ color: '#a0beb0', fontSize: '13px' }}>Loading product catalog...</p>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 260px), 1fr))',
              gap: '16px',
            }}
          >
            {filteredProducts.map((product) => (
              <article
                key={product.id || product.slug}
                style={{
                  background: '#09281d',
                  border: '1px solid rgba(232, 200, 114, 0.28)',
                  borderRadius: '14px',
                  padding: '14px',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: '10px',
                }}
              >
                <div>
                  <div
                    style={{
                      width: '100%',
                      height: '160px',
                      borderRadius: '10px',
                      overflow: 'hidden',
                      background: '#f5f1e6',
                      marginBottom: '10px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {product.image_url ? (
                      <img
                        src={product.image_url}
                        alt={product.name}
                        style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                      />
                    ) : (
                      <span style={{ fontSize: '12px', color: '#8a6d1b' }}>No image</span>
                    )}
                  </div>
                  <span className="admin-badge admin-badge--green" style={{ marginBottom: '6px' }}>
                    {product.category || 'Wellness'}
                  </span>
                  <h4 style={{ margin: '6px 0 4px', color: '#ffffff', fontSize: '14px', lineHeight: 1.35 }}>
                    {product.name}
                  </h4>
                  <p style={{ margin: 0, fontSize: '12px', color: '#a0beb0', lineHeight: 1.45 }}>
                    {product.ingredients || product.short_description}
                  </p>
                </div>

                <div
                  style={{
                    borderTop: '1px solid rgba(232, 200, 114, 0.16)',
                    paddingTop: '10px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <span style={{ fontSize: '11.5px', color: 'rgba(248, 243, 230, 0.7)' }}>
                    30 Gummies
                  </span>
                  {includePrices ? (
                    <strong style={{ color: '#fde68a', fontSize: '16px' }}>
                      ₹{(Number(product.price) || 0).toLocaleString('en-IN')}
                    </strong>
                  ) : (
                    <span style={{ color: '#86efac', fontSize: '11.5px', fontWeight: 600 }}>
                      Retail Pack
                    </span>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
