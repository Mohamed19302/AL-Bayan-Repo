import {
  BookOpen,
  Bookmark,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Copy,
  Eye,
  EyeOff,
  FileText,
  Headphones,
  Image as ImageIcon,
  Layers,
  Maximize2,
  Minimize2,
  Play,
  X,
} from 'lucide-react';
import {Fragment, useEffect, useMemo, useRef, useState} from 'react';
import type {
  AppSettings,
  AyahRaw,
  BookmarkItem,
  CuratedTafsirEntry,
  HighlightColor,
  HighlightItem,
  NoteItem,
  QuranMetadata,
  QuranUthmaniDataset,
  QuranWord,
  SurahMeta,
  SurahWordsMap,
  TranslationDataset,
  UILanguage,
  VerseTafsirPassage,
} from '../types/quran';
import {SAJDAH_VERSE_KEYS, stripLeadingBismillah, toArabicDigits} from '../lib/arabic';
import {buildArabicWordExplanation} from '../lib/arabicWordExplainer';
import {UI_COPY} from '../lib/i18n';
import {decodeWordMorphology} from '../lib/morphology';
import {getOfflineTafsirVerse, saveOfflineTafsirVerse} from '../lib/offlineDb';
import {generateVerseShareCardPng} from '../lib/shareCard';

interface MushafReaderProps {
  settings: AppSettings;
  wordExplainLang: UILanguage;
  uthmani: QuranUthmaniDataset;
  metadata: QuranMetadata;
  currentSurahId: number;
  currentPage: number;
  selectedAyahKey: string | null;
  selectedWordId: string | null;
  activeAudioVerseKey: string | null;
  activeAudioWordId: string | null;
  isAudioPlaying?: boolean;
  surahWordsCache: Record<number, SurahWordsMap>;
  primaryTranslationData: TranslationDataset | null;
  comparisonTranslationData: TranslationDataset | null;
  arabicMuyassarData: TranslationDataset | null;
  englishTranslationData?: TranslationDataset | null;
  curatedAr: Record<string, CuratedTafsirEntry>;
  rootMeaningsAr: Record<string, string>;
  bookmarks: BookmarkItem[];
  highlights: HighlightItem[];
  notes: NoteItem[];
  memorizedVerses: Record<string, string>;
  memorizationMode: boolean;
  onToggleMemorizationMode: () => void;
  onToggleMemorizedVerse: (verseKey: string) => void;
  onSelectWord: (word: QuranWord, ayah: AyahRaw, surah: SurahMeta) => void;
  onSelectAyah?: (verseKey: string) => void;
  onChangePage: (page: number) => void;
  onChangeSurah: (surahId: number, ayahNum?: number) => void;
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
  onToggleBookmark: (ayah: AyahRaw, surahId: number) => void;
  onSetHighlight: (verseKey: string, color: HighlightColor | null) => void;
  onSaveNote: (verseKey: string, text: string) => void;
  onPlayFromVerse: (surahId: number, ayahNum: number) => void;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
  audioBarVisible?: boolean;
  onToggleAudioBar?: () => void;
}

const HIGHLIGHT_BG: Record<HighlightColor, string> = {
  gold: 'bg-amber-200/45 dark:bg-amber-900/35',
  emerald: 'bg-emerald-200/45 dark:bg-emerald-900/35',
  sky: 'bg-sky-200/45 dark:bg-sky-900/35',
  rose: 'bg-rose-200/45 dark:bg-rose-900/35',
};

type SideTafsirSource = 'local_muyassar' | 169;

const SIDE_TAFSIR_OPTIONS: Array<{id: SideTafsirSource; ar: string; en: string; dir: 'rtl' | 'ltr'}> = [
  {id: 'local_muyassar', ar: 'التفسير الميسر', en: 'Tafsir al-Muyassar (Arabic)', dir: 'rtl'},
  {id: 169, ar: 'التفسير الإنجليزي', en: 'English Tafsir', dir: 'ltr'},
];

export function MushafReader({
  settings,
  wordExplainLang,
  uthmani,
  metadata,
  currentSurahId,
  currentPage,
  selectedAyahKey,
  selectedWordId,
  activeAudioVerseKey,
  activeAudioWordId,
  isAudioPlaying = false,
  surahWordsCache,
  primaryTranslationData,
  comparisonTranslationData,
  arabicMuyassarData,
  englishTranslationData,
  curatedAr,
  rootMeaningsAr,
  bookmarks,
  highlights,
  notes,
  memorizedVerses,
  memorizationMode,
  onToggleMemorizationMode,
  onToggleMemorizedVerse,
  onSelectWord,
  onSelectAyah,
  onChangePage,
  onChangeSurah,
  onUpdateSettings,
  onToggleBookmark,
  onSetHighlight,
  onSaveNote,
  onPlayFromVerse,
  isFullscreen: controlledFullscreen,
  onToggleFullscreen,
  audioBarVisible = true,
  onToggleAudioBar,
}: MushafReaderProps) {
  const [internalFullscreen, setInternalFullscreen] = useState(false);
  const [hoverPreview, setHoverPreview] = useState<{word: QuranWord; surahNameAr: string; x: number; y: number} | null>(null);
  const [actionVerseKey, setActionVerseKey] = useState<string | null>(null);
  const [clickedWordByVerse, setClickedWordByVerse] = useState<Record<string, QuranWord>>({});
  const [explainOpenVerseKey, setExplainOpenVerseKey] = useState<string | null>(null);
  const [explainLangTab, setExplainLangTab] = useState<'muyassar' | 'english'>(
    settings.language === 'ar' ? 'muyassar' : 'english',
  );
  const [noteDraft, setNoteDraft] = useState('');
  const [editingNoteKey, setEditingNoteKey] = useState<string | null>(null);
  const [revealedKeys, setRevealedKeys] = useState<Record<string, boolean>>({});
  const [copiedBanner, setCopiedBanner] = useState<string | null>(null);
  const [sideTafsirSource, setSideTafsirSource] = useState<SideTafsirSource>(
    settings.language === 'ar' ? 'local_muyassar' : 169,
  );
  const [focusedSideVerseKey, setFocusedSideVerseKey] = useState<string | null>(null);
  const [sideTafsirPassages, setSideTafsirPassages] = useState<Record<string, Record<number, VerseTafsirPassage>>>({});
  const [sideTafsirLoading, setSideTafsirLoading] = useState(false);
  const readerContainerRef = useRef<HTMLDivElement | null>(null);
  const tafsirScrollRef = useRef<HTMLDivElement | null>(null);
  const prevAudioVerseKeyRef = useRef<string | null>(null);
  const isFullscreen = controlledFullscreen ?? internalFullscreen;

  const isAr = settings.language === 'ar';
  const t = UI_COPY[settings.language];

  const fontClass =
    settings.arabicFont === 'scheherazade'
      ? 'font-quran-scheherazade'
      : settings.arabicFont === 'naskh'
        ? 'font-quran-naskh'
        : 'font-quran-amiri';

  const surahMap = useMemo(() => {
    const m = new Map<number, SurahMeta>();
    for (const s of metadata.surahs) m.set(s.id, s);
    return m;
  }, [metadata]);

  const bookmarkSet = useMemo(() => new Set(bookmarks.map((b) => b.verseKey)), [bookmarks]);
  const highlightMap = useMemo(() => new Map(highlights.map((h) => [h.verseKey, h.color])), [highlights]);
  const noteMap = useMemo(() => new Map(notes.map((n) => [n.verseKey, n.text])), [notes]);

  // Build visible groups (by Surah slice for current Mushaf page OR full current Surah)
  const visibleSections = useMemo(() => {
    const sections: Array<{surah: SurahMeta; ayahs: AyahRaw[]}> = [];
    if (settings.readerLayout === 'mushaf' || settings.readerLayout === 'tafsir_side') {
      for (const s of uthmani.surahs) {
        const matched = s.ayahs.filter((a) => a.p === currentPage);
        if (matched.length > 0) {
          const meta = surahMap.get(s.id);
          if (meta) sections.push({surah: meta, ayahs: matched});
        }
      }
    } else {
      const s = uthmani.surahs.find((item) => item.id === currentSurahId);
      const meta = surahMap.get(currentSurahId);
      if (s && meta) {
        sections.push({surah: meta, ayahs: s.ayahs});
      }
    }
    return sections;
  }, [uthmani, currentPage, currentSurahId, settings.readerLayout, surahMap]);

  // Flat ordered list of visible words for keyboard arrow traversal
  const orderedWords = useMemo(() => {
    const list: Array<{word: QuranWord; ayah: AyahRaw; surah: SurahMeta}> = [];
    for (const sec of visibleSections) {
      const wordsMap = surahWordsCache[sec.surah.id];
      for (const ayah of sec.ayahs) {
        const ws = wordsMap?.[ayah.k] || [];
        for (const w of ws) {
          list.push({word: w, ayah, surah: sec.surah});
        }
      }
    }
    return list;
  }, [visibleSections, surahWordsCache]);

  // Keyboard navigation across words
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (!selectedWordId || orderedWords.length === 0) return;

      const idx = orderedWords.findIndex((item) => item.word.id === selectedWordId);
      if (idx === -1) return;

      if (e.key === 'ArrowLeft') {
        // In RTL Arabic reading flow, ArrowLeft moves forward to next word
        const nextIdx = Math.min(orderedWords.length - 1, idx + 1);
        const target = orderedWords[nextIdx];
        if (target) {
          e.preventDefault();
          onSelectWord(target.word, target.ayah, target.surah);
        }
      } else if (e.key === 'ArrowRight') {
        const prevIdx = Math.max(0, idx - 1);
        const target = orderedWords[prevIdx];
        if (target) {
          e.preventDefault();
          onSelectWord(target.word, target.ayah, target.surah);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [orderedWords, selectedWordId, onSelectWord]);

  // Auto-scroll active audio verse smoothly (including right after an automatic page flip)
  useEffect(() => {
    const verseChanged = prevAudioVerseKeyRef.current !== activeAudioVerseKey;
    prevAudioVerseKeyRef.current = activeAudioVerseKey;
    if (!settings.autoScrollAudio || !activeAudioVerseKey) return;
    if (!verseChanged && !isAudioPlaying) return;

    const el = document.querySelector(`[data-ayah-key="${activeAudioVerseKey}"]`);
    if (el) {
      el.scrollIntoView({behavior: settings.reduceMotion ? 'auto' : 'smooth', block: 'center'});
    }
  }, [activeAudioVerseKey, currentPage, isAudioPlaying, settings.readerLayout, settings.autoScrollAudio, settings.reduceMotion]);

  // Load classical verse tafsir passages for Side Tafsir mode when a classical book is selected
  useEffect(() => {
    if (settings.readerLayout !== 'tafsir_side' || typeof sideTafsirSource !== 'number') {
      setSideTafsirLoading(false);
      return;
    }

    const sourceId = sideTafsirSource;
    const verseKeys = visibleSections.flatMap((sec) => sec.ayahs.map((a) => a.k));
    if (verseKeys.length === 0) return;

    let cancelled = false;
    setSideTafsirLoading(true);

    (async () => {
      const missingFromNetwork: string[] = [];
      const loadedBatch: Record<string, Record<number, VerseTafsirPassage>> = {};

      await Promise.all(
        verseKeys.map(async (vk) => {
          const existingInState = sideTafsirPassages[vk]?.[sourceId];
          if (existingInState) return;
          const offline = await getOfflineTafsirVerse(vk).catch(() => null);
          if (offline?.[sourceId]) {
            loadedBatch[vk] = {
              ...(sideTafsirPassages[vk] || {}),
              ...(offline as Record<number, VerseTafsirPassage>),
            };
          } else {
            missingFromNetwork.push(vk);
          }
        }),
      );

      if (!cancelled && Object.keys(loadedBatch).length > 0) {
        setSideTafsirPassages((prev) => ({...prev, ...loadedBatch}));
      }

      if (missingFromNetwork.length > 0 && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
        const CONCURRENCY = 4;
        for (let i = 0; i < missingFromNetwork.length; i += CONCURRENCY) {
          if (cancelled) break;
          const chunk = missingFromNetwork.slice(i, i + CONCURRENCY);
          await Promise.all(
            chunk.map(async (vk) => {
              try {
                const res = await fetch(`/api/tafsir/verse?verseKey=${encodeURIComponent(vk)}&sources=${sourceId}`);
                if (!res.ok) return;
                const data = (await res.json()) as {tafsirs?: Record<number, VerseTafsirPassage>};
                if (!data.tafsirs || cancelled) return;
                const offlinePrev = (await getOfflineTafsirVerse(vk).catch(() => null)) || {};
                const merged = {...offlinePrev, ...data.tafsirs};
                saveOfflineTafsirVerse(vk, merged).catch(() => undefined);
                setSideTafsirPassages((prev) => ({
                  ...prev,
                  [vk]: {...(prev[vk] || {}), ...(merged as Record<number, VerseTafsirPassage>)},
                }));
              } catch {
                // Offline fallback handled cleanly by UI
              }
            }),
          );
        }
      }

      if (!cancelled) {
        setSideTafsirLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.readerLayout, sideTafsirSource, visibleSections]);

  // Keep the Side Tafsir scrollable column synced with the currently reciting or selected Ayah
  useEffect(() => {
    if (settings.readerLayout !== 'tafsir_side') return;
    const targetKey = (settings.autoScrollAudio && activeAudioVerseKey) || focusedSideVerseKey || selectedAyahKey;
    if (!targetKey) return;
    const container = tafsirScrollRef.current;
    if (!container) return;

    const card = container.querySelector<HTMLElement>(`[data-tafsir-ayah-key="${targetKey}"]`);
    if (!card) return;

    const containerRect = container.getBoundingClientRect();
    const cardRect = card.getBoundingClientRect();
    const targetTop =
      container.scrollTop + (cardRect.top - containerRect.top) - container.clientHeight / 2 + cardRect.height / 2;

    container.scrollTo({
      top: Math.max(0, targetTop),
      behavior: settings.reduceMotion ? 'auto' : 'smooth',
    });
  }, [
    settings.readerLayout,
    settings.autoScrollAudio,
    settings.reduceMotion,
    activeAudioVerseKey,
    focusedSideVerseKey,
    selectedAyahKey,
    currentPage,
  ]);

  const toggleFullscreen = () => {
    if (onToggleFullscreen) {
      onToggleFullscreen();
      return;
    }
    if (!document.fullscreenElement && !internalFullscreen) {
      readerContainerRef.current?.requestFullscreen().catch(() => {
        setInternalFullscreen(true);
      });
    } else if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => undefined);
      setInternalFullscreen(false);
    } else {
      setInternalFullscreen(false);
    }
  };

  useEffect(() => {
    if (onToggleFullscreen) return;
    const onFsChange = () => setInternalFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, [onToggleFullscreen]);

  const showToast = (msg: string) => {
    setCopiedBanner(msg);
    window.setTimeout(() => setCopiedBanner(null), 2200);
  };

  const handleCopyVerse = async (ayah: AyahRaw, surah: SurahMeta, withTranslation: boolean) => {
    const arText = stripLeadingBismillah(surah.id, ayah.n, ayah.t);
    const transText = primaryTranslationData?.verses[ayah.k] || '';
    const text = withTranslation && transText ? `${arText} (${ayah.k})\n\n${transText}` : `${arText} ﴿${toArabicDigits(ayah.n)}﴾ [${surah.nameArabic}: ${ayah.n}]`;
    await navigator.clipboard.writeText(text).catch(() => undefined);
    showToast(t.copied);
    setActionVerseKey(null);
  };

  const handleDownloadShareCard = async (ayah: AyahRaw, surah: SurahMeta) => {
    const blob = await generateVerseShareCardPng({
      arabicText: stripLeadingBismillah(surah.id, ayah.n, ayah.t),
      translationText: primaryTranslationData?.verses[ayah.k],
      surahName: isAr ? `سورة ${surah.nameArabic}` : `Surah ${surah.nameSimple}`,
      verseRef: ayah.k,
      isRtl: primaryTranslationData?.language === 'ar',
    });
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `al-bayan-${surah.id}-${ayah.n}.png`;
    a.click();
    URL.revokeObjectURL(url);
    setActionVerseKey(null);
  };

  const loadEnglishTafsirForVerse = async (verseKey: string) => {
    if (sideTafsirPassages[verseKey]?.[169]) return;
    const offline = await getOfflineTafsirVerse(verseKey).catch(() => null);
    if (offline?.[169]) {
      setSideTafsirPassages((prev) => ({
        ...prev,
        [verseKey]: {...(prev[verseKey] || {}), ...(offline as Record<number, VerseTafsirPassage>)},
      }));
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    try {
      const res = await fetch(`/api/tafsir/verse?verseKey=${encodeURIComponent(verseKey)}&sources=169`);
      if (!res.ok) return;
      const data = (await res.json()) as {tafsirs?: Record<number, VerseTafsirPassage>};
      if (!data.tafsirs) return;
      const merged = {...(offline || {}), ...data.tafsirs};
      saveOfflineTafsirVerse(verseKey, merged).catch(() => undefined);
      setSideTafsirPassages((prev) => ({
        ...prev,
        [verseKey]: {...(prev[verseKey] || {}), ...(merged as Record<number, VerseTafsirPassage>)},
      }));
    } catch {
      // Fallback handled cleanly
    }
  };

  const handleAyahTap = (ayah: AyahRaw, _surah: SurahMeta, word?: QuranWord) => {
    setFocusedSideVerseKey(ayah.k);
    onSelectAyah?.(ayah.k);
    if (word) {
      setClickedWordByVerse((prev) => ({...prev, [ayah.k]: word}));
      setActionVerseKey(ayah.k);
      if (explainOpenVerseKey && explainOpenVerseKey !== ayah.k) {
        setExplainOpenVerseKey(null);
      }
    } else {
      setActionVerseKey((prev) => (prev === ayah.k ? null : ayah.k));
      if (explainOpenVerseKey && explainOpenVerseKey !== ayah.k) {
        setExplainOpenVerseKey(null);
      }
    }
  };

  const renderInteractiveWords = (ayah: AyahRaw, surah: SurahMeta) => {
    const words = surahWordsCache[surah.id]?.[ayah.k];
    const isHidden = memorizationMode && !revealedKeys[ayah.k];

    if (isHidden) {
      return (
        <button
          type="button"
          onClick={() => setRevealedKeys((prev) => ({...prev, [ayah.k]: true}))}
          className="inline-flex items-center gap-2 rounded-lg border border-dashed border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-3 py-1 text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          <Eye className="h-4 w-4" />
          <span>{t.revealVerse}</span>
        </button>
      );
    }

    if (!words || words.length === 0) {
      return (
        <span
          role="button"
          tabIndex={0}
          onClick={(e) => {
            e.stopPropagation();
            handleAyahTap(ayah, surah);
          }}
          className="cursor-pointer"
        >
          {stripLeadingBismillah(surah.id, ayah.n, ayah.t)}
        </span>
      );
    }

    return words.map((word, index) => {
      const isSelected = settings.enableWordTafsir && selectedWordId === word.id;
      const isClickedInMenu = actionVerseKey === ayah.k && clickedWordByVerse[ayah.k]?.id === word.id;
      const isAudioWord = activeAudioWordId === word.id;
      return (
        <Fragment key={word.id}>
          <span
            role="button"
            tabIndex={0}
            data-word-id={word.id}
            onClick={(e) => {
              e.stopPropagation();
              handleAyahTap(ayah, surah, word);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleAyahTap(ayah, surah, word);
              }
            }}
            onMouseEnter={(e) => {
              if (!settings.enableWordTafsir || !settings.hoverPreviewWords) return;
              const rect = e.currentTarget.getBoundingClientRect();
              setHoverPreview({word, surahNameAr: surah.nameArabic, x: rect.left + rect.width / 2, y: rect.top});
            }}
            onMouseLeave={() => setHoverPreview(null)}
            className={`mushaf-word ${isSelected || isClickedInMenu ? 'mushaf-word-selected' : ''} ${
              isAudioWord && !isSelected ? 'mushaf-word-audio-active' : ''
            }`}
          >
            {word.ar}
          </span>
          {index < words.length - 1 ? ' ' : null}
        </Fragment>
      );
    });
  };

  const renderVerseActionsMenu = (ayah: AyahRaw, surah: SurahMeta) => {
    const isOpen = actionVerseKey === ayah.k;
    const isBookmarked = bookmarkSet.has(ayah.k);
    const currentHl = highlightMap.get(ayah.k);
    const existingNote = noteMap.get(ayah.k);

    if (!isOpen) return null;

    const tappedWord = clickedWordByVerse[ayah.k] || surahWordsCache[surah.id]?.[ayah.k]?.[0];
    const isExplainOpen = explainOpenVerseKey === ayah.k;
    const muyassarText = arabicMuyassarData?.verses[ayah.k] || '';
    const englishTafsirPassage = sideTafsirPassages[ayah.k]?.[169]?.text
      ?.replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const englishTafsirText =
      englishTafsirPassage ||
      englishTranslationData?.verses[ayah.k] ||
      (comparisonTranslationData?.language === 'en' ? comparisonTranslationData.verses[ayah.k] : '') ||
      (primaryTranslationData?.language === 'en' ? primaryTranslationData.verses[ayah.k] : '');

    return (
      <div
        className="mt-2.5 mb-3.5 rounded-2xl border border-[var(--accent-primary)]/30 bg-[var(--surface-elevated)] p-3.5 text-xs shadow-lg"
        dir={isAr ? 'rtl' : 'ltr'}
      >
        {/* Header with Ayah & optional tapped word */}
        <div className="mb-2.5 flex items-center justify-between gap-2 border-b border-[var(--border-subtle)]/80 pb-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-[var(--accent-primary)]">
              {isAr
                ? `سورة ${surah.nameArabic} · آية ${toArabicDigits(ayah.n)}`
                : `Surah ${surah.nameSimple} · Ayah ${ayah.n}`}
            </span>
            {settings.enableWordTafsir && tappedWord && (
              <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-card)] px-2 py-0.5 font-quran-amiri text-base leading-[1.9] text-[var(--text-primary)]">
                {tappedWord.ar}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => setActionVerseKey(null)}
            aria-label={t.close}
            className="rounded-lg p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-card)] hover:text-[var(--text-primary)]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Primary 3 Choices: Hear it / Explain / Word Tafsir (when enabled) */}
        <div className="mb-2.5 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              onPlayFromVerse(surah.id, ayah.n);
              setActionVerseKey(null);
            }}
            className="flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3 py-2 font-medium text-white shadow-2xs hover:opacity-95"
          >
            <Play className="h-3.5 w-3.5" />
            <span>{t.hearAyah}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const nextOpen = isExplainOpen ? null : ayah.k;
              setExplainOpenVerseKey(nextOpen);
              if (nextOpen) {
                loadEnglishTafsirForVerse(ayah.k);
              }
            }}
            className={`flex items-center gap-1.5 rounded-lg border px-3 py-2 font-medium transition ${
              isExplainOpen
                ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                : 'border-[var(--border-subtle)] bg-[var(--surface-card)] text-[var(--text-primary)] hover:bg-[var(--surface-page)]'
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" />
            <span>{t.explainAyah}</span>
          </button>

          {settings.enableWordTafsir && tappedWord && (
            <button
              type="button"
              onClick={() => {
                onSelectWord(tappedWord, ayah, surah);
                setActionVerseKey(null);
              }}
              className="flex items-center gap-1.5 rounded-lg border border-[var(--accent-gold)]/55 bg-[var(--accent-gold)]/10 px-3 py-2 font-medium text-[var(--text-primary)] hover:bg-[var(--accent-gold)]/20"
            >
              <Layers className="h-3.5 w-3.5 text-[var(--accent-gold)]" />
              <span>{t.wordTafsirBtn}</span>
            </button>
          )}
        </div>

        {/* Inline Ayah Tafsir Explanation (Al-Muyassar & English Tafsir only) */}
        {isExplainOpen && (
          <div className="mb-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)]/70 pb-2">
              <div className="flex rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-page)] p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setExplainLangTab('muyassar')}
                  className={`rounded-md px-2.5 py-1 transition ${
                    explainLangTab === 'muyassar'
                      ? 'bg-[var(--accent-primary)] font-medium text-white'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {isAr ? 'التفسير الميسر' : 'Tafsir al-Muyassar'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExplainLangTab('english');
                    loadEnglishTafsirForVerse(ayah.k);
                  }}
                  className={`rounded-md px-2.5 py-1 transition ${
                    explainLangTab === 'english'
                      ? 'bg-[var(--accent-primary)] font-medium text-white'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {isAr ? 'التفسير الإنجليزي' : 'English Tafsir'}
                </button>
              </div>
            </div>
            <p
              dir={explainLangTab === 'muyassar' ? 'rtl' : 'ltr'}
              style={{fontSize: `${settings.translationFontSize}px`}}
              className="leading-relaxed text-[var(--text-primary)]"
            >
              {explainLangTab === 'muyassar'
                ? muyassarText || (isAr ? 'التفسير غير متوفر.' : 'Muyassar tafsir unavailable.')
                : englishTafsirText || (isAr ? 'جارٍ تحميل التفسير الإنجليزي...' : 'Loading English Tafsir...')}
            </p>
          </div>
        )}

        {/* Secondary Study Tools */}
        <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--border-subtle)]/70 pt-2">
          <button
            type="button"
            onClick={() => onToggleBookmark(ayah, surah.id)}
            className={`flex items-center gap-1 rounded-md border px-2.5 py-1.5 ${
              isBookmarked
                ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                : 'border-[var(--border-subtle)] bg-[var(--surface-card)] text-[var(--text-primary)]'
            }`}
          >
            <Bookmark className="h-3.5 w-3.5" />
            <span>{isBookmarked ? t.bookmarked : t.bookmark}</span>
          </button>

          {/* Highlight Colors */}
          <div className="flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--surface-card)] px-2 py-1">
            <span className="text-[var(--text-secondary)]">{t.highlight}:</span>
            {(['gold', 'emerald', 'sky', 'rose'] as HighlightColor[]).map((color) => (
              <button
                key={color}
                type="button"
                onClick={() => onSetHighlight(ayah.k, currentHl === color ? null : color)}
                aria-label={`Highlight ${color}`}
                className={`h-4 w-4 rounded-full border ${
                  color === 'gold'
                    ? 'bg-amber-400'
                    : color === 'emerald'
                      ? 'bg-emerald-500'
                      : color === 'sky'
                        ? 'bg-sky-500'
                        : 'bg-rose-400'
                } ${currentHl === color ? 'ring-2 ring-[var(--text-primary)] ring-offset-1' : 'border-transparent'}`}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              setEditingNoteKey(ayah.k);
              setNoteDraft(existingNote || '');
            }}
            className="flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--surface-card)] px-2.5 py-1.5 text-[var(--text-primary)]"
          >
            <FileText className="h-3.5 w-3.5" />
            <span>{t.note}</span>
          </button>

          <button
            type="button"
            onClick={() => handleCopyVerse(ayah, surah, false)}
            className="flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--surface-card)] px-2.5 py-1.5 text-[var(--text-primary)]"
          >
            <Copy className="h-3.5 w-3.5" />
            <span>{t.copyArabic}</span>
          </button>

          <button
            type="button"
            onClick={() => handleCopyVerse(ayah, surah, true)}
            className="flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--surface-card)] px-2.5 py-1.5 text-[var(--text-primary)]"
          >
            <Columns2 className="h-3.5 w-3.5" />
            <span>{t.copyWithTrans}</span>
          </button>

          <button
            type="button"
            onClick={() => handleDownloadShareCard(ayah, surah)}
            className="flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--surface-card)] px-2.5 py-1.5 text-[var(--text-primary)]"
          >
            <ImageIcon className="h-3.5 w-3.5" />
            <span>{t.shareCard}</span>
          </button>

          {memorizationMode && (
            <button
              type="button"
              onClick={() => onToggleMemorizedVerse(ayah.k)}
              className={`flex items-center gap-1 rounded-md border px-2.5 py-1.5 ${
                memorizedVerses[ayah.k]
                  ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                  : 'border-[var(--border-subtle)] bg-[var(--surface-card)]'
              }`}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>{isAr ? 'تم الحفظ' : 'Memorized'}</span>
            </button>
          )}
        </div>

        {editingNoteKey === ayah.k && (
          <div className="mt-2.5 space-y-2 border-t border-[var(--border-subtle)] pt-2.5">
            <textarea
              rows={2}
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              placeholder={isAr ? 'اكتب تدبراً أو ملاحظة شخصية على هذه الآية...' : 'Write a personal reflection or study note...'}
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-card)] p-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingNoteKey(null)}
                className="rounded-md px-3 py-1 text-[var(--text-secondary)] hover:bg-[var(--surface-card)]"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                onClick={() => {
                  onSaveNote(ayah.k, noteDraft.trim());
                  setEditingNoteKey(null);
                  setActionVerseKey(null);
                }}
                className="rounded-md bg-[var(--accent-primary)] px-3 py-1 font-medium text-white"
              >
                {isAr ? 'حفظ الملاحظة' : 'Save Note'}
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  const firstVisibleAyah = visibleSections[0]?.ayahs[0];
  const headerSurah = visibleSections[0]?.surah || surahMap.get(currentSurahId);
  const headerJuz = firstVisibleAyah?.j || headerSurah?.juzNumbers[0] || 1;
  const headerHizbQuarter = firstVisibleAyah ? metadata.hizbQuarters.find((hq) => hq.quarter === firstVisibleAyah.hq) : null;

  return (
    <div
      ref={readerContainerRef}
      className={
        isFullscreen
          ? 'mx-auto w-full max-w-none pb-36 sm:pb-28'
          : settings.readerLayout === 'tafsir_side'
            ? 'mx-auto w-full max-w-[1360px] pb-36 sm:pb-24'
            : 'mx-auto w-full max-w-[920px] pb-36 sm:pb-24'
      }
    >
      {/* Compact Quiet Reading Controls Ribbon */}
      <div
        className={`no-print mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)]/95 px-3 py-2 text-xs backdrop-blur ${
          isFullscreen ? 'sticky top-0 z-20 shadow-sm' : ''
        }`}
      >
        <div className="flex items-center gap-1">
          {settings.readerLayout === 'mushaf' || settings.readerLayout === 'tafsir_side' ? (
            <>
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => onChangePage(Math.max(1, currentPage - 1))}
                className="flex items-center gap-1 rounded-md px-2 py-1 text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] disabled:opacity-35"
              >
                {isAr ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
                <span className="hidden sm:inline">{t.previousPage}</span>
              </button>
              <span className="px-2 font-medium text-[var(--text-primary)]">
                {isAr ? `صفحة ${toArabicDigits(currentPage)} / ٦٠٤` : `Page ${currentPage} / 604`}
              </span>
              <button
                type="button"
                disabled={currentPage >= 604}
                onClick={() => onChangePage(Math.min(604, currentPage + 1))}
                className="flex items-center gap-1 rounded-md px-2 py-1 text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] disabled:opacity-35"
              >
                <span className="hidden sm:inline">{t.nextPage}</span>
                {isAr ? <ChevronLeft className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={currentSurahId <= 1}
                onClick={() => onChangeSurah(Math.max(1, currentSurahId - 1), 1)}
                className="flex items-center gap-1 rounded-md px-2 py-1 text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] disabled:opacity-35"
              >
                {isAr ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
                <span>{t.previousSurah}</span>
              </button>
              <span className="px-2 font-medium text-[var(--text-primary)]">
                {isAr ? `سورة ${headerSurah?.nameArabic}` : headerSurah?.nameSimple}
              </span>
              <button
                type="button"
                disabled={currentSurahId >= 114}
                onClick={() => onChangeSurah(Math.min(114, currentSurahId + 1), 1)}
                className="flex items-center gap-1 rounded-md px-2 py-1 text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] disabled:opacity-35"
              >
                <span>{t.nextSurah}</span>
                {isAr ? <ChevronLeft className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
              </button>
            </>
          )}
        </div>

        {/* Layout & Display switches */}
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex flex-wrap rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-page)] p-0.5">
            {([
              {id: 'mushaf', label: t.layoutMushaf},
              {id: 'tafsir_side', label: t.layoutTafsirSide},
              {id: 'surah_pages', label: t.layoutSurahPages},
              {id: 'verse', label: t.layoutVerse},
            ] as const).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onUpdateSettings({readerLayout: item.id})}
                className={`rounded-md px-2 py-1 transition ${
                  settings.readerLayout === item.id
                    ? 'bg-[var(--surface-card)] font-medium text-[var(--accent-primary)] shadow-2xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="flex rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-page)] p-0.5">
            {([
              {id: 'arabic', label: t.displayArabicOnly},
              {id: 'translation', label: t.displayWithTranslation},
              {id: 'comparison', label: t.displayComparison},
            ] as const).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onUpdateSettings({displayMode: item.id})}
                className={`rounded-md px-2 py-1 transition ${
                  settings.displayMode === item.id
                    ? 'bg-[var(--surface-card)] font-medium text-[var(--accent-primary)] shadow-2xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onToggleMemorizationMode}
            className={`flex items-center gap-1 rounded-lg border px-2 py-1 ${
              memorizationMode
                ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
            title={t.memorizationMode}
          >
            {memorizationMode ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            <span className="hidden lg:inline">{t.memorizationMode}</span>
          </button>

          {onToggleAudioBar && (
            <button
              type="button"
              onClick={onToggleAudioBar}
              className={`flex items-center gap-1 rounded-lg border px-2 py-1 ${
                audioBarVisible
                  ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                  : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
              title={audioBarVisible ? t.hideAudioBar : t.showAudioBar}
              aria-label={audioBarVisible ? t.hideAudioBar : t.showAudioBar}
            >
              <Headphones className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">{t.showAudioBar}</span>
            </button>
          )}

          <button
            type="button"
            onClick={toggleFullscreen}
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            aria-label={isFullscreen ? t.exitFullscreen : t.fullscreen}
            title={isFullscreen ? t.exitFullscreen : t.fullscreen}
          >
            {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {/* Subtle Toast */}
      {copiedBanner && (
        <div className="fixed bottom-24 start-1/2 z-50 -translate-x-1/2 rounded-lg bg-[var(--text-primary)] px-4 py-2 text-xs font-medium text-[var(--surface-card)] shadow-lg">
          {copiedBanner}
        </div>
      )}

      {/* Hover Tooltip Preview on Desktop */}
      {hoverPreview && settings.enableWordTafsir && settings.hoverPreviewWords && (
        <div
          style={{
            left:
              typeof window !== 'undefined'
                ? Math.max(110, Math.min(window.innerWidth - 110, hoverPreview.x))
                : hoverPreview.x,
            top: Math.max(12, hoverPreview.y - 10),
          }}
          dir={wordExplainLang === 'ar' ? 'rtl' : 'ltr'}
          className="pointer-events-none fixed z-50 hidden max-w-xs -translate-x-1/2 -translate-y-full space-y-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-card)] px-3.5 py-2 text-center shadow-lg md:block"
        >
          <div className="font-quran-amiri text-lg leading-[2.1] text-[var(--accent-primary)]">{hoverPreview.word.ar}</div>
          <div className="text-[11px] leading-snug text-[var(--text-secondary)]">
            {wordExplainLang === 'ar'
              ? (() => {
                  const curated = curatedAr[hoverPreview.word.id]?.simpleExplanation;
                  if (curated) return curated.length > 95 ? `${curated.slice(0, 92)}...` : curated;
                  const morph = decodeWordMorphology(hoverPreview.word, 'ar');
                  const fallback = buildArabicWordExplanation({
                    word: hoverPreview.word,
                    verseKey: hoverPreview.word.k,
                    surahNameArabic: hoverPreview.surahNameAr,
                    decodedMorph: morph,
                    rootMeaningAr: hoverPreview.word.root ? rootMeaningsAr[hoverPreview.word.root] : undefined,
                    verseMuyassarAr: arabicMuyassarData?.verses[hoverPreview.word.k],
                  });
                  return fallback.hoverPreviewAr;
                })()
              : `${hoverPreview.word.tr} — ${hoverPreview.word.en}`}
          </div>
        </div>
      )}

      {/* Main Sacred Mushaf Sheet */}
      <article
        className={`mushaf-frame mushaf-double-rule rounded-2xl ${
          isFullscreen ? 'px-4 py-5 sm:px-8 sm:py-7 lg:px-14' : 'px-3.5 py-5 sm:px-10 sm:py-9'
        }`}
      >
        {/* Mushaf Top Folio Info */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-1.5 border-b border-[var(--border-subtle)] pb-3 text-[11px] text-[var(--text-secondary)] sm:mb-5 sm:text-xs">
          <span>
            {isAr
              ? `الجزء ${toArabicDigits(headerJuz)}${headerHizbQuarter ? ` · الحزب ${toArabicDigits(headerHizbQuarter.hizb)}` : ''}`
              : `Juz ${headerJuz}${headerHizbQuarter ? ` · Hizb ${headerHizbQuarter.hizb}` : ''}`}
          </span>
          <span className="font-medium text-[var(--text-primary)]">
            {isAr ? `سورة ${headerSurah?.nameArabic || ''}` : `${headerSurah?.nameSimple || ''} (${headerSurah?.translatedName || ''})`}
          </span>
          <span>
            {settings.readerLayout === 'surah_pages' && headerSurah
              ? headerSurah.pages[0] === headerSurah.pages[1]
                ? isAr
                  ? `صفحة ${toArabicDigits(headerSurah.pages[0])}`
                  : `Page ${headerSurah.pages[0]}`
                : isAr
                  ? `الصفحات ${toArabicDigits(headerSurah.pages[0])} – ${toArabicDigits(headerSurah.pages[1])}`
                  : `Pages ${headerSurah.pages[0]}–${headerSurah.pages[1]}`
              : isAr
                ? `صفحة ${toArabicDigits(firstVisibleAyah?.p || currentPage)}`
                : `Page ${firstVisibleAyah?.p || currentPage}`}
          </span>
        </div>

        {/* Gentle First-Use Guidance */}
        <p className="no-print mb-5 text-center text-xs text-[var(--text-secondary)]">
          {settings.enableWordTafsir ? t.tapWordHint : t.tapAyahHint}
        </p>

        {/* Ayat-Style Split Layout: Quran Ayahs on one side + Synced Tafsir on the other */}
        {settings.readerLayout === 'tafsir_side' ? (
          <div className={`grid items-start gap-5 ${isFullscreen ? 'md:grid-cols-12' : 'lg:grid-cols-12'}`}>
            {/* Side 1: Mushaf Page Ayahs */}
            <div className={`${isFullscreen ? 'md:col-span-7' : 'lg:col-span-7'} space-y-6`}>
              {visibleSections.map(({surah, ayahs}) => {
                const startsAtVerseOne = ayahs[0]?.n === 1;
                const showBismillahBanner = startsAtVerseOne && surah.bismillahPre;

                return (
                  <section key={surah.id} className="space-y-4">
                    {startsAtVerseOne && (
                      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-elevated)]/70 px-3 py-2.5 text-center sm:px-4">
                        <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-[var(--text-secondary)] sm:justify-between">
                          <span>
                            {isAr
                              ? `${surah.revelationPlace === 'makkah' ? t.makkah : t.madinah} · ${toArabicDigits(surah.versesCount)} ${t.versesCount}`
                              : `${surah.revelationPlace === 'makkah' ? t.makkah : t.madinah} · ${surah.versesCount} ${t.versesCount}`}
                          </span>
                          <h1 className="font-quran-amiri text-2xl leading-[2.1] font-bold text-[var(--accent-primary)] sm:text-3xl">
                            {isAr ? `سُورَةُ ${surah.nameArabic}` : `Surah ${surah.nameSimple}`}
                          </h1>
                          <button
                            type="button"
                            onClick={() => onPlayFromVerse(surah.id, 1)}
                            className="flex items-center gap-1 text-xs font-medium text-[var(--accent-primary)] hover:underline"
                          >
                            <Play className="h-3.5 w-3.5" />
                            <span>{isAr ? 'تلاوة السورة' : 'Play Surah'}</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {showBismillahBanner && (
                      <div
                        dir="rtl"
                        className={`${fontClass} py-2 text-center text-2xl leading-[2.2] text-[var(--text-primary)] sm:text-3xl`}
                      >
                        {t.bismillah}
                      </div>
                    )}

                    <div
                      dir="rtl"
                      style={{
                        fontSize: `clamp(20px, 4.6vw, ${settings.arabicFontSize}px)`,
                        lineHeight: Math.max(settings.lineSpacing, 2.35),
                        wordSpacing: '0.06em',
                      }}
                      className={`${fontClass} ${isFullscreen ? 'text-justify' : 'text-start'} text-[var(--text-primary)]`}
                    >
                      {ayahs.map((ayah) => {
                        const hlColor = highlightMap.get(ayah.k);
                        const isActiveAudio = activeAudioVerseKey === ayah.k;
                        const isSideFocused = !isActiveAudio && (focusedSideVerseKey === ayah.k || selectedAyahKey === ayah.k);
                        const isSajdah = SAJDAH_VERSE_KEYS.has(ayah.k);

                        return (
                          <Fragment key={ayah.k}>
                            <span
                              data-ayah-key={ayah.k}
                              className={`inline rounded-lg px-1 py-0.5 transition-all ${
                                hlColor ? HIGHLIGHT_BG[hlColor] : ''
                              } ${
                                isActiveAudio
                                  ? 'bg-[var(--accent-soft)] ring-2 ring-[var(--accent-primary)]/50 shadow-2xs'
                                  : isSideFocused
                                    ? 'bg-amber-500/12 ring-1 ring-amber-500/45'
                                    : ''
                              }`}
                            >
                              {renderInteractiveWords(ayah, surah)}
                              <button
                                type="button"
                                onClick={() => {
                                  setFocusedSideVerseKey(ayah.k);
                                  setActionVerseKey(actionVerseKey === ayah.k ? null : ayah.k);
                                }}
                                title={isAr ? `خيارات الآية ${ayah.n}` : `Ayah ${ayah.n} options`}
                                className={`mx-0.5 inline-flex items-center justify-center whitespace-nowrap rounded-full px-0.5 text-[0.62em] font-normal transition ${
                                  isActiveAudio || bookmarkSet.has(ayah.k)
                                    ? 'font-bold text-[var(--accent-primary)]'
                                    : 'text-[var(--accent-gold)] hover:bg-[var(--surface-elevated)]'
                                }`}
                              >
                                ﴿{toArabicDigits(ayah.n)}﴾{isSajdah ? ' ۩' : ''}
                              </button>
                            </span>{' '}
                            {renderVerseActionsMenu(ayah, surah)}
                          </Fragment>
                        );
                      })}
                    </div>
                  </section>
                );
              })}
            </div>

            {/* Side 2: Synced Verse Tafsir Pane (Highlights & Scrolls in Sync with Recitation) */}
            <aside
              className={`${
                isFullscreen ? 'md:col-span-5 md:sticky md:top-14' : 'lg:col-span-5 lg:sticky lg:top-4'
              } rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-page)]/65 p-3 sm:p-4 shadow-2xs`}
            >
              <div className="mb-3 space-y-2 border-b border-[var(--border-subtle)] pb-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                    <BookOpen className="h-4 w-4 text-[var(--accent-primary)]" />
                    <span>{t.sideTafsirTitle}</span>
                  </div>
                  {activeAudioVerseKey && (
                    <span className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent-primary)]">
                      <span className="h-2 w-2 animate-pulse rounded-full bg-[var(--accent-primary)]" />
                      <span>
                        {t.recitingNow} ·{' '}
                        {isAr
                          ? activeAudioVerseKey
                              .split(':')
                              .map((part) => toArabicDigits(Number(part)))
                              .join(':')
                          : activeAudioVerseKey}
                      </span>
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <select
                    value={String(sideTafsirSource)}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === 'local_muyassar') {
                        setSideTafsirSource('local_muyassar');
                      } else {
                        setSideTafsirSource(169);
                      }
                    }}
                    aria-label={t.sideTafsirTitle}
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-card)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
                  >
                    {SIDE_TAFSIR_OPTIONS.map((opt) => (
                      <option key={String(opt.id)} value={String(opt.id)}>
                        {isAr ? opt.ar : opt.en}
                      </option>
                    ))}
                  </select>
                  {sideTafsirLoading && (
                    <span className="shrink-0 text-[11px] text-[var(--text-secondary)]">
                      {isAr ? 'جارٍ التحميل...' : 'Loading...'}
                    </span>
                  )}
                </div>
              </div>

              <div
                ref={tafsirScrollRef}
                className={`space-y-2.5 overflow-y-auto pe-1 ${
                  isFullscreen ? 'max-h-[65vh] md:max-h-[calc(100vh-11.5rem)]' : 'max-h-[62vh] lg:max-h-[calc(100vh-11rem)]'
                }`}
              >
                {visibleSections.map(({surah, ayahs}) => (
                  <Fragment key={`side-tafsir-${surah.id}`}>
                    {visibleSections.length > 1 && (
                      <div className="sticky top-0 z-10 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-card)]/95 px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-primary)] backdrop-blur">
                        {isAr ? `سورة ${surah.nameArabic}` : `Surah ${surah.nameSimple}`}
                      </div>
                    )}

                    {ayahs.map((ayah) => {
                      const isActiveAudio = activeAudioVerseKey === ayah.k;
                      const isSideFocused = !isActiveAudio && (focusedSideVerseKey === ayah.k || selectedAyahKey === ayah.k);

                      const passage = sideTafsirSource === 169 ? sideTafsirPassages[ayah.k]?.[169] : undefined;

                      let bodyText = '';
                      let bodyDir: 'rtl' | 'ltr' = 'rtl';
                      let usedFallback = false;

                      if (sideTafsirSource === 'local_muyassar') {
                        bodyText = arabicMuyassarData?.verses[ayah.k] || '';
                        bodyDir = 'rtl';
                      } else if (passage?.text) {
                        bodyText = passage.text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
                        bodyDir = 'ltr';
                      } else {
                        usedFallback = true;
                        bodyText =
                          englishTranslationData?.verses[ayah.k] ||
                          (comparisonTranslationData?.language === 'en' ? comparisonTranslationData.verses[ayah.k] : '') ||
                          (primaryTranslationData?.language === 'en' ? primaryTranslationData.verses[ayah.k] : '') ||
                          arabicMuyassarData?.verses[ayah.k] ||
                          '';
                        bodyDir =
                          englishTranslationData?.verses[ayah.k] ||
                          comparisonTranslationData?.language === 'en' ||
                          primaryTranslationData?.language === 'en'
                            ? 'ltr'
                            : 'rtl';
                      }

                      return (
                        <div
                          key={`tafsir-card-${ayah.k}`}
                          data-tafsir-ayah-key={ayah.k}
                          onClick={() => {
                            setFocusedSideVerseKey(ayah.k);
                            const ayahEl = document.querySelector(`[data-ayah-key="${ayah.k}"]`);
                            ayahEl?.scrollIntoView({behavior: settings.reduceMotion ? 'auto' : 'smooth', block: 'center'});
                          }}
                          className={`cursor-pointer rounded-xl border p-3 transition-all ${
                            isActiveAudio
                              ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]/85 ring-2 ring-[var(--accent-primary)]/40 shadow-md'
                              : isSideFocused
                                ? 'border-[var(--accent-gold)] bg-[var(--surface-card)] ring-1 ring-[var(--accent-gold)]/40 shadow-xs'
                                : 'border-[var(--border-subtle)] bg-[var(--surface-card)]/90 hover:border-[var(--accent-primary)]/40 hover:bg-[var(--surface-card)]'
                          }`}
                        >
                          <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px]">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`rounded-md px-2 py-0.5 font-mono-code font-semibold ${
                                  isActiveAudio
                                    ? 'bg-[var(--accent-primary)] text-white'
                                    : 'border border-[var(--border-subtle)] bg-[var(--surface-page)] text-[var(--accent-primary)]'
                                }`}
                              >
                                {isAr ? `${toArabicDigits(surah.id)}:${toArabicDigits(ayah.n)}` : ayah.k}
                              </span>
                              {isActiveAudio && (
                                <span className="inline-flex items-center gap-1 font-semibold text-[var(--accent-primary)]">
                                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--accent-primary)]" />
                                  <span>{t.recitingNow}</span>
                                </span>
                              )}
                              {usedFallback && sideTafsirSource === 169 && !sideTafsirLoading && (
                                <span className="text-[10px] text-[var(--text-secondary)]">
                                  ({bodyDir === 'ltr' ? (isAr ? 'إنجليزي' : 'English') : isAr ? 'الميسر' : 'Muyassar'})
                                </span>
                              )}
                            </div>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setFocusedSideVerseKey(ayah.k);
                                onPlayFromVerse(surah.id, ayah.n);
                              }}
                              title={t.playVerseAudio}
                              aria-label={t.playVerseAudio}
                              className={`flex h-6 w-6 items-center justify-center rounded-md border transition ${
                                isActiveAudio
                                  ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-white'
                                  : 'border-[var(--border-subtle)] bg-[var(--surface-page)] text-[var(--text-secondary)] hover:text-[var(--accent-primary)]'
                              }`}
                            >
                              <Play className="h-3 w-3" />
                            </button>
                          </div>

                          <p
                            dir={bodyDir}
                            style={{fontSize: `${settings.translationFontSize}px`}}
                            className={`leading-relaxed ${
                              isActiveAudio ? 'font-medium text-[var(--text-primary)]' : 'text-[var(--text-secondary)]'
                            }`}
                          >
                            {bodyText || (isAr ? 'جارٍ تحضير التفسير...' : 'Loading tafsir...')}
                          </p>
                        </div>
                      );
                    })}
                  </Fragment>
                ))}
              </div>
            </aside>
          </div>
        ) : (
        /* Surah Sections */
        <div className="space-y-8">
          {visibleSections.map(({surah, ayahs}) => {
            const startsAtVerseOne = ayahs[0]?.n === 1;
            const showBismillahBanner = startsAtVerseOne && surah.bismillahPre;

            return (
              <section key={surah.id} className="space-y-5">
                {startsAtVerseOne && (
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-elevated)]/70 px-3 py-2.5 text-center sm:px-4 sm:py-3">
                    <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-[var(--text-secondary)] sm:justify-between">
                      <span>
                        {isAr
                          ? `${surah.revelationPlace === 'makkah' ? t.makkah : t.madinah} · ${toArabicDigits(surah.versesCount)} ${t.versesCount}`
                          : `${surah.revelationPlace === 'makkah' ? t.makkah : t.madinah} · ${surah.versesCount} ${t.versesCount}`}
                      </span>
                      <h1 className="font-quran-amiri text-2xl leading-[2.1] font-bold text-[var(--accent-primary)] sm:text-3xl">
                        {isAr ? `سُورَةُ ${surah.nameArabic}` : `Surah ${surah.nameSimple}`}
                      </h1>
                      <button
                        type="button"
                        onClick={() => onPlayFromVerse(surah.id, 1)}
                        className="flex items-center gap-1 text-xs font-medium text-[var(--accent-primary)] hover:underline"
                      >
                        <Play className="h-3.5 w-3.5" />
                        <span>{isAr ? 'تلاوة السورة' : 'Play Surah'}</span>
                      </button>
                    </div>
                  </div>
                )}

                {showBismillahBanner && (
                  <div
                    dir="rtl"
                    className={`${fontClass} py-3 text-center text-2xl leading-[2.2] text-[var(--text-primary)] sm:text-3xl`}
                  >
                    {t.bismillah}
                  </div>
                )}

                {/* Flowing Traditional Mushaf Paragraph (Arabic Only in single Mushaf Page mode) */}
                {settings.displayMode === 'arabic' && settings.readerLayout === 'mushaf' ? (
                  <div
                    dir="rtl"
                    style={{
                      fontSize: `clamp(20px, 5.8vw, ${settings.arabicFontSize}px)`,
                      lineHeight: Math.max(settings.lineSpacing, 2.35),
                      wordSpacing: '0.06em',
                    }}
                    className={`${fontClass} ${isFullscreen ? 'text-justify' : 'text-start'} text-[var(--text-primary)]`}
                  >
                    {ayahs.map((ayah) => {
                      const hlColor = highlightMap.get(ayah.k);
                      const isActiveAudio = activeAudioVerseKey === ayah.k;
                      const isSajdah = SAJDAH_VERSE_KEYS.has(ayah.k);
                      return (
                        <Fragment key={ayah.k}>
                          <span
                            data-ayah-key={ayah.k}
                            className={`inline rounded-md px-0.5 transition-colors ${
                              hlColor ? HIGHLIGHT_BG[hlColor] : ''
                            } ${isActiveAudio ? 'bg-[var(--accent-soft)]/70' : ''}`}
                          >
                            {renderInteractiveWords(ayah, surah)}
                            <button
                              type="button"
                              onClick={() => setActionVerseKey(actionVerseKey === ayah.k ? null : ayah.k)}
                              title={isAr ? `خيارات الآية ${ayah.n}` : `Ayah ${ayah.n} options`}
                              className={`mx-0.5 inline-flex items-center justify-center whitespace-nowrap rounded-full px-0.5 text-[0.62em] font-normal transition ${
                                bookmarkSet.has(ayah.k)
                                  ? 'text-[var(--accent-primary)] font-bold'
                                  : 'text-[var(--accent-gold)] hover:bg-[var(--surface-elevated)]'
                              }`}
                            >
                              ﴿{toArabicDigits(ayah.n)}﴾{isSajdah ? ' ۩' : ''}
                            </button>
                          </span>{' '}
                          {renderVerseActionsMenu(ayah, surah)}
                        </Fragment>
                      );
                    })}
                  </div>
                ) : settings.readerLayout === 'surah_pages' ? (
                  /* Stacked Mushaf Pages for the Full Surah (all pages under each other until Surah ends) */
                  (() => {
                    const pageGroups: Array<{page: number; juz: number; ayahs: AyahRaw[]}> = [];
                    for (const ayah of ayahs) {
                      const last = pageGroups[pageGroups.length - 1];
                      if (!last || last.page !== ayah.p) {
                        pageGroups.push({page: ayah.p, juz: ayah.j, ayahs: [ayah]});
                      } else {
                        last.ayahs.push(ayah);
                      }
                    }

                    return (
                      <div className="space-y-6">
                        {pageGroups.map((pg) => (
                          <div
                            key={pg.page}
                            data-mushaf-page={pg.page}
                            className="rounded-xl border border-[var(--border-subtle)]/90 bg-[var(--surface-page)]/45 px-3 py-4 sm:px-6 sm:py-5"
                          >
                            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)]/75 pb-2 text-[11px] font-medium text-[var(--text-secondary)]">
                              <span>
                                {isAr ? `الجزء ${toArabicDigits(pg.juz)}` : `Juz ${pg.juz}`}
                              </span>
                              <span className="rounded-md bg-[var(--surface-card)] px-2.5 py-0.5 text-[var(--accent-primary)] shadow-2xs">
                                {isAr ? `صفحة ${toArabicDigits(pg.page)}` : `Page ${pg.page}`}
                              </span>
                            </div>

                            {settings.displayMode === 'arabic' ? (
                              <div
                                dir="rtl"
                                style={{
                                  fontSize: `clamp(20px, 5.8vw, ${settings.arabicFontSize}px)`,
                                  lineHeight: Math.max(settings.lineSpacing, 2.35),
                                  wordSpacing: '0.06em',
                                }}
                                className={`${fontClass} ${isFullscreen ? 'text-justify' : 'text-start'} text-[var(--text-primary)]`}
                              >
                                {pg.ayahs.map((ayah) => {
                                  const hlColor = highlightMap.get(ayah.k);
                                  const isActiveAudio = activeAudioVerseKey === ayah.k;
                                  const isSajdah = SAJDAH_VERSE_KEYS.has(ayah.k);
                                  return (
                                    <Fragment key={ayah.k}>
                                      <span
                                        data-ayah-key={ayah.k}
                                        className={`inline rounded-md px-0.5 transition-colors ${
                                          hlColor ? HIGHLIGHT_BG[hlColor] : ''
                                        } ${isActiveAudio ? 'bg-[var(--accent-soft)]/70' : ''}`}
                                      >
                                        {renderInteractiveWords(ayah, surah)}
                                        <button
                                          type="button"
                                          onClick={() => setActionVerseKey(actionVerseKey === ayah.k ? null : ayah.k)}
                                          title={isAr ? `خيارات الآية ${ayah.n}` : `Ayah ${ayah.n} options`}
                                          className={`mx-0.5 inline-flex items-center justify-center whitespace-nowrap rounded-full px-0.5 text-[0.62em] font-normal transition ${
                                            bookmarkSet.has(ayah.k)
                                              ? 'text-[var(--accent-primary)] font-bold'
                                              : 'text-[var(--accent-gold)] hover:bg-[var(--surface-elevated)]'
                                          }`}
                                        >
                                          ﴿{toArabicDigits(ayah.n)}﴾{isSajdah ? ' ۩' : ''}
                                        </button>
                                      </span>{' '}
                                      {renderVerseActionsMenu(ayah, surah)}
                                    </Fragment>
                                  );
                                })}
                              </div>
                            ) : (
                              <div className="divide-y divide-[var(--border-subtle)]/75">
                                {pg.ayahs.map((ayah) => {
                                  const hlColor = highlightMap.get(ayah.k);
                                  const isActiveAudio = activeAudioVerseKey === ayah.k;
                                  const isSelectedAyah = selectedAyahKey === ayah.k;
                                  const isBookmarked = bookmarkSet.has(ayah.k);
                                  const existingNote = noteMap.get(ayah.k);
                                  const primaryText = primaryTranslationData?.verses[ayah.k];
                                  const compareText = comparisonTranslationData?.verses[ayah.k];
                                  const isSajdah = SAJDAH_VERSE_KEYS.has(ayah.k);

                                  return (
                                    <div
                                      key={ayah.k}
                                      data-ayah-key={ayah.k}
                                      className={`py-4 first:pt-1 last:pb-1 rounded-lg px-2 transition-colors ${
                                        hlColor ? HIGHLIGHT_BG[hlColor] : ''
                                      } ${isActiveAudio ? 'bg-[var(--accent-soft)]/60' : ''} ${
                                        isSelectedAyah && !isActiveAudio ? 'bg-[var(--surface-elevated)]/45' : ''
                                      }`}
                                    >
                                      <div className="mb-2.5 flex items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
                                        <div className="flex items-center gap-2">
                                          <button
                                            type="button"
                                            onClick={() => setActionVerseKey(actionVerseKey === ayah.k ? null : ayah.k)}
                                            className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-card)] px-2 py-0.5 font-mono-code font-medium text-[var(--accent-primary)] hover:bg-[var(--accent-soft)]"
                                          >
                                            {isAr ? `${toArabicDigits(surah.id)}:${toArabicDigits(ayah.n)}` : ayah.k}
                                          </button>
                                          {isSajdah && (
                                            <span className="font-medium text-[var(--accent-gold)]">۩ {t.sajdah}</span>
                                          )}
                                          {isBookmarked && <Bookmark className="h-3.5 w-3.5 fill-current text-[var(--accent-primary)]" />}
                                          {existingNote && <FileText className="h-3.5 w-3.5 text-[var(--accent-gold)]" />}
                                        </div>

                                        <div className="no-print flex items-center gap-1">
                                          <button
                                            type="button"
                                            onClick={() => onPlayFromVerse(surah.id, ayah.n)}
                                            className="rounded-md p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--accent-primary)]"
                                            title={t.playVerseAudio}
                                          >
                                            <Play className="h-3.5 w-3.5" />
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => setActionVerseKey(actionVerseKey === ayah.k ? null : ayah.k)}
                                            className="rounded-md px-2 py-0.5 text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)]"
                                          >
                                            •••
                                          </button>
                                        </div>
                                      </div>

                                      <div
                                        dir="rtl"
                                        style={{
                                          fontSize: `clamp(20px, 5.8vw, ${settings.arabicFontSize}px)`,
                                          lineHeight: Math.max(settings.lineSpacing, 2.35),
                                          wordSpacing: '0.06em',
                                        }}
                                        className={`${fontClass} text-start text-[var(--text-primary)]`}
                                      >
                                        {renderInteractiveWords(ayah, surah)}
                                        <span className="mx-0.5 inline-block whitespace-nowrap text-[0.65em] text-[var(--accent-gold)]">
                                          ﴿{toArabicDigits(ayah.n)}﴾
                                        </span>
                                      </div>

                                      <div
                                        className={`mt-3 grid gap-3 ${
                                          settings.displayMode === 'comparison' ? 'md:grid-cols-2' : 'grid-cols-1'
                                        }`}
                                      >
                                        {primaryText && (
                                          <div
                                            dir={primaryTranslationData?.language === 'ar' ? 'rtl' : 'ltr'}
                                            style={{fontSize: `${settings.translationFontSize}px`}}
                                            className="leading-relaxed text-[var(--text-secondary)]"
                                          >
                                            <span className="mb-1 block text-[11px] font-medium text-[var(--accent-primary)]">
                                              {primaryTranslationData?.name}
                                            </span>
                                            {primaryText}
                                          </div>
                                        )}
                                        {settings.displayMode === 'comparison' && compareText && (
                                          <div
                                            dir={comparisonTranslationData?.language === 'ar' ? 'rtl' : 'ltr'}
                                            style={{fontSize: `${settings.translationFontSize}px`}}
                                            className="border-t border-[var(--border-subtle)]/60 pt-2 leading-relaxed text-[var(--text-secondary)] md:border-t-0 md:border-s md:ps-4 md:pt-0"
                                          >
                                            <span className="mb-1 block text-[11px] font-medium text-[var(--accent-gold)]">
                                              {comparisonTranslationData?.name}
                                            </span>
                                            {compareText}
                                          </div>
                                        )}
                                      </div>

                                      {existingNote && editingNoteKey !== ayah.k && (
                                        <div className="mt-2.5 rounded-lg bg-[var(--surface-elevated)]/65 px-3 py-2 text-xs text-[var(--text-secondary)]">
                                          <strong className="text-[var(--text-primary)]">{t.note}:</strong> {existingNote}
                                        </div>
                                      )}

                                      {renderVerseActionsMenu(ayah, surah)}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    );
                  })()
                ) : (
                  /* Structured Verse Study or Arabic + Translation / Side-by-Side */
                  <div className="divide-y divide-[var(--border-subtle)]/75">
                    {ayahs.map((ayah) => {
                      const hlColor = highlightMap.get(ayah.k);
                      const isActiveAudio = activeAudioVerseKey === ayah.k;
                      const isSelectedAyah = selectedAyahKey === ayah.k;
                      const isBookmarked = bookmarkSet.has(ayah.k);
                      const existingNote = noteMap.get(ayah.k);
                      const primaryText = primaryTranslationData?.verses[ayah.k];
                      const compareText = comparisonTranslationData?.verses[ayah.k];
                      const isSajdah = SAJDAH_VERSE_KEYS.has(ayah.k);

                      return (
                        <div
                          key={ayah.k}
                          data-ayah-key={ayah.k}
                          className={`py-5 first:pt-2 last:pb-2 rounded-lg px-2 transition-colors ${
                            hlColor ? HIGHLIGHT_BG[hlColor] : ''
                          } ${isActiveAudio ? 'bg-[var(--accent-soft)]/60' : ''} ${
                            isSelectedAyah && !isActiveAudio ? 'bg-[var(--surface-elevated)]/45' : ''
                          }`}
                        >
                          <div className="mb-3 flex items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setActionVerseKey(actionVerseKey === ayah.k ? null : ayah.k)}
                                className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-page)] px-2 py-0.5 font-mono-code font-medium text-[var(--accent-primary)] hover:bg-[var(--accent-soft)]"
                              >
                                {isAr ? `${toArabicDigits(surah.id)}:${toArabicDigits(ayah.n)}` : ayah.k}
                              </button>
                              {isSajdah && (
                                <span className="text-[var(--accent-gold)] font-medium">۩ {t.sajdah}</span>
                              )}
                              {isBookmarked && <Bookmark className="h-3.5 w-3.5 fill-current text-[var(--accent-primary)]" />}
                              {existingNote && <FileText className="h-3.5 w-3.5 text-[var(--accent-gold)]" />}
                            </div>

                            <div className="no-print flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => onPlayFromVerse(surah.id, ayah.n)}
                                className="rounded-md p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--accent-primary)]"
                                title={t.playVerseAudio}
                              >
                                <Play className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setActionVerseKey(actionVerseKey === ayah.k ? null : ayah.k)}
                                className="rounded-md px-2 py-0.5 text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)]"
                              >
                                •••
                              </button>
                            </div>
                          </div>

                          {/* Interactive Arabic Text */}
                          <div
                            dir="rtl"
                            style={{
                              fontSize: `clamp(20px, 5.8vw, ${settings.arabicFontSize}px)`,
                              lineHeight: Math.max(settings.lineSpacing, 2.35),
                              wordSpacing: '0.06em',
                            }}
                            className={`${fontClass} text-start text-[var(--text-primary)]`}
                          >
                            {renderInteractiveWords(ayah, surah)}
                            <span className="mx-0.5 inline-block whitespace-nowrap text-[0.65em] text-[var(--accent-gold)]">
                              ﴿{toArabicDigits(ayah.n)}﴾
                            </span>
                          </div>

                          {/* Translation / Comparison */}
                          {settings.displayMode !== 'arabic' && (
                            <div
                              className={`mt-3 grid gap-3 ${
                                settings.displayMode === 'comparison' ? 'md:grid-cols-2' : 'grid-cols-1'
                              }`}
                            >
                              {primaryText && (
                                <div
                                  dir={primaryTranslationData?.language === 'ar' ? 'rtl' : 'ltr'}
                                  style={{fontSize: `${settings.translationFontSize}px`}}
                                  className="leading-relaxed text-[var(--text-secondary)]"
                                >
                                  <span className="mb-1 block text-[11px] font-medium text-[var(--accent-primary)]">
                                    {primaryTranslationData?.name}
                                  </span>
                                  {primaryText}
                                </div>
                              )}
                              {settings.displayMode === 'comparison' && compareText && (
                                <div
                                  dir={comparisonTranslationData?.language === 'ar' ? 'rtl' : 'ltr'}
                                  style={{fontSize: `${settings.translationFontSize}px`}}
                                  className="border-t border-[var(--border-subtle)]/60 pt-2 leading-relaxed text-[var(--text-secondary)] md:border-t-0 md:border-s md:ps-4 md:pt-0"
                                >
                                  <span className="mb-1 block text-[11px] font-medium text-[var(--accent-gold)]">
                                    {comparisonTranslationData?.name}
                                  </span>
                                  {compareText}
                                </div>
                              )}
                            </div>
                          )}

                          {existingNote && editingNoteKey !== ayah.k && (
                            <div className="mt-2.5 rounded-lg bg-[var(--surface-elevated)]/65 px-3 py-2 text-xs text-[var(--text-secondary)]">
                              <strong className="text-[var(--text-primary)]">{t.note}:</strong> {existingNote}
                            </div>
                          )}

                          {renderVerseActionsMenu(ayah, surah)}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </div>
        )}

        {/* Bottom Mushaf Page Navigation Footer */}
        <div className="no-print mt-8 flex items-center justify-between border-t border-[var(--border-subtle)] pt-4 text-xs">
          {settings.readerLayout === 'mushaf' || settings.readerLayout === 'tafsir_side' ? (
            <>
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => onChangePage(Math.max(1, currentPage - 1))}
                className="flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 font-medium text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] disabled:opacity-40"
              >
                {isAr ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
                <span>{t.previousPage}</span>
              </button>
              <span className="font-medium text-[var(--text-secondary)]">
                {isAr ? toArabicDigits(currentPage) : currentPage}
              </span>
              <button
                type="button"
                disabled={currentPage >= 604}
                onClick={() => onChangePage(Math.min(604, currentPage + 1))}
                className="flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 font-medium text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] disabled:opacity-40"
              >
                <span>{t.nextPage}</span>
                {isAr ? <ChevronLeft className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={currentSurahId <= 1}
                onClick={() => onChangeSurah(Math.max(1, currentSurahId - 1), 1)}
                className="flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 font-medium text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] disabled:opacity-40"
              >
                {isAr ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
                <span>{t.previousSurah}</span>
              </button>
              <button
                type="button"
                disabled={currentSurahId >= 114}
                onClick={() => onChangeSurah(Math.min(114, currentSurahId + 1), 1)}
                className="flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 font-medium text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] disabled:opacity-40"
              >
                <span>{t.nextSurah}</span>
                {isAr ? <ChevronLeft className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
              </button>
            </>
          )}
        </div>
      </article>
    </div>
  );
}
