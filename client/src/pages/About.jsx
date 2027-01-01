import React from 'react'
import { Link } from 'react-router-dom'
import { Globe, ShieldCheck, Truck } from 'lucide-react'
import SEO from '../components/SEO'

export default function About() {
  return (
    <div className="about-page">
      <SEO
        title="About Us | Scientific Nutraceutical Pioneers"
        description="Learn about Protect Life Sciences. Discover our pharmaceutical-grade nutraceutical gummies and strict lab-tested quality standards."
        keywords="about protect life sciences, premium health gummies manufacturers, nutraceutical company, fssai licensed gummies"
      />
      <section className="pg-page-hero" aria-label="About Protect Life Sciences">
        <div className="container">
          <Link className="pg-back-link" to="/" style={{ display: 'inline-block', marginBottom: '16px', color: '#e8c872', textDecoration: 'none' }}>← Back to home</Link>
          <p className="eyebrow">Our Story</p>
          <h1>Not Here to Do Things the Usual Way.</h1>
          <p>We believe everyday supplementation should be simpler, more enjoyable, and designed around how people actually live.</p>
        </div>
      </section>

      <section className="section container about-grid">
        <div className="about-story">
          <p className="eyebrow">The Philosophy</p>
          <h2>Pharmaceutical Rigour Meets Real Taste</h2>
          <p>
            Protect Life Sciences was built with a straightforward belief: daily health shouldn&apos;t feel like swallowing another chalky pill from the back of a drawer.
          </p>
          <p style={{ marginTop: '16px' }}>
            Under technical guidance from our USA formulation team and produced in pharma-grade clean-label facilities, every Protect Gummy delivers bioavailable vitamins, minerals, and botanicals in a clean-label, sugar-free gummy format.
          </p>
          <p style={{ marginTop: '16px' }}>
            From restful Magnesium and Melatonin to vibrant Glutathione, Vitamin C, and Shilajit, each batch goes through strict quality and stability checks across 20+ global markets and nationwide delivery across India.
          </p>
        </div>
        <div className="about-image-block">
          <div className="about-badge"><Truck size={16} aria-hidden="true" style={{ marginRight: '8px', verticalAlign: 'text-bottom' }} />Pan-India Delivery</div>
          <div className="about-badge" style={{ marginTop: '12px' }}><Globe size={16} aria-hidden="true" style={{ marginRight: '8px', verticalAlign: 'text-bottom' }} />20+ Global Markets</div>
          <div className="about-badge" style={{ marginTop: '12px' }}><ShieldCheck size={16} aria-hidden="true" style={{ marginRight: '8px', verticalAlign: 'text-bottom' }} />FSSAI Licensed</div>
        </div>
      </section>

      <section className="section about-certifications">
        <div className="container">
          <p className="eyebrow">Credentials</p>
          <h2>Manufacturing Standards</h2>
          <div className="cert-grid">
            <div className="cert-card">
              <h3>FSSAI Licensed</h3>
              <p>Compliant with Indian food &amp; nutraceutical safety standards for complete consumer trust.</p>
            </div>
            <div className="cert-card">
              <h3>USFDA Standards</h3>
              <p>Processes aligned with United States Food &amp; Drug Administration nutraceutical standards.</p>
            </div>
            <div className="cert-card">
              <h3>Pharma Grade</h3>
              <p>Standardized active extracts and strict potency validation at every production stage.</p>
            </div>
            <div className="cert-card">
              <h3>Clean Formulation</h3>
              <p>Fruit-pectin base, zero added sugar, and no artificial synthetic dyes.</p>
            </div>
          </div>
        </div>
      </section>

      <section className="section container about-cta">
        <h2>Explore the Lineup or Partner With Us</h2>
        <p>Shop single jars and curated wellness bundles, or reach out for retail and B2B distribution across India.</p>
        <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap', justifyContent: 'center', marginTop: '24px' }}>
          <Link to="/shop" className="btn btn-gold">Explore Collection</Link>
          <Link to="/contact" className="btn btn-outline-dark">Contact Our Team</Link>
        </div>
      </section>
    </div>
  )
}
