import React, { useEffect, useState } from 'react'
import { db } from '../../firebase'
import { collection, getDocs, setDoc, deleteDoc, doc, orderBy, query } from 'firebase/firestore'
import { Plus, Edit2, Trash2, ArrowUp, ArrowDown, X } from 'lucide-react'

export default function HeroSlidesManager() {
  const [slides, setSlides] = useState([])
  const [loading, setLoading] = useState(true)
  const [isAdding, setIsAdding] = useState(false)
  const [editingId, setEditingId] = useState(null)

  const [title, setTitle] = useState('')
  const [subtitle, setSubtitle] = useState('')
  const [description, setDescription] = useState('')
  const [imageUrl, setImageUrl] = useState('/images/hero-luxury-desktop.jpg')
  const [buttonText, setButtonText] = useState('SHOP NOW')
  const [buttonLink, setButtonLink] = useState('/shop')

  const fetchSlides = async () => {
    setLoading(true)
    try {
      const q = query(collection(db, 'heroSlides'), orderBy('sortOrder', 'asc'))
      const snap = await getDocs(q)
      setSlides(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    } catch (err) {
      console.error('Error loading hero slides:', err)
      const snap = await getDocs(collection(db, 'heroSlides'))
      setSlides(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchSlides()
  }, [])

  const clearForm = () => {
    setTitle('')
    setSubtitle('')
    setDescription('')
    setImageUrl('/images/hero-luxury-desktop.jpg')
    setButtonText('SHOP NOW')
    setButtonLink('/shop')
    setEditingId(null)
  }

  const handleEdit = (s) => {
    setEditingId(s.id)
    setTitle(s.title || '')
    setSubtitle(s.subtitle || '')
    setDescription(s.description || '')
    setImageUrl(s.imageUrl || '/images/hero-luxury-desktop.jpg')
    setButtonText(s.buttonText || 'SHOP NOW')
    setButtonLink(s.buttonLink || '/shop')
    setIsAdding(true)
  }

  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (saving) return
    setSaving(true)
    setError('')
    try {
      const id = editingId || `slide-${Math.random().toString(36).slice(2, 8)}`
      const existing = slides.find((s) => s.id === editingId)
      await setDoc(doc(db, 'heroSlides', id), {
        title,
        subtitle,
        description,
        imageUrl,
        buttonText,
        buttonLink,
        isActive: existing?.isActive ?? true,
        sortOrder: existing?.sortOrder ?? slides.length + 1,
      })
      clearForm()
      setIsAdding(false)
      await fetchSlides()
    } catch (err) {
      setError(err?.message || 'Failed to save hero slide.')
    } finally {
      setSaving(false)
    }
  }

  const toggleActive = async (s) => {
    if (saving) return
    setSaving(true)
    setError('')
    try {
      await setDoc(doc(db, 'heroSlides', s.id), { ...s, isActive: !s.isActive })
      await fetchSlides()
    } catch (err) {
      setError(err?.message || 'Failed to update slide status.')
    } finally {
      setSaving(false)
    }
  }

  const moveOrder = async (s, dir) => {
    if (saving) return
    const idx = slides.findIndex((x) => x.id === s.id)
    const targetIdx = dir === 'up' ? idx - 1 : idx + 1
    const target = slides[targetIdx]
    if (!target) return
    setSaving(true)
    setError('')
    try {
      await Promise.all([
        setDoc(doc(db, 'heroSlides', s.id), { ...s, sortOrder: targetIdx + 1 }),
        setDoc(doc(db, 'heroSlides', target.id), { ...target, sortOrder: idx + 1 }),
      ])
      await fetchSlides()
    } catch (err) {
      setError(err?.message || 'Failed to reorder slides.')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (id) => {
    if (saving || !window.confirm('Delete this hero slide?')) return
    setSaving(true)
    setError('')
    try {
      await deleteDoc(doc(db, 'heroSlides', id))
      await fetchSlides()
    } catch (err) {
      setError(err?.message || 'Failed to delete slide.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div>
      {error && (
        <div role="alert" style={{ background: 'rgba(220,38,38,0.14)', border: '1px solid rgba(220,38,38,0.35)', color: '#fca5a5', padding: '12px 16px', borderRadius: '10px', marginBottom: '16px', fontSize: '13px' }}>
          {error}
        </div>
      )}
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '20px' }}>
        <button
          type="button"
          className="admin-btn admin-btn--gold"
          onClick={() => { clearForm(); setIsAdding(true) }}
        >
          <Plus size={14} /> Add Hero Slide
        </button>
      </div>

      {isAdding && (
        <div className="admin-panel" style={{ marginBottom: '24px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <h2 className="admin-panel__title" style={{ marginBottom: 0, borderBottom: 'none', paddingBottom: 0 }}>
              {editingId ? 'Edit Hero Slide' : 'New Hero Slide'}
            </h2>
            <button type="button" onClick={() => { setIsAdding(false); clearForm() }} className="admin-btn admin-btn--ghost admin-btn--sm">
              <X size={16} />
            </button>
          </div>
          <form onSubmit={handleSubmit} className="admin-form">
            <div className="admin-form-grid-2">
              <label>Headline Title *<input required placeholder="Protecting Wellness Through Quality Gummies" value={title} onChange={(e) => setTitle(e.target.value)} /></label>
              <label>Subtitle / Eyebrow<input placeholder="United Arab Emirates · Dubai" value={subtitle} onChange={(e) => setSubtitle(e.target.value)} /></label>
            </div>
            <label>Description<input placeholder="Banner supporting copy" value={description} onChange={(e) => setDescription(e.target.value)} /></label>
            <div className="admin-form-grid-3">
              <label>Image URL<input placeholder="/images/hero-luxury-desktop.jpg" value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} /></label>
              <label>Button Text<input placeholder="SHOP NOW" value={buttonText} onChange={(e) => setButtonText(e.target.value)} /></label>
              <label>Button Link<input placeholder="/shop" value={buttonLink} onChange={(e) => setButtonLink(e.target.value)} /></label>
            </div>
            <button type="submit" className="admin-btn admin-btn--gold" style={{ alignSelf: 'flex-start' }}>
              {editingId ? 'Save Slide' : 'Create Slide'}
            </button>
          </form>
        </div>
      )}

      <div className="admin-panel">
        {loading ? (
          <div className="admin-new-empty-msg">Loading hero slides...</div>
        ) : slides.length === 0 ? (
          <div className="admin-new-empty-msg">No hero slides configured yet. Click "Add Hero Slide" to create one.</div>
        ) : (
          <div style={{ display: 'grid', gap: '10px' }}>
            {slides.map((s, idx) => (
              <div key={s.id} style={{ background: '#09281d', borderRadius: '12px', padding: '14px 18px', border: '1px solid rgba(16,185,129,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
                <div>
                  <strong style={{ fontSize: '14px', color: '#ffffff' }}>{s.title}</strong>
                  {s.subtitle && <span style={{ marginLeft: '8px', fontSize: '11px', color: '#e8c872', fontWeight: 700 }}>{s.subtitle}</span>}
                  <div style={{ fontSize: '12px', color: '#a0beb0', marginTop: '3px' }}>{s.description || s.buttonLink}</div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <button type="button" onClick={() => toggleActive(s)} className={`admin-badge ${s.isActive !== false ? 'admin-badge--green' : 'admin-badge--red'}`} style={{ cursor: 'pointer', border: 'none' }}>
                    {s.isActive !== false ? 'Active' : 'Hidden'}
                  </button>
                  <button type="button" disabled={idx === 0} onClick={() => moveOrder(s, 'up')} className="admin-btn admin-btn--ghost admin-btn--sm" aria-label="Move up"><ArrowUp size={13} /></button>
                  <button type="button" disabled={idx === slides.length - 1} onClick={() => moveOrder(s, 'down')} className="admin-btn admin-btn--ghost admin-btn--sm" aria-label="Move down"><ArrowDown size={13} /></button>
                  <button type="button" onClick={() => handleEdit(s)} className="admin-btn admin-btn--ghost admin-btn--sm" aria-label="Edit"><Edit2 size={13} /></button>
                  <button type="button" onClick={() => handleDelete(s.id)} className="admin-btn admin-btn--danger admin-btn--sm" aria-label="Delete"><Trash2 size={13} /></button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
