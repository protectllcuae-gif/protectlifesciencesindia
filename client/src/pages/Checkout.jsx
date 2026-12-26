import React, { useState, useEffect, useRef } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import { auth, db } from '../firebase'
import { collection, addDoc, doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore'

function loadRazorpayScript() {
  return new Promise((resolve) => {
    if (window.Razorpay) {
      resolve(true)
      return
    }
    const script = document.createElement('script')
    script.src = 'https://checkout.razorpay.com/v1/checkout.js'
    script.async = true
    script.onload = () => resolve(true)
    script.onerror = () => resolve(false)
    document.body.appendChild(script)
  })
}

import {
  getAttribution,
  getVisitorSessionContext,
  trackAddPaymentInfo,
  trackAddShippingInfo,
  trackCheckoutFormStart,
  trackCheckoutValidationError,
  trackInitiateCheckout,
  trackPaymentFailed,
  trackPurchase,
} from '../utils/tracking'
import { syncCartSessionToFirestore } from '../utils/sessionSync'
import { useCampaign } from '../context/CampaignContext'
import EarlyAccessSection from '../components/EarlyAccessSection'
import { useProducts } from '../context/ProductContext'
import PaymentStatusModal from '../components/PaymentStatusModal'
import {
  CheckoutFlowError,
  validateCheckoutForm,
  mapPaymentFailureToPopup,
} from '../utils/paymentErrors'
import { adjustProductStockForOrder, createOrderAtomic, validateCartStock } from '../utils/inventory'
import OrderThankYou from '../components/OrderThankYou'
import { useToast } from '../context/ToastContext'

const INDIAN_STATES_AND_UTS = [
  'Andaman and Nicobar Islands',
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chandigarh',
  'Chhattisgarh',
  'Dadra and Nagar Haveli and Daman and Diu',
  'Delhi',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jammu and Kashmir',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Ladakh',
  'Lakshadweep',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Puducherry',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
]

export default function Checkout() {
  const outletCtx = useOutletContext() || { cart: [] }
  const { cart, clearCart, currentUser } = outletCtx
  const authReady = outletCtx.authReady !== false
  const { activePhase } = useCampaign()
  const { products: catalogProducts } = useProducts()
  const { showToast } = useToast()

  const [form, setForm] = useState({
    name: currentUser?.displayName || '',
    email: currentUser?.email || '',
    phone: '',
    address: '',
    city: '',
    pincode: '',
    state: 'Maharashtra',
  })
  const [paymentMethod, setPaymentMethod] = useState('whatsapp')
  const [whatsappOptIn, setWhatsappOptIn] = useState(true)
  const [hdfcConfig, setHdfcConfig] = useState({ configured: false, mode: 'test', primary: false })
  const [hdfcVerifying, setHdfcVerifying] = useState(false)
  const [razorpayConfig, setRazorpayConfig] = useState({ keyId: null, configured: false })
  const [deliveryCheck, setDeliveryCheck] = useState({ loading: false, status: 'idle', summary: '', minTat: null })
  const hdfcVerifyHandledRef = useRef(false)
  const [couponInput, setCouponInput] = useState('')
  const [appliedCoupon, setAppliedCoupon] = useState('')
  const [appliedCouponData, setAppliedCouponData] = useState(null)
  const [couponMessage, setCouponMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [placedOrderInfo, setPlacedOrderInfo] = useState(null)
  const [whatsappLink, setWhatsappLink] = useState('')
  const [error, setError] = useState('')
  const [statusModal, setStatusModal] = useState(null)
  const [pendingPaidOrder, setPendingPaidOrder] = useState(null)
  const submitLockRef = useRef(false)
  const codAttemptIdRef = useRef(`cod_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`)
  const checkoutStartTrackedRef = useRef(false)
  const formStartTrackedRef = useRef(false)
  const deliveryCompletedTrackedRef = useRef(false)
  const savedAddressLoadedRef = useRef(false)

  useEffect(() => {
    if (!currentUser) return
    setForm((prev) => ({
      ...prev,
      name: prev.name || currentUser.displayName || '',
      email: prev.email || currentUser.email || '',
    }))

    const isVitest = Boolean(import.meta.env?.VITEST || import.meta.env?.MODE === 'test')
    if (isVitest || !currentUser.uid || savedAddressLoadedRef.current) return
    savedAddressLoadedRef.current = true

    getDoc(doc(db, 'customers', currentUser.uid))
      .then((snap) => {
        if (!snap?.exists?.()) return
        const saved = snap.data() || {}
        if (!saved.address && !saved.phone && !saved.pincode) return
        setForm((prev) => ({
          ...prev,
          name: prev.name || saved.name || '',
          phone: prev.phone || saved.phone || '',
          address: prev.address || saved.address || '',
          city: prev.city || saved.city || '',
          state: prev.state || saved.state || 'Maharashtra',
          pincode: prev.pincode || saved.pincode || '',
        }))
        showToast('Saved shipping address loaded from My Account.', 'info')
      })
      .catch(() => {})
  }, [currentUser])

  useEffect(() => {
    try {
      const savedRecovery = localStorage.getItem('pls_pending_paid_order')
      if (savedRecovery) {
        const parsed = JSON.parse(savedRecovery)
        if (parsed?.payload && parsed?.paymentId) {
          setPendingPaidOrder(parsed)
          const gatewayLabel = String(parsed.payload.paymentMethod || '').startsWith('HDFC')
            ? 'HDFC SmartGateway'
            : 'Razorpay'
          setStatusModal(
            mapPaymentFailureToPopup(
              new CheckoutFlowError(
                'DB_SAVE_AFTER_PAYMENT_FAILED',
                `You have a verified ${gatewayLabel} payment awaiting order confirmation.`,
                {
                  paymentId: parsed.paymentId,
                  razorpayOrderId: parsed.razorpayOrderId,
                }
              ),
              {
                grandTotal: parsed.payload.total || 0,
                name: parsed.payload.name || '',
                phone: parsed.payload.phone || '',
                whatsappNumber: import.meta.env.VITE_WHATSAPP_NUMBER,
              }
            )
          )
        }
      }
    } catch {
      // ignore invalid storage recovery payload
    }
  }, [])

  useEffect(() => {
    let active = true
    const applyFallbackRazorpay = () => {
      fetch('/api/config/razorpay-key')
        .then((res) => (res.ok ? res.json() : { configured: false, keyId: null }))
        .then((data) => {
          if (!active) return
          setRazorpayConfig(data)
          setPaymentMethod(data.configured ? 'razorpay' : 'whatsapp')
        })
        .catch(() => {
          if (!active) return
          setRazorpayConfig({ keyId: null, configured: false })
          setPaymentMethod('whatsapp')
        })
    }

    fetch('/api/config/payment-gateways')
      .then((res) => (res.ok ? res.json() : {}))
      .then((data) => {
        if (!active) return
        if (data?.hdfc && data?.razorpay) {
          setHdfcConfig(data.hdfc)
          setRazorpayConfig(data.razorpay)
          if (data.hdfc.configured && data.hdfc.primary) {
            setPaymentMethod('hdfc')
          } else if (data.razorpay.configured) {
            setPaymentMethod('razorpay')
          } else {
            setPaymentMethod('whatsapp')
          }
          return
        }
        applyFallbackRazorpay()
      })
      .catch(() => applyFallbackRazorpay())

    return () => {
      active = false
    }
  }, [])

  const total = cart ? cart.reduce((s, i) => s + i.price * i.quantity, 0) : 0
  const discount = appliedCouponData
    ? appliedCouponData.type === 'fixed'
      ? Math.min(total, Number(appliedCouponData.discount) || 0)
      : Math.round(total * ((Number(appliedCouponData.discount) || 0) / 100))
    : appliedCoupon === 'LAUNCH25'
    ? Math.round(total * 0.25)
    : appliedCoupon === 'PROTECT10'
    ? Math.round(total * 0.1)
    : 0
  const shipping = total >= 999 ? 0 : 99
  const grandTotal = Math.max(0, total + shipping - discount)

  const handleChange = (e) => {
    if (!formStartTrackedRef.current) {
      formStartTrackedRef.current = true
      trackCheckoutFormStart()
    }
    const nextForm = { ...form, [e.target.name]: e.target.value }
    setForm(nextForm)
    if (!deliveryCompletedTrackedRef.current && validateCheckoutForm(nextForm).valid) {
      deliveryCompletedTrackedRef.current = true
      trackAddShippingInfo({ items: cart, total: grandTotal, coupon: appliedCoupon || null })
      syncCartSessionToFirestore({
        items: cart,
        stage: 'delivery_completed',
        status: 'active_cart',
        user: currentUser,
        email: nextForm.email,
        phone: nextForm.phone,
        marketingConsent: whatsappOptIn,
      })
    }
  }

  useEffect(() => {
    if (activePhase.allowPurchase && cart && cart.length > 0 && !checkoutStartTrackedRef.current) {
      checkoutStartTrackedRef.current = true
      trackInitiateCheckout({ items: cart, total: grandTotal, coupon: appliedCoupon || null })
      syncCartSessionToFirestore({
        items: cart,
        stage: 'checkout_started',
        status: 'active_cart',
        user: currentUser,
        email: form.email,
        phone: form.phone,
        marketingConsent: whatsappOptIn,
      })
    }
  }, [activePhase.allowPurchase, cart?.length])

  useEffect(() => {
    const cleanPin = String(form.pincode || '').trim()
    if (!/^[1-9][0-9]{5}$/.test(cleanPin) || !cart || cart.length === 0) {
      setDeliveryCheck({ loading: false, status: 'idle', summary: '', minTat: null })
      return undefined
    }
    let cancelled = false
    const timer = setTimeout(async () => {
      setDeliveryCheck((prev) => ({ ...prev, loading: true }))
      try {
        const res = await fetch('/api/bigship/rates', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            destPincode: cleanPin,
            invoiceValue: Math.max(1, Math.round(grandTotal || total || 580)),
            isCod: paymentMethod === 'whatsapp',
            items: cart,
          }),
        })
        if (cancelled || !res.ok) {
          if (!cancelled) setDeliveryCheck({ loading: false, status: 'idle', summary: '', minTat: null })
          return
        }
        const data = await res.json().catch(() => ({}))
        if (!data?.configured || !Array.isArray(data.rates)) {
          if (!cancelled) setDeliveryCheck({ loading: false, status: 'idle', summary: '', minTat: null })
          return
        }
        if (data.rates.length === 0) {
          if (!cancelled) {
            setDeliveryCheck({
              loading: false,
              status: 'unserviceable',
              summary: `Delivery via courier partners is unavailable for pincode ${cleanPin}. Please double-check your pincode.`,
              minTat: null,
            })
          }
          return
        }
        const validTats = data.rates.map((r) => Number(r.tat)).filter((t) => Number.isFinite(t) && t > 0)
        const minTat = validTats.length > 0 ? Math.min(...validTats) : null
        const fastestLabel = minTat ? `Est. ${minTat}–${minTat + 2} days delivery` : 'Courier delivery available'
        if (!cancelled) {
          setDeliveryCheck({
            loading: false,
            status: 'serviceable',
            summary: `✓ Serviceable to ${cleanPin} (${fastestLabel} · ${data.rates.length} courier options)`,
            minTat,
          })
        }
      } catch {
        if (!cancelled) setDeliveryCheck({ loading: false, status: 'idle', summary: '', minTat: null })
      }
    }, 350)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [form.pincode, paymentMethod, grandTotal, total, cart])

  const handleApplyCoupon = async () => {
    const code = couponInput.trim().toUpperCase()
    if (!code) return
    try {
      const snap = await getDoc(doc(db, 'coupons', code))
      if (snap?.exists?.()) {
        const couponDoc = snap.data()
        if (couponDoc.active === false) {
          setAppliedCoupon('')
          setAppliedCouponData(null)
          setCouponMessage('This coupon is currently inactive.')
          showToast('This coupon is currently inactive.', 'warning')
          return
        }
        const maxUses = Number(couponDoc.maxUses) || 0
        const usedCount = Number(couponDoc.usedCount) || 0
        if (maxUses > 0 && usedCount >= maxUses) {
          setAppliedCoupon('')
          setAppliedCouponData(null)
          setCouponMessage('This coupon has reached its maximum usage limit.')
          showToast('This coupon has reached its usage limit.', 'warning')
          return
        }
        if (couponDoc.minOrder && total < Number(couponDoc.minOrder)) {
          setAppliedCoupon('')
          setAppliedCouponData(null)
          const minMsg = `Minimum order of ₹${couponDoc.minOrder} required for ${code}.`
          setCouponMessage(minMsg)
          showToast(minMsg, 'warning')
          return
        }
        setAppliedCoupon(code)
        setAppliedCouponData(couponDoc)
        const appliedMsg = `${code} applied (${couponDoc.type === 'fixed' ? `₹${couponDoc.discount} off` : `${couponDoc.discount}% off`})`
        setCouponMessage(`✓ ${appliedMsg}`)
        showToast(appliedMsg, 'success')
        return
      }
    } catch (err) {
      console.error('Coupon lookup error:', err)
    }
    if (code === 'LAUNCH25') {
      setAppliedCoupon('LAUNCH25')
      setAppliedCouponData({ code: 'LAUNCH25', type: 'percentage', discount: 25 })
      setCouponMessage('✓ LAUNCH25 applied (25% Launch Offer)')
      showToast('LAUNCH25 applied — 25% off!', 'success')
      return
    }
    if (code === 'PROTECT10') {
      setAppliedCoupon('PROTECT10')
      setAppliedCouponData({ code: 'PROTECT10', type: 'percentage', discount: 10 })
      setCouponMessage('✓ PROTECT10 applied (10% Off)')
      showToast('PROTECT10 applied — 10% off!', 'success')
      return
    }
    setAppliedCoupon('')
    setAppliedCouponData(null)
    setCouponMessage('Invalid coupon code. Try LAUNCH25 or PROTECT10.')
    showToast('Invalid coupon code. Try LAUNCH25 or PROTECT10.', 'warning')
  }

  const buildOrderPayload = (extraFields = {}) => ({
    ...form,
    customerName: form.name,
    customerEmail: form.email,
    customerPhone: form.phone,
    items: cart,
    subtotal: total,
    shipping,
    discount,
    couponCode: appliedCoupon || null,
    total: grandTotal,
    userId: currentUser?.uid || null,
    whatsappOptIn: Boolean(whatsappOptIn),
    sessionId: getVisitorSessionContext().session_id,
    deliveryStatus: 'unshipped',
    codRemittanceStatus: extraFields.paymentStatus === 'paid' ? 'not_applicable' : 'pending_delivery',
    ...getAttribution(),
    ...extraFields,
  })

  const saveOrderToFirestore = async (extraFields = {}, basePayload = null) => {
    const payload = basePayload || buildOrderPayload(extraFields)
    const attemptOrderId =
      extraFields?.paymentId || basePayload?.paymentId || payload.paymentId || codAttemptIdRef.current

    // Authoritative server-side order creation + atomic stock deduction
    const activeUser = currentUser || auth.currentUser
    let idToken = ''
    try {
      if (typeof activeUser?.getIdToken === 'function') {
        idToken = await activeUser.getIdToken()
      }
    } catch {
      idToken = ''
    }

    if (idToken) {
      let serverRes = null
      try {
        serverRes = await fetch('/api/orders/create', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            ...payload,
            orderDocId: attemptOrderId,
          }),
        })
      } catch {
        serverRes = null
      }

      if (serverRes) {
        const serverData = await serverRes.json().catch(() => ({}))
        if (serverRes.ok && serverData?.ok && serverData?.orderId) {
          try {
            localStorage.removeItem('pls_products_cache')
          } catch {
            // ignore
          }
          if (currentUser?.uid && payload.address && payload.pincode) {
            setDoc(
              doc(db, 'customers', currentUser.uid),
              {
                name: String(payload.name || '').slice(0, 120),
                email: String(payload.email || currentUser.email || '').toLowerCase(),
                phone: String(payload.phone || '').slice(0, 30),
                address: String(payload.address || '').slice(0, 480),
                city: String(payload.city || '').slice(0, 120),
                state: String(payload.state || 'Maharashtra').slice(0, 120),
                pincode: String(payload.pincode || '').slice(0, 20),
                role: 'customer',
                updatedAt: serverTimestamp(),
              },
              { merge: true }
            ).catch(() => {})
          }
          return serverData.orderId
        }
        if (serverRes.status === 409 && serverData?.code === 'INSUFFICIENT_STOCK') {
          throw new CheckoutFlowError(
            'INSUFFICIENT_STOCK',
            serverData.error || 'Insufficient stock available.'
          )
        }
        if (serverRes.status !== 503 || serverData?.code !== 'SERVER_ADMIN_UNCONFIGURED') {
          if (serverRes.status >= 400 && serverRes.status < 500) {
            throw new CheckoutFlowError(
              serverData?.code || 'ORDER_VALIDATION_ERROR',
              serverData?.error || 'Unable to verify order details.'
            )
          }
        }
      }
    }

    try {
      const atomicResult = await createOrderAtomic(payload, {
        orderDocId: attemptOrderId,
        productsList: catalogProducts,
        allowBackorderOnPaid: payload.paymentStatus === 'paid',
      })
      if (idToken && !atomicResult.alreadyExists && !import.meta.env?.VITEST) {
        fetch('/api/email/notify', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            type: 'order_confirmed',
            order: { ...payload, orderId: atomicResult.orderId },
          }),
        }).catch(() => {})
      }
      return atomicResult.orderId
    } catch (atomicErr) {
      if (atomicErr?.code === 'INSUFFICIENT_STOCK') {
        const itemDetail = atomicErr.insufficient?.[0]
        const msg = itemDetail
          ? itemDetail.available <= 0
            ? `${itemDetail.name} is currently out of stock.`
            : `${itemDetail.name} only has ${itemDetail.available} unit(s) left in stock (requested ${itemDetail.requested}).`
          : atomicErr.message || 'Insufficient stock available.'
        throw new CheckoutFlowError('INSUFFICIENT_STOCK', msg)
      }
      if (atomicErr?.code !== 'TX_CREATE_UNSUPPORTED') {
        throw atomicErr
      }
    }

    let didDeductStock = Boolean(payload.stockDeducted)

    if (!didDeductStock) {
      try {
        const stockResult = await adjustProductStockForOrder(payload.items || cart, -1, {
          productsList: catalogProducts,
        })
        didDeductStock = Boolean(stockResult?.adjusted)
      } catch (stockErr) {
        console.warn('Inventory deduction skipped or failed cleanly:', stockErr)
      }
    }

    try {
      const docRef = await addDoc(collection(db, 'orders'), {
        ...payload,
        stockDeducted: didDeductStock,
        stockRestored: false,
        createdAt: serverTimestamp(),
      })
      return docRef.id
    } catch (saveErr) {
      if (didDeductStock && !payload.stockDeducted) {
        await adjustProductStockForOrder(payload.items || cart, 1, {
          productsList: catalogProducts,
        }).catch(() => {})
      }
      throw saveErr
    }
  }

  const trySavePaidOrderWithRetry = async (extraFields, basePayload = null) => {
    const payload = basePayload || buildOrderPayload(extraFields)
    try {
      return await saveOrderToFirestore(extraFields, payload)
    } catch {
      await new Promise((r) => setTimeout(r, 350))
      return await saveOrderToFirestore(extraFields, payload)
    }
  }

  const buildWhatsappUrl = () => {
    const rawNumber = import.meta.env.VITE_WHATSAPP_NUMBER || '917385060011'
    const cleanNumber = rawNumber.replace(/\D/g, '')
    const orderMessage = `*New Order Placed!*\n\n*Customer Details:*\n- *Name:* ${form.name}\n- *Phone:* ${form.phone}\n- *Email:* ${form.email}\n- *Address:* ${form.address}, ${form.city}, ${form.state} - ${form.pincode}\n\n*Order Items:*\n${cart.map((item) => `• ${item.name} × ${item.quantity} (₹${item.price.toLocaleString()})`).join('\n')}\n\n*Subtotal:* ₹${total.toLocaleString()}\n*Discount:* -₹${discount.toLocaleString()}\n*Shipping:* ${shipping === 0 ? 'Free' : `₹${shipping}`}\n*Total Amount:* *₹${grandTotal.toLocaleString()}*\n\nPlease confirm my order. Thank you!`
    return `https://api.whatsapp.com/send?phone=${cleanNumber}&text=${encodeURIComponent(orderMessage)}`
  }

  const handleHdfcCheckout = async () => {
    const clientOrderRef = `PLS${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 6).toUpperCase()}`.slice(0, 21)
    let sessionRes
    try {
      sessionRes = await fetch('/api/hdfc/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cart,
          couponCode: appliedCoupon || null,
          orderId: clientOrderRef,
          customer: {
            id: currentUser?.uid || form.phone || form.email,
            name: form.name,
            email: form.email,
            phone: form.phone,
          },
        }),
      })
    } catch {
      throw new CheckoutFlowError(
        'NETWORK_ERROR',
        'Network error while connecting to HDFC SmartGateway.'
      )
    }

    const sessionData = await sessionRes.json().catch(() => ({}))
    if (!sessionRes.ok || !sessionData.sessionUrl) {
      const code =
        sessionRes.status === 429
          ? 'RATE_LIMITED'
          : sessionRes.status === 400
          ? 'ORDER_VALIDATION_ERROR'
          : 'GATEWAY_AUTH_OR_SERVER'
      throw new CheckoutFlowError(code, sessionData.error || 'Could not initialize HDFC SmartGateway session.', {
        httpStatus: sessionRes.status,
      })
    }

    const verifiedTotals = {}
    if (typeof sessionData.subtotal === 'number') verifiedTotals.subtotal = sessionData.subtotal
    if (typeof sessionData.discount === 'number') verifiedTotals.discount = sessionData.discount
    if (typeof sessionData.shipping === 'number') verifiedTotals.shipping = sessionData.shipping
    if (typeof sessionData.finalAmount === 'number') verifiedTotals.total = sessionData.finalAmount

    const pendingPayload = buildOrderPayload({
      status: 'Processing',
      paymentStatus: 'paid',
      paymentMethod: 'HDFC SmartGateway',
      hdfcOrderId: sessionData.orderId,
      ...verifiedTotals,
    })

    try {
      const pendingJson = JSON.stringify({
        orderId: sessionData.orderId,
        sessionToken: sessionData.sessionToken || '',
        payload: pendingPayload,
        createdAt: Date.now(),
      })
      sessionStorage.setItem('pls_pending_hdfc_order', pendingJson)
    } catch {
      // ignore storage errors
    }

    if (typeof sessionData.onRedirect === 'function') {
      sessionData.onRedirect(sessionData.sessionUrl)
    } else if (
      typeof sessionData.sessionUrl === 'string' &&
      /^https:\/\/smartgateway\.hdfc(bank\.com|uat\.bank\.in)\//i.test(sessionData.sessionUrl)
    ) {
      window.location.assign(sessionData.sessionUrl)
    } else {
      throw new CheckoutFlowError(
        'GATEWAY_AUTH_OR_SERVER',
        'Invalid payment gateway redirect URL received. Please try again.'
      )
    }
    return { redirected: true, orderId: sessionData.orderId }
  }

  useEffect(() => {
    if (!authReady) return
    const params = new URLSearchParams(window.location.search)
    const returnedOrderId = params.get('hdfc_order_id')
    const returnedStatus = params.get('hdfc_status') || ''

    let stashed = null
    try {
      const raw =
        sessionStorage.getItem('pls_pending_hdfc_order') ||
        localStorage.getItem('pls_pending_hdfc_order')
      if (raw) {
        const parsed = JSON.parse(raw)
        if (returnedOrderId) {
          if (parsed?.orderId === returnedOrderId || parsed?.payload) {
            stashed = parsed
          }
        } else if (
          parsed?.orderId &&
          parsed?.payload &&
          (!parsed.createdAt || Date.now() - Number(parsed.createdAt) < 12 * 60 * 60 * 1000)
        ) {
          stashed = parsed
        }
      }
    } catch {
      // ignore storage parse error
    }

    const targetOrderId = returnedOrderId || stashed?.orderId || ''
    if (!targetOrderId || hdfcVerifyHandledRef.current) return
    hdfcVerifyHandledRef.current = true
    const silentIfAbandoned = !returnedOrderId

    if (returnedOrderId) {
      try {
        window.history.replaceState({}, '', '/checkout')
      } catch {
        // ignore history errors
      }
    }

    if (stashed?.payload && !silentIfAbandoned) {
      setForm((prev) => ({
        name: stashed.payload.name || prev.name || '',
        email: stashed.payload.email || prev.email || '',
        phone: stashed.payload.phone || prev.phone || '',
        address: stashed.payload.address || prev.address || '',
        city: stashed.payload.city || prev.city || '',
        pincode: stashed.payload.pincode || prev.pincode || '',
        state: stashed.payload.state || prev.state || 'Maharashtra',
      }))
      setPaymentMethod('hdfc')
    }

    if (!silentIfAbandoned) {
      setHdfcVerifying(true)
      setLoading(true)
    }

    ;(async () => {
      try {
        const verifyRes = await fetch('/api/hdfc/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            orderId: targetOrderId,
            sessionToken: stashed?.sessionToken || '',
            returnedStatus,
          }),
        })
        const verifyData = await verifyRes.json().catch(() => ({}))

        if (!verifyRes.ok || !verifyData.verified) {
          if (verifyRes.status < 500 && !verifyData.isPending) {
            try {
              localStorage.removeItem('pls_pending_hdfc_order')
            } catch {
              // ignore
            }
          } else if (verifyRes.status >= 500 && silentIfAbandoned && stashed) {
            try {
              const attempts = Number(stashed.timeoutAttempts || 0) + 1
              if (!stashed.createdAt || attempts >= 2) {
                localStorage.removeItem('pls_pending_hdfc_order')
              } else {
                localStorage.setItem(
                  'pls_pending_hdfc_order',
                  JSON.stringify({ ...stashed, timeoutAttempts: attempts })
                )
              }
            } catch {
              // ignore
            }
          }
          if (silentIfAbandoned && (!verifyData.isPending || verifyRes.status >= 500)) {
            return
          }
          const errCode = verifyData.isCancelled
            ? 'PAYMENT_CANCELLED'
            : verifyData.isPending || verifyRes.status === 504
            ? 'PAYMENT_PENDING_VERIFICATION'
            : 'PAYMENT_BANK_FAILED'
          const flowErr = new CheckoutFlowError(
            errCode,
            verifyData.message || 'Payment could not be completed via HDFC SmartGateway.',
            {
              description: verifyData.message,
              paymentId: verifyData.paymentId || '',
              razorpayOrderId: targetOrderId,
            }
          )
          setError(flowErr.message)
          setStatusModal(
            mapPaymentFailureToPopup(flowErr, {
              grandTotal: stashed?.payload?.total || grandTotal,
              name: stashed?.payload?.name || '',
              phone: stashed?.payload?.phone || '',
              whatsappNumber: import.meta.env.VITE_WHATSAPP_NUMBER,
            })
          )
          return
        }

        const paidTotal = Number(verifyData.amount || stashed?.payload?.total || grandTotal)
        const basePayload = stashed?.payload || buildOrderPayload({})
        const paidExtras = {
          status: 'Processing',
          paymentStatus: 'paid',
          paymentMethod: verifyData.paymentMethod
            ? `HDFC SmartGateway (${verifyData.paymentMethod})`
            : 'HDFC SmartGateway',
          paymentId: verifyData.paymentId || targetOrderId,
          hdfcOrderId: targetOrderId,
          verificationToken: verifyData.verificationToken || null,
          paidAmount: paidTotal,
          paidAmountPaise: verifyData.paidAmountPaise || Math.round(paidTotal * 100),
          total: paidTotal,
        }
        const finalPayload = { ...basePayload, ...paidExtras }

        let firestoreId
        try {
          firestoreId = await trySavePaidOrderWithRetry(paidExtras, finalPayload)
        } catch {
          const recoveryState = {
            payload: finalPayload,
            paymentId: verifyData.paymentId || targetOrderId,
            razorpayOrderId: targetOrderId,
          }
          try {
            localStorage.setItem('pls_pending_paid_order', JSON.stringify(recoveryState))
            localStorage.removeItem('pls_pending_hdfc_order')
          } catch {
            // ignore
          }
          setPendingPaidOrder(recoveryState)
          const dbErr = new CheckoutFlowError(
            'DB_SAVE_AFTER_PAYMENT_FAILED',
            'Payment received, but saving the order failed temporarily.',
            {
              paymentId: verifyData.paymentId || targetOrderId,
              razorpayOrderId: targetOrderId,
            }
          )
          setStatusModal(
            mapPaymentFailureToPopup(dbErr, {
              grandTotal: paidTotal,
              name: finalPayload.name || '',
              phone: finalPayload.phone || '',
              whatsappNumber: import.meta.env.VITE_WHATSAPP_NUMBER,
            })
          )
          return
        }

        try {
          sessionStorage.removeItem('pls_pending_hdfc_order')
          sessionStorage.removeItem('pls_pending_paid_order')
          localStorage.removeItem('pls_pending_hdfc_order')
          localStorage.removeItem('pls_pending_paid_order')
        } catch {
          // ignore
        }
        const itemsList = finalPayload.items || cart || []
        const purchasedProduct = itemsList[0]?.name || 'Protect Gummies Order'
        const purchasedProducts = itemsList.map((i) => i.name).filter(Boolean)
        trackPurchase({
          orderId: firestoreId,
          total: paidTotal,
          shipping: finalPayload.shipping || 0,
          discount: finalPayload.discount || 0,
          coupon: finalPayload.couponCode || null,
          paymentMethod: finalPayload.paymentMethod || 'HDFC SmartGateway',
          paymentType: 'prepaid',
          items: itemsList,
          user: { userId: currentUser?.uid, email: finalPayload.email, phone: finalPayload.phone, name: finalPayload.name },
        })
        syncCartSessionToFirestore({
          items: itemsList,
          stage: 'order_placed',
          status: 'order_placed',
          user: currentUser,
          email: finalPayload.email,
          phone: finalPayload.phone,
          orderId: firestoreId,
        })

        const paidInfo = {
          orderId: firestoreId,
          paymentId: verifyData.paymentId || targetOrderId,
          method: 'HDFC SmartGateway (Paid)',
          total: paidTotal,
          primaryProduct: purchasedProduct,
          purchasedProducts,
        }
        setPlacedOrderInfo(paidInfo)
        try {
          sessionStorage.setItem(
            'pls_last_order_thankyou',
            JSON.stringify({
              orderInfo: paidInfo,
              customerName: finalPayload.name || '',
              customerEmail: finalPayload.email || '',
              total: paidTotal,
              primaryProduct: purchasedProduct,
              purchasedProducts,
              whatsappLink: '',
            })
          )
          localStorage.setItem(
            'pls_last_review_prefill',
            JSON.stringify({
              name: finalPayload.name || '',
              email: finalPayload.email || '',
              orderId: firestoreId,
              product: purchasedProduct,
              products: purchasedProducts,
            })
          )
        } catch {
          // ignore
        }
        if (clearCart) clearCart()
        showToast(`Order #${String(firestoreId).slice(-6).toUpperCase()} confirmed via HDFC SmartGateway!`, 'success')
        setSubmitted(true)
      } catch (err) {
        if (!silentIfAbandoned) {
          setError(err?.message || 'Unable to verify HDFC payment.')
        }
      } finally {
        if (!silentIfAbandoned) {
          setHdfcVerifying(false)
          setLoading(false)
        }
      }
    })()
  }, [authReady, currentUser])

  const handleRazorpayCheckout = async () => {
    const scriptLoaded = await loadRazorpayScript()
    if (!scriptLoaded) {
      throw new CheckoutFlowError(
        'SCRIPT_BLOCKED',
        'Failed to load Razorpay payment gateway. Please check your connection or disable any ad-blocker.'
      )
    }

    const clientOrderRef = `PLS-${Date.now()}`
    let orderRes
    try {
      orderRes = await fetch('/api/checkout/razorpay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cart,
          couponCode: appliedCoupon || null,
          orderId: clientOrderRef,
        }),
      })
    } catch {
      throw new CheckoutFlowError(
        'NETWORK_ERROR',
        'Network error while connecting to Razorpay order service.'
      )
    }

    const rpOrder = await orderRes.json().catch(() => ({}))
    if (!orderRes.ok) {
      const code =
        orderRes.status === 429
          ? 'RATE_LIMITED'
          : orderRes.status === 400
          ? 'ORDER_VALIDATION_ERROR'
          : 'GATEWAY_AUTH_OR_SERVER'
      throw new CheckoutFlowError(code, rpOrder.error || 'Could not initialize Razorpay order.', {
        httpStatus: orderRes.status,
      })
    }

    return new Promise((resolve, reject) => {
      let settled = false
      const settleReject = (err) => {
        if (settled) return
        settled = true
        reject(err)
      }
      const settleResolve = (val) => {
        if (settled) return
        settled = true
        resolve(val)
      }

      const options = {
        key: razorpayConfig.keyId || import.meta.env.VITE_RAZORPAY_KEY_ID,
        amount: rpOrder.amount,
        currency: rpOrder.currency || 'INR',
        name: 'Protect Life Sciences',
        description: 'Premium Nutraceutical Gummies',
        order_id: rpOrder.order_id || rpOrder.id,
        prefill: {
          name: form.name,
          email: form.email,
          contact: form.phone,
        },
        theme: { color: '#163829' },
        handler: async (response) => {
          try {
            let verifyRes
            try {
              verifyRes = await fetch('/api/checkout/verify', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  ...response,
                  orderId: clientOrderRef,
                }),
              })
            } catch {
              settleReject(
                new CheckoutFlowError(
                  'SIGNATURE_VERIFICATION_FAILED',
                  'Network error while verifying payment signature.',
                  {
                    paymentId: response?.razorpay_payment_id,
                    razorpayOrderId: response?.razorpay_order_id,
                  }
                )
              )
              return
            }

            const verifyData = await verifyRes.json().catch(() => ({}))
            if (!verifyRes.ok || (verifyData.status !== 'success' && !verifyData.verified)) {
              settleReject(
                new CheckoutFlowError(
                  'SIGNATURE_VERIFICATION_FAILED',
                  verifyData.message || 'Payment signature verification failed.',
                  {
                    httpStatus: verifyRes.status,
                    paymentId: response?.razorpay_payment_id,
                    razorpayOrderId: response?.razorpay_order_id,
                  }
                )
              )
              return
            }

            const verifiedTotals = {}
            if (typeof rpOrder.subtotal === 'number') verifiedTotals.subtotal = rpOrder.subtotal
            if (typeof rpOrder.discount === 'number') verifiedTotals.discount = rpOrder.discount
            if (typeof rpOrder.shipping === 'number') verifiedTotals.shipping = rpOrder.shipping
            if (typeof rpOrder.finalAmount === 'number') verifiedTotals.total = rpOrder.finalAmount

            const paidExtras = {
              status: 'Processing',
              paymentStatus: 'paid',
              paymentMethod: 'Razorpay',
              paymentId: response.razorpay_payment_id,
              razorpayOrderId: response.razorpay_order_id,
              verificationToken: verifyData.verificationToken || null,
              paidAmountPaise: verifyData.paidAmountPaise || Math.round(Number(verifiedTotals.total || grandTotal) * 100),
              ...verifiedTotals,
            }
            const paidPayload = buildOrderPayload(paidExtras)

            let firestoreId
            try {
              firestoreId = await trySavePaidOrderWithRetry(paidExtras, paidPayload)
            } catch {
              const recoveryState = {
                payload: paidPayload,
                paymentId: response.razorpay_payment_id,
                razorpayOrderId: response.razorpay_order_id,
              }
              try {
                localStorage.setItem('pls_pending_paid_order', JSON.stringify(recoveryState))
              } catch {
                // ignore storage limits
              }
              setPendingPaidOrder(recoveryState)
              settleReject(
                new CheckoutFlowError(
                  'DB_SAVE_AFTER_PAYMENT_FAILED',
                  'Payment received, but saving the order failed temporarily.',
                  {
                    paymentId: response.razorpay_payment_id,
                    razorpayOrderId: response.razorpay_order_id,
                  }
                )
              )
              return
            }

            settleResolve({
              orderId: firestoreId,
              paymentId: response.razorpay_payment_id,
              method: 'Razorpay (Paid)',
              verifiedTotal: verifiedTotals.total,
            })
          } catch (err) {
            settleReject(err)
          }
        },
        modal: {
          ondismiss: () =>
            settleReject(
              new CheckoutFlowError(
                'PAYMENT_CANCELLED',
                'Payment cancelled. You can retry or choose Cash on Delivery / WhatsApp.'
              )
            ),
        },
      }

      const rzp = new window.Razorpay(options)
      if (typeof rzp.on === 'function') {
        rzp.on('payment.failed', (failRes) => {
          const reason =
            failRes?.error?.description ||
            failRes?.error?.reason ||
            'Payment failed at bank or UPI app. Please retry.'
          settleReject(
            new CheckoutFlowError('PAYMENT_BANK_FAILED', reason, {
              description: reason,
              paymentId: failRes?.error?.metadata?.payment_id,
              razorpayOrderId: failRes?.error?.metadata?.order_id || rpOrder.order_id || rpOrder.id,
            })
          )
        })
      }
      rzp.open()
    })
  }

  const executeCheckout = async (methodOverride = null) => {
    if (loading || submitLockRef.current) return
    if (!currentUser) {
      const msg = 'Please sign in to your customer account before placing an order.'
      setError(msg)
      setStatusModal({
        severity: 'warning',
        code: 'AUTH_REQUIRED',
        badge: 'ACCOUNT REQUIRED',
        title: 'Sign In to Complete Order',
        message: msg,
        hint: 'Click Sign In in the top bar or reload to sign in with Email or Google — your cart stays saved.',
        canRetry: false,
        canSaveRecovery: false,
        canSwitchCod: false,
      })
      return
    }
    const activeMethod = methodOverride || paymentMethod
    setError('')
    setStatusModal(null)

    const validation = validateCheckoutForm(form)
    if (!validation.valid) {
      trackCheckoutValidationError(validation.code)
      setError(validation.message)
      setStatusModal({
        severity: 'warning',
        code: validation.code,
        badge: 'CHECKOUT DETAILS',
        title: validation.title,
        message: validation.message,
        hint: validation.hint,
        canRetry: false,
        canSaveRecovery: false,
        canSwitchCod: false,
      })
      return
    }

    if (deliveryCheck.status === 'unserviceable') {
      const msg =
        deliveryCheck.summary ||
        'This delivery pincode is currently not serviceable by our courier partners. Please try another pincode.'
      setError(msg)
      showToast(msg, 'warning')
      return
    }

    const stockCheck = validateCartStock(cart, catalogProducts)
    if (!stockCheck.ok) {
      const first = stockCheck.insufficient[0]
      const msg =
        first.available <= 0
          ? `${first.name} is currently out of stock.`
          : `${first.name} only has ${first.available} unit(s) left in stock (requested ${first.requested}).`
      setError(msg)
      setStatusModal({
        severity: 'warning',
        code: 'INSUFFICIENT_STOCK',
        badge: 'INVENTORY CHECK',
        title: 'Insufficient Stock Available',
        message: msg,
        hint: 'Please adjust the quantity in your cart before proceeding with payment.',
        canRetry: false,
        canSaveRecovery: false,
        canSwitchCod: false,
      })
      return
    }

    submitLockRef.current = true
    setLoading(true)
    try {
      if (!deliveryCompletedTrackedRef.current) {
        deliveryCompletedTrackedRef.current = true
        trackAddShippingInfo({ items: cart, total: grandTotal, coupon: appliedCoupon || null })
      }
      trackAddPaymentInfo({
        items: cart,
        total: grandTotal,
        paymentType: activeMethod === 'whatsapp' ? 'cod' : activeMethod,
        coupon: appliedCoupon || null,
      })
      if (activeMethod === 'hdfc') {
        await handleHdfcCheckout()
        return
      }
      if (activeMethod === 'razorpay') {
        const result = await handleRazorpayCheckout()
        const finalTotal = typeof result.verifiedTotal === 'number' ? result.verifiedTotal : grandTotal
        trackPurchase({
          orderId: result.orderId,
          total: finalTotal,
          shipping,
          discount,
          coupon: appliedCoupon || null,
          paymentMethod: 'Razorpay',
          paymentType: 'prepaid',
          items: cart,
          user: { userId: currentUser?.uid, email: form.email, phone: form.phone, name: form.name },
        })
        syncCartSessionToFirestore({
          items: cart,
          stage: 'order_placed',
          status: 'order_placed',
          user: currentUser,
          email: form.email,
          phone: form.phone,
          orderId: result.orderId,
        })
        setPendingPaidOrder(null)
        try {
          localStorage.removeItem('pls_pending_paid_order')
        } catch {
          // ignore
        }
        const purchasedProduct = cart[0]?.name || 'General Experience'
        const purchasedProducts = cart.map((i) => i.name).filter(Boolean)
        const paidInfo = {
          ...result,
          total: finalTotal,
          primaryProduct: purchasedProduct,
          purchasedProducts,
        }
        setPlacedOrderInfo(paidInfo)
        const thankYouPayload = {
          orderInfo: paidInfo,
          customerName: form.name,
          customerEmail: form.email,
          total: finalTotal,
          primaryProduct: purchasedProduct,
          purchasedProducts,
          whatsappLink: '',
        }
        try {
          sessionStorage.setItem('pls_last_order_thankyou', JSON.stringify(thankYouPayload))
          localStorage.setItem(
            'pls_last_review_prefill',
            JSON.stringify({
              name: form.name,
              email: form.email,
              orderId: result.orderId,
              product: purchasedProduct,
              products: purchasedProducts,
            })
          )
        } catch {
          // ignore
        }
        if (clearCart) clearCart()
        showToast(`Order #${String(result.orderId).slice(-6).toUpperCase()} confirmed!`, 'success')
        setSubmitted(true)
      } else {
        const whatsappUrl = buildWhatsappUrl()
        setWhatsappLink(whatsappUrl)
        const purchasedProduct = cart[0]?.name || 'General Experience'
        const purchasedProducts = cart.map((i) => i.name).filter(Boolean)
        const firestoreId = await saveOrderToFirestore({
          status: 'Pending',
          paymentStatus: 'cod_pending',
          paymentMethod: 'WhatsApp / COD',
          deliveryStatus: 'unshipped',
          codRemittanceStatus: 'pending_delivery',
        })
        trackPurchase({
          orderId: firestoreId,
          total: grandTotal,
          shipping,
          discount,
          coupon: appliedCoupon || null,
          paymentMethod: 'WhatsApp / COD',
          paymentType: 'cod',
          items: cart,
          user: { userId: currentUser?.uid, email: form.email, phone: form.phone, name: form.name },
        })
        syncCartSessionToFirestore({
          items: cart,
          stage: 'order_placed',
          status: 'order_placed',
          user: currentUser,
          email: form.email,
          phone: form.phone,
          orderId: firestoreId,
        })
        const codInfo = {
          orderId: firestoreId,
          method: 'WhatsApp / COD',
          total: grandTotal,
          primaryProduct: purchasedProduct,
          purchasedProducts,
        }
        setPlacedOrderInfo(codInfo)
        try {
          sessionStorage.setItem(
            'pls_last_order_thankyou',
            JSON.stringify({
              orderInfo: codInfo,
              customerName: form.name,
              customerEmail: form.email,
              total: grandTotal,
              primaryProduct: purchasedProduct,
              purchasedProducts,
              whatsappLink: whatsappUrl,
            })
          )
          localStorage.setItem(
            'pls_last_review_prefill',
            JSON.stringify({
              name: form.name,
              email: form.email,
              orderId: firestoreId,
              product: purchasedProduct,
              products: purchasedProducts,
            })
          )
        } catch {
          // ignore
        }
        if (clearCart) clearCart()
        codAttemptIdRef.current = `cod_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
        showToast(`Order #${String(firestoreId).slice(-6).toUpperCase()} placed!`, 'success')
        setSubmitted(true)
      }
    } catch (err) {
      console.error(err)
      trackPaymentFailed({
        gateway: activeMethod,
        errorCode: err?.code || 'checkout_error',
        total: grandTotal,
      })
      syncCartSessionToFirestore({
        items: cart,
        stage: 'payment_failed',
        status: 'active_cart',
        user: currentUser,
        email: form.email,
        phone: form.phone,
        marketingConsent: whatsappOptIn,
        paymentErrorCode: err?.code || 'checkout_error',
      })
      setError(err.message || 'Failed to place order. Please try again.')
      setStatusModal(
        mapPaymentFailureToPopup(err, {
          grandTotal,
          name: form.name,
          phone: form.phone,
          whatsappNumber: import.meta.env.VITE_WHATSAPP_NUMBER,
        })
      )
    } finally {
      submitLockRef.current = false
      setLoading(false)
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    await executeCheckout()
  }

  const handleRetryRecoverySave = async () => {
    if (!pendingPaidOrder || loading || submitLockRef.current) return
    submitLockRef.current = true
    setLoading(true)
    try {
      const firestoreId = await saveOrderToFirestore({}, pendingPaidOrder.payload)
      trackPurchase({ orderId: firestoreId, total: grandTotal, items: cart })
      setStatusModal(null)
      setError('')
      setPendingPaidOrder(null)
      try {
        localStorage.removeItem('pls_pending_paid_order')
      } catch {
        // ignore
      }
      const recoveredTotal = pendingPaidOrder?.payload?.total ?? grandTotal
      const recoveredProduct =
        pendingPaidOrder?.payload?.items?.[0]?.name || cart[0]?.name || 'General Experience'
      const isHdfcRecovery = String(pendingPaidOrder?.payload?.paymentMethod || '').startsWith('HDFC')
      const recoveredInfo = {
        orderId: firestoreId,
        paymentId: pendingPaidOrder.paymentId,
        method: isHdfcRecovery ? 'HDFC SmartGateway (Paid)' : 'Razorpay (Paid)',
        total: recoveredTotal,
        primaryProduct: recoveredProduct,
      }
      setPlacedOrderInfo(recoveredInfo)
      try {
        sessionStorage.setItem(
          'pls_last_order_thankyou',
          JSON.stringify({
            orderInfo: recoveredInfo,
            customerName: form.name,
            customerEmail: form.email,
            total: recoveredTotal,
            primaryProduct: recoveredProduct,
            whatsappLink: '',
          })
        )
        localStorage.setItem(
          'pls_last_review_prefill',
          JSON.stringify({
            name: form.name,
            email: form.email,
            orderId: firestoreId,
            product: recoveredProduct,
          })
        )
      } catch {
        // ignore
      }
      if (clearCart) clearCart()
      setSubmitted(true)
    } catch (err) {
      console.error('Order recovery retry failed:', err)
      setError('Still unable to save to database. Please use the WhatsApp Receipt button below.')
      setStatusModal(
        mapPaymentFailureToPopup(
          new CheckoutFlowError('DB_SAVE_AFTER_PAYMENT_FAILED', err?.message || 'Save failed', {
            paymentId: pendingPaidOrder.paymentId,
            razorpayOrderId: pendingPaidOrder.razorpayOrderId,
          }),
          {
            grandTotal,
            name: form.name,
            phone: form.phone,
            whatsappNumber: import.meta.env.VITE_WHATSAPP_NUMBER,
          }
        )
      )
    } finally {
      submitLockRef.current = false
      setLoading(false)
    }
  }

  if (!activePhase.allowPurchase && !submitted) {
    return (
      <section className="dashboard-page">
        <div className="container" style={{ paddingTop: '24px', paddingBottom: '48px' }}>
          <EarlyAccessSection
            compact
            title="Checkout & Ordering Coming Soon"
            subtitle="Online ordering and payments are currently closed ahead of our upcoming launch. Register for Early Access below to get notified first with your exclusive launch discount."
            source="checkout_early_access"
          />
          <div style={{ textAlign: 'center', marginTop: '14px' }}>
            <Link to="/shop" className="btn btn-outline-dark">
              ← Continue Browsing Products
            </Link>
          </div>
        </div>
      </section>
    )
  }

  if (!authReady && !submitted) {
    return (
      <section className="dashboard-page">
        <div className="dashboard-card" style={{ textAlign: 'center', padding: '56px 32px' }}>
          <p className="eyebrow" style={{ color: 'var(--green-mid)' }}>SECURE CHECKOUT</p>
          <h1>Loading Your Checkout Session...</h1>
        </div>
      </section>
    )
  }

  if (hdfcVerifying) {
    return (
      <section className="dashboard-page">
        <div className="dashboard-card" style={{ textAlign: 'center', padding: '56px 32px' }}>
          <p className="eyebrow" style={{ color: 'var(--green-mid)' }}>HDFC SMARTGATEWAY</p>
          <h1>Verifying Your Payment...</h1>
          <p style={{ marginTop: '12px', color: 'var(--text-muted)' }}>
            Please wait while we securely confirm your payment status with HDFC Bank. Do not refresh or close this tab.
          </p>
        </div>
      </section>
    )
  }

  if (!currentUser && !submitted) {
    return (
      <section className="dashboard-page">
        <div className="dashboard-card" style={{ textAlign: 'center', padding: '56px 32px' }}>
          <div style={{ fontSize: '44px', marginBottom: '12px' }}>🔐</div>
          <p className="eyebrow" style={{ color: 'var(--green-mid)' }}>ACCOUNT REQUIRED</p>
          <h1>Sign In Required to Checkout</h1>
          <p style={{ marginTop: '12px', color: 'var(--text-muted)', maxWidth: '460px', marginInline: 'auto' }}>
            Please sign in or create your free Protect customer account to complete checkout, pay safely, and track your orders in My Account.
            {cart && cart.length > 0 ? ` Your ${cart.length} cart item${cart.length !== 1 ? 's are' : ' is'} saved.` : ''}
          </p>
          <div style={{ display: 'flex', gap: '12px', justifyContent: 'center', flexWrap: 'wrap', marginTop: '24px' }}>
            <Link to="/login?redirect=/checkout" className="btn btn-gold">
              Sign In / Create Account →
            </Link>
            <Link to="/cart" className="btn btn-outline-dark">
              ← Back to Cart
            </Link>
          </div>
        </div>
      </section>
    )
  }

  if (submitted) {
    return (
      <OrderThankYou
        orderInfo={placedOrderInfo}
        customerName={form.name}
        customerEmail={form.email}
        total={placedOrderInfo?.total}
        whatsappLink={whatsappLink}
      />
    )
  }

  if (!cart || cart.length === 0) {
    return (
      <section className="dashboard-page">
        <div className="dashboard-card" style={{ textAlign: 'center' }}>
          <h1>Checkout</h1>
          {error && (
            <div className="pg-error-banner" role="alert" style={{ marginTop: '16px', textAlign: 'left' }}>
              {error}
            </div>
          )}
          <p style={{ marginTop: '12px' }}>
            {pendingPaidOrder
              ? 'You have a pending paid order recovery awaiting confirmation.'
              : 'Your cart is empty.'}
          </p>
          <Link to="/shop" className="btn btn-gold" style={{ marginTop: '24px', display: 'inline-block' }}>
            Browse Products
          </Link>
        </div>
        <PaymentStatusModal
          modal={statusModal}
          loading={loading}
          onClose={() => setStatusModal(null)}
          onRetryPayment={() => executeCheckout(hdfcConfig.configured ? 'hdfc' : 'razorpay')}
          onRetryRecoverySave={handleRetryRecoverySave}
          onSwitchToCod={() => {
            setPaymentMethod('whatsapp')
            setError('')
            setStatusModal(null)
          }}
        />
      </section>
    )
  }

  return (
    <section className="pg-checkout-page">
      <div className="pg-checkout-hero">
        <div className="container">
          <Link className="pg-back-link" to="/cart" style={{ display: 'inline-block', marginBottom: '16px', color: '#e8c872', textDecoration: 'none' }}>← Back to cart</Link>
          <p className="eyebrow">Secure Checkout</p>
          <h1>Complete Your Order</h1>
        </div>
      </div>

      <div className="section container pg-checkout-grid">
        <form className="pg-checkout-form" onSubmit={handleSubmit}>
          <h2>Delivery Details</h2>
          {error && <div className="form-error">{error}</div>}
          <div className="pg-form-grid-2">
            <label>Full Name<input name="name" value={form.name} onChange={handleChange} required placeholder="Your full name" /></label>
            <label>Email<input name="email" type="email" value={form.email} onChange={handleChange} required placeholder="your@email.com" /></label>
          </div>
          <div className="pg-form-grid-2">
            <label>Phone<input name="phone" value={form.phone} onChange={handleChange} required placeholder="+91 XXXXXXXXXX" /></label>
            <label>Pincode<input name="pincode" value={form.pincode} onChange={handleChange} required placeholder="400001" /></label>
          </div>
          {(deliveryCheck.loading || deliveryCheck.summary) && (
            <div
              role="status"
              style={{
                marginTop: '-6px',
                marginBottom: '12px',
                padding: '8px 12px',
                borderRadius: '8px',
                fontSize: '12px',
                fontWeight: 500,
                background:
                  deliveryCheck.status === 'unserviceable'
                    ? 'rgba(185, 28, 28, 0.08)'
                    : 'rgba(22, 163, 74, 0.08)',
                color:
                  deliveryCheck.status === 'unserviceable'
                    ? '#b91c1c'
                    : '#15803d',
                border:
                  deliveryCheck.status === 'unserviceable'
                    ? '1px solid rgba(185, 28, 28, 0.25)'
                    : '1px solid rgba(22, 163, 74, 0.25)',
              }}
            >
              {deliveryCheck.loading ? 'Checking courier serviceability for pincode...' : deliveryCheck.summary}
            </div>
          )}
          <label>Street Address<input name="address" value={form.address} onChange={handleChange} required placeholder="Flat/House No, Street, Area" /></label>
          <div className="pg-form-grid-2">
            <label>City<input name="city" value={form.city} onChange={handleChange} required placeholder="Mumbai" /></label>
            <label>State
              <select name="state" value={form.state} onChange={handleChange}>
                {INDIAN_STATES_AND_UTS.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </label>
          </div>

          <h2 style={{ marginTop: '24px' }}>Payment Method</h2>
          <div style={{ display: 'grid', gap: '10px', marginBottom: '20px' }}>
            {hdfcConfig.configured && (
              <label
                className="pg-payment-option"
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '12px',
                  padding: '12px 14px',
                  borderRadius: '10px',
                  border: paymentMethod === 'hdfc' ? '2px solid #c9a84c' : '1px solid rgba(0,0,0,0.12)',
                  background: '#fff',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="radio"
                  name="paymentMethod"
                  value="hdfc"
                  checked={paymentMethod === 'hdfc'}
                  onChange={() => setPaymentMethod('hdfc')}
                  style={{ width: '18px', height: '18px', flexShrink: 0, margin: '2px 0 0' }}
                />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <strong>Pay Online via HDFC Bank SmartGateway (UPI / Cards / Netbanking)</strong>
                  <div style={{ fontSize: '12px', color: '#15803d', marginTop: '3px' }}>
                    256-bit Encrypted HDFC Checkout &bull; Instant UPI, Credit/Debit Cards &amp; Netbanking
                  </div>
                  {hdfcConfig.mode === 'test' && (
                    <div style={{ fontSize: '11.5px', color: '#8a6d1b', marginTop: '3px', lineHeight: 1.4 }}>
                      HDFC UAT / Sandbox Mode active — use HDFC test cards/UPI for validation.
                    </div>
                  )}
                </div>
              </label>
            )}

            {razorpayConfig.configured && (!hdfcConfig.configured || !hdfcConfig.primary) && (
              <label
                className="pg-payment-option"
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '12px',
                  padding: '12px 14px',
                  borderRadius: '10px',
                  border: paymentMethod === 'razorpay' ? '2px solid #c9a84c' : '1px solid rgba(0,0,0,0.12)',
                  background: '#fff',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="radio"
                  name="paymentMethod"
                  value="razorpay"
                  checked={paymentMethod === 'razorpay'}
                  onChange={() => setPaymentMethod('razorpay')}
                  style={{ width: '18px', height: '18px', flexShrink: 0, margin: '2px 0 0' }}
                />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <strong>Pay Online via Razorpay (UPI / Cards / Netbanking)</strong>
                  {razorpayConfig.mode === 'test' && (
                    <div style={{ fontSize: '11.5px', color: '#8a6d1b', marginTop: '3px', lineHeight: 1.4 }}>
                      Razorpay Test Mode active — no real charge will be made.
                    </div>
                  )}
                </div>
              </label>
            )}

            <label
              className="pg-payment-option"
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: '12px',
                padding: '12px 14px',
                borderRadius: '10px',
                border: paymentMethod === 'whatsapp' ? '2px solid #c9a84c' : '1px solid rgba(0,0,0,0.12)',
                background: '#fff',
                cursor: 'pointer',
              }}
            >
              <input
                type="radio"
                name="paymentMethod"
                value="whatsapp"
                checked={paymentMethod === 'whatsapp'}
                onChange={() => setPaymentMethod('whatsapp')}
                style={{ width: '18px', height: '18px', flexShrink: 0, margin: '2px 0 0' }}
              />
              <div style={{ minWidth: 0, flex: 1 }}>
                <strong>Cash on Delivery / WhatsApp Order</strong>
                <div style={{ fontSize: '12px', color: '#15803d', marginTop: '2px' }}>
                  Pay at your doorstep on delivery &bull; Confirm order directly with our team
                </div>
              </div>
            </label>

            {!hdfcConfig.configured && !razorpayConfig.configured && (
              <div
                style={{
                  fontSize: '12px',
                  color: '#5a6068',
                  background: '#f7f8f5',
                  border: '1px solid rgba(13, 35, 24, 0.1)',
                  borderRadius: '8px',
                  padding: '8px 12px',
                  lineHeight: 1.45,
                }}
              >
                Online UPI &amp; Card payments via HDFC Bank launching soon — Cash on Delivery is available across all serviceable pincodes.
              </div>
            )}
          </div>

          <label
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: '10px',
              padding: '10px 12px',
              marginBottom: '16px',
              borderRadius: '8px',
              background: '#f7f9f7',
              border: '1px solid rgba(13, 35, 24, 0.12)',
              cursor: 'pointer',
              fontSize: '12.5px',
              color: '#1b3a2d',
              lineHeight: 1.45,
            }}
          >
            <input
              id="checkoutWhatsappOptIn"
              name="whatsappOptIn"
              type="checkbox"
              checked={whatsappOptIn}
              onChange={(e) => setWhatsappOptIn(e.target.checked)}
              style={{ width: '16px', height: '16px', marginTop: '2px', flexShrink: 0 }}
            />
            <span>
              Receive order tracking updates &amp; one gentle 25-day refill reminder on WhatsApp{' '}
              <span style={{ color: '#5a6b62' }}>(no spam — reply STOP anytime to opt out)</span>.
            </span>
          </label>

          <button type="submit" className="btn btn-gold pg-checkout-submit-btn" disabled={loading}>
            {loading
              ? 'Processing...'
              : paymentMethod === 'hdfc'
              ? `Pay ₹${grandTotal.toLocaleString()} with HDFC SmartGateway`
              : paymentMethod === 'razorpay'
              ? `Pay ₹${grandTotal.toLocaleString()} with Razorpay`
              : `Place Order (₹${grandTotal.toLocaleString()})`}
          </button>
        </form>

        <div className="pg-order-summary">
          <h2>Order Summary</h2>
          {cart.map((item) => (
            <div key={item.slug} className="pg-summary-row">
              <span>{item.name} &times; {item.quantity}</span>
              <strong>&#8377;{(item.price * item.quantity).toLocaleString()}</strong>
            </div>
          ))}

          <div style={{ display: 'flex', gap: '8px', marginTop: '14px', width: '100%', minWidth: 0 }}>
            <input
              id="checkoutCouponInput"
              name="couponCode"
              type="text"
              aria-label="Coupon code"
              placeholder="Coupon code (e.g. LAUNCH25)"
              value={couponInput}
              onChange={(e) => setCouponInput(e.target.value)}
              style={{ flex: 1, minWidth: 0, width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid rgba(255,255,255,0.2)', background: 'rgba(255,255,255,0.08)', color: '#fff', fontSize: '12px' }}
            />
            <button type="button" onClick={handleApplyCoupon} className="btn btn-gold" style={{ padding: '8px 12px', fontSize: '11px', flexShrink: 0 }}>
              Apply
            </button>
          </div>
          {couponMessage && (
            <div style={{ fontSize: '11.5px', color: appliedCoupon ? '#86efac' : '#fca5a5', marginTop: '6px' }}>
              {couponMessage}
            </div>
          )}

          <hr style={{ margin: '16px 0', borderColor: 'rgba(255,255,255,0.1)' }} />
          <div className="pg-summary-row"><span>Subtotal</span><strong>&#8377;{total.toLocaleString()}</strong></div>
          {discount > 0 && (
            <div className="pg-summary-row" style={{ color: '#86efac' }}>
              <span>Discount ({appliedCoupon})</span>
              <strong>-&#8377;{discount.toLocaleString()}</strong>
            </div>
          )}
          <div className="pg-summary-row"><span>Shipping</span><span>{shipping === 0 ? 'Free' : '₹99'}</span></div>
          <div className="pg-summary-row pg-summary-total">
            <span>Total</span>
            <strong>&#8377;{grandTotal.toLocaleString()}</strong>
          </div>
        </div>
      </div>

      <PaymentStatusModal
        modal={statusModal}
        loading={loading}
        onClose={() => setStatusModal(null)}
        onRetryPayment={() => executeCheckout(hdfcConfig.configured ? 'hdfc' : 'razorpay')}
        onRetryRecoverySave={handleRetryRecoverySave}
        onSwitchToCod={() => {
          setPaymentMethod('whatsapp')
          setError('')
          setStatusModal(null)
        }}
      />
    </section>
  )
}
