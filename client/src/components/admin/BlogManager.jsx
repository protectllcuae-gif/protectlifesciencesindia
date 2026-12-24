import React, { useState, useEffect } from 'react'
import { Plus, Trash, BookOpen, RefreshCw } from 'lucide-react'
import { db } from '../../firebase'
import { addDoc, collection, deleteDoc, doc, getDocs, serverTimestamp } from 'firebase/firestore'

export default function BlogManager() {
  const [blogs, setBlogs] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const [title, setTitle] = useState('')
  const [author, setAuthor] = useState('')
  const [content, setContent] = useState('')

  const fetchBlogs = async () => {
    setLoading(true)
    setError('')
    try {
      const snap = await getDocs(collection(db, 'blogs'))
      const rows = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => {
          const tA = a.createdAt?.seconds || Date.parse(a.date || 0) / 1000 || 0
          const tB = b.createdAt?.seconds || Date.parse(b.date || 0) / 1000 || 0
          return tB - tA
        })
      setBlogs(rows)
    } catch (err) {
      setError(err?.message || 'Failed to load blog articles from Firestore.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchBlogs()
  }, [])

  const handleCreate = async (e) => {
    e.preventDefault()
    if (!title.trim() || !author.trim() || saving) return
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const wordCount = content.trim() ? content.trim().split(/\s+/).length : 250
      const mins = Math.max(1, Math.ceil(wordCount / 200))
      const payload = {
        title: title.trim(),
        author: author.trim(),
        content: content.trim(),
        date: new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }),
        readTime: `${mins} min read`,
        createdAt: serverTimestamp(),
      }
      await addDoc(collection(db, 'blogs'), payload)
      setTitle('')
      setAuthor('')
      setContent('')
      setNotice('Article published to Firebase Firestore.')
      await fetchBlogs()
    } catch (err) {
      setError(err?.message || 'Could not publish article to Firestore.')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (id) => {
    if (!id) return
    setError('')
    setNotice('')
    try {
      await deleteDoc(doc(db, 'blogs', id))
      setBlogs((prev) => prev.filter((b) => b.id !== id))
      setNotice('Article deleted from Firestore.')
    } catch (err) {
      setError(err?.message || 'Could not delete article from Firestore.')
    }
  }

  return (
    <div className="admin-panel">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '12px' }}>
        <div>
          <h2 className="admin-panel__title" style={{ marginBottom: '4px' }}>Stories &amp; Insights Blog</h2>
          <p style={{ color: 'rgba(255,255,255,0.55)', fontSize: '13px', margin: 0 }}>
            Publish scientific articles, formulation announcements, and health updates synced to Firebase Firestore.
          </p>
        </div>
        <button type="button" className="admin-btn admin-btn--ghost admin-btn--sm" onClick={fetchBlogs} disabled={loading}>
          <RefreshCw size={13} /> Refresh
        </button>
      </div>

      {error && (
        <div role="alert" style={{ background: 'rgba(220,38,38,0.14)', border: '1px solid rgba(220,38,38,0.35)', color: '#fca5a5', padding: '10px 14px', borderRadius: '8px', marginBottom: '16px', fontSize: '13px' }}>
          {error}
        </div>
      )}
      {notice && (
        <div role="status" style={{ background: 'rgba(16,185,129,0.14)', border: '1px solid rgba(16,185,129,0.35)', color: '#a7f3d0', padding: '10px 14px', borderRadius: '8px', marginBottom: '16px', fontSize: '13px' }}>
          {notice}
        </div>
      )}

      <div className="admin-form-grid-2">
        <div>
          <form className="admin-form" onSubmit={handleCreate}>
            <h3 style={{ fontSize: '16px', fontWeight: '600', marginBottom: '12px', color: '#e8c872' }}>Draft New Article</h3>

            <label>
              Article Title *
              <input
                type="text"
                placeholder="e.g. How Vitamin C Gummies boost daily immunity"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </label>

            <label>
              Author Name / Designation *
              <input
                type="text"
                placeholder="e.g. Dr. Rohan Gupta (Lead Formulator)"
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                required
              />
            </label>

            <label>
              Content Text
              <textarea
                placeholder="Write the full scientific insights or news update..."
                value={content}
                onChange={(e) => setContent(e.target.value)}
              />
            </label>

            <button type="submit" className="admin-btn admin-btn--gold" style={{ marginTop: '8px' }} disabled={saving}>
              <Plus size={16} /> {saving ? 'Publishing...' : 'Publish Article'}
            </button>
          </form>
        </div>

        <div>
          <h3 style={{ fontSize: '16px', fontWeight: '600', marginBottom: '20px', color: '#e6edf3' }}>Published Articles ({blogs.length})</h3>
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Article Details</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading && (
                  <tr>
                    <td colSpan="2" style={{ textAlign: 'center', padding: '24px' }}>
                      Loading articles from Firestore...
                    </td>
                  </tr>
                )}
                {!loading &&
                  blogs.map((b) => (
                    <tr key={b.id}>
                      <td>
                        <div style={{ display: 'flex', gap: '10px', alignItems: 'flex-start' }}>
                          <BookOpen size={18} style={{ color: '#e8c872', marginTop: '3px', flexShrink: 0 }} />
                          <div>
                            <strong style={{ display: 'block', fontSize: '13px', color: '#e6edf3', marginBottom: '4px', whiteSpace: 'normal' }}>
                              {b.title}
                            </strong>
                            <span style={{ display: 'block', fontSize: '11px', color: 'rgba(255,255,255,0.4)' }}>
                              By {b.author} &bull; {b.date} &bull; {b.readTime}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="admin-btn admin-btn--danger admin-btn--sm"
                          onClick={() => handleDelete(b.id)}
                          title="Delete Article"
                        >
                          <Trash size={14} />
                        </button>
                      </td>
                    </tr>
                  ))}
                {!loading && blogs.length === 0 && (
                  <tr>
                    <td colSpan="2" style={{ textAlign: 'center', padding: '24px' }}>
                      No articles published yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  )
}
