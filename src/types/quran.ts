export type UILanguage = 'ar' | 'en';
export type ThemeMode = 'light' | 'sepia' | 'dark';
export type ReaderLayout = 'mushaf' | 'surah_pages' | 'verse' | 'tafsir_side';
export type DisplayContentMode = 'arabic' | 'translation' | 'comparison';
export type ArabicFontFamily = 'amiri' | 'scheherazade' | 'naskh';
export type WordPanelMode = 'simple' | 'advanced';
export type HighlightColor = 'gold' | 'emerald' | 'sky' | 'rose';
export type AppSection = 'quran' | 'search' | 'saved' | 'audio';

export type ReviewStatus =
  | 'not_processed'
  | 'data_imported'
  | 'sources_checked'
  | 'linguistically_reviewed'
  | 'tafsir_reviewed'
  | 'approved'
  | 'needs_correction';

export interface SurahMeta {
  id: number;
  nameArabic: string;
  nameSimple: string;
  nameComplex: string;
  translatedName: string;
  revelationPlace: 'makkah' | 'madinah';
  revelationOrder: number;
  bismillahPre: boolean;
  versesCount: number;
  wordCount: number;
  pages: [number, number];
  juzNumbers: number[];
}

export interface JuzMeta {
  juz: number;
  startVerseKey: string;
  endVerseKey: string;
  startSurah: number;
  startAyah: number;
  firstPage: number;
}

export interface HizbQuarterMeta {
  quarter: number;
  hizb: number;
  rubInHizb: number;
  juz: number;
  verseKey: string;
  surah: number;
  ayah: number;
  page: number;
}

export interface QuranMetadata {
  surahs: SurahMeta[];
  juzs: JuzMeta[];
  hizbQuarters: HizbQuarterMeta[];
}

export interface AyahRaw {
  n: number;
  k: string;
  t: string;
  j: number;
  p: number;
  hq: number;
  r: number;
  m: number;
  s: boolean;
}

export interface SurahTextRaw {
  id: number;
  ayahs: AyahRaw[];
}

export interface QuranUthmaniDataset {
  source: string;
  license: string;
  sha256: string;
  surahs: SurahTextRaw[];
}

export interface MorphSegment {
  ar: string;
  pos: string;
  feat: string;
}

export interface QuranWord {
  id: string;
  k: string;
  pos: number;
  ar: string;
  tr: string;
  en: string;
  root: string | null;
  lem: string | null;
  posTag: string;
  segs: MorphSegment[];
}

export type SurahWordsMap = Record<string, QuranWord[]>;

export interface RootIndexEntry {
  count: number;
  lems: string[];
  refs: string[];
}

export interface TranslationDataset {
  id: string;
  name: string;
  author: string;
  language: string;
  source: string;
  verses: Record<string, string>;
}

export interface TafsirSourceCitation {
  book: string;
  author: string;
  section: string;
  scope: 'word' | 'verse';
}

export interface AlternativeMeaningItem {
  meaning: string;
  explanation: string;
}

export interface StoredWordExplanation {
  id: string;
  status: ReviewStatus;
  simpleMeaningEn?: string;
  simpleMeaningAr?: string;
  contextualMeaningEn?: string;
  contextualMeaningAr?: string;
  verseContributionEn?: string;
  verseContributionAr?: string;
  pattern?: string;
  grammaticalRoleEn?: string;
  grammaticalRoleAr?: string;
  alternativeMeaningsEn?: AlternativeMeaningItem[];
  alternativeMeaningsAr?: AlternativeMeaningItem[];
  tafsirAnalysisEn?: string;
  tafsirAnalysisAr?: string;
  scholarlyDifferencesEn?: string;
  scholarlyDifferencesAr?: string;
  uncertaintiesEn?: string;
  uncertaintiesAr?: string;
  relatedWords?: string[];
  sources?: TafsirSourceCitation[];
  sourcesAr?: TafsirSourceCitation[];
  sourcesEn?: TafsirSourceCitation[];
  reviewerNote?: string;
  updatedAt: string;
  generatedBy?: 'curated' | 'editorial';
}

export interface CuratedTafsirEntry {
  id: string;
  contextualMeaning: string;
  simpleExplanation: string;
  pattern?: string;
  grammaticalRole?: string;
  alternativeMeanings?: AlternativeMeaningItem[];
  tafsirAnalysis?: string;
  sources?: TafsirSourceCitation[];
  status: ReviewStatus;
}

export interface VerseTafsirPassage {
  sourceId: number;
  nameAr: string;
  nameEn: string;
  authorAr: string;
  authorEn: string;
  verseKey: string;
  text: string;
  fetchedAt?: string;
}

export interface ReciterInfo {
  id: number;
  nameAr: string;
  nameEn: string;
  styleAr: string;
  styleEn: string;
}

export interface AudioTimestampVerse {
  verse_key: string;
  timestamp_from: number;
  timestamp_to: number;
  segments?: number[][];
}

export interface AudioChapterPayload {
  reciterId: number;
  chapter: number;
  audioUrl: string;
  fileSize: number;
  timestamps: AudioTimestampVerse[];
}

export interface BookmarkItem {
  verseKey: string;
  surahId: number;
  ayahNumber: number;
  page: number;
  createdAt: string;
  label?: string;
}

export interface HighlightItem {
  verseKey: string;
  color: HighlightColor;
  updatedAt: string;
}

export interface NoteItem {
  verseKey: string;
  text: string;
  updatedAt: string;
}

export interface SavedWordItem {
  wordId: string;
  verseKey: string;
  ar: string;
  tr: string;
  en: string;
  root: string | null;
  simpleSummary: string;
  savedAt: string;
}

export interface ReadingHistoryItem {
  verseKey: string;
  surahId: number;
  page: number;
  visitedAt: string;
}

export interface AudioPlaylist {
  id: string;
  name: string;
  reciterId: number;
  items: Array<{surahId: number; startAyah: number; endAyah: number}>;
  createdAt: string;
}

export interface StudyProgress {
  memorizedVerses: Record<string, string>;
  vocabMasteredRoots: Record<string, {attempts: number; correct: number; lastSeenAt: string}>;
  dailyGoalPages: number;
  pagesReadToday: number;
  lastActiveDate: string;
  reminderEnabled: boolean;
  reminderTime: string;
}

export interface AppSettings {
  language: UILanguage;
  theme: ThemeMode;
  highContrast: boolean;
  reduceMotion: boolean;
  arabicFont: ArabicFontFamily;
  arabicFontSize: number;
  lineSpacing: number;
  translationFontSize: number;
  readerLayout: ReaderLayout;
  displayMode: DisplayContentMode;
  primaryTranslation: string;
  comparisonTranslation: string;
  wordPanelMode: WordPanelMode;
  defaultReciterId: number;
  autoScrollAudio: boolean;
  hoverPreviewWords: boolean;
  enableWordTafsir: boolean;
}

export interface WordOccurrenceItem {
  id: string;
  verseKey: string;
  ar: string;
  tr: string;
  en: string;
}

export interface CoverageStats {
  totalCorpusWords: number;
  storedRecords: number;
  counts: Record<ReviewStatus, number>;
}
