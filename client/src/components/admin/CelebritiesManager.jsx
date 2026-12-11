import React, { useEffect, useState } from 'react'
import { db } from '../../firebase'
import { collection, getDocs, setDoc, deleteDoc, doc, orderBy, query } from 'firebase/firestore'
import { Plus, Edit2, Trash2, ArrowUp, ArrowDown, X } from 'lucide-react'
import { useProducts } from '../../context/ProductContext'

export default function CelebritiesManager() {
  const { products } = useProducts()
  const [celebrities, setCelebrities] = useState([])
  const [loading, setLoading] = useState(true)
  const [isAdding, setIsAdding] = useState(false)
  const [editingId, setEditingId] = useState(null)

  const [celebName, setCelebName] = useState('')
  const [celebTitle, setCelebTitle] = useState('')
  const [celebImage, setCelebImage] = useState('')
  const [productId, setProductId] = useState('')
  const [tagline, setTagline] = useState('')

  const fetchCelebrities = async () => {
    setLoading(true)
    try {
      const q = query(collection(db, 'celebrities'), orderBy('sortOrder', 'asc'))
      const snap = await getDocs(q)
      setCelebrities(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    } catch (err) {
      console.error('Error loading celebrities:', err)
      const snap = await getDocs(collection(db, 'celebrities'))
      setCelebrities(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchCelebrities()
  }, [])

  const clearForm = () => {
    setCelebName('')
    setCelebTitle('')
    setCelebImage('')
    setProductId(products[0]?.slug || '')
    setTagline('')
    setEditingId(null)
  }

  const handleEdit = (c) => {
    setEditingId(c.id)
    setCelebName(c.celebName || '')
    setCelebTitle(c.celebTitle || '')
    setCelebImage(c.celebImage || '')
    setProductId(c.productId || '')
    setTagline(c.tagline || '')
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
      const id = editingId || `celeb-${Math.floor(10000 + Math.random() * 90000)}`
      const existing = celebrities.find((c) => c.id === editingId)
      await setDoc(doc(db, 'celebrities', id), {
        celebName,
        celebTitle,
        celebImage,
        productId,
        tagline,
        isActive: existing?.isActive ?? true,
        sortOrder: existing?.sortOrder ?? celebrities.length + 1,
      })
      clearForm()
      setIsAdding(false)
      await fetchCelebrities()
    } catch (err) {
      setError(err?.message || 'Failed to save endorsement.')
    } finally {
      setSaving(false)
    }
  }

  const toggleActive = async (c) => {
    if (saving) return
    setSaving(true)
    setError('')
    try {
      await setDoc(doc(db, 'celebrities', c.id), { ...c, isActive: !c.isActive })
      await fetchCelebrities()
    } catch (err) {
      setError(err?.message || 'Failed to update endorsement.')
    } finally {
      setSaving(false)
    }
  }

  const moveOrder = async (c, dir) => {
    if (saving) return
    const idx = celebrities.findIndex((x) => x.id === c.id)
    const targetIdx = dir === 'up' ? idx - 1 : idx + 1
    const target = celebrities[targetIdx]
    if (!target) return
    setSaving(true)
    setError('')
    try {
      await Promise.all([
        setDoc(doc(db, 'celebrities', c.id), { ...c, sortOrder: targetIdx + 1 }),
        setDoc(doc(db, 'celebrities', target.id), { ...target, sortOrder: idx + 1 }),
      ])
      await fetchCelebrities()
    } catch (err) {
      setError(err?.message || 'Failed to reorder endorsements.')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (id) => {
    if (saving || !window.confirm('Delete this celebrity endorsement?')) return
    setSaving(true)
    setError('')
    try {
      await deleteDoc(doc(db, 'celebrities', id))
      await fetchCelebrities()
    } catch (err) {
      setError(err?.message || 'Failed to delete endorsement.')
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
          <Plus size={14} /> Add Endorsement
        </button>
      </div>

      {isAdding && (
        <div className="admin-panel" style={{ marginBottom: '24px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <h2 className="admin-panel__title" style={{ marginBottom: 0, borderBottom: 'none', paddingBottom: 0 }}>
              {editingId ? 'Edit Endorsement' : 'New Endorsement'}
            </h2>
            <button type="button" onClick={() => { setIsAdding(false); clearForm() }} className="admin-btn admin-btn--ghost admin-btn--sm">
              <X size={16} />
            </button>
          </div>
          <form onSubmit={handleSubmit} className="admin-form">
            <div className="admin-form-grid-2">
              <label>Name *<input required placeholder="e.g. Dr. Aisha Khan" value={celebName} onChange={(e) => setCelebName(e.target.value)} /></label>
              <label>Title *<input required placeholder="e.g. Wellness Coach" value={celebTitle} onChange={(e) => setCelebTitle(e.target.value)} /></label>
            </div>
            <div className="admin-form-grid-2">
              <label>Photo URL<input placeholder="https://..." value={celebImage} onChange={(e) => setCelebImage(e.target.value)} /></label>
              <label>Linked Product
                <select value={productId} onChange={(e) => setProductId(e.target.value)}>
                  <option value="">Select Linked Product</option>
                  {products.map((p) => (
                    <option key={p.id || p.slug} value={p.slug}>{p.name}</option>
                  ))}
                </select>
              </label>
            </div>
            <label>Quote / Tagline *<input required placeholder="Why they love Protect Gummies..." value={tagline} onChange={(e) => setTagline(e.target.value)} /></label>
            <button type="submit" className="admin-btn admin-btn--gold" style={{ alignSelf: 'flex-start' }}>
              {editingId ? 'Save Endorsement' : 'Add Endorsement'}
            </button>
          </form>
        </div>
      )}

      <div className="admin-panel">
        {loading ? (
          <div className="admin-new-empty-msg">Loading endorsements...</div>
        ) : celebrities.length === 0 ? (
          <div className="admin-new-empty-msg">No celebrity endorsements added yet. Click "Add Endorsement" to create one.</div>
        ) : (
          <div style={{ display: 'grid', gap: '10px' }}>
            {celebrities.map((c, idx) => (
              <div key={c.id} style={{ background: '#09281d', borderRadius: '12px', padding: '14px 18px', border: '1px solid rgba(16,185,129,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  {c.celebImage && (
                    <img src={c.celebImage} alt={c.celebName} style={{ width: '44px', height: '44px', borderRadius: '50%', objectFit: 'cover', border: '1px solid #e8c872' }} />
                  )}
                  <div>
                    <strong style={{ fontSize: '14px', color: '#ffffff' }}>{c.celebName}</strong>
                    <span style={{ marginLeft: '8px', fontSize: '11px', color: '#e8c872' }}>{c.celebTitle}</span>
                    <div style={{ fontSize: '12px', color: '#a0beb0', marginTop: '3px' }}>"{c.tagline}"</div>
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <button type="button" onClick={() => toggleActive(c)} className={`admin-badge ${c.isActive !== false ? 'admin-badge--green' : 'admin-badge--red'}`} style={{ cursor: 'pointer', border: 'none' }}>
                    {c.isActive !== false ? 'Active' : 'Hidden'}
                  </button>
                  <button type="button" disabled={idx === 0} onClick={() => moveOrder(c, 'up')} className="admin-btn admin-btn--ghost admin-btn--sm" aria-label="Move up"><ArrowUp size={13} /></button>
                  <button type="button" disabled={idx === celebrities.length - 1} onClick={() => moveOrder(c, 'down')} className="admin-btn admin-btn--ghost admin-btn--sm" aria-label="Move down"><ArrowDown size={13} /></button>
                  <button type="button" onClick={() => handleEdit(c)} className="admin-btn admin-btn--ghost admin-btn--sm" aria-label="Edit"><Edit2 size={13} /></button>
                  <button type="button" onClick={() => handleDelete(c.id)} className="admin-btn admin-btn--danger admin-btn--sm" aria-label="Delete"><Trash2 size={13} /></button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
