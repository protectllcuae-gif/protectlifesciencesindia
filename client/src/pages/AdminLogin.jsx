import React, { useState, useEffect } from 'react'
import '../assets/admin.css'
import { useNavigate, Link } from 'react-router-dom'
import { signInWithEmailAndPassword } from 'firebase/auth'
import { AlertCircle, Eye, EyeOff, Lock, Mail, ShieldCheck } from 'lucide-react'
import { auth, db, signInWithGoogle } from '../firebase'
import { motion } from 'framer-motion'
import { checkIsAdminUser } from '../utils/adminConfig'

export default function AdminLogin() {
  const navigate = useNavigate()
  const [email, setEmail]       = useState('')
  const [password, setPassword] = useState('')
  const [error, setError]       = useState('')
  const [busy, setBusy]         = useState(false)
  const [showPass, setShowPass] = useState(false)

  /* If already logged in as admin → redirect straight to /admin */
  useEffect(() => {
    const unsub = auth.onAuthStateChanged(async (user) => {
      if (!user) return
      if (await checkIsAdminUser(user, db)) {
        navigate('/admin', { replace: true })
      }
    })
    return () => unsub()
  }, [navigate])

  const handleSubmit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError('')

    try {
      const result = await signInWithEmailAndPassword(auth, email.trim(), password)
      const allowed = await checkIsAdminUser(result.user, db)

      if (!allowed) {
        await auth.signOut()
        setError('This account does not have admin privileges.')
        setBusy(false)
        return
      }

      navigate('/admin', { replace: true })
    } catch (err) {
      console.error(err)
      const msg = {
        'auth/user-not-found':   'No account found with this email.',
        'auth/wrong-password':   'Incorrect password. Please try again.',
        'auth/invalid-email':    'Invalid email address.',
        'auth/too-many-requests':'Too many failed attempts. Try again later.',
        'auth/invalid-credential': 'Invalid email or password.',
      }
      setError(msg[err.code] || 'Sign-in failed. Please check your credentials.')
      setBusy(false)
    }
  }

  const handleGoogleAdmin = async () => {
    setBusy(true)
    setError('')
    try {
      const signedUser = await signInWithGoogle()
      const allowed = await checkIsAdminUser(signedUser, db)
      if (!allowed) {
        await auth.signOut()
        setError('This Google account does not have staff or admin privileges.')
        setBusy(false)
        return
      }
      navigate('/admin', { replace: true })
    } catch (err) {
      if (err?.code !== 'auth/popup-closed-by-user') {
        setError('Google sign-in failed. Please try email & password or allow pop-ups.')
      }
      setBusy(false)
    }
  }

  return (
    <div className="admin-login-page">
      {/* Background rings decoration */}
      <div className="admin-login-bg">
        <div className="admin-login-ring admin-login-ring--1" />
        <div className="admin-login-ring admin-login-ring--2" />
        <div className="admin-login-ring admin-login-ring--3" />
      </div>

      <motion.div
        className="admin-login-card"
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: 'easeOut' }}
      >
        {/* Logo */}
        <div className="admin-login-logo">
          <div className="admin-login-logo__mark">PLS</div>
          <div className="admin-login-logo__text">
            <span>Protect Life Sciences</span>
            <small>Admin Dashboard</small>
          </div>
        </div>

        <div className="admin-login-divider" />

        <h1 className="admin-login-title">Welcome Back</h1>
        <p className="admin-login-sub">Sign in to access the admin panel</p>

        <form className="admin-login-form" onSubmit={handleSubmit} noValidate>
          {/* Email */}
          <label className="admin-login-label">
            <span>Staff / Admin Email</span>
            <div className="admin-login-input-wrap">
              <span className="admin-login-input-icon"><Mail size={15} /></span>
              <input
                id="adminEmail"
                type="email"
                className="admin-login-input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@protectgummies.com"
                required
                autoComplete="email"
              />
            </div>
          </label>

          {/* Password */}
          <label className="admin-login-label">
            <span>Password</span>
            <div className="admin-login-input-wrap">
              <span className="admin-login-input-icon"><Lock size={15} /></span>
              <input
                id="adminPassword"
                type={showPass ? 'text' : 'password'}
                className="admin-login-input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                required
                autoComplete="current-password"
              />
              <button
                type="button"
                className="admin-login-eye"
                onClick={() => setShowPass(!showPass)}
                aria-label={showPass ? 'Hide password' : 'Show password'}
              >
                {showPass ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </label>

          {/* Error */}
          {error && (
            <motion.div
              className="admin-login-error"
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              style={{ display: 'flex', alignItems: 'center', gap: '8px' }}
            >
              <AlertCircle size={15} style={{ flexShrink: 0 }} />
              <span>{error}</span>
            </motion.div>
          )}

          {/* Submit */}
          <button
            type="submit"
            id="adminLoginBtn"
            className="admin-login-btn"
            disabled={busy}
            style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
          >
            {busy ? (
              <span className="admin-login-spinner" />
            ) : (
              <>
                <ShieldCheck size={16} />
                <span>Sign In to Dashboard</span>
              </>
            )}
          </button>

          <button
            type="button"
            className="auth2-google-btn"
            onClick={handleGoogleAdmin}
            disabled={busy}
            style={{ marginTop: '10px', width: '100%', justifyContent: 'center' }}
          >
            <svg width="17" height="17" viewBox="0 0 48 48" aria-hidden="true">
              <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
              <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
              <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
              <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
            </svg>
            <span>Continue with Google</span>
          </button>
        </form>

        <div className="admin-login-divider" style={{ marginTop: '24px' }} />

        <p className="admin-login-back">
          <Link to="/">← Back to Website</Link>
        </p>
      </motion.div>
    </div>
  )
}
