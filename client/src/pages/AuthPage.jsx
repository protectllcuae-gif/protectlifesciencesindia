import React, { useState, useEffect, useRef } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  ShieldCheck,
  ShoppingBag,
  User,
} from 'lucide-react'
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  updateProfile,
} from 'firebase/auth'
import { doc, setDoc, serverTimestamp } from 'firebase/firestore'
import { auth, db, signInWithGoogle } from '../firebase'
import { checkIsAdminUser } from '../utils/adminConfig'
import { useToast } from '../context/ToastContext'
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
  return raw.startsWith('/') && !/^\/[\\/]/.test(raw) && !/[\r\n]/.test(raw) ? raw : ''
}

const authError = (code) => ({
  'auth/user-not-found': 'No account found with this email. Try creating a new account.',
  'auth/wrong-password': 'Incorrect password. Please try again or reset your password.',
  'auth/invalid-credential': 'Incorrect email or password. Please double-check and try again.',
  'auth/email-already-in-use': 'An account with this email already exists. Try signing in instead.',
  'auth/weak-password': 'Password must be at least 6 characters long.',
  'auth/invalid-email': 'Please enter a valid email address.',
  'auth/too-many-requests': 'Too many attempts. Please wait a minute and try again.',
  'auth/popup-closed-by-user': 'Google sign-in was cancelled.',
  'auth/popup-blocked': 'Pop-up was blocked by your browser. Please allow pop-ups or use email below.',
  'auth/cancelled-popup-request': 'Previous sign-in window was closed. Please try again.',
  'auth/account-exists-with-different-credential': 'An account already exists with this email using a different sign-in method.',
  'auth/unauthorized-domain': 'This domain is not yet authorized for Google Sign-In in Firebase settings.',
}[code] || 'Something went wrong. Please try again.')

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true" style={{ flexShrink: 0 }}>
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  )
}

function Field({
  label,
  labelAction = null,
  icon: Icon,
  type = 'text',
  value,
  onChange,
  placeholder,
  id,
  autoComplete,
  errorText = '',
}) {
  const [show, setShow] = useState(false)
  const isPass = type === 'password'
  return (
    <div className="auth2-field">
      <div className="auth2-label-row">
        <label htmlFor={id} className="auth2-label">
          {label}
        </label>
        {labelAction}
      </div>
      <div className={`auth2-input-wrap ${errorText ? 'has-error' : ''}`}>
        {Icon && <Icon size={16} className="auth2-input-icon" aria-hidden="true" />}
        <input
          id={id}
          type={isPass && show ? 'text' : type}
          className={`auth2-input ${Icon ? 'auth2-input--with-icon' : ''} ${isPass ? 'auth2-input--with-eye' : ''}`}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          aria-invalid={Boolean(errorText)}
          autoComplete={autoComplete || (isPass ? 'current-password' : type === 'email' ? 'email' : 'off')}
        />
        {isPass && (
          <button
            type="button"
            className="auth2-eye"
            onClick={() => setShow((prev) => !prev)}
            aria-label={show ? 'Hide password' : 'Show password'}
          >
            {show ? <EyeOff size={17} /> : <Eye size={17} />}
          </button>
        )}
      </div>
      {errorText && (
        <span className="auth2-field-error" role="alert">
          {errorText}
        </span>
      )}
    </div>
  )
}

function CustomerPanel({ navigate, redirectTo = '', profilePendingRef, initialMode = 'login' }) {
  const { showToast } = useToast()
  const targetRoute = redirectTo || '/dashboard'
  const [mode, setMode] = useState(initialMode) // 'login' | 'signup' | 'forgot'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [name, setName] = useState('')
  const [ageConsent, setAgeConsent] = useState(false)
  const [fieldErrors, setFieldErrors] = useState({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [success, setSuccess] = useState('')
  const signupStartedRef = useRef(false)

  useEffect(() => {
    if (mode === 'signup') {
      signupStartedRef.current = false
      trackSignUpView()
    }
  }, [mode])

  const switchMode = (nextMode) => {
    if (nextMode === 'signup' && mode !== 'signup') {
      trackSignUpCtaClick('auth_mode_switch')
    }
    setMode(nextMode)
    setError('')
    setSuccess('')
    setFieldErrors({})
  }

  const markSignUpStarted = () => {
    if (mode === 'signup' && !signupStartedRef.current) {
      signupStartedRef.current = true
      trackSignUpStart()
    }
  }

  const validateFields = () => {
    const errs = {}
    const trimmedEmail = email.trim()
    if (mode === 'signup' && name.trim().length < 2) {
      errs.name = 'Please enter your full name.'
    }
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      errs.email = 'Please enter a valid email address.'
    }
    if (mode !== 'forgot') {
      if (!password) {
        errs.password = 'Please enter your password.'
      } else if (mode === 'signup' && password.length < 6) {
        errs.password = 'Use at least 6 characters for your password.'
      }
    }
    if (mode === 'signup' && password !== confirmPassword) {
      errs.confirmPassword = 'Passwords do not match.'
    }
    if (mode === 'signup' && !ageConsent) {
      errs.ageConsent = 'Please confirm you are 18+ (or a parent/guardian) and accept our policies.'
    }
    setFieldErrors(errs)
    return Object.keys(errs).length === 0
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setSuccess('')
    if (!validateFields()) return
    setBusy(true)
    try {
      if (mode === 'login') {
        trackLoginClick('email')
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password)
        trackLoginSuccess({ userId: cred?.user?.uid, method: 'email' })
        showToast('Signed in! Welcome back.', 'success')
        const isStaff = await checkIsAdminUser(cred?.user, db).catch(() => false)
        navigate(isStaff && !redirectTo ? '/admin' : targetRoute, { replace: true })
      } else if (mode === 'signup') {
        if (profilePendingRef) profilePendingRef.current = true
        try {
          const cred = await createUserWithEmailAndPassword(auth, email.trim(), password)
          if (name.trim()) {
            await updateProfile(cred.user, { displayName: name.trim() }).catch(() => {})
          }
          sendEmailVerification(cred.user).catch(() => {})
          await setDoc(
            doc(db, 'customers', cred.user.uid),
            {
              name: name.trim(),
              email: email.trim().toLowerCase(),
              role: 'customer',
              ageConfirmed18Plus: true,
              ...getAttribution(),
              createdAt: serverTimestamp(),
            },
            { merge: true }
          )
          trackSignUpSuccess({
            userId: cred.user.uid,
            method: 'email',
            email: email.trim().toLowerCase(),
            name: name.trim(),
          })
          showToast('Account created! Welcome to Protect Gummies.', 'success')
          setSuccess(
            redirectTo
              ? 'Account created! Redirecting you to checkout…'
              : 'Account created! Taking you to your account…'
          )
          setTimeout(() => navigate(targetRoute, { replace: true }), 700)
        } finally {
          if (profilePendingRef) profilePendingRef.current = false
        }
      } else if (mode === 'forgot') {
        await sendPasswordResetEmail(auth, email.trim())
        trackPasswordResetRequest()
        showToast('Password reset link sent to your email.', 'info')
        setSuccess('Password reset link sent! Please check your email inbox (and spam folder).')
      }
    } catch (err) {
      if (mode === 'signup') trackSignUpError(err?.code || 'signup_failed', 'email')
      else if (mode === 'login') trackLoginError(err?.code || 'login_failed', 'email')
      const msg = authError(err.code)
      setError(msg)
      showToast(msg, 'error')
    } finally {
      setBusy(false)
    }
  }

  const handleGoogle = async () => {
    setBusy(true)
    setError('')
    setSuccess('')
    trackLoginClick('google')
    if (profilePendingRef) profilePendingRef.current = true
    try {
      const signedUser = await signInWithGoogle()
      if (signedUser?.uid) {
        await setDoc(
          doc(db, 'customers', signedUser.uid),
          {
            name: signedUser.displayName || '',
            email: (signedUser.email || '').toLowerCase(),
            role: 'customer',
            ...getAttribution(),
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        ).catch(() => {})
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
      showToast('Signed in with Google.', 'success')
      navigate(isStaff && !redirectTo ? '/admin' : targetRoute, { replace: true })
    } catch (err) {
      if (mode === 'signup') trackSignUpError(err?.code || 'google_signup_failed', 'google')
      else trackLoginError(err?.code || 'google_login_failed', 'google')
      const msg = authError(err.code)
      setError(msg)
      showToast(msg, 'error')
    } finally {
      if (profilePendingRef) profilePendingRef.current = false
      setBusy(false)
    }
  }

  const passLengthOk = password.length >= 6
  const passMatchOk = confirmPassword.length > 0 && password === confirmPassword

  return (
    <div className="auth2-panel">
      {redirectTo === '/checkout' && (
        <div className="auth2-context-pill" role="status">
          <ShoppingBag size={14} aria-hidden="true" />
          <span>Sign in or create an account to complete checkout — your cart is saved.</span>
        </div>
      )}

      {/* Single clean Sign In / Create Account switch */}
      {mode !== 'forgot' && (
        <div className="auth2-mode-switch" role="tablist" aria-label="Sign in or create account">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            className={`auth2-mode-btn ${mode === 'login' ? 'auth2-mode-btn--active' : ''}`}
            onClick={() => switchMode('login')}
          >
            Sign In
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signup'}
            className={`auth2-mode-btn ${mode === 'signup' ? 'auth2-mode-btn--active' : ''}`}
            onClick={() => switchMode('signup')}
          >
            Create Account
          </button>
        </div>
      )}

      <AnimatePresence mode="wait">
        <motion.div
          key={mode}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.18 }}
        >
          {mode !== 'forgot' && (
            <>
              <button
                type="button"
                className="auth2-google-btn"
                onClick={handleGoogle}
                disabled={busy}
              >
                <GoogleMark />
                <span>{mode === 'signup' ? 'Sign up with Google' : 'Continue with Google'}</span>
              </button>
              <div className="auth2-divider">
                <span>or continue with email</span>
              </div>
            </>
          )}

          {mode === 'forgot' && (
            <p className="auth2-sub">
              Enter your registered email address and we will send you a secure password reset link.
            </p>
          )}

          <form className="auth2-form" onSubmit={handleSubmit} noValidate>
            {mode === 'signup' && (
              <Field
                id="custName"
                label="Full Name"
                icon={User}
                value={name}
                autoComplete="name"
                onChange={(e) => {
                  markSignUpStarted()
                  setName(e.target.value)
                  if (fieldErrors.name) setFieldErrors((p) => ({ ...p, name: '' }))
                }}
                placeholder="e.g. Aarav Sharma"
                errorText={fieldErrors.name}
              />
            )}

            <Field
              id="custEmail"
              label="Email Address"
              icon={Mail}
              type="email"
              value={email}
              autoComplete="email"
              onChange={(e) => {
                markSignUpStarted()
                setEmail(e.target.value)
                if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: '' }))
              }}
              placeholder="you@example.com"
              errorText={fieldErrors.email}
            />

            {mode !== 'forgot' && (
              <Field
                id="custPassword"
                label="Password"
                icon={Lock}
                type="password"
                value={password}
                onChange={(e) => {
                  markSignUpStarted()
                  setPassword(e.target.value)
                  if (fieldErrors.password) setFieldErrors((p) => ({ ...p, password: '' }))
                }}
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                placeholder={mode === 'signup' ? 'Min. 6 characters' : 'Enter your password'}
                errorText={fieldErrors.password}
                labelAction={
                  mode === 'login' ? (
                    <button
                      type="button"
                      className="auth2-inline-link"
                      onClick={() => switchMode('forgot')}
                    >
                      Forgot password?
                    </button>
                  ) : null
                }
              />
            )}

            {mode === 'signup' && (
              <>
                <Field
                  id="custConfirmPassword"
                  label="Confirm Password"
                  icon={Lock}
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => {
                    markSignUpStarted()
                    setConfirmPassword(e.target.value)
                    if (fieldErrors.confirmPassword) {
                      setFieldErrors((p) => ({ ...p, confirmPassword: '' }))
                    }
                  }}
                  autoComplete="new-password"
                  placeholder="Re-enter your password"
                  errorText={fieldErrors.confirmPassword}
                />

                <div className="auth2-pass-hints" aria-live="polite">
                  <span className={passLengthOk ? 'is-ok' : ''}>
                    <Check size={12} aria-hidden="true" /> At least 6 characters
                  </span>
                  <span className={passMatchOk ? 'is-ok' : ''}>
                    <Check size={12} aria-hidden="true" /> Passwords match
                  </span>
                </div>

                <div className="auth2-consent-wrap">
                  <label className="auth2-consent-check" htmlFor="signupAgeConsent">
                    <input
                      id="signupAgeConsent"
                      name="ageConsent"
                      type="checkbox"
                      checked={ageConsent}
                      onChange={(e) => {
                        setAgeConsent(e.target.checked)
                        if (fieldErrors.ageConsent) {
                          setFieldErrors((p) => ({ ...p, ageConsent: '' }))
                        }
                      }}
                    />
                    <span>
                      I confirm I am <strong>18 years or older</strong> (or a parent/guardian purchasing for children) and agree to the{' '}
                      <Link to="/terms">Terms</Link> and <Link to="/privacy-policy">Privacy Policy</Link>.
                    </span>
                  </label>
                  {fieldErrors.ageConsent && (
                    <span className="auth2-field-error" role="alert">
                      {fieldErrors.ageConsent}
                    </span>
                  )}
                </div>
              </>
            )}

            {error && (
              <div className="auth2-error" role="alert">
                <AlertCircle size={16} aria-hidden="true" style={{ flexShrink: 0, marginTop: '1px' }} />
                <span>{error}</span>
              </div>
            )}
            {success && (
              <div className="auth2-success" role="status">
                <CheckCircle2 size={16} aria-hidden="true" style={{ flexShrink: 0, marginTop: '1px' }} />
                <span>{success}</span>
              </div>
            )}

            <button type="submit" className="auth2-btn auth2-btn--green" disabled={busy}>
              {busy ? (
                <span className="auth2-spinner" />
              ) : (
                <>
                  <span>
                    {mode === 'login'
                      ? 'Sign In'
                      : mode === 'signup'
                      ? 'Create Free Account'
                      : 'Send Reset Link'}
                  </span>
                  <ArrowRight size={15} aria-hidden="true" />
                </>
              )}
            </button>
          </form>

          <div className="auth2-switch-prompt">
            {mode === 'login' && (
              <>
                <span>New to Protect Gummies?</span>{' '}
                <button type="button" className="auth2-inline-link" onClick={() => switchMode('signup')}>
                  Create an account
                </button>
              </>
            )}
            {mode === 'signup' && (
              <>
                <span>Already have an account?</span>{' '}
                <button type="button" className="auth2-inline-link" onClick={() => switchMode('login')}>
                  Sign in
                </button>
              </>
            )}
            {mode === 'forgot' && (
              <button type="button" className="auth2-inline-link" onClick={() => switchMode('login')}>
                Back to Sign In
              </button>
            )}
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  )
}

function AdminPanel({ navigate }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const handleSubmit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const result = await signInWithEmailAndPassword(auth, email.trim(), password)
      const allowed = await checkIsAdminUser(result.user, db)
      if (!allowed) {
        await auth.signOut()
        setError('This account does not have staff or admin privileges.')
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
      setError(authError(err.code))
      setBusy(false)
    }
  }

  return (
    <div className="auth2-panel auth2-panel--admin">
      <div className="auth2-admin-badge">
        <ShieldCheck size={22} className="auth2-admin-badge__icon" aria-hidden="true" />
        <div>
          <strong>Staff &amp; Admin Portal</strong>
          <p>Restricted to authorised team members</p>
        </div>
      </div>

      <button
        type="button"
        className="auth2-google-btn"
        onClick={handleGoogleAdmin}
        disabled={busy}
      >
        <GoogleMark />
        <span>Continue with Google</span>
      </button>

      <div className="auth2-divider">
        <span>or sign in with email</span>
      </div>

      <form className="auth2-form" onSubmit={handleSubmit} noValidate>
        <Field
          id="adminEmail"
          label="Work Email"
          icon={Mail}
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="name@protectgummies.com"
        />
        <Field
          id="adminPassword"
          label="Password"
          icon={Lock}
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Enter your password"
        />

        {error && (
          <div className="auth2-error" role="alert">
            <AlertCircle size={16} aria-hidden="true" style={{ flexShrink: 0, marginTop: '1px' }} />
            <span>{error}</span>
          </div>
        )}

        <button type="submit" className="auth2-btn auth2-btn--gold" disabled={busy}>
          {busy ? (
            <span className="auth2-spinner auth2-spinner--dark" />
          ) : (
            <>
              <ShieldCheck size={16} aria-hidden="true" />
              <span>Sign In to Dashboard</span>
            </>
          )}
        </button>
      </form>
    </div>
  )
}

export default function AuthPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams] = useSearchParams()
  const isAdminDeepLink = searchParams.get('tab') === 'admin'
  const initialMode =
    searchParams.get('mode') === 'signup' || location.pathname === '/signup' ? 'signup' : 'login'
  const redirectTo = getSafeRedirect(searchParams)
  const profilePendingRef = useRef(false)

  useEffect(() => {
    const unsub = auth.onAuthStateChanged(async (user) => {
      if (!user || profilePendingRef.current) return
      const admin = await checkIsAdminUser(user, db)
      if (admin && !redirectTo) navigate('/admin', { replace: true })
      else navigate(redirectTo || '/dashboard', { replace: true })
    })
    return () => unsub()
  }, [navigate, redirectTo])

  return (
    <div className="auth2-page">
      <div className="auth2-bg" aria-hidden="true">
        <div className="auth2-bg__blob auth2-bg__blob--1" />
        <div className="auth2-bg__blob auth2-bg__blob--2" />
      </div>

      <motion.div
        className="auth2-card"
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: 'easeOut' }}
      >
        <div className="auth2-header">
          <Link to="/" className="auth2-logo-container" aria-label="Protect Gummies Home">
            <img src="/images/protect-logo.png" alt="Protect Gummies" className="auth2-logo-centered-img" />
          </Link>
          <h1 className="auth2-title">
            {isAdminDeepLink ? 'Team Sign In' : 'Welcome to Protect'}
          </h1>
          <p className="auth2-tagline">
            {isAdminDeepLink
              ? 'Access your Protect Life Sciences operations & management suite.'
              : 'Manage your orders, track deliveries, and enjoy faster checkout.'}
          </p>
        </div>

        {isAdminDeepLink ? (
          <AdminPanel navigate={navigate} />
        ) : (
          <CustomerPanel
            navigate={navigate}
            redirectTo={redirectTo}
            profilePendingRef={profilePendingRef}
            initialMode={initialMode}
          />
        )}

        <div className="auth2-footer-note">
          {isAdminDeepLink ? (
            <Link to="/login">Customer Sign In →</Link>
          ) : (
            <span>
              Team member? <Link to="/admin-login">Staff Login</Link>
            </span>
          )}
        </div>
      </motion.div>
    </div>
  )
}
