import {
  ChangeEvent,
  PointerEvent as ReactPointerEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Check,
  Copy,
  Crop,
  FileText,
  Film,
  FlipHorizontal,
  FlipVertical,
  Gauge,
  Heart,
  Link2,
  Loader2,
  Music,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCw,
  Scissors,
  Sliders,
  Sparkles,
  Star,
  Trash2,
  Type,
  Unlink,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { FavoriteSound } from '../types';
import {
  AUDIO_FILE_ACCEPT,
  AudioTrackPreset,
  ParsedTikTokExportItem,
  TikTokAccountVideo,
  TikTokStatusResponse,
  VIDEO_FILE_ACCEPT,
  VideoEditRequestSpec,
  VideoTextOverlaySpec,
  applyServerVideoEdits,
  deleteFavoriteSound,
  disconnectTikTokAccount,
  extractAudioFromVideoFile,
  fetchAudioPresets,
  fetchFavoriteSounds,
  fetchTikTokAccountVideos,
  fetchTikTokStatus,
  getTikTokAuthUrl,
  importSoundFromTikTokLink,
  parseTikTokDataExportText,
  saveFavoriteSound,
  tryPersistAudioToCloud,
  uploadCustomAudioFile,
} from '../utils/imageUpload';

export interface TikTokVideoEditorModalProps {
  previewVideoUrl: string;
  serverSourceUrl: string | null;
  isUploadingSource?: boolean;
  sourceUploadProgress?: number;
  videoTitle?: string;
  onClose: () => void;
  onApplyEditedVideo: (editedUrl: string, posterUrl?: string) => void;
  onCloudUrlReady?: (originalServerUrl: string, cloudUrl: string) => void;
}

type EditorTab = 'music' | 'trim' | 'filters' | 'text' | 'frame';
type FilterPresetId = VideoEditRequestSpec['filterPreset'];
type AspectPresetId = VideoEditRequestSpec['aspectRatio'];

const FILTER_PRESETS: Array<{
  id: FilterPresetId;
  label: string;
  swatch: string;
}> = [
  { id: 'original', label: 'Original', swatch: 'from-slate-200 to-slate-400' },
  { id: 'warm-gold', label: 'Warm Gold', swatch: 'from-amber-200 to-amber-500' },
  { id: 'vibrant', label: 'Vibrant Pop', swatch: 'from-rose-400 to-orange-400' },
  { id: 'crisp', label: 'Crisp Studio', swatch: 'from-sky-100 to-cyan-300' },
  { id: 'vintage', label: 'Vintage Film', swatch: 'from-stone-300 to-amber-700' },
  { id: 'pastel', label: 'Soft Pastel', swatch: 'from-pink-100 to-violet-200' },
  { id: 'noir', label: 'Moody Noir', swatch: 'from-zinc-700 to-black' },
];

const QUICK_STICKERS = [
  '★ NEW ARRIVAL',
  '★ FLASH DEAL',
  '✦ BRIDAL 2026',
  'SHOP NOW →',
  '♥ BEST SELLER',
  '50% OFF',
  'COD AVAILABLE',
];

const TEXT_COLORS = [
  '#FFFFFF',
  '#141413',
  '#FDE68A',
  '#FDA4AF',
  '#6EE7B7',
  '#93C5FD',
];

const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2];

function formatTimeShort(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe % 1) * 10);
  return `${mins}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export function TikTokVideoEditorModal({
  previewVideoUrl,
  serverSourceUrl,
  isUploadingSource = false,
  sourceUploadProgress = 0,
  videoTitle,
  onClose,
  onApplyEditedVideo,
  onCloudUrlReady,
}: TikTokVideoEditorModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const draggingOverlayIdRef = useRef<string | null>(null);

  const [activeTab, setActiveTab] = useState<EditorTab>('music');
  const [isPlaying, setIsPlaying] = useState(true);
  const [duration, setDuration] = useState(15);
  const [currentTime, setCurrentTime] = useState(0);

  // Trim & Speed
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(15);
  const [speed, setSpeed] = useState<number>(1);

  // Frame / Crop / Rotate / Flip
  const [rotateDeg, setRotateDeg] = useState<0 | 90 | 180 | 270>(0);
  const [flipH, setFlipH] = useState(false);
  const [flipV, setFlipV] = useState(false);
  const [aspectRatio, setAspectRatio] = useState<AspectPresetId>('original');

  // Filters & Color Adjustments
  const [filterPreset, setFilterPreset] = useState<FilterPresetId>('original');
  const [enhanceHd, setEnhanceHd] = useState(false);
  const [brightness, setBrightness] = useState(0);
  const [contrast, setContrast] = useState(1);
  const [saturation, setSaturation] = useState(1);

  // Audio & Music Mixer
  const [audioPresets, setAudioPresets] = useState<AudioTrackPreset[]>([]);
  const [favoriteSounds, setFavoriteSounds] = useState<FavoriteSound[]>([]);
  const [isLoadingFavorites, setIsLoadingFavorites] = useState(false);
  const [soundLibraryTab, setSoundLibraryTab] = useState<
    'favorites' | 'tiktok-account' | 'presets'
  >('favorites');
  const [selectedMusicUrl, setSelectedMusicUrl] = useState<string>('');
  const [selectedMusicName, setSelectedMusicName] = useState<string>('No Music Added');
  const [originalVolume, setOriginalVolume] = useState<number>(1);
  const [musicVolume, setMusicVolume] = useState<number>(0.75);
  const [musicStartOffset, setMusicStartOffset] = useState<number>(0);
  const [musicFadeOut, setMusicFadeOut] = useState<boolean>(true);
  const [isUploadingAudio, setIsUploadingAudio] = useState(false);
  const [audioUploadProgress, setAudioUploadProgress] = useState(0);
  const [soundNotice, setSoundNotice] = useState<string | null>(null);

  // TikTok Link / Saved Video / Data Export Importers
  const [tiktokLinkInput, setTiktokLinkInput] = useState('');
  const [isImportingTikTokLink, setIsImportingTikTokLink] = useState(false);
  const [linkFallbackHint, setLinkFallbackHint] = useState<{
    title: string;
    artist: string;
    sourceUrl: string;
  } | null>(null);
  const [isExtractingVideoAudio, setIsExtractingVideoAudio] = useState(false);
  const [extractAudioProgress, setExtractAudioProgress] = useState(0);
  const [showDataExportPanel, setShowDataExportPanel] = useState(false);
  const [exportItems, setExportItems] = useState<ParsedTikTokExportItem[]>([]);
  const [importingExportUrl, setImportingExportUrl] = useState<string | null>(null);

  // TikTok Account OAuth Status & Videos
  const [tikTokStatus, setTikTokStatus] = useState<TikTokStatusResponse | null>(null);
  const [isLoadingTikTokStatus, setIsLoadingTikTokStatus] = useState(false);
  const [isConnectingTikTok, setIsConnectingTikTok] = useState(false);
  const [tiktokVideos, setTiktokVideos] = useState<TikTokAccountVideo[]>([]);
  const [isLoadingTikTokVideos, setIsLoadingTikTokVideos] = useState(false);
  const [importingVideoId, setImportingVideoId] = useState<string | null>(null);
  const [copiedRedirectUri, setCopiedRedirectUri] = useState(false);

  // Text & Sticker Overlays
  const [textOverlays, setTextOverlays] = useState<VideoTextOverlaySpec[]>([]);
  const [selectedOverlayId, setSelectedOverlayId] = useState<string | null>(null);
  const [draftOverlayText, setDraftOverlayText] = useState('');

  // Render State
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadFavoriteSounds = async () => {
    setIsLoadingFavorites(true);
    try {
      const list = await fetchFavoriteSounds();
      setFavoriteSounds(list);
    } catch {
      // Keep studio usable even if favorites fail to load
    } finally {
      setIsLoadingFavorites(false);
    }
  };

  const loadTikTokVideos = async () => {
    setIsLoadingTikTokVideos(true);
    try {
      const videos = await fetchTikTokAccountVideos();
      setTiktokVideos(videos);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not fetch videos from your TikTok account.'
      );
    } finally {
      setIsLoadingTikTokVideos(false);
    }
  };

  const loadTikTokStatus = async () => {
    setIsLoadingTikTokStatus(true);
    try {
      const status = await fetchTikTokStatus();
      setTikTokStatus(status);
      if (status.connected) {
        void loadTikTokVideos();
      } else {
        setTiktokVideos([]);
      }
    } catch {
      // Ignore silent status check failures on boot
    } finally {
      setIsLoadingTikTokStatus(false);
    }
  };

  useEffect(() => {
    void fetchAudioPresets().then((list) => {
      setAudioPresets(list);
    });
    void loadFavoriteSounds();
    void loadTikTokStatus();
  }, []);

  // Listen for TikTok OAuth popup completion
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const origin = event.origin || '';
      if (!origin.endsWith('.run.app') && !origin.includes('localhost')) {
        return;
      }
      if (event.data?.type === 'TIKTOK_OAUTH_SUCCESS') {
        setSoundNotice('TikTok account connected! Loading your TikTok videos below.');
        setSoundLibraryTab('tiktok-account');
        void loadTikTokStatus();
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  // Keep video playback rate synced
  useEffect(() => {
    const v = videoRef.current;
    if (v) {
      v.playbackRate = speed;
    }
  }, [speed]);

  // Keep video & music volumes synced
  useEffect(() => {
    const v = videoRef.current;
    if (v) {
      v.muted = originalVolume <= 0.01;
      v.volume = Math.min(1, Math.max(0, originalVolume));
    }
    const a = audioRef.current;
    if (a) {
      a.muted = musicVolume <= 0.01 || !selectedMusicUrl;
      a.volume = Math.min(1, Math.max(0, musicVolume));
    }
  }, [originalVolume, musicVolume, selectedMusicUrl]);

  // Sync play/pause & seek when switching music track
  useEffect(() => {
    const a = audioRef.current;
    const v = videoRef.current;
    if (!a || !selectedMusicUrl) return;
    a.currentTime = musicStartOffset;
    if (isPlaying && v && !v.paused) {
      void a.play().catch(() => {});
    }
  }, [selectedMusicUrl, musicStartOffset, isPlaying]);

  const selectedOverlay = useMemo(
    () => textOverlays.find((o) => o.id === selectedOverlayId) || null,
    [textOverlays, selectedOverlayId]
  );

  const previewCssFilter = useMemo(() => {
    let b = 1 + brightness;
    let c = contrast;
    let s = saturation;
    let extra = '';
    if (filterPreset === 'warm-gold') {
      b += 0.04;
      c *= 1.08;
      s *= 1.22;
      extra = ' sepia(0.18)';
    } else if (filterPreset === 'vibrant') {
      b += 0.02;
      c *= 1.15;
      s *= 1.35;
    } else if (filterPreset === 'noir') {
      c *= 1.22;
      s = 0;
      extra = ' grayscale(1)';
    } else if (filterPreset === 'crisp') {
      b += 0.06;
      c *= 1.12;
      s *= 1.08;
    } else if (filterPreset === 'vintage') {
      b += 0.02;
      c *= 0.92;
      s *= 0.82;
      extra = ' sepia(0.28)';
    } else if (filterPreset === 'pastel') {
      b += 0.08;
      c *= 0.88;
      s *= 0.85;
    }
    if (enhanceHd) {
      b += 0.01;
      c *= 1.05;
      s *= 1.08;
    }
    return `brightness(${b.toFixed(2)}) contrast(${c.toFixed(2)}) saturate(${s.toFixed(2)})${extra}`;
  }, [filterPreset, enhanceHd, brightness, contrast, saturation]);

  const previewTransform = useMemo(() => {
    const parts: string[] = [];
    if (rotateDeg !== 0) parts.push(`rotate(${rotateDeg}deg)`);
    if (flipH) parts.push('scaleX(-1)');
    if (flipV) parts.push('scaleY(-1)');
    return parts.join(' ') || 'none';
  }, [rotateDeg, flipH, flipV]);

  const aspectContainerClass = useMemo(() => {
    switch (aspectRatio) {
      case '9:16':
        return 'aspect-[9/16] max-h-full';
      case '4:5':
        return 'aspect-[4/5] max-h-full';
      case '1:1':
        return 'aspect-square max-h-full';
      case '16:9':
        return 'aspect-video w-full';
      default:
        return 'aspect-[9/16] max-h-full';
    }
  }, [aspectRatio]);

  const togglePlayPause = () => {
    const v = videoRef.current;
    const a = audioRef.current;
    if (!v) return;
    if (v.paused) {
      if (v.currentTime < trimStart || v.currentTime >= trimEnd - 0.05) {
        v.currentTime = trimStart;
      }
      void v.play().catch(() => {});
      if (a && selectedMusicUrl) {
        a.currentTime = musicStartOffset + Math.max(0, (v.currentTime - trimStart) / speed);
        void a.play().catch(() => {});
      }
      setIsPlaying(true);
    } else {
      v.pause();
      if (a) a.pause();
      setIsPlaying(false);
    }
  };

  const handleVideoLoadedMetadata = () => {
    const v = videoRef.current;
    if (!v) return;
    const dur = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : 15;
    setDuration(dur);
    setTrimStart(0);
    setTrimEnd(dur);
    v.playbackRate = speed;
    void v.play().catch(() => {
      setIsPlaying(false);
    });
  };

  const handleVideoTimeUpdate = () => {
    const v = videoRef.current;
    const a = audioRef.current;
    if (!v) return;
    if (v.currentTime < trimStart) {
      v.currentTime = trimStart;
    } else if (v.currentTime >= trimEnd - 0.04) {
      v.currentTime = trimStart;
      if (a && selectedMusicUrl) {
        a.currentTime = musicStartOffset;
      }
    }
    setCurrentTime(v.currentTime);
  };

  const selectMusicTrack = (url: string, title: string) => {
    setSelectedMusicUrl(url);
    setSelectedMusicName(title);
    setMusicStartOffset(0);
    if (musicVolume < 0.2) setMusicVolume(0.75);
  };

  const syncSavedSoundToCloud = (saved: FavoriteSound, rawUrl: string) => {
    void tryPersistAudioToCloud(rawUrl).then(async (cloudUrl) => {
      if (!cloudUrl || cloudUrl === rawUrl) return;
      setSelectedMusicUrl((prev) => (prev === rawUrl ? cloudUrl : prev));
      setFavoriteSounds((prev) =>
        prev.map((item) => (item.id === saved.id ? { ...item, audioUrl: cloudUrl } : item))
      );
      try {
        await saveFavoriteSound({ ...saved, audioUrl: cloudUrl });
      } catch {
        // Ignore silent cloud URL sync errors
      }
    });
  };

  const handleCustomAudioUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    setSoundNotice(null);
    setIsUploadingAudio(true);
    setAudioUploadProgress(8);
    try {
      const cleanTitle =
        file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'Uploaded Song';
      const newSoundId = `snd-${Date.now().toString(36)}-${Math.random()
        .toString(36)
        .slice(2, 6)}`;
      const uploadedAudioUrl = await uploadCustomAudioFile(
        file,
        (pct) => setAudioUploadProgress(pct),
        async (cloudUrl) => {
          setSelectedMusicUrl((prev) => (prev === uploadedAudioUrl ? cloudUrl : prev));
          setFavoriteSounds((prev) =>
            prev.map((item) => (item.id === newSoundId ? { ...item, audioUrl: cloudUrl } : item))
          );
          try {
            await saveFavoriteSound({
              id: newSoundId,
              title: cleanTitle,
              artist: 'My Uploaded Audio',
              audioUrl: cloudUrl,
              sourceType: 'custom-upload',
              isFavorite: true,
            });
          } catch {
            // Keep UI state cleanly
          }
        }
      );

      selectMusicTrack(uploadedAudioUrl, cleanTitle);
      const saved = await saveFavoriteSound({
        id: newSoundId,
        title: cleanTitle,
        artist: 'My Uploaded Audio',
        audioUrl: uploadedAudioUrl,
        sourceType: 'custom-upload',
        isFavorite: true,
      });
      setFavoriteSounds((prev) => [saved, ...prev.filter((s) => s.id !== saved.id)]);
      setSoundLibraryTab('favorites');
      setSoundNotice(`Saved "${cleanTitle}" to My TikTok Favorites and selected it.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to upload custom audio.');
    } finally {
      setIsUploadingAudio(false);
      setAudioUploadProgress(0);
    }
  };

  const handleImportTikTokLink = async (overrideUrl?: string) => {
    const rawUrl = (overrideUrl ?? tiktokLinkInput).trim();
    if (!rawUrl) {
      setErrorMsg('Paste a TikTok video or sound link first.');
      return;
    }
    setErrorMsg(null);
    setSoundNotice(null);
    setLinkFallbackHint(null);
    setIsImportingTikTokLink(true);
    if (overrideUrl) setImportingExportUrl(overrideUrl);

    try {
      const res = await importSoundFromTikTokLink(rawUrl);
      if (res.extracted && res.audioUrl) {
        const soundId = `snd-${Date.now().toString(36)}-${Math.random()
          .toString(36)
          .slice(2, 6)}`;
        const saved = await saveFavoriteSound({
          id: soundId,
          title: res.title || 'TikTok Sound',
          artist: res.artist || 'TikTok Audio',
          audioUrl: res.audioUrl,
          sourceType: 'tiktok-link',
          sourceUrl: res.sourceUrl,
          coverUrl: res.coverUrl,
          durationSec: res.durationSec,
          isFavorite: true,
        });
        setFavoriteSounds((prev) => [saved, ...prev.filter((s) => s.id !== saved.id)]);
        selectMusicTrack(saved.audioUrl, saved.title);
        setSoundLibraryTab('favorites');
        if (!overrideUrl) setTiktokLinkInput('');
        setSoundNotice(`Imported "${saved.title}" into My TikTok Favorites!`);
        syncSavedSoundToCloud(saved, saved.audioUrl);
      } else {
        setLinkFallbackHint({
          title: res.title || 'TikTok Favorite Sound',
          artist: res.artist || 'TikTok Audio',
          sourceUrl: res.sourceUrl || rawUrl,
        });
        setSoundLibraryTab('favorites');
        setSoundNotice(
          `Found "${res.title}" — TikTok blocked direct audio streaming for this link. Tap "Extract Audio from Saved TikTok Video" below with your saved clip to grab the exact MP3.`
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not import TikTok link.');
    } finally {
      setIsImportingTikTokLink(false);
      setImportingExportUrl(null);
    }
  };

  const handleExtractAudioFromVideo = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    setSoundNotice(null);
    setIsExtractingVideoAudio(true);
    setExtractAudioProgress(8);

    try {
      const extracted = await extractAudioFromVideoFile(file, (pct) =>
        setExtractAudioProgress(pct)
      );
      const preferredTitle = linkFallbackHint?.title || extracted.title;
      const preferredArtist = linkFallbackHint?.artist || 'Saved TikTok Clip';
      const soundId = `snd-${Date.now().toString(36)}-${Math.random()
        .toString(36)
        .slice(2, 6)}`;
      const saved = await saveFavoriteSound({
        id: soundId,
        title: preferredTitle,
        artist: preferredArtist,
        audioUrl: extracted.audioUrl,
        sourceType: 'tiktok-video',
        sourceUrl: linkFallbackHint?.sourceUrl,
        durationSec: extracted.durationSec,
        isFavorite: true,
      });
      setLinkFallbackHint(null);
      setFavoriteSounds((prev) => [saved, ...prev.filter((s) => s.id !== saved.id)]);
      selectMusicTrack(saved.audioUrl, saved.title);
      setSoundLibraryTab('favorites');
      setSoundNotice(`Extracted MP3 audio "${saved.title}" and saved to My TikTok Favorites.`);
      syncSavedSoundToCloud(saved, saved.audioUrl);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not extract audio from this video.'
      );
    } finally {
      setIsExtractingVideoAudio(false);
      setExtractAudioProgress(0);
    }
  };

  const handleDataExportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    try {
      const text = await file.text();
      const parsed = parseTikTokDataExportText(text);
      if (parsed.length === 0) {
        setErrorMsg(
          'No TikTok sound or video links found in this file. Upload TikTok user_data.json or Favorite Sounds.txt.'
        );
        return;
      }
      setExportItems(parsed);
      setShowDataExportPanel(true);
      setSoundNotice(`Loaded ${parsed.length} links from your TikTok Data Export.`);
    } catch {
      setErrorMsg('Could not read the selected TikTok Data Export file.');
    }
  };

  const handleToggleFavoritePreset = async (track: AudioTrackPreset) => {
    const existing = favoriteSounds.find((s) => s.audioUrl === track.url);
    if (existing) {
      await handleDeleteFavoriteSound(existing.id);
      return;
    }
    try {
      const soundId = `snd-${Date.now().toString(36)}-${Math.random()
        .toString(36)
        .slice(2, 6)}`;
      const saved = await saveFavoriteSound({
        id: soundId,
        title: track.title,
        artist: track.artist,
        audioUrl: track.url,
        sourceType: 'preset',
        durationSec: track.durationSec,
        isFavorite: true,
      });
      setFavoriteSounds((prev) => [saved, ...prev]);
      setSoundNotice(`Added "${track.title}" to My TikTok Favorites.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save sound to Favorites.');
    }
  };

  const handleDeleteFavoriteSound = async (soundId: string) => {
    const target = favoriteSounds.find((s) => s.id === soundId);
    setFavoriteSounds((prev) => prev.filter((s) => s.id !== soundId));
    if (target && selectedMusicUrl === target.audioUrl) {
      setSelectedMusicUrl('');
      setSelectedMusicName('No Music Added');
    }
    try {
      await deleteFavoriteSound(soundId);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not remove saved sound.');
      void loadFavoriteSounds();
    }
  };

  const handleConnectTikTok = async () => {
    setErrorMsg(null);
    setSoundNotice(null);
    setIsConnectingTikTok(true);
    try {
      const authUrl = await getTikTokAuthUrl();
      const popup = window.open(authUrl, 'tiktok_oauth', 'width=600,height=700');
      if (!popup) {
        setErrorMsg(
          'Browser blocked the TikTok sign-in popup. Please allow popups for this site and click Connect TikTok Account again.'
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not start TikTok sign-in.');
    } finally {
      setIsConnectingTikTok(false);
    }
  };

  const handleDisconnectTikTok = async () => {
    setErrorMsg(null);
    try {
      await disconnectTikTokAccount();
      setTikTokStatus((prev) => (prev ? { ...prev, connected: false, profile: null } : prev));
      setTiktokVideos([]);
      setSoundNotice('Disconnected your TikTok account.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not disconnect TikTok.');
    }
  };

  const handleCopyRedirectUri = async (uri: string) => {
    try {
      await navigator.clipboard.writeText(uri);
      setCopiedRedirectUri(true);
      setTimeout(() => setCopiedRedirectUri(false), 2000);
    } catch {
      // Ignore clipboard permission failure
    }
  };

  const addOverlay = (rawText: string) => {
    const clean = rawText.trim().slice(0, 120);
    if (!clean) return;
    const outDuration = Math.max(0.5, (trimEnd - trimStart) / speed);
    const next: VideoTextOverlaySpec = {
      id: `txt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      text: clean,
      style: 'pill',
      color: '#FFFFFF',
      size: 'md',
      xPct: 0.5,
      yPct: 0.45 + (textOverlays.length % 3) * 0.1,
      startSec: 0,
      endSec: Number(outDuration.toFixed(1)),
    };
    setTextOverlays((prev) => [...prev, next]);
    setSelectedOverlayId(next.id);
    setDraftOverlayText('');
  };

  const updateSelectedOverlay = (patch: Partial<VideoTextOverlaySpec>) => {
    if (!selectedOverlayId) return;
    setTextOverlays((prev) =>
      prev.map((o) => (o.id === selectedOverlayId ? { ...o, ...patch } : o))
    );
  };

  const handleStagePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const draggingId = draggingOverlayIdRef.current;
    const stage = stageRef.current;
    if (!draggingId || !stage) return;
    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const xPct = Math.max(0.1, Math.min(0.9, (e.clientX - rect.left) / rect.width));
    const yPct = Math.max(0.1, Math.min(0.9, (e.clientY - rect.top) / rect.height));
    setTextOverlays((prev) =>
      prev.map((o) => (o.id === draggingId ? { ...o, xPct, yPct } : o))
    );
  };

  const handleApplyAndExport = async () => {
    if (!serverSourceUrl) {
      setErrorMsg('Please wait a moment for the video upload to finish before rendering.');
      return;
    }

    const hasEdits =
      trimStart > 0.1 ||
      trimEnd < duration - 0.1 ||
      speed !== 1 ||
      rotateDeg !== 0 ||
      flipH ||
      flipV ||
      aspectRatio !== 'original' ||
      filterPreset !== 'original' ||
      enhanceHd ||
      Math.abs(brightness) > 0.01 ||
      Math.abs(contrast - 1) > 0.02 ||
      Math.abs(saturation - 1) > 0.02 ||
      originalVolume < 0.98 ||
      originalVolume > 1.02 ||
      Boolean(selectedMusicUrl) ||
      textOverlays.length > 0;

    if (!hasEdits) {
      onApplyEditedVideo(serverSourceUrl);
      return;
    }

    setErrorMsg(null);
    setIsExporting(true);
    setExportProgress(10);

    try {
      const spec: VideoEditRequestSpec = {
        sourceUrl: serverSourceUrl,
        trimStart,
        trimEnd,
        speed,
        rotateDeg,
        flipH,
        flipV,
        aspectRatio,
        filterPreset,
        brightness,
        contrast,
        saturation,
        originalVolume,
        musicUrl: selectedMusicUrl || undefined,
        musicVolume,
        musicStartOffset,
        musicFadeOut,
        enhance: enhanceHd,
        textOverlays,
      };

      const res = await applyServerVideoEdits(spec, {
        awaitCloudPersistence: true,
        onProgress: (pct) => setExportProgress(pct),
        onCloudUrlReady: (cloudUrl) => {
          onCloudUrlReady?.(res.url, cloudUrl);
        },
      });
      onApplyEditedVideo(res.url, res.posterUrl);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not render edited video. Please try again.'
      );
    } finally {
      setIsExporting(false);
    }
  };

  const outputDurationSec = Math.max(0.4, (trimEnd - trimStart) / speed);
  const currentOutSec = Math.max(0, (currentTime - trimStart) / speed);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="TikTok Video Editor Studio"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/88 backdrop-blur-md p-0 sm:p-4"
    >
      <div className="w-full h-full sm:h-[92vh] sm:max-w-5xl bg-[#111113] text-white sm:rounded-2xl overflow-hidden border border-white/15 flex flex-col">
        {/* Top Studio Bar */}
        <div className="px-4 py-3 border-b border-white/10 flex flex-wrap items-center justify-between gap-2 bg-[#16161A]">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onClose}
              disabled={isExporting}
              aria-label="Close video editor"
              className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer disabled:opacity-40"
            >
              <X className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-white truncate">
                Reels Video Studio {videoTitle ? `· ${videoTitle}` : ''}
              </p>
              <p className="text-[11px] text-white/60">
                {isUploadingSource && !serverSourceUrl
                  ? `Uploading raw clip in background (${sourceUploadProgress}%) — edit freely now`
                  : `Trim · Music Mixer · Speed · Filters · Text & Stickers`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setEnhanceHd((prev) => !prev)}
              aria-pressed={enhanceHd}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer ${
                enhanceHd
                  ? 'bg-amber-400 text-[#141413] border-amber-300'
                  : 'bg-white/10 text-white/85 border-white/15 hover:bg-white/20'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{enhanceHd ? 'HD Enhance On' : 'HD Enhance'}</span>
            </button>
            <span className="hidden sm:inline-flex px-2.5 py-1 rounded-full bg-white/10 text-[11px] font-medium tabular-nums">
              {formatTimeShort(outputDurationSec)} final clip
            </span>
            <button
              type="button"
              onClick={() => void handleApplyAndExport()}
              disabled={isExporting || !serverSourceUrl}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-rose-600 hover:bg-rose-500 disabled:opacity-45 text-white text-xs font-semibold cursor-pointer"
            >
              {isExporting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Rendering {exportProgress}%</span>
                </>
              ) : !serverSourceUrl ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Uploading {sourceUploadProgress}%</span>
                </>
              ) : (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Apply Edits &amp; Use</span>
                </>
              )}
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="px-4 py-2 bg-red-950/90 border-b border-red-500/40 text-xs text-red-200 flex items-center justify-between gap-2">
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              className="text-red-300 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Main Workspace: Live Preview Canvas + Right/Bottom Controls */}
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
          {/* Left / Top Preview Stage */}
          <div className="lg:w-1/2 bg-black flex flex-col items-center justify-center p-3 sm:p-4 relative min-h-[260px] max-h-[46vh] lg:max-h-none">
            <div
              ref={stageRef}
              onPointerMove={handleStagePointerMove}
              onPointerUp={() => {
                draggingOverlayIdRef.current = null;
              }}
              onPointerLeave={() => {
                draggingOverlayIdRef.current = null;
              }}
              className={`relative overflow-hidden rounded-xl bg-black border border-white/15 flex items-center justify-center select-none ${aspectContainerClass}`}
            >
              <video
                ref={videoRef}
                src={previewVideoUrl}
                playsInline
                preload="auto"
                onLoadedMetadata={handleVideoLoadedMetadata}
                onTimeUpdate={handleVideoTimeUpdate}
                onClick={togglePlayPause}
                style={{
                  filter: previewCssFilter,
                  transform: previewTransform,
                }}
                className="w-full h-full object-cover cursor-pointer transition-[filter] duration-150"
              />

              {/* Synced Background Music Audio Element */}
              {selectedMusicUrl && (
                <audio
                  ref={audioRef}
                  src={selectedMusicUrl}
                  loop
                  preload="auto"
                  className="hidden"
                />
              )}

              {/* Live Draggable Text / Sticker Overlays */}
              {textOverlays.map((ov) => {
                const isSelected = ov.id === selectedOverlayId;
                const inTimeWindow =
                  currentOutSec >= ov.startSec - 0.05 &&
                  currentOutSec <= ov.endSec + 0.05;
                if (!inTimeWindow && !isSelected) return null;

                let styleClasses =
                  'font-bold drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]';
                if (ov.style === 'pill') {
                  styleClasses =
                    'font-bold bg-black/75 px-3 py-1 rounded-full';
                } else if (ov.style === 'box') {
                  styleClasses =
                    'font-bold bg-white/92 px-3 py-1 rounded-md shadow';
                } else if (ov.style === 'gold') {
                  styleClasses =
                    'font-serif font-bold tracking-wide drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]';
                }

                const sizeClasses =
                  ov.size === 'lg'
                    ? 'text-lg sm:text-xl'
                    : ov.size === 'sm'
                      ? 'text-xs'
                      : 'text-sm sm:text-base';

                return (
                  <div
                    key={ov.id}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      draggingOverlayIdRef.current = ov.id;
                      setSelectedOverlayId(ov.id);
                      setActiveTab('text');
                    }}
                    style={{
                      left: `${ov.xPct * 100}%`,
                      top: `${ov.yPct * 100}%`,
                      color:
                        ov.color ||
                        (ov.style === 'box'
                          ? '#141413'
                          : ov.style === 'gold'
                            ? '#FDE68A'
                            : '#FFFFFF'),
                    }}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 cursor-grab active:cursor-grabbing whitespace-nowrap max-w-[90%] truncate ${styleClasses} ${sizeClasses} ${
                      isSelected ? 'ring-2 ring-rose-400 ring-offset-1 ring-offset-black/40' : ''
                    }`}
                  >
                    {ov.text}
                  </div>
                );
              })}

              {/* Play / Pause Floating Indicator */}
              <button
                type="button"
                onClick={togglePlayPause}
                aria-label={isPlaying ? 'Pause preview' : 'Play preview'}
                className="absolute bottom-3 left-3 w-9 h-9 rounded-full bg-black/65 hover:bg-black/85 border border-white/25 text-white flex items-center justify-center cursor-pointer"
              >
                {isPlaying ? (
                  <Pause className="w-4 h-4" />
                ) : (
                  <Play className="w-4 h-4 fill-current" />
                )}
              </button>

              {selectedMusicUrl && (
                <div className="pointer-events-none absolute top-3 left-3 max-w-[75%] px-2.5 py-1 rounded-full bg-black/65 border border-white/20 text-[11px] font-medium text-white flex items-center gap-1.5 truncate">
                  <Music className="w-3 h-3 text-rose-400 shrink-0" />
                  <span className="truncate">{selectedMusicName}</span>
                </div>
              )}
            </div>

            {/* Scrubber Bar */}
            <div className="w-full max-w-sm mt-2 flex items-center gap-2 text-[11px] text-white/75 tabular-nums">
              <span>{formatTimeShort(currentTime)}</span>
              <input
                type="range"
                min={trimStart}
                max={trimEnd}
                step={0.05}
                value={Math.min(trimEnd, Math.max(trimStart, currentTime))}
                onChange={(e) => {
                  const t = Number(e.target.value);
                  if (videoRef.current) videoRef.current.currentTime = t;
                  setCurrentTime(t);
                }}
                aria-label="Scrub video playback"
                className="flex-1 accent-rose-500 cursor-pointer"
              />
              <span>{formatTimeShort(trimEnd)}</span>
            </div>
          </div>

          {/* Right / Bottom TikTok Tools Panel */}
          <div className="lg:w-1/2 border-t lg:border-t-0 lg:border-l border-white/10 bg-[#16161A] flex flex-col min-h-0 flex-1">
            {/* Tool Switcher Tabs */}
            <div className="grid grid-cols-5 border-b border-white/10 bg-[#1B1B20]">
              {(
                [
                  { id: 'music', label: 'Sounds', Icon: Music },
                  { id: 'trim', label: 'Trim & Speed', Icon: Scissors },
                  { id: 'filters', label: 'Filters', Icon: Sparkles },
                  { id: 'text', label: 'Text', Icon: Type },
                  { id: 'frame', label: 'Crop / Flip', Icon: Crop },
                ] as const
              ).map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  className={`py-2.5 px-1 flex flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors cursor-pointer border-b-2 ${
                    activeTab === id
                      ? 'border-rose-500 text-white bg-white/5'
                      : 'border-transparent text-white/60 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span className="truncate max-w-full">{label}</span>
                </button>
              ))}
            </div>

            {/* Active Tab Body */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {activeTab === 'music' && (
                <div className="space-y-4">
                  {/* Volume Mixer Controls */}
                  <div className="bg-white/5 border border-white/10 rounded-xl p-3.5 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold flex items-center gap-1.5">
                        <Sliders className="w-3.5 h-3.5 text-rose-400" />
                        <span>Audio Volume Mixer</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setOriginalVolume((v) => (v > 0 ? 0 : 1))}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer ${
                          originalVolume === 0
                            ? 'bg-rose-600 text-white'
                            : 'bg-white/10 text-white/85 hover:bg-white/20'
                        }`}
                      >
                        {originalVolume === 0 ? (
                          <>
                            <VolumeX className="w-3 h-3" />
                            <span>Original Muted</span>
                          </>
                        ) : (
                          <>
                            <Volume2 className="w-3 h-3" />
                            <span>Mute Original Audio</span>
                          </>
                        )}
                      </button>
                    </div>

                    <div>
                      <div className="flex justify-between text-[11px] text-white/75 mb-1">
                        <span>Original Video Sound</span>
                        <span className="tabular-nums">{Math.round(originalVolume * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1.5}
                        step={0.05}
                        value={originalVolume}
                        onChange={(e) => setOriginalVolume(Number(e.target.value))}
                        className="w-full accent-rose-500 cursor-pointer"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-[11px] text-white/75 mb-1">
                        <span>Background Music Level</span>
                        <span className="tabular-nums">{Math.round(musicVolume * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1.5}
                        step={0.05}
                        value={musicVolume}
                        disabled={!selectedMusicUrl}
                        onChange={(e) => setMusicVolume(Number(e.target.value))}
                        className="w-full accent-rose-500 cursor-pointer disabled:opacity-40"
                      />
                    </div>

                    {selectedMusicUrl && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                        <div>
                          <div className="flex justify-between text-[11px] text-white/75 mb-1">
                            <span>Music Start Cut</span>
                            <span className="tabular-nums">{musicStartOffset.toFixed(1)}s</span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={60}
                            step={0.5}
                            value={musicStartOffset}
                            onChange={(e) => setMusicStartOffset(Number(e.target.value))}
                            className="w-full accent-rose-500 cursor-pointer"
                          />
                        </div>
                        <label className="flex items-center justify-between gap-2 bg-white/5 px-3 py-2 rounded-lg text-[11px] cursor-pointer">
                          <span>Smooth Fade Out</span>
                          <input
                            type="checkbox"
                            checked={musicFadeOut}
                            onChange={(e) => setMusicFadeOut(e.target.checked)}
                            className="accent-rose-500"
                          />
                        </label>
                      </div>
                    )}
                  </div>

                  {/* Inline Sound Notice */}
                  {soundNotice && (
                    <div className="px-3 py-2 rounded-xl bg-emerald-500/15 border border-emerald-400/35 text-[11px] text-emerald-100 flex items-start justify-between gap-2">
                      <span>{soundNotice}</span>
                      <button
                        type="button"
                        onClick={() => setSoundNotice(null)}
                        aria-label="Dismiss sound message"
                        className="text-emerald-200 hover:text-white cursor-pointer shrink-0"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  {/* Sound Source Sub-Tabs */}
                  <div className="grid grid-cols-3 gap-1.5 bg-white/5 p-1 rounded-xl border border-white/10">
                    {(
                      [
                        ['favorites', `My TikTok Favorites (${favoriteSounds.length})`, Heart],
                        ['tiktok-account', 'TikTok Account', Link2],
                        ['presets', 'Boutique Tracks', Music],
                      ] as const
                    ).map(([subId, label, SubIcon]) => (
                      <button
                        key={subId}
                        type="button"
                        onClick={() => setSoundLibraryTab(subId)}
                        className={`py-2 px-2 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                          soundLibraryTab === subId
                            ? 'bg-rose-600 text-white shadow-sm'
                            : 'text-white/75 hover:text-white hover:bg-white/5'
                        }`}
                      >
                        <SubIcon className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{label}</span>
                      </button>
                    ))}
                  </div>

                  {/* Original Only Reset */}
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedMusicUrl('');
                      setSelectedMusicName('No Music Added');
                    }}
                    className={`w-full text-left px-3 py-2 rounded-xl border text-xs flex items-center justify-between cursor-pointer ${
                      !selectedMusicUrl
                        ? 'bg-rose-500/15 border-rose-500 text-white'
                        : 'bg-white/5 border-white/10 text-white/75 hover:bg-white/10'
                    }`}
                  >
                    <span className="font-medium">No Background Music (Original Video Sound Only)</span>
                    {!selectedMusicUrl && <Check className="w-4 h-4 text-rose-400" />}
                  </button>

                  {soundLibraryTab === 'favorites' && (
                    <div className="space-y-3">
                      {/* Paste TikTok Link Importer */}
                      <div className="bg-white/5 border border-white/10 rounded-xl p-3 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold flex items-center gap-1.5">
                            <Link2 className="w-3.5 h-3.5 text-rose-400" />
                            <span>Import Song from TikTok Link</span>
                          </span>
                          <span className="text-[10px] text-white/55">Saved to Favorites</span>
                        </div>
                        <div className="flex gap-2">
                          <input
                            type="url"
                            value={tiktokLinkInput}
                            onChange={(e) => setTiktokLinkInput(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                void handleImportTikTokLink();
                              }
                            }}
                            placeholder="Paste TikTok video or sound share link..."
                            className="flex-1 h-9 px-3 rounded-lg bg-black/40 border border-white/15 text-xs text-white placeholder:text-white/40 focus:outline-none focus:border-rose-400"
                          />
                          <button
                            type="button"
                            onClick={() => void handleImportTikTokLink()}
                            disabled={isImportingTikTokLink}
                            className="px-3 h-9 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                          >
                            {isImportingTikTokLink ? (
                              <>
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                <span>Importing</span>
                              </>
                            ) : (
                              <>
                                <Plus className="w-3.5 h-3.5" />
                                <span>Import</span>
                              </>
                            )}
                          </button>
                        </div>

                        {linkFallbackHint && (
                          <div className="p-2.5 rounded-lg bg-amber-500/15 border border-amber-400/35 text-[11px] text-amber-100 space-y-1">
                            <p className="font-semibold">
                              Track matched: {linkFallbackHint.title} — {linkFallbackHint.artist}
                            </p>
                            <p className="text-amber-100/85">
                              Tap &ldquo;Extract Audio from Saved TikTok Video&rdquo; below and pick that saved TikTok clip to convert its sound to MP3 cleanly.
                            </p>
                          </div>
                        )}

                        {/* Quick Action Row: Extract from Saved TikTok Video + Upload Audio + Data Export */}
                        <div className="flex flex-wrap items-center gap-2 pt-0.5">
                          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white text-[#141413] text-[11px] font-semibold hover:bg-white/90 cursor-pointer">
                            {isExtractingVideoAudio ? (
                              <>
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                <span>Extracting {extractAudioProgress}%</span>
                              </>
                            ) : (
                              <>
                                <Film className="w-3.5 h-3.5" />
                                <span>Extract Audio from Saved TikTok Video</span>
                              </>
                            )}
                            <input
                              type="file"
                              accept={VIDEO_FILE_ACCEPT}
                              onChange={handleExtractAudioFromVideo}
                              disabled={isExtractingVideoAudio}
                              className="sr-only"
                            />
                          </label>

                          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[11px] font-semibold cursor-pointer">
                            {isUploadingAudio ? (
                              <>
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                <span>Uploading {audioUploadProgress}%</span>
                              </>
                            ) : (
                              <>
                                <Upload className="w-3.5 h-3.5" />
                                <span>Upload MP3/WAV</span>
                              </>
                            )}
                            <input
                              type="file"
                              accept={AUDIO_FILE_ACCEPT}
                              onChange={handleCustomAudioUpload}
                              disabled={isUploadingAudio}
                              className="sr-only"
                            />
                          </label>

                          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[11px] font-semibold cursor-pointer">
                            <FileText className="w-3.5 h-3.5" />
                            <span>Import TikTok Export (.json/.txt)</span>
                            <input
                              type="file"
                              accept=".json,.txt,application/json,text/plain"
                              onChange={handleDataExportFile}
                              className="sr-only"
                            />
                          </label>
                        </div>
                      </div>

                      {/* Parsed TikTok Data Export List */}
                      {showDataExportPanel && exportItems.length > 0 && (
                        <div className="bg-white/5 border border-white/15 rounded-xl p-3 space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold">
                              TikTok Export Links ({exportItems.length})
                            </span>
                            <button
                              type="button"
                              onClick={() => setShowDataExportPanel(false)}
                              className="text-[11px] text-white/60 hover:text-white cursor-pointer"
                            >
                              Hide
                            </button>
                          </div>
                          <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
                            {exportItems.map((item) => {
                              const busy = importingExportUrl === item.url;
                              return (
                                <div
                                  key={item.url}
                                  className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-black/30 border border-white/10 text-[11px]"
                                >
                                  <div className="min-w-0">
                                    <p className="truncate font-medium text-white/90">
                                      {item.kind === 'sound' ? 'Favorite Sound' : 'Favorite Video'}
                                      {item.date ? ` · ${item.date}` : ''}
                                    </p>
                                    <p className="truncate text-[10px] text-white/50">{item.url}</p>
                                  </div>
                                  <button
                                    type="button"
                                    disabled={isImportingTikTokLink}
                                    onClick={() => void handleImportTikTokLink(item.url)}
                                    className="px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-[11px] font-semibold shrink-0 cursor-pointer"
                                  >
                                    {busy ? 'Importing...' : 'Import'}
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Saved My TikTok Favorites Vault */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-white/90">
                            Saved Favorite Sounds
                          </span>
                          <button
                            type="button"
                            onClick={() => void loadFavoriteSounds()}
                            disabled={isLoadingFavorites}
                            className="inline-flex items-center gap-1 text-[11px] text-white/65 hover:text-white cursor-pointer"
                          >
                            <RefreshCw
                              className={`w-3 h-3 ${isLoadingFavorites ? 'animate-spin' : ''}`}
                            />
                            <span>Refresh</span>
                          </button>
                        </div>

                        {isLoadingFavorites ? (
                          <div className="py-6 text-center text-xs text-white/60 flex items-center justify-center gap-2">
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>Loading your saved TikTok favorites...</span>
                          </div>
                        ) : favoriteSounds.length === 0 ? (
                          <div className="rounded-xl border border-dashed border-white/15 p-4 text-center space-y-1">
                            <p className="text-xs font-medium text-white/85">
                              No saved TikTok songs yet
                            </p>
                            <p className="text-[11px] text-white/55">
                              Paste a TikTok video/sound link, extract MP3 audio from a saved TikTok clip, upload MP3/WAV, or star a Boutique track.
                            </p>
                          </div>
                        ) : (
                          favoriteSounds.map((sound) => {
                            const active = selectedMusicUrl === sound.audioUrl;
                            const sourceLabel =
                              sound.sourceType === 'tiktok-link'
                                ? 'TikTok Link'
                                : sound.sourceType === 'tiktok-video'
                                  ? 'Video Audio'
                                  : sound.sourceType === 'preset'
                                    ? 'Boutique'
                                    : 'Uploaded';
                            return (
                              <div
                                key={sound.id}
                                className={`w-full px-3 py-2.5 rounded-xl border flex items-center justify-between gap-2 transition-colors ${
                                  active
                                    ? 'bg-rose-500/15 border-rose-500 text-white'
                                    : 'bg-white/5 border-white/10 text-white/85 hover:bg-white/10'
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() => selectMusicTrack(sound.audioUrl, sound.title)}
                                  className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                                >
                                  <div className="w-8 h-8 rounded-lg bg-rose-500/20 text-rose-300 flex items-center justify-center shrink-0 overflow-hidden">
                                    {sound.coverUrl ? (
                                      <img
                                        src={sound.coverUrl}
                                        alt={sound.title}
                                        referrerPolicy="no-referrer"
                                        className="w-full h-full object-cover"
                                      />
                                    ) : (
                                      <Heart className="w-4 h-4 fill-current" />
                                    )}
                                  </div>
                                  <div className="min-w-0">
                                    <p className="text-xs font-semibold truncate">{sound.title}</p>
                                    <p className="text-[11px] text-white/60 truncate">
                                      {sound.artist} · {sourceLabel}
                                      {sound.durationSec ? ` · ${Math.round(sound.durationSec)}s` : ''}
                                    </p>
                                  </div>
                                </button>

                                <div className="flex items-center gap-1.5 shrink-0">
                                  {active && <Check className="w-4 h-4 text-rose-400" />}
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteFavoriteSound(sound.id)}
                                    aria-label={`Delete ${sound.title} from Favorites`}
                                    className="w-7 h-7 rounded-lg bg-white/5 hover:bg-red-500/20 text-white/60 hover:text-red-300 flex items-center justify-center cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  )}

                  {soundLibraryTab === 'tiktok-account' && (
                    <div className="space-y-3">
                      <div className="bg-white/5 border border-white/10 rounded-xl p-3.5 space-y-2.5">
                        {isLoadingTikTokStatus ? (
                          <div className="flex items-center gap-2 text-xs text-white/70">
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>Checking TikTok account connection...</span>
                          </div>
                        ) : tikTokStatus?.connected && tikTokStatus.profile ? (
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-2.5 min-w-0">
                              {tikTokStatus.profile.avatarUrl ? (
                                <img
                                  src={tikTokStatus.profile.avatarUrl}
                                  alt={tikTokStatus.profile.displayName}
                                  referrerPolicy="no-referrer"
                                  className="w-9 h-9 rounded-full object-cover border border-white/20 shrink-0"
                                />
                              ) : (
                                <div className="w-9 h-9 rounded-full bg-rose-500/20 text-rose-300 flex items-center justify-center shrink-0">
                                  <Music className="w-4 h-4" />
                                </div>
                              )}
                              <div className="min-w-0">
                                <p className="text-xs font-semibold truncate">
                                  {tikTokStatus.profile.displayName}
                                </p>
                                <p className="text-[11px] text-emerald-300">
                                  Connected to TikTok Account
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => void handleDisconnectTikTok()}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-semibold cursor-pointer shrink-0"
                            >
                              <Unlink className="w-3.5 h-3.5" />
                              <span>Disconnect</span>
                            </button>
                          </div>
                        ) : (
                          <div className="space-y-2.5">
                            <div>
                              <p className="text-xs font-semibold">
                                Connect Your TikTok Account
                              </p>
                              <p className="text-[11px] text-white/65 mt-0.5 leading-relaxed">
                                Browse your TikTok account videos and pull sounds into your Reels. (Note: TikTok&rsquo;s public API returns your profile &amp; posted videos; use Link Import or Saved Video Extract in My TikTok Favorites for bookmarked favorite sounds.)
                              </p>
                            </div>

                            {tikTokStatus?.configured ? (
                              <button
                                type="button"
                                onClick={() => void handleConnectTikTok()}
                                disabled={isConnectingTikTok}
                                className="w-full py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                              >
                                {isConnectingTikTok ? (
                                  <>
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                    <span>Opening TikTok Sign-In...</span>
                                  </>
                                ) : (
                                  <>
                                    <Link2 className="w-4 h-4" />
                                    <span>Connect TikTok Account</span>
                                  </>
                                )}
                              </button>
                            ) : (
                              <div className="p-3 rounded-lg bg-black/35 border border-white/10 space-y-2 text-[11px]">
                                <p className="text-amber-200 font-medium">
                                  TikTok App credentials needed for OAuth login
                                </p>
                                <p className="text-white/70 leading-relaxed">
                                  Add <code className="text-white">TIKTOK_CLIENT_KEY</code> and{' '}
                                  <code className="text-white">TIKTOK_CLIENT_SECRET</code> from your TikTok Developer app, and set this Redirect URI:
                                </p>
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="text"
                                    readOnly
                                    value={
                                      tikTokStatus?.redirectUri ||
                                      `${window.location.origin}/api/tiktok/auth/callback`
                                    }
                                    className="flex-1 h-8 px-2 rounded bg-black/50 border border-white/15 text-[10px] text-white/90 font-mono"
                                  />
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleCopyRedirectUri(
                                        tikTokStatus?.redirectUri ||
                                          `${window.location.origin}/api/tiktok/auth/callback`
                                      )
                                    }
                                    className="h-8 px-2.5 rounded bg-white/15 hover:bg-white/25 text-white font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                                  >
                                    <Copy className="w-3 h-3" />
                                    <span>{copiedRedirectUri ? 'Copied' : 'Copy'}</span>
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Videos from Connected TikTok Account */}
                      {tikTokStatus?.connected && (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-white/90">
                              Your TikTok Videos ({tiktokVideos.length})
                            </span>
                            <button
                              type="button"
                              onClick={() => void loadTikTokVideos()}
                              disabled={isLoadingTikTokVideos}
                              className="inline-flex items-center gap-1 text-[11px] text-white/65 hover:text-white cursor-pointer"
                            >
                              <RefreshCw
                                className={`w-3 h-3 ${isLoadingTikTokVideos ? 'animate-spin' : ''}`}
                              />
                              <span>Refresh</span>
                            </button>
                          </div>

                          {isLoadingTikTokVideos ? (
                            <div className="py-5 text-center text-xs text-white/60 flex items-center justify-center gap-2">
                              <Loader2 className="w-4 h-4 animate-spin" />
                              <span>Loading your TikTok videos...</span>
                            </div>
                          ) : tiktokVideos.length === 0 ? (
                            <p className="text-[11px] text-white/55 text-center py-4">
                              No public videos returned on this TikTok account yet.
                            </p>
                          ) : (
                            tiktokVideos.map((vid, idx) => {
                              const vidKey = vid.id || String(idx);
                              const busy = importingVideoId === vidKey;
                              return (
                                <div
                                  key={vidKey}
                                  className="px-3 py-2.5 rounded-xl bg-white/5 border border-white/10 flex items-center justify-between gap-2.5"
                                >
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <div className="w-9 h-9 rounded-lg bg-black/50 overflow-hidden shrink-0 flex items-center justify-center">
                                      {vid.cover_image_url ? (
                                        <img
                                          src={vid.cover_image_url}
                                          alt={vid.title || 'TikTok video'}
                                          referrerPolicy="no-referrer"
                                          className="w-full h-full object-cover"
                                        />
                                      ) : (
                                        <Film className="w-4 h-4 text-white/50" />
                                      )}
                                    </div>
                                    <div className="min-w-0">
                                      <p className="text-xs font-semibold truncate">
                                        {vid.title || vid.video_description || 'TikTok Video'}
                                      </p>
                                      <p className="text-[11px] text-white/55">
                                        {vid.duration ? `${Math.round(vid.duration)}s` : 'TikTok Clip'}
                                      </p>
                                    </div>
                                  </div>

                                  {vid.share_url && (
                                    <button
                                      type="button"
                                      disabled={isImportingTikTokLink || busy}
                                      onClick={async () => {
                                        setImportingVideoId(vidKey);
                                        await handleImportTikTokLink(vid.share_url);
                                        setImportingVideoId(null);
                                      }}
                                      className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-[11px] font-semibold cursor-pointer shrink-0"
                                    >
                                      {busy ? 'Importing...' : 'Use Sound'}
                                    </button>
                                  )}
                                </div>
                              );
                            })
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {soundLibraryTab === 'presets' && (
                    <div className="space-y-2">
                      {audioPresets.map((track) => {
                        const active = selectedMusicUrl === track.url;
                        const isFavorited = favoriteSounds.some((s) => s.audioUrl === track.url);
                        return (
                          <div
                            key={track.id}
                            className={`w-full px-3 py-2.5 rounded-xl border flex items-center justify-between gap-2 transition-colors ${
                              active
                                ? 'bg-rose-500/15 border-rose-500 text-white'
                                : 'bg-white/5 border-white/10 text-white/85 hover:bg-white/10'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => selectMusicTrack(track.url, track.title)}
                              className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                            >
                              <div className="w-8 h-8 rounded-lg bg-rose-500/20 text-rose-300 flex items-center justify-center shrink-0">
                                <Music className="w-4 h-4" />
                              </div>
                              <div className="min-w-0">
                                <p className="text-xs font-semibold truncate">{track.title}</p>
                                <p className="text-[11px] text-white/60 truncate">
                                  {track.artist} · {track.mood} · {track.bpm} BPM
                                </p>
                              </div>
                            </button>

                            <div className="flex items-center gap-1.5 shrink-0">
                              {active && <Check className="w-4 h-4 text-rose-400" />}
                              <button
                                type="button"
                                onClick={() => void handleToggleFavoritePreset(track)}
                                aria-label={
                                  isFavorited
                                    ? `Remove ${track.title} from Favorites`
                                    : `Save ${track.title} to Favorites`
                                }
                                className={`w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer ${
                                  isFavorited
                                    ? 'bg-amber-400/20 text-amber-300'
                                    : 'bg-white/5 hover:bg-white/15 text-white/60 hover:text-amber-200'
                                }`}
                              >
                                <Star
                                  className={`w-3.5 h-3.5 ${isFavorited ? 'fill-current' : ''}`}
                                />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'trim' && (
                <div className="space-y-5">
                  <div className="bg-white/5 border border-white/10 rounded-xl p-3.5 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold flex items-center gap-1.5">
                        <Scissors className="w-3.5 h-3.5 text-rose-400" />
                        <span>Trim Clip Length</span>
                      </span>
                      <span className="text-[11px] font-semibold text-rose-300 tabular-nums">
                        {formatTimeShort(trimEnd - trimStart)} selected
                      </span>
                    </div>

                    <div>
                      <div className="flex justify-between text-[11px] text-white/75 mb-1">
                        <span>Start Time</span>
                        <span className="tabular-nums">{formatTimeShort(trimStart)}</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={Math.max(0, trimEnd - 0.5)}
                        step={0.1}
                        value={trimStart}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          setTrimStart(val);
                          if (videoRef.current) videoRef.current.currentTime = val;
                        }}
                        className="w-full accent-rose-500 cursor-pointer"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-[11px] text-white/75 mb-1">
                        <span>End Time</span>
                        <span className="tabular-nums">{formatTimeShort(trimEnd)}</span>
                      </div>
                      <input
                        type="range"
                        min={Math.min(duration, trimStart + 0.5)}
                        max={duration}
                        step={0.1}
                        value={trimEnd}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          setTrimEnd(val);
                          if (videoRef.current) {
                            videoRef.current.currentTime = Math.max(trimStart, val - 1.5);
                          }
                        }}
                        className="w-full accent-rose-500 cursor-pointer"
                      />
                    </div>

                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          setTrimStart(Math.min(currentTime, Math.max(0, trimEnd - 0.5)))
                        }
                        className="px-2.5 py-1 rounded-md bg-white/10 hover:bg-white/20 text-[11px] font-medium cursor-pointer"
                      >
                        Set Start to Playhead
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setTrimEnd(Math.max(trimStart + 0.5, Math.min(duration, currentTime)))
                        }
                        className="px-2.5 py-1 rounded-md bg-white/10 hover:bg-white/20 text-[11px] font-medium cursor-pointer"
                      >
                        Set End to Playhead
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setTrimStart(0);
                          setTrimEnd(duration);
                        }}
                        className="px-2.5 py-1 rounded-md bg-white/10 hover:bg-white/20 text-[11px] font-medium cursor-pointer"
                      >
                        Full Video
                      </button>
                    </div>
                  </div>

                  <div className="bg-white/5 border border-white/10 rounded-xl p-3.5 space-y-3">
                    <span className="text-xs font-semibold flex items-center gap-1.5">
                      <Gauge className="w-3.5 h-3.5 text-rose-400" />
                      <span>Playback Speed</span>
                    </span>
                    <div className="grid grid-cols-6 gap-1.5">
                      {SPEED_OPTIONS.map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => setSpeed(opt)}
                          className={`py-2 rounded-lg text-xs font-semibold tabular-nums cursor-pointer transition-colors ${
                            speed === opt
                              ? 'bg-rose-600 text-white'
                              : 'bg-white/10 text-white/80 hover:bg-white/20'
                          }`}
                        >
                          {opt}x
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'filters' && (
                <div className="space-y-4">
                  <div>
                    <p className="text-xs font-semibold mb-2.5">TikTok Look Presets</p>
                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                      {FILTER_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => setFilterPreset(preset.id)}
                          className={`p-2 rounded-xl border text-center cursor-pointer transition-all ${
                            filterPreset === preset.id
                              ? 'border-rose-500 bg-rose-500/15'
                              : 'border-white/10 bg-white/5 hover:bg-white/10'
                          }`}
                        >
                          <div
                            className={`h-8 rounded-lg bg-gradient-to-br ${preset.swatch} mb-1.5`}
                          />
                          <p className="text-[11px] font-medium truncate">{preset.label}</p>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="bg-white/5 border border-white/10 rounded-xl p-3.5 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold">Color Adjustments</span>
                      <button
                        type="button"
                        onClick={() => {
                          setBrightness(0);
                          setContrast(1);
                          setSaturation(1);
                        }}
                        className="text-[11px] text-rose-300 hover:underline cursor-pointer"
                      >
                        Reset
                      </button>
                    </div>

                    <div>
                      <div className="flex justify-between text-[11px] text-white/75 mb-1">
                        <span>Brightness</span>
                        <span className="tabular-nums">{Math.round(brightness * 100)}</span>
                      </div>
                      <input
                        type="range"
                        min={-0.3}
                        max={0.3}
                        step={0.02}
                        value={brightness}
                        onChange={(e) => setBrightness(Number(e.target.value))}
                        className="w-full accent-rose-500 cursor-pointer"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-[11px] text-white/75 mb-1">
                        <span>Contrast</span>
                        <span className="tabular-nums">{Math.round(contrast * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0.7}
                        max={1.5}
                        step={0.02}
                        value={contrast}
                        onChange={(e) => setContrast(Number(e.target.value))}
                        className="w-full accent-rose-500 cursor-pointer"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-[11px] text-white/75 mb-1">
                        <span>Saturation</span>
                        <span className="tabular-nums">{Math.round(saturation * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={2}
                        step={0.05}
                        value={saturation}
                        onChange={(e) => setSaturation(Number(e.target.value))}
                        className="w-full accent-rose-500 cursor-pointer"
                      />
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'text' && (
                <div className="space-y-4">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={draftOverlayText}
                      maxLength={120}
                      onChange={(e) => setDraftOverlayText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addOverlay(draftOverlayText);
                        }
                      }}
                      placeholder="Add text on video (drag on preview to move)..."
                      className="flex-1 h-9 px-3 rounded-lg bg-white/10 border border-white/15 text-xs text-white placeholder:text-white/45 focus:outline-none focus:border-rose-400"
                    />
                    <button
                      type="button"
                      onClick={() => addOverlay(draftOverlayText)}
                      className="px-3.5 h-9 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add</span>
                    </button>
                  </div>

                  <div>
                    <p className="text-[11px] font-medium text-white/65 mb-1.5">
                      Quick Fashion Badges (Tap to add &amp; drag on video)
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {QUICK_STICKERS.map((sticker) => (
                        <button
                          key={sticker}
                          type="button"
                          onClick={() => addOverlay(sticker)}
                          className="px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 text-[11px] font-semibold cursor-pointer"
                        >
                          + {sticker}
                        </button>
                      ))}
                    </div>
                  </div>

                  {selectedOverlay && (
                    <div className="bg-white/5 border border-rose-500/40 rounded-xl p-3.5 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold">Edit Selected Text</span>
                        <button
                          type="button"
                          onClick={() => {
                            setTextOverlays((prev) =>
                              prev.filter((o) => o.id !== selectedOverlay.id)
                            );
                            setSelectedOverlayId(null);
                          }}
                          className="inline-flex items-center gap-1 text-[11px] text-red-400 hover:text-red-300 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Remove</span>
                        </button>
                      </div>

                      <input
                        type="text"
                        value={selectedOverlay.text}
                        maxLength={120}
                        onChange={(e) => updateSelectedOverlay({ text: e.target.value })}
                        className="w-full h-9 px-3 rounded-lg bg-black/40 border border-white/15 text-xs text-white focus:outline-none"
                      />

                      <div className="grid grid-cols-4 gap-1.5">
                        {(
                          [
                            ['classic', 'Classic'],
                            ['pill', 'Pill Tag'],
                            ['gold', 'Luxury'],
                            ['box', 'Label Box'],
                          ] as const
                        ).map(([styleId, label]) => (
                          <button
                            key={styleId}
                            type="button"
                            onClick={() => updateSelectedOverlay({ style: styleId })}
                            className={`py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer ${
                              selectedOverlay.style === styleId
                                ? 'bg-rose-600 text-white'
                                : 'bg-white/10 text-white/75'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          {TEXT_COLORS.map((hex) => (
                            <button
                              key={hex}
                              type="button"
                              aria-label={`Text color ${hex}`}
                              onClick={() => updateSelectedOverlay({ color: hex })}
                              style={{ backgroundColor: hex }}
                              className={`w-6 h-6 rounded-full border-2 cursor-pointer ${
                                selectedOverlay.color === hex
                                  ? 'border-rose-500 scale-110'
                                  : 'border-white/30'
                              }`}
                            />
                          ))}
                        </div>

                        <div className="flex items-center gap-1">
                          {(['sm', 'md', 'lg'] as const).map((sz) => (
                            <button
                              key={sz}
                              type="button"
                              onClick={() => updateSelectedOverlay({ size: sz })}
                              className={`px-2 py-1 rounded text-[11px] font-semibold uppercase cursor-pointer ${
                                selectedOverlay.size === sz
                                  ? 'bg-white text-black'
                                  : 'bg-white/10 text-white/80'
                              }`}
                            >
                              {sz}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3 text-[11px] text-white/75">
                        <div>
                          <div className="flex justify-between mb-1">
                            <span>Show From</span>
                            <span className="tabular-nums">{selectedOverlay.startSec.toFixed(1)}s</span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={Math.max(0, selectedOverlay.endSec - 0.2)}
                            step={0.1}
                            value={selectedOverlay.startSec}
                            onChange={(e) =>
                              updateSelectedOverlay({ startSec: Number(e.target.value) })
                            }
                            className="w-full accent-rose-500 cursor-pointer"
                          />
                        </div>
                        <div>
                          <div className="flex justify-between mb-1">
                            <span>Hide At</span>
                            <span className="tabular-nums">{selectedOverlay.endSec.toFixed(1)}s</span>
                          </div>
                          <input
                            type="range"
                            min={Math.min(outputDurationSec, selectedOverlay.startSec + 0.2)}
                            max={outputDurationSec}
                            step={0.1}
                            value={selectedOverlay.endSec}
                            onChange={(e) =>
                              updateSelectedOverlay({ endSec: Number(e.target.value) })
                            }
                            className="w-full accent-rose-500 cursor-pointer"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {textOverlays.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-[11px] text-white/60">
                        Active Overlays ({textOverlays.length}) — click to edit or drag on video
                      </p>
                      {textOverlays.map((ov) => (
                        <button
                          key={ov.id}
                          type="button"
                          onClick={() => setSelectedOverlayId(ov.id)}
                          className={`w-full text-left px-3 py-2 rounded-lg text-xs flex items-center justify-between cursor-pointer ${
                            ov.id === selectedOverlayId
                              ? 'bg-rose-500/20 border border-rose-500/50'
                              : 'bg-white/5 hover:bg-white/10'
                          }`}
                        >
                          <span className="truncate font-medium">{ov.text}</span>
                          <span className="text-[10px] text-white/60 tabular-nums shrink-0 ml-2">
                            {ov.startSec.toFixed(1)}s–{ov.endSec.toFixed(1)}s
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'frame' && (
                <div className="space-y-4">
                  <div>
                    <p className="text-xs font-semibold mb-2">Aspect Ratio / Crop Frame</p>
                    <div className="grid grid-cols-5 gap-1.5">
                      {(
                        [
                          ['original', 'Original'],
                          ['9:16', '9:16 Reel'],
                          ['4:5', '4:5 Post'],
                          ['1:1', '1:1 Square'],
                          ['16:9', '16:9 Wide'],
                        ] as const
                      ).map(([ratioId, label]) => (
                        <button
                          key={ratioId}
                          type="button"
                          onClick={() => setAspectRatio(ratioId)}
                          className={`py-2 px-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                            aspectRatio === ratioId
                              ? 'bg-rose-600 text-white'
                              : 'bg-white/10 text-white/80 hover:bg-white/20'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="bg-white/5 border border-white/10 rounded-xl p-3.5 space-y-3">
                    <p className="text-xs font-semibold">Rotate &amp; Mirror</p>
                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setRotateDeg((prev) => ((prev + 90) % 360) as 0 | 90 | 180 | 270)
                        }
                        className="py-2.5 px-3 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <RotateCw className="w-3.5 h-3.5" />
                        <span>Rotate ({rotateDeg}°)</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setFlipH((prev) => !prev)}
                        className={`py-2.5 px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                          flipH ? 'bg-rose-600 text-white' : 'bg-white/10 text-white/85 hover:bg-white/20'
                        }`}
                      >
                        <FlipHorizontal className="w-3.5 h-3.5" />
                        <span>Flip H</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setFlipV((prev) => !prev)}
                        className={`py-2.5 px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                          flipV ? 'bg-rose-600 text-white' : 'bg-white/10 text-white/85 hover:bg-white/20'
                        }`}
                      >
                        <FlipVertical className="w-3.5 h-3.5" />
                        <span>Flip V</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
