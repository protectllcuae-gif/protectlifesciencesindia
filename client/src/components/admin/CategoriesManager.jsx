import React, { useEffect, useState } from 'react'
import { db } from '../../firebase'
import { collection, getDocs, setDoc, deleteDoc, doc, orderBy, query } from 'firebase/firestore'
import { Plus, Edit2, Trash2, ArrowUp, ArrowDown, X } from 'lucide-react'

export default function CategoriesManager() {
  const [categories, setCategories] = useState([])
  const [loading, setLoading] = useState(true)
  const [isAdding, setIsAdding] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [icon, setIcon] = useState('💊')
  const [audience, setAudience] = useState('All')

  const fetchCategories = async () => {
    setLoading(true)
    try {
      const q = query(collection(db, 'categories'), orderBy('sortOrder', 'asc'))
      const snap = await getDocs(q)
      setCategories(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    } catch (err) {
      console.error('Error loading categories:', err)
      const snap = await getDocs(collection(db, 'categories'))
      setCategories(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchCategories()
  }, [])

  const clearForm = () => {
    setName('')
    setDescription('')
    setIcon('💊')
    setAudience('All')
    setEditingId(null)
  }

  const handleEdit = (c) => {
    setEditingId(c.id)
    setName(c.name || '')
    setDescription(c.description || '')
    setIcon(c.icon || '💊')
    setAudience(c.audience || 'All')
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
      const existing = categories.find((c) => c.id === editingId)
      await setDoc(doc(db, 'categories', id), {
        name,
        description,
        icon,
        audience,
        isActive: existing?.isActive ?? true,
        sortOrder: existing?.sortOrder ?? categories.length + 1,
      })
      clearForm()
      setIsAdding(false)
      await fetchCategories()
    } catch (err) {
      setError(err?.message || 'Failed to save category.')
    } finally {
      setSaving(false)
    }
  }

  const toggleActive = async (cat) => {
    if (saving) return
    setSaving(true)
    setError('')
    try {
      await setDoc(doc(db, 'categories', cat.id), { ...cat, isActive: !cat.isActive })
      await fetchCategories()
    } catch (err) {
      setError(err?.message || 'Failed to update category.')
    } finally {
      setSaving(false)
    }
  }

  const moveOrder = async (cat, dir) => {
    if (saving) return
    const idx = categories.findIndex((c) => c.id === cat.id)
    const targetIdx = dir === 'up' ? idx - 1 : idx + 1
    const target = categories[targetIdx]
    if (!target) return
    setSaving(true)
    setError('')
    try {
      await Promise.all([
        setDoc(doc(db, 'categories', cat.id), { ...cat, sortOrder: targetIdx + 1 }),
        setDoc(doc(db, 'categories', target.id), { ...target, sortOrder: idx + 1 }),
      ])
      await fetchCategories()
    } catch (err) {
      setError(err?.message || 'Failed to reorder categories.')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (id) => {
    if (saving || !window.confirm('Delete this category?')) return
    setSaving(true)
    setError('')
    try {
      await deleteDoc(doc(db, 'categories', id))
      await fetchCategories()
    } catch (err) {
      setError(err?.message || 'Failed to delete category.')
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
          <Plus size={14} /> Add Category
        </button>
      </div>

      {isAdding && (
        <div className="admin-panel" style={{ marginBottom: '24px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <h2 className="admin-panel__title" style={{ marginBottom: 0, borderBottom: 'none', paddingBottom: 0 }}>
              {editingId ? 'Edit Category' : 'New Category'}
            </h2>
            <button type="button" onClick={() => { setIsAdding(false); clearForm() }} className="admin-btn admin-btn--ghost admin-btn--sm">
              <X size={16} />
            </button>
          </div>
          <form onSubmit={handleSubmit} className="admin-form">
            <div className="admin-form-grid-2">
              <label>Category Name *<input required placeholder="e.g. Weight Management" value={name} onChange={(e) => setName(e.target.value)} /></label>
              <label>Description<input placeholder="Short tagline" value={description} onChange={(e) => setDescription(e.target.value)} /></label>
            </div>
            <div className="admin-form-grid-2">
              <label>Icon / Emoji<input placeholder="💊" value={icon} onChange={(e) => setIcon(e.target.value)} /></label>
              <label>Audience
                <select value={audience} onChange={(e) => setAudience(e.target.value)}>
                  <option value="All">All</option>
                  <option value="Adults">Adults</option>
                  <option value="Kids">Kids</option>
                  <option value="Women">Women</option>
                  <option value="Men">Men</option>
                </select>
              </label>
            </div>
            <button type="submit" className="admin-btn admin-btn--gold" style={{ alignSelf: 'flex-start' }}>
              {editingId ? 'Save Changes' : 'Create Category'}
            </button>
          </form>
        </div>
      )}

      <div className="admin-panel">
        {loading ? (
          <div className="admin-new-empty-msg">Loading categories...</div>
        ) : categories.length === 0 ? (
          <div className="admin-new-empty-msg">No custom categories in Firestore yet. Click "Add Category" to create one.</div>
        ) : (
          <div style={{ display: 'grid', gap: '10px' }}>
            {categories.map((cat, idx) => (
              <div key={cat.id} style={{ background: '#09281d', borderRadius: '12px', padding: '14px 18px', border: '1px solid rgba(16,185,129,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <span style={{ fontSize: '24px' }}>{cat.icon || '💊'}</span>
                  <div>
                    <strong style={{ fontSize: '14px', color: '#ffffff' }}>{cat.name}</strong>
                    <span className="admin-badge admin-badge--blue" style={{ marginLeft: '10px' }}>{cat.audience || 'All'}</span>
                    <div style={{ fontSize: '12px', color: '#a0beb0', marginTop: '3px' }}>{cat.description || '—'}</div>
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <button type="button" onClick={() => toggleActive(cat)} className={`admin-badge ${cat.isActive !== false ? 'admin-badge--green' : 'admin-badge--red'}`} style={{ cursor: 'pointer', border: 'none' }}>
                    {cat.isActive !== false ? 'Active' : 'Hidden'}
                  </button>
                  <button type="button" disabled={idx === 0} onClick={() => moveOrder(cat, 'up')} className="admin-btn admin-btn--ghost admin-btn--sm" aria-label="Move up"><ArrowUp size={13} /></button>
                  <button type="button" disabled={idx === categories.length - 1} onClick={() => moveOrder(cat, 'down')} className="admin-btn admin-btn--ghost admin-btn--sm" aria-label="Move down"><ArrowDown size={13} /></button>
                  <button type="button" onClick={() => handleEdit(cat)} className="admin-btn admin-btn--ghost admin-btn--sm" aria-label="Edit"><Edit2 size={13} /></button>
                  <button type="button" onClick={() => handleDelete(cat.id)} className="admin-btn admin-btn--danger admin-btn--sm" aria-label="Delete"><Trash2 size={13} /></button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
