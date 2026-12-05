import {BookOpen, Bookmark, Layers, Search, X} from 'lucide-react';
import {useMemo, useState} from 'react';
import type {QuranMetadata, UILanguage} from '../types/quran';
import {SAJDAH_VERSE_KEYS, normalizeArabicSearch, parseVerseKey, toArabicDigits} from '../lib/arabic';
import {UI_COPY} from '../lib/i18n';

interface NavigationDrawerProps {
  open: boolean;
  language: UILanguage;
  metadata: QuranMetadata | null;
  currentSurahId: number;
  currentPage: number;
  onClose: () => void;
  onGoToVerse: (surahId: number, ayahNumber: number) => void;
  onGoToPage: (pageNumber: number) => void;
}

type IndexTab = 'surahs' | 'juz' | 'hizb' | 'page' | 'sajdah';

export function NavigationDrawer({
  open,
  language,
  metadata,
  currentSurahId,
  currentPage,
  onClose,
  onGoToVerse,
  onGoToPage,
}: NavigationDrawerProps) {
  const [tab, setTab] = useState<IndexTab>('surahs');
  const [filterText, setFilterText] = useState('');
  const [revelationFilter, setRevelationFilter] = useState<'all' | 'makkah' | 'madinah'>('all');
  const [pageInput, setPageInput] = useState(String(currentPage));
  const [verseInput, setVerseInput] = useState('');

  const t = UI_COPY[language];
  const isAr = language === 'ar';

  const filteredSurahs = useMemo(() => {
    if (!metadata) return [];
    const q = filterText.trim().toLowerCase();
    const qNorm = normalizeArabicSearch(filterText);

    return metadata.surahs.filter((s) => {
      if (revelationFilter !== 'all' && s.revelationPlace !== revelationFilter) return false;
      if (!q) return true;
      return (
        String(s.id) === q ||
        s.nameSimple.toLowerCase().includes(q) ||
        s.translatedName.toLowerCase().includes(q) ||
        normalizeArabicSearch(s.nameArabic).includes(qNorm)
      );
    });
  }, [metadata, filterText, revelationFilter]);

  const sajdahList = useMemo(() => Array.from(SAJDAH_VERSE_KEYS), []);

  if (!open) return null;

  const handleQuickJump = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseVerseKey(verseInput);
    if (parsed) {
      onGoToVerse(parsed.surahId, parsed.ayahNumber);
      onClose();
      return;
    }
    const p = Number(pageInput);
    if (Number.isInteger(p) && p >= 1 && p <= 604) {
      onGoToPage(p);
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex">
      <div className="fixed inset-0 bg-black/45 backdrop-blur-xs" onClick={onClose} aria-hidden="true" />
      <aside
        aria-label={t.navIndex}
        className={`relative z-10 flex h-full w-full max-w-md flex-col border-[var(--border-subtle)] bg-[var(--surface-card)] shadow-2xl ${
          isAr ? 'border-l' : 'border-r'
        }`}
      >
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3 sm:px-5 sm:py-4">
          <h2 className="font-display text-base font-semibold text-[var(--text-primary)] sm:text-lg">{t.navIndex}</h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)]"
            aria-label={t.close}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Sub-tabs */}
        <div className="grid grid-cols-5 border-b border-[var(--border-subtle)] bg-[var(--surface-elevated)]/60 text-[11px] font-medium sm:text-xs">
          {[
            {id: 'surahs' as const, label: isAr ? 'السور' : 'Surahs'},
            {id: 'juz' as const, label: isAr ? 'الأجزاء' : 'Juz'},
            {id: 'hizb' as const, label: isAr ? 'الأحزاب' : 'Hizb/Rub'},
            {id: 'page' as const, label: isAr ? 'صفحة' : 'Page/Ayah'},
            {id: 'sajdah' as const, label: isAr ? 'السجدات' : 'Sajdah'},
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`border-b-2 px-1 py-2.5 text-center transition-colors ${
                tab === item.id
                  ? 'border-[var(--accent-primary)] font-semibold text-[var(--accent-primary)]'
                  : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {tab === 'surahs' && (
            <div className="space-y-3">
              <div className="relative">
                <Search className="pointer-events-none absolute top-2.5 start-3 h-4 w-4 text-[var(--text-secondary)]" />
                <input
                  type="text"
                  value={filterText}
                  onChange={(e) => setFilterText(e.target.value)}
                  placeholder={isAr ? 'ابحث باسم السورة أو رقمها...' : 'Filter Surah name or number...'}
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-page)] py-2 ps-9 pe-3 text-sm text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-1.5 text-xs">
                {[
                  {id: 'all' as const, label: isAr ? 'الكل (١١٤)' : 'All (114)'},
                  {id: 'makkah' as const, label: t.makkah},
                  {id: 'madinah' as const, label: t.madinah},
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setRevelationFilter(f.id)}
                    className={`rounded-md px-2.5 py-1 transition ${
                      revelationFilter === f.id
                        ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)] font-medium'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="divide-y divide-[var(--border-subtle)]/70">
                {filteredSurahs.map((s) => {
                  const isActive = s.id === currentSurahId;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => {
                        onGoToVerse(s.id, 1);
                        onClose();
                      }}
                      className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-start transition ${
                        isActive ? 'bg-[var(--accent-soft)]' : 'hover:bg-[var(--surface-elevated)]'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-secondary)]">
                          {isAr ? toArabicDigits(s.id) : s.id}
                        </span>
                        <div>
                          <div className="font-medium text-[var(--text-primary)]">
                            {isAr ? `سورة ${s.nameArabic}` : `${s.nameSimple}`}
                          </div>
                          <div className="text-xs text-[var(--text-secondary)]">
                            {isAr
                              ? `${s.revelationPlace === 'makkah' ? t.makkah : t.madinah} · ${toArabicDigits(s.versesCount)} ${t.versesCount} · ص ${toArabicDigits(s.pages[0])}`
                              : `${s.translatedName} · ${s.versesCount} ${t.versesCount} · P.${s.pages[0]}`}
                          </div>
                        </div>
                      </div>
                      <span className="font-quran-amiri text-xl text-[var(--accent-primary)]">{s.nameArabic}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'juz' && metadata && (
            <div className="space-y-2">
              {metadata.juzs.map((j) => {
                const startSurah = metadata.surahs.find((s) => s.id === j.startSurah);
                return (
                  <button
                    key={j.juz}
                    type="button"
                    onClick={() => {
                      onGoToVerse(j.startSurah, j.startAyah);
                      onClose();
                    }}
                    className="flex w-full items-center justify-between rounded-lg border border-[var(--border-subtle)] p-3 text-start hover:bg-[var(--surface-elevated)]"
                  >
                    <div>
                      <div className="font-medium text-[var(--text-primary)]">
                        {isAr ? `${t.juz} ${toArabicDigits(j.juz)}` : `${t.juz} ${j.juz}`}
                      </div>
                      <div className="text-xs text-[var(--text-secondary)]">
                        {isAr
                          ? `يبدأ من سورة ${startSurah?.nameArabic || ''} (${toArabicDigits(j.startAyah)}) — ص ${toArabicDigits(j.firstPage)}`
                          : `Starts ${startSurah?.nameSimple || ''} ${j.startVerseKey} · P.${j.firstPage}`}
                      </div>
                    </div>
                    <Layers className="h-4 w-4 text-[var(--text-secondary)]" />
                  </button>
                );
              })}
            </div>
          )}

          {tab === 'hizb' && metadata && (
            <div className="space-y-1.5">
              {metadata.hizbQuarters.map((hq) => {
                const s = metadata.surahs.find((item) => item.id === hq.surah);
                return (
                  <button
                    key={hq.quarter}
                    type="button"
                    onClick={() => {
                      onGoToVerse(hq.surah, hq.ayah);
                      onClose();
                    }}
                    className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-start hover:bg-[var(--surface-elevated)]"
                  >
                    <div className="text-sm">
                      <span className="font-medium text-[var(--text-primary)]">
                        {isAr
                          ? `${t.hizb} ${toArabicDigits(hq.hizb)} · ${t.rub} ${toArabicDigits(hq.rubInHizb)}`
                          : `${t.hizb} ${hq.hizb} · Quarter ${hq.rubInHizb}`}
                      </span>
                      <span className="ms-2 text-xs text-[var(--text-secondary)]">
                        {isAr
                          ? `${s?.nameArabic} (${hq.verseKey})`
                          : `${s?.nameSimple} (${hq.verseKey})`}
                      </span>
                    </div>
                    <span className="text-xs text-[var(--text-secondary)]">
                      {isAr ? `ص ${toArabicDigits(hq.page)}` : `P.${hq.page}`}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {tab === 'page' && (
            <form onSubmit={handleQuickJump} className="space-y-4">
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-page)] p-4">
                <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                  {isAr ? 'الانتقال برقم الصفحة (١ - ٦٠٤)' : 'Jump to Mushaf Page (1 – 604)'}
                </label>
                <div className="flex gap-2">
                  <input
                    type="number"
                    min={1}
                    max={604}
                    value={pageInput}
                    onChange={(e) => setPageInput(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-card)] px-3 py-2 text-sm focus:border-[var(--accent-primary)] focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-sm font-medium text-white"
                  >
                    {isAr ? 'انتقال' : 'Go'}
                  </button>
                </div>
              </div>

              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-page)] p-4">
                <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                  {isAr ? 'الانتقال برقم السورة والآية (مثال: 2:255)' : 'Jump by Surah:Ayah (e.g. 2:255)'}
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={verseInput}
                    onChange={(e) => setVerseInput(e.target.value)}
                    placeholder="2:255"
                    dir="ltr"
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-card)] px-3 py-2 font-mono-code text-sm focus:border-[var(--accent-primary)] focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-card)] px-4 py-2 text-sm font-medium hover:bg-[var(--surface-elevated)]"
                  >
                    {isAr ? 'فتح' : 'Open'}
                  </button>
                </div>
              </div>
            </form>
          )}

          {tab === 'sajdah' && metadata && (
            <div className="space-y-2">
              {sajdahList.map((vk) => {
                const [sId, aNum] = vk.split(':').map(Number);
                const s = metadata.surahs.find((item) => item.id === sId);
                return (
                  <button
                    key={vk}
                    type="button"
                    onClick={() => {
                      onGoToVerse(sId, aNum);
                      onClose();
                    }}
                    className="flex w-full items-center justify-between rounded-lg border border-[var(--border-subtle)] p-3 text-start hover:bg-[var(--surface-elevated)]"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="font-quran-amiri text-lg leading-none text-[var(--accent-gold)]">۩</span>
                      <div>
                        <div className="font-medium text-[var(--text-primary)]">
                          {isAr ? `سورة ${s?.nameArabic}` : s?.nameSimple}
                        </div>
                        <div className="text-xs text-[var(--text-secondary)]">
                          {isAr ? `الآية ${toArabicDigits(aNum)}` : `Ayah ${aNum}`}
                        </div>
                      </div>
                    </div>
                    <BookOpen className="h-4 w-4 text-[var(--text-secondary)]" />
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer quick status */}
        <div className="flex items-center justify-between border-t border-[var(--border-subtle)] px-5 py-3 text-xs text-[var(--text-secondary)]">
          <span className="flex items-center gap-1.5">
            <Bookmark className="h-3.5 w-3.5" />
            {isAr ? '١١٤ سورة · ٦٢٣٦ آية · ٦٠٤ صفحة' : '114 Surahs · 6,236 Ayahs · 604 Pages'}
          </span>
        </div>
      </aside>
    </div>
  );
}
