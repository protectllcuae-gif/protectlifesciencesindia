import React, { useEffect, useState } from 'react'
import { db, storage } from '../../firebase'
import { collection, deleteDoc, doc, getDocs, serverTimestamp, setDoc } from 'firebase/firestore'
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage'
import { Plus, Edit2, Trash2, RefreshCw, X, Film, Upload } from 'lucide-react'
import { seedVideos } from '../../videos-catalog'
import { seedProducts } from '../../products-catalog'
import { useProducts } from '../../context/ProductContext'

const EMPTY_FORM = {
  title: '',
  orientation: 'vertical',
  category: 'Daily Habit',
  duration: '0:30',
  durationSec: 30,
  productSlug: 'adult-multivitamin',
  posterUrl: '/images/stories/story-macro.jpg',
  videoUrl: '',
  description: '',
  sort_order: 1,
  is_active: true,
}

export default function VideosManager() {
  const { refreshCatalog } = useProducts()
  const [videos, setVideos] = useState([])
  const [products, setProducts] = useState(seedProducts)
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [editId, setEditId] = useState(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  const fetchData = async () => {
    setLoading(true)
    setError('')
    try {
      const [videosSnap, prodsSnap] = await Promise.all([
        getDocs(collection(db, 'videos')),
        getDocs(collection(db, 'products')),
      ])
      const rows = videosSnap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (Number(a.sort_order) || 99) - (Number(b.sort_order) || 99))
      setVideos(rows)
      if (prodsSnap.docs.length > 0) {
        setProducts(prodsSnap.docs.map((d) => ({ id: d.id, ...d.data() })))
      }
    } catch (err) {
      setError(err?.message || 'Failed to load videos from Firestore.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchData()
  }, [])

  const resetForm = () => {
    setForm({ ...EMPTY_FORM, sort_order: videos.length + 1 })
    setEditId(null)
  }

  const handleVideoFileUpload = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setUploading(true)
    setError('')
    try {
      const probe = document.createElement('video')
      probe.preload = 'metadata'
      const objUrl = URL.createObjectURL(file)
      probe.src = objUrl
      const meta = await new Promise((resolve) => {
        probe.onloadedmetadata = () =>
          resolve({
            vertical: probe.videoHeight > probe.videoWidth,
            sec: Math.max(5, Math.round(probe.duration || 30)),
          })
        probe.onerror = () => resolve({ vertical: false, sec: 30 })
      })
      URL.revokeObjectURL(objUrl)

      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_')
      const storageRef = ref(storage, `videos/${Date.now()}-${safeName}`)
      await uploadBytes(storageRef, file)
      const downloadUrl = await getDownloadURL(storageRef)

      const m = Math.floor(meta.sec / 60)
      const s = meta.sec % 60
      setForm((prev) => ({
        ...prev,
        videoUrl: downloadUrl,
        orientation: meta.vertical ? 'vertical' : 'horizontal',
        durationSec: meta.sec,
        duration: `${m}:${String(s).padStart(2, '0')}`,
      }))
      setNotice('Uploaded video file to Firebase Storage and auto-detected orientation.')
    } catch (err) {
      setError(
        err?.message ||
          'Firebase Storage upload failed. You can also paste an MP4, YouTube, or YouTube Shorts URL directly below.'
      )
    } finally {
      setUploading(false)
      e.target.value = ''
    }
  }

  const handleSave = async (e) => {
    e.preventDefault()
    if (saving) return
    const title = form.title.trim()
    if (!title) {
      setError('Video title is required.')
      return
    }
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const docId =
        editId ||
        `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${Date.now().toString().slice(-4)}`
      const payload = {
        title,
        orientation: form.orientation === 'horizontal' ? 'horizontal' : 'vertical',
        aspectLabel: form.orientation === 'horizontal' ? '16:9 Film' : '9:16 Reel',
        category: form.category.trim() || 'Showcase',
        duration: form.duration.trim() || '0:30',
        durationSec: Number(form.durationSec) || 30,
        productSlug: form.productSlug || '',
        posterUrl: form.posterUrl.trim() || '/images/stories/story-macro.jpg',
        videoUrl: form.videoUrl.trim(),
        description: form.description.trim(),
        sort_order: Number(form.sort_order) || 1,
        is_active: form.is_active !== false,
        updatedAt: serverTimestamp(),
      }
      await setDoc(doc(db, 'videos', docId), payload, { merge: true })
      await setDoc(doc(db, 'metadata', 'catalog'), { lastUpdated: Date.now() }, { merge: true })
      await refreshCatalog?.()
      await fetchData()
      setShowForm(false)
      resetForm()
      setNotice(`Saved "${title}" to Firestore videos.`)
    } catch (err) {
      setError(err?.message || 'Failed to save video.')
    } finally {
      setSaving(false)
    }
  }

  const handleSyncDefaultVideos = async () => {
    if (syncing) return
    setSyncing(true)
    setError('')
    setNotice('')
    try {
      for (const item of seedVideos) {
        await setDoc(doc(db, 'videos', item.id), { ...item, updatedAt: serverTimestamp() }, { merge: true })
      }
      await setDoc(doc(db, 'metadata', 'catalog'), { lastUpdated: Date.now() }, { merge: true })
      await refreshCatalog?.()
      await fetchData()
      setNotice(`Synced ${seedVideos.length} vertical & horizontal videos to Firebase DB.`)
    } catch (err) {
      setError(err?.message || 'Failed to sync default videos.')
    } finally {
      setSyncing(false)
    }
  }

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this video from Firestore?')) return
    setError('')
    try {
      await deleteDoc(doc(db, 'videos', id))
      await setDoc(doc(db, 'metadata', 'catalog'), { lastUpdated: Date.now() }, { merge: true })
      await refreshCatalog?.()
      await fetchData()
    } catch (err) {
      setError(err?.message || 'Failed to delete video.')
    }
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', flexWrap: 'wrap', marginBottom: '24px' }}>
        <button
          type="button"
          className="admin-new-btn admin-new-btn--ghost"
          onClick={handleSyncDefaultVideos}
          disabled={syncing}
        >
          <RefreshCw size={15} />
          {syncing ? 'Syncing...' : 'Sync Default Videos to DB'}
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
          {showForm ? 'Cancel' : 'Add New Video'}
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
            {editId ? 'Edit Showcase Video' : 'Add Vertical or Horizontal Video'}
          </h3>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px' }}>
            <label className="admin-new-field">
              <span>Video Title *</span>
              <input
                required
                value={form.title}
                onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                placeholder="e.g. Blindfold Taste Test Reel"
              />
            </label>

            <label className="admin-new-field">
              <span>Format / Orientation *</span>
              <select
                value={form.orientation}
                onChange={(e) => setForm((p) => ({ ...p, orientation: e.target.value }))}
              >
                <option value="vertical">Vertical (9:16 Reels / Shorts)</option>
                <option value="horizontal">Horizontal (16:9 Widescreen Film)</option>
              </select>
            </label>

            <label className="admin-new-field">
              <span>Featured Product</span>
              <select
                value={form.productSlug}
                onChange={(e) => setForm((p) => ({ ...p, productSlug: e.target.value }))}
              >
                <option value="">None</option>
                {products.map((p) => (
                  <option key={p.slug || p.id} value={p.slug || p.id}>
                    {String(p.name || p.slug).split(' - ')[0]}
                  </option>
                ))}
              </select>
            </label>

            <label className="admin-new-field">
              <span>Category</span>
              <input
                value={form.category}
                onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
                placeholder="Taste Test / Routine Guide"
              />
            </label>
          </div>

          <div style={{ marginTop: '14px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '14px' }}>
            <label className="admin-new-field">
              <span>Video URL (.mp4, WebM, YouTube, or YouTube Shorts)</span>
              <input
                value={form.videoUrl}
                onChange={(e) => setForm((p) => ({ ...p, videoUrl: e.target.value }))}
                placeholder="https://... or upload video file →"
              />
            </label>

            <label className="admin-new-field">
              <span>Upload MP4/WebM to Firebase Storage</span>
              <label
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '10px 14px',
                  borderRadius: '10px',
                  border: '1px dashed rgba(232,200,114,0.45)',
                  background: 'rgba(232,200,114,0.08)',
                  color: '#e8c872',
                  cursor: 'pointer',
                  fontSize: '13px',
                }}
              >
                <Upload size={15} />
                <span>{uploading ? 'Uploading Video...' : 'Choose Video File'}</span>
                <input
                  type="file"
                  accept="video/*"
                  onChange={handleVideoFileUpload}
                  style={{ display: 'none' }}
                />
              </label>
            </label>

            <label className="admin-new-field">
              <span>Poster / Thumbnail Image URL *</span>
              <input
                required
                value={form.posterUrl}
                onChange={(e) => setForm((p) => ({ ...p, posterUrl: e.target.value }))}
              />
            </label>
          </div>

          <label className="admin-new-field" style={{ marginTop: '14px' }}>
            <span>Short Description</span>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
            />
          </label>

          <div style={{ marginTop: '18px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', color: '#fff', fontSize: '13px' }}>
              <input
                type="checkbox"
                checked={form.is_active !== false}
                onChange={(e) => setForm((p) => ({ ...p, is_active: e.target.checked }))}
              />
              Visible on Storefront
            </label>
            <button type="submit" className="admin-new-btn admin-new-btn--gold" disabled={saving || uploading}>
              {saving ? 'Saving...' : 'Save Video to Firebase DB'}
            </button>
          </div>
        </form>
      )}

      <div className="admin-new-card" style={{ padding: '22px' }}>
        {loading ? (
          <p style={{ color: 'rgba(255,255,255,0.6)' }}>Loading videos...</p>
        ) : videos.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '32px 16px' }}>
            <Film size={32} style={{ color: '#e8c872', marginBottom: '10px' }} />
            <p style={{ color: 'rgba(255,255,255,0.72)', marginBottom: '14px' }}>
              No videos are stored in Firebase <code>videos</code> yet.
            </p>
            <button
              type="button"
              className="admin-new-btn admin-new-btn--gold"
              onClick={handleSyncDefaultVideos}
              disabled={syncing}
            >
              <RefreshCw size={15} />
              {syncing ? 'Syncing...' : 'Seed Default Vertical & Horizontal Videos'}
            </button>
          </div>
        ) : (
          <div style={{ display: 'grid', gap: '12px' }}>
            {videos.map((v) => (
              <div
                key={v.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '14px',
                  flexWrap: 'wrap',
                  padding: '12px 16px',
                  borderRadius: '12px',
                  border: '1px solid rgba(255,255,255,0.1)',
                  background: 'rgba(255,255,255,0.03)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0, flex: '1 1 260px' }}>
                  <img
                    src={v.posterUrl}
                    alt={v.title}
                    style={{
                      width: v.orientation === 'vertical' ? '44px' : '74px',
                      height: '52px',
                      objectFit: 'cover',
                      borderRadius: '8px',
                      flexShrink: 0,
                    }}
                  />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <strong style={{ color: '#fff', fontSize: '14px' }}>{v.title}</strong>
                      <span style={{ fontSize: '11px', padding: '2px 8px', borderRadius: '999px', background: 'rgba(232,200,114,0.18)', color: '#e8c872' }}>
                        {v.orientation === 'horizontal' ? '16:9 Horizontal' : '9:16 Vertical'}
                      </span>
                    </div>
                    <div style={{ fontSize: '12px', color: 'rgba(255,255,255,0.62)', marginTop: '3px' }}>
                      {v.category} · {v.duration} {v.productSlug ? `· Linked: ${v.productSlug}` : ''}
                    </div>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    type="button"
                    className="admin-new-btn admin-new-btn--ghost"
                    onClick={() => {
                      setForm({ ...EMPTY_FORM, ...v })
                      setEditId(v.id)
                      setShowForm(true)
                    }}
                  >
                    <Edit2 size={14} /> Edit
                  </button>
                  <button type="button" className="admin-new-btn admin-new-btn--danger" onClick={() => handleDelete(v.id)}>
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
