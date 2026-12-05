import {
  Bell,
  Bookmark,
  BookOpen,
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  GraduationCap,
  History,
  Play,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import {useMemo, useState} from 'react';
import type {
  BookmarkItem,
  HighlightItem,
  NoteItem,
  QuranMetadata,
  QuranUthmaniDataset,
  ReadingHistoryItem,
  RootIndexEntry,
  SavedWordItem,
  StudyProgress,
  UILanguage,
} from '../types/quran';
import {formatRootLetters, toArabicDigits} from '../lib/arabic';
import {UI_COPY} from '../lib/i18n';

interface SavedAndLearnViewProps {
  language: UILanguage;
  wordExplainLang: UILanguage;
  metadata: QuranMetadata;
  uthmani: QuranUthmaniDataset;
  rootsIndex: Record<string, RootIndexEntry>;
  rootMeanings: Record<string, string>;
  bookmarks: BookmarkItem[];
  highlights: HighlightItem[];
  notes: NoteItem[];
  savedWords: SavedWordItem[];
  history: ReadingHistoryItem[];
  studyProgress: StudyProgress;
  onJumpToVerse: (surahId: number, ayahNum: number) => void;
  onJumpToWordId: (wordId: string) => void;
  onRemoveBookmark: (verseKey: string) => void;
  onRemoveHighlight: (verseKey: string) => void;
  onDeleteNote: (verseKey: string) => void;
  onRemoveSavedWord: (wordId: string) => void;
  onUpdateStudyProgress: (partial: Partial<StudyProgress>) => void;
  onPlayRange: (surahId: number, startAyah: number, endAyah: number) => void;
}

type SavedTab = 'bookmarks' | 'words' | 'memorize' | 'vocab' | 'goals';

export function SavedAndLearnView({
  language,
  wordExplainLang,
  metadata,
  uthmani,
  rootsIndex,
  rootMeanings,
  bookmarks,
  highlights,
  notes,
  savedWords,
  history,
  studyProgress,
  onJumpToVerse,
  onJumpToWordId,
  onRemoveBookmark,
  onRemoveHighlight,
  onDeleteNote,
  onRemoveSavedWord,
  onUpdateStudyProgress,
  onPlayRange,
}: SavedAndLearnViewProps) {
  const isAr = language === 'ar';
  const t = UI_COPY[language];

  const [tab, setTab] = useState<SavedTab>('bookmarks');

  // Memorization studio state
  const [memSurahId, setMemSurahId] = useState(1);
  const [memStart, setMemStart] = useState(1);
  const [memEnd, setMemEnd] = useState(7);
  const [memRevealed, setMemRevealed] = useState<Record<string, boolean>>({});

  // Vocabulary Flashcard Quiz state built directly from real rootMeanings
  const rootEntriesList = useMemo(() => {
    return Object.entries(rootMeanings).filter(([root]) => Boolean(rootsIndex[root]));
  }, [rootMeanings, rootsIndex]);

  const [quizIndex, setQuizIndex] = useState(0);
  const [quizResult, setQuizResult] = useState<'idle' | 'correct' | 'wrong'>('idle');
  const [selectedOption, setSelectedOption] = useState<string | null>(null);

  const surahMap = useMemo(() => new Map(metadata.surahs.map((s) => [s.id, s])), [metadata]);

  const memSurahMeta = surahMap.get(memSurahId);
  const memAyahs = useMemo(() => {
    const s = uthmani.surahs.find((item) => item.id === memSurahId);
    if (!s) return [];
    const lo = Math.max(1, Math.min(memStart, memEnd));
    const hi = Math.min(s.ayahs.length, Math.max(memStart, memEnd));
    return s.ayahs.filter((a) => a.n >= lo && a.n <= hi);
  }, [uthmani, memSurahId, memStart, memEnd]);

  const currentQuiz = useMemo(() => {
    if (rootEntriesList.length < 4) return null;
    const targetIdx = quizIndex % rootEntriesList.length;
    const [targetRoot, targetMeaning] = rootEntriesList[targetIdx];
    const info = rootsIndex[targetRoot];

    const distractors: string[] = [];
    let step = 7;
    while (distractors.length < 3) {
      const candidate = rootEntriesList[(targetIdx + step) % rootEntriesList.length];
      if (candidate[0] !== targetRoot && !distractors.includes(candidate[1])) {
        distractors.push(candidate[1]);
      }
      step += 5;
    }

    const options = [targetMeaning, ...distractors].sort((a, b) => a.localeCompare(b));
    return {
      root: targetRoot,
      sampleLemmas: info?.lems?.slice(0, 4) || [],
      count: info?.count || 0,
      answer: targetMeaning,
      options,
    };
  }, [rootEntriesList, rootsIndex, quizIndex]);

  const handleAnswerQuiz = (opt: string) => {
    if (!currentQuiz || quizResult !== 'idle') return;
    const isCorrect = opt === currentQuiz.answer;
    setSelectedOption(opt);
    setQuizResult(isCorrect ? 'correct' : 'wrong');

    const prev = studyProgress.vocabMasteredRoots[currentQuiz.root] || {
      attempts: 0,
      correct: 0,
      lastSeenAt: '',
    };
    onUpdateStudyProgress({
      vocabMasteredRoots: {
        ...studyProgress.vocabMasteredRoots,
        [currentQuiz.root]: {
          attempts: prev.attempts + 1,
          correct: prev.correct + (isCorrect ? 1 : 0),
          lastSeenAt: new Date().toISOString(),
        },
      },
    });
  };

  const handleToggleReminder = async () => {
    if (!studyProgress.reminderEnabled && 'Notification' in window && Notification.permission === 'default') {
      await Notification.requestPermission().catch(() => undefined);
    }
    onUpdateStudyProgress({reminderEnabled: !studyProgress.reminderEnabled});
  };

  const memorizedCount = Object.keys(studyProgress.memorizedVerses).length;
  const masteredRootsCount = Object.values(studyProgress.vocabMasteredRoots).filter((v) => v.correct > 0).length;

  return (
    <div className="mx-auto max-w-[960px] space-y-5 pb-36 sm:pb-28">
      {/* Sub-navigation */}
      <div className="flex flex-nowrap gap-1.5 overflow-x-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-2 text-xs font-medium sm:flex-wrap">
        {([
          {id: 'bookmarks', label: t.savedBookmarks, icon: Bookmark},
          {id: 'words', label: `${t.savedWordsTab} (${savedWords.length})`, icon: BookOpen},
          {id: 'memorize', label: `${t.memorizationTab} (${memorizedCount})`, icon: EyeOff},
          {id: 'vocab', label: `${t.vocabularyTab} (${masteredRootsCount})`, icon: GraduationCap},
          {id: 'goals', label: t.readingGoalTab, icon: History},
        ] as const).map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 transition ${
                tab === item.id
                  ? 'bg-[var(--accent-primary)] text-white'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab 1: Bookmarks, Highlights & Notes */}
      {tab === 'bookmarks' && (
        <div className="grid gap-5 md:grid-cols-2">
          <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-5">
            <h2 className="mb-3 flex items-center gap-2 font-display text-base font-semibold">
              <Bookmark className="h-4 w-4 text-[var(--accent-primary)]" />
              <span>{t.bookmark} ({bookmarks.length})</span>
            </h2>
            {bookmarks.length === 0 ? (
              <p className="text-xs text-[var(--text-secondary)]">
                {isAr ? 'اضغط على رقم أي آية في المصحف لإضافة علامة مرجعية.' : 'Tap any Ayah number in the Mushaf to bookmark it.'}
              </p>
            ) : (
              <div className="space-y-2">
                {bookmarks.map((bm) => {
                  const s = surahMap.get(bm.surahId);
                  return (
                    <div
                      key={bm.verseKey}
                      className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] px-3 py-2 text-sm"
                    >
                      <button
                        type="button"
                        onClick={() => onJumpToVerse(bm.surahId, bm.ayahNumber)}
                        className="text-start hover:text-[var(--accent-primary)]"
                      >
                        <div className="font-medium">
                          {isAr ? `سورة ${s?.nameArabic} · آية ${toArabicDigits(bm.ayahNumber)}` : `${s?.nameSimple} ${bm.verseKey}`}
                        </div>
                        <div className="text-xs text-[var(--text-secondary)]">
                          {isAr ? `صفحة ${toArabicDigits(bm.page)}` : `Page ${bm.page}`}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveBookmark(bm.verseKey)}
                        className="p-1 text-[var(--text-secondary)] hover:text-rose-600"
                        aria-label={t.remove}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="space-y-5">
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-5">
              <h2 className="mb-3 font-display text-base font-semibold">
                {t.highlight} ({highlights.length})
              </h2>
              {highlights.length === 0 ? (
                <p className="text-xs text-[var(--text-secondary)]">
                  {isAr ? 'لا توجد آيات مظللة بعد.' : 'No highlighted verses yet.'}
                </p>
              ) : (
                <div className="space-y-2">
                  {highlights.map((hl) => {
                    const [sId, aNum] = hl.verseKey.split(':').map(Number);
                    const s = surahMap.get(sId);
                    return (
                      <div key={hl.verseKey} className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] px-3 py-2 text-xs">
                        <button
                          type="button"
                          onClick={() => onJumpToVerse(sId, aNum)}
                          className="flex items-center gap-2 font-medium hover:text-[var(--accent-primary)]"
                        >
                          <span
                            className={`h-3 w-3 rounded-full ${
                              hl.color === 'gold'
                                ? 'bg-amber-400'
                                : hl.color === 'emerald'
                                  ? 'bg-emerald-500'
                                  : hl.color === 'sky'
                                    ? 'bg-sky-500'
                                    : 'bg-rose-400'
                            }`}
                          />
                          <span>{isAr ? `سورة ${s?.nameArabic} (${hl.verseKey})` : `${s?.nameSimple} ${hl.verseKey}`}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveHighlight(hl.verseKey)}
                          className="text-[var(--text-secondary)] hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-5">
              <h2 className="mb-3 flex items-center gap-2 font-display text-base font-semibold">
                <FileText className="h-4 w-4 text-[var(--accent-gold)]" />
                <span>{t.note} ({notes.length})</span>
              </h2>
              {notes.length === 0 ? (
                <p className="text-xs text-[var(--text-secondary)]">
                  {isAr ? 'يمكنك تدوين تأملاتك الشخصية على أي آية.' : 'Attach study notes to any verse directly inside the reader.'}
                </p>
              ) : (
                <div className="space-y-2.5">
                  {notes.map((n) => {
                    const [sId, aNum] = n.verseKey.split(':').map(Number);
                    return (
                      <div key={n.verseKey} className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-page)] p-3 text-xs">
                        <div className="mb-1 flex items-center justify-between">
                          <button
                            type="button"
                            onClick={() => onJumpToVerse(sId, aNum)}
                            className="font-semibold text-[var(--accent-primary)] hover:underline"
                          >
                            {n.verseKey}
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteNote(n.verseKey)}
                            className="text-[var(--text-secondary)] hover:text-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <p className="text-[var(--text-primary)]">{n.text}</p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      {/* Tab 2: Saved Word Explanations */}
      {tab === 'words' && (
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-5">
          <h2 className="mb-4 font-display text-base font-semibold">{t.savedWordsTab}</h2>
          {savedWords.length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)]">
              {isAr
                ? 'اضغط على أي كلمة في المصحف ثم اختر أيقونة الحفظ لحفظ شرحها هنا ومراجعته.'
                : 'Tap any word in the Quran and press the Save icon to store its explanation here.'}
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {savedWords.map((sw) => (
                <div key={sw.wordId} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-page)] p-4">
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onJumpToWordId(sw.wordId)}
                      className="text-start"
                    >
                      <div className="flex flex-wrap items-baseline gap-2.5">
                        <span className="font-quran-amiri text-2xl leading-[2.1] font-bold text-[var(--accent-primary)]">{sw.ar}</span>
                        {wordExplainLang === 'en' && sw.tr && (
                          <span className="text-xs text-[var(--text-secondary)]">{sw.tr}</span>
                        )}
                      </div>
                      {wordExplainLang === 'en' && sw.en && (
                        <div className="mt-1 text-xs font-medium text-[var(--text-primary)]">{sw.en}</div>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveSavedWord(sw.wordId)}
                      className="p-1 text-[var(--text-secondary)] hover:text-rose-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  <p className="mt-2.5 text-xs leading-relaxed text-[var(--text-secondary)]">{sw.simpleSummary}</p>
                  <div className="mt-2 flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                    <span className="font-mono-code">{isAr ? toArabicDigits(sw.wordId) : sw.wordId}</span>
                    {sw.root && <span>{formatRootLetters(sw.root)}</span>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Tab 3: Memorization Mode Studio */}
      {tab === 'memorize' && (
        <section className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-4 sm:p-5">
          <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
            <div className="flex w-full flex-wrap items-end gap-3 text-xs sm:w-auto">
              <div className="min-w-0 flex-1 sm:flex-initial">
                <label className="mb-1 block text-[var(--text-secondary)]">{t.surah}</label>
                <select
                  value={memSurahId}
                  onChange={(e) => {
                    const id = Number(e.target.value);
                    const sMeta = surahMap.get(id);
                    setMemSurahId(id);
                    setMemStart(1);
                    setMemEnd(Math.min(10, sMeta?.versesCount || 7));
                    setMemRevealed({});
                  }}
                  className="w-full max-w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-page)] px-3 py-2 text-sm sm:w-auto"
                >
                  {metadata.surahs.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.id}. {isAr ? s.nameArabic : s.nameSimple}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[var(--text-secondary)]">{isAr ? 'من آية' : 'From'}</label>
                <input
                  type="number"
                  min={1}
                  max={memSurahMeta?.versesCount || 286}
                  value={memStart}
                  onChange={(e) => setMemStart(Number(e.target.value))}
                  className="w-20 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-page)] px-2.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-[var(--text-secondary)]">{isAr ? 'إلى آية' : 'To'}</label>
                <input
                  type="number"
                  min={1}
                  max={memSurahMeta?.versesCount || 286}
                  value={memEnd}
                  onChange={(e) => setMemEnd(Number(e.target.value))}
                  className="w-20 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-page)] px-2.5 py-2 text-sm"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onPlayRange(memSurahId, memStart, memEnd)}
                className="flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3 py-2 text-xs font-medium text-white"
              >
                <Play className="h-3.5 w-3.5" />
                <span>{isAr ? 'تشغيل وتكرار النطاق' : 'Loop Audio Range'}</span>
              </button>
              <button
                type="button"
                onClick={() => setMemRevealed({})}
                className="flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-3 py-2 text-xs"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{isAr ? 'إخفاء الكل' : 'Hide All'}</span>
              </button>
            </div>
          </div>

          <div className="space-y-3">
            {memAyahs.map((ayah) => {
              const revealed = Boolean(memRevealed[ayah.k]);
              const isMem = Boolean(studyProgress.memorizedVerses[ayah.k]);
              return (
                <div key={ayah.k} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-page)] p-4">
                  <div className="mb-2 flex items-center justify-between text-xs">
                    <span className="font-mono-code font-medium text-[var(--accent-primary)]">{ayah.k}</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setMemRevealed((prev) => ({...prev, [ayah.k]: !revealed}))}
                        className="flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--surface-card)] px-2.5 py-1"
                      >
                        {revealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        <span>{revealed ? t.hideVerse : t.revealVerse}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const next = {...studyProgress.memorizedVerses};
                          if (next[ayah.k]) delete next[ayah.k];
                          else next[ayah.k] = new Date().toISOString();
                          onUpdateStudyProgress({memorizedVerses: next});
                        }}
                        className={`flex items-center gap-1 rounded-md border px-2.5 py-1 ${
                          isMem
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                            : 'border-[var(--border-subtle)] bg-[var(--surface-card)]'
                        }`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>{isAr ? 'حُفظت' : 'Memorized'}</span>
                      </button>
                    </div>
                  </div>
                  {revealed ? (
                    <p dir="rtl" className="font-quran-amiri text-2xl leading-loose text-[var(--text-primary)]">
                      {ayah.t}
                    </p>
                  ) : (
                    <div
                      onClick={() => setMemRevealed((prev) => ({...prev, [ayah.k]: true}))}
                      className="cursor-pointer rounded-lg border border-dashed border-[var(--border-subtle)] py-4 text-center text-xs text-[var(--text-secondary)]"
                    >
                      {isAr ? 'اضغط لاختبار تذكرك وإظهار الآية' : 'Tap to test recall and reveal verse'}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Tab 4: Quranic Vocabulary & Root Practice */}
      {tab === 'vocab' && currentQuiz && (
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold">{t.vocabularyTab}</h2>
            <span className="text-xs text-[var(--text-secondary)]">
              {isAr
                ? `جذور متقنة: ${toArabicDigits(masteredRootsCount)} / ${toArabicDigits(rootEntriesList.length)}`
                : `Roots practiced: ${masteredRootsCount} / ${rootEntriesList.length}`}
            </span>
          </div>

          <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-page)] p-5 text-center">
            <div className="text-xs text-[var(--text-secondary)]">{t.vocabPrompt}</div>
            <div dir="rtl" className="py-1 font-quran-amiri text-4xl leading-[2.1] font-bold text-[var(--accent-primary)]">
              {formatRootLetters(currentQuiz.root)}
            </div>
            <div className="flex flex-wrap justify-center gap-2.5 font-quran-amiri text-xl leading-[2.0] text-[var(--text-primary)]">
              {currentQuiz.sampleLemmas.map((l) => (
                <span key={l} className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-card)] px-3 py-1">
                  {l}
                </span>
              ))}
            </div>
          </div>

          <div className="grid gap-2.5">
            {currentQuiz.options.map((opt) => {
              const isCorrect = opt === currentQuiz.answer;
              const isChosen = selectedOption === opt;
              let btnStyle = 'border-[var(--border-subtle)] bg-[var(--surface-page)] hover:border-[var(--accent-primary)]';
              if (quizResult !== 'idle') {
                if (isCorrect) btnStyle = 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200';
                else if (isChosen) btnStyle = 'border-rose-500 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-200';
              }

              return (
                <button
                  key={opt}
                  type="button"
                  disabled={quizResult !== 'idle'}
                  onClick={() => handleAnswerQuiz(opt)}
                  className={`rounded-xl border p-3.5 text-start text-sm transition ${btnStyle}`}
                >
                  {opt}
                </button>
              );
            })}
          </div>

          {quizResult !== 'idle' && (
            <div className="flex items-center justify-between rounded-xl bg-[var(--surface-elevated)] px-4 py-3 text-sm">
              <span className="font-medium">
                {quizResult === 'correct' ? t.vocabCorrect : `${t.vocabWrong} ${currentQuiz.answer}`}
              </span>
              <button
                type="button"
                onClick={() => {
                  setQuizIndex((i) => i + 1);
                  setQuizResult('idle');
                  setSelectedOption(null);
                }}
                className="rounded-lg bg-[var(--accent-primary)] px-4 py-1.5 text-xs font-medium text-white"
              >
                {t.vocabNext}
              </button>
            </div>
          )}
        </section>
      )}

      {/* Tab 5: Daily Reading Goal, Reminder & History */}
      {tab === 'goals' && (
        <div className="grid gap-5 md:grid-cols-2">
          <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-5 space-y-4">
            <h2 className="font-display text-base font-semibold">{t.dailyGoalTitle}</h2>
            <div className="space-y-2">
              <div className="flex justify-between text-xs">
                <span>
                  {isAr ? toArabicDigits(studyProgress.pagesReadToday) : studyProgress.pagesReadToday} /{' '}
                  {isAr ? toArabicDigits(studyProgress.dailyGoalPages) : studyProgress.dailyGoalPages} {t.pagesToday}
                </span>
                <span>
                  {Math.min(100, Math.round((studyProgress.pagesReadToday / Math.max(1, studyProgress.dailyGoalPages)) * 100))}%
                </span>
              </div>
              <div className="h-2.5 overflow-hidden rounded-full bg-[var(--surface-elevated)]">
                <div
                  className="h-full rounded-full bg-[var(--accent-primary)] transition-all"
                  style={{
                    width: `${Math.min(100, (studyProgress.pagesReadToday / Math.max(1, studyProgress.dailyGoalPages)) * 100)}%`,
                  }}
                />
              </div>
            </div>

            <div className="flex items-center justify-between text-xs">
              <label>{isAr ? 'عدد الصفحات المستهدف يومياً' : 'Daily page target'}</label>
              <input
                type="number"
                min={1}
                max={30}
                value={studyProgress.dailyGoalPages}
                onChange={(e) => onUpdateStudyProgress({dailyGoalPages: Math.max(1, Number(e.target.value))})}
                className="w-20 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-page)] px-2.5 py-1.5 text-sm"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3 text-xs">
              <div className="flex items-center gap-2">
                <Bell className="h-4 w-4 shrink-0 text-[var(--accent-gold)]" />
                <span>{t.reminderToggle}</span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="time"
                  value={studyProgress.reminderTime}
                  onChange={(e) => onUpdateStudyProgress({reminderTime: e.target.value})}
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-page)] px-2 py-1"
                />
                <button
                  type="button"
                  onClick={handleToggleReminder}
                  className={`rounded-lg px-3 py-1 font-medium ${
                    studyProgress.reminderEnabled
                      ? 'bg-[var(--accent-primary)] text-white'
                      : 'border border-[var(--border-subtle)] bg-[var(--surface-page)]'
                  }`}
                >
                  {studyProgress.reminderEnabled ? (isAr ? 'مفعّل' : 'On') : isAr ? 'متوقف' : 'Off'}
                </button>
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-5">
            <h2 className="mb-3 font-display text-base font-semibold">
              {isAr ? 'سجل القراءة الأخير' : 'Recent Reading History'}
            </h2>
            {history.length === 0 ? (
              <p className="text-xs text-[var(--text-secondary)]">
                {isAr ? 'سيظهر سجل الآيات والصفحات التي تتنقل إليها هنا.' : 'Pages and verses you read appear here automatically.'}
              </p>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {history.slice(0, 20).map((item, idx) => {
                  const s = surahMap.get(item.surahId);
                  const [, aNum] = item.verseKey.split(':').map(Number);
                  return (
                    <button
                      key={`${item.verseKey}-${idx}`}
                      type="button"
                      onClick={() => onJumpToVerse(item.surahId, aNum || 1)}
                      className="flex w-full items-center justify-between rounded-lg border border-[var(--border-subtle)] px-3 py-2 text-xs hover:bg-[var(--surface-elevated)]"
                    >
                      <span className="font-medium text-[var(--text-primary)]">
                        {isAr ? `سورة ${s?.nameArabic} (${item.verseKey})` : `${s?.nameSimple} ${item.verseKey}`}
                      </span>
                      <span className="text-[var(--text-secondary)]">
                        {isAr ? `ص ${toArabicDigits(item.page)}` : `P.${item.page}`}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
