import React, { useEffect, useState } from 'react'
import { db } from '../../firebase'
import { collection, getDocs, setDoc, deleteDoc, doc, orderBy, query } from 'firebase/firestore'
import { Plus, Edit2, Trash2, ArrowUp, ArrowDown, X } from 'lucide-react'

export default function BrandsManager() {
  const [brands, setBrands] = useState([])
  const [loading, setLoading] = useState(true)
  const [isAdding, setIsAdding] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [name, setName] = useState('')
  const [sub, setSub] = useState('')
  const [emoji, setEmoji] = useState('✨')
  const [accent, setAccent] = useState('#10B981')

  const fetchBrands = async () => {
    setLoading(true)
    try {
      const q = query(collection(db, 'brands'), orderBy('sortOrder', 'asc'))
      const snap = await getDocs(q)
      setBrands(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    } catch (err) {
      console.error('Error loading brands:', err)
      const snap = await getDocs(collection(db, 'brands'))
      setBrands(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchBrands()
  }, [])

  const clearForm = () => {
    setName('')
    setSub('')
    setEmoji('✨')
    setAccent('#10B981')
    setEditingId(null)
  }

  const handleEdit = (b) => {
    setEditingId(b.id)
    setName(b.name || '')
    setSub(b.sub || '')
    setEmoji(b.emoji || '✨')
    setAccent(b.accent || '#10B981')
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
      const id = editingId || name.toLowerCase().replace(/[^a-z0-9]+/g, '-')
      const existing = brands.find((b) => b.id === editingId)
      await setDoc(doc(db, 'brands', id), {
        name: name.toUpperCase(),
        sub,
        emoji,
        accent,
        isActive: existing?.isActive ?? true,
        sortOrder: existing?.sortOrder ?? brands.length + 1,
      })
      clearForm()
      setIsAdding(false)
      await fetchBrands()
    } catch (err) {
      setError(err?.message || 'Failed to save brand.')
    } finally {
      setSaving(false)
    }
  }

  const toggleActive = async (b) => {
    if (saving) return
    setSaving(true)
    setError('')
    try {
      await setDoc(doc(db, 'brands', b.id), { ...b, isActive: !b.isActive })
      await fetchBrands()
    } catch (err) {
      setError(err?.message || 'Failed to update brand.')
    } finally {
      setSaving(false)
    }
  }

  const moveOrder = async (b, dir) => {
    if (saving) return
    const idx = brands.findIndex((x) => x.id === b.id)
    const targetIdx = dir === 'up' ? idx - 1 : idx + 1
    const target = brands[targetIdx]
    if (!target) return
    setSaving(true)
    setError('')
    try {
      await Promise.all([
        setDoc(doc(db, 'brands', b.id), { ...b, sortOrder: targetIdx + 1 }),
        setDoc(doc(db, 'brands', target.id), { ...target, sortOrder: idx + 1 }),
      ])
      await fetchBrands()
    } catch (err) {
      setError(err?.message || 'Failed to reorder brands.')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (id) => {
    if (saving || !window.confirm('Delete this brand?')) return
    setSaving(true)
    setError('')
    try {
      await deleteDoc(doc(db, 'brands', id))
      await fetchBrands()
    } catch (err) {
      setError(err?.message || 'Failed to delete brand.')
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
          <Plus size={14} /> Add Brand
        </button>
      </div>

      {isAdding && (
        <div className="admin-panel" style={{ marginBottom: '24px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <h2 className="admin-panel__title" style={{ marginBottom: 0, borderBottom: 'none', paddingBottom: 0 }}>
              {editingId ? 'Edit Brand' : 'New Brand'}
            </h2>
            <button type="button" onClick={() => { setIsAdding(false); clearForm() }} className="admin-btn admin-btn--ghost admin-btn--sm">
              <X size={16} />
            </button>
          </div>
          <form onSubmit={handleSubmit} className="admin-form">
            <div className="admin-form-grid-2">
              <label>Brand Name *<input required placeholder="e.g. PROTECT GUMMIES" value={name} onChange={(e) => setName(e.target.value)} /></label>
              <label>Subtitle / Tagline<input placeholder="Dubai Formulated Nutraceuticals" value={sub} onChange={(e) => setSub(e.target.value)} /></label>
            </div>
            <div className="admin-form-grid-2">
              <label>Emoji<input placeholder="✨" value={emoji} onChange={(e) => setEmoji(e.target.value)} /></label>
              <label>Accent Color<input type="color" value={accent} onChange={(e) => setAccent(e.target.value)} style={{ height: '42px', padding: '4px' }} /></label>
            </div>
            <button type="submit" className="admin-btn admin-btn--gold" style={{ alignSelf: 'flex-start' }}>
              {editingId ? 'Save Changes' : 'Create Brand'}
            </button>
          </form>
        </div>
      )}

      <div className="admin-panel">
        {loading ? (
          <div className="admin-new-empty-msg">Loading brands...</div>
        ) : brands.length === 0 ? (
          <div className="admin-new-empty-msg">No brands added yet. Click "Add Brand" to create one.</div>
        ) : (
          <div style={{ display: 'grid', gap: '10px' }}>
            {brands.map((b, idx) => (
              <div key={b.id} style={{ background: '#09281d', borderRadius: '12px', padding: '14px 18px', border: '1px solid rgba(16,185,129,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <span style={{ fontSize: '22px', padding: '6px 10px', borderRadius: '8px', background: 'rgba(232,200,114,0.12)' }}>{b.emoji || '✨'}</span>
                  <div>
                    <strong style={{ fontSize: '14px', color: '#e8c872' }}>{b.name}</strong>
                    <div style={{ fontSize: '12px', color: '#a0beb0', marginTop: '2px' }}>{b.sub || '—'}</div>
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <button type="button" onClick={() => toggleActive(b)} className={`admin-badge ${b.isActive !== false ? 'admin-badge--green' : 'admin-badge--red'}`} style={{ cursor: 'pointer', border: 'none' }}>
                    {b.isActive !== false ? 'Active' : 'Hidden'}
                  </button>
                  <button type="button" disabled={idx === 0} onClick={() => moveOrder(b, 'up')} className="admin-btn admin-btn--ghost admin-btn--sm" aria-label="Move up"><ArrowUp size={13} /></button>
                  <button type="button" disabled={idx === brands.length - 1} onClick={() => moveOrder(b, 'down')} className="admin-btn admin-btn--ghost admin-btn--sm" aria-label="Move down"><ArrowDown size={13} /></button>
                  <button type="button" onClick={() => handleEdit(b)} className="admin-btn admin-btn--ghost admin-btn--sm" aria-label="Edit"><Edit2 size={13} /></button>
                  <button type="button" onClick={() => handleDelete(b.id)} className="admin-btn admin-btn--danger admin-btn--sm" aria-label="Delete"><Trash2 size={13} /></button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
