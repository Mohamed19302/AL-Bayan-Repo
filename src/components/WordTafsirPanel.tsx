import {
  BookOpen,
  Bookmark,
  BookmarkCheck,
  ChevronDown,
  ChevronUp,
  Copy,
  GitBranch,
  Image as ImageIcon,
  Layers,
  Play,
  ShieldCheck,
  Volume2,
  X,
} from 'lucide-react';
import {useEffect, useMemo, useState} from 'react';
import type {
  AyahRaw,
  CuratedTafsirEntry,
  QuranMetadata,
  QuranWord,
  RootIndexEntry,
  StoredWordExplanation,
  SurahMeta,
  UILanguage,
  VerseTafsirPassage,
  WordOccurrenceItem,
  WordPanelMode,
} from '../types/quran';
import {formatRootLetters, parseWordId, toArabicDigits} from '../lib/arabic';
import {buildArabicWordExplanation} from '../lib/arabicWordExplainer';
import {REVIEW_STATUS_LABELS, UI_COPY} from '../lib/i18n';
import {decodeWordMorphology} from '../lib/morphology';
import {getOfflineTafsirVerse, saveOfflineTafsirVerse} from '../lib/offlineDb';
import {findWordOccurrences} from '../lib/quranData';
import {generateWordShareCardPng} from '../lib/shareCard';
import {ScholarlyReviewModal} from './ScholarlyReviewModal';

interface WordTafsirPanelProps {
  language: UILanguage;
  explanationLanguage: UILanguage;
  mode: WordPanelMode;
  word: QuranWord | null;
  ayah: AyahRaw | null;
  surah: SurahMeta | null;
  metadata: QuranMetadata | null;
  verseTranslationPrimary?: string;
  verseMuyassarText?: string;
  rootsIndex: Record<string, RootIndexEntry>;
  rootMeanings: Record<string, string>;
  curatedTafsirMap: Record<string, CuratedTafsirEntry>;
  isSavedWord: boolean;
  isFullscreen?: boolean;
  onClose: () => void;
  onChangeMode: (mode: WordPanelMode) => void;
  onToggleSaveWord: (summary: string) => void;
  onPlayWord: (surahId: number, ayahNum: number, wordPos: number) => void;
  onPlayVerse: (surahId: number, ayahNum: number) => void;
  onJumpToWordId: (wordId: string) => void;
  onJumpToVerseKey: (verseKey: string) => void;
}

const TAFSIR_TAB_ORDER = [
  {id: 16, ar: 'الميسر', en: 'Muyassar'},
  {id: 14, ar: 'ابن كثير', en: 'Ibn Kathir (AR)'},
  {id: 15, ar: 'الطبري', en: 'al-Tabari'},
  {id: 90, ar: 'القرطبي', en: 'al-Qurtubi'},
  {id: 94, ar: 'البغوي', en: 'al-Baghawi'},
  {id: 91, ar: 'السعدي', en: 'al-Sa‘di'},
  {id: 169, ar: 'ابن كثير (إنجليزي)', en: 'Ibn Kathir (EN)'},
];

const hasLatin = (text?: string | null) => Boolean(text && /[A-Za-z]/.test(text));

const CITATION_BOOK_AR: Record<string, string> = {
  'al-Tafsir al-Muyassar': 'التفسير الميسر',
  'Tafsir Ibn Kathir': 'تفسير القرآن العظيم (ابن كثير)',
  'Tafsir al-Tabari': 'جامع البيان (تفسير الطبري)',
  'Tafsir al-Qurtubi': 'الجامع لأحكام القرآن (القرطبي)',
  'Tafsir al-Sa‘di': 'تيسير الكريم الرحمن (السعدي)',
  'Tafsir al-Baghawi': 'معالم التنزيل (البغوي)',
  'Quranic Arabic Corpus': 'مدونة التحليل الصرفي للقرآن الكريم',
  'Lisan al-Arab': 'لسان العرب',
  'Al-Mufradat fi Gharib al-Quran': 'المفردات في غريب القرآن',
};

const CITATION_AUTHOR_AR: Record<string, string> = {
  'King Fahd Glorious Quran Printing Complex': 'مجمع الملك فهد لطباعة المصحف الشريف',
  'Ibn Kathir': 'الحافظ ابن كثير',
  'Ibn Jarir al-Tabari': 'الإمام محمد بن جرير الطبري',
  'Imam al-Qurtubi': 'الإمام القرطبي',
  'Abd al-Rahman al-Sa‘di': 'الشيخ عبد الرحمن السعدي',
  'Imam al-Baghawi': 'الإمام البغوي',
  'University of Leeds': 'جامعة ليدز — التحليل الصرفي المعتمد',
  'Ibn Manzur': 'ابن منظور',
  'al-Raghib al-Isfahani': 'الراغب الأصفهاني',
};

export function WordTafsirPanel({
  language,
  explanationLanguage,
  mode,
  word,
  ayah,
  surah,
  metadata,
  verseTranslationPrimary,
  verseMuyassarText,
  rootsIndex,
  rootMeanings,
  curatedTafsirMap,
  isSavedWord,
  isFullscreen = false,
  onClose,
  onChangeMode,
  onToggleSaveWord,
  onPlayWord,
  onPlayVerse,
  onJumpToWordId,
  onJumpToVerseKey,
}: WordTafsirPanelProps) {
  const isAr = language === 'ar';
  const explainAr = explanationLanguage === 'ar';
  const t = UI_COPY[language];

  const [storedRecord, setStoredRecord] = useState<StoredWordExplanation | null>(null);
  const [verseTafsirs, setVerseTafsirs] = useState<Record<string, VerseTafsirPassage>>({});
  const [activeTafsirTab, setActiveTafsirTab] = useState<number>(explainAr ? 16 : 169);
  const [exactOccurrences, setExactOccurrences] = useState<WordOccurrenceItem[]>([]);
  const [lemmaOccurrences, setLemmaOccurrences] = useState<WordOccurrenceItem[]>([]);
  const [grammarOpen, setGrammarOpen] = useState(false);
  const [copiedWord, setCopiedWord] = useState(false);
  const [reviewModalOpen, setReviewModalOpen] = useState(false);

  const decodedMorph = useMemo(
    () => (word ? decodeWordMorphology(word, explanationLanguage) : null),
    [word, explanationLanguage],
  );

  const arabicFallback = useMemo(() => {
    if (!word || !ayah || !surah || !decodedMorph || !explainAr) return null;
    return buildArabicWordExplanation({
      word,
      verseKey: ayah.k,
      surahNameArabic: surah.nameArabic,
      decodedMorph,
      rootMeaningAr: word.root ? rootMeanings[word.root] : undefined,
      verseMuyassarAr: verseMuyassarText || verseTafsirs['16']?.text,
    });
  }, [word, ayah, surah, decodedMorph, explainAr, rootMeanings, verseMuyassarText, verseTafsirs]);

  // Fetch persisted explanation + classical verse tafsirs + exact word occurrences
  useEffect(() => {
    if (!word || !ayah) return;
    let cancelled = false;
    setStoredRecord(null);

    const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;

    // 1. Persisted Word Database Record
    if (isOnline) {
      fetch(`/api/explanations/${encodeURIComponent(word.id)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (!cancelled && d?.record) {
            setStoredRecord(d.record);
          }
        })
        .catch(() => undefined);
    }

    // 2. Classical Verse Tafsirs (IndexedDB cache -> API when online)
    const loadTafsirs = async () => {
      const offline = await getOfflineTafsirVerse(ayah.k).catch(() => null);
      if (offline && !cancelled) {
        setVerseTafsirs(offline);
      }
      if (!isOnline) return;
      try {
        const res = await fetch(`/api/tafsir/verse?verseKey=${encodeURIComponent(ayah.k)}&sources=16,14,15,90,94,91,169`);
        if (res.ok) {
          const data = await res.json();
          if (!cancelled && data?.tafsirs) {
            setVerseTafsirs(data.tafsirs);
            saveOfflineTafsirVerse(ayah.k, data.tafsirs).catch(() => undefined);
          }
        }
      } catch {
        // Offline ok
      }
    };
    loadTafsirs();

    // 3. Exact Word & Lemma Occurrences
    findWordOccurrences(word).then((res) => {
      if (!cancelled) {
        setExactOccurrences(res.exactMatches.filter((m) => m.id !== word.id));
        setLemmaOccurrences(res.lemmaMatches.filter((m) => m.id !== word.id));
      }
    });

    return () => {
      cancelled = true;
    };
  }, [word, ayah]);

  // Keep selected tafsir tab aligned with explanation language and availability
  useEffect(() => {
    if (explainAr && activeTafsirTab === 169) {
      setActiveTafsirTab(16);
      return;
    }
    const keys = Object.keys(verseTafsirs).map(Number);
    if (keys.length > 0 && !verseTafsirs[String(activeTafsirTab)]) {
      const preferred = explainAr ? [16, 14, 15, 90, 91, 94] : [169, 16, 14, 15, 90, 91, 94];
      const match = preferred.find((id) => Boolean(verseTafsirs[String(id)]));
      if (match) setActiveTafsirTab(match);
    }
  }, [verseTafsirs, activeTafsirTab, explainAr]);

  // Escape key closes panel
  useEffect(() => {
    if (!word) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !reviewModalOpen) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [word, reviewModalOpen, onClose]);

  if (!word || !ayah || !surah || !decodedMorph) return null;

  const curatedEntry = curatedTafsirMap[word.id];
  const rootEntry = word.root ? rootsIndex[word.root] : undefined;
  const rootMeaningText = word.root ? rootMeanings[word.root] : undefined;

  const safeStoredAr = (val?: string) => (val && !hasLatin(val) ? val : undefined);

  // Derived Simple Meaning (Arabic-only when explainAr; English when English translation active)
  const simpleMeaningText = explainAr
    ? safeStoredAr(storedRecord?.simpleMeaningAr) ||
      curatedEntry?.simpleExplanation ||
      arabicFallback!.simpleMeaningAr
    : storedRecord?.simpleMeaningEn ||
      curatedEntry?.simpleExplanation ||
      `Literal gloss: "${word.en}". ${decodedMorph.nounOrVerbClass} (${decodedMorph.posLabel})${word.root && rootMeaningText ? ` from root (${formatRootLetters(word.root)}): ${rootMeaningText.split(';')[0]}.` : '.'}`;

  // Meaning in This Verse
  const meaningInVerseText = explainAr
    ? safeStoredAr(storedRecord?.contextualMeaningAr) ||
      curatedEntry?.contextualMeaning ||
      arabicFallback!.contextualMeaningAr
    : storedRecord?.contextualMeaningEn ||
      curatedEntry?.contextualMeaning ||
      `In ${surah.nameSimple} ${ayah.k}, "${word.ar}" (${word.tr}) functions as a ${decodedMorph.wordType}${decodedMorph.caseEnding ? ` (${decodedMorph.caseEnding})` : ''}, conveying "${word.en}" within this verse.`;

  const verseTafsirFallback = explainAr
    ? verseTafsirs['16']?.text || verseTafsirs['14']?.text || verseMuyassarText || ''
    : verseTafsirs['169']?.text || verseTafsirs['16']?.text || verseTafsirs['14']?.text || verseTranslationPrimary || '';

  const tafsirAnalysisText = explainAr
    ? safeStoredAr(storedRecord?.tafsirAnalysisAr) ||
      curatedEntry?.tafsirAnalysis ||
      (verseTafsirFallback
        ? `خلاصة سياق الآية من التفسير الميسر والمأثور: ${verseTafsirFallback.slice(0, 340)}${verseTafsirFallback.length > 340 ? '...' : ''}`
        : arabicFallback!.tafsirSummaryAr)
    : storedRecord?.tafsirAnalysisEn ||
      curatedEntry?.tafsirAnalysis ||
      (verseTafsirFallback
        ? `Verse-level context from classical tafsir: ${verseTafsirFallback.slice(0, 340)}${verseTafsirFallback.length > 340 ? '...' : ''}`
        : 'Morphological & root breakdown derived from verified Corpus Quran linguistic data.');

  const patternText = explainAr
    ? safeStoredAr(storedRecord?.pattern) ||
      safeStoredAr(curatedEntry?.pattern) ||
      arabicFallback?.patternAr ||
      decodedMorph.verbForm ||
      decodedMorph.wordType
    : storedRecord?.pattern || curatedEntry?.pattern || decodedMorph.verbForm || decodedMorph.wordType;

  const irabText = explainAr
    ? safeStoredAr(storedRecord?.grammaticalRoleAr) ||
      curatedEntry?.grammaticalRole ||
      decodedMorph.summaryText
    : storedRecord?.grammaticalRoleEn ||
      curatedEntry?.grammaticalRole ||
      decodedMorph.summaryText;

  const alternativeMeanings = explainAr
    ? (storedRecord?.alternativeMeaningsAr || curatedEntry?.alternativeMeanings || []).filter(
        (alt) => !hasLatin(alt.meaning) && !hasLatin(alt.explanation),
      )
    : storedRecord?.alternativeMeaningsEn || curatedEntry?.alternativeMeanings || [];

  const verificationStatus = storedRecord?.status || curatedEntry?.status || 'data_imported';

  const handleCopyWord = async () => {
    const copyPayload = explainAr
      ? `${word.ar} — ${simpleMeaningText} [${toArabicDigits(word.id)}]`
      : `${word.ar} (${word.tr}) — ${word.en} [${word.id}]`;
    await navigator.clipboard.writeText(copyPayload).catch(() => undefined);
    setCopiedWord(true);
    window.setTimeout(() => setCopiedWord(false), 1800);
  };

  const handleDownloadWordCard = async () => {
    const subtitle = explainAr
      ? `${decodedMorph.posLabel}${word.root ? ` · جذر (${formatRootLetters(word.root)})` : ''}`
      : `${word.tr} — ${word.en}${word.root ? ` · Root (${formatRootLetters(word.root)})` : ''}`;

    const blob = await generateWordShareCardPng({
      arabicWord: word.ar,
      subtitle,
      simpleMeaning: simpleMeaningText,
      contextualMeaning: meaningInVerseText,
      tafsirSummary: tafsirAnalysisText,
      surahName: explainAr || isAr ? `سورة ${surah.nameArabic}` : `Surah ${surah.nameSimple}`,
      verseRef: explainAr || isAr ? `آية ${toArabicDigits(ayah.n)}` : ayah.k,
      isRtl: explainAr,
    });
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `al-bayan-word-${surah.id}-${ayah.n}-${word.pos}.png`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const visibleTafsirTabs = TAFSIR_TAB_ORDER.filter((tab) => !(explainAr && tab.id === 169));
  const rawSources =
    (explainAr ? storedRecord?.sourcesAr : storedRecord?.sourcesEn) ||
    storedRecord?.sources ||
    curatedEntry?.sources ||
    [];
  const displaySources = rawSources.map((src) => {
    if (!(explainAr || isAr)) return src;
    return {
      ...src,
      book: CITATION_BOOK_AR[src.book] || (hasLatin(src.book) ? 'مصدر تفسير ولغة معتمد' : src.book),
      author: CITATION_AUTHOR_AR[src.author] || (hasLatin(src.author) ? 'من أئمة التفسير واللغة' : src.author),
      section: hasLatin(src.section) ? `سورة ${surah.nameArabic} — آية ${toArabicDigits(ayah.n)}` : src.section,
    };
  });

  const activeTafsirObj = verseTafsirs[String(activeTafsirTab)];

  return (
    <>
      <aside
        aria-label={t.wordSelectedLabel}
        className={`no-print fixed inset-x-0 bottom-0 z-[75] max-h-[85vh] overflow-y-auto rounded-t-2xl border-t border-[var(--border-subtle)] bg-[var(--surface-card)] shadow-2xl ${
          isFullscreen
            ? 'md:sticky md:top-[12px] md:inset-auto md:h-[calc(100vh-112px)] md:max-h-none md:w-[340px] lg:w-[430px] xl:w-[460px] md:shrink-0 md:rounded-2xl md:border'
            : 'lg:sticky lg:top-[16px] lg:inset-auto lg:h-[calc(100vh-80px)] lg:max-h-none lg:w-[440px] lg:shrink-0 lg:rounded-2xl lg:border'
        }`}
      >
        {/* Sticky Panel Header with Word Identity & Simple/Advanced Mode Toggle */}
        <div className={`sticky top-0 z-10 border-b border-[var(--border-subtle)] bg-[var(--surface-card)]/95 px-4 py-3 backdrop-blur sm:px-5 sm:py-4`}>
          <div
            className={`mx-auto mb-2.5 h-1 w-10 rounded-full bg-[var(--border-subtle)] ${
              isFullscreen ? 'md:hidden' : 'lg:hidden'
            }`}
            aria-hidden="true"
          />
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
                <span>
                  {isAr ? `سورة ${surah.nameArabic} · آية ${toArabicDigits(ayah.n)}` : `${surah.nameSimple} ${ayah.k}`}
                </span>
                <span className="font-mono-code text-[11px] opacity-80">
                  {isAr || explainAr ? toArabicDigits(word.id) : word.id}
                </span>
              </div>
              {explainAr ? (
                <div className="space-y-2.5 pt-1">
                  <div className="py-1">
                    <span dir="rtl" className="inline-block font-quran-amiri text-3xl leading-[2.25] font-bold text-[var(--accent-primary)]">
                      {word.ar}
                    </span>
                  </div>
                  <div className="text-xs font-medium leading-relaxed text-[var(--text-secondary)]">
                    {decodedMorph.posLabel}
                    {word.root ? ` · جذر (${formatRootLetters(word.root)})` : ''}
                  </div>
                </div>
              ) : (
                <div className="space-y-2 pt-1">
                  <div className="flex flex-wrap items-baseline gap-3 py-1">
                    <span dir="rtl" className="inline-block font-quran-amiri text-3xl leading-[2.25] font-bold text-[var(--accent-primary)]">
                      {word.ar}
                    </span>
                    <span className="text-sm font-medium text-[var(--text-primary)]">{word.tr}</span>
                  </div>
                  <div className="text-sm leading-relaxed text-[var(--text-secondary)]">{word.en}</div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)]"
              aria-label={t.close}
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Action Bar: Audio, Save, Copy + Simple / Advanced Switcher */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onPlayWord(surah.id, ayah.n, word.pos)}
                className="flex items-center gap-1 rounded-lg bg-[var(--accent-soft)] px-2.5 py-1 text-xs font-medium text-[var(--accent-primary)] hover:opacity-90"
              >
                <Volume2 className="h-3.5 w-3.5" />
                <span>{t.playWordAudio}</span>
              </button>
              <button
                type="button"
                onClick={() => onPlayVerse(surah.id, ayah.n)}
                className="flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2 py-1 text-xs text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)]"
                title={t.playVerseAudio}
              >
                <Play className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onToggleSaveWord(simpleMeaningText)}
                className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-xs ${
                  isSavedWord
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                    : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)]'
                }`}
                title={isSavedWord ? t.savedWord : t.saveWord}
              >
                {isSavedWord ? <BookmarkCheck className="h-3.5 w-3.5" /> : <Bookmark className="h-3.5 w-3.5" />}
              </button>
              <button
                type="button"
                onClick={handleCopyWord}
                className="flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2 py-1 text-xs text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)]"
                title={t.copyWord}
              >
                <Copy className="h-3.5 w-3.5" />
                {copiedWord && <span className="text-[11px]">{t.copied}</span>}
              </button>
              <button
                type="button"
                onClick={handleDownloadWordCard}
                className="flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2 py-1 text-xs text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)]"
                title={t.wordShareCard}
              >
                <ImageIcon className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{t.wordShareCard}</span>
              </button>
            </div>

            <div className="flex rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-page)] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => onChangeMode('simple')}
                className={`rounded-md px-2.5 py-1 transition ${
                  mode === 'simple'
                    ? 'bg-[var(--surface-card)] font-medium text-[var(--accent-primary)] shadow-2xs'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                {t.simpleMode}
              </button>
              <button
                type="button"
                onClick={() => onChangeMode('advanced')}
                className={`rounded-md px-2.5 py-1 transition ${
                  mode === 'advanced'
                    ? 'bg-[var(--surface-card)] font-medium text-[var(--accent-primary)] shadow-2xs'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                {t.advancedMode}
              </button>
            </div>
          </div>
        </div>

        {/* Body Content */}
        <div className="space-y-5 p-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-sm sm:p-5">
          {/* SIMPLE MODE (and Steps 1–3 of Advanced Mode) */}
          <section className="space-y-2">
            <h3 className="text-xs font-semibold tracking-wide text-[var(--accent-primary)] uppercase">
              {mode === 'advanced' ? `1 · ${t.simpleMeaning}` : t.simpleMeaning}
            </h3>
            <p className="leading-relaxed text-[var(--text-primary)]">{simpleMeaningText}</p>
          </section>

          <section className="space-y-2 border-t border-[var(--border-subtle)]/70 pt-4">
            <h3 className="text-xs font-semibold tracking-wide text-[var(--accent-primary)] uppercase">
              {mode === 'advanced' ? `2 · ${t.meaningInVerse}` : t.meaningInVerse}
            </h3>
            <p className="leading-relaxed text-[var(--text-primary)]">{meaningInVerseText}</p>
          </section>

          {mode === 'simple' ? (
            <>
              <section className="space-y-2 border-t border-[var(--border-subtle)]/70 pt-4">
                <h3 className="text-xs font-semibold tracking-wide text-[var(--accent-primary)] uppercase">
                  {t.briefTafsir}
                </h3>
                <p className="leading-relaxed text-[var(--text-secondary)]">{tafsirAnalysisText}</p>
              </section>

              <div className="flex items-center justify-between border-t border-[var(--border-subtle)]/70 pt-4">
                <div className="text-xs text-[var(--text-secondary)]">
                  {word.root ? (
                    <span>
                      {t.arabicRoot}: <strong className="text-[var(--text-primary)]">{formatRootLetters(word.root)}</strong>
                    </span>
                  ) : (
                    <span>{decodedMorph.posLabel}</span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onChangeMode('advanced')}
                  className="text-xs font-medium text-[var(--accent-primary)] hover:underline"
                >
                  {isAr ? 'فتح التحليل الصرفي والمصادر ←' : 'Open Full Grammar & Tafsir →'}
                </button>
              </div>
            </>
          ) : (
            /* ADVANCED MODE — Complete 10-Section Scholarly Analysis */
            <div className="space-y-5">
              {/* 3. Arabic Root */}
              <section className="space-y-2 border-t border-[var(--border-subtle)]/70 pt-4">
                <div className="flex items-center justify-between">
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-[var(--accent-primary)] uppercase">
                    <GitBranch className="h-3.5 w-3.5" />
                    <span>3 · {t.arabicRoot}</span>
                  </h3>
                  {rootEntry && (
                    <span className="text-xs text-[var(--text-secondary)]">
                      {isAr
                        ? `${toArabicDigits(rootEntry.count)} موضعاً في القرآن`
                        : `${rootEntry.count} occurrences`}
                    </span>
                  )}
                </div>

                {word.root ? (
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-page)] p-3.5">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="font-quran-amiri text-2xl leading-[2.1] font-bold text-[var(--accent-primary)]">
                        {formatRootLetters(word.root)}
                      </span>
                      {word.lem && (
                        <span className="text-xs leading-relaxed text-[var(--text-secondary)]">
                          {isAr ? `الأصل/اللفظ: ${word.lem}` : `Lemma: ${word.lem}`}
                        </span>
                      )}
                    </div>
                    {rootMeaningText && (
                      <p className="mt-2.5 text-xs leading-relaxed text-[var(--text-secondary)]">{rootMeaningText}</p>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-[var(--text-secondary)]">{t.noRootParticle}</p>
                )}
              </section>

              {/* 4. Grammar & Morphology (Expandable Accordion) */}
              <section className="border-t border-[var(--border-subtle)]/70 pt-4">
                <button
                  type="button"
                  onClick={() => setGrammarOpen(!grammarOpen)}
                  className="flex w-full items-center justify-between text-start"
                >
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-[var(--accent-primary)] uppercase">
                    <Layers className="h-3.5 w-3.5" />
                    <span>4 · {t.grammarMorphology}</span>
                  </h3>
                  <span className="flex items-center gap-1 text-xs text-[var(--text-secondary)]">
                    <span>{decodedMorph.posLabel}</span>
                    {grammarOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                  </span>
                </button>

                <div className="mt-2 rounded-lg bg-[var(--surface-page)] px-3 py-2 text-xs text-[var(--text-secondary)]">
                  <strong className="text-[var(--text-primary)]">{t.irabLabel}:</strong> {irabText}
                </div>

                {grammarOpen && (
                  <div className="mt-3 space-y-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-page)] p-3.5 text-xs">
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div>
                        <span className="text-[var(--text-secondary)]">{t.wordType}:</span>{' '}
                        <strong className="text-[var(--text-primary)]">{decodedMorph.wordType}</strong>
                      </div>
                      <div>
                        <span className="text-[var(--text-secondary)]">{t.wordClass}:</span>{' '}
                        <strong className="text-[var(--text-primary)]">{decodedMorph.nounOrVerbClass}</strong>
                      </div>
                      <div>
                        <span className="text-[var(--text-secondary)]">{t.patternLabel}:</span>{' '}
                        <strong className="text-[var(--text-primary)]">{patternText}</strong>
                      </div>
                      {decodedMorph.verbForm && (
                        <div>
                          <span className="text-[var(--text-secondary)]">{t.verbForm}:</span>{' '}
                          <strong className="text-[var(--text-primary)]">{decodedMorph.verbForm}</strong>
                        </div>
                      )}
                      {decodedMorph.tenseOrMood && (
                        <div>
                          <span className="text-[var(--text-secondary)]">{t.tenseMood}:</span>{' '}
                          <strong className="text-[var(--text-primary)]">{decodedMorph.tenseOrMood}</strong>
                        </div>
                      )}
                      {decodedMorph.voice && (
                        <div>
                          <span className="text-[var(--text-secondary)]">{t.voice}:</span>{' '}
                          <strong className="text-[var(--text-primary)]">{decodedMorph.voice}</strong>
                        </div>
                      )}
                      {decodedMorph.personNumberGender && (
                        <div>
                          <span className="text-[var(--text-secondary)]">{t.personNumberGender}:</span>{' '}
                          <strong className="text-[var(--text-primary)]">{decodedMorph.personNumberGender}</strong>
                        </div>
                      )}
                      {decodedMorph.caseEnding && (
                        <div>
                          <span className="text-[var(--text-secondary)]">{t.caseEnding}:</span>{' '}
                          <strong className="text-[var(--text-primary)]">{decodedMorph.caseEnding}</strong>
                        </div>
                      )}
                    </div>

                    {decodedMorph.prefixes.length > 0 && (
                      <div>
                        <span className="text-[var(--text-secondary)]">{t.prefixes}:</span>{' '}
                        <span className="text-[var(--text-primary)]">{decodedMorph.prefixes.join(' · ')}</span>
                      </div>
                    )}
                    {decodedMorph.suffixes.length > 0 && (
                      <div>
                        <span className="text-[var(--text-secondary)]">{t.suffixes}:</span>{' '}
                        <span className="text-[var(--text-primary)]">{decodedMorph.suffixes.join(' · ')}</span>
                      </div>
                    )}

                    <div className="border-t border-[var(--border-subtle)] pt-2">
                      <div className="mb-1.5 font-medium text-[var(--text-secondary)]">{t.segmentsBreakdown}</div>
                      <div className="space-y-1.5">
                        {decodedMorph.segmentDetails.map((seg, i) => (
                          <div key={i} className="flex items-center justify-between gap-2 rounded bg-[var(--surface-card)] px-2.5 py-1.5">
                            <span className="font-quran-amiri text-base leading-[2.0] font-semibold text-[var(--accent-primary)]">{seg.ar}</span>
                            <span className="text-[var(--text-secondary)]">{seg.summary}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </section>

              {/* 5. Different Meanings & Disambiguation */}
              <section className="space-y-2 border-t border-[var(--border-subtle)]/70 pt-4">
                <h3 className="text-xs font-semibold tracking-wide text-[var(--accent-primary)] uppercase">
                  5 · {t.differentMeanings}
                </h3>
                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-page)] p-3 text-xs">
                  <div className="font-medium text-[var(--text-primary)]">{t.primaryMeaning}</div>
                  <p className="mt-1 text-[var(--text-secondary)]">{meaningInVerseText}</p>
                </div>
                {alternativeMeanings.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-medium text-[var(--text-secondary)]">{t.alternativeMeanings}</div>
                    {alternativeMeanings.map((alt, i) => (
                      <div key={i} className="rounded-lg border border-[var(--border-subtle)] p-2.5 text-xs">
                        <div className="font-medium text-[var(--text-primary)]">{alt.meaning}</div>
                        <div className="mt-0.5 text-[var(--text-secondary)]">{alt.explanation}</div>
                      </div>
                    ))}
                  </div>
                )}
                {(explainAr ? safeStoredAr(storedRecord?.scholarlyDifferencesAr) : storedRecord?.scholarlyDifferencesEn) && (
                  <p className="rounded-lg bg-[var(--surface-elevated)]/70 p-2.5 text-xs text-[var(--text-secondary)]">
                    <strong className="text-[var(--text-primary)]">{t.scholarlyDifferences}:</strong>{' '}
                    {explainAr ? safeStoredAr(storedRecord?.scholarlyDifferencesAr) : storedRecord?.scholarlyDifferencesEn}
                  </p>
                )}
              </section>

              {/* 6. Tafsir of Selected Word + Live Classical Sources */}
              <section className="space-y-3 border-t border-[var(--border-subtle)]/70 pt-4">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-[var(--accent-primary)] uppercase">
                  <BookOpen className="h-3.5 w-3.5" />
                  <span>6 · {t.tafsirOfWord}</span>
                </h3>

                <p className="leading-relaxed text-[var(--text-primary)]">{tafsirAnalysisText}</p>

                {(explainAr ? safeStoredAr(storedRecord?.uncertaintiesAr) : storedRecord?.uncertaintiesEn) && (
                  <p className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-page)] p-2.5 text-xs text-[var(--text-secondary)]">
                    <strong>{t.uncertaintiesNote}:</strong>{' '}
                    {explainAr ? safeStoredAr(storedRecord?.uncertaintiesAr) : storedRecord?.uncertaintiesEn}
                  </p>
                )}

                {/* Live Classical Source Tabs */}
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-page)] p-3">
                  <div className="mb-2 text-[11px] text-[var(--text-secondary)]">{t.verseLevelNotice}</div>
                  <div className="mb-2.5 flex flex-wrap gap-1 border-b border-[var(--border-subtle)] pb-2">
                    {visibleTafsirTabs.map((tab) => {
                      const available = Boolean(verseTafsirs[String(tab.id)]);
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setActiveTafsirTab(tab.id)}
                          className={`rounded-md px-2 py-1 text-[11px] transition ${
                            activeTafsirTab === tab.id
                              ? 'bg-[var(--accent-primary)] font-medium text-white'
                              : available
                                ? 'bg-[var(--surface-card)] text-[var(--text-primary)] hover:bg-[var(--surface-elevated)]'
                                : 'text-[var(--text-secondary)] opacity-50'
                          }`}
                        >
                          {isAr ? tab.ar : tab.en}
                        </button>
                      );
                    })}
                  </div>
                  <div
                    dir={activeTafsirTab === 169 ? 'ltr' : 'rtl'}
                    className="max-h-56 overflow-y-auto text-xs leading-relaxed text-[var(--text-primary)]"
                  >
                    {activeTafsirObj ? (
                      <>
                        <div className="mb-1.5 font-semibold text-[var(--accent-primary)]">
                          {isAr ? activeTafsirObj.nameAr : activeTafsirObj.nameEn} —{' '}
                          {isAr ? activeTafsirObj.authorAr : activeTafsirObj.authorEn}
                        </div>
                        <p className="whitespace-pre-line">{activeTafsirObj.text}</p>
                      </>
                    ) : (
                      <p className="text-[var(--text-secondary)]">
                        {isAr ? 'اختر مصدراً متاحاً أو اتصل بالشبكة لتحميل نص التفسير.' : 'Select an available tafsir source or connect to load verse passage.'}
                      </p>
                    )}
                  </div>
                </div>
              </section>

              {/* 7. Other Quranic Occurrences (Exact Word + Same Root) */}
              <section className="space-y-3 border-t border-[var(--border-subtle)]/70 pt-4">
                <h3 className="text-xs font-semibold tracking-wide text-[var(--accent-primary)] uppercase">
                  7 · {t.otherOccurrences}
                </h3>

                {(exactOccurrences.length > 0 || lemmaOccurrences.length > 0) && (
                  <div className="space-y-1.5">
                    <div className="text-xs font-medium text-[var(--text-secondary)]">{t.exactOccurrences}</div>
                    <div className="flex max-h-40 flex-wrap gap-2 overflow-y-auto py-0.5">
                      {[...exactOccurrences, ...lemmaOccurrences].slice(0, 18).map((occ) => (
                        <button
                          key={occ.id}
                          type="button"
                          onClick={() => onJumpToWordId(occ.id)}
                          className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--surface-page)] px-2.5 py-1 text-xs hover:border-[var(--accent-primary)] hover:bg-[var(--accent-soft)]"
                        >
                          <span className="font-quran-amiri text-sm leading-[2.0] text-[var(--accent-primary)]">{occ.ar}</span>
                          <span className="font-mono-code text-[11px] text-[var(--text-secondary)]">
                            ({isAr || explainAr ? toArabicDigits(occ.verseKey) : occ.verseKey})
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {rootEntry && rootEntry.refs.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-xs font-medium text-[var(--text-secondary)]">
                      {t.sameRootOccurrences} ({isAr || explainAr ? toArabicDigits(rootEntry.count) : rootEntry.count})
                    </div>
                    <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto">
                      {rootEntry.refs.slice(0, 24).map((refWordId) => {
                        const parsed = parseWordId(refWordId);
                        if (!parsed || refWordId === word.id) return null;
                        const sMeta = metadata?.surahs.find((s) => s.id === parsed.surahId);
                        return (
                          <button
                            key={refWordId}
                            type="button"
                            onClick={() => onJumpToWordId(refWordId)}
                            className="rounded-md border border-[var(--border-subtle)] px-2 py-1 text-[11px] text-[var(--text-primary)] hover:border-[var(--accent-primary)] hover:bg-[var(--accent-soft)]"
                          >
                            {isAr
                              ? `${sMeta?.nameArabic || parsed.surahId} (${toArabicDigits(parsed.ayahNumber)})`
                              : `${sMeta?.nameSimple || parsed.surahId} ${parsed.surahId}:${parsed.ayahNumber}`}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </section>

              {/* 8. Related Words */}
              <section className="space-y-2 border-t border-[var(--border-subtle)]/70 pt-4">
                <h3 className="text-xs font-semibold tracking-wide text-[var(--accent-primary)] uppercase">
                  8 · {t.relatedWords}
                </h3>
                <div className="flex flex-wrap gap-1.5">
                  {Array.from(
                    new Set([
                      ...(rootEntry?.lems || []),
                      ...((storedRecord?.relatedWords || []).filter((rw) => !(explainAr && hasLatin(rw)))),
                    ]),
                  )
                    .slice(0, 14)
                    .map((lem) => (
                      <button
                        key={lem}
                        type="button"
                        onClick={() => onJumpToVerseKey(ayah.k)}
                        className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-page)] px-3 py-1 font-quran-amiri text-base leading-[2.0] text-[var(--text-primary)]"
                      >
                        {lem}
                      </button>
                    ))}
                  {!rootEntry?.lems?.length &&
                    !(storedRecord?.relatedWords || []).some((rw) => !(explainAr && hasLatin(rw))) && (
                      <span className="text-xs text-[var(--text-secondary)]">
                        {isAr ? 'كلمة وظيفية غير مشتقة من جذر ثلاثي.' : 'Functional particle without triliteral derivatives.'}
                      </span>
                    )}
                </div>
              </section>

              {/* 9. Traceable References & Editorial Verification Status */}
              <section className="space-y-2.5 border-t border-[var(--border-subtle)]/70 pt-4">
                <div className="flex items-center justify-between">
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-[var(--accent-primary)] uppercase">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    <span>9 · {t.referencesAndStatus}</span>
                  </h3>
                  <span className="rounded-md bg-[var(--surface-elevated)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-primary)]">
                    {REVIEW_STATUS_LABELS[verificationStatus][language]}
                  </span>
                </div>

                <ul className="space-y-1 text-xs text-[var(--text-secondary)]">
                  <li>
                    {isAr || explainAr
                      ? `• النص العثماني لمصحف التنزيل ومدونة التحليل الصرفي للقرآن الكريم — ${toArabicDigits(word.id)}`
                      : `• Tanzil Uthmani Script & Quranic Arabic Corpus v0.4 (University of Leeds) — ${word.id}`}
                  </li>
                  {displaySources.map((src, idx) => (
                    <li key={idx}>
                      • <strong>{src.book}</strong> ({src.author}) — {src.section} [
                      {src.scope === 'word'
                        ? isAr
                          ? 'تحليل كلمة'
                          : 'word-level'
                        : isAr
                          ? 'سياق آية'
                          : 'verse-level'}
                      ]
                    </li>
                  ))}
                </ul>

                <button
                  type="button"
                  onClick={() => setReviewModalOpen(true)}
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-page)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-elevated)]"
                >
                  {t.reviewWordBtn}
                </button>
              </section>
            </div>
          )}
        </div>
      </aside>

      <ScholarlyReviewModal
        open={reviewModalOpen}
        language={language}
        word={word}
        record={storedRecord}
        onClose={() => setReviewModalOpen(false)}
        onSaved={(updated) => setStoredRecord(updated)}
      />
    </>
  );
}
