import React, { useState, useEffect, useRef } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  updateProfile,
} from 'firebase/auth'
import { doc, setDoc, serverTimestamp } from 'firebase/firestore'
import { auth, db, signInWithGoogle } from '../firebase'
import { checkIsAdminUser } from '../utils/adminConfig'
import {
  getAttribution,
  trackLoginClick,
  trackLoginError,
  trackLoginSuccess,
  trackPasswordResetRequest,
  trackSignUpCtaClick,
  trackSignUpError,
  trackSignUpStart,
  trackSignUpSuccess,
  trackSignUpView,
} from '../utils/tracking'

function getSafeRedirect(searchParams) {
  const raw = searchParams.get('redirect') || ''
  return raw.startsWith('/') && !raw.startsWith('//') ? raw : ''
}

/* ── Error message mapper ── */
const authError = (code) => ({
  'auth/user-not-found':                      'No account found with this email.',
  'auth/wrong-password':                      'Incorrect password. Please try again.',
  'auth/invalid-credential':                  'Invalid email or password.',
  'auth/email-already-in-use':                'This email is already registered.',
  'auth/weak-password':                       'Password must be at least 6 characters.',
  'auth/invalid-email':                       'Please enter a valid email address.',
  'auth/too-many-requests':                   'Too many attempts. Try again later.',
  'auth/popup-closed-by-user':                'Google sign-in was cancelled.',
  'auth/popup-blocked':                       'Pop-up was blocked by your browser. Please allow pop-ups or sign in with email.',
  'auth/cancelled-popup-request':             'Previous sign-in pop-up was cancelled. Please try again.',
  'auth/account-exists-with-different-credential': 'An account already exists with this email using a different sign-in method.',
  'auth/unauthorized-domain':                 'This domain is not authorized for Google Sign-In in Firebase settings.',
}[code] || 'Something went wrong. Please try again.')

/* ── Shared input row ── */
function Field({ label, type = 'text', value, onChange, placeholder, id, autoComplete }) {
  const [show, setShow] = useState(false)
  const isPass = type === 'password'
  return (
    <label className="auth2-label">
      <span>{label}</span>
      <div className="auth2-input-wrap">
        <input
          id={id}
          type={isPass && show ? 'text' : type}
          className="auth2-input"
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          required
          autoComplete={autoComplete || (isPass ? 'current-password' : type === 'email' ? 'email' : 'off')}
        />
        {isPass && (
          <button type="button" className="auth2-eye" onClick={() => setShow(!show)}
            aria-label={show ? 'Hide' : 'Show'}>
            {show ? '🙈' : '👁'}
          </button>
        )}
      </div>
    </label>
  )
}

/* ════════════════════════════════════
   CUSTOMER PANEL  (Login + Signup)
════════════════════════════════════ */
function CustomerPanel({ navigate, redirectTo = '', profilePendingRef }) {
  const targetRoute = redirectTo || '/dashboard'
  const [mode, setMode] = useState('login')   // 'login' | 'signup' | 'forgot'
  const [email, setEmail]       = useState('')
  const [password, setPassword] = useState('')
  const [name, setName]         = useState('')
  const [error, setError]       = useState('')
  const [busy, setBusy]         = useState(false)
  const [success, setSuccess]   = useState('')
  const signupStartedRef = useRef(false)

  useEffect(() => {
    if (mode === 'signup') {
      signupStartedRef.current = false
      trackSignUpView()
    }
  }, [mode])

  const markSignUpStarted = () => {
    if (mode === 'signup' && !signupStartedRef.current) {
      signupStartedRef.current = true
      trackSignUpStart()
    }
  }

  const reset = () => { setError(''); setSuccess('') }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setBusy(true); reset()
    try {
      if (mode === 'login') {
        trackLoginClick('email')
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password)
        trackLoginSuccess({ userId: cred?.user?.uid, method: 'email' })
        const isStaff = await checkIsAdminUser(cred?.user, db).catch(() => false)
        navigate(isStaff && !redirectTo ? '/admin' : targetRoute, { replace: true })
      } else if (mode === 'signup') {
        if (profilePendingRef) profilePendingRef.current = true
        try {
          const cred = await createUserWithEmailAndPassword(auth, email.trim(), password)
          if (name.trim()) {
            await updateProfile(cred.user, { displayName: name.trim() }).catch(() => {})
          }
          await setDoc(doc(db, 'customers', cred.user.uid), {
            name: name.trim(),
            email: email.trim().toLowerCase(),
            role: 'customer',
            ...getAttribution(),
            createdAt: serverTimestamp(),
          }, { merge: true })
          trackSignUpSuccess({
            userId: cred.user.uid,
            method: 'email',
            email: email.trim().toLowerCase(),
            name: name.trim(),
          })
          setSuccess(redirectTo ? 'Account created! Taking you to checkout…' : 'Account created! Taking you to your dashboard…')
          setTimeout(() => navigate(targetRoute, { replace: true }), 800)
        } finally {
          if (profilePendingRef) profilePendingRef.current = false
        }
      } else if (mode === 'forgot') {
        if (!email.trim()) {
          setError('Please enter your email address.')
          setBusy(false)
          return
        }
        await sendPasswordResetEmail(auth, email.trim())
        trackPasswordResetRequest()
        setSuccess('Password reset link sent! Please check your email inbox.')
      }
    } catch (err) {
      if (mode === 'signup') trackSignUpError(err?.code || 'signup_failed', 'email')
      else if (mode === 'login') trackLoginError(err?.code || 'login_failed', 'email')
      setError(authError(err.code))
    } finally {
      setBusy(false)
    }
  }

  const handleGoogle = async () => {
    setBusy(true); reset()
    trackLoginClick('google')
    if (profilePendingRef) profilePendingRef.current = true
    try {
      const signedUser = await signInWithGoogle()
      if (signedUser?.uid) {
        await setDoc(doc(db, 'customers', signedUser.uid), {
          name: signedUser.displayName || '',
          email: (signedUser.email || '').toLowerCase(),
          role: 'customer',
          ...getAttribution(),
          updatedAt: serverTimestamp(),
        }, { merge: true }).catch(() => {})
        if (mode === 'signup') {
          trackSignUpSuccess({
            userId: signedUser.uid,
            method: 'google',
            email: (signedUser.email || '').toLowerCase(),
            name: signedUser.displayName || '',
          })
        } else {
          trackLoginSuccess({ userId: signedUser.uid, method: 'google' })
        }
      }
      const isStaff = await checkIsAdminUser(signedUser, db).catch(() => false)
      navigate(isStaff && !redirectTo ? '/admin' : targetRoute, { replace: true })
    } catch (err) {
      if (mode === 'signup') trackSignUpError(err?.code || 'google_signup_failed', 'google')
      else trackLoginError(err?.code || 'google_login_failed', 'google')
      setError(authError(err.code))
    } finally {
      if (profilePendingRef) profilePendingRef.current = false
      setBusy(false)
    }
  }

  return (
    <div className="auth2-panel">
      {/* Mode switcher pills */}
      <div className="auth2-mode-switch">
        <button
          type="button"
          className={`auth2-mode-btn ${mode === 'login' ? 'auth2-mode-btn--active' : ''}`}
          onClick={() => { setMode('login'); reset() }}
        >Sign In</button>
        <button
          type="button"
          className={`auth2-mode-btn ${mode === 'signup' ? 'auth2-mode-btn--active' : ''}`}
          onClick={() => {
            trackSignUpCtaClick('auth_mode_switch')
            setMode('signup')
            reset()
          }}
        >Create Account</button>
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={mode}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -12 }}
          transition={{ duration: 0.22 }}
        >
          <p className="auth2-sub">
            {mode === 'login' && (redirectTo === '/checkout'
              ? 'Sign in to complete your checkout safely — your cart items are saved.'
              : 'Welcome back! Sign in to your customer account.')}
            {mode === 'signup' && 'Create a free account to order and track your wellness products.'}
            {mode === 'forgot' && 'Enter your email address and we will send you a link to reset your password.'}
          </p>

          <form className="auth2-form" onSubmit={handleSubmit}>
            {mode === 'signup' && (
              <Field id="custName" label="Full Name" value={name} autoComplete="name"
                onChange={e => { markSignUpStarted(); setName(e.target.value) }} placeholder="Your full name" />
            )}
            <Field id="custEmail" label="Email Address" type="email" value={email} autoComplete="email"
              onChange={e => { markSignUpStarted(); setEmail(e.target.value) }} placeholder="you@example.com" />
            
            {mode !== 'forgot' && (
              <Field id="custPassword" label="Password" type="password" value={password}
                onChange={e => { markSignUpStarted(); setPassword(e.target.value) }}
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                placeholder={mode === 'signup' ? 'Min. 6 characters' : 'Your password'} />
            )}

            {mode === 'login' && (
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '-8px' }}>
                <button
                  type="button"
                  onClick={() => { setMode('forgot'); reset() }}
                  style={{
                    fontSize: '11px',
                    color: 'var(--green-mid)',
                    fontWeight: 600,
                    cursor: 'pointer',
                    background: 'none',
                    border: 'none',
                    padding: 0,
                    textDecoration: 'underline'
                  }}
                >
                  Forgot Password?
                </button>
              </div>
            )}

            {error   && <div className="auth2-error">⚠ {error}</div>}
            {success && <div className="auth2-success">✅ {success}</div>}

            <button type="submit" className="auth2-btn auth2-btn--green" disabled={busy}>
              {busy
                ? <span className="auth2-spinner" />
                : mode === 'login'
                  ? '→ Sign In'
                  : mode === 'signup'
                    ? '→ Create Account'
                    : '→ Send Reset Link'}
            </button>
          </form>

          {mode !== 'forgot' && (
            <>
              <div className="auth2-divider"><span>or continue with</span></div>

              <button type="button" className="auth2-google-btn" onClick={handleGoogle} disabled={busy}>
                <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
                  <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
                  <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
                  <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
                  <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
                </svg>
                Continue with Google
              </button>
            </>
          )}

          {mode === 'forgot' && (
            <div style={{ textAlign: 'center', marginTop: '20px' }}>
              <button
                type="button"
                onClick={() => { setMode('login'); reset() }}
                style={{
                  fontSize: '13px',
                  color: 'var(--green-mid)',
                  fontWeight: 600,
                  cursor: 'pointer',
                  background: 'none',
                  border: 'none',
                  textDecoration: 'underline'
                }}
              >
                Back to Sign In
              </button>
            </div>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  )
}

/* ════════════════════════════════════
   ADMIN PANEL  (Login only)
════════════════════════════════════ */
function AdminPanel({ navigate }) {
  const [email, setEmail]       = useState('')
  const [password, setPassword] = useState('')
  const [error, setError]       = useState('')
  const [busy, setBusy]         = useState(false)

  const handleSubmit = async (e) => {
    e.preventDefault()
    setBusy(true); setError('')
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
      setError(authError(err.code))
      setBusy(false)
    }
  }

  const handleGoogleAdmin = async () => {
    setBusy(true); setError('')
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
      setError(authError(err.code))
      setBusy(false)
    }
  }

  return (
    <div className="auth2-panel auth2-panel--admin">
      <div className="auth2-admin-badge">
        <span className="auth2-admin-badge__icon">🛡</span>
        <div>
          <strong>Admin Access</strong>
          <p>Restricted to authorised personnel only</p>
        </div>
      </div>

      <p className="auth2-sub" style={{ marginTop: 0 }}>
        Sign in with your administrator credentials to access the PLS dashboard.
      </p>

      <form className="auth2-form" onSubmit={handleSubmit} noValidate>
        <Field id="adminEmail" label="Admin Email" type="email"
          value={email} onChange={e => setEmail(e.target.value)}
          placeholder="admin@protectgummies.com" />
        <Field id="adminPassword" label="Password" type="password"
          value={password} onChange={e => setPassword(e.target.value)}
          placeholder="Admin password" />

        {error && <div className="auth2-error">⚠ {error}</div>}

        <button type="submit" className="auth2-btn auth2-btn--gold" disabled={busy}>
          {busy
            ? <span className="auth2-spinner auth2-spinner--dark" />
            : '🛡 Sign In to Admin'}
        </button>

        <button
          type="button"
          className="auth2-google-btn"
          onClick={handleGoogleAdmin}
          disabled={busy}
          style={{ marginTop: '4px' }}
        >
          Continue with Google (Staff / Admin)
        </button>
      </form>
    </div>
  )
}

/* ════════════════════════════════════
   MAIN AUTH PAGE
════════════════════════════════════ */
export default function AuthPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  // Allow ?tab=admin to deep-link directly to admin panel
  const defaultTab = searchParams.get('tab') === 'admin' ? 'admin' : 'customer'
  const redirectTo = getSafeRedirect(searchParams)
  const [tab, setTab] = useState(defaultTab)
  const profilePendingRef = useRef(false)

  /* Redirect if already logged in */
  useEffect(() => {
    const unsub = auth.onAuthStateChanged(async (user) => {
      if (!user || profilePendingRef.current) return
      const admin = await checkIsAdminUser(user, db)
      if (admin) navigate('/admin', { replace: true })
      else navigate(redirectTo || '/dashboard', { replace: true })
    })
    return () => unsub()
  }, [navigate, redirectTo])

  return (
    <div className="auth2-page">
      {/* Decorative background */}
      <div className="auth2-bg" aria-hidden="true">
        <div className="auth2-bg__blob auth2-bg__blob--1" />
        <div className="auth2-bg__blob auth2-bg__blob--2" />
      </div>

      <motion.div
        className="auth2-card"
        initial={{ opacity: 0, y: 28 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: 'easeOut' }}
      >
        {/* Header */}
        <div className="auth2-header">
          <div style={{ textAlign: 'left', marginBottom: '20px' }}>
            <Link className="pg-back-link" to="/" style={{ color: 'var(--green-mid)', textDecoration: 'none', fontWeight: 600 }}>← Back to home</Link>
          </div>
          <div className="auth2-logo-container">
            <Link to="/" aria-label="Home">
              <img src="/images/protect-logo.png" alt="Protect Logo" className="auth2-logo-centered-img" />
            </Link>
          </div>
          <h1 className="auth2-title">
            {tab === 'customer' ? 'Your Account' : 'Admin Portal'}
          </h1>
        </div>

        {/* Tab switcher */}
        <div className="auth2-tabs" role="tablist" aria-label="Account type">
          <button
            role="tab"
            aria-selected={tab === 'customer'}
            className={`auth2-tab ${tab === 'customer' ? 'auth2-tab--active' : ''}`}
            onClick={() => setTab('customer')}
          >
            <span className="auth2-tab__icon">🛍</span>
            <span>Customer</span>
          </button>
          <button
            role="tab"
            aria-selected={tab === 'admin'}
            className={`auth2-tab ${tab === 'admin' ? 'auth2-tab--active auth2-tab--admin' : ''}`}
            onClick={() => setTab('admin')}
          >
            <span className="auth2-tab__icon">🛡</span>
            <span>Admin</span>
          </button>
        </div>

        {/* Panels */}
        <AnimatePresence mode="wait">
          <motion.div
            key={tab}
            initial={{ opacity: 0, x: tab === 'customer' ? -20 : 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: tab === 'customer' ? 20 : -20 }}
            transition={{ duration: 0.25 }}
          >
            {tab === 'customer'
              ? <CustomerPanel navigate={navigate} redirectTo={redirectTo} profilePendingRef={profilePendingRef} />
              : <AdminPanel navigate={navigate} />
            }
          </motion.div>
        </AnimatePresence>

        {/* Footer note */}
        <p className="auth2-footer-note">
          <Link to="/">← Back to website</Link>
        </p>
      </motion.div>
    </div>
  )
}
