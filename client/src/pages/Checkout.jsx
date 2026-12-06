import React, { useState, useEffect } from 'react'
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

export default function Checkout() {
  const { cart, clearCart, currentUser } = useOutletContext() || { cart: [] }
  const { activePhase } = useCampaign()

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
    try {
      const q = query(collection(db, 'coupons'), where('code', '==', code))
      const snap = await getDocs(q)
      if (!snap.empty) {
        const couponDoc = snap.docs[0].data()
        if (couponDoc.active === false) {
          setAppliedCoupon('')
          setAppliedCouponData(null)
          setCouponMessage('This coupon is currently inactive.')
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
    setAppliedCoupon('')
    setAppliedCouponData(null)
    setCouponMessage('Invalid coupon code. Try LAUNCH25 or PROTECT10.')
  }

  const saveOrderToFirestore = async (extraFields = {}) => {
    const docRef = await addDoc(collection(db, 'orders'), {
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
      createdAt: serverTimestamp(),
      ...extraFields,
    })
    return docRef.id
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
      throw new Error('Failed to load Razorpay payment gateway. Please check your connection.')
    }

    const clientOrderRef = `PLS-${Date.now()}`
    const orderRes = await fetch('/api/checkout/razorpay', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        cart,
        couponCode: appliedCoupon || null,
        orderId: clientOrderRef,
      }),
    })

    const rpOrder = await orderRes.json()
    if (!orderRes.ok) {
      throw new Error(rpOrder.error || 'Could not initialize Razorpay order.')
    }

    return new Promise((resolve, reject) => {
      const options = {
        key: razorpayConfig.keyId,
        amount: rpOrder.amount,
        currency: rpOrder.currency || 'INR',
        name: 'Protect Life Sciences',
        description: 'Premium Nutraceutical Gummies',
        order_id: rpOrder.id,
        prefill: {
          name: form.name,
          email: form.email,
          contact: form.phone,
        },
        theme: { color: '#163829' },
        handler: async (response) => {
          try {
            const verifyRes = await fetch('/api/checkout/verify', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                ...response,
                orderId: clientOrderRef,
              }),
            })
            const verifyData = await verifyRes.json()
            if (!verifyRes.ok || verifyData.status !== 'success') {
              reject(new Error(verifyData.message || 'Payment signature verification failed.'))
              return
            }

            const firestoreId = await saveOrderToFirestore({
              status: 'Processing',
              paymentStatus: 'paid',
              paymentMethod: 'Razorpay',
              paymentId: response.razorpay_payment_id,
              razorpayOrderId: response.razorpay_order_id,
            })

            resolve({
              orderId: firestoreId,
              paymentId: response.razorpay_payment_id,
              method: 'Razorpay (Paid)',
            })
          } catch (err) {
            reject(err)
          }
        },
        modal: {
          ondismiss: () => reject(new Error('Payment cancelled. You can retry or choose WhatsApp / COD.')),
        },
      }

      const rzp = new window.Razorpay(options)
      rzp.open()
    })
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setLoading(true)
    setError('')
    try {
      trackInitiateCheckout({ items: cart, total: grandTotal })
      if (paymentMethod === 'razorpay') {
        const result = await handleRazorpayCheckout()
        trackPurchase({ orderId: result.orderId, total: grandTotal, items: cart })
        setPlacedOrderInfo(result)
        if (clearCart) clearCart()
        setSubmitted(true)
      } else {
        const whatsappUrl = buildWhatsappUrl()
        setWhatsappLink(whatsappUrl)
        const firestoreId = await saveOrderToFirestore({
          status: 'Pending',
          paymentStatus: 'cod_pending',
          paymentMethod: 'WhatsApp / COD',
        })
        trackPurchase({ orderId: firestoreId, total: grandTotal, items: cart })
        setPlacedOrderInfo({ orderId: firestoreId, method: 'WhatsApp / COD' })
        if (clearCart) clearCart()
        setSubmitted(true)
      }
    } catch (err) {
      console.error(err)
      setError(err.message || 'Failed to place order. Please try again.')
    } finally {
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

  if (!cart || cart.length === 0) {
    if (submitted) {
      return (
        <section className="pg-checkout-page">
          <div className="pg-success-box" style={{ margin: '60px auto' }}>
            <div className="pg-success-icon">✓</div>
            <h1>Order Confirmed!</h1>
            <p>
              Thank you, {form.name}! Your order <strong>{placedOrderInfo?.orderId}</strong> ({placedOrderInfo?.method}) has been recorded.
              {placedOrderInfo?.paymentId && (
                <> Payment ID: <code>{placedOrderInfo.paymentId}</code>.</>
              )}
            </p>
            {whatsappLink && (
              <a href={whatsappLink} target="_blank" rel="noopener noreferrer" className="btn btn-gold" style={{ display: 'inline-flex', textDecoration: 'none', marginTop: '16px', marginBottom: '24px' }}>
                💬 Complete Order on WhatsApp
              </a>
            )}
            <br />
            <Link to="/shop" className="btn btn-ghost" style={{ display: 'inline-flex', textDecoration: 'none' }}>Continue Shopping</Link>
          </div>
        </section>
      )
    }

    return (
      <section className="dashboard-page">
        <div className="dashboard-card" style={{ textAlign: 'center' }}>
          <h1>Checkout</h1>
          <p style={{ marginTop: '12px' }}>Your cart is empty.</p>
          <Link to="/shop" className="button button-primary" style={{ marginTop: '24px', display: 'inline-block' }}>Browse Products</Link>
        </div>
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
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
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
              />
              <div>
                <strong>Pay Online via Razorpay (UPI / Cards / Netbanking)</strong>
                {!razorpayConfig.configured && (
                  <div style={{ fontSize: '12px', color: '#8a6d1b' }}>
                    Configure RAZORPAY_KEY_ID &amp; RAZORPAY_KEY_SECRET in .env to enable live online payments.
                  </div>
                )}
              </div>
            </label>

            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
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
    </section>
  )
}
