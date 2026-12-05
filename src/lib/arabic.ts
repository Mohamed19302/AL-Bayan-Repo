export const CANONICAL_UTHMANI_SHA256 =
  '0aa144c88bc9724d4e52bc8c322c3b67ae72538fc4a98d90c5dcfade4266feb2';

export const SAJDAH_VERSE_KEYS: ReadonlySet<string> = new Set([
  '7:206',
  '13:15',
  '16:50',
  '17:109',
  '19:58',
  '22:18',
  '22:77',
  '25:60',
  '27:26',
  '32:15',
  '38:24',
  '41:38',
  '53:62',
  '84:21',
  '96:19',
]);

export function normalizeArabicSearch(text: string): string {
  return text
    .replace(/\uFEFF/g, '')
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/\u0640/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function toArabicDigits(num: number | string): string {
  const map = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  return String(num).replace(/\d/g, (d) => map[Number(d)] || d);
}

export function formatRootLetters(root: string | null): string {
  if (!root) return '—';
  return root.split('').join(' · ');
}

export function makeWordId(surahId: number, ayahNum: number, wordPos: number): string {
  return `${String(surahId).padStart(3, '0')}:${String(ayahNum).padStart(3, '0')}:${String(wordPos).padStart(3, '0')}`;
}

export function parseWordId(wordId: string): {surahId: number; ayahNumber: number; wordPos: number} | null {
  const m = /^(\d{3}):(\d{3}):(\d{3})$/.exec(wordId);
  if (!m) return null;
  return {
    surahId: Number(m[1]),
    ayahNumber: Number(m[2]),
    wordPos: Number(m[3]),
  };
}

export function parseVerseKey(verseKey: string): {surahId: number; ayahNumber: number} | null {
  const m = /^(\d{1,3}):(\d{1,3})$/.exec(verseKey.trim());
  if (!m) return null;
  const surahId = Number(m[1]);
  const ayahNumber = Number(m[2]);
  if (surahId < 1 || surahId > 114 || ayahNumber < 1) return null;
  return {surahId, ayahNumber};
}

export async function computeSha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const hashBuffer = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function stripLeadingBismillah(surahId: number, ayahNumber: number, text: string): string {
  // Keep Bismillah inline if ayah 1:1 (which IS Bismillah), otherwise remove Tanzil's prefixed Bismillah for Surahs > 1 except Surah 9
  const clean = text.replace(/^\uFEFF/, '');
  if (surahId === 1 || surahId === 9 || ayahNumber !== 1) return clean;
  const bismillahPrefix = 'بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ ';
  if (clean.startsWith(bismillahPrefix)) {
    return clean.slice(bismillahPrefix.length).trimStart();
  }
  return clean;
}
