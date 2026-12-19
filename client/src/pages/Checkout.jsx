import React, { useState, useEffect, useRef } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import { db } from '../firebase'
import { collection, addDoc, getDocs, query, where, serverTimestamp } from 'firebase/firestore'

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

import { getAttribution, trackInitiateCheckout, trackPurchase } from '../utils/tracking'
import { useCampaign } from '../context/CampaignContext'
import { useProducts } from '../context/ProductContext'
import PaymentStatusModal from '../components/PaymentStatusModal'
import {
  CheckoutFlowError,
  validateCheckoutForm,
  mapPaymentFailureToPopup,
} from '../utils/paymentErrors'
import { adjustProductStockForOrder, createOrderAtomic, validateCartStock } from '../utils/inventory'
import OrderThankYou from '../components/OrderThankYou'

export default function Checkout() {
  const { cart, clearCart, currentUser } = useOutletContext() || { cart: [] }
  const { activePhase } = useCampaign()
  const { products: catalogProducts } = useProducts()

  const [form, setForm] = useState({
    name: currentUser?.displayName || '',
    email: currentUser?.email || '',
    phone: '',
    address: '',
    city: '',
    pincode: '',
    state: 'Maharashtra',
  })
  const [paymentMethod, setPaymentMethod] = useState('razorpay')
  const [razorpayConfig, setRazorpayConfig] = useState({ keyId: null, configured: false })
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

  useEffect(() => {
    if (currentUser) {
      setForm((prev) => ({
        ...prev,
        name: prev.name || currentUser.displayName || '',
        email: prev.email || currentUser.email || '',
      }))
    }
  }, [currentUser])

  useEffect(() => {
    try {
      const savedRecovery = localStorage.getItem('pls_pending_paid_order')
      if (savedRecovery) {
        const parsed = JSON.parse(savedRecovery)
        if (parsed?.payload && parsed?.paymentId) {
          setPendingPaidOrder(parsed)
          setStatusModal(
            mapPaymentFailureToPopup(
              new CheckoutFlowError(
                'DB_SAVE_AFTER_PAYMENT_FAILED',
                'You have a verified Razorpay payment awaiting order confirmation.',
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
    fetch('/api/config/razorpay-key')
      .then((res) => (res.ok ? res.json() : { configured: false, keyId: null }))
      .then((data) => {
        setRazorpayConfig(data)
        if (!data.configured) {
          setPaymentMethod('whatsapp')
        }
      })
      .catch(() => {
        setRazorpayConfig({ keyId: null, configured: false })
        setPaymentMethod('whatsapp')
      })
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

  const handleChange = (e) => setForm({ ...form, [e.target.name]: e.target.value })

  const handleApplyCoupon = async () => {
    const code = couponInput.trim().toUpperCase()
    if (!code) return
    try {
      const q = query(collection(db, 'coupons'), where('code', '==', code))
      const snap = await getDocs(q)
      if (!snap.empty && snap.docs?.length > 0) {
        const couponDoc = snap.docs[0].data()
        if (couponDoc.active === false) {
          setAppliedCoupon('')
          setAppliedCouponData(null)
          setCouponMessage('This coupon is currently inactive.')
          return
        }
        const maxUses = Number(couponDoc.maxUses) || 0
        const usedCount = Number(couponDoc.usedCount) || 0
        if (maxUses > 0 && usedCount >= maxUses) {
          setAppliedCoupon('')
          setAppliedCouponData(null)
          setCouponMessage('This coupon has reached its maximum usage limit.')
          return
        }
        if (couponDoc.minOrder && total < Number(couponDoc.minOrder)) {
          setAppliedCoupon('')
          setAppliedCouponData(null)
          setCouponMessage(`Minimum order of ₹${couponDoc.minOrder} required for ${code}.`)
          return
        }
        setAppliedCoupon(code)
        setAppliedCouponData(couponDoc)
        setCouponMessage(
          `✓ ${code} applied (${couponDoc.type === 'fixed' ? `₹${couponDoc.discount} off` : `${couponDoc.discount}% off`})`
        )
        return
      }
    } catch (err) {
      console.error('Coupon lookup error:', err)
    }
    if (code === 'LAUNCH25') {
      setAppliedCoupon('LAUNCH25')
      setAppliedCouponData({ code: 'LAUNCH25', type: 'percentage', discount: 25 })
      setCouponMessage('✓ LAUNCH25 applied (25% Launch Offer)')
      return
    }
    if (code === 'PROTECT10') {
      setAppliedCoupon('PROTECT10')
      setAppliedCouponData({ code: 'PROTECT10', type: 'percentage', discount: 10 })
      setCouponMessage('✓ PROTECT10 applied (10% Off)')
      return
    }
    setAppliedCoupon('')
    setAppliedCouponData(null)
    setCouponMessage('Invalid coupon code. Try LAUNCH25 or PROTECT10.')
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
    ...getAttribution(),
    ...extraFields,
  })

  const saveOrderToFirestore = async (extraFields = {}, basePayload = null) => {
    const payload = basePayload || buildOrderPayload(extraFields)
    const attemptOrderId =
      extraFields?.paymentId || basePayload?.paymentId || payload.paymentId || codAttemptIdRef.current

    try {
      const atomicResult = await createOrderAtomic(payload, {
        orderDocId: attemptOrderId,
        productsList: catalogProducts,
        allowBackorderOnPaid: payload.paymentStatus === 'paid',
      })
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
      trackInitiateCheckout({ items: cart, total: grandTotal })
      if (activeMethod === 'razorpay') {
        const result = await handleRazorpayCheckout()
        const finalTotal = typeof result.verifiedTotal === 'number' ? result.verifiedTotal : grandTotal
        trackPurchase({ orderId: result.orderId, total: finalTotal, items: cart })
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
        })
        trackPurchase({ orderId: firestoreId, total: grandTotal, items: cart })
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
        setSubmitted(true)
      }
    } catch (err) {
      console.error(err)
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
      const recoveredInfo = {
        orderId: firestoreId,
        paymentId: pendingPaidOrder.paymentId,
        method: 'Razorpay (Paid)',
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
        <div className="dashboard-card" style={{ textAlign: 'center', padding: '60px 40px', background: '#080d18', color: '#faf7f0', border: '1px solid rgba(201,168,76,0.4)' }}>
          <div style={{ fontSize: '44px', marginBottom: '12px' }}>🔒</div>
          <p style={{ color: '#e8c872', fontSize: '12px', fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase' }}>
            {activePhase.badge}
          </p>
          <h1 style={{ color: '#fff', marginTop: '8px' }}>Checkout Opens Dec 25</h1>
          <p style={{ marginTop: '12px', color: 'rgba(250,247,240,0.8)', maxWidth: '440px', marginInline: 'auto' }}>
            Orders open at Grand Launch on December 25. Join the VIP Early Access list so you don&apos;t miss the drop.
          </p>
          <Link to="/" className="btn btn-gold" style={{ marginTop: '24px', display: 'inline-block' }}>
            Join VIP Early Access →
          </Link>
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
          onRetryPayment={() => executeCheckout('razorpay')}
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
          <label>Street Address<input name="address" value={form.address} onChange={handleChange} required placeholder="Flat/House No, Street, Area" /></label>
          <div className="pg-form-grid-2">
            <label>City<input name="city" value={form.city} onChange={handleChange} required placeholder="Mumbai" /></label>
            <label>State
              <select name="state" value={form.state} onChange={handleChange}>
                {['Maharashtra', 'Delhi', 'Karnataka', 'Tamil Nadu', 'Telangana', 'Gujarat', 'Rajasthan', 'Uttar Pradesh', 'West Bengal', 'Kerala'].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
          </div>

          <h2 style={{ marginTop: '24px' }}>Payment Method</h2>
          <div style={{ display: 'grid', gap: '10px', marginBottom: '20px' }}>
            <label
              className="pg-payment-option"
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: '12px',
                padding: '12px 14px',
                borderRadius: '10px',
                border: paymentMethod === 'razorpay' ? '2px solid #c9a84c' : '1px solid rgba(0,0,0,0.12)',
                background: razorpayConfig.configured ? '#fff' : '#f5f5f5',
                opacity: razorpayConfig.configured ? 1 : 0.7,
                cursor: razorpayConfig.configured ? 'pointer' : 'not-allowed',
              }}
            >
              <input
                type="radio"
                name="paymentMethod"
                value="razorpay"
                disabled={!razorpayConfig.configured}
                checked={paymentMethod === 'razorpay'}
                onChange={() => setPaymentMethod('razorpay')}
                style={{ width: '18px', height: '18px', flexShrink: 0, margin: '2px 0 0' }}
              />
              <div>
                <strong>Pay Online via Razorpay (UPI / Cards / Netbanking)</strong>
                {razorpayConfig.configured && razorpayConfig.mode === 'test' && (
                  <div style={{ fontSize: '11.5px', color: '#8a6d1b', marginTop: '3px', lineHeight: 1.4 }}>
                    Razorpay Test Mode active — no real charge will be made.
                  </div>
                )}
                {!razorpayConfig.configured && (
                  <div style={{ fontSize: '12px', color: '#8a6d1b', marginTop: '3px' }}>
                    Online UPI &amp; Card payments launching soon — please use Cash on Delivery / WhatsApp below.
                  </div>
                )}
              </div>
            </label>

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
              <div>
                <strong>Cash on Delivery / WhatsApp Order</strong>
                <div style={{ fontSize: '12px', color: '#5a6068' }}>Confirm order directly with our team</div>
              </div>
            </label>
          </div>

          <button type="submit" className="btn btn-gold" disabled={loading}>
            {loading
              ? 'Processing...'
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

          <div style={{ display: 'flex', gap: '8px', marginTop: '14px' }}>
            <input
              type="text"
              placeholder="Coupon code (e.g. LAUNCH25)"
              value={couponInput}
              onChange={(e) => setCouponInput(e.target.value)}
              style={{ flex: 1, padding: '8px 10px', borderRadius: '6px', border: '1px solid rgba(255,255,255,0.2)', background: 'rgba(255,255,255,0.08)', color: '#fff', fontSize: '12px' }}
            />
            <button type="button" onClick={handleApplyCoupon} className="btn btn-gold" style={{ padding: '8px 12px', fontSize: '11px' }}>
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
        onRetryPayment={() => executeCheckout('razorpay')}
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
