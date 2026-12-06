import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import type {
  AppSection,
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
  ReadingHistoryItem,
  RootIndexEntry,
  SavedWordItem,
  StudyProgress,
  SurahMeta,
  SurahWordsMap,
  TranslationDataset,
} from './types/quran';
import {AudioAndOfflineView} from './components/AudioAndOfflineView';
import {AudioPlayerBar} from './components/AudioPlayerBar';
import {IslamicStarLogo} from './components/IslamicStarLogo';
import {MushafReader} from './components/MushafReader';
import {NavigationDrawer} from './components/NavigationDrawer';
import {OfflineIndicator} from './components/PWAInstallButton';
import {SavedAndLearnView} from './components/SavedAndLearnView';
import {SearchView} from './components/SearchView';
import {SettingsModal} from './components/SettingsModal';
import {TopBar} from './components/TopBar';
import {WordTafsirPanel} from './components/WordTafsirPanel';
import {useQuranAudio} from './hooks/useQuranAudio';
import {parseWordId} from './lib/arabic';
import {
  DEFAULT_SETTINGS,
  DEFAULT_STUDY_PROGRESS,
  loadUserBundle,
  resetAllAppData,
  saveUserBundle,
  type PersistedUserBundle,
} from './lib/offlineDb';
import {
  loadCuratedTafsir,
  loadQuranMetadata,
  loadQuranUthmani,
  loadRootMeanings,
  loadRootsIndex,
  loadSurahWords,
  loadTranslation,
} from './lib/quranData';

export default function App() {
  const [bundleLoaded, setBundleLoaded] = useState(false);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>([]);
  const [highlights, setHighlights] = useState<HighlightItem[]>([]);
  const [notes, setNotes] = useState<NoteItem[]>([]);
  const [savedWords, setSavedWords] = useState<SavedWordItem[]>([]);
  const [history, setHistory] = useState<ReadingHistoryItem[]>([]);
  const [playlists, setPlaylists] = useState<PersistedUserBundle['playlists']>([]);
  const [studyProgress, setStudyProgress] = useState<StudyProgress>(DEFAULT_STUDY_PROGRESS);

  const [currentSurahId, setCurrentSurahId] = useState(1);
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedAyahKey, setSelectedAyahKey] = useState<string | null>(null);
  const [selectedWordState, setSelectedWordState] = useState<{
    word: QuranWord;
    ayah: AyahRaw;
    surah: SurahMeta;
  } | null>(null);

  const [activeSection, setActiveSection] = useState<AppSection>('quran');
  const [navigatorOpen, setNavigatorOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [memorizationMode, setMemorizationMode] = useState(false);
  const [reminderToast, setReminderToast] = useState<string | null>(null);

  // Core datasets
  const [metadata, setMetadata] = useState<QuranMetadata | null>(null);
  const [uthmani, setUthmani] = useState<QuranUthmaniDataset | null>(null);
  const [rootsIndex, setRootsIndex] = useState<Record<string, RootIndexEntry>>({});
  const [rootMeaningsEn, setRootMeaningsEn] = useState<Record<string, string>>({});
  const [rootMeaningsAr, setRootMeaningsAr] = useState<Record<string, string>>({});
  const [curatedEn, setCuratedEn] = useState<Record<string, CuratedTafsirEntry>>({});
  const [curatedAr, setCuratedAr] = useState<Record<string, CuratedTafsirEntry>>({});
  const [surahWordsCache, setSurahWordsCache] = useState<Record<number, SurahWordsMap>>({});
  const [primaryTranslationData, setPrimaryTranslationData] = useState<TranslationDataset | null>(null);
  const [comparisonTranslationData, setComparisonTranslationData] = useState<TranslationDataset | null>(null);
  const [arabicMuyassarData, setArabicMuyassarData] = useState<TranslationDataset | null>(null);
  const [englishTranslationData, setEnglishTranslationData] = useState<TranslationDataset | null>(null);

  // Fullscreen Quran workspace (native fullscreen + CSS overlay scroll fallback)
  const quranWorkspaceRef = useRef<HTMLDivElement | null>(null);
  const currentPageRef = useRef(currentPage);
  currentPageRef.current = currentPage;
  const [isNativeFullscreen, setIsNativeFullscreen] = useState(false);
  const [isCssFullscreen, setIsCssFullscreen] = useState(false);
  const [audioBarVisible, setAudioBarVisible] = useState(true);
  const isFullscreen = isNativeFullscreen || isCssFullscreen;

  // Load persisted user preferences & core Quran corpus immediately
  useEffect(() => {
    loadUserBundle().then((b) => {
      setSettings(b.settings);
      setBookmarks(b.bookmarks);
      setHighlights(b.highlights);
      setNotes(b.notes);
      setSavedWords(b.savedWords);
      setHistory(b.history);
      setPlaylists(b.playlists);
      setStudyProgress(b.studyProgress);
      setCurrentSurahId(b.lastPosition.surahId || 1);
      setCurrentPage(b.lastPosition.page || 1);
      setBundleLoaded(true);
    });

    Promise.all([
      loadQuranMetadata(),
      loadQuranUthmani(),
      loadRootsIndex().catch(() => ({})),
      loadRootMeanings('en').catch(() => ({})),
      loadRootMeanings('ar').catch(() => ({})),
      loadCuratedTafsir('en').catch(() => ({})),
      loadCuratedTafsir('ar').catch(() => ({})),
      loadTranslation('ar.muyassar').catch(() => null),
      loadTranslation('en.sahih').catch(() => null),
    ])
      .then(([meta, uth, roots, rmEn, rmAr, curEn, curAr, muyassar, enSahih]) => {
        setMetadata(meta);
        setUthmani(uth);
        setRootsIndex(roots);
        setRootMeaningsEn(rmEn);
        setRootMeaningsAr(rmAr);
        setCuratedEn(curEn);
        setCuratedAr(curAr);
        setArabicMuyassarData(muyassar);
        setEnglishTranslationData(enSahih);
      })
      .catch((err) => {
        console.error('Core Quran dataset error:', err);
      });
  }, []);

  useEffect(() => {
    const onFsChange = () => {
      const active = Boolean(document.fullscreenElement);
      setIsNativeFullscreen(active);
      if (!active) setIsCssFullscreen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isCssFullscreen) {
        setIsCssFullscreen(false);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isCssFullscreen]);

  useEffect(() => {
    document.body.style.overflow = isCssFullscreen ? 'hidden' : '';
    if (isFullscreen) {
      quranWorkspaceRef.current?.focus({preventScroll: true});
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isCssFullscreen, isFullscreen]);

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => undefined);
      setIsCssFullscreen(false);
      return;
    }
    if (isCssFullscreen) {
      setIsCssFullscreen(false);
      return;
    }
    const target = quranWorkspaceRef.current;
    if (target?.requestFullscreen) {
      target.requestFullscreen().catch(() => {
        setIsCssFullscreen(true);
      });
    } else {
      setIsCssFullscreen(true);
    }
  }, [isCssFullscreen]);

  // Apply HTML attributes (lang, dir, theme, highContrast, reduceMotion)
  useEffect(() => {
    const html = document.documentElement;
    html.lang = settings.language;
    html.dir = settings.language === 'ar' ? 'rtl' : 'ltr';
    html.classList.toggle('dark', settings.theme === 'dark');
    html.classList.toggle('theme-sepia', settings.theme === 'sepia');
    html.classList.toggle('high-contrast', settings.highContrast);
    html.classList.toggle('reduce-motion', settings.reduceMotion);
  }, [settings]);

  // Persist user bundle whenever state changes
  useEffect(() => {
    if (!bundleLoaded) return;
    saveUserBundle({
      settings,
      bookmarks,
      highlights,
      notes,
      savedWords,
      history,
      playlists,
      studyProgress,
      lastPosition: {
        surahId: currentSurahId,
        ayahNumber: selectedAyahKey ? Number(selectedAyahKey.split(':')[1]) || 1 : 1,
        page: currentPage,
      },
    }).catch(() => undefined);
  }, [
    bundleLoaded,
    settings,
    bookmarks,
    highlights,
    notes,
    savedWords,
    history,
    playlists,
    studyProgress,
    currentSurahId,
    currentPage,
    selectedAyahKey,
  ]);

  // Load Translations whenever selection changes
  useEffect(() => {
    loadTranslation(settings.primaryTranslation)
      .then((d) => setPrimaryTranslationData(d))
      .catch(() => setPrimaryTranslationData(null));
  }, [settings.primaryTranslation]);

  useEffect(() => {
    loadTranslation(settings.comparisonTranslation)
      .then((d) => setComparisonTranslationData(d))
      .catch(() => setComparisonTranslationData(null));
  }, [settings.comparisonTranslation]);

  // Ensure word morphology is loaded for all Surahs appearing on current page (or current Surah)
  useEffect(() => {
    if (!uthmani) return;
    const surahIdsToLoad = new Set<number>([currentSurahId]);
    if (settings.readerLayout === 'mushaf' || settings.readerLayout === 'tafsir_side') {
      for (const s of uthmani.surahs) {
        if (s.ayahs.some((a) => a.p === currentPage)) {
          surahIdsToLoad.add(s.id);
        }
      }
    }

    for (const sId of surahIdsToLoad) {
      if (!surahWordsCache[sId]) {
        loadSurahWords(sId)
          .then((words) => {
            setSurahWordsCache((prev) => ({...prev, [sId]: words}));
          })
          .catch(() => undefined);
      }
    }
  }, [uthmani, currentSurahId, currentPage, settings.readerLayout, surahWordsCache]);

  // Daily reading reminder scheduler (in-app + Web Notification)
  useEffect(() => {
    if (!studyProgress.reminderEnabled) return;
    const check = () => {
      const now = new Date();
      const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      if (hhmm === studyProgress.reminderTime && studyProgress.pagesReadToday < studyProgress.dailyGoalPages) {
        const msg =
          settings.language === 'ar'
            ? 'تذكير القراءة اليومي: حان وقت وردك من القرآن الكريم.'
            : 'Daily Reading Reminder: Time for your Quran reading goal.';
        setReminderToast(msg);
        if ('Notification' in window && Notification.permission === 'granted') {
          new Notification(settings.language === 'ar' ? 'البيان — تذكير القراءة' : 'Al-Bayan Reading Reminder', {
            body: msg,
          });
        }
      }
    };
    const timer = window.setInterval(check, 60000);
    return () => window.clearInterval(timer);
  }, [studyProgress.reminderEnabled, studyProgress.reminderTime, studyProgress.pagesReadToday, studyProgress.dailyGoalPages, settings.language]);

  const navigateToVerse = useCallback(
    (surahId: number, ayahNum = 1) => {
      if (!uthmani) return;
      const surahRaw = uthmani.surahs.find((s) => s.id === surahId);
      const ayahRaw = surahRaw?.ayahs.find((a) => a.n === ayahNum) || surahRaw?.ayahs[0];
      if (!ayahRaw) return;

      setCurrentSurahId(surahId);
      setCurrentPage(ayahRaw.p);
      setSelectedAyahKey(ayahRaw.k);
      setActiveSection('quran');

      setHistory((prev) => {
        const filtered = prev.filter((h) => h.verseKey !== ayahRaw.k);
        return [{verseKey: ayahRaw.k, surahId, page: ayahRaw.p, visitedAt: new Date().toISOString()}, ...filtered].slice(0, 50);
      });

      window.setTimeout(() => {
        const el = document.querySelector(`[data-ayah-key="${ayahRaw.k}"]`);
        el?.scrollIntoView({behavior: settings.reduceMotion ? 'auto' : 'smooth', block: 'center'});
      }, 60);
    },
    [uthmani, settings.reduceMotion],
  );

  const navigateToPage = useCallback(
    (page: number) => {
      if (!uthmani) return;
      const clamped = Math.max(1, Math.min(604, page));
      setCurrentPage(clamped);
      setActiveSection('quran');
      for (const s of uthmani.surahs) {
        const hit = s.ayahs.find((a) => a.p === clamped);
        if (hit) {
          setCurrentSurahId(s.id);
          setSelectedAyahKey(hit.k);
          break;
        }
      }
      setStudyProgress((prev) => ({
        ...prev,
        pagesReadToday: prev.pagesReadToday + 1,
        lastActiveDate: new Date().toISOString().slice(0, 10),
      }));
      const scrollBehavior = settings.reduceMotion ? 'auto' : 'smooth';
      if (settings.readerLayout === 'surah_pages') {
        window.setTimeout(() => {
          const el = document.querySelector(`[data-mushaf-page="${clamped}"]`);
          if (el) {
            el.scrollIntoView({behavior: scrollBehavior, block: 'start'});
          } else {
            quranWorkspaceRef.current?.scrollTo({top: 0, behavior: scrollBehavior});
            window.scrollTo({top: 0, behavior: scrollBehavior});
          }
        }, 60);
      } else {
        quranWorkspaceRef.current?.scrollTo({top: 0, behavior: scrollBehavior});
        window.scrollTo({top: 0, behavior: scrollBehavior});
      }
    },
    [uthmani, settings.reduceMotion, settings.readerLayout],
  );

  const navigateToWordId = useCallback(
    async (wordId: string) => {
      const parsed = parseWordId(wordId);
      if (!parsed || !uthmani || !metadata) return;
      const surahRaw = uthmani.surahs.find((s) => s.id === parsed.surahId);
      const surahMeta = metadata.surahs.find((s) => s.id === parsed.surahId);
      const ayahRaw = surahRaw?.ayahs.find((a) => a.n === parsed.ayahNumber);
      if (!ayahRaw || !surahMeta) return;

      setCurrentSurahId(parsed.surahId);
      setCurrentPage(ayahRaw.p);
      setSelectedAyahKey(ayahRaw.k);
      setActiveSection('quran');

      let wordsMap = surahWordsCache[parsed.surahId];
      if (!wordsMap) {
        wordsMap = await loadSurahWords(parsed.surahId);
        setSurahWordsCache((prev) => ({...prev, [parsed.surahId]: wordsMap}));
      }
      const targetWord = wordsMap[ayahRaw.k]?.find((w) => w.id === wordId);
      if (targetWord) {
        setSelectedWordState({word: targetWord, ayah: ayahRaw, surah: surahMeta});
      }
      window.setTimeout(() => {
        const el = document.querySelector(`[data-word-id="${wordId}"]`);
        el?.scrollIntoView({behavior: settings.reduceMotion ? 'auto' : 'smooth', block: 'center'});
      }, 90);
    },
    [uthmani, metadata, surahWordsCache, settings.reduceMotion],
  );

  const {
    audioState,
    playVerse,
    playSurah,
    playWordSnippet,
    togglePlay,
    stop,
    seekTo,
    setPlaybackRate,
    setReciter,
    setRepeatMode,
    setRangeBounds,
    setSleepTimer,
    nextVerse,
    prevVerse,
  } = useQuranAudio(metadata, settings.defaultReciterId, settings.language, navigateToVerse, currentSurahId);

  // Automatically flip to the next Mushaf page (and sync Surah) when the reciter moves to an Ayah on another page
  useEffect(() => {
    if (!uthmani || !settings.autoScrollAudio) return;
    if (!audioState.isPlaying || !audioState.activeVerseKey) return;

    const [sIdStr, aNumStr] = audioState.activeVerseKey.split(':');
    const sId = Number(sIdStr);
    const aNum = Number(aNumStr);
    if (!sId || !aNum) return;

    const surahRaw = uthmani.surahs.find((s) => s.id === sId);
    const ayahRaw = surahRaw?.ayahs.find((a) => a.n === aNum);
    if (!ayahRaw) return;

    setCurrentSurahId((prev) => (prev === sId ? prev : sId));
    if (ayahRaw.p !== currentPageRef.current) {
      currentPageRef.current = ayahRaw.p;
      setCurrentPage(ayahRaw.p);
      setStudyProgress((prev) => ({
        ...prev,
        pagesReadToday: prev.pagesReadToday + 1,
        lastActiveDate: new Date().toISOString().slice(0, 10),
      }));
    }
  }, [uthmani, audioState.isPlaying, audioState.activeVerseKey, settings.autoScrollAudio]);

  const currentSurahMeta = useMemo(
    () => metadata?.surahs.find((s) => s.id === currentSurahId),
    [metadata, currentSurahId],
  );

  const currentJuz = useMemo(() => {
    if (!uthmani) return 1;
    for (const s of uthmani.surahs) {
      const hit = s.ayahs.find((a) => a.p === currentPage);
      if (hit) return hit.j;
    }
    return currentSurahMeta?.juzNumbers[0] || 1;
  }, [uthmani, currentPage, currentSurahMeta]);

  const handleToggleBookmark = (ayah: AyahRaw, surahId: number) => {
    setBookmarks((prev) => {
      const exists = prev.some((b) => b.verseKey === ayah.k);
      if (exists) return prev.filter((b) => b.verseKey !== ayah.k);
      return [{verseKey: ayah.k, surahId, ayahNumber: ayah.n, page: ayah.p, createdAt: new Date().toISOString()}, ...prev];
    });
  };

  const handleSetHighlight = (verseKey: string, color: HighlightColor | null) => {
    setHighlights((prev) => {
      const rest = prev.filter((h) => h.verseKey !== verseKey);
      if (!color) return rest;
      return [{verseKey, color, updatedAt: new Date().toISOString()}, ...rest];
    });
  };

  const handleSaveNote = (verseKey: string, text: string) => {
    setNotes((prev) => {
      const rest = prev.filter((n) => n.verseKey !== verseKey);
      if (!text) return rest;
      return [{verseKey, text, updatedAt: new Date().toISOString()}, ...rest];
    });
  };

  const wordExplainLang = useMemo(
    () => (primaryTranslationData?.language === 'en' ? 'en' : settings.language),
    [primaryTranslationData?.language, settings.language],
  );

  const handleToggleSaveWord = (summary: string) => {
    if (!selectedWordState) return;
    const {word, ayah} = selectedWordState;
    setSavedWords((prev) => {
      const exists = prev.some((sw) => sw.wordId === word.id);
      if (exists) return prev.filter((sw) => sw.wordId !== word.id);
      return [
        {
          wordId: word.id,
          verseKey: ayah.k,
          ar: word.ar,
          tr: wordExplainLang === 'en' ? word.tr : '',
          en: wordExplainLang === 'en' ? word.en : '',
          root: word.root,
          simpleSummary: summary,
          savedAt: new Date().toISOString(),
        },
        ...prev,
      ];
    });
  };

  const handleExportBackup = () => {
    const payload: PersistedUserBundle = {
      settings,
      bookmarks,
      highlights,
      notes,
      savedWords,
      history,
      playlists,
      studyProgress,
      lastPosition: {
        surahId: currentSurahId,
        ayahNumber: selectedAyahKey ? Number(selectedAyahKey.split(':')[1]) || 1 : 1,
        page: currentPage,
      },
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {type: 'application/json'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `al-bayan-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportBackup = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Partial<PersistedUserBundle>;
      if (parsed.settings) setSettings({...DEFAULT_SETTINGS, ...parsed.settings});
      if (Array.isArray(parsed.bookmarks)) setBookmarks(parsed.bookmarks);
      if (Array.isArray(parsed.highlights)) setHighlights(parsed.highlights);
      if (Array.isArray(parsed.notes)) setNotes(parsed.notes);
      if (Array.isArray(parsed.savedWords)) setSavedWords(parsed.savedWords);
      if (Array.isArray(parsed.history)) setHistory(parsed.history);
      if (Array.isArray(parsed.playlists)) setPlaylists(parsed.playlists);
      if (parsed.studyProgress) setStudyProgress({...DEFAULT_STUDY_PROGRESS, ...parsed.studyProgress});
    } catch {
      // Ignore malformed JSON
    }
  };

  const handleResetAllData = async () => {
    stop();
    await resetAllAppData();
    setSettings(DEFAULT_SETTINGS);
    setBookmarks([]);
    setHighlights([]);
    setNotes([]);
    setSavedWords([]);
    setHistory([]);
    setPlaylists([]);
    setStudyProgress(DEFAULT_STUDY_PROGRESS);
    setCurrentSurahId(1);
    setCurrentPage(1);
    setSelectedAyahKey(null);
    setSelectedWordState(null);
    setMemorizationMode(false);
    setActiveSection('quran');
    setSettingsOpen(false);
  };

  if (!uthmani || !metadata) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--surface-page)] p-6 text-center">
        <IslamicStarLogo className="mb-3 h-14 w-14 shadow-sm" />
        <div className="font-quran-amiri text-4xl font-bold text-[var(--accent-primary)]">البيان</div>
        <p className="mt-2 text-sm text-[var(--text-secondary)]">
          {settings.language === 'ar' ? 'جارٍ تهيئة المصحف الشريف...' : 'Opening the Holy Quran...'}
        </p>
      </div>
    );
  }

  const audioPlayerNode = audioBarVisible ? (
    <AudioPlayerBar
      language={settings.language}
      metadata={metadata}
      audioState={audioState}
      currentSurahId={currentSurahId}
      selectedAyahKey={selectedAyahKey}
      onTogglePlay={togglePlay}
      onStop={stop}
      onPrevVerse={prevVerse}
      onNextVerse={nextVerse}
      onSeek={seekTo}
      onChangeRate={setPlaybackRate}
      onChangeRepeat={setRepeatMode}
      onChangeReciter={(id) => {
        setReciter(id);
        setSettings((prev) => ({...prev, defaultReciterId: id}));
      }}
      onChangeSleepTimer={setSleepTimer}
      onPlayFromVerse={(sId, aNum) => {
        setAudioBarVisible(true);
        setActiveSection('quran');
        navigateToVerse(sId, aNum);
        playVerse(sId, aNum);
      }}
      onClose={() => {
        stop();
        setAudioBarVisible(false);
      }}
    />
  ) : null;

  return (
    <div className="min-h-screen bg-[var(--surface-page)] text-[var(--text-primary)]">
      <TopBar
        language={settings.language}
        activeSection={activeSection}
        currentSurah={currentSurahMeta}
        currentPage={currentPage}
        currentJuz={currentJuz}
        audioBarVisible={audioBarVisible}
        onToggleAudioBar={() => {
          if (audioBarVisible) {
            stop();
            setAudioBarVisible(false);
          } else {
            setAudioBarVisible(true);
          }
        }}
        onSelectSection={setActiveSection}
        onOpenNavigator={() => setNavigatorOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        onToggleLanguage={() =>
          setSettings((prev) => {
            const nextLang = prev.language === 'ar' ? 'en' : 'ar';
            return {
              ...prev,
              language: nextLang,
              primaryTranslation: nextLang === 'ar' ? 'ar.muyassar' : 'en.sahih',
            };
          })
        }
      />

      {reminderToast && (
        <div className="no-print mx-auto mt-3 flex max-w-2xl items-center justify-between rounded-xl border border-[var(--accent-primary)] bg-[var(--accent-soft)] px-4 py-2 text-xs text-[var(--accent-primary)]">
          <span>{reminderToast}</span>
          <button type="button" onClick={() => setReminderToast(null)} className="font-semibold underline">
            {settings.language === 'ar' ? 'إغلاق' : 'Dismiss'}
          </button>
        </div>
      )}

      <OfflineIndicator language={settings.language} />

      <main className="mx-auto max-w-[1440px] px-2.5 py-3.5 sm:px-6 sm:py-5">
        {activeSection === 'quran' && (
          <div
            ref={quranWorkspaceRef}
            tabIndex={-1}
            className={`mushaf-fullscreen-container focus:outline-none ${
              isCssFullscreen ? 'mushaf-fullscreen-active' : ''
            }`}
          >
            <div
              className={`flex flex-col items-start justify-center gap-5 ${
                isFullscreen ? 'md:flex-row' : 'lg:flex-row lg:gap-6'
              }`}
            >
              <div className={`w-full min-w-0 shrink-0 ${isFullscreen ? 'md:shrink md:flex-1' : 'lg:shrink lg:flex-1'}`}>
                <MushafReader
                  settings={settings}
                  wordExplainLang={wordExplainLang}
                  uthmani={uthmani}
                  metadata={metadata}
                  currentSurahId={currentSurahId}
                  currentPage={currentPage}
                  selectedAyahKey={selectedAyahKey}
                  selectedWordId={selectedWordState?.word.id || null}
                  activeAudioVerseKey={audioState.activeVerseKey}
                  activeAudioWordId={audioState.activeWordId}
                  isAudioPlaying={audioState.isPlaying}
                  surahWordsCache={surahWordsCache}
                  primaryTranslationData={primaryTranslationData}
                  comparisonTranslationData={comparisonTranslationData}
                  arabicMuyassarData={arabicMuyassarData}
                  englishTranslationData={englishTranslationData}
                  curatedAr={curatedAr}
                  rootMeaningsAr={rootMeaningsAr}
                  bookmarks={bookmarks}
                  highlights={highlights}
                  notes={notes}
                  memorizedVerses={studyProgress.memorizedVerses}
                  memorizationMode={memorizationMode}
                  isFullscreen={isFullscreen}
                  onToggleFullscreen={toggleFullscreen}
                  audioBarVisible={audioBarVisible}
                  onToggleAudioBar={() => {
                    if (audioBarVisible) {
                      stop();
                      setAudioBarVisible(false);
                    } else {
                      setAudioBarVisible(true);
                    }
                  }}
                  onToggleMemorizationMode={() => setMemorizationMode((v) => !v)}
                  onToggleMemorizedVerse={(verseKey) => {
                    setStudyProgress((prev) => {
                      const next = {...prev.memorizedVerses};
                      if (next[verseKey]) delete next[verseKey];
                      else next[verseKey] = new Date().toISOString();
                      return {...prev, memorizedVerses: next};
                    });
                  }}
                  onSelectWord={(word, ayah, surah) => {
                    setSelectedAyahKey(ayah.k);
                    if (settings.enableWordTafsir) {
                      setSelectedWordState({word, ayah, surah});
                    }
                  }}
                  onSelectAyah={(ayahKey) => setSelectedAyahKey(ayahKey)}
                  onChangePage={navigateToPage}
                  onChangeSurah={navigateToVerse}
                  onUpdateSettings={(p) => {
                    if (p.enableWordTafsir === false) {
                      setSelectedWordState(null);
                    }
                    setSettings((prev) => ({...prev, ...p}));
                  }}
                  onToggleBookmark={handleToggleBookmark}
                  onSetHighlight={handleSetHighlight}
                  onSaveNote={handleSaveNote}
                  onPlayFromVerse={(sId, aNum) => {
                    setAudioBarVisible(true);
                    playVerse(sId, aNum);
                  }}
                />
              </div>

              {settings.enableWordTafsir && selectedWordState && (
                <WordTafsirPanel
                  language={settings.language}
                  explanationLanguage={wordExplainLang}
                  mode={settings.wordPanelMode}
                  word={selectedWordState.word}
                  ayah={selectedWordState.ayah}
                  surah={selectedWordState.surah}
                  metadata={metadata}
                  verseTranslationPrimary={primaryTranslationData?.verses[selectedWordState.ayah.k]}
                  verseMuyassarText={arabicMuyassarData?.verses[selectedWordState.ayah.k]}
                  rootsIndex={rootsIndex}
                  rootMeanings={wordExplainLang === 'ar' ? rootMeaningsAr : rootMeaningsEn}
                  curatedTafsirMap={wordExplainLang === 'ar' ? curatedAr : curatedEn}
                  isSavedWord={savedWords.some((sw) => sw.wordId === selectedWordState.word.id)}
                  isFullscreen={isFullscreen}
                  onClose={() => setSelectedWordState(null)}
                  onChangeMode={(m) => setSettings((prev) => ({...prev, wordPanelMode: m}))}
                  onToggleSaveWord={handleToggleSaveWord}
                  onPlayWord={playWordSnippet}
                  onPlayVerse={(sId, aNum) => {
                    setAudioBarVisible(true);
                    playVerse(sId, aNum);
                  }}
                  onJumpToWordId={navigateToWordId}
                  onJumpToVerseKey={(vk) => {
                    const [sId, aNum] = vk.split(':').map(Number);
                    navigateToVerse(sId, aNum);
                  }}
                />
              )}
            </div>
            {audioPlayerNode}
          </div>
        )}

        {activeSection === 'search' && (
          <SearchView
            language={settings.language}
            uthmani={uthmani}
            metadata={metadata}
            primaryTranslation={primaryTranslationData}
            englishTranslation={englishTranslationData}
            arabicMuyassar={arabicMuyassarData}
            rootsIndex={rootsIndex}
            rootMeaningsAr={rootMeaningsAr}
            rootMeaningsEn={rootMeaningsEn}
            onJumpToVerse={navigateToVerse}
            onJumpToWordId={navigateToWordId}
          />
        )}

        {activeSection === 'saved' && (
          <SavedAndLearnView
            language={settings.language}
            wordExplainLang={wordExplainLang}
            metadata={metadata}
            uthmani={uthmani}
            rootsIndex={rootsIndex}
            rootMeanings={wordExplainLang === 'ar' ? rootMeaningsAr : rootMeaningsEn}
            bookmarks={bookmarks}
            highlights={highlights}
            notes={notes}
            savedWords={savedWords}
            history={history}
            studyProgress={studyProgress}
            onJumpToVerse={navigateToVerse}
            onJumpToWordId={navigateToWordId}
            onRemoveBookmark={(vk) => setBookmarks((prev) => prev.filter((b) => b.verseKey !== vk))}
            onRemoveHighlight={(vk) => handleSetHighlight(vk, null)}
            onDeleteNote={(vk) => handleSaveNote(vk, '')}
            onRemoveSavedWord={(id) => setSavedWords((prev) => prev.filter((sw) => sw.wordId !== id))}
            onUpdateStudyProgress={(p) => setStudyProgress((prev) => ({...prev, ...p}))}
            onPlayRange={(sId, start, end) => {
              setAudioBarVisible(true);
              setRepeatMode('range');
              setRangeBounds(start, end);
              playVerse(sId, start);
            }}
          />
        )}

        {activeSection === 'audio' && (
          <AudioAndOfflineView
            language={settings.language}
            metadata={metadata}
            currentSurahId={currentSurahId}
            activeReciterId={audioState.reciterId}
            playlists={playlists}
            onSelectReciter={(id) => {
              setReciter(id);
              setSettings((prev) => ({...prev, defaultReciterId: id}));
            }}
            onPlaySurah={(sId, rId) => {
              setAudioBarVisible(true);
              setActiveSection('quran');
              navigateToVerse(sId, 1);
              playSurah(sId, rId);
            }}
            onPlayRange={(sId, start, end) => {
              setAudioBarVisible(true);
              setActiveSection('quran');
              navigateToVerse(sId, start);
              setRepeatMode('range');
              setRangeBounds(start, end);
              playVerse(sId, start);
            }}
            onSavePlaylists={setPlaylists}
          />
        )}
      </main>

      {activeSection !== 'quran' && audioPlayerNode}

      <NavigationDrawer
        open={navigatorOpen}
        language={settings.language}
        metadata={metadata}
        currentSurahId={currentSurahId}
        currentPage={currentPage}
        onClose={() => setNavigatorOpen(false)}
        onGoToVerse={navigateToVerse}
        onGoToPage={navigateToPage}
      />

      <SettingsModal
        open={settingsOpen}
        settings={settings}
        uthmani={uthmani}
        onClose={() => setSettingsOpen(false)}
        onUpdate={(p) => {
          if (p.enableWordTafsir === false) {
            setSelectedWordState(null);
          }
          setSettings((prev) => ({...prev, ...p}));
        }}
        onExportBackup={handleExportBackup}
        onImportBackup={handleImportBackup}
        onResetAllData={handleResetAllData}
      />
    </div>
  );
}
