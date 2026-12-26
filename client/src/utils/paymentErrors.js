/**
 * Checkout form validation and structured Razorpay failure/recovery mapping
 * so every error produces an actionable, reassuring user popup.
 */

export function validateCheckoutForm(form = {}) {
  const name = String(form.name || '').trim()
  const email = String(form.email || '').trim()
  const phoneDigits = String(form.phone || '').replace(/\D/g, '')
  const address = String(form.address || '').trim()
  const city = String(form.city || '').trim()
  const pincode = String(form.pincode || '').trim()

  if (name.length < 2) {
    return {
      valid: false,
      code: 'INVALID_FORM',
      title: 'Please Enter Your Full Name',
      message: 'Enter your full recipient name so we can deliver your order smoothly.',
      hint: 'Name must be at least 2 characters long.',
    }
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    return {
      valid: false,
      code: 'INVALID_FORM',
      title: 'Please Check Your Email Address',
      message: 'Enter a valid email address to receive your order receipt and payment confirmation.',
      hint: 'Example: name@example.com',
    }
  }

  const normalizedPhone = phoneDigits.length === 12 && phoneDigits.startsWith('91')
    ? phoneDigits.slice(2)
    : phoneDigits.length === 11 && phoneDigits.startsWith('0')
    ? phoneDigits.slice(1)
    : phoneDigits

  const isRepeated = /^(\d)\1+$/.test(normalizedPhone)
  const isSequential = normalizedPhone === '1234567890' || normalizedPhone === '0123456789'
  if (normalizedPhone.length < 10 || isRepeated || isSequential) {
    return {
      valid: false,
      code: 'INVALID_FORM',
      title: 'Valid Mobile Number Required',
      message: 'Please enter an active 10-digit mobile number for Razorpay UPI/OTP verification and courier updates.',
      hint: 'Avoid repeating digits or placeholder numbers.',
    }
  }

  if (!/^[1-9][0-9]{5}$/.test(pincode)) {
    return {
      valid: false,
      code: 'INVALID_FORM',
      title: 'Valid 6-Digit Pincode Required',
      message: 'Please enter a valid 6-digit Indian postal pincode so our delivery partner can verify serviceability.',
      hint: 'Example: 400001',
    }
  }

  if (address.length < 6 || city.length < 2) {
    return {
      valid: false,
      code: 'INVALID_FORM',
      title: 'Complete Delivery Address Needed',
      message: 'Please enter your flat/house number, street area, and city before proceeding to payment.',
      hint: 'Provide enough detail for doorstep delivery.',
    }
  }

  return { valid: true }
}

export function buildSupportWhatsappUrl({ rawNumber, text }) {
  const cleanNumber = String(rawNumber || '917385060011').replace(/\D/g, '')
  return `https://api.whatsapp.com/send?phone=${cleanNumber}&text=${encodeURIComponent(text)}`
}

export class CheckoutFlowError extends Error {
  constructor(code, message, meta = {}) {
    super(message)
    this.name = 'CheckoutFlowError'
    this.code = code
    this.meta = meta
  }
}

export function mapPaymentFailureToPopup(err, context = {}) {
  const code = err?.code || ''
  const meta = err?.meta || {}
  const rawMessage = String(err?.message || 'Unable to complete checkout.')
  const supportPhone = context.whatsappNumber || '917385060011'
  const grandTotal = Number(context.grandTotal || 0)

  if (code === 'DB_SAVE_AFTER_PAYMENT_FAILED') {
    const paymentId = meta.paymentId || ''
    const razorpayOrderId = meta.razorpayOrderId || ''
    return {
      severity: 'recovery',
      code,
      badge: 'PAYMENT RECEIVED · SAVE RETRY',
      title: 'Payment Received — Let’s Confirm Your Order',
      message:
        'Your payment succeeded safely and you were NOT double-charged, but saving your order to our database hit a temporary network hiccup.',
      hint: 'Click "Retry Saving Order (No Charge)" below, or send your Payment ID to our team on WhatsApp for instant manual confirmation.',
      paymentId,
      razorpayOrderId,
      canRetry: false,
      canSaveRecovery: true,
      canSwitchCod: false,
      whatsappSupportUrl: buildSupportWhatsappUrl({
        rawNumber: supportPhone,
        text: `Hi Protect Team, my Razorpay payment of ₹${grandTotal} succeeded, please confirm my order.\nPayment ID: ${paymentId}\nRazorpay Order ID: ${razorpayOrderId}\nName: ${context.name || ''}\nPhone: ${context.phone || ''}`,
      }),
    }
  }

  if (code === 'PAYMENT_PENDING_VERIFICATION') {
    const paymentId = meta.paymentId || ''
    const gatewayOrderId = meta.razorpayOrderId || ''
    return {
      severity: 'warning',
      code,
      badge: 'BANK CONFIRMATION PENDING',
      title: 'Payment Confirmation Is Pending at Your Bank',
      message:
        rawMessage ||
        'Your bank or UPI app has not yet sent the final confirmation. Please do NOT pay again right away to avoid any double charge.',
      hint: 'Wait 1–2 minutes and refresh your My Account orders page, or share your Order ID with our WhatsApp desk to verify status without charging you again.',
      paymentId,
      razorpayOrderId: gatewayOrderId,
      canRetry: false,
      canSaveRecovery: false,
      canSwitchCod: false,
      whatsappSupportUrl: buildSupportWhatsappUrl({
        rawNumber: supportPhone,
        text: `Hi Protect Team, my online payment of ₹${grandTotal} is showing Pending confirmation.\nGateway Order ID: ${gatewayOrderId || 'N/A'}\nPayment Ref: ${paymentId || 'N/A'}\nPlease check before I retry.`,
      }),
    }
  }

  if (code === 'PAYMENT_CANCELLED') {
    return {
      severity: 'warning',
      code,
      badge: 'PAYMENT CANCELLED',
      title: 'Payment Cancelled — Nothing Was Charged',
      message:
        'You closed or exited the payment window before completing payment. Zero amount was deducted and your cart items are still saved.',
      hint: 'You can retry UPI, Cards, or Netbanking again, or switch to Cash on Delivery / WhatsApp in one click.',
      canRetry: true,
      canSaveRecovery: false,
      canSwitchCod: true,
    }
  }

  if (code === 'PAYMENT_BANK_FAILED') {
    const desc = String(meta.description || rawMessage || '').toLowerCase()
    let hint =
      'Please verify your card/UPI limit, enable online transactions in your bank app, or choose another payment method (UPI / Netbanking).'
    if (desc.includes('insufficient') || desc.includes('balance') || desc.includes('limit')) {
      hint = 'Your bank reported insufficient funds or a daily transaction limit. Try another card, UPI ID, or Netbanking.'
    } else if (desc.includes('timeout') || desc.includes('expired') || desc.includes('collect')) {
      hint = 'The UPI approval or bank OTP request timed out before completion. Reopen Razorpay or use Netbanking / Cash on Delivery.'
    } else if (desc.includes('pin') || desc.includes('cvv') || desc.includes('authentication')) {
      hint = 'Bank authentication or PIN/CVV verification did not match. Double-check your details or switch to UPI / Netbanking.'
    }
    return {
      severity: 'error',
      code,
      badge: 'PAYMENT DECLINED BY BANK / UPI',
      title: 'Payment Could Not Be Completed',
      message: meta.description || rawMessage,
      hint,
      paymentId: meta.paymentId || '',
      razorpayOrderId: meta.razorpayOrderId || '',
      canRetry: true,
      canSaveRecovery: false,
      canSwitchCod: true,
      whatsappSupportUrl: buildSupportWhatsappUrl({
        rawNumber: supportPhone,
        text: `Hi Protect Team, I faced a payment decline while ordering (₹${grandTotal}). Payment Ref: ${meta.paymentId || 'N/A'}. Can you help me complete my order?`,
      }),
    }
  }

  if (code === 'SIGNATURE_VERIFICATION_FAILED') {
    const paymentId = meta.paymentId || ''
    return {
      severity: 'error',
      code,
      badge: 'SECURITY CHECK FAILED',
      title: 'Payment Could Not Be Verified',
      message:
        'Our security verification check could not confirm this payment status, so the order was not marked as paid.',
      hint: 'If any amount was debited, your bank automatically refunds unverified attempts within 5–7 business days. Share your Payment ID on WhatsApp if you need urgent help.',
      paymentId,
      razorpayOrderId: meta.razorpayOrderId || '',
      canRetry: true,
      canSaveRecovery: false,
      canSwitchCod: true,
      whatsappSupportUrl: buildSupportWhatsappUrl({
        rawNumber: supportPhone,
        text: `Hi Protect Team, my payment verification failed on checkout (₹${grandTotal}). Payment ID: ${paymentId || 'N/A'}. Please check status.`,
      }),
    }
  }

  if (code === 'SCRIPT_BLOCKED' || code === 'NETWORK_ERROR' || rawMessage.toLowerCase().includes('failed to fetch')) {
    return {
      severity: 'warning',
      code: code || 'NETWORK_ERROR',
      badge: 'CONNECTION INTERRUPTED',
      title: 'Unable to Reach Payment Gateway',
      message:
        'We could not connect securely to the payment gateway. No money was charged. This can happen due to an unstable internet connection, VPN, or browser ad-blocker.',
      hint: 'Check your connection or pause ad-blockers, then click Retry — or place your order via Cash on Delivery / WhatsApp.',
      canRetry: true,
      canSaveRecovery: false,
      canSwitchCod: true,
    }
  }

  if (code === 'RATE_LIMITED' || meta.httpStatus === 429) {
    return {
      severity: 'warning',
      code: 'RATE_LIMITED',
      badge: 'PLEASE WAIT A MOMENT',
      title: 'Too Many Checkout Attempts',
      message: 'For your account safety, checkout requests are temporarily rate-limited after multiple rapid tries.',
      hint: 'Wait about 60 seconds and click Retry Online Payment, or complete your order immediately via Cash on Delivery / WhatsApp.',
      canRetry: true,
      canSaveRecovery: false,
      canSwitchCod: true,
    }
  }

  if (code === 'ORDER_VALIDATION_ERROR' || meta.httpStatus === 400) {
    return {
      severity: 'warning',
      code: 'ORDER_VALIDATION_ERROR',
      badge: 'ORDER DETAILS CHECK',
      title: 'Please Review Cart & Order Total',
      message: rawMessage,
      hint: 'Verify your cart items and coupon code, then try again or confirm via WhatsApp / Cash on Delivery.',
      canRetry: true,
      canSaveRecovery: false,
      canSwitchCod: true,
    }
  }

  if (code === 'GATEWAY_AUTH_OR_SERVER' || meta.httpStatus === 401 || meta.httpStatus >= 500) {
    return {
      severity: 'error',
      code: 'GATEWAY_AUTH_OR_SERVER',
      badge: 'GATEWAY TEMPORARILY UNAVAILABLE',
      title: 'Online Payment Temporarily Unavailable',
      message: 'Our online payment gateway returned a temporary server error. Your account has not been charged.',
      hint: 'You can try again in a moment or finish your order right now with Cash on Delivery / WhatsApp.',
      canRetry: true,
      canSaveRecovery: false,
      canSwitchCod: true,
      whatsappSupportUrl: buildSupportWhatsappUrl({
        rawNumber: supportPhone,
        text: `Hi Protect Team, Razorpay checkout is temporarily unavailable for my ₹${grandTotal} order. Please confirm my order via WhatsApp / COD.`,
      }),
    }
  }

  return {
    severity: 'error',
    code: code || 'CHECKOUT_ERROR',
    badge: 'CHECKOUT NOTICE',
    title: 'Checkout Action Needed',
    message: rawMessage,
    hint: 'Review your details and try again, or choose Cash on Delivery / WhatsApp Order.',
    canRetry: true,
    canSaveRecovery: false,
    canSwitchCod: true,
  }
}
