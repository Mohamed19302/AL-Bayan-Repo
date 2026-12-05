import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {describe, expect, it} from 'vitest';
import {
  CANONICAL_UTHMANI_SHA256,
  SAJDAH_VERSE_KEYS,
  formatRootLetters,
  makeWordId,
  normalizeArabicSearch,
  parseVerseKey,
  parseWordId,
  stripLeadingBismillah,
  toArabicDigits,
} from '../src/lib/arabic';
import {REVIEW_STATUS_LABELS, UI_COPY} from '../src/lib/i18n';
import {buildArabicWordExplanation} from '../src/lib/arabicWordExplainer';
import {decodeWordMorphology} from '../src/lib/morphology';
import type {
  CuratedTafsirEntry,
  QuranMetadata,
  QuranUthmaniDataset,
  SurahWordsMap,
} from '../src/types/quran';

const DATA_DIR = path.resolve(process.cwd(), 'public', 'data');

describe('Canonical Quran Corpus & Metadata Verification', () => {
  it('verifies canonical Uthmani dataset has 114 Surahs, 6236 Ayahs, 604 Pages, and valid SHA-256', async () => {
    const raw = await fs.readFile(path.join(DATA_DIR, 'quran-uthmani.json'), 'utf-8');
    const dataset = JSON.parse(raw) as QuranUthmaniDataset;

    expect(dataset.surahs.length).toBe(114);
    const totalAyahs = dataset.surahs.reduce((sum, s) => sum + s.ayahs.length, 0);
    expect(totalAyahs).toBe(6236);
    expect(dataset.sha256).toBe(CANONICAL_UTHMANI_SHA256);

    const maxPage = Math.max(...dataset.surahs.flatMap((s) => s.ayahs.map((a) => a.p)));
    expect(maxPage).toBe(604);

    // Check raw Uthmani text canonical hash
    const joined = dataset.surahs.map((s) => s.ayahs.map((a) => `${a.k}|${a.t}`).join('\n')).join('\n');
    const hash = crypto.createHash('sha256').update(joined, 'utf-8').digest('hex');
    expect(hash).toBe(CANONICAL_UTHMANI_SHA256);
  });

  it('verifies metadata includes 114 Surahs, 30 Juzs, 240 Hizb quarters, and 15 Sajdah verses', async () => {
    const raw = await fs.readFile(path.join(DATA_DIR, 'quran-metadata.json'), 'utf-8');
    const meta = JSON.parse(raw) as QuranMetadata;
    expect(meta.surahs.length).toBe(114);
    expect(meta.juzs.length).toBe(30);
    expect(meta.hizbQuarters.length).toBe(240);
    expect(SAJDAH_VERSE_KEYS.size).toBe(15);

    const surah9 = meta.surahs.find((s) => s.id === 9);
    expect(surah9?.bismillahPre).toBe(false);
    const surah2 = meta.surahs.find((s) => s.id === 2);
    expect(surah2?.bismillahPre).toBe(true);
    expect(surah2?.versesCount).toBe(286);
  });
});

describe('Word-by-Word Segmentation & Morphology Verification', () => {
  it('verifies all 114 Surah word files contain 77,429 uniquely indexed word occurrences', async () => {
    let totalWords = 0;
    const seenIds = new Set<string>();

    for (let s = 1; s <= 114; s += 1) {
      const file = path.join(DATA_DIR, 'words', `${String(s).padStart(3, '0')}.json`);
      const map = JSON.parse(await fs.readFile(file, 'utf-8')) as SurahWordsMap;
      for (const words of Object.values(map)) {
        for (const w of words) {
          expect(w.id).toMatch(/^\d{3}:\d{3}:\d{3}$/);
          expect(seenIds.has(w.id)).toBe(false);
          seenIds.add(w.id);
          expect(w.ar.length).toBeGreaterThan(0);
          totalWords += 1;
        }
      }
    }
    expect(totalWords).toBe(77429);
  });

  it('decodes prefixes, roots, verb forms, and cases cleanly in both Arabic and English', async () => {
    const f1 = JSON.parse(await fs.readFile(path.join(DATA_DIR, 'words', '001.json'), 'utf-8')) as SurahWordsMap;
    const nastaeen = f1['1:5']?.[3];
    expect(nastaeen?.ar).toBe('نَسْتَعِينُ');
    expect(nastaeen?.root).toBe('عون');

    const arDecoded = decodeWordMorphology(nastaeen, 'ar');
    const enDecoded = decodeWordMorphology(nastaeen, 'en');
    expect(arDecoded.verbForm).toContain('اسْتَفْعَلَ');
    expect(enDecoded.verbForm).toContain('Form X');
    expect(arDecoded.tenseOrMood).toContain('مضارع');
    expect(enDecoded.tenseOrMood).toContain('Imperfect');
  });
});

describe('Arabic Normalization, Translations, Roots & Curated Tafsir Integrity', () => {
  it('performs diacritic-insensitive Arabic normalization and ID parsing', () => {
    expect(normalizeArabicSearch('ٱلرَّحْمَـٰنِ')).toBe('الرحمن');
    expect(normalizeArabicSearch('إِنَّا أَعْطَيْنَاكَ')).toBe('انا اعطيناك');
    expect(toArabicDigits(114)).toBe('١١٤');
    expect(formatRootLetters('رحم')).toBe('ر · ح · م');
    expect(makeWordId(2, 255, 1)).toBe('002:255:001');
    expect(parseWordId('002:255:001')).toEqual({surahId: 2, ayahNumber: 255, wordPos: 1});
    expect(parseVerseKey('2:255')).toEqual({surahId: 2, ayahNumber: 255});
    expect(parseVerseKey('999:1')).toBeNull();
    expect(stripLeadingBismillah(2, 1, 'بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ الٓمٓ')).toBe('الٓمٓ');
  });

  it('verifies curated tafsir entries have traceable citations and bilingual i18n parity', async () => {
    const enCurated = JSON.parse(
      await fs.readFile(path.join(DATA_DIR, 'curated-tafsir.json'), 'utf-8'),
    ) as Record<string, CuratedTafsirEntry>;
    const arCurated = JSON.parse(
      await fs.readFile(path.join(DATA_DIR, 'curated-tafsir-ar.json'), 'utf-8'),
    ) as Record<string, CuratedTafsirEntry>;

    expect(Object.keys(enCurated).length).toBeGreaterThan(20);
    expect(Object.keys(arCurated).length).toBeGreaterThan(20);

    for (const entry of Object.values(enCurated)) {
      expect(entry.status).toBe('approved');
      expect(entry.sources?.length).toBeGreaterThan(0);
      expect(entry.simpleExplanation.length).toBeGreaterThan(5);
    }

    const arKeys = Object.keys(UI_COPY.ar).sort();
    const enKeys = Object.keys(UI_COPY.en).sort();
    expect(arKeys).toEqual(enKeys);
    expect(Object.keys(REVIEW_STATUS_LABELS)).toHaveLength(7);
  });

  it('verifies pure Arabic word explanations and Arabic root lexicon contain zero Latin characters', async () => {
    const rootMeaningsAr = JSON.parse(
      await fs.readFile(path.join(DATA_DIR, 'root-meanings-ar.json'), 'utf-8'),
    ) as Record<string, string>;
    const muyassar = JSON.parse(
      await fs.readFile(path.join(DATA_DIR, 'translations', 'ar-muyassar.json'), 'utf-8'),
    ) as {verses: Record<string, string>};

    expect(Object.keys(rootMeaningsAr).length).toBeGreaterThanOrEqual(250);
    for (const [root, desc] of Object.entries(rootMeaningsAr)) {
      expect(desc).not.toMatch(/[A-Za-z]/);
      expect(root.length).toBeGreaterThan(0);
    }

    const f1 = JSON.parse(await fs.readFile(path.join(DATA_DIR, 'words', '001.json'), 'utf-8')) as SurahWordsMap;
    const f2 = JSON.parse(await fs.readFile(path.join(DATA_DIR, 'words', '002.json'), 'utf-8')) as SurahWordsMap;
    const f36 = JSON.parse(await fs.readFile(path.join(DATA_DIR, 'words', '036.json'), 'utf-8')) as SurahWordsMap;

    const sampleWords = [
      {word: f1['1:1']![1], verseKey: '1:1', surahName: 'الفاتحة'},
      {word: f1['1:5']![0], verseKey: '1:5', surahName: 'الفاتحة'},
      {word: f2['2:2']![0], verseKey: '2:2', surahName: 'البقرة'},
      {word: f2['2:2']![3], verseKey: '2:2', surahName: 'البقرة'},
      {word: f36['36:1']![0], verseKey: '36:1', surahName: 'يس'},
    ];

    for (const sample of sampleWords) {
      expect(sample.word).toBeTruthy();
      const morph = decodeWordMorphology(sample.word, 'ar');
      const result = buildArabicWordExplanation({
        word: sample.word,
        verseKey: sample.verseKey,
        surahNameArabic: sample.surahName,
        decodedMorph: morph,
        rootMeaningAr: sample.word.root ? rootMeaningsAr[sample.word.root] : undefined,
        verseMuyassarAr: muyassar.verses[sample.verseKey],
      });
      expect(result.simpleMeaningAr.length).toBeGreaterThan(8);
      expect(result.contextualMeaningAr.length).toBeGreaterThan(8);
      expect(result.hoverPreviewAr.length).toBeGreaterThan(3);
      expect(result.simpleMeaningAr).not.toMatch(/[A-Za-z]/);
      expect(result.contextualMeaningAr).not.toMatch(/[A-Za-z]/);
      expect(result.tafsirSummaryAr).not.toMatch(/[A-Za-z]/);
      expect(result.hoverPreviewAr).not.toMatch(/[A-Za-z]/);
      expect(result.patternAr).not.toMatch(/[A-Za-z]/);
    }
  });

  it('verifies bundled translation datasets cover all 6,236 verses', async () => {
    const sahih = JSON.parse(await fs.readFile(path.join(DATA_DIR, 'translations', 'en-sahih.json'), 'utf-8'));
    const muyassar = JSON.parse(await fs.readFile(path.join(DATA_DIR, 'translations', 'ar-muyassar.json'), 'utf-8'));
    expect(Object.keys(sahih.verses).length).toBe(6236);
    expect(Object.keys(muyassar.verses).length).toBe(6236);
  });

  it('excludes prefixed Bismillah when searching Quran text while preserving Surah 1:1 and English translation hits', async () => {
    const uthmani = JSON.parse(await fs.readFile(path.join(DATA_DIR, 'quran-uthmani.json'), 'utf-8')) as QuranUthmaniDataset;
    const sahih = JSON.parse(await fs.readFile(path.join(DATA_DIR, 'translations', 'en-sahih.json'), 'utf-8')) as {
      verses: Record<string, string>;
    };

    const qNorm = normalizeArabicSearch('الرحمن');
    const matchedKeys: string[] = [];
    for (const s of uthmani.surahs) {
      for (const a of s.ayahs) {
        const clean = stripLeadingBismillah(s.id, a.n, a.t);
        if (normalizeArabicSearch(clean).includes(qNorm)) {
          matchedKeys.push(a.k);
        }
      }
    }

    expect(matchedKeys).toContain('1:1');
    expect(matchedKeys).toContain('1:3');
    expect(matchedKeys).toContain('55:1');
    expect(matchedKeys).not.toContain('2:1');
    expect(matchedKeys).not.toContain('3:1');
    expect(matchedKeys).not.toContain('36:1');

    const englishHits = Object.entries(sahih.verses).filter(([, text]) => text.toLowerCase().includes('patience'));
    expect(englishHits.length).toBeGreaterThan(5);
  });
});
