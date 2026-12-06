import type {
  CuratedTafsirEntry,
  QuranMetadata,
  QuranUthmaniDataset,
  QuranWord,
  ReciterInfo,
  RootIndexEntry,
  SurahWordsMap,
  TranslationDataset,
  WordOccurrenceItem,
} from '../types/quran';
import {normalizeArabicSearch} from './arabic';
import {
  getAllOfflineSurahWords,
  getOfflineAudioChapter,
  getOfflineCoreDataset,
  getOfflineSurahWords,
  getOfflineTranslation,
  saveOfflineAudioChapter,
  saveOfflineCoreDataset,
  saveOfflineSurahWords,
  saveOfflineTranslation,
} from './offlineDb';
import type {AudioChapterPayload} from '../types/quran';

export const RECITERS: ReciterInfo[] = [
  {id: 7, nameAr: 'مشاري بن راشد العفاسي', nameEn: 'Mishary Rashid Alafasy', styleAr: 'مرتل', styleEn: 'Murattal'},
  {id: 2, nameAr: 'عبد الباسط عبد الصمد (مرتل)', nameEn: 'AbdulBaset AbdulSamad (Murattal)', styleAr: 'مرتل', styleEn: 'Murattal'},
  {id: 1, nameAr: 'عبد الباسط عبد الصمد (مجود)', nameEn: 'AbdulBaset AbdulSamad (Mujawwad)', styleAr: 'مجود', styleEn: 'Mujawwad'},
  {id: 6, nameAr: 'محمود خليل الحصري', nameEn: 'Mahmoud Khalil Al-Husary', styleAr: 'مرتل', styleEn: 'Murattal'},
  {id: 12, nameAr: 'محمود خليل الحصري (المعلم)', nameEn: 'Al-Husary (Muallim)', styleAr: 'تعليمي', styleEn: 'Muallim'},
  {id: 9, nameAr: 'محمد صديق المنشاوي', nameEn: 'Mohamed Siddiq Al-Minshawi', styleAr: 'مرتل', styleEn: 'Murattal'},
  {id: 3, nameAr: 'عبد الرحمن السديس', nameEn: 'Abdur-Rahman as-Sudais', styleAr: 'الحرم المكي', styleEn: 'Haramain'},
  {id: 10, nameAr: 'سعود الشريم', nameEn: 'Sa‘ud ash-Shuraim', styleAr: 'الحرم المكي', styleEn: 'Haramain'},
  {id: 159, nameAr: 'ماهر المعيقلي', nameEn: 'Maher Al-Muaiqly', styleAr: 'الحرم المكي', styleEn: 'Haramain'},
  {id: 174, nameAr: 'ياسر الدوسري', nameEn: 'Yasser Ad-Dussary', styleAr: 'الحرم المكي', styleEn: 'Haramain'},
  {id: 160, nameAr: 'بندر بليلة', nameEn: 'Bandar Baleela', styleAr: 'الحرم المكي', styleEn: 'Haramain'},
  {id: 104, nameAr: 'ناصر القطامي', nameEn: 'Nasser Al-Qatami', styleAr: 'مرتل', styleEn: 'Murattal'},
  {id: 13, nameAr: 'سعد الغامدي', nameEn: 'Saad Al-Ghamdi', styleAr: 'مرتل', styleEn: 'Murattal'},
  {id: 19, nameAr: 'أحمد بن علي العجمي', nameEn: 'Ahmed ibn Ali Al-Ajmi', styleAr: 'مرتل', styleEn: 'Murattal'},
  {id: 14, nameAr: 'فارس عباد', nameEn: 'Fares Abbad', styleAr: 'مرتل', styleEn: 'Murattal'},
  {id: 4, nameAr: 'أبو بكر الشاطري', nameEn: 'Abu Bakr al-Shatri', styleAr: 'مرتل', styleEn: 'Murattal'},
  {id: 5, nameAr: 'هاني الرفاعي', nameEn: 'Hani ar-Rifai', styleAr: 'مرتل', styleEn: 'Murattal'},
  {id: 161, nameAr: 'خليفة الطنيجي', nameEn: 'Khalifah Al-Tunaiji', styleAr: 'مرتل', styleEn: 'Murattal'},
  {id: 158, nameAr: 'علي جابر', nameEn: 'Ali Jaber', styleAr: 'الحرم المكي', styleEn: 'Haramain'},
  {id: 11, nameAr: 'عبد المحسن القاسم', nameEn: 'Abdul Muhsin Al-Qasim', styleAr: 'الحرم النبوي', styleEn: 'Madinah'},
  {id: 17, nameAr: 'سهل ياسين', nameEn: 'Sahl Yassin', styleAr: 'مرتل', styleEn: 'Murattal'},
  {id: 18, nameAr: 'صلاح بوخاطر', nameEn: 'Salah Bukhatir', styleAr: 'مرتل', styleEn: 'Murattal'},
];

export const TRANSLATION_CATALOG = [
  {id: 'ar.muyassar', file: '/data/translations/ar-muyassar.json', nameAr: 'التفسير الميسر', nameEn: 'Tafsir al-Muyassar (Arabic)', lang: 'ar'},
  {id: 'en.sahih', file: '/data/translations/en-sahih.json', nameAr: 'صحيح إنترناشونال (إنجليزي)', nameEn: 'Saheeh International', lang: 'en'},
  {id: 'en.pickthall', file: '/data/translations/en-pickthall.json', nameAr: 'ترجمة بيكثال (إنجليزي)', nameEn: 'Mohammed Marmaduke Pickthall', lang: 'en'},
  {id: 'en.transliteration', file: '/data/translations/en-transliteration.json', nameAr: 'النقحرة الصوتية (لاتيني)', nameEn: 'Arabic Transliteration', lang: 'en'},
];

export const QURAN_TOPICS = [
  {id: 'mercy', ar: 'الرحمة', en: 'Mercy & Compassion', query: 'رحم', refs: ['1:1', '6:12', '7:156', '21:107', '39:53']},
  {id: 'tawhid', ar: 'التوحيد والعظمة', en: 'Oneness of Allah (Tawhid)', query: 'اله', refs: ['2:255', '112:1', '59:22', '59:23', '59:24']},
  {id: 'guidance', ar: 'الهداية والنور', en: 'Guidance & Light', query: 'هدي', refs: ['1:6', '2:2', '24:35', '6:122']},
  {id: 'patience', ar: 'الصبر والثبات', en: 'Patience & Perseverance', query: 'صبر', refs: ['2:45', '2:153', '3:200', '39:10', '103:3']},
  {id: 'prayer', ar: 'الصلاة والذكر', en: 'Prayer & Remembrance', query: 'صلو', refs: ['2:3', '2:152', '20:14', '29:45']},
  {id: 'repentance', ar: 'التوبة والمغفرة', en: 'Repentance & Forgiveness', query: 'توب', refs: ['2:37', '3:135', '4:110', '39:53', '66:8']},
  {id: 'justice', ar: 'العدل والإحسان', en: 'Justice & Excellence', query: 'عدل', refs: ['4:135', '5:8', '16:90', '49:9']},
  {id: 'creation', ar: 'الخلق والآيات الكونية', en: 'Creation & Cosmic Signs', query: 'خلق', refs: ['2:164', '3:190', '23:12', '55:1', '88:17']},
  {id: 'gratitude', ar: 'الشكر والنعمة', en: 'Gratitude & Blessings', query: 'شكر', refs: ['14:7', '16:18', '27:40', '31:12']},
  {id: 'dua', ar: 'الدعاء والمناجاة', en: 'Supplication (Du‘a)', query: 'دعو', refs: ['2:186', '2:201', '3:8', '40:60']},
];

let metadataCache: QuranMetadata | null = null;
let uthmaniCache: QuranUthmaniDataset | null = null;
let rootsCache: Record<string, RootIndexEntry> | null = null;
let rootMeaningsEnCache: Record<string, string> | null = null;
let rootMeaningsArCache: Record<string, string> | null = null;
let curatedEnCache: Record<string, CuratedTafsirEntry> | null = null;
let curatedArCache: Record<string, CuratedTafsirEntry> | null = null;
const surahWordsMemCache = new Map<number, SurahWordsMap>();
const translationMemCache = new Map<string, TranslationDataset>();

async function loadCoreJson<T>(dbKey: string, url: string, throwOnError: boolean): Promise<T> {
  const offline = await getOfflineCoreDataset<T>(dbKey).catch(() => null);
  if (offline) return offline;

  const res = await fetch(url);
  if (!res.ok) {
    if (throwOnError) throw new Error(`Failed to load ${url}`);
    return {} as T;
  }
  const data = (await res.json()) as T;
  saveOfflineCoreDataset(dbKey, data).catch(() => undefined);
  return data;
}

export async function loadQuranMetadata(): Promise<QuranMetadata> {
  if (metadataCache) return metadataCache;
  metadataCache = await loadCoreJson<QuranMetadata>('metadata', '/data/quran-metadata.json', true);
  return metadataCache;
}

export async function loadQuranUthmani(): Promise<QuranUthmaniDataset> {
  if (uthmaniCache) return uthmaniCache;
  uthmaniCache = await loadCoreJson<QuranUthmaniDataset>('uthmani', '/data/quran-uthmani.json', true);
  return uthmaniCache;
}

export async function loadRootsIndex(): Promise<Record<string, RootIndexEntry>> {
  if (rootsCache) return rootsCache;
  rootsCache = await loadCoreJson<Record<string, RootIndexEntry>>('roots', '/data/roots.json', true);
  return rootsCache;
}

export async function loadRootMeanings(lang: 'ar' | 'en'): Promise<Record<string, string>> {
  if (lang === 'ar') {
    if (rootMeaningsArCache) return rootMeaningsArCache;
    rootMeaningsArCache = await loadCoreJson<Record<string, string>>('root-meanings-ar', '/data/root-meanings-ar.json', false);
    return rootMeaningsArCache;
  }
  if (rootMeaningsEnCache) return rootMeaningsEnCache;
  rootMeaningsEnCache = await loadCoreJson<Record<string, string>>('root-meanings-en', '/data/root-meanings.json', false);
  return rootMeaningsEnCache;
}

export async function loadCuratedTafsir(lang: 'ar' | 'en'): Promise<Record<string, CuratedTafsirEntry>> {
  if (lang === 'ar') {
    if (curatedArCache) return curatedArCache;
    curatedArCache = await loadCoreJson<Record<string, CuratedTafsirEntry>>('curated-tafsir-ar', '/data/curated-tafsir-ar.json', false);
    return curatedArCache;
  }
  if (curatedEnCache) return curatedEnCache;
  curatedEnCache = await loadCoreJson<Record<string, CuratedTafsirEntry>>('curated-tafsir-en', '/data/curated-tafsir.json', false);
  return curatedEnCache;
}

export async function cacheCoreOfflineBundle(): Promise<void> {
  await Promise.all([
    loadQuranMetadata(),
    loadQuranUthmani(),
    loadRootsIndex(),
    loadRootMeanings('ar'),
    loadRootMeanings('en'),
    loadCuratedTafsir('ar'),
    loadCuratedTafsir('en'),
  ]);
  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open('quran-data-cache');
      await cache.addAll([
        '/data/quran-metadata.json',
        '/data/quran-uthmani.json',
        '/data/roots.json',
        '/data/root-meanings-ar.json',
        '/data/root-meanings.json',
        '/data/curated-tafsir-ar.json',
        '/data/curated-tafsir.json',
      ]);
    } catch {
      // Ignore Cache API errors if unavailable
    }
  }
}

export async function loadSurahWords(surahId: number): Promise<SurahWordsMap> {
  if (surahWordsMemCache.has(surahId)) {
    return surahWordsMemCache.get(surahId)!;
  }
  const offline = await getOfflineSurahWords(surahId).catch(() => null);
  if (offline) {
    surahWordsMemCache.set(surahId, offline);
    return offline;
  }
  const padded = String(surahId).padStart(3, '0');
  const url = `/data/words/${padded}.json`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to load Surah ${surahId} morphology`);
  const data = (await res.json()) as SurahWordsMap;
  surahWordsMemCache.set(surahId, data);
  saveOfflineSurahWords(surahId, data).catch(() => undefined);
  return data;
}

export async function loadTranslation(id: string): Promise<TranslationDataset | null> {
  if (translationMemCache.has(id)) {
    return translationMemCache.get(id)!;
  }
  const offline = await getOfflineTranslation(id).catch(() => null);
  if (offline) {
    translationMemCache.set(id, offline);
    return offline;
  }
  const entry = TRANSLATION_CATALOG.find((t) => t.id === id);
  if (!entry) return null;
  const res = await fetch(entry.file);
  if (!res.ok) throw new Error(`Failed to load translation ${id}`);
  const data = (await res.json()) as TranslationDataset;
  translationMemCache.set(id, data);
  saveOfflineTranslation(id, data).catch(() => undefined);
  return data;
}

export async function fetchChapterAudioMetadata(reciterId: number, chapter: number): Promise<AudioChapterPayload> {
  try {
    const res = await fetch(`/api/audio/chapter?reciterId=${reciterId}&chapter=${chapter}`);
    if (res.ok) {
      const payload = (await res.json()) as AudioChapterPayload;
      if (payload?.audioUrl) {
        payload.audioUrl = payload.audioUrl.replace(/([^:]\/)\/+/g, '$1');
        return payload;
      }
    }
  } catch {
    // Fall back directly to api.quran.com (CORS-enabled)
  }

  const fallbackRes = await fetch(
    `https://api.quran.com/api/v4/chapter_recitations/${reciterId}/${chapter}?segments=true`,
  );
  if (!fallbackRes.ok) {
    throw new Error(`Audio metadata unavailable (${fallbackRes.status})`);
  }
  const raw = (await fallbackRes.json()) as {
    audio_file?: {
      audio_url?: string;
      file_size?: number;
      timestamps?: AudioChapterPayload['timestamps'];
    };
  };
  const audioUrl = raw?.audio_file?.audio_url
    ? raw.audio_file.audio_url.replace(/([^:]\/)\/+/g, '$1')
    : '';
  if (!audioUrl) {
    throw new Error('Audio URL unavailable for this reciter');
  }
  return {
    reciterId,
    chapter,
    audioUrl,
    fileSize: raw.audio_file?.file_size || 0,
    timestamps: raw.audio_file?.timestamps || [],
  };
}

export async function downloadAudioChapterOffline(reciterId: number, chapter: number): Promise<void> {
  const existing = await getOfflineAudioChapter(reciterId, chapter).catch(() => null);
  if (existing) return;

  const meta = await fetchChapterAudioMetadata(reciterId, chapter);

  let blob: Blob | null = null;
  try {
    const directRes = await fetch(meta.audioUrl);
    if (directRes.ok) {
      blob = await directRes.blob();
    }
  } catch {
    // Fall back to same-origin server audio stream proxy
  }

  if (!blob || blob.size < 1024) {
    const proxyRes = await fetch(`/api/audio/stream?reciterId=${reciterId}&chapter=${chapter}`);
    if (!proxyRes.ok) {
      const errBody = (await proxyRes.json().catch(() => null)) as {error?: string} | null;
      throw new Error(errBody?.error || `Audio download failed (${proxyRes.status})`);
    }
    blob = await proxyRes.blob();
  }

  if (!blob || blob.size < 1024) {
    throw new Error('Downloaded audio file is empty');
  }

  await saveOfflineAudioChapter(reciterId, chapter, blob, meta);
}

export async function findWordOccurrences(word: QuranWord): Promise<{
  exactMatches: WordOccurrenceItem[];
  lemmaMatches: WordOccurrenceItem[];
}> {
  const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
  if (isOnline) {
    try {
      const params = new URLSearchParams({
        arabic: word.ar,
        lemma: word.lem || '',
        limit: '50',
      });
      const res = await fetch(`/api/words/occurrences?${params.toString()}`);
      if (res.ok) {
        return (await res.json()) as {exactMatches: WordOccurrenceItem[]; lemmaMatches: WordOccurrenceItem[]};
      }
    } catch {
      // Offline fallback across cached Surahs
    }
  }

  // Hydrate any offline-saved surahs from IndexedDB into memory so offline occurrence search covers all downloaded surahs
  if (surahWordsMemCache.size < 114) {
    const allOffline = await getAllOfflineSurahWords().catch(() => []);
    for (const row of allOffline) {
      if (!surahWordsMemCache.has(row.surahId)) {
        surahWordsMemCache.set(row.surahId, row.data);
      }
    }
  }

  const targetNorm = normalizeArabicSearch(word.ar);
  const exactMatches: WordOccurrenceItem[] = [];
  const lemmaMatches: WordOccurrenceItem[] = [];

  for (const surahMap of surahWordsMemCache.values()) {
    for (const verseWords of Object.values(surahMap)) {
      for (const w of verseWords) {
        if (normalizeArabicSearch(w.ar) === targetNorm) {
          exactMatches.push({id: w.id, verseKey: w.k, ar: w.ar, tr: w.tr, en: w.en});
        } else if (word.lem && w.lem === word.lem) {
          lemmaMatches.push({id: w.id, verseKey: w.k, ar: w.ar, tr: w.tr, en: w.en});
        }
      }
    }
  }
  return {exactMatches: exactMatches.slice(0, 50), lemmaMatches: lemmaMatches.slice(0, 50)};
}
