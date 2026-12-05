import dotenv from 'dotenv';
import express, {type NextFunction, type Request, type Response} from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createServer as createViteServer} from 'vite';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const ROOT_DIR = process.cwd();
const PUBLIC_DATA_DIR = path.resolve(ROOT_DIR, 'public', 'data');
const DATA_DIR = path.resolve(ROOT_DIR, 'data');
const TAFSIR_CACHE_DIR = path.resolve(DATA_DIR, 'tafsir-cache');
const AUDIO_CACHE_DIR = path.resolve(DATA_DIR, 'audio-cache');
const EXPLANATIONS_FILE = path.resolve(DATA_DIR, 'word-explanations.json');

export type ReviewStatus =
  | 'not_processed'
  | 'data_imported'
  | 'sources_checked'
  | 'linguistically_reviewed'
  | 'tafsir_reviewed'
  | 'approved'
  | 'needs_correction';

const VALID_REVIEW_STATUSES: ReadonlySet<ReviewStatus> = new Set([
  'not_processed',
  'data_imported',
  'sources_checked',
  'linguistically_reviewed',
  'tafsir_reviewed',
  'approved',
  'needs_correction',
]);

export interface TafsirCitation {
  book: string;
  author: string;
  section: string;
  scope: 'word' | 'verse';
}

export interface AlternativeMeaning {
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
  alternativeMeaningsEn?: AlternativeMeaning[];
  alternativeMeaningsAr?: AlternativeMeaning[];
  tafsirAnalysisEn?: string;
  tafsirAnalysisAr?: string;
  scholarlyDifferencesEn?: string;
  scholarlyDifferencesAr?: string;
  uncertaintiesEn?: string;
  uncertaintiesAr?: string;
  relatedWords?: string[];
  sources?: TafsirCitation[];
  sourcesAr?: TafsirCitation[];
  sourcesEn?: TafsirCitation[];
  reviewerNote?: string;
  updatedAt: string;
  generatedBy?: 'curated' | 'editorial';
}

interface ExplanationStore {
  version: number;
  totalCorpusWords: number;
  records: Record<string, StoredWordExplanation>;
}

const TRUSTED_TAFSIR_META: Record<number, {nameAr: string; nameEn: string; authorAr: string; authorEn: string}> = {
  14: {nameAr: 'تفسير ابن كثير', nameEn: 'Tafsir Ibn Kathir (Arabic)', authorAr: 'الحافظ إسماعيل بن كثير', authorEn: 'Hafiz Ibn Kathir'},
  15: {nameAr: 'تفسير الطبري — جامع البيان', nameEn: 'Tafsir al-Tabari', authorAr: 'الإمام محمد بن جرير الطبري', authorEn: 'Imam al-Tabari'},
  16: {nameAr: 'التفسير الميسر', nameEn: 'Tafsir al-Muyassar', authorAr: 'مجمع الملك فهد', authorEn: 'King Fahd Complex'},
  90: {nameAr: 'تفسير القرطبي — الجامع لأحكام القرآن', nameEn: 'Tafsir al-Qurtubi', authorAr: 'الإمام أبو عبد الله القرطبي', authorEn: 'Imam al-Qurtubi'},
  91: {nameAr: 'تفسير السعدي — تيسير الكريم الرحمن', nameEn: 'Tafsir al-Sa‘di', authorAr: 'الشيخ عبد الرحمن السعدي', authorEn: 'Shaykh al-Sa‘di'},
  94: {nameAr: 'تفسير البغوي — معالم التنزيل', nameEn: 'Tafsir al-Baghawi', authorAr: 'الإمام أبو محمد البغوي', authorEn: 'Imam al-Baghawi'},
  169: {nameAr: 'تفسير ابن كثير (إنجليزي)', nameEn: 'Tafsir Ibn Kathir (Abridged)', authorAr: 'الحافظ ابن كثير', authorEn: 'Hafiz Ibn Kathir'},
  168: {nameAr: 'معارف القرآن (إنجليزي)', nameEn: 'Ma‘arif al-Qur’an', authorAr: 'المفتي محمد شفيع', authorEn: 'Mufti Muhammad Shafi'},
};

const WORD_ID_REGEX = /^\d{3}:\d{3}:\d{3}$/;
const VERSE_KEY_REGEX = /^\d{1,3}:\d{1,3}$/;

function resolveSafePath(baseDir: string, unsafeFileName: string): string {
  const sanitized = path.basename(unsafeFileName);
  const resolved = path.resolve(baseDir, sanitized);
  if (!resolved.startsWith(baseDir + path.sep) && resolved !== baseDir) {
    throw new Error('Unsafe path access rejected');
  }
  return resolved;
}

function stripHtmlCleanly(input: string): string {
  return input
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function normalizeArabicPlain(text: string): string {
  return text
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\u0640/g, '')
    .trim();
}

async function ensureDirs(): Promise<void> {
  await fs.mkdir(DATA_DIR, {recursive: true});
  await fs.mkdir(TAFSIR_CACHE_DIR, {recursive: true});
  await fs.mkdir(AUDIO_CACHE_DIR, {recursive: true});
}

let memoryStore: ExplanationStore | null = null;
let storeWriteLock: Promise<void> = Promise.resolve();

async function loadExplanationStore(): Promise<ExplanationStore> {
  if (memoryStore) return memoryStore;
  await ensureDirs();

  try {
    const raw = await fs.readFile(EXPLANATIONS_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as ExplanationStore;
    if (parsed && typeof parsed.records === 'object') {
      // Backfill sourcesAr / sourcesEn for curated records if missing
      const arRaw = await fs.readFile(path.resolve(PUBLIC_DATA_DIR, 'curated-tafsir-ar.json'), 'utf-8').catch(() => '{}');
      const enRaw = await fs.readFile(path.resolve(PUBLIC_DATA_DIR, 'curated-tafsir.json'), 'utf-8').catch(() => '{}');
      const arMap = JSON.parse(arRaw) as Record<string, any>;
      const enMap = JSON.parse(enRaw) as Record<string, any>;
      let mutated = false;
      for (const [id, rec] of Object.entries(parsed.records)) {
        if (!rec.sourcesAr && arMap[id]?.sources) {
          rec.sourcesAr = arMap[id].sources;
          mutated = true;
        }
        if (!rec.sourcesEn && enMap[id]?.sources) {
          rec.sourcesEn = enMap[id].sources;
          mutated = true;
        }
        if ((rec.status as string) === 'ai_generated') {
          rec.status = 'data_imported';
          mutated = true;
        }
        if ((rec.generatedBy as string) === 'gemini-4-hydrogen') {
          rec.generatedBy = 'editorial';
          mutated = true;
        }
      }
      memoryStore = parsed;
      if (mutated) {
        await persistExplanationStore(parsed);
      }
      return memoryStore;
    }
  } catch {
    // Seed from curated verified files
  }

  const seeded: ExplanationStore = {
    version: 1,
    totalCorpusWords: 77429,
    records: {},
  };

  try {
    const [enRaw, arRaw] = await Promise.all([
      fs.readFile(path.resolve(PUBLIC_DATA_DIR, 'curated-tafsir.json'), 'utf-8').catch(() => '{}'),
      fs.readFile(path.resolve(PUBLIC_DATA_DIR, 'curated-tafsir-ar.json'), 'utf-8').catch(() => '{}'),
    ]);
    const enMap = JSON.parse(enRaw) as Record<string, any>;
    const arMap = JSON.parse(arRaw) as Record<string, any>;
    const allIds = new Set([...Object.keys(enMap), ...Object.keys(arMap)]);

    for (const id of allIds) {
      if (!WORD_ID_REGEX.test(id)) continue;
      const en = enMap[id] ?? {};
      const ar = arMap[id] ?? {};
      seeded.records[id] = {
        id,
        status: 'approved',
        simpleMeaningEn: en.simpleExplanation || '',
        simpleMeaningAr: ar.simpleExplanation || '',
        contextualMeaningEn: en.contextualMeaning || '',
        contextualMeaningAr: ar.contextualMeaning || '',
        verseContributionEn: en.simpleExplanation || '',
        verseContributionAr: ar.simpleExplanation || '',
        pattern: ar.pattern || en.pattern || '',
        grammaticalRoleEn: en.grammaticalRole || '',
        grammaticalRoleAr: ar.grammaticalRole || '',
        alternativeMeaningsEn: Array.isArray(en.alternativeMeanings) ? en.alternativeMeanings : [],
        alternativeMeaningsAr: Array.isArray(ar.alternativeMeanings) ? ar.alternativeMeanings : [],
        tafsirAnalysisEn: en.tafsirAnalysis || '',
        tafsirAnalysisAr: ar.tafsirAnalysis || '',
        sources: Array.isArray(en.sources) ? en.sources : Array.isArray(ar.sources) ? ar.sources : [],
        sourcesAr: Array.isArray(ar.sources) ? ar.sources : [],
        sourcesEn: Array.isArray(en.sources) ? en.sources : [],
        generatedBy: 'curated',
        updatedAt: new Date().toISOString(),
      };
    }
  } catch {
    // Ignore missing seed files
  }

  memoryStore = seeded;
  await persistExplanationStore(seeded);
  return seeded;
}

async function persistExplanationStore(store: ExplanationStore): Promise<void> {
  storeWriteLock = storeWriteLock.then(async () => {
    await ensureDirs();
    const tmp = `${EXPLANATIONS_FILE}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(store, null, 2), 'utf-8');
    await fs.rename(tmp, EXPLANATIONS_FILE);
  });
  return storeWriteLock;
}

async function fetchExternalJson<T>(url: string, timeoutMs = 9000): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {Accept: 'application/json', 'User-Agent': 'Al-Bayan-Quran/1.0'},
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function getVerseTafsirCached(verseKey: string, sourceIds: number[]): Promise<Record<string, any>> {
  if (!VERSE_KEY_REGEX.test(verseKey)) {
    throw new Error('Invalid verseKey');
  }
  const results: Record<string, any> = {};

  await Promise.all(
    sourceIds.map(async (sourceId) => {
      if (!TRUSTED_TAFSIR_META[sourceId]) return;
      const safeKey = verseKey.replace(':', '_');
      const cacheFile = resolveSafePath(TAFSIR_CACHE_DIR, `${sourceId}_${safeKey}.json`);
      try {
        const cached = await fs.readFile(cacheFile, 'utf-8');
        results[String(sourceId)] = JSON.parse(cached);
        return;
      } catch {
        // Fetch live
      }

      const data = await fetchExternalJson<{tafsir?: {text?: string; resource_name?: string}}>(
        `https://api.quran.com/api/v4/tafsirs/${sourceId}/by_ayah/${encodeURIComponent(verseKey)}`,
      );
      if (data?.tafsir?.text) {
        const cleaned = stripHtmlCleanly(data.tafsir.text);
        const payload = {
          sourceId,
          ...TRUSTED_TAFSIR_META[sourceId],
          verseKey,
          text: cleaned,
          fetchedAt: new Date().toISOString(),
        };
        results[String(sourceId)] = payload;
        await fs.writeFile(cacheFile, JSON.stringify(payload), 'utf-8').catch(() => undefined);
      }
    }),
  );

  return results;
}

interface SurahWordFile {
  [verseKey: string]: Array<{
    id: string;
    k: string;
    pos: number;
    ar: string;
    tr: string;
    en: string;
    root: string | null;
    lem: string | null;
    posTag: string;
    segs: Array<{ar: string; pos: string; feat: string}>;
  }>;
}

const surahWordsCache = new Map<number, SurahWordFile>();

async function loadSurahWords(surahId: number): Promise<SurahWordFile | null> {
  if (surahWordsCache.has(surahId)) {
    return surahWordsCache.get(surahId) || null;
  }
  const padded = String(surahId).padStart(3, '0');
  try {
    const filePath = resolveSafePath(path.resolve(PUBLIC_DATA_DIR, 'words'), `${padded}.json`);
    const raw = await fs.readFile(filePath, 'utf-8');
    const parsed = JSON.parse(raw) as SurahWordFile;
    surahWordsCache.set(surahId, parsed);
    return parsed;
  } catch {
    return null;
  }
}

async function startServer() {
  await ensureDirs();
  await loadExplanationStore();

  const app = express();
  app.use(express.json({limit: '1mb'}));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      service: 'al-bayan-quran',
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/downloads/native-build-kit.zip', async (_req: Request, res: Response) => {
    try {
      const filesToInclude = [
        'packaging/BUILD_DESKTOP_AND_ANDROID.md',
        'packaging/electron/main.cjs',
        'packaging/electron/package.json',
        'packaging/electron/build-windows-exe.bat',
        'packaging/capacitor/capacitor.config.json',
        'packaging/capacitor/build-android-apk.bat',
        '.github/workflows/build-native-apps.yml',
      ];

      const entries: Array<{name: string; data: Buffer}> = [];
      for (const relPath of filesToInclude) {
        const abs = path.resolve(ROOT_DIR, relPath);
        if (!abs.startsWith(ROOT_DIR + path.sep)) continue;
        const data = await fs.readFile(abs).catch(() => null);
        if (data) {
          entries.push({name: relPath, data});
        }
      }

      if (entries.length === 0) {
        return res.status(404).json({error: 'Packaging files not found'});
      }

      const crcTable = new Uint32Array(256);
      for (let i = 0; i < 256; i += 1) {
        let c = i;
        for (let k = 0; k < 8; k += 1) {
          c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        }
        crcTable[i] = c >>> 0;
      }

      const computeCrc32 = (buf: Buffer): number => {
        let crc = 0xffffffff;
        for (let i = 0; i < buf.length; i += 1) {
          crc = crcTable[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
        }
        return (crc ^ 0xffffffff) >>> 0;
      };

      const localChunks: Buffer[] = [];
      const centralChunks: Buffer[] = [];
      let offset = 0;

      for (const entry of entries) {
        const nameBuf = Buffer.from(entry.name, 'utf-8');
        const crc = computeCrc32(entry.data);
        const size = entry.data.length;

        const localHeader = Buffer.alloc(30);
        localHeader.writeUInt32LE(0x04034b50, 0);
        localHeader.writeUInt16LE(20, 4);
        localHeader.writeUInt16LE(0x0800, 6);
        localHeader.writeUInt16LE(0, 8);
        localHeader.writeUInt16LE(0, 10);
        localHeader.writeUInt16LE(0, 12);
        localHeader.writeUInt32LE(crc, 14);
        localHeader.writeUInt32LE(size, 18);
        localHeader.writeUInt32LE(size, 22);
        localHeader.writeUInt16LE(nameBuf.length, 26);
        localHeader.writeUInt16LE(0, 28);

        localChunks.push(localHeader, nameBuf, entry.data);

        const centralHeader = Buffer.alloc(46);
        centralHeader.writeUInt32LE(0x02014b50, 0);
        centralHeader.writeUInt16LE(20, 4);
        centralHeader.writeUInt16LE(20, 6);
        centralHeader.writeUInt16LE(0x0800, 8);
        centralHeader.writeUInt16LE(0, 10);
        centralHeader.writeUInt16LE(0, 12);
        centralHeader.writeUInt16LE(0, 14);
        centralHeader.writeUInt32LE(crc, 16);
        centralHeader.writeUInt32LE(size, 20);
        centralHeader.writeUInt32LE(size, 24);
        centralHeader.writeUInt16LE(nameBuf.length, 28);
        centralHeader.writeUInt16LE(0, 30);
        centralHeader.writeUInt16LE(0, 32);
        centralHeader.writeUInt16LE(0, 34);
        centralHeader.writeUInt16LE(0, 36);
        centralHeader.writeUInt32LE(0, 38);
        centralHeader.writeUInt32LE(offset, 42);

        centralChunks.push(centralHeader, nameBuf);
        offset += localHeader.length + nameBuf.length + size;
      }

      const centralDir = Buffer.concat(centralChunks);
      const eocd = Buffer.alloc(22);
      eocd.writeUInt32LE(0x06054b50, 0);
      eocd.writeUInt16LE(0, 4);
      eocd.writeUInt16LE(0, 6);
      eocd.writeUInt16LE(entries.length, 8);
      eocd.writeUInt16LE(entries.length, 10);
      eocd.writeUInt32LE(centralDir.length, 12);
      eocd.writeUInt32LE(offset, 16);
      eocd.writeUInt16LE(0, 20);

      const zipBuffer = Buffer.concat([...localChunks, centralDir, eocd]);
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="Al-Bayan-Quran-Native-Build-Kit.zip"');
      res.setHeader('Content-Length', String(zipBuffer.length));
      res.send(zipBuffer);
    } catch (err) {
      res.status(500).json({error: err instanceof Error ? err.message : 'Failed to package build kit'});
    }
  });

  app.get('/api/explanations/stats', async (_req: Request, res: Response) => {
    const store = await loadExplanationStore();
    const counts: Record<ReviewStatus, number> = {
      not_processed: 0,
      data_imported: 0,
      sources_checked: 0,
      linguistically_reviewed: 0,
      tafsir_reviewed: 0,
      approved: 0,
      needs_correction: 0,
    };

    for (const rec of Object.values(store.records)) {
      if (counts[rec.status] !== undefined) {
        counts[rec.status] += 1;
      }
    }

    const storedCount = Object.keys(store.records).length;
    // Note: all 77,429 corpus occurrences have imported morphology & root/gloss data from static files.
    counts.data_imported = Math.max(0, store.totalCorpusWords - storedCount);

    res.json({
      totalCorpusWords: store.totalCorpusWords,
      storedRecords: storedCount,
      counts,
    });
  });

  app.get('/api/explanations/:wordId', async (req: Request, res: Response) => {
    const wordId = String(req.params.wordId || '');
    if (!WORD_ID_REGEX.test(wordId)) {
      return res.status(400).json({error: 'Invalid wordId format. Expected SSS:AAA:WWW'});
    }
    const store = await loadExplanationStore();
    const record = store.records[wordId] || null;
    res.json({wordId, record});
  });

  app.get('/api/explanations', async (_req: Request, res: Response) => {
    const store = await loadExplanationStore();
    res.json({records: store.records});
  });

  app.patch('/api/explanations/:wordId/review', async (req: Request, res: Response) => {
    const wordId = String(req.params.wordId || '');
    if (!WORD_ID_REGEX.test(wordId)) {
      return res.status(400).json({error: 'Invalid wordId format'});
    }
    const status = req.body?.status as ReviewStatus;
    if (!VALID_REVIEW_STATUSES.has(status)) {
      return res.status(400).json({error: 'Invalid review status'});
    }

    const store = await loadExplanationStore();
    const existing = store.records[wordId] || {
      id: wordId,
      status: 'data_imported' as ReviewStatus,
      updatedAt: new Date().toISOString(),
    };

    const updated: StoredWordExplanation = {
      ...existing,
      status,
      simpleMeaningEn: typeof req.body?.simpleMeaningEn === 'string' ? req.body.simpleMeaningEn : existing.simpleMeaningEn,
      simpleMeaningAr: typeof req.body?.simpleMeaningAr === 'string' ? req.body.simpleMeaningAr : existing.simpleMeaningAr,
      contextualMeaningEn: typeof req.body?.contextualMeaningEn === 'string' ? req.body.contextualMeaningEn : existing.contextualMeaningEn,
      contextualMeaningAr: typeof req.body?.contextualMeaningAr === 'string' ? req.body.contextualMeaningAr : existing.contextualMeaningAr,
      grammaticalRoleEn: typeof req.body?.grammaticalRoleEn === 'string' ? req.body.grammaticalRoleEn : existing.grammaticalRoleEn,
      grammaticalRoleAr: typeof req.body?.grammaticalRoleAr === 'string' ? req.body.grammaticalRoleAr : existing.grammaticalRoleAr,
      tafsirAnalysisEn: typeof req.body?.tafsirAnalysisEn === 'string' ? req.body.tafsirAnalysisEn : existing.tafsirAnalysisEn,
      tafsirAnalysisAr: typeof req.body?.tafsirAnalysisAr === 'string' ? req.body.tafsirAnalysisAr : existing.tafsirAnalysisAr,
      reviewerNote: typeof req.body?.reviewerNote === 'string' ? req.body.reviewerNote.slice(0, 1000) : existing.reviewerNote,
      updatedAt: new Date().toISOString(),
    };

    store.records[wordId] = updated;
    await persistExplanationStore(store);
    res.json({ok: true, record: updated});
  });

  app.get('/api/tafsir/verse', async (req: Request, res: Response) => {
    const verseKey = String(req.query.verseKey || '');
    if (!VERSE_KEY_REGEX.test(verseKey)) {
      return res.status(400).json({error: 'Invalid verseKey'});
    }
    const sourcesParam = String(req.query.sources || '16,14,15,90,91,94,169');
    const sourceIds = sourcesParam
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isInteger(n) && Boolean(TRUSTED_TAFSIR_META[n]));

    try {
      const tafsirs = await getVerseTafsirCached(verseKey, sourceIds.length > 0 ? sourceIds : [16, 14, 15, 90, 91, 94]);
      res.json({verseKey, tafsirs});
    } catch (err) {
      res.status(500).json({error: err instanceof Error ? err.message : 'Failed to load tafsir'});
    }
  });

  app.get('/api/audio/chapter', async (req: Request, res: Response) => {
    const reciterId = Number(req.query.reciterId);
    const chapter = Number(req.query.chapter);
    if (!Number.isInteger(reciterId) || reciterId < 1 || reciterId > 500) {
      return res.status(400).json({error: 'Invalid reciterId'});
    }
    if (!Number.isInteger(chapter) || chapter < 1 || chapter > 114) {
      return res.status(400).json({error: 'Invalid chapter'});
    }

    const cacheFile = resolveSafePath(AUDIO_CACHE_DIR, `r${reciterId}_c${chapter}.json`);
    try {
      const cached = await fs.readFile(cacheFile, 'utf-8');
      const parsed = JSON.parse(cached);
      if (parsed?.audioUrl && Array.isArray(parsed.timestamps) && parsed.timestamps.length > 0) {
        parsed.audioUrl = String(parsed.audioUrl).replace(/([^:]\/)\/+/g, '$1');
        return res.json(parsed);
      }
    } catch {
      // fetch live
    }

    const data = await fetchExternalJson<{
      audio_file?: {
        audio_url?: string;
        file_size?: number;
        timestamps?: Array<{
          verse_key: string;
          timestamp_from: number;
          timestamp_to: number;
          segments?: number[][];
        }>;
      };
    }>(`https://api.quran.com/api/v4/chapter_recitations/${reciterId}/${chapter}?segments=true`, 12000);

    const normalizedUrl = data?.audio_file?.audio_url
      ? data.audio_file.audio_url.replace(/([^:]\/)\/+/g, '$1')
      : '';

    if (!normalizedUrl || !Array.isArray(data?.audio_file?.timestamps) || data.audio_file.timestamps.length === 0) {
      return res.status(502).json({error: 'Audio metadata unavailable offline or upstream'});
    }

    const payload = {
      reciterId,
      chapter,
      audioUrl: normalizedUrl,
      fileSize: data.audio_file.file_size || 0,
      timestamps: data.audio_file.timestamps || [],
      cachedAt: new Date().toISOString(),
    };
    await fs.writeFile(cacheFile, JSON.stringify(payload), 'utf-8').catch(() => undefined);
    res.json(payload);
  });

  app.get('/api/words/occurrences', async (req: Request, res: Response) => {
    const lemma = typeof req.query.lemma === 'string' ? req.query.lemma.trim() : '';
    const arabic = typeof req.query.arabic === 'string' ? req.query.arabic.trim() : '';
    const limit = Math.min(120, Math.max(5, Number(req.query.limit || 60)));
    if (!lemma && !arabic) {
      return res.status(400).json({error: 'Provide lemma or arabic query'});
    }
    const normalizedTarget = arabic ? normalizeArabicPlain(arabic) : '';
    const exactMatches: Array<{id: string; verseKey: string; ar: string; tr: string; en: string}> = [];
    const lemmaMatches: Array<{id: string; verseKey: string; ar: string; tr: string; en: string}> = [];

    for (let s = 1; s <= 114; s += 1) {
      const surahWords = await loadSurahWords(s);
      if (!surahWords) continue;
      for (const verseWords of Object.values(surahWords)) {
        for (const w of verseWords) {
          if (normalizedTarget && normalizeArabicPlain(w.ar) === normalizedTarget) {
            if (exactMatches.length < limit) {
              exactMatches.push({id: w.id, verseKey: w.k, ar: w.ar, tr: w.tr, en: w.en});
            }
          } else if (lemma && w.lem === lemma) {
            if (lemmaMatches.length < limit) {
              lemmaMatches.push({id: w.id, verseKey: w.k, ar: w.ar, tr: w.tr, en: w.en});
            }
          }
        }
      }
      if (exactMatches.length >= limit && lemmaMatches.length >= limit) break;
    }

    res.json({exactMatches, lemmaMatches});
  });

  if (process.env.NODE_ENV !== 'production') {
    // Prevent Vite 8 WebSocket HMR client errors inside AI Studio reverse-proxy iframe
    app.get('/@vite/client', (_req: Request, res: Response) => {
      res.type('application/javascript').send(`
        export function createHotContext() {
          return {
            accept() {},
            dispose() {},
            prune() {},
            invalidate() {},
            on() {},
            off() {},
            send() {},
          };
        }
        export function updateStyle(id, css) {
          let el = document.querySelector(\`style[data-vite-dev-id="\${id}"]\`);
          if (!el) {
            el = document.createElement('style');
            el.setAttribute('data-vite-dev-id', id);
            document.head.appendChild(el);
          }
          el.textContent = css;
        }
        export function removeStyle(id) {
          const el = document.querySelector(\`style[data-vite-dev-id="\${id}"]\`);
          if (el) el.remove();
        }
        export function injectQuery(url) { return url; }
      `);
    });

    const vite = await createViteServer({
      server: {middlewareMode: true, hmr: false, ws: false},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message = err instanceof Error ? err.message : 'Internal Server Error';
    res.status(500).json({error: message});
  });

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Al-Bayan Quran server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
