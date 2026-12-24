import React from 'react'
import { Link } from 'react-router-dom'
import {
  Leaf,
  Sun,
  Zap,
  Moon,
  Smile,
  ArrowRight,
} from 'lucide-react'
import VideoShowcase from './VideoShowcase'

const WELLNESS_GOALS = [
  {
    id: 'everyday',
    label: 'Everyday Wellness',
    to: '/shop?goal=everyday',
    bg: '#eef3ea',
    accent: '#2f5a39',
    Icon: Leaf,
    image: '/images/goals/goal-everyday.jpg',
    alt: 'Mango & citrus daily wellness gummy cubes',
  },
  {
    id: 'skin',
    label: 'Skin & Radiance',
    to: '/shop?goal=skin',
    bg: '#f7eff5',
    accent: '#7a4576',
    Icon: Sun,
    image: '/images/goals/goal-skin.jpg',
    alt: 'Blueberry skin radiance gummy cubes',
  },
  {
    id: 'energy',
    label: 'Energy & Stamina',
    to: '/shop?goal=energy',
    bg: '#f9f2e5',
    accent: '#9f6818',
    Icon: Zap,
    image: '/images/goals/goal-energy.jpg',
    alt: 'Amber botanical energy and stamina gummy cubes',
  },
  {
    id: 'sleep',
    label: 'Sleep & Relaxation',
    to: '/shop?goal=sleep',
    bg: '#eef3f8',
    accent: '#2f5880',
    Icon: Moon,
    image: '/images/goals/goal-sleep.jpg',
    alt: 'Calming vanilla sleep and relaxation gummy cubes',
  },
  {
    id: 'kids',
    label: 'Kids Wellness',
    to: '/shop?goal=kids',
    bg: '#fcefe6',
    accent: '#a35131',
    Icon: Smile,
    image: '/images/goals/goal-kids.jpg',
    alt: 'Kids wellness gummy bears',
  },
]

export default function WellnessGoalsAndStories() {
  return (
    <section id="wellnessGoals" className="wgs-section" aria-label="Shop by Wellness Goals and Interactive Videos">
      <div className="container">
        {/* ── Shop by Your Wellness Goals ── */}
        <div className="wgs-head">
          <span className="wgs-head__line" aria-hidden="true" />
          <h2 className="wgs-head__title">Shop by Your Wellness Goals</h2>
          <span className="wgs-head__line" aria-hidden="true" />
        </div>

        <div className="wgs-goals-grid">
          {WELLNESS_GOALS.map(({ id, label, to, bg, accent, Icon, image, alt }) => (
            <Link
              key={id}
              to={to}
              className="wgs-goal-card"
              style={{ backgroundColor: bg, '--goal-accent': accent }}
            >
              <div className="wgs-goal-card__copy">
                <span className="wgs-goal-card__icon" aria-hidden="true">
                  <Icon size={20} strokeWidth={1.7} />
                </span>
                <span className="wgs-goal-card__label">
                  <span>{label}</span>
                  <ArrowRight size={13} className="wgs-goal-card__arrow" aria-hidden="true" />
                </span>
              </div>
              <div className="wgs-goal-card__media">
                <img src={image} alt={alt} loading="lazy" />
              </div>
            </Link>
          ))}
        </div>

        {/* ── Interactive Vertical & Horizontal Video Section ── */}
        <VideoShowcase />
      </div>
    </section>
  )
}
