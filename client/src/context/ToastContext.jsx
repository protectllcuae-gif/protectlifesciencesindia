import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react'

const ToastContext = createContext(null)

const ICON_BY_TYPE = {
  success: CheckCircle2,
  info: Info,
  warning: AlertTriangle,
  error: AlertCircle,
}

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])
  const timersRef = useRef(new Map())

  const dismissToast = useCallback((id) => {
    const timer = timersRef.current.get(id)
    if (timer) {
      clearTimeout(timer)
      timersRef.current.delete(id)
    }
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }, [])

  const showToast = useCallback(
    (message, type = 'success', options = {}) => {
      const text = String(message || '').trim()
      if (!text) return ''
      const duration = typeof options.duration === 'number' ? options.duration : 3400
      const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
      const safeType = ICON_BY_TYPE[type] ? type : 'info'

      setToasts((prev) => {
        const next = [...prev, { id, message: text, type: safeType, title: options.title || '' }]
        return next.slice(-3)
      })

      if (duration > 0) {
        const timer = setTimeout(() => {
          dismissToast(id)
        }, duration)
        timersRef.current.set(id, timer)
      }
      return id
    },
    [dismissToast]
  )

  useEffect(() => {
    const mapRef = timersRef.current
    return () => {
      mapRef.forEach((timer) => clearTimeout(timer))
      mapRef.clear()
    }
  }, [])

  return (
    <ToastContext.Provider value={{ showToast, dismissToast }}>
      {children}
      <div
        className="pls-toast-stack"
        role="region"
        aria-label="Notifications"
        aria-live="polite"
        aria-atomic="false"
      >
        {toasts.map((toast) => {
          const Icon = ICON_BY_TYPE[toast.type] || Info
          return (
            <div
              key={toast.id}
              className={`pls-toast pls-toast--${toast.type}`}
              role={toast.type === 'error' ? 'alert' : 'status'}
            >
              <span className="pls-toast__icon" aria-hidden="true">
                <Icon size={17} />
              </span>
              <div className="pls-toast__body">
                {toast.title && <strong className="pls-toast__title">{toast.title}</strong>}
                <span className="pls-toast__msg">{toast.message}</span>
              </div>
              <button
                type="button"
                className="pls-toast__close"
                onClick={() => dismissToast(toast.id)}
                aria-label="Dismiss notification"
              >
                <X size={14} />
              </button>
            </div>
          )
        })}
      </div>
    </ToastContext.Provider>
  )
}

const NOOP_TOAST = {
  showToast: () => '',
  dismissToast: () => {},
}

export function useToast() {
  const ctx = useContext(ToastContext)
  return ctx || NOOP_TOAST
}
