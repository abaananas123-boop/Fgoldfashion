import { ChangeEvent, DragEvent, FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  Eye,
  EyeOff,
  Film,
  Image as ImageIcon,
  Loader2,
  Music,
  Pencil,
  Play,
  Plus,
  Scissors,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { MediaAsset, Product, StoreReel } from '../types';
import {
  REEL_MAX_UPLOAD_BYTES,
  VIDEO_FILE_ACCEPT,
  detectMediaKind,
  isVideoFile,
  normalizeMediaUrl,
  tryPersistUploadedVideoToCloud,
  uploadStoreMediaFile,
} from '../utils/imageUpload';
import { ResilientImage } from './ResilientImage';
import { TikTokVideoEditorModal } from './TikTokVideoEditorModal';

function isStudioEditableUrl(url: string): boolean {
  const clean = String(url || '').trim();
  return clean.startsWith('/uploads/') || clean.startsWith('/api/media/c/');
}

interface ManagerReelsPanelProps {
  reels: StoreReel[];
  products: Product[];
  mediaAssets: MediaAsset[];
  categories: string[];
  onSaveReel: (reel: StoreReel, isNew: boolean) => Promise<boolean>;
  onTogglePublish: (reel: StoreReel) => Promise<void>;
  onMoveReel: (reelId: string, direction: 'up' | 'down') => Promise<void>;
  onDeleteReel: (reelId: string) => Promise<void>;
}

function cleanVideoTitle(fileName: string): string {
  const withoutExt = fileName.replace(/\.[^.]+$/, '');
  const spaced = withoutExt.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  return (spaced || fileName || 'Store Reel').slice(0, 140);
}

function formatVideoSizeLabel(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }
  return `${Math.max(1, Math.round(bytes / (1024 * 1024)))} MB`;
}

export function ManagerReelsPanel({
  reels,
  products,
  mediaAssets,
  categories,
  onSaveReel,
  onTogglePublish,
  onMoveReel,
  onDeleteReel,
}: ManagerReelsPanelProps) {
  const [editingReel, setEditingReel] = useState<StoreReel | null>(null);
  const [isComposerOpen, setIsComposerOpen] = useState(reels.length === 0);

  const [title, setTitle] = useState('');
  const [caption, setCaption] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [posterUrl, setPosterUrl] = useState('');
  const [category, setCategory] = useState('');
  const [productId, setProductId] = useState('');
  const [published, setPublished] = useState(true);

  const [isUploadingVideo, setIsUploadingVideo] = useState(false);
  const [uploadingSizeLabel, setUploadingSizeLabel] = useState<string | null>(null);
  const [enhanceOnUpload, setEnhanceOnUpload] = useState(true);
  const [videoProgress, setVideoProgress] = useState(0);
  const [uploadStage, setUploadStage] = useState<'uploading' | 'processing' | 'persisting'>('uploading');
  const [localPreviewUrl, setLocalPreviewUrl] = useState<string | null>(null);
  const [uploadedServerUrl, setUploadedServerUrl] = useState<string | null>(null);
  const [isStudioOpen, setIsStudioOpen] = useState(false);
  const [studioReelTarget, setStudioReelTarget] = useState<StoreReel | null>(null);
  const [isUploadingPoster, setIsUploadingPoster] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [previewReel, setPreviewReel] = useState<StoreReel | null>(null);
  const [expiredReelIds, setExpiredReelIds] = useState<Record<string, boolean>>({});

  const cloudAliasMapRef = useRef<Record<string, string>>({});
  const pendingCloudUpgradeRef = useRef<Record<string, StoreReel>>({});

  useEffect(() => {
    return () => {
      if (localPreviewUrl) {
        URL.revokeObjectURL(localPreviewUrl);
      }
    };
  }, [localPreviewUrl]);

  // Probe older ephemeral /uploads/ reel URLs so admin sees clear replace alert if server file expired
  useEffect(() => {
    let cancelled = false;
    const legacyUploadReels = reels.filter((r) =>
      normalizeMediaUrl(r.videoUrl).startsWith('/uploads/')
    );
    if (legacyUploadReels.length === 0) {
      setExpiredReelIds({});
      return;
    }

    void Promise.all(
      legacyUploadReels.map(async (reel) => {
        try {
          const res = await fetch(normalizeMediaUrl(reel.videoUrl), { method: 'HEAD' });
          return [reel.id, !res.ok] as const;
        } catch {
          return [reel.id, false] as const;
        }
      })
    ).then((entries) => {
      if (cancelled) return;
      const next: Record<string, boolean> = {};
      for (const [id, missing] of entries) {
        if (missing) next[id] = true;
      }
      setExpiredReelIds(next);
    });

    return () => {
      cancelled = true;
    };
  }, [reels]);

  const galleryVideos = useMemo(
    () =>
      mediaAssets.filter(
        (m) => m.mediaKind === 'video' || detectMediaKind(m.url) !== 'image'
      ),
    [mediaAssets]
  );

  const publishedCount = useMemo(
    () => reels.filter((r) => r.published).length,
    [reels]
  );

  const clearLocalPreview = () => {
    setLocalPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  };

  const handleCloudUrlUpgrade = (fastServerUrl: string, cloudUrl: string) => {
    if (!fastServerUrl || !cloudUrl || fastServerUrl === cloudUrl) return;
    cloudAliasMapRef.current[fastServerUrl] = cloudUrl;
    setVideoUrl((prev) => (prev === fastServerUrl ? cloudUrl : prev));
    setUploadedServerUrl((prev) => (prev === fastServerUrl ? cloudUrl : prev));
    setStudioReelTarget((prev) =>
      prev && prev.videoUrl === fastServerUrl ? { ...prev, videoUrl: cloudUrl } : prev
    );
    const queuedReel = pendingCloudUpgradeRef.current[fastServerUrl];
    if (queuedReel) {
      delete pendingCloudUpgradeRef.current[fastServerUrl];
      void onSaveReel({ ...queuedReel, videoUrl: cloudUrl }, false);
    }
  };

  const resetComposer = () => {
    clearLocalPreview();
    setUploadedServerUrl(null);
    setEditingReel(null);
    setTitle('');
    setCaption('');
    setVideoUrl('');
    setPosterUrl('');
    setCategory('');
    setProductId('');
    setPublished(true);
    setErrorMsg(null);
  };

  const openNewComposer = () => {
    resetComposer();
    setSavedNotice(null);
    setIsComposerOpen(true);
  };

  const openEditComposer = (reel: StoreReel) => {
    clearLocalPreview();
    setUploadedServerUrl(isStudioEditableUrl(reel.videoUrl) ? reel.videoUrl : null);
    setEditingReel(reel);
    setTitle(reel.title);
    setCaption(reel.caption || '');
    setVideoUrl(reel.videoUrl);
    setPosterUrl(reel.posterUrl || '');
    setCategory(reel.category || '');
    setProductId(reel.productId || '');
    setPublished(reel.published);
    setErrorMsg(null);
    setSavedNotice(null);
    setIsComposerOpen(true);
  };

  const handleVideoFileUpload = async (file: File) => {
    if (!isVideoFile(file)) {
      setErrorMsg('Please select a video file (MP4, MOV, WebM, MKV, AVI).');
      return;
    }
    setErrorMsg(null);
    // Auto-fill title & instant local playback preview immediately so manager can edit/trim/add music while uploading
    setTitle((prev) => (prev.trim() ? prev : cleanVideoTitle(file.name)));
    const objectUrl = URL.createObjectURL(file);
    setLocalPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return objectUrl;
    });
    setUploadedServerUrl(null);
    setUploadingSizeLabel(formatVideoSizeLabel(file.size));
    setIsUploadingVideo(true);
    setUploadStage('uploading');
    setVideoProgress(5);

    try {
      const result = await uploadStoreMediaFile(file, {
        videoOnly: true,
        enhance: enhanceOnUpload,
        maxVideoBytes: REEL_MAX_UPLOAD_BYTES,
        onStage: (stage) => setUploadStage(stage),
        onProgress: (pct) => setVideoProgress(pct),
      });
      setVideoUrl(result.url);
      setUploadedServerUrl(result.url);
      if (result.posterUrl) {
        setPosterUrl((prev) => prev || result.posterUrl || '');
      }
      if (result.url.startsWith('/uploads/')) {
        setErrorMsg(
          'Video uploaded, but even after compression it exceeded the 110 MB permanent cloud limit. Trim it in "Edit Video & Music" or pick a shorter clip so it stays playable permanently.'
        );
      }
    } catch (err) {
      clearLocalPreview();
      setUploadedServerUrl(null);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Could not upload reel video. Please try again.'
      );
    } finally {
      setIsUploadingVideo(false);
      setUploadingSizeLabel(null);
      setVideoProgress(0);
    }
  };

  const handleVideoInput = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void handleVideoFileUpload(file);
    }
    e.target.value = '';
  };

  const handleVideoDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (isUploadingVideo) return;
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void handleVideoFileUpload(file);
    }
  };

  const handlePosterUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    setIsUploadingPoster(true);
    try {
      const res = await uploadStoreMediaFile(file);
      if (res.mediaKind !== 'image') {
        setErrorMsg('Cover thumbnail must be a photo (JPG, PNG, WebP).');
        return;
      }
      setPosterUrl(res.url);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to upload cover photo.'
      );
    } finally {
      setIsUploadingPoster(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim().slice(0, 140);
    const cleanUrl = normalizeMediaUrl(videoUrl);

    if (!cleanUrl) {
      setErrorMsg('Please upload a reel video or paste a video link first.');
      return;
    }
    if (!cleanTitle) {
      setErrorMsg('Please enter a short title for your reel.');
      return;
    }

    setErrorMsg(null);
    setIsSaving(true);
    try {
      const isNew = !editingReel;
      const minSortOrder =
        reels.length > 0
          ? Math.min(...reels.map((r) => r.sortOrder)) - 10
          : Date.now();
      let resolvedVideoUrl = cloudAliasMapRef.current[cleanUrl] || cleanUrl;

      if (resolvedVideoUrl.startsWith('/uploads/')) {
        const persistedUrl = await tryPersistUploadedVideoToCloud(resolvedVideoUrl);
        if (persistedUrl && persistedUrl !== resolvedVideoUrl) {
          cloudAliasMapRef.current[resolvedVideoUrl] = persistedUrl;
          resolvedVideoUrl = persistedUrl;
          setVideoUrl(persistedUrl);
        } else {
          setErrorMsg(
            'This video exceeded the 110 MB permanent cloud storage limit. Please trim it in Edit Video & Music or upload a shorter clip so customers can always play it.'
          );
          return;
        }
      }

      const nextReel: StoreReel = {
        id:
          editingReel?.id ||
          `reel-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        title: cleanTitle,
        caption: caption.trim().slice(0, 400) || undefined,
        videoUrl: resolvedVideoUrl,
        posterUrl: normalizeMediaUrl(posterUrl) || undefined,
        category: category.trim().slice(0, 60) || undefined,
        productId: productId.trim() || undefined,
        published,
        sortOrder: editingReel ? editingReel.sortOrder : minSortOrder,
        createdAt: editingReel?.createdAt,
      };

      const ok = await onSaveReel(nextReel, isNew);
      if (ok) {
        setSavedNotice(
          published
            ? `"${cleanTitle}" is now published live on your Reels feed.`
            : `"${cleanTitle}" saved as a private draft.`
        );
        resetComposer();
        setIsComposerOpen(false);
      }
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-[#E4E4E0] rounded-xl p-4">
        <div>
          <h3 className="font-serif text-xl font-medium text-[#141413]">
            Publish &amp; Manage Store Reels
          </h3>
          <p className="text-xs text-[#5A5A56] mt-0.5">
            Only videos you specifically publish here appear in your store Reels feed ({publishedCount} live · {reels.length - publishedCount} draft).
          </p>
        </div>
        <button
          type="button"
          onClick={() => (isComposerOpen ? setIsComposerOpen(false) : openNewComposer())}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#141413] text-white rounded-lg hover:bg-[#2B2B29] transition-colors cursor-pointer"
        >
          {isComposerOpen ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
          <span>{isComposerOpen ? 'Close Composer' : 'Upload New Reel'}</span>
        </button>
      </div>

      {savedNotice && (
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs font-medium text-emerald-800">
          <span className="inline-flex items-center gap-1.5">
            <Check className="w-4 h-4 shrink-0" />
            <span>{savedNotice}</span>
          </span>
          <button
            type="button"
            onClick={() => setSavedNotice(null)}
            className="text-emerald-700 hover:text-emerald-950 cursor-pointer"
            aria-label="Dismiss notice"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {isComposerOpen && (
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-[#E4E4E0] rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-[#F0F0EC] pb-3">
            <h4 className="font-serif text-lg font-medium text-[#141413]">
              {editingReel ? `Edit Reel: ${editingReel.title}` : 'Post a New Reel Video'}
            </h4>
            {editingReel && (
              <button
                type="button"
                onClick={openNewComposer}
                className="text-xs font-medium text-[var(--accent)] hover:underline cursor-pointer"
              >
                + Start Fresh Reel
              </button>
            )}
          </div>

          {errorMsg && (
            <p className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {errorMsg}
            </p>
          )}

          <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
            {/* Left: Video Upload & Preview */}
            <div className="md:col-span-5 space-y-3">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleVideoDrop}
                className={`relative rounded-xl border-2 border-dashed p-4 text-center transition-colors ${
                  isDragging
                    ? 'border-[var(--accent)] bg-rose-50/40'
                    : 'border-[#D4D4CE] bg-[#FAFAFA]'
                }`}
              >
                {localPreviewUrl ? (
                  <div className="relative aspect-[9/14] max-h-72 mx-auto rounded-lg overflow-hidden bg-black">
                    <video
                      src={localPreviewUrl}
                      controls
                      muted
                      playsInline
                      className="w-full h-full object-contain"
                    />
                  </div>
                ) : videoUrl ? (
                  <div className="relative aspect-[9/14] max-h-72 mx-auto rounded-lg overflow-hidden bg-black">
                    <ResilientImage
                      src={videoUrl}
                      alt={title || 'Reel preview'}
                      posterUrl={posterUrl || undefined}
                      expectedKind="video"
                      autoPlayVideo={false}
                      showVideoControls={true}
                      className="w-full h-full object-contain"
                    />
                  </div>
                ) : (
                  <div className="py-8 space-y-2">
                    <Film className="w-8 h-8 mx-auto text-[#5A5A56]" strokeWidth={1.5} />
                    <p className="text-xs font-medium text-[#141413]">
                      Upload vertical or landscape video (Up to 2 GB · 500 MB+ supported)
                    </p>
                    <p className="text-[11px] text-[#5A5A56]">
                      Heavy 500 MB+ videos auto-compress to HD MP4 · Permanent cloud storage
                    </p>
                  </div>
                )}

                {isUploadingVideo && (
                  <div className="mt-3 space-y-1">
                    <div className="h-1.5 w-full bg-[#E4E4E0] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[var(--accent)] transition-all duration-150"
                        style={{ width: `${Math.max(8, videoProgress)}%` }}
                      />
                    </div>
                    <p className="text-[11px] text-[#5A5A56] tabular-nums">
                      {uploadStage === 'processing'
                        ? enhanceOnUpload
                          ? `Compressing & enhancing${uploadingSizeLabel ? ` ${uploadingSizeLabel}` : ''} HD video...`
                          : `Compressing${uploadingSizeLabel ? ` ${uploadingSizeLabel}` : ''} video for mobile...`
                        : uploadStage === 'persisting'
                          ? 'Saving permanently to cloud...'
                          : `Uploading${uploadingSizeLabel ? ` ${uploadingSizeLabel}` : ''} video...`}{' '}
                      {videoProgress}%
                    </p>
                  </div>
                )}

                <label className="mt-3 flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white border border-[#E4E4E0] text-left cursor-pointer">
                  <span className="flex items-center gap-2 min-w-0">
                    <Sparkles className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                    <span className="text-[11px] font-medium text-[#141413] truncate">
                      Auto-Enhance HD Video &amp; Audio
                    </span>
                  </span>
                  <input
                    type="checkbox"
                    checked={enhanceOnUpload}
                    onChange={(e) => setEnhanceOnUpload(e.target.checked)}
                    disabled={isUploadingVideo}
                    className="w-4 h-4 accent-[#141413]"
                  />
                </label>

                <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                  <label className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#141413] text-white rounded-lg hover:bg-[#2B2B29] cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{videoUrl ? 'Replace Video' : 'Upload Video'}</span>
                    <input
                      type="file"
                      accept={VIDEO_FILE_ACCEPT}
                      onChange={handleVideoInput}
                      disabled={isUploadingVideo}
                      className="sr-only"
                    />
                  </label>
                  {(localPreviewUrl || isStudioEditableUrl(videoUrl)) && (
                    <button
                      type="button"
                      onClick={() => {
                        setStudioReelTarget(null);
                        setIsStudioOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-rose-600 text-white rounded-lg hover:bg-rose-700 cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Edit Video &amp; Music</span>
                    </button>
                  )}
                  {(videoUrl || localPreviewUrl) && (
                    <button
                      type="button"
                      onClick={() => {
                        clearLocalPreview();
                        setUploadedServerUrl(null);
                        setVideoUrl('');
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Clear</span>
                    </button>
                  )}
                </div>

                {(localPreviewUrl || isStudioEditableUrl(videoUrl)) && (
                  <p className="mt-2 text-[11px] text-[#5A5A56] flex items-center justify-center gap-1">
                    <Music className="w-3 h-3 text-rose-600" />
                    <span>
                      {isUploadingVideo
                        ? 'Upload running in background — tap Edit Video & Music now to change song, trim, filters or text.'
                        : 'TikTok Studio ready: use TikTok Favorite sounds, link import, trim, speed, filters, crop & text.'}
                    </span>
                  </p>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#5A5A56] mb-1">
                  Or paste direct video / YouTube Shorts / Vimeo URL
                </label>
                <input
                  type="text"
                  value={videoUrl}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    clearLocalPreview();
                    setVideoUrl(nextVal);
                    setUploadedServerUrl(isStudioEditableUrl(nextVal) ? normalizeMediaUrl(nextVal) : null);
                  }}
                  placeholder="https://... (.mp4, YouTube Shorts, Vimeo)"
                  className="w-full h-9 px-3 text-xs bg-white border border-[#D4D4CE] rounded-md focus:outline-none focus:border-[#141413]"
                />
              </div>

              {galleryVideos.length > 0 && (
                <div>
                  <label className="block text-[11px] font-medium text-[#5A5A56] mb-1">
                    Or pick an uploaded video from Gallery ({galleryVideos.length})
                  </label>
                  <select
                    value=""
                    onChange={(e) => {
                      const picked = galleryVideos.find((v) => v.id === e.target.value);
                      if (picked) {
                        clearLocalPreview();
                        setVideoUrl(picked.url);
                        setUploadedServerUrl(isStudioEditableUrl(picked.url) ? picked.url : null);
                        if (!title.trim()) setTitle(picked.title);
                        if (!category && picked.categoryTag !== 'General') {
                          setCategory(picked.categoryTag);
                        }
                      }
                    }}
                    className="w-full h-9 px-2.5 text-xs bg-white border border-[#D4D4CE] rounded-md focus:outline-none focus:border-[#141413]"
                  >
                    <option value="">Choose from Gallery videos...</option>
                    {galleryVideos.map((asset) => (
                      <option key={asset.id} value={asset.id}>
                        {asset.title} ({asset.categoryTag})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {/* Right: Metadata, Caption, Cover & Publish Controls */}
            <div className="md:col-span-7 space-y-3.5">
              <div>
                <label
                  htmlFor="reel-title-input"
                  className="block text-xs font-medium text-[#141413] mb-1"
                >
                  Reel Title *
                </label>
                <input
                  id="reel-title-input"
                  type="text"
                  required
                  maxLength={140}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. New Bridal Couture Lookbook 2026"
                  className="w-full h-10 px-3 text-sm bg-white border border-[#D4D4CE] rounded-md focus:outline-none focus:border-[#141413]"
                />
              </div>

              <div>
                <label
                  htmlFor="reel-caption-input"
                  className="block text-xs font-medium text-[#141413] mb-1"
                >
                  Caption / Description (Optional)
                </label>
                <textarea
                  id="reel-caption-input"
                  rows={3}
                  maxLength={400}
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="Write a short TikTok/Instagram style caption for viewers..."
                  className="w-full p-3 text-xs bg-white border border-[#D4D4CE] rounded-md focus:outline-none focus:border-[#141413]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="reel-category-input"
                    className="block text-xs font-medium text-[#141413] mb-1"
                  >
                    Topic / Department Tag (Optional)
                  </label>
                  <select
                    id="reel-category-input"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full h-10 px-3 text-xs bg-white border border-[#D4D4CE] rounded-md focus:outline-none focus:border-[#141413]"
                  >
                    <option value="">General Store Reel</option>
                    {categories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="reel-product-link"
                    className="block text-xs font-medium text-[#141413] mb-1"
                  >
                    Optional Featured Item Link
                  </label>
                  <select
                    id="reel-product-link"
                    value={productId}
                    onChange={(e) => {
                      const val = e.target.value;
                      setProductId(val);
                      const prod = products.find((p) => p.id === val);
                      if (prod && !posterUrl) {
                        setPosterUrl(prod.imageUrl);
                      }
                    }}
                    className="w-full h-10 px-3 text-xs bg-white border border-[#D4D4CE] rounded-md focus:outline-none focus:border-[#141413]"
                  >
                    <option value="">Watch-only video (No product attached)</option>
                    {products.map((prod) => (
                      <option key={prod.id} value={prod.id}>
                        {prod.name} ({prod.category})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#FAFAFA] border border-[#D4D4CE] rounded-md hover:border-[#141413] cursor-pointer">
                  <ImageIcon className="w-3.5 h-3.5 text-[#5A5A56]" />
                  <span>
                    {isUploadingPoster
                      ? 'Uploading Cover...'
                      : posterUrl
                        ? 'Change Cover Photo'
                        : 'Upload Cover Photo (Optional)'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handlePosterUpload}
                    disabled={isUploadingPoster}
                    className="sr-only"
                  />
                </label>
                {posterUrl && (
                  <button
                    type="button"
                    onClick={() => setPosterUrl('')}
                    className="text-xs text-[#5A5A56] hover:text-red-700 cursor-pointer"
                  >
                    Remove Cover
                  </button>
                )}
              </div>

              <label className="flex items-center justify-between gap-3 p-3 rounded-lg bg-[#FAFAFA] border border-[#E4E4E0] cursor-pointer">
                <div>
                  <p className="text-xs font-semibold text-[#141413]">
                    Publish Live to Store Reels Feed
                  </p>
                  <p className="text-[11px] text-[#5A5A56]">
                    When off, this reel stays hidden as a draft visible only to you.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={published}
                  onChange={(e) => setPublished(e.target.checked)}
                  className="w-4 h-4 accent-[#141413]"
                />
              </label>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    resetComposer();
                    setIsComposerOpen(false);
                  }}
                  className="px-4 py-2 text-xs font-medium text-[#5A5A56] hover:text-[#141413] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving || isUploadingVideo}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold bg-[#141413] text-white rounded-lg hover:bg-[#2B2B29] disabled:opacity-50 cursor-pointer"
                >
                  {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>
                    {editingReel
                      ? 'Save Reel Changes'
                      : published
                        ? 'Publish Reel Live'
                        : 'Save Draft Reel'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </form>
      )}

      {/* Published & Draft Reels List */}
      {reels.length === 0 ? (
        <div className="bg-white border border-dashed border-[#D4D4CE] rounded-xl p-10 text-center space-y-2">
          <Film className="w-8 h-8 mx-auto text-[#5A5A56] opacity-70" />
          <p className="font-serif text-lg font-medium text-[#141413]">
            No reels published yet
          </p>
          <p className="text-xs text-[#5A5A56] max-w-md mx-auto">
            Upload your first vertical or boutique video above. Only videos you specifically publish here appear in the store Reels section for visitors to watch.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {reels.map((reel, idx) => {
            const linkedProduct = reel.productId
              ? products.find((p) => p.id === reel.productId)
              : undefined;
            const cardPoster = reel.posterUrl || linkedProduct?.imageUrl;
            const isExpiredUpload = Boolean(expiredReelIds[reel.id]);

            return (
              <div
                key={reel.id}
                className={`bg-white rounded-xl overflow-hidden flex flex-col border ${
                  isExpiredUpload ? 'border-amber-400 ring-1 ring-amber-300' : 'border-[#E4E4E0]'
                }`}
              >
                <div className="relative aspect-[9/12] bg-[#141413] overflow-hidden">
                  {cardPoster ? (
                    <ResilientImage
                      src={cardPoster}
                      alt={reel.title}
                      fallbackLabel={reel.title}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <ResilientImage
                      src={reel.videoUrl}
                      alt={reel.title}
                      mode="thumb"
                      expectedKind="video"
                      className="w-full h-full object-cover"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent flex flex-col justify-between p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold ${
                          isExpiredUpload
                            ? 'bg-amber-500 text-white'
                            : reel.published
                              ? 'bg-emerald-600 text-white'
                              : 'bg-amber-100 text-amber-900'
                        }`}
                      >
                        {isExpiredUpload ? (
                          <>
                            <AlertTriangle className="w-3 h-3" />
                            <span>Video Expired</span>
                          </>
                        ) : reel.published ? (
                          <>
                            <Eye className="w-3 h-3" />
                            <span>Published</span>
                          </>
                        ) : (
                          <>
                            <EyeOff className="w-3 h-3" />
                            <span>Draft</span>
                          </>
                        )}
                      </span>

                      <button
                        type="button"
                        onClick={() => setPreviewReel(reel)}
                        aria-label={`Preview ${reel.title}`}
                        className="w-8 h-8 rounded-full bg-black/65 hover:bg-black/85 text-white flex items-center justify-center cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                      </button>
                    </div>

                    <div className="text-white">
                      {reel.category && (
                        <p className="text-[10px] uppercase tracking-wider text-white/75">
                          {reel.category}
                        </p>
                      )}
                      <p className="font-serif text-base font-medium leading-snug line-clamp-1">
                        {reel.title}
                      </p>
                      {reel.caption && (
                        <p className="text-[11px] text-white/80 line-clamp-2 mt-0.5">
                          {reel.caption}
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                {isExpiredUpload && (
                  <div className="px-3 py-2 bg-amber-50 border-t border-amber-200 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-amber-900 leading-tight">
                      Temporary video file expired — replace with a video up to 2 GB
                    </span>
                    <button
                      type="button"
                      onClick={() => openEditComposer(reel)}
                      className="shrink-0 px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold cursor-pointer"
                    >
                      Replace
                    </button>
                  </div>
                )}

                <div className="p-3 bg-white border-t border-[#F0F0EC] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => void onMoveReel(reel.id, 'up')}
                      aria-label={`Move ${reel.title} earlier`}
                      className="w-8 h-8 rounded border border-[#E4E4E0] flex items-center justify-center text-[#5A5A56] hover:text-[#141413] disabled:opacity-35 cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === reels.length - 1}
                      onClick={() => void onMoveReel(reel.id, 'down')}
                      aria-label={`Move ${reel.title} later`}
                      className="w-8 h-8 rounded border border-[#E4E4E0] flex items-center justify-center text-[#5A5A56] hover:text-[#141413] disabled:opacity-35 cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void onTogglePublish(reel)}
                      className={`px-2.5 py-1.5 rounded text-[11px] font-semibold border cursor-pointer ${
                        reel.published
                          ? 'bg-[#FAFAFA] text-[#5A5A56] border-[#D4D4CE] hover:text-[#141413]'
                          : 'bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700'
                      }`}
                    >
                      {reel.published ? 'Unpublish' : 'Publish Live'}
                    </button>
                    {isStudioEditableUrl(reel.videoUrl) && (
                      <button
                        type="button"
                        onClick={() => {
                          setStudioReelTarget(reel);
                          setIsStudioOpen(true);
                        }}
                        title="Edit Video & Background Music"
                        aria-label={`Edit video and music for ${reel.title}`}
                        className="h-8 px-2 rounded border border-rose-200 bg-rose-50/70 text-rose-700 hover:bg-rose-100 flex items-center gap-1 text-[11px] font-semibold cursor-pointer"
                      >
                        <Scissors className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Studio</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openEditComposer(reel)}
                      aria-label={`Edit ${reel.title}`}
                      className="w-8 h-8 rounded border border-[#E4E4E0] flex items-center justify-center text-[#141413] hover:bg-[#F2F2F0] cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void onDeleteReel(reel.id)}
                      aria-label={`Delete ${reel.title}`}
                      className="w-8 h-8 rounded border border-red-200 flex items-center justify-center text-red-700 hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {previewReel && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Preview ${previewReel.title}`}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80"
          onClick={() => setPreviewReel(null)}
        >
          <div
            className="relative w-full max-w-sm h-[80vh] bg-black rounded-2xl overflow-hidden border border-white/20 flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setPreviewReel(null)}
              aria-label="Close preview"
              className="absolute top-3 left-3 z-20 w-9 h-9 rounded-full bg-black/65 text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            <div className="flex-1 min-h-0">
              <ResilientImage
                src={previewReel.videoUrl}
                alt={previewReel.title}
                posterUrl={previewReel.posterUrl}
                expectedKind="video"
                autoPlayVideo={true}
                showVideoControls={true}
                className="w-full h-full object-contain"
              />
            </div>
            <div className="p-3.5 bg-[#141413] text-white border-t border-white/15">
              <p className="font-serif text-base font-medium truncate">
                {previewReel.title}
              </p>
              {previewReel.caption && (
                <p className="text-xs text-white/75 line-clamp-2 mt-0.5">
                  {previewReel.caption}
                </p>
              )}
            </div>
          </div>
        </div>
      )}
      {isStudioOpen && (studioReelTarget || localPreviewUrl || isStudioEditableUrl(videoUrl)) && (
        <TikTokVideoEditorModal
          previewVideoUrl={
            studioReelTarget
              ? studioReelTarget.videoUrl
              : localPreviewUrl || videoUrl
          }
          serverSourceUrl={
            studioReelTarget
              ? studioReelTarget.videoUrl
              : uploadedServerUrl ||
                (isStudioEditableUrl(videoUrl) ? normalizeMediaUrl(videoUrl) : null)
          }
          isUploadingSource={!studioReelTarget && isUploadingVideo}
          sourceUploadProgress={!studioReelTarget ? videoProgress : 0}
          videoTitle={studioReelTarget ? studioReelTarget.title : title || undefined}
          onClose={() => {
            setIsStudioOpen(false);
            setStudioReelTarget(null);
          }}
          onCloudUrlReady={(origUrl, cloudUrl) => {
            handleCloudUrlUpgrade(origUrl, cloudUrl);
          }}
          onApplyEditedVideo={(editedUrl, nextPosterUrl) => {
            if (studioReelTarget) {
              const target = studioReelTarget;
              const cloudSynced = cloudAliasMapRef.current[editedUrl];
              const updatedReel: StoreReel = {
                ...target,
                videoUrl: cloudSynced || editedUrl,
                ...(nextPosterUrl ? { posterUrl: nextPosterUrl } : {}),
              };
              setIsStudioOpen(false);
              setStudioReelTarget(null);
              void onSaveReel(updatedReel, false).then((ok) => {
                if (ok) {
                  setSavedNotice(
                    `Updated "${target.title}" with your enhanced HD video & audio.`
                  );
                }
              });
              return;
            }

            clearLocalPreview();
            const finalUrl = cloudAliasMapRef.current[editedUrl] || editedUrl;
            setVideoUrl(finalUrl);
            setUploadedServerUrl(finalUrl);
            if (nextPosterUrl) {
              setPosterUrl((prev) => prev || nextPosterUrl);
            }
            setIsStudioOpen(false);
          }}
        />
      )}
    </div>
  );
}
