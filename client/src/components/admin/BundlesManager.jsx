import React, { useEffect, useState } from 'react'
import { db } from '../../firebase'
import { collection, deleteDoc, doc, getDocs, serverTimestamp, setDoc } from 'firebase/firestore'
import { Plus, Edit2, Trash2, RefreshCw, X, Package } from 'lucide-react'
import { seedBundles } from '../../bundles-catalog'
import { seedProducts } from '../../products-catalog'
import { useProducts } from '../../context/ProductContext'

const EMPTY_FORM = {
  title: '',
  slug: '',
  badge: 'Curated Stack',
  description: '',
  image_url: '/images/banners/hero-product-collection.jpg',
  product_slugs: [],
  price: '',
  sort_order: 1,
  is_active: true,
}

const BANNER_PRESETS = [
  { label: 'Collection Group (Multivitamin, Vit C, Shilajit, Glutathione)', url: '/images/banners/hero-product-collection.jpg' },
  { label: 'Skin & Beauty Group (Glutathione + Collagen)', url: '/images/banners/hero-skin-beauty.jpg' },
  { label: 'Vitality & Sleep Group (Magnesium, Shilajit, Melatonin)', url: '/images/banners/hero-stamina-sleep.jpg' },
  { label: 'Immunity & Wellness Group', url: '/images/banners/hero-immunity-wellness.jpg' },
]

export default function BundlesManager() {
  const { refreshCatalog } = useProducts()
  const [bundles, setBundles] = useState([])
  const [catalogProducts, setCatalogProducts] = useState([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [editId, setEditId] = useState(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [saving, setSaving] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  const fetchData = async () => {
    setLoading(true)
    setError('')
    try {
      const [bundlesSnap, productsSnap] = await Promise.all([
        getDocs(collection(db, 'bundles')),
        getDocs(collection(db, 'products')),
      ])
      const bundleRows = bundlesSnap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (Number(a.sort_order) || 99) - (Number(b.sort_order) || 99))
      const productRows =
        productsSnap.docs.length > 0
          ? productsSnap.docs.map((d) => ({ id: d.id, ...d.data() }))
          : seedProducts
      setBundles(bundleRows)
      setCatalogProducts(productRows)
    } catch (err) {
      setError(err?.message || 'Failed to load bundles from Firestore.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchData()
  }, [])

  const resetForm = () => {
    setForm({ ...EMPTY_FORM, sort_order: bundles.length + 1 })
    setEditId(null)
  }

  const toggleProductSlug = (slug) => {
    setForm((prev) => {
      const current = Array.isArray(prev.product_slugs) ? prev.product_slugs : []
      const exists = current.includes(slug)
      return {
        ...prev,
        product_slugs: exists ? current.filter((s) => s !== slug) : [...current, slug],
      }
    })
  }

  const handleEdit = (bundle) => {
    setForm({
      ...EMPTY_FORM,
      ...bundle,
      price: bundle.price ? String(bundle.price) : '',
      product_slugs: Array.isArray(bundle.product_slugs) ? bundle.product_slugs : [],
      is_active: bundle.is_active !== false,
    })
    setEditId(bundle.id)
    setShowForm(true)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const handleSave = async (e) => {
    e.preventDefault()
    if (saving) return
    const cleanTitle = form.title.trim()
    const cleanSlug =
      form.slug.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-') ||
      cleanTitle.toLowerCase().replace(/[^a-z0-9-]+/g, '-')

    if (!cleanTitle || !cleanSlug) {
      setError('Bundle title and slug are required.')
      return
    }
    if (!Array.isArray(form.product_slugs) || form.product_slugs.length < 2) {
      setError('Please select at least 2 products to include in this bundle.')
      return
    }

    setSaving(true)
    setError('')
    setNotice('')
    try {
      const targetId = editId || cleanSlug
      const payload = {
        title: cleanTitle,
        slug: cleanSlug,
        badge: form.badge.trim() || 'Curated Stack',
        description: form.description.trim(),
        image_url: form.image_url.trim() || '/images/banners/hero-product-collection.jpg',
        product_slugs: form.product_slugs,
        price: form.price ? Number(form.price) : null,
        sort_order: Number(form.sort_order) || 1,
        is_active: form.is_active !== false,
        updatedAt: serverTimestamp(),
      }
      await setDoc(doc(db, 'bundles', targetId), payload, { merge: true })
      await setDoc(doc(db, 'metadata', 'catalog'), { lastUpdated: Date.now() }, { merge: true })
      await refreshCatalog?.()
      await fetchData()
      setShowForm(false)
      resetForm()
      setNotice(`Saved bundle "${cleanTitle}" to Firebase DB.`)
    } catch (err) {
      setError(err?.message || 'Failed to save bundle to Firestore.')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this bundle from Firestore?')) return
    setError('')
    try {
      await deleteDoc(doc(db, 'bundles', id))
      await setDoc(doc(db, 'metadata', 'catalog'), { lastUpdated: Date.now() }, { merge: true })
      await refreshCatalog?.()
      await fetchData()
    } catch (err) {
      setError(err?.message || 'Failed to delete bundle.')
    }
  }

  const handleSyncDefaultBundles = async () => {
    if (syncing) return
    setSyncing(true)
    setError('')
    setNotice('')
    try {
      for (const item of seedBundles) {
        await setDoc(
          doc(db, 'bundles', item.slug),
          { ...item, updatedAt: serverTimestamp() },
          { merge: true }
        )
      }
      await setDoc(doc(db, 'metadata', 'catalog'), { lastUpdated: Date.now() }, { merge: true })
      await refreshCatalog?.()
      await fetchData()
      setNotice(`Synced ${seedBundles.length} curated wellness bundles to Firebase Firestore.`)
    } catch (err) {
      setError(err?.message || 'Failed to sync bundles to Firebase Firestore.')
    } finally {
      setSyncing(false)
    }
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', flexWrap: 'wrap', marginBottom: '24px' }}>
        <button
          type="button"
          className="admin-new-btn admin-new-btn--ghost"
          onClick={handleSyncDefaultBundles}
          disabled={syncing}
        >
          <RefreshCw size={15} />
          {syncing ? 'Syncing Bundles...' : 'Sync Default Bundles to DB'}
        </button>
        <button
          type="button"
          className="admin-new-btn admin-new-btn--gold"
          onClick={() => {
            if (showForm) {
              setShowForm(false)
              resetForm()
            } else {
              resetForm()
              setShowForm(true)
            }
          }}
        >
          {showForm ? <X size={16} /> : <Plus size={16} />}
          {showForm ? 'Cancel' : 'Add New Bundle'}
        </button>
      </div>

      {notice && (
        <div
          style={{
            background: 'rgba(16, 185, 129, 0.14)',
            border: '1px solid rgba(16, 185, 129, 0.35)',
            color: '#6ee7b7',
            padding: '12px 16px',
            borderRadius: '10px',
            marginBottom: '18px',
            fontSize: '13px',
          }}
        >
          {notice}
        </div>
      )}

      {error && (
        <div
          role="alert"
          style={{
            background: 'rgba(220, 38, 38, 0.14)',
            border: '1px solid rgba(220, 38, 38, 0.35)',
            color: '#fca5a5',
            padding: '12px 16px',
            borderRadius: '10px',
            marginBottom: '18px',
            fontSize: '13px',
          }}
        >
          {error}
        </div>
      )}

      {showForm && (
        <form onSubmit={handleSave} className="admin-new-card" style={{ marginBottom: '28px', padding: '24px' }}>
          <h3 style={{ margin: '0 0 18px', color: '#fff', fontSize: '18px' }}>
            {editId ? 'Edit Wellness Bundle' : 'Create Wellness Bundle'}
          </h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px' }}>
            <label className="admin-new-field">
              <span>Bundle Title *</span>
              <input
                required
                value={form.title}
                onChange={(e) => {
                  const title = e.target.value
                  setForm((prev) => ({
                    ...prev,
                    title,
                    slug: editId ? prev.slug : title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
                  }))
                }}
                placeholder="e.g. Daily Essentials Stack"
              />
            </label>
            <label className="admin-new-field">
              <span>URL Slug *</span>
              <input
                required
                value={form.slug}
                onChange={(e) => setForm((prev) => ({ ...prev, slug: e.target.value }))}
                placeholder="e.g. daily-essentials"
              />
            </label>
            <label className="admin-new-field">
              <span>Badge Label</span>
              <input
                value={form.badge}
                onChange={(e) => setForm((prev) => ({ ...prev, badge: e.target.value }))}
                placeholder="Popular Routine"
              />
            </label>
            <label className="admin-new-field">
              <span>Optional Override Price (₹)</span>
              <input
                type="number"
                min="0"
                value={form.price}
                onChange={(e) => setForm((prev) => ({ ...prev, price: e.target.value }))}
                placeholder="Auto-sum of products"
              />
            </label>
          </div>

          <div style={{ marginTop: '14px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '14px' }}>
            <label className="admin-new-field">
              <span>Bundle Banner Image URL *</span>
              <input
                required
                value={form.image_url}
                onChange={(e) => setForm((prev) => ({ ...prev, image_url: e.target.value }))}
              />
            </label>
            <label className="admin-new-field">
              <span>Quick Banner Preset</span>
              <select
                value=""
                onChange={(e) => {
                  if (e.target.value) setForm((prev) => ({ ...prev, image_url: e.target.value }))
                }}
              >
                <option value="">Choose a preset image...</option>
                {BANNER_PRESETS.map((preset) => (
                  <option key={preset.url} value={preset.url}>
                    {preset.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="admin-new-field" style={{ marginTop: '14px' }}>
            <span>Bundle Description</span>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
              placeholder="Explain what this gummy stack targets and how the items work together."
            />
          </label>

          <div style={{ marginTop: '18px' }}>
            <div style={{ fontSize: '12px', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'rgba(255,255,255,0.68)', marginBottom: '10px' }}>
              Select Included Products ({form.product_slugs.length} selected)
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '8px' }}>
              {catalogProducts.map((p) => {
                const slugKey = p.slug || p.id
                const checked = form.product_slugs.includes(slugKey)
                return (
                  <label
                    key={slugKey}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '10px',
                      padding: '10px 12px',
                      borderRadius: '10px',
                      border: checked ? '1px solid rgba(232,200,114,0.6)' : '1px solid rgba(255,255,255,0.12)',
                      background: checked ? 'rgba(232,200,114,0.12)' : 'rgba(255,255,255,0.03)',
                      cursor: 'pointer',
                      fontSize: '13px',
                      color: '#fff',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleProductSlug(slugKey)}
                    />
                    <span style={{ flex: 1 }}>{String(p.name || slugKey).split(' - ')[0]}</span>
                    <small style={{ color: '#e8c872' }}>₹{p.price}</small>
                  </label>
                )
              })}
            </div>
          </div>

          <div style={{ marginTop: '18px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', color: '#fff', fontSize: '13px' }}>
              <input
                type="checkbox"
                checked={form.is_active !== false}
                onChange={(e) => setForm((prev) => ({ ...prev, is_active: e.target.checked }))}
              />
              Visible on Storefront
            </label>
            <button type="submit" className="admin-new-btn admin-new-btn--gold" disabled={saving}>
              {saving ? 'Saving Bundle...' : 'Save Bundle to Firebase DB'}
            </button>
          </div>
        </form>
      )}

      <div className="admin-new-card" style={{ padding: '22px' }}>
        {loading ? (
          <p style={{ color: 'rgba(255,255,255,0.6)' }}>Loading Firebase bundles...</p>
        ) : bundles.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '32px 16px' }}>
            <Package size={32} style={{ color: '#e8c872', marginBottom: '10px' }} />
            <p style={{ color: 'rgba(255,255,255,0.72)', marginBottom: '14px' }}>
              No bundle documents are stored in Firebase <code>bundles</code> yet.
            </p>
            <button
              type="button"
              className="admin-new-btn admin-new-btn--gold"
              onClick={handleSyncDefaultBundles}
              disabled={syncing}
            >
              <RefreshCw size={15} />
              {syncing ? 'Syncing...' : 'Seed 3 Default Bundles to Firebase DB'}
            </button>
          </div>
        ) : (
          <div style={{ display: 'grid', gap: '14px' }}>
            {bundles.map((bundle) => (
              <div
                key={bundle.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '16px',
                  flexWrap: 'wrap',
                  padding: '14px 16px',
                  borderRadius: '12px',
                  border: '1px solid rgba(255,255,255,0.1)',
                  background: 'rgba(255,255,255,0.03)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '14px', minWidth: 0, flex: '1 1 280px' }}>
                  <img
                    src={bundle.image_url}
                    alt={bundle.title}
                    style={{ width: '88px', height: '58px', objectFit: 'cover', borderRadius: '8px', flexShrink: 0 }}
                  />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <strong style={{ color: '#fff', fontSize: '15px' }}>{bundle.title}</strong>
                      <span style={{ fontSize: '11px', padding: '2px 8px', borderRadius: '999px', background: 'rgba(232,200,114,0.18)', color: '#e8c872' }}>
                        {bundle.badge || 'Bundle'}
                      </span>
                    </div>
                    <div style={{ fontSize: '12px', color: 'rgba(255,255,255,0.65)', marginTop: '4px' }}>
                      Items ({Array.isArray(bundle.product_slugs) ? bundle.product_slugs.length : 0}): {(bundle.product_slugs || []).join(', ')}
                    </div>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button type="button" className="admin-new-btn admin-new-btn--ghost" onClick={() => handleEdit(bundle)}>
                    <Edit2 size={14} /> Edit
                  </button>
                  <button type="button" className="admin-new-btn admin-new-btn--danger" onClick={() => handleDelete(bundle.id)}>
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
