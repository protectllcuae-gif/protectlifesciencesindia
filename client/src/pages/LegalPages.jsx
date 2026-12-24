import React from 'react'
import { Link } from 'react-router-dom'
import SEO from '../components/SEO'

function PolicyShell({ title, description, updatedAt, sections }) {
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
        <p style={{ fontSize: '12px', letterSpacing: '1.6px', textTransform: 'uppercase', color: 'var(--gold)', fontWeight: 700, marginBottom: '6px' }}>
          Protect Life Sciences
        </p>
        <h1 style={{ fontFamily: '"Cormorant Garamond", serif', fontSize: '36px', color: 'var(--green-dark)', marginBottom: '6px' }}>
          {title}
        </h1>
        <p style={{ fontSize: '13px', opacity: 0.65, marginBottom: '28px' }}>
          Last updated: {updatedAt}
        </p>

        {sections.map((section) => (
          <div key={section.heading} style={{ marginBottom: '24px' }}>
            <h2 style={{ fontSize: '18px', color: 'var(--green-dark)', marginBottom: '8px', fontWeight: 700 }}>
              {section.heading}
            </h2>
            <p style={{ fontSize: '14.5px', color: 'rgba(26,26,26,0.82)' }}>{section.body}</p>
          </div>
        ))}

        <div style={{ marginTop: '32px', paddingTop: '20px', borderTop: '1px solid var(--line-soft)', fontSize: '13.5px', color: 'rgba(26,26,26,0.75)' }}>
          Questions? Contact us at{' '}
          <a href="mailto:sales@protectgummies.com" style={{ color: 'var(--green-dark)', fontWeight: 600 }}>
            sales@protectgummies.com
          </a>{' '}
          or call +91 7385060011.
        </div>
      </div>
    </section>
  )
}

export function PrivacyPolicy() {
  return (
    <PolicyShell
      title="Privacy Policy"
      description="How Protect Life Sciences collects, uses, and protects your personal information across waitlist signups and orders."
      updatedAt="December 2026"
      sections={[
        {
          heading: '1. Information We Collect',
          body: 'When you join our launch waitlist, browse our store, or place an order, we collect information you provide directly (name, email address, phone number, and shipping address) as well as standard analytics and Meta Pixel attribution parameters used to measure campaign performance.',
        },
        {
          heading: '2. How We Use Your Information',
          body: 'We use your contact details to notify you about the Protect Gummies launch, fulfill and ship orders, provide WhatsApp or email support, and share verified promotional offers. We never sell customer lists to third parties.',
        },
        {
          heading: '3. Payments & Data Security',
          body: 'Online payments are processed securely through Razorpay using encrypted HTTPS connections and server-side signature verification. We do not store raw credit card, debit card, or UPI PIN credentials on our servers.',
        },
        {
          heading: '4. Your Rights & Contact',
          body: 'You may request access to, correction of, or deletion of your waitlist or customer data at any time by emailing sales@protectgummies.com.',
        },
      ]}
    />
  )
}

export function Terms() {
  return (
    <PolicyShell
      title="Terms & Conditions"
      description="Terms of service governing website usage, promotional offers, orders, and product disclaimers for Protect Life Sciences."
      updatedAt="December 2026"
      sections={[
        {
          heading: '1. General Use & Product Guidance',
          body: 'Our nutraceutical gummies are formulated under strict pharmaceutical and food safety quality standards for everyday adult wellness unless stated otherwise. Nutraceutical supplements are not intended to diagnose, treat, cure, or prevent any disease. Consult a healthcare professional if pregnant, nursing, or under medication.',
        },
        {
          heading: '2. Pricing, Promotions & Launch Access',
          body: 'All prices on the India storefront are displayed in Indian Rupees (INR). Early-access offers (including launch promo codes) are valid for the stated promotional dates and may be updated or discontinued without prior notice.',
        },
        {
          heading: '3. Order Verification & Acceptance',
          body: 'Orders placed online are confirmed upon successful Razorpay verification or WhatsApp/COD confirmation. Protect Life Sciences reserves the right to cancel orders exhibiting fraudulent activity, pricing errors, or unserviceable pin codes with full refund.',
        },
      ]}
    />
  )
}

export function RefundPolicy() {
  return (
    <PolicyShell
      title="Shipping, Cancellation & Refund Policy"
      description="Delivery timelines, order cancellations, damaged-item replacement, and refund rules for Protect Gummies."
      updatedAt="December 2026"
      sections={[
        {
          heading: '1. Shipping & Delivery (India)',
          body: 'Orders are typically dispatched within 24–48 business hours. Free shipping applies automatically to orders of ₹999 or above across India; a flat ₹99 shipping charge applies below ₹999. Standard delivery takes 3–7 business days depending on destination pin code.',
        },
        {
          heading: '2. Cancellations Before Dispatch',
          body: 'Orders may be cancelled prior to courier handover by messaging +91 7385060011 or emailing sales@protectgummies.com with your Order ID.',
        },
        {
          heading: '3. Damaged or Wrong Items & Refunds',
          body: 'Due to food-grade safety regulations, opened supplement bottles cannot be returned unless defective. If you receive a damaged, leaked, expired, or incorrect bottle, share an unboxing photo/video within 48 hours of delivery for a free replacement or full refund to your original payment method within 5–7 business days.',
        },
      ]}
    />
  )
}
