import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Heart,
  Monitor,
  Pause,
  Play,
  RotateCcw,
  ShoppingCart,
  Smartphone,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import { useProducts } from '../context/ProductContext'
import { useCampaign } from '../context/CampaignContext'
import { resolveVideoPlaybackSource, seedVideos } from '../videos-catalog'
import { getStockStatus } from '../utils/inventory'
import {
  trackVideoComplete,
  trackVideoImpression,
  trackVideoMuteToggle,
  trackVideoPause,
  trackVideoProgress,
  trackVideoStart,
} from '../utils/tracking'

function formatSec(totalSec) {
  const sec = Math.max(0, Math.floor(totalSec || 0))
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

export default function VideoShowcase() {
  const { products: contextProducts, videos: contextVideos } = useProducts()
  const { addToCart, cart } = useOutletContext() || {}
  const { activePhase } = useCampaign()

  const trackRef = useRef(null)
  const videoRef = useRef(null)
  const cardRefsMap = useRef(new Map())
  const impressedIdsRef = useRef(new Set())
  const watchSessionRef = useRef({ videoId: null, started: false, milestones: new Set() })

  const [activeVideoIndex, setActiveVideoIndex] = useState(null)
  const [isPlaying, setIsPlaying] = useState(false)
  const [isMuted, setIsMuted] = useState(true)
  const [progressSec, setProgressSec] = useState(0)
  const [justAddedSlug, setJustAddedSlug] = useState('')

  const [likedIds, setLikedIds] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('pls_liked_videos') || '[]')
      return Array.isArray(saved) ? saved : []
    } catch {
      return []
    }
  })

  const allVideos = useMemo(() => {
    const base =
      Array.isArray(contextVideos) && contextVideos.length > 0 ? contextVideos : seedVideos
    return base.filter((v) => v.is_active !== false)
  }, [contextVideos])

  const activeVideo =
    activeVideoIndex !== null ? allVideos[activeVideoIndex] || null : null

  const linkedProduct = useMemo(() => {
    if (!activeVideo?.productSlug) return null
    const prods = Array.isArray(contextProducts) ? contextProducts : []
    return (
      prods.find(
        (p) =>
          p.slug === activeVideo.productSlug ||
          p.id === activeVideo.productSlug ||
          String(p.slug || '').includes(activeVideo.productSlug)
      ) || prods[0] || null
    )
  }, [activeVideo, contextProducts])

  const playback = resolveVideoPlaybackSource(activeVideo?.videoUrl)
  const resolvedPlayerType =
    playback.kind === 'video'
      ? 'html5'
      : playback.kind === 'iframe'
        ? /vimeo/i.test(playback.src || '')
          ? 'vimeo'
          : 'youtube'
        : 'interactive_reel'
  const durationSec = Number(activeVideo?.durationSec) || 24
  const scenes =
    Array.isArray(activeVideo?.scenes) && activeVideo.scenes.length > 0
      ? activeVideo.scenes
      : [{ image: activeVideo?.posterUrl || '/images/stories/story-macro.jpg', caption: activeVideo?.title || '' }]

  const activeSceneIndex = Math.min(
    scenes.length - 1,
    Math.floor((progressSec / Math.max(1, durationSec)) * scenes.length)
  )
  const activeScene = scenes[activeSceneIndex] || scenes[0]

  // Meaningful video impression tracking (>= 50% visible in viewport, never on simple page load)
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined' || allVideos.length === 0) return undefined
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return
          const vidId = entry.target.getAttribute('data-video-id')
          if (!vidId || impressedIdsRef.current.has(vidId)) return
          const matched = allVideos.find((v) => String(v.id) === String(vidId))
          if (!matched) return
          impressedIdsRef.current.add(vidId)
          const srcInfo = resolveVideoPlaybackSource(matched.videoUrl)
          const pType = srcInfo.kind === 'video' ? 'html5' : srcInfo.kind === 'iframe' ? 'youtube_or_vimeo' : 'interactive_reel'
          trackVideoImpression(matched, { playerType: pType, playMode: 'manual' })
        })
      },
      { threshold: 0.5 }
    )
    cardRefsMap.current.forEach((node) => {
      if (node) observer.observe(node)
    })
    return () => observer.disconnect()
  }, [allVideos])

  useEffect(() => {
    setProgressSec(0)
    watchSessionRef.current = {
      videoId: activeVideo?.id || null,
      started: false,
      milestones: new Set(),
    }
  }, [activeVideo?.id])

  // Track video_start and 25%, 50%, 75%, 100% milestones without duplicates
  useEffect(() => {
    if (!activeVideo || !isPlaying) return
    const sess = watchSessionRef.current
    if (sess.videoId !== activeVideo.id) {
      sess.videoId = activeVideo.id
      sess.started = false
      sess.milestones = new Set()
    }
    const effectiveDuration =
      playback.kind === 'video' && videoRef.current?.duration > 0
        ? videoRef.current.duration
        : durationSec
    const pct = Math.min(100, Math.round((progressSec / Math.max(1, effectiveDuration)) * 100))

    if (!sess.started) {
      sess.started = true
      trackVideoStart(activeVideo, { playerType: resolvedPlayerType, playMode: 'manual' })
    }
    for (const m of [25, 50, 75]) {
      if (pct >= m && !sess.milestones.has(m)) {
        sess.milestones.add(m)
        trackVideoProgress(activeVideo, m, { playerType: resolvedPlayerType, playMode: 'manual' })
      }
    }
    if (pct >= 98 && !sess.milestones.has(100)) {
      sess.milestones.add(100)
      trackVideoComplete(activeVideo, { playerType: resolvedPlayerType, playMode: 'manual' })
    }
  }, [activeVideo, isPlaying, progressSec, durationSec, playback.kind, resolvedPlayerType])

  // Interactive motion-reel timer when no external mp4/iframe URL is attached
  useEffect(() => {
    if (!activeVideo || !isPlaying || playback.kind !== 'interactive') return undefined
    const interval = setInterval(() => {
      setProgressSec((prev) => {
        if (prev + 0.5 >= durationSec) return 0
        return prev + 0.5
      })
    }, 500)
    return () => clearInterval(interval)
  }, [activeVideo, isPlaying, playback.kind, durationSec])

  // Sync HTML5 video playback when modal is open
  useEffect(() => {
    const el = videoRef.current
    if (!el || !activeVideo || playback.kind !== 'video') return
    el.muted = isMuted
    if (isPlaying) {
      el.play?.().catch(() => {})
    } else {
      el.pause?.()
    }
  }, [activeVideo, isPlaying, isMuted, playback.kind])

  // Keyboard navigation in open video player modal
  useEffect(() => {
    if (activeVideoIndex === null) return undefined
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setActiveVideoIndex(null)
        setIsPlaying(false)
      } else if (e.key === 'ArrowRight') {
        setActiveVideoIndex((prev) => (prev === null ? null : (prev + 1) % allVideos.length))
        setProgressSec(0)
        setIsPlaying(true)
      } else if (e.key === 'ArrowLeft') {
        setActiveVideoIndex((prev) =>
          prev === null ? null : (prev - 1 + allVideos.length) % allVideos.length
        )
        setProgressSec(0)
        setIsPlaying(true)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [activeVideoIndex, allVideos.length])

  const scrollTrack = (dir) => {
    const el = trackRef.current
    if (!el) return
    const delta = Math.max(240, Math.round(el.clientWidth * 0.68))
    el.scrollBy({ left: dir * delta, behavior: 'smooth' })
  }

  const openAndPlayVideo = (idx) => {
    setActiveVideoIndex(idx)
    setProgressSec(0)
    setIsPlaying(true)
  }

  const cycleModalVideo = (dir) => {
    if (allVideos.length === 0) return
    setActiveVideoIndex((prev) => {
      const baseIdx = prev === null ? 0 : prev
      return (baseIdx + dir + allVideos.length) % allVideos.length
    })
    setProgressSec(0)
    setIsPlaying(true)
  }

  const handleToggleLike = (videoId) => {
    setLikedIds((prev) => {
      const next = prev.includes(videoId) ? prev.filter((id) => id !== videoId) : [...prev, videoId]
      try {
        localStorage.setItem('pls_liked_videos', JSON.stringify(next))
      } catch {
        // ignore storage quota errors
      }
      return next
    })
  }

  const handleAddFeaturedProduct = () => {
    if (!linkedProduct || !addToCart) return
    const ok = addToCart(linkedProduct, 1)
    if (ok === false) return
    setJustAddedSlug(linkedProduct.slug)
    setTimeout(() => setJustAddedSlug(''), 1600)
  }

  if (allVideos.length === 0) return null

  const isModalVertical = activeVideo?.orientation === 'vertical'
  const isLiked = activeVideo ? likedIds.includes(activeVideo.id) : false
  const likeCount = activeVideo ? (Number(activeVideo.likes) || 0) + (isLiked ? 1 : 0) : 0
  const productShortName = linkedProduct
    ? String(linkedProduct.name || '').split(' - ')[0]
    : ''
  const productInCart = linkedProduct
    ? (cart || []).find((c) => c.slug === linkedProduct.slug || c.id === linkedProduct.id)
    : null
  const productOutOfStock = linkedProduct
    ? getStockStatus(linkedProduct.stock).status === 'out'
    : false

  const renderModalPlayer = () => {
    if (!activeVideo) return null
    if (playback.kind === 'iframe') {
      return (
        <iframe
          className="vs-stage__iframe"
          src={playback.src}
          title={activeVideo.title}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
        />
      )
    }

    if (playback.kind === 'video') {
      return (
        <>
          <video
            ref={videoRef}
            className="vs-stage__video"
            src={playback.src}
            poster={activeVideo.posterUrl}
            autoPlay
            playsInline
            muted={isMuted}
            loop
            onTimeUpdate={(e) => setProgressSec(e.currentTarget.currentTime || 0)}
            onPlay={() => setIsPlaying(true)}
            onPause={() => {
              setIsPlaying(false)
              const dur = videoRef.current?.duration || durationSec
              const pct = Math.min(100, Math.round(((videoRef.current?.currentTime || progressSec) / Math.max(1, dur)) * 100))
              trackVideoPause(activeVideo, pct, { playerType: resolvedPlayerType, playMode: 'manual' })
            }}
            onClick={() => setIsPlaying((p) => !p)}
          />
          {!isPlaying && (
            <button
              type="button"
              className="vs-stage__center-play"
              onClick={() => setIsPlaying(true)}
              aria-label={`Play ${activeVideo.title}`}
            >
              <Play size={26} fill="currentColor" />
            </button>
          )}
        </>
      )
    }

    return (
      <div
        className={`vs-stage__reel ${isPlaying ? 'is-playing' : ''}`}
        onClick={() => setIsPlaying((p) => !p)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === ' ' || e.key === 'Enter') {
            e.preventDefault()
            setIsPlaying((p) => !p)
          }
        }}
        aria-label={isPlaying ? `Pause ${activeVideo.title}` : `Play ${activeVideo.title}`}
      >
        <img
          key={activeScene.image}
          src={activeScene.image}
          alt={activeVideo.title}
          className="vs-stage__reel-img"
        />
        <div className="vs-stage__reel-scrim" aria-hidden="true" />
        <div className="vs-stage__reel-caption">
          <span className="vs-stage__format-pill">
            {isModalVertical ? <Smartphone size={12} /> : <Monitor size={12} />}
            {activeVideo.aspectLabel || (isModalVertical ? '9:16 Vertical' : '16:9 Horizontal')}
          </span>
          <p>{activeScene.caption || activeVideo.title}</p>
        </div>
        {!isPlaying && (
          <span className="vs-stage__center-play" aria-hidden="true">
            <Play size={26} fill="currentColor" />
          </span>
        )}
      </div>
    )
  }

  return (
    <div id="watchDiscover" className="vs-section-card" aria-label="Watch and Discover Videos">
      <div className="vs-header">
        <div className="vs-header__top">
          <span className="section-kicker" style={{ color: '#e8c872', marginBottom: 0 }}>
            WATCH &amp; DISCOVER
          </span>

          <div className="vs-header__controls">
            <div className="vs-playlist-nav">
              <button
                type="button"
                onClick={() => scrollTrack(-1)}
                aria-label="Scroll videos left"
              >
                <ChevronLeft size={17} />
              </button>
              <button
                type="button"
                onClick={() => scrollTrack(1)}
                aria-label="Scroll videos right"
              >
                <ChevronRight size={17} />
              </button>
            </div>
            <Link to="/shop" className="vs-explore-link">
              <span>Explore</span>
              <span className="vs-explore-full"> Full Lineup</span>
              <ArrowRight size={13} aria-hidden="true" />
            </Link>
          </div>
        </div>

        <h3 className="vs-header__title">Watch &amp; Discover Protect Gummies</h3>
      </div>

      {/* ── Horizontal Side-Scroll Video Cards ── */}
      <div className="vs-carousel-wrap">
        <div ref={trackRef} className="vs-carousel-track">
          {allVideos.map((vid, idx) => {
            const isVertical = vid.orientation !== 'horizontal'
            return (
              <button
                key={vid.id}
                ref={(node) => {
                  if (node) cardRefsMap.current.set(String(vid.id), node)
                  else cardRefsMap.current.delete(String(vid.id))
                }}
                data-video-id={vid.id}
                type="button"
                onClick={() => openAndPlayVideo(idx)}
                className={`vs-video-card ${isVertical ? 'vs-video-card--vertical' : 'vs-video-card--horizontal'}`}
                aria-label={`Play video: ${vid.title}`}
              >
                <img src={vid.posterUrl} alt={vid.title} loading="lazy" />
                <span className="vs-video-card__scrim" aria-hidden="true" />

                <div className="vs-video-card__top" aria-hidden="true">
                  <span className="vs-video-card__badge">
                    {isVertical ? <Smartphone size={11} /> : <Monitor size={11} />}
                    <span>{isVertical ? '9:16' : '16:9'}</span>
                  </span>
                  <span className="vs-video-card__duration">{vid.duration}</span>
                </div>

                <span className="vs-video-card__play" aria-hidden="true">
                  <Play size={20} fill="currentColor" />
                </span>

                <div className="vs-video-card__bottom" aria-hidden="true">
                  <span className="vs-video-card__cat">{vid.category}</span>
                  <strong>{vid.title}</strong>
                </div>
              </button>
            )
          })}
        </div>
      </div>

      {/* ── Click-to-Open Interactive Video Player Modal ── */}
      {activeVideo && (
        <div
          className="vs-theater-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={activeVideo.title}
          onClick={() => {
            setActiveVideoIndex(null)
            setIsPlaying(false)
          }}
        >
          <div
            className={`vs-theater-modal ${isModalVertical ? 'vs-theater-modal--vertical' : 'vs-theater-modal--horizontal'}`}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="wgs-modal__close"
              onClick={() => {
                setActiveVideoIndex(null)
                setIsPlaying(false)
              }}
              aria-label="Close video player"
            >
              <X size={18} />
            </button>

            <div className={`vs-frame ${isModalVertical ? 'vs-frame--vertical' : 'vs-frame--horizontal'}`}>
              {renderModalPlayer()}
            </div>

            <div className="vs-player-bar">
              <div className="vs-player-bar__left">
                <button
                  type="button"
                  className="vs-ctrl-btn vs-ctrl-btn--primary"
                  onClick={() => {
                    if (isPlaying && activeVideo) {
                      const pct = Math.min(100, Math.round((progressSec / Math.max(1, durationSec)) * 100))
                      trackVideoPause(activeVideo, pct, { playerType: resolvedPlayerType, playMode: 'manual' })
                    }
                    setIsPlaying((p) => !p)
                  }}
                  aria-label={isPlaying ? 'Pause video' : 'Play video'}
                >
                  {isPlaying ? <Pause size={14} /> : <Play size={14} fill="currentColor" />}
                  <span>{isPlaying ? 'Pause' : 'Play'}</span>
                </button>

                {playback.kind === 'video' && (
                  <button
                    type="button"
                    className="vs-ctrl-btn"
                    onClick={() => {
                      const nextMuted = !isMuted
                      setIsMuted(nextMuted)
                      if (activeVideo) {
                        const pct = Math.min(100, Math.round((progressSec / Math.max(1, durationSec)) * 100))
                        trackVideoMuteToggle(activeVideo, nextMuted, { playerType: resolvedPlayerType, playMode: 'manual', percent: pct })
                      }
                    }}
                    aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
                  >
                    {isMuted ? <VolumeX size={14} /> : <Volume2 size={14} />}
                  </button>
                )}

                <button
                  type="button"
                  className="vs-ctrl-btn"
                  onClick={() => {
                    setProgressSec(0)
                    if (videoRef.current) videoRef.current.currentTime = 0
                    setIsPlaying(true)
                  }}
                  aria-label="Restart video"
                >
                  <RotateCcw size={13} />
                </button>
              </div>

              {playback.kind !== 'iframe' && (
                <div className="vs-scrubber-wrap">
                  <span className="vs-time-label">{formatSec(progressSec)}</span>
                  <input
                    type="range"
                    min={0}
                    max={durationSec}
                    step={0.5}
                    value={Math.min(durationSec, progressSec)}
                    aria-label="Seek video timeline"
                    className="vs-scrubber"
                    onChange={(e) => {
                      const nextVal = Number(e.target.value)
                      setProgressSec(nextVal)
                      if (videoRef.current) videoRef.current.currentTime = nextVal
                    }}
                  />
                  <span className="vs-time-label">{formatSec(durationSec)}</span>
                </div>
              )}

              <div className="vs-player-bar__right">
                <button
                  type="button"
                  className={`vs-ctrl-btn ${isLiked ? 'is-liked' : ''}`}
                  onClick={() => handleToggleLike(activeVideo.id)}
                  aria-pressed={isLiked}
                  aria-label={`Like video (${likeCount})`}
                >
                  <Heart size={13} fill={isLiked ? 'currentColor' : 'none'} />
                  <span>{likeCount}</span>
                </button>
                <button
                  type="button"
                  className="vs-ctrl-btn"
                  onClick={() => cycleModalVideo(-1)}
                  aria-label="Previous video"
                >
                  <ChevronLeft size={14} />
                </button>
                <button
                  type="button"
                  className="vs-ctrl-btn"
                  onClick={() => cycleModalVideo(1)}
                  aria-label="Next video"
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>

            <div className="vs-theater-modal__info">
              <div className="vs-theater-modal__title">
                <h4>{activeVideo.title}</h4>
                {activeVideo.description && <p>{activeVideo.description}</p>}
              </div>

              {linkedProduct && !activePhase.hideProducts && (
                <div className="vs-shop-pill">
                  <Link
                    to={`/product/${linkedProduct.slug}`}
                    className="vs-shop-pill__product"
                    onClick={() => setActiveVideoIndex(null)}
                  >
                    <img src={linkedProduct.image_url} alt={productShortName} />
                    <div>
                      <small>Featured in Video</small>
                      <strong>{productShortName}</strong>
                      {!activePhase.hidePrices && (
                        <span>₹{linkedProduct.price?.toLocaleString('en-IN')}</span>
                      )}
                    </div>
                  </Link>
                  {activePhase.allowPurchase && addToCart ? (
                    <button
                      type="button"
                      disabled={productOutOfStock}
                      className={`vs-shop-pill__btn ${justAddedSlug === linkedProduct.slug ? 'is-added' : ''}`}
                      onClick={handleAddFeaturedProduct}
                    >
                      <ShoppingCart size={14} />
                      <span>
                        {productOutOfStock
                          ? 'Out'
                          : justAddedSlug === linkedProduct.slug
                            ? 'Added ✓'
                            : productInCart
                              ? `Add (${productInCart.quantity})`
                              : 'Add'}
                      </span>
                    </button>
                  ) : (
                    <Link
                      to={`/product/${linkedProduct.slug}`}
                      className="vs-shop-pill__btn"
                      onClick={() => setActiveVideoIndex(null)}
                    >
                      <span>View</span>
                      <ArrowRight size={13} />
                    </Link>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
