import {openDB, type DBSchema, type IDBPDatabase} from 'idb';
import type {
  AppSettings,
  AudioChapterPayload,
  AudioPlaylist,
  BookmarkItem,
  HighlightItem,
  NoteItem,
  ReadingHistoryItem,
  SavedWordItem,
  StudyProgress,
  SurahWordsMap,
  TranslationDataset,
} from '../types/quran';

interface AlBayanDB extends DBSchema {
  surahWords: {
    key: number;
    value: {surahId: number; data: SurahWordsMap; savedAt: string};
  };
  translations: {
    key: string;
    value: {id: string; data: TranslationDataset; savedAt: string};
  };
  audioChapters: {
    key: string;
    value: {key: string; reciterId: number; chapter: number; blob: Blob; meta: AudioChapterPayload; savedAt: string};
  };
  tafsirPassages: {
    key: string;
    value: {verseKey: string; data: Record<string, any>; savedAt: string};
  };
  coreDatasets: {
    key: string;
    value: {id: string; data: any; savedAt: string};
  };
  userState: {
    key: string;
    value: any;
  };
}

let dbPromise: Promise<IDBPDatabase<AlBayanDB>> | null = null;

function getDb(): Promise<IDBPDatabase<AlBayanDB>> {
  if (!dbPromise) {
    dbPromise = openDB<AlBayanDB>('al-bayan-quran-v2', 2, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('surahWords')) {
          db.createObjectStore('surahWords', {keyPath: 'surahId'});
        }
        if (!db.objectStoreNames.contains('translations')) {
          db.createObjectStore('translations', {keyPath: 'id'});
        }
        if (!db.objectStoreNames.contains('audioChapters')) {
          db.createObjectStore('audioChapters', {keyPath: 'key'});
        }
        if (!db.objectStoreNames.contains('tafsirPassages')) {
          db.createObjectStore('tafsirPassages', {keyPath: 'verseKey'});
        }
        if (!db.objectStoreNames.contains('coreDatasets')) {
          db.createObjectStore('coreDatasets', {keyPath: 'id'});
        }
        if (!db.objectStoreNames.contains('userState')) {
          db.createObjectStore('userState');
        }
      },
    });
  }
  return dbPromise;
}

export async function saveOfflineSurahWords(surahId: number, data: SurahWordsMap): Promise<void> {
  const db = await getDb();
  await db.put('surahWords', {surahId, data, savedAt: new Date().toISOString()});
}

export async function getOfflineSurahWords(surahId: number): Promise<SurahWordsMap | null> {
  const db = await getDb();
  const row = await db.get('surahWords', surahId);
  return row ? row.data : null;
}

export async function listOfflineSurahIds(): Promise<number[]> {
  const db = await getDb();
  return db.getAllKeys('surahWords');
}

export async function clearOfflineSurahWords(): Promise<void> {
  const db = await getDb();
  await db.clear('surahWords');
}

export async function getAllOfflineSurahWords(): Promise<Array<{surahId: number; data: SurahWordsMap}>> {
  const db = await getDb();
  const rows = await db.getAll('surahWords');
  return rows.map((r) => ({surahId: r.surahId, data: r.data}));
}

export async function saveOfflineCoreDataset<T>(id: string, data: T): Promise<void> {
  const db = await getDb();
  await db.put('coreDatasets', {id, data, savedAt: new Date().toISOString()});
}

export async function getOfflineCoreDataset<T>(id: string): Promise<T | null> {
  const db = await getDb();
  const row = await db.get('coreDatasets', id);
  return row ? (row.data as T) : null;
}

export async function saveOfflineTranslation(id: string, data: TranslationDataset): Promise<void> {
  const db = await getDb();
  await db.put('translations', {id, data, savedAt: new Date().toISOString()});
}

export async function getOfflineTranslation(id: string): Promise<TranslationDataset | null> {
  const db = await getDb();
  const row = await db.get('translations', id);
  return row ? row.data : null;
}

export async function listOfflineTranslations(): Promise<string[]> {
  const db = await getDb();
  return db.getAllKeys('translations');
}

export async function deleteOfflineTranslation(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('translations', id);
}

export async function saveOfflineAudioChapter(
  reciterId: number,
  chapter: number,
  blob: Blob,
  meta: AudioChapterPayload,
): Promise<void> {
  const db = await getDb();
  const key = `${reciterId}:${chapter}`;
  await db.put('audioChapters', {key, reciterId, chapter, blob, meta, savedAt: new Date().toISOString()});
}

export async function getOfflineAudioChapter(
  reciterId: number,
  chapter: number,
): Promise<{blob: Blob; meta: AudioChapterPayload} | null> {
  const db = await getDb();
  const row = await db.get('audioChapters', `${reciterId}:${chapter}`);
  return row ? {blob: row.blob, meta: row.meta} : null;
}

export async function listOfflineAudioKeys(): Promise<Array<{key: string; reciterId: number; chapter: number; size: number}>> {
  const db = await getDb();
  const all = await db.getAll('audioChapters');
  return all.map((a) => ({key: a.key, reciterId: a.reciterId, chapter: a.chapter, size: a.blob.size}));
}

export async function deleteOfflineAudioKey(key: string): Promise<void> {
  const db = await getDb();
  await db.delete('audioChapters', key);
}

export async function saveOfflineTafsirVerse(verseKey: string, data: Record<string, any>): Promise<void> {
  const db = await getDb();
  await db.put('tafsirPassages', {verseKey, data, savedAt: new Date().toISOString()});
}

export async function getOfflineTafsirVerse(verseKey: string): Promise<Record<string, any> | null> {
  const db = await getDb();
  const row = await db.get('tafsirPassages', verseKey);
  return row ? row.data : null;
}

export async function resetAllAppData(): Promise<void> {
  const db = await getDb();
  await Promise.all([
    db.clear('surahWords'),
    db.clear('translations'),
    db.clear('audioChapters'),
    db.clear('tafsirPassages'),
    db.clear('coreDatasets'),
    db.clear('userState'),
  ]);
  try {
    localStorage.clear();
  } catch {
    // ignore
  }
  try {
    sessionStorage.clear();
  } catch {
    // ignore
  }
  if (typeof caches !== 'undefined') {
    try {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((n) => n.includes('quran-data') || n.includes('quran-wbw'))
          .map((n) => caches.delete(n)),
      );
    } catch {
      // ignore
    }
  }
}

export interface PersistedUserBundle {
  settings: AppSettings;
  bookmarks: BookmarkItem[];
  highlights: HighlightItem[];
  notes: NoteItem[];
  savedWords: SavedWordItem[];
  history: ReadingHistoryItem[];
  playlists: AudioPlaylist[];
  studyProgress: StudyProgress;
  lastPosition: {surahId: number; ayahNumber: number; page: number};
}

export const DEFAULT_SETTINGS: AppSettings = {
  language: 'ar',
  theme: 'light',
  highContrast: false,
  reduceMotion: false,
  arabicFont: 'amiri',
  arabicFontSize: 32,
  lineSpacing: 2.4,
  translationFontSize: 16,
  readerLayout: 'mushaf',
  displayMode: 'translation',
  primaryTranslation: 'ar.muyassar',
  comparisonTranslation: 'en.sahih',
  wordPanelMode: 'simple',
  defaultReciterId: 7,
  autoScrollAudio: true,
  hoverPreviewWords: true,
  enableWordTafsir: true,
};

export const DEFAULT_STUDY_PROGRESS: StudyProgress = {
  memorizedVerses: {},
  vocabMasteredRoots: {},
  dailyGoalPages: 4,
  pagesReadToday: 0,
  lastActiveDate: new Date().toISOString().slice(0, 10),
  reminderEnabled: false,
  reminderTime: '20:00',
};

export async function loadUserBundle(): Promise<PersistedUserBundle> {
  const today = new Date().toISOString().slice(0, 10);
  try {
    const db = await getDb();
    const raw = (await db.get('userState', 'bundle')) as Partial<PersistedUserBundle> | undefined;
    const sp = {...DEFAULT_STUDY_PROGRESS, ...(raw?.studyProgress || {})};
    if (sp.lastActiveDate !== today) {
      sp.pagesReadToday = 0;
      sp.lastActiveDate = today;
    }
    const mergedSettings: AppSettings = {
      ...DEFAULT_SETTINGS,
      ...(raw?.settings || {}),
    };
    if ((mergedSettings.readerLayout as string) === 'continuous') {
      mergedSettings.readerLayout = 'mushaf';
    }
    return {
      settings: mergedSettings,
      bookmarks: Array.isArray(raw?.bookmarks) ? raw.bookmarks : [],
      highlights: Array.isArray(raw?.highlights) ? raw.highlights : [],
      notes: Array.isArray(raw?.notes) ? raw.notes : [],
      savedWords: Array.isArray(raw?.savedWords) ? raw.savedWords : [],
      history: Array.isArray(raw?.history) ? raw.history : [],
      playlists: Array.isArray(raw?.playlists) ? raw.playlists : [],
      studyProgress: sp,
      lastPosition: raw?.lastPosition || {surahId: 1, ayahNumber: 1, page: 1},
    };
  } catch {
    return {
      settings: DEFAULT_SETTINGS,
      bookmarks: [],
      highlights: [],
      notes: [],
      savedWords: [],
      history: [],
      playlists: [],
      studyProgress: DEFAULT_STUDY_PROGRESS,
      lastPosition: {surahId: 1, ayahNumber: 1, page: 1},
    };
  }
}

export async function saveUserBundle(bundle: PersistedUserBundle): Promise<void> {
  const db = await getDb();
  await db.put('userState', bundle, 'bundle');
}
