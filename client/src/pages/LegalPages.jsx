import React, { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { addDoc, collection, serverTimestamp } from 'firebase/firestore'
import { CheckCircle2, Cookie, ShieldAlert, SlidersHorizontal, Trash2 } from 'lucide-react'
import { db } from '../firebase'
import SEO from '../components/SEO'
import { useToast } from '../context/ToastContext'

const BUSINESS_IDENTITY_NOTE = (
  <div
    style={{
      marginTop: '28px',
      padding: '18px 20px',
      borderRadius: '12px',
      background: 'rgba(15, 45, 34, 0.045)',
      border: '1px solid rgba(22, 56, 41, 0.14)',
      fontSize: '13.5px',
      color: 'rgba(26, 26, 26, 0.85)',
      lineHeight: 1.7,
    }}
  >
    <strong style={{ display: 'block', color: 'var(--green-dark)', marginBottom: '6px' }}>
      Business Entity &amp; Grievance Officer Details
    </strong>
    <div>
      <strong>India Merchant &amp; Operating Entity:</strong> AS MEDCONNECT (Proprietor: Shakeel Khan) — Authorized India Online Storefront Operator for Protect Gummies (Protect Life Sciences)
    </div>
    <div>
      <strong>Registered Office (GST Principal Place of Business):</strong> Flat No. C-1501, 15th Floor, Elina Living, Katraj Hadapsar Road, Mohammad Wadi, Pune, Maharashtra 411060, India
    </div>
    <div>
      <strong>India Operations &amp; Dispatch Desk (Udyam):</strong> Shop No. 23, Ground Floor, The Vue, Near Sai Service, Kondhwa BK, NIBM Road, Pune, Maharashtra 411048, India
    </div>
    <div>
      <strong>Regulatory &amp; Tax Identifiers:</strong> GSTIN: <strong>27JGYPK6322L3ZE</strong> &bull; Udyam Registration: <strong>UDYAM-MH-26-0315152</strong> (FSSAI License &amp; GSTIN printed on every retail bottle label and tax invoice).
    </div>
    <div>
      <strong>Grievance Officer &amp; Privacy Desk:</strong> Customer Care &amp; Privacy Officer &bull;{' '}
      <a href="mailto:sales@protectgummies.com" style={{ color: 'var(--green-dark)', fontWeight: 600 }}>
        sales@protectgummies.com
      </a>{' '}
      &bull; +91 7385060011 (Mon–Sat, 9:00 AM – 6:00 PM IST). Complaints and privacy requests are acknowledged within 48 hours and resolved within 15 working days.
    </div>
  </div>
)

function PolicyShell({ title, description, updatedAt, sections, extra = null }) {
  return (
    <section className="dashboard-page">
      <SEO title={title} description={description} />
      <div className="dashboard-card" style={{ maxWidth: '860px', textAlign: 'left', lineHeight: 1.75 }}>
        <Link
          to="/"
          className="pg-back-link"
          style={{ display: 'inline-block', marginBottom: '18px', color: 'var(--green-mid)', textDecoration: 'none', fontWeight: 600 }}
        >
          ← Back to home
        </Link>
        <p style={{ fontSize: '12px', letterSpacing: '1.6px', textTransform: 'uppercase', color: '#8a6b20', fontWeight: 700, marginBottom: '6px' }}>
          Protect Life Sciences
        </p>
        <h1 style={{ fontFamily: '"Cormorant Garamond", serif', fontSize: '36px', color: 'var(--green-dark)', marginBottom: '6px' }}>
          {title}
        </h1>
        <p style={{ fontSize: '13px', color: '#4b5563', marginBottom: '28px' }}>
          Last updated: {updatedAt}
        </p>

        {sections.map((section) => (
          <div key={section.heading} style={{ marginBottom: '24px' }}>
            <h2 style={{ fontSize: '18px', color: 'var(--green-dark)', marginBottom: '8px', fontWeight: 700 }}>
              {section.heading}
            </h2>
            <p style={{ fontSize: '14.5px', color: 'rgba(26,26,26,0.85)' }}>{section.body}</p>
          </div>
        ))}

        {extra}
        {BUSINESS_IDENTITY_NOTE}
      </div>
    </section>
  )
}

export function PrivacyPolicy() {
  return (
    <PolicyShell
      title="Privacy Policy"
      description="How Protect Life Sciences collects, uses, protects, and deletes personal data across accounts, Early Access, and orders."
      updatedAt="December 2026"
      sections={[
        {
          heading: '1. Information We Collect',
          body: 'When you create an account, join our Early Access list, browse our store, or place an order, we collect only the details needed to serve you: your name, email address, phone/WhatsApp number, shipping address, and order history. With your cookie consent, we also collect pseudonymous analytics and attribution signals (UTM parameters, device type, and page/product interactions) to improve the store.',
        },
        {
          heading: '2. How We Use Your Information',
          body: 'We use your details to authenticate your account, process payments, dispatch orders via our courier partners, send order updates, and share launch or replenishment notifications only when you have opted in. You can opt out of promotional WhatsApp messages at any time by replying STOP, and opt out of marketing emails using the unsubscribe link. We never sell customer lists to third parties.',
        },
        {
          heading: '3. Third-Party Service Providers, Payment Processing & Data Security',
          body: 'Online payments are processed through PCI-DSS compliant independent payment gateways (Razorpay Software Private Limited, HDFC Bank SmartGateway, and authorized banking partners) using encrypted HTTPS connections and server-side verification — we never store card numbers, CVVs, or UPI PINs. By placing an order and completing checkout, you provide express informed consent to share necessary customer and transaction details (such as your name, contact details, billing/shipping information, and order metadata) with Razorpay and its affiliates/facility providers (i) to process your payment and deliver checkout services, (ii) for transaction tracking and fraud prevention, and (iii) to comply with applicable Indian laws and lawful regulatory or governmental notices (including under Section 94 of BNSS). Razorpay processes payment data as an independent payment aggregator under its own Privacy Policy (razorpay.com/privacy/). Orders are fulfilled by AS MEDCONNECT using Bigship Logistics for courier dispatch and live tracking. Authentication and database records are secured on Google Firebase with strict role-based access controls. With your consent, we use Google Analytics 4 (GA4), Google Tag Manager (GTM), Meta Pixel, and Meta Conversions API (with SHA-256 hashed identifiers), as well as Meta WhatsApp Cloud API for order & opt-in reminders.',
        },
        {
          heading: '4. Children’s Privacy & 18+ Age Requirement',
          body: 'While Protect Gummies offers Kids Multivitamin Gummies formulated for children, our website, account registration, Early Access signups, and checkout are strictly intended for adults aged 18 years or older (such as parents and legal guardians). We do not knowingly collect personal data directly from children under 18 without verifiable parental consent, in accordance with India’s Digital Personal Data Protection (DPDP) Act. If you believe a minor has submitted personal details without parental consent, please use our Data Deletion Request page and we will erase the record promptly.',
        },
        {
          heading: '5. Your Privacy Rights & Self-Service Data Deletion',
          body: 'You have the right to access, correct, withdraw consent for, or permanently delete your personal data at any time. You can update your cookie preferences via Cookie Settings in the footer or submit a self-service erasure request directly through our Data Deletion Request page.',
        },
      ]}
      extra={
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginTop: '8px' }}>
          <Link to="/data-deletion" className="btn btn-gold" style={{ fontSize: '13px', padding: '10px 18px' }}>
            Request Data Deletion
          </Link>
          <Link to="/cookie-policy" className="btn btn-outline-dark" style={{ fontSize: '13px', padding: '10px 18px' }}>
            View Cookie Policy
          </Link>
        </div>
      }
    />
  )
}

export function Terms() {
  return (
    <PolicyShell
      title="Terms & Conditions"
      description="Terms of service governing website usage, age eligibility, promotional offers, orders, and nutraceutical disclaimers for Protect Life Sciences."
      updatedAt="December 2026"
      sections={[
        {
          heading: '1. Age Eligibility & Parental Consent',
          body: 'By creating an account, registering for Early Access, or placing an order on protectgummies.com, you confirm that you are at least 18 years old (or the age of legal majority in your jurisdiction). Purchases of Kids Multivitamin Gummies must be made by a parent or legal guardian aged 18+.',
        },
        {
          heading: '2. General Use & Nutraceutical Disclaimer',
          body: 'Our nutraceutical gummies are formulated under strict food safety and quality standards for everyday nutritional support. Nutraceutical supplements are not intended to diagnose, treat, cure, or prevent any disease. Always check the ingredient panel for allergens and consult a qualified healthcare professional if pregnant, nursing, taking medication, or selecting supplements for children.',
        },
        {
          heading: '3. Transparent Pricing & Promotional Offers',
          body: 'All prices on the India storefront are displayed transparently in Indian Rupees (INR) inclusive of applicable taxes. Shipping charges (Free on orders ₹999 and above; flat ₹99 below ₹999) are displayed clearly prior to payment with zero hidden fees. Promotional codes and Early Access discounts apply to stated dates and eligible carts.',
        },
        {
          heading: '4. Order Verification, Payment Processing & Customer Consent',
          body: 'Orders placed online on protectgummies.com are sold and fulfilled in India by AS MEDCONNECT (GSTIN: 27JGYPK6322L3ZE) and confirmed upon successful payment verification via Razorpay (UPI, Credit/Debit Cards, Netbanking, Wallets), HDFC Bank SmartGateway, or Cash on Delivery (COD) confirmation. By initiating an online payment, you consent to sharing necessary personal and transaction information with Razorpay Software Private Limited and its affiliates/banking partners for payment processing, transaction tracking, fraud prevention, and compliance with applicable Indian laws and lawful regulatory notices. Razorpay acts solely as an independent payment gateway provider and is not responsible for product fulfillment, delivery, or warranties, which remain the sole responsibility of AS MEDCONNECT. AS MEDCONNECT / Protect Life Sciences reserves the right to cancel orders exhibiting fraudulent activity, pricing errors, stock unavailability, or unserviceable pin codes, with a full refund for any prepaid amount.',
        },
        {
          heading: '5. Intellectual Property & Licensing',
          body: 'All Protect Life Sciences trademarks, product photography, formulations, copy, and licensed fonts/assets displayed on this storefront remain the property of Protect Life Sciences FZE LLC or their respective licensors and may not be reproduced without written permission.',
        },
      ]}
    />
  )
}

export function ShippingPolicy() {
  return (
    <PolicyShell
      title="Shipping & Delivery Policy"
      description="Order dispatch timelines, India shipping charges, Bigship courier delivery windows, and live order tracking for Protect Gummies (AS MEDCONNECT)."
      updatedAt="December 2026"
      sections={[
        {
          heading: '1. Dispatch & Processing Time',
          body: 'All confirmed orders placed on protectgummies.com are processed and dispatched by AS MEDCONNECT within 24–48 business hours (Monday to Saturday, excluding public holidays) from our Pune, Maharashtra dispatch hub via Bigship Logistics and leading national courier partners.',
        },
        {
          heading: '2. Shipping Charges (India)',
          body: 'Free standard shipping applies automatically to all orders of ₹999 or above across India. For orders below ₹999, a transparent flat shipping fee of ₹99 is displayed clearly at checkout prior to payment.',
        },
        {
          heading: '3. Estimated Delivery Timelines',
          body: 'Standard delivery across India takes 3–7 business days from dispatch depending on the destination pin code (metro cities typically receive orders within 2–4 business days; remote areas within 5–7 business days).',
        },
        {
          heading: '4. Order Tracking & Delivery Support',
          body: 'Once your order is dispatched, tracking details and courier AWB numbers are shared via email/WhatsApp and displayed live in My Account (Dashboard). For delivery assistance, contact +91 7385060011 or sales@protectgummies.com with your Order ID.',
        },
      ]}
      extra={
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginTop: '8px' }}>
          <Link to="/refund-policy" className="btn btn-outline-dark" style={{ fontSize: '13px', padding: '10px 18px' }}>
            View Cancellation &amp; Refund Policy
          </Link>
        </div>
      }
    />
  )
}

export function RefundPolicy() {
  return (
    <PolicyShell
      title="Shipping, Cancellation & Refund Policy"
      description="Delivery timelines, Bigship courier tracking, order cancellations, damaged-item replacements, and refund rules for Protect Gummies."
      updatedAt="December 2026"
      sections={[
        {
          heading: '1. Shipping & Delivery (India)',
          body: 'Orders are typically dispatched within 24–48 business hours from our Pune, India dispatch hub via Bigship Logistics and leading national courier partners. Free shipping applies automatically to orders of ₹999 or above across India; a flat ₹99 shipping fee applies below ₹999. Standard delivery takes 3–7 business days depending on destination pin code, with live tracking available in My Account.',
        },
        {
          heading: '2. Cancellations Before Dispatch',
          body: 'Orders that have not yet been dispatched can be cancelled directly from My Account (Dashboard) or by messaging +91 7385060011 / emailing sales@protectgummies.com with your Order ID. Prepaid cancellations are refunded in full to the original payment method within 5–7 business days.',
        },
        {
          heading: '3. Damaged, Leaked, or Incorrect Items & Refunds',
          body: 'Due to food-grade nutraceutical safety regulations, opened supplement bottles cannot be returned unless defective. If you receive a damaged, leaked, expired, or incorrect bottle, submit a Return Request from My Account or share an unboxing photo/video within 48 hours of delivery for a free replacement or full refund to your original payment method within 5–7 business days.',
        },
      ]}
    />
  )
}

export function CookiePolicy() {
  const openCookieModal = () => {
    window.dispatchEvent(new Event('pls:open-cookie-settings'))
  }

  return (
    <PolicyShell
      title="Cookie Policy"
      description="How Protect Gummies uses essential, analytics, and marketing cookies and how you can manage your preferences."
      updatedAt="December 2026"
      sections={[
        {
          heading: '1. What Are Cookies & Local Storage?',
          body: 'Cookies and browser local storage are small files stored on your device when you visit protectgummies.com. They keep your shopping cart intact, remember your login session, and — only with your permission — help us understand store performance.',
        },
        {
          heading: '2. Strictly Necessary Cookies (Always Active)',
          body: 'These are required for the website to function safely and cannot be turned off. They power your shopping cart (pls_cart), Firebase Authentication session, CSRF/checkout protection, and remembering your cookie consent choice (pls_analytics_consent).',
        },
        {
          heading: '3. Analytics & Performance Cookies (Optional)',
          body: 'Used only when Analytics consent is enabled. Google Analytics 4 (GA4) and Google Tag Manager (GTM) help us measure page load experience, product interest, video engagement, and checkout drop-offs using pseudonymous identifiers.',
        },
        {
          heading: '4. Marketing & Attribution Cookies (Optional)',
          body: 'Used only when Marketing consent is enabled. Meta Pixel (_fbp, _fbc) and campaign UTM parameters help us measure ad effectiveness and avoid showing irrelevant advertisements.',
        },
        {
          heading: '5. Managing or Changing Your Consent',
          body: 'You can switch between Essential Only, Custom Preferences, or Accept All at any time using the button below or via the Cookie Settings link in the website footer. You may also clear or block cookies through your browser settings.',
        },
      ]}
      extra={
        <div style={{ marginTop: '12px', display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
          <button
            type="button"
            className="btn btn-gold"
            onClick={openCookieModal}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '13.5px', padding: '10px 20px' }}
          >
            <SlidersHorizontal size={15} aria-hidden="true" />
            <span>Open Cookie Settings</span>
          </button>
          <span style={{ fontSize: '12.5px', color: '#4b5563', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <Cookie size={14} aria-hidden="true" /> Changes apply immediately on this browser.
          </span>
        </div>
      }
    />
  )
}

const REQUEST_TYPES = [
  { id: 'full_account_erasure', label: 'Delete customer account & profile' },
  { id: 'early_access_erasure', label: 'Delete Early Access / waitlist record' },
  { id: 'marketing_opt_out', label: 'Remove from all marketing lists' },
  { id: 'minor_data_erasure', label: 'Urgent: Delete minor’s data (under 18)' },
]

export function DataDeletionPage() {
  const [searchParams] = useSearchParams()
  const { showToast } = useToast()
  const [name, setName] = useState(() => searchParams.get('name') || '')
  const [email, setEmail] = useState(() => searchParams.get('email') || '')
  const [phone, setPhone] = useState('')
  const [requestType, setRequestType] = useState(REQUEST_TYPES[0].id)
  const [details, setDetails] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [submittedRef, setSubmittedRef] = useState('')

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')

    const cleanName = name.trim()
    const cleanEmail = email.trim().toLowerCase()
    if (cleanName.length < 2) {
      setError('Please enter your full name.')
      return
    }
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Please enter the email address associated with your account or registration.')
      return
    }
    if (!confirmed) {
      setError('Please confirm that you understand account deletion is permanent.')
      return
    }

    setBusy(true)
    try {
      const selectedLabel = REQUEST_TYPES.find((r) => r.id === requestType)?.label || requestType
      const messageBody = [
        `[SELF-SERVICE DATA DELETION REQUEST]`,
        `Type: ${selectedLabel}`,
        details.trim() ? `Notes: ${details.trim()}` : 'Notes: None provided',
      ]
        .join('\n')
        .slice(0, 2900)

      const docRef = await addDoc(collection(db, 'enquiries'), {
        name: cleanName.slice(0, 120),
        company: 'DATA_DELETION_REQUEST',
        email: cleanEmail.slice(0, 160),
        phone: phone.trim().slice(0, 30),
        message: messageBody,
        createdAt: serverTimestamp(),
      })

      const refCode = `DDR-${String(docRef?.id || Date.now()).slice(-6).toUpperCase()}`
      setSubmittedRef(refCode)
      showToast(`Data deletion request ${refCode} received.`, 'success')
    } catch (err) {
      const msg = err?.message || 'Could not submit your request right now. Please email sales@protectgummies.com.'
      setError(msg)
      showToast('Could not submit request. Please try again.', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="dashboard-page">
      <SEO
        title="Data Deletion Request | Privacy Rights"
        description="Submit a self-service request to erase your Protect Gummies account, Early Access record, or marketing contact data."
      />
      <div className="dashboard-card" style={{ maxWidth: '760px', textAlign: 'left', lineHeight: 1.7 }}>
        <Link
          to="/"
          className="pg-back-link"
          style={{ display: 'inline-block', marginBottom: '18px', color: 'var(--green-mid)', textDecoration: 'none', fontWeight: 600 }}
        >
          ← Back to home
        </Link>
        <p style={{ fontSize: '12px', letterSpacing: '1.6px', textTransform: 'uppercase', color: '#8a6b20', fontWeight: 700, marginBottom: '6px' }}>
          Privacy &amp; DPDP Compliance
        </p>
        <h1 style={{ fontFamily: '"Cormorant Garamond", serif', fontSize: '34px', color: 'var(--green-dark)', marginBottom: '8px' }}>
          Request Data Deletion
        </h1>
        <p style={{ fontSize: '14.5px', color: '#374151', marginBottom: '22px' }}>
          You are in complete control of your personal information. Use this form to request deletion of your customer account, Early Access signup, or marketing data. Note that statutory tax/invoice records for completed orders may be retained only as required by Indian law.
        </p>

        {submittedRef ? (
          <div
            role="status"
            style={{
              padding: '24px',
              borderRadius: '14px',
              background: 'rgba(16, 185, 129, 0.08)',
              border: '1px solid rgba(16, 185, 129, 0.35)',
              color: '#065f46',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px' }}>
              <CheckCircle2 size={24} color="#059669" aria-hidden="true" />
              <strong style={{ fontSize: '18px' }}>Request Submitted ({submittedRef})</strong>
            </div>
            <p style={{ fontSize: '14px', marginBottom: '10px' }}>
              We have logged your data deletion request for <strong>{email}</strong>. Our Privacy Officer will verify ownership and complete deletion within 7 business days (and confirm via email).
            </p>
            <Link to="/" className="btn btn-gold" style={{ fontSize: '13px', padding: '9px 18px', marginTop: '6px', display: 'inline-block' }}>
              Return to Home
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="ddr-form" noValidate>
            {error && (
              <div
                role="alert"
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '8px',
                  padding: '11px 14px',
                  borderRadius: '10px',
                  background: '#fef2f2',
                  border: '1px solid #fecaca',
                  color: '#991b1b',
                  fontSize: '13.5px',
                  marginBottom: '14px',
                }}
              >
                <ShieldAlert size={16} aria-hidden="true" style={{ flexShrink: 0, marginTop: '2px' }} />
                <span>{error}</span>
              </div>
            )}

            <div className="ddr-grid">
              <label className="ddr-label">
                Full Name *
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your full name"
                  className="ddr-input"
                />
              </label>

              <label className="ddr-label">
                Registered Email Address *
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="ddr-input"
                />
              </label>
            </div>

            <div className="ddr-grid">
              <label className="ddr-label">
                Phone / WhatsApp Number (optional)
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 XXXXXXXXXX"
                  className="ddr-input"
                />
              </label>

              <label className="ddr-label">
                What would you like us to delete? *
                <select
                  value={requestType}
                  onChange={(e) => setRequestType(e.target.value)}
                  className="ddr-input"
                >
                  {REQUEST_TYPES.map((rt) => (
                    <option key={rt.id} value={rt.id}>
                      {rt.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="ddr-label">
              Additional Details (optional)
              <textarea
                rows={3}
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                placeholder="Any specific Order ID or notes to help us process your request faster..."
                className="ddr-input"
              />
            </label>

            <label className="ddr-consent-row">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
              />
              <span>
                I confirm I am the owner (or parent/legal guardian) of this data and understand that erasing my account permanently removes access to saved order history.
              </span>
            </label>

            <button
              type="submit"
              className="btn btn-gold"
              disabled={busy}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', marginTop: '6px' }}
            >
              <Trash2 size={15} aria-hidden="true" />
              <span>{busy ? 'Submitting Request...' : 'Submit Data Deletion Request'}</span>
            </button>
          </form>
        )}

        {BUSINESS_IDENTITY_NOTE}
      </div>
    </section>
  )
}
