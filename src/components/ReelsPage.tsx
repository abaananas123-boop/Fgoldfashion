import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Film,
  LayoutGrid,
  Maximize2,
  Pencil,
  Play,
  Plus,
  Share2,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { Product, StoreReel } from '../types';
import { formatPKR } from '../utils/currency';
import { normalizeMediaUrl } from '../utils/imageUpload';
import { ResilientImage } from './ResilientImage';

export interface ReelsPageProps {
  storeName: string;
  reels: StoreReel[];
  products: Product[];
  isAdmin: boolean;
  isAdminIdentity?: boolean;
  onBackToHome: () => void;
  onInspectProduct: (product: Product) => void;
  onOpenReelsManager?: () => void;
  onOpenAccount?: () => void;
}

export function ReelsPage({
  storeName,
  reels,
  products,
  isAdmin,
  isAdminIdentity = false,
  onBackToHome,
  onInspectProduct,
  onOpenReelsManager,
  onOpenAccount,
}: ReelsPageProps) {
  const inlineFeedRef = useRef<HTMLDivElement | null>(null);
  const inlineSlideRefs = useRef<Array<HTMLDivElement | null>>([]);
  const fullscreenFeedRef = useRef<HTMLDivElement | null>(null);
  const fullscreenSlideRefs = useRef<Array<HTMLDivElement | null>>([]);

  const [viewMode, setViewMode] = useState<'feed' | 'grid'>('feed');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [activeSlideIdx, setActiveSlideIdx] = useState(0);
  const [fullscreenOpen, setFullscreenOpen] = useState(false);
  const [sharedReelId, setSharedReelId] = useState<string | null>(null);
  const [brokenReelIds, setBrokenReelIds] = useState<Record<string, boolean>>({});

  // Strictly show ONLY reels explicitly published by the store admin
  const allPublishedReels = useMemo(() => {
    return [...reels]
      .filter((r) => r.published && Boolean(normalizeMediaUrl(r.videoUrl)))
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  }, [reels]);

  const draftCount = useMemo(
    () => reels.filter((r) => !r.published).length,
    [reels]
  );

  const categories = useMemo(() => {
    const unique = new Set<string>();
    for (const r of allPublishedReels) {
      const cat = r.category?.trim();
      if (cat) unique.add(cat);
    }
    return Array.from(unique);
  }, [allPublishedReels]);

  const visibleReels = useMemo(() => {
    if (selectedCategory === 'All') return allPublishedReels;
    return allPublishedReels.filter(
      (r) => (r.category?.trim() || '') === selectedCategory
    );
  }, [allPublishedReels, selectedCategory]);

  useEffect(() => {
    if (selectedCategory !== 'All' && !categories.includes(selectedCategory)) {
      setSelectedCategory('All');
    }
  }, [categories, selectedCategory]);

  useEffect(() => {
    if (activeSlideIdx >= visibleReels.length && visibleReels.length > 0) {
      setActiveSlideIdx(0);
    }
    if (fullscreenOpen && visibleReels.length === 0) {
      setFullscreenOpen(false);
    }
  }, [visibleReels.length, activeSlideIdx, fullscreenOpen]);

  // Track centered active slide in Inline Feed or Fullscreen Feed
  useEffect(() => {
    const rootEl = fullscreenOpen
      ? fullscreenFeedRef.current
      : viewMode === 'feed'
        ? inlineFeedRef.current
        : null;
    const refs = fullscreenOpen
      ? fullscreenSlideRefs.current
      : inlineSlideRefs.current;

    if (!rootEl || visibleReels.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        let bestIdx = -1;
        let bestRatio = 0;
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio > bestRatio) {
            const idxAttr = Number(entry.target.getAttribute('data-reel-index'));
            if (Number.isInteger(idxAttr) && idxAttr >= 0) {
              bestIdx = idxAttr;
              bestRatio = entry.intersectionRatio;
            }
          }
        }
        if (bestIdx >= 0) {
          setActiveSlideIdx(bestIdx);
        }
      },
      { root: rootEl, threshold: [0.55, 0.75, 0.9] }
    );

    refs.forEach((node) => {
      if (node) observer.observe(node);
    });

    return () => observer.disconnect();
  }, [fullscreenOpen, viewMode, visibleReels.length]);

  const jumpToSlide = (targetIdx: number, behavior: ScrollBehavior = 'smooth') => {
    if (visibleReels.length === 0) return;
    const clamped = Math.max(0, Math.min(visibleReels.length - 1, targetIdx));
    setActiveSlideIdx(clamped);
    const refs = fullscreenOpen
      ? fullscreenSlideRefs.current
      : inlineSlideRefs.current;
    const node = refs[clamped];
    if (node) {
      node.scrollIntoView({ behavior, block: 'start' });
    }
  };

  // Keyboard navigation when viewing Feed or Fullscreen
  useEffect(() => {
    if (visibleReels.length === 0) return;
    if (!fullscreenOpen && viewMode !== 'feed') return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && fullscreenOpen) {
        setFullscreenOpen(false);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        jumpToSlide(activeSlideIdx + 1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        jumpToSlide(activeSlideIdx - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [fullscreenOpen, viewMode, activeSlideIdx, visibleReels.length]);

  const openFullscreenAt = (idx: number) => {
    setActiveSlideIdx(idx);
    setFullscreenOpen(true);
    window.requestAnimationFrame(() => {
      const node = fullscreenSlideRefs.current[idx];
      if (node) {
        node.scrollIntoView({ behavior: 'auto', block: 'start' });
      }
    });
  };

  const handleShareReel = async (reel: StoreReel) => {
    const shareUrl = `${window.location.href.split('#')[0]}#reels`;
    try {
      if (navigator.share) {
        await navigator.share({
          title: `${reel.title} — ${storeName}`,
          text: reel.caption || reel.title,
          url: shareUrl,
        });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(shareUrl);
      }
      setSharedReelId(reel.id);
      window.setTimeout(() => {
        setSharedReelId((prev) => (prev === reel.id ? null : prev));
      }, 1600);
    } catch {
      // User cancelled share sheet
    }
  };

  const storeHandle = `@${
    storeName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '')
      .slice(0, 20) || 'fgoldfashion'
  }`;

  const renderFeedSlide = (
    reel: StoreReel,
    idx: number,
    isFullscreen: boolean
  ) => {
    const linkedProduct = reel.productId
      ? products.find((p) => p.id === reel.productId)
      : undefined;
    const resolvedPoster = reel.posterUrl || linkedProduct?.imageUrl;
    const isActiveSlide =
      idx === activeSlideIdx &&
      (isFullscreen || (!fullscreenOpen && viewMode === 'feed'));
    const shouldMountVideoPlayer = Math.abs(idx - activeSlideIdx) <= 1;
    const isJustShared = sharedReelId === reel.id;
    const isBrokenReel = Boolean(brokenReelIds[reel.id]);

    return (
      <div
        key={`${isFullscreen ? 'fs' : 'in'}-${reel.id}`}
        ref={(el) => {
          if (isFullscreen) {
            fullscreenSlideRefs.current[idx] = el;
          } else {
            inlineSlideRefs.current[idx] = el;
          }
        }}
        data-reel-index={idx}
        className="relative h-full w-full snap-start snap-always bg-black flex items-center justify-center overflow-hidden"
      >
        {shouldMountVideoPlayer ? (
          <ResilientImage
            src={reel.videoUrl}
            alt={reel.title}
            fallbackLabel={reel.title}
            posterUrl={resolvedPoster}
            fallbackImageUrl={resolvedPoster}
            expectedKind="video"
            autoPlayVideo={isActiveSlide}
            showVideoControls={true}
            onMediaError={() => {
              setBrokenReelIds((prev) =>
                prev[reel.id] ? prev : { ...prev, [reel.id]: true }
              );
            }}
            className="w-full h-full object-contain"
          />
        ) : resolvedPoster ? (
          <ResilientImage
            src={resolvedPoster}
            alt={reel.title}
            fallbackLabel={reel.title}
            className="w-full h-full object-cover opacity-85"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-white/75">
            <Play className="w-10 h-10 opacity-75" />
            <span className="text-xs font-medium">{reel.title}</span>
          </div>
        )}

        {isBrokenReel && isAdmin && onOpenReelsManager && (
          <div className="absolute top-14 inset-x-4 z-30 flex justify-center">
            <button
              type="button"
              onClick={() => {
                setFullscreenOpen(false);
                onOpenReelsManager();
              }}
              className="pointer-events-auto inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold shadow-lg cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Replace Expired Reel in Studio</span>
            </button>
          </div>
        )}

        {/* Right-side vertical navigation, fullscreen & share controls */}
        <div className="absolute right-3 bottom-28 z-20 flex flex-col items-center gap-2.5">
          {visibleReels.length > 1 && (
            <>
              <button
                type="button"
                disabled={idx === 0}
                onClick={() => jumpToSlide(idx - 1)}
                aria-label="Previous reel"
                className="w-10 h-10 rounded-full bg-black/55 hover:bg-black/80 text-white border border-white/25 flex items-center justify-center disabled:opacity-30 cursor-pointer"
              >
                <ChevronUp className="w-5 h-5" />
              </button>
              <button
                type="button"
                disabled={idx === visibleReels.length - 1}
                onClick={() => jumpToSlide(idx + 1)}
                aria-label="Next reel"
                className="w-10 h-10 rounded-full bg-black/55 hover:bg-black/80 text-white border border-white/25 flex items-center justify-center disabled:opacity-30 cursor-pointer"
              >
                <ChevronDown className="w-5 h-5" />
              </button>
            </>
          )}

          {!isFullscreen && (
            <button
              type="button"
              onClick={() => openFullscreenAt(idx)}
              aria-label="Open full-screen reels player"
              title="Full Screen"
              className="w-10 h-10 rounded-full bg-black/55 hover:bg-black/80 text-white border border-white/25 flex items-center justify-center cursor-pointer"
            >
              <Maximize2 className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleShareReel(reel)}
            aria-label="Share reel"
            title="Share Reel"
            className="w-10 h-10 rounded-full bg-black/55 hover:bg-black/80 text-white border border-white/25 flex items-center justify-center cursor-pointer"
          >
            {isJustShared ? (
              <Check className="w-4 h-4 text-emerald-400" />
            ) : (
              <Share2 className="w-4 h-4" />
            )}
          </button>
        </div>

        {/* Bottom caption & optional linked product */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/92 via-black/55 to-transparent pt-16 px-4 pb-12 sm:pb-10 pr-16 text-white">
          <p className="text-xs font-semibold text-white/90">
            {storeHandle}
            {reel.category ? ` · ${reel.category}` : ''}
            {reel.createdAt ? ` · ${reel.createdAt}` : ''}
          </p>
          <h3 className="font-serif text-xl font-medium text-white leading-snug mt-0.5">
            {reel.title}
          </h3>
          {reel.caption && (
            <p className="text-xs text-white/85 leading-relaxed mt-1 line-clamp-3">
              {reel.caption}
            </p>
          )}

          {linkedProduct && (
            <button
              type="button"
              onClick={() => {
                setFullscreenOpen(false);
                onInspectProduct(linkedProduct);
              }}
              className="pointer-events-auto mt-2.5 inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/92 hover:bg-white text-[#141413] text-xs font-semibold shadow-md cursor-pointer"
            >
              <ShoppingBag className="w-3.5 h-3.5 text-[var(--accent)]" />
              <span className="truncate max-w-[180px]">{linkedProduct.name}</span>
              <span className="tabular-nums text-[var(--accent)]">
                {formatPKR(linkedProduct.price)}
              </span>
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-[75vh] bg-transparent pb-20">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-5 pb-12 space-y-5">
        {/* Top Dedicated Page Bar (matches Account page) */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBackToHome}
            className="glass-btn-contrary-frost group inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5 transition-transform duration-200 group-hover:-translate-x-0.5" />
            <span>Back to Shop</span>
          </button>

          <div className="flex items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-widest text-[#475569]">
              Reels · Watch Only
            </span>
            {isAdmin && onOpenReelsManager && (
              <button
                type="button"
                onClick={onOpenReelsManager}
                className="glass-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Upload &amp; Manage Reels</span>
              </button>
            )}
          </div>
        </div>

        {/* Hero / Page Header Card */}
        <div className="glass-surface rounded-3xl overflow-hidden">
          <div className="bg-gradient-to-r from-rose-500/12 via-amber-500/10 to-teal-500/12 px-5 sm:px-6 py-5 border-b border-white/75 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-white/85 border border-white shadow-sm flex items-center justify-center text-[var(--accent)] shrink-0">
                <Film className="w-6 h-6" strokeWidth={1.75} />
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-widest text-[var(--accent)]">
                  {storeName} Video Feed
                </p>
                <h1 className="font-serif text-2xl sm:text-3xl font-medium text-[#0F172A] leading-tight">
                  Watch Published Reels
                </h1>
                <p className="text-xs text-[#475569] mt-0.5">
                  {allPublishedReels.length} live video
                  {allPublishedReels.length === 1 ? '' : 's'}
                  {isAdmin && draftCount > 0 ? ` · ${draftCount} draft` : ''} ·
                  Watch-only clips published by {storeName}
                </p>
              </div>
            </div>

            {allPublishedReels.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <div
                  role="tablist"
                  aria-label="Reels display mode"
                  className="inline-flex items-center p-1 rounded-xl bg-white/80 border border-white"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={viewMode === 'feed'}
                    onClick={() => setViewMode('feed')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                      viewMode === 'feed'
                        ? 'bg-[#141413] text-white'
                        : 'text-[#475569] hover:text-[#0F172A]'
                    }`}
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    <span>Feed</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={viewMode === 'grid'}
                    onClick={() => setViewMode('grid')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                      viewMode === 'grid'
                        ? 'bg-[#141413] text-white'
                        : 'text-[#475569] hover:text-[#0F172A]'
                    }`}
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                    <span>Grid</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => openFullscreenAt(activeSlideIdx)}
                  className="glass-btn-primary h-9 px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Full Screen</span>
                </button>
              </div>
            )}
          </div>

          {/* Optional Category Filter Bar */}
          {categories.length > 1 && (
            <div className="px-5 sm:px-6 py-3 bg-white/45 border-b border-white/75 flex items-center gap-2 overflow-x-auto no-scrollbar">
              <button
                type="button"
                onClick={() => {
                  setSelectedCategory('All');
                  setActiveSlideIdx(0);
                }}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer ${
                  selectedCategory === 'All'
                    ? 'bg-[#141413] text-white'
                    : 'bg-white/80 text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                All Reels ({allPublishedReels.length})
              </button>
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    setSelectedCategory(cat);
                    setActiveSlideIdx(0);
                  }}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer ${
                    selectedCategory === cat
                      ? 'bg-[#141413] text-white'
                      : 'bg-white/80 text-[#475569] hover:text-[#0F172A]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Empty State vs Active Reels Feed / Grid */}
        {visibleReels.length === 0 ? (
          isAdmin ? (
            <div className="glass-surface rounded-3xl p-8 sm:p-10 text-center space-y-4">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-[var(--accent)]/10 text-[var(--accent)] flex items-center justify-center">
                <Sparkles className="w-7 h-7" />
              </div>
              <div className="space-y-1.5 max-w-lg mx-auto">
                <h2 className="font-serif text-2xl font-medium text-[#141413]">
                  Upload &amp; publish your first Reel
                </h2>
                <p className="text-xs sm:text-sm text-[#5A5A56] leading-relaxed">
                  Only videos you specifically upload and publish in your Reels Studio appear on this page for customers to watch.
                </p>
              </div>
              {onOpenReelsManager && (
                <button
                  type="button"
                  onClick={onOpenReelsManager}
                  className="glass-btn-primary inline-flex items-center gap-2 px-5 py-3 rounded-xl text-xs font-semibold cursor-pointer"
                >
                  <Upload className="w-4 h-4" />
                  <span>Upload &amp; Publish Reel</span>
                </button>
              )}
            </div>
          ) : (
            <div className="glass-surface rounded-3xl p-8 sm:p-10 text-center space-y-4">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-slate-100 text-[var(--accent)] flex items-center justify-center">
                <Film className="w-7 h-7" />
              </div>
              <div className="space-y-1.5 max-w-md mx-auto">
                <h2 className="font-serif text-2xl font-medium text-[#141413]">
                  {isAdminIdentity
                    ? 'Unlock Admin Studio to publish Reels'
                    : 'No video reels published yet'}
                </h2>
                <p className="text-xs sm:text-sm text-[#5A5A56] leading-relaxed">
                  Check back soon to watch new vertical video reels published directly by {storeName}.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={onBackToHome}
                  className="glass-btn-primary inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-xs font-semibold cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Browse Shop</span>
                </button>
                {onOpenAccount && (
                  <button
                    type="button"
                    onClick={onOpenAccount}
                    className="glass-btn-contrary-frost inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-xs font-semibold cursor-pointer"
                  >
                    <span>
                      {isAdminIdentity ? 'Unlock Admin Studio' : 'Owner Sign In'}
                    </span>
                  </button>
                )}
              </div>
            </div>
          )
        ) : viewMode === 'feed' ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Vertical TikTok / Instagram Snap-Scrolling Feed */}
            <div className="lg:col-span-7 flex justify-center">
              <div className="relative w-full max-w-[420px] h-[74dvh] min-h-[500px] max-h-[760px] rounded-3xl overflow-hidden bg-black border border-white/25 shadow-xl">
                <div className="pointer-events-none absolute top-0 inset-x-0 z-30 flex items-center justify-between px-4 pt-3.5 pb-5 bg-gradient-to-b from-black/70 to-transparent text-white">
                  <span className="text-xs font-semibold tracking-wide">
                    {storeName} Reels · {activeSlideIdx + 1} / {visibleReels.length}
                  </span>
                </div>

                <div
                  ref={inlineFeedRef}
                  className="h-full w-full overflow-y-scroll snap-y snap-mandatory scroll-smooth no-scrollbar"
                >
                  {visibleReels.map((reel, idx) =>
                    renderFeedSlide(reel, idx, false)
                  )}
                </div>
              </div>
            </div>

            {/* Desktop / Tablet Reel Playlist Sidebar */}
            <div className="lg:col-span-5 glass-surface rounded-2xl p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-serif text-lg font-medium text-[#141413]">
                    Up Next ({visibleReels.length})
                  </h2>
                  <p className="text-[11px] text-[#5A5A56]">
                    Scroll vertically on the video or select any clip below
                  </p>
                </div>
                {isAdmin && onOpenReelsManager && (
                  <button
                    type="button"
                    onClick={onOpenReelsManager}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#141413] text-white text-[11px] font-semibold cursor-pointer"
                  >
                    <Pencil className="w-3 h-3" />
                    <span>Manage</span>
                  </button>
                )}
              </div>

              <div className="space-y-2 max-h-[560px] overflow-y-auto pr-1">
                {visibleReels.map((reel, idx) => {
                  const isActive = idx === activeSlideIdx;
                  const linkedProduct = reel.productId
                    ? products.find((p) => p.id === reel.productId)
                    : undefined;
                  const poster = reel.posterUrl || linkedProduct?.imageUrl;

                  return (
                    <button
                      key={reel.id}
                      type="button"
                      onClick={() => jumpToSlide(idx)}
                      className={`w-full text-left p-2.5 rounded-xl border transition-all flex items-center gap-3 cursor-pointer ${
                        isActive
                          ? 'bg-white border-[var(--accent)] shadow-xs'
                          : 'bg-white/65 border-white hover:bg-white'
                      }`}
                    >
                      <div className="relative w-12 h-16 rounded-lg overflow-hidden bg-[#141413] shrink-0">
                        {poster ? (
                          <ResilientImage
                            src={poster}
                            alt={reel.title}
                            fallbackLabel={reel.title}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-white/70">
                            <Play className="w-4 h-4 fill-current" />
                          </div>
                        )}
                        {isActive && (
                          <span className="absolute inset-0 bg-black/35 flex items-center justify-center text-white">
                            <Play className="w-4 h-4 fill-current" />
                          </span>
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-semibold text-[var(--accent)] truncate">
                          Reel #{idx + 1}
                          {reel.category ? ` · ${reel.category}` : ''}
                        </p>
                        <p className="text-xs font-semibold text-[#141413] truncate">
                          {reel.title}
                        </p>
                        {reel.caption && (
                          <p className="text-[11px] text-[#5A5A56] truncate mt-0.5">
                            {reel.caption}
                          </p>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          /* Grid Gallery View on Dedicated Reels Page */
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
            {visibleReels.map((reel, idx) => {
              const linkedProduct = reel.productId
                ? products.find((p) => p.id === reel.productId)
                : undefined;
              const resolvedPoster = reel.posterUrl || linkedProduct?.imageUrl;

              return (
                <article
                  key={reel.id}
                  className="group relative aspect-[9/16] rounded-2xl overflow-hidden bg-[#141413] border border-white/60 shadow-md"
                >
                  {resolvedPoster ? (
                    <ResilientImage
                      src={resolvedPoster}
                      alt={reel.title}
                      fallbackLabel={reel.title}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <ResilientImage
                      src={reel.videoUrl}
                      alt={reel.title}
                      fallbackLabel={reel.title}
                      mode="thumb"
                      expectedKind="video"
                      autoPlayVideo={false}
                      showVideoControls={false}
                      preserveCover={true}
                      className="w-full h-full object-cover"
                    />
                  )}

                  <button
                    type="button"
                    onClick={() => openFullscreenAt(idx)}
                    aria-label={`Watch reel: ${reel.title}`}
                    className="absolute inset-0 z-10 text-left flex flex-col justify-between p-3.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                  >
                    <span className="self-start inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/55 backdrop-blur-sm text-white text-[11px] font-medium">
                      <Play className="w-3 h-3 fill-current" />
                      <span>Reel</span>
                    </span>

                    <div className="bg-gradient-to-t from-black/92 via-black/55 to-transparent -mx-3.5 -mb-3.5 pt-14 px-3.5 pb-3.5 text-white">
                      <p className="text-[11px] font-medium text-white/80 truncate">
                        {storeHandle}
                        {reel.category ? ` · ${reel.category}` : ''}
                      </p>
                      <h3 className="font-serif text-base font-medium text-white leading-snug line-clamp-2 mt-0.5">
                        {reel.title}
                      </h3>
                      {reel.caption && (
                        <p className="text-[11px] text-white/80 line-clamp-2 mt-1 leading-relaxed">
                          {reel.caption}
                        </p>
                      )}
                    </div>
                  </button>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Full-Screen TikTok / Instagram Vertical Swipe Player */}
      {fullscreenOpen && visibleReels.length > 0 && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Full screen video reels feed"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/92 sm:p-4 backdrop-blur-md"
          onClick={() => setFullscreenOpen(false)}
        >
          <div
            className="relative w-full h-[100dvh] sm:h-[88vh] sm:max-w-[430px] sm:rounded-3xl overflow-hidden bg-black sm:border sm:border-white/20 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="pointer-events-none absolute top-0 inset-x-0 z-30 flex items-center justify-between px-4 pt-4 pb-6 bg-gradient-to-b from-black/75 to-transparent text-white">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold tracking-wide">
                  {storeName} Reels
                </span>
                <span className="text-xs text-white/75 tabular-nums">
                  · {activeSlideIdx + 1} / {visibleReels.length}
                </span>
              </div>
              <div className="flex items-center gap-2 pointer-events-auto">
                {isAdmin && onOpenReelsManager && (
                  <button
                    type="button"
                    onClick={() => {
                      setFullscreenOpen(false);
                      onOpenReelsManager();
                    }}
                    className="h-9 px-3 rounded-full bg-white/18 hover:bg-white/28 border border-white/25 text-white text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Pencil className="w-3 h-3" />
                    <span>Manage</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setFullscreenOpen(false)}
                  aria-label="Close full-screen player"
                  className="w-9 h-9 rounded-full bg-black/60 hover:bg-black/85 border border-white/25 text-white flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div
              ref={fullscreenFeedRef}
              className="h-full w-full overflow-y-scroll snap-y snap-mandatory scroll-smooth no-scrollbar"
            >
              {visibleReels.map((reel, idx) =>
                renderFeedSlide(reel, idx, true)
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
