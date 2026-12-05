import {ArrowUpRight, BookOpen, Compass, GitBranch, Layers, Search} from 'lucide-react';
import {useMemo, useState} from 'react';
import type {
  QuranMetadata,
  QuranUthmaniDataset,
  RootIndexEntry,
  TranslationDataset,
  UILanguage,
} from '../types/quran';
import {
  formatRootLetters,
  normalizeArabicSearch,
  parseVerseKey,
  stripLeadingBismillah,
  toArabicDigits,
} from '../lib/arabic';
import {UI_COPY} from '../lib/i18n';
import {QURAN_TOPICS} from '../lib/quranData';

interface SearchViewProps {
  language: UILanguage;
  uthmani: QuranUthmaniDataset;
  metadata: QuranMetadata;
  primaryTranslation: TranslationDataset | null;
  englishTranslation: TranslationDataset | null;
  arabicMuyassar: TranslationDataset | null;
  rootsIndex: Record<string, RootIndexEntry>;
  rootMeaningsAr: Record<string, string>;
  rootMeaningsEn: Record<string, string>;
  onJumpToVerse: (surahId: number, ayahNum: number) => void;
  onJumpToWordId: (wordId: string) => void;
}

type SearchFilter = 'all' | 'arabic' | 'translation' | 'roots' | 'topics';

export function SearchView({
  language,
  uthmani,
  metadata,
  primaryTranslation,
  englishTranslation,
  arabicMuyassar,
  rootsIndex,
  rootMeaningsAr,
  rootMeaningsEn,
  onJumpToVerse,
  onJumpToWordId,
}: SearchViewProps) {
  const isAr = language === 'ar';
  const t = UI_COPY[language];

  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<SearchFilter>('all');

  const surahMap = useMemo(() => new Map(metadata.surahs.map((s) => [s.id, s])), [metadata]);

  const directVerse = useMemo(() => parseVerseKey(query), [query]);
  const hasEnglishQuery = useMemo(() => /[A-Za-z]{2,}/.test(query.trim()), [query]);

  const matchingSurahs = useMemo(() => {
    const q = query.trim().toLowerCase();
    const qNorm = normalizeArabicSearch(query);
    if (!q) return [];
    return metadata.surahs
      .filter(
        (s) =>
          String(s.id) === q ||
          s.nameSimple.toLowerCase().includes(q) ||
          s.translatedName.toLowerCase().includes(q) ||
          (qNorm.length > 0 && normalizeArabicSearch(s.nameArabic).includes(qNorm)),
      )
      .slice(0, 6);
  }, [metadata, query]);

  const matchingRoots = useMemo(() => {
    const qNorm = normalizeArabicSearch(query).replace(/\s+/g, '');
    const qLower = query.trim().toLowerCase();
    if (!query.trim()) return [];
    const results: Array<{root: string; entry: RootIndexEntry; meaning: string}> = [];
    for (const [root, entry] of Object.entries(rootsIndex)) {
      const mAr = rootMeaningsAr[root] || '';
      const mEn = rootMeaningsEn[root] || '';
      const matchedArabicRoot = qNorm.length > 0 && normalizeArabicSearch(root).includes(qNorm);
      const matchedEnMeaning = qLower.length >= 2 && mEn.toLowerCase().includes(qLower);
      const matchedArMeaning = qNorm.length >= 2 && normalizeArabicSearch(mAr).includes(qNorm);

      if (matchedArabicRoot || matchedEnMeaning || matchedArMeaning) {
        const displayMeaning = hasEnglishQuery ? mEn || mAr : isAr ? mAr || mEn : mEn || mAr;
        results.push({root, entry, meaning: displayMeaning});
        if (results.length >= 16) break;
      }
    }
    return results;
  }, [query, rootsIndex, rootMeaningsAr, rootMeaningsEn, hasEnglishQuery, isAr]);

  const matchingArabicVerses = useMemo(() => {
    const qNorm = normalizeArabicSearch(query);
    if (qNorm.length < 2 || (filter !== 'all' && filter !== 'arabic')) return [];
    const exactHits: Array<{surahId: number; ayahNum: number; verseKey: string; text: string}> = [];
    const partialHits: Array<{surahId: number; ayahNum: number; verseKey: string; text: string}> = [];

    for (const surah of uthmani.surahs) {
      for (const ayah of surah.ayahs) {
        const cleanText = stripLeadingBismillah(surah.id, ayah.n, ayah.t);
        const norm = normalizeArabicSearch(cleanText);
        if (norm.includes(qNorm)) {
          const item = {surahId: surah.id, ayahNum: ayah.n, verseKey: ayah.k, text: cleanText};
          const tokens = norm.split(' ');
          if (tokens.includes(qNorm)) {
            exactHits.push(item);
          } else {
            partialHits.push(item);
          }
          if (exactHits.length >= 60) break;
        }
      }
      if (exactHits.length >= 60) break;
    }
    return [...exactHits, ...partialHits].slice(0, 60);
  }, [query, filter, uthmani]);

  const matchingTranslationVerses = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2 || (filter !== 'all' && filter !== 'translation')) return [];

    // When user types an English word (even in Arabic UI), search English translation; otherwise search primary translation
    const sourceDataset = hasEnglishQuery
      ? primaryTranslation?.language === 'en'
        ? primaryTranslation
        : englishTranslation || primaryTranslation
      : primaryTranslation;

    if (!sourceDataset) return [];

    const arabicLookup = new Map<string, string>();
    for (const s of uthmani.surahs) {
      for (const a of s.ayahs) {
        arabicLookup.set(a.k, stripLeadingBismillah(s.id, a.n, a.t));
      }
    }

    const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const wholeWordRe = new RegExp(`\\b${escaped}\\b`, 'i');
    const exactHits: Array<{
      surahId: number;
      ayahNum: number;
      verseKey: string;
      arabic: string;
      translated: string;
      muyassarAr?: string;
    }> = [];
    const partialHits: typeof exactHits = [];

    for (const [vk, text] of Object.entries(sourceDataset.verses)) {
      if (text.toLowerCase().includes(q)) {
        const [sId, aNum] = vk.split(':').map(Number);
        const muyassar = arabicMuyassar?.verses[vk];
        const hit = {
          surahId: sId,
          ayahNum: aNum,
          verseKey: vk,
          arabic: arabicLookup.get(vk) || '',
          translated: text,
          muyassarAr: muyassar && muyassar !== text ? muyassar : undefined,
        };
        if (wholeWordRe.test(text)) {
          exactHits.push(hit);
        } else {
          partialHits.push(hit);
        }
        if (exactHits.length >= 60) break;
      }
    }
    return [...exactHits, ...partialHits].slice(0, 60);
  }, [query, filter, hasEnglishQuery, primaryTranslation, englishTranslation, arabicMuyassar, uthmani]);

  const matchingTopics = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return QURAN_TOPICS;
    return QURAN_TOPICS.filter(
      (tp) => tp.ar.includes(query.trim()) || tp.en.toLowerCase().includes(q) || tp.query.includes(q),
    );
  }, [query]);

  return (
    <div className="mx-auto max-w-[920px] space-y-5 pb-36 sm:space-y-6 sm:pb-28">
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-4 shadow-xs sm:p-5">
        <div className="relative">
          <Search className="pointer-events-none absolute top-3.5 start-3.5 h-5 w-5 text-[var(--text-secondary)]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.searchPlaceholder}
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-page)] py-3 ps-11 pe-4 text-base text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
            autoFocus
          />
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
          {([
            {id: 'all', label: t.searchAll},
            {id: 'arabic', label: t.searchArabic},
            {id: 'translation', label: t.searchTranslation},
            {id: 'roots', label: t.searchRoots},
            {id: 'topics', label: t.searchTopics},
          ] as const).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`rounded-lg px-3 py-1.5 font-medium transition ${
                filter === tab.id
                  ? 'bg-[var(--accent-primary)] text-white'
                  : 'bg-[var(--surface-page)] text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Direct Verse Reference Match */}
      {directVerse && (
        <button
          type="button"
          onClick={() => onJumpToVerse(directVerse.surahId, directVerse.ayahNumber)}
          className="flex w-full items-center justify-between rounded-xl border border-[var(--accent-primary)] bg-[var(--accent-soft)] p-4 text-start"
        >
          <div>
            <div className="text-xs font-semibold text-[var(--accent-primary)]">
              {isAr ? 'انتقال مباشر إلى الآية' : 'Direct Verse Match'}
            </div>
            <div className="mt-0.5 text-base font-medium text-[var(--text-primary)]">
              {isAr
                ? `سورة ${surahMap.get(directVerse.surahId)?.nameArabic} · آية ${toArabicDigits(directVerse.ayahNumber)}`
                : `Surah ${surahMap.get(directVerse.surahId)?.nameSimple} ${directVerse.surahId}:${directVerse.ayahNumber}`}
            </div>
          </div>
          <ArrowUpRight className="h-5 w-5 text-[var(--accent-primary)]" />
        </button>
      )}

      {/* Surah Matches */}
      {matchingSurahs.length > 0 && (
        <section className="space-y-2">
          <h2 className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)] uppercase">
            <Compass className="h-3.5 w-3.5" />
            <span>{isAr ? 'السور المطابقة' : 'Matching Surahs'}</span>
          </h2>
          <div className="grid gap-2 sm:grid-cols-2">
            {matchingSurahs.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => onJumpToVerse(s.id, 1)}
                className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] px-4 py-3 text-start hover:border-[var(--accent-primary)]"
              >
                <div>
                  <div className="font-medium text-[var(--text-primary)]">
                    {isAr ? `سورة ${s.nameArabic}` : s.nameSimple}
                  </div>
                  <div className="text-xs text-[var(--text-secondary)]">
                    {isAr
                      ? `${s.revelationPlace === 'makkah' ? t.makkah : t.madinah} · ${toArabicDigits(s.versesCount)} ${t.versesCount}`
                      : `${s.translatedName} · ${s.versesCount} ${t.versesCount}`}
                  </div>
                </div>
                <span className="font-quran-amiri text-xl text-[var(--accent-primary)]">{s.nameArabic}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Quranic Topics */}
      {(filter === 'all' || filter === 'topics') && matchingTopics.length > 0 && (
        <section className="space-y-3">
          <h2 className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)] uppercase">
            <Layers className="h-3.5 w-3.5" />
            <span>{t.searchTopics}</span>
          </h2>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {matchingTopics.map((topic) => (
              <div
                key={topic.id}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-4"
              >
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setQuery(topic.query)}
                    className="font-medium text-[var(--text-primary)] hover:text-[var(--accent-primary)]"
                  >
                    {isAr ? topic.ar : topic.en}
                  </button>
                  <button
                    type="button"
                    onClick={() => setQuery(topic.query)}
                    className="text-xs text-[var(--accent-primary)] hover:underline"
                  >
                    {isAr ? 'بحث الجذر' : 'Search term'}
                  </button>
                </div>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {topic.refs.map((vk) => {
                    const [sId, aNum] = vk.split(':').map(Number);
                    const sMeta = surahMap.get(sId);
                    return (
                      <button
                        key={vk}
                        type="button"
                        onClick={() => onJumpToVerse(sId, aNum)}
                        className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-page)] px-2 py-1 text-xs hover:border-[var(--accent-primary)]"
                      >
                        {isAr ? `${sMeta?.nameArabic} (${toArabicDigits(aNum)})` : `${sMeta?.nameSimple} ${vk}`}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Arabic Roots Matches */}
      {(filter === 'all' || filter === 'roots') && matchingRoots.length > 0 && (
        <section className="space-y-2.5">
          <h2 className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)] uppercase">
            <GitBranch className="h-3.5 w-3.5" />
            <span>{t.searchRoots}</span>
          </h2>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {matchingRoots.map((item) => (
              <div key={item.root} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-4">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-quran-amiri text-2xl leading-[2.1] font-bold text-[var(--accent-primary)]">
                    {formatRootLetters(item.root)}
                  </span>
                  <span className="text-xs text-[var(--text-secondary)]">
                    {isAr ? `${toArabicDigits(item.entry.count)} موضع` : `${item.entry.count} hits`}
                  </span>
                </div>
                {item.meaning && <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">{item.meaning}</p>}
                <div className="mt-2.5 flex flex-wrap gap-1">
                  {item.entry.refs.slice(0, 6).map((wordId) => {
                    const [sId, aNum] = wordId.split(':').map(Number);
                    return (
                      <button
                        key={wordId}
                        type="button"
                        onClick={() => onJumpToWordId(wordId)}
                        className="rounded border border-[var(--border-subtle)] px-2 py-0.5 font-mono-code text-[11px] hover:border-[var(--accent-primary)]"
                      >
                        {isAr ? `${toArabicDigits(sId)}:${toArabicDigits(aNum)}` : `${sId}:${aNum}`}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Quran Arabic Text Hits */}
      {matchingArabicVerses.length > 0 && (
        <section className="space-y-2.5">
          <h2 className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)] uppercase">
            <BookOpen className="h-3.5 w-3.5" />
            <span>
              {t.searchArabic} ({matchingArabicVerses.length})
            </span>
          </h2>
          <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)]">
            {matchingArabicVerses.map((hit) => {
              const sMeta = surahMap.get(hit.surahId);
              return (
                <button
                  key={hit.verseKey}
                  type="button"
                  onClick={() => onJumpToVerse(hit.surahId, hit.ayahNum)}
                  className="block w-full p-4 text-start hover:bg-[var(--surface-elevated)]/60"
                >
                  <div className="mb-1 flex items-center justify-between text-xs text-[var(--accent-primary)]">
                    <span className="font-medium">
                      {isAr
                        ? `سورة ${sMeta?.nameArabic} · الآية ${toArabicDigits(hit.ayahNum)}`
                        : `Surah ${sMeta?.nameSimple} ${hit.verseKey}`}
                    </span>
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </div>
                  <p dir="rtl" className="font-quran-amiri text-xl leading-loose text-[var(--text-primary)]">
                    {hit.text}
                  </p>
                  {primaryTranslation?.verses[hit.verseKey] && (
                    <p className="mt-1 text-xs text-[var(--text-secondary)]">
                      {primaryTranslation.verses[hit.verseKey]}
                    </p>
                  )}
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Translation & Tafsir Text Hits */}
      {matchingTranslationVerses.length > 0 && (
        <section className="space-y-2.5">
          <h2 className="text-xs font-semibold text-[var(--text-secondary)] uppercase">
            {t.searchTranslation} ({matchingTranslationVerses.length})
          </h2>
          <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)]">
            {matchingTranslationVerses.map((hit) => {
              const sMeta = surahMap.get(hit.surahId);
              return (
                <button
                  key={hit.verseKey}
                  type="button"
                  onClick={() => onJumpToVerse(hit.surahId, hit.ayahNum)}
                  className="block w-full p-4 text-start hover:bg-[var(--surface-elevated)]/60"
                >
                  <div className="mb-1 text-xs font-medium text-[var(--accent-primary)]">
                    {isAr
                      ? `سورة ${sMeta?.nameArabic} · الآية ${toArabicDigits(hit.ayahNum)}`
                      : `Surah ${sMeta?.nameSimple} ${hit.verseKey}`}
                  </div>
                  <p dir="rtl" className="font-quran-amiri text-lg leading-loose text-[var(--text-primary)]">
                    {hit.arabic}
                  </p>
                  <p
                    dir={hasEnglishQuery ? 'ltr' : isAr ? 'rtl' : 'ltr'}
                    className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]"
                  >
                    {hit.translated}
                  </p>
                  {hit.muyassarAr && (
                    <p dir="rtl" className="mt-1.5 rounded-lg bg-[var(--surface-page)] px-2.5 py-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                      <strong className="text-[var(--accent-primary)]">التفسير الميسر:</strong> {hit.muyassarAr}
                    </p>
                  )}
                </button>
              );
            })}
          </div>
        </section>
      )}

      {query.trim().length >= 2 &&
        !directVerse &&
        matchingSurahs.length === 0 &&
        matchingRoots.length === 0 &&
        matchingArabicVerses.length === 0 &&
        matchingTranslationVerses.length === 0 && (
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-8 text-center text-sm text-[var(--text-secondary)]">
            {t.searchNoResults}
          </div>
        )}
    </div>
  );
}
