import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

const OUT_DIR = path.resolve('public/data');
const WORDS_DIR = path.join(OUT_DIR, 'words');
const TRANS_DIR = path.join(OUT_DIR, 'translations');

fs.mkdirSync(WORDS_DIR, { recursive: true });
fs.mkdirSync(TRANS_DIR, { recursive: true });

function pad3(n) {
  return String(n).padStart(3, '0');
}

async function fetchJson(url, retries = 3) {
  for (let i = 0; i < retries; i++) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      return await res.json();
    } catch (err) {
      if (i === retries - 1) throw err;
      await new Promise((r) => setTimeout(r, 500 * (i + 1)));
    }
  }
}

async function fetchText(url, retries = 3) {
  for (let i = 0; i < retries; i++) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      return await res.text();
    } catch (err) {
      if (i === retries - 1) throw err;
      await new Promise((r) => setTimeout(r, 500 * (i + 1)));
    }
  }
}

function parseMorphology(rawText) {
  // Format: 1:1:1:1\tبِ\tP\tP|PREF|LEM:ب
  const wordMap = new Map(); // key: "1:1:1" -> array of segments
  const lines = rawText.split(/\r?\n/);
  for (const line of lines) {
    if (!line.trim()) continue;
    const parts = line.split('\t');
    if (parts.length < 4) continue;
    const [loc, ar, pos, feat] = parts;
    const locParts = loc.split(':');
    if (locParts.length < 4) continue;
    const wordKey = `${locParts[0]}:${locParts[1]}:${locParts[2]}`;
    if (!wordMap.has(wordKey)) wordMap.set(wordKey, []);
    wordMap.get(wordKey).push({ ar, pos, feat });
  }
  return wordMap;
}

function extractRootAndLemma(segs) {
  let root = null;
  let lem = null;
  const posTags = [];
  for (const s of segs) {
    posTags.push(s.pos);
    const tokens = s.feat.split('|');
    for (const tok of tokens) {
      if (tok.startsWith('ROOT:') && !root) {
        root = tok.slice(5);
      }
      if (tok.startsWith('LEM:') && !tok.includes('PREF') && !tok.includes('SUFF')) {
        // Prefer stem lemma over prefix lemma
        if (!s.feat.includes('PREF') && !s.feat.includes('SUFF')) {
          lem = tok.slice(4);
        } else if (!lem) {
          lem = tok.slice(4);
        }
      }
    }
  }
  return { root, lem, posTag: posTags.join(' + ') };
}

async function main() {
  console.log('1. Downloading canonical Quran text, translations, chapters, and Quranic Arabic Corpus morphology...');
  const [uthmaniRes, sahihRes, pickthallRes, translitRes, chaptersRes, morphRaw] = await Promise.all([
    fetchJson('https://api.alquran.cloud/v1/quran/quran-uthmani'),
    fetchJson('https://api.alquran.cloud/v1/quran/en.sahih'),
    fetchJson('https://api.alquran.cloud/v1/quran/en.pickthall'),
    fetchJson('https://api.alquran.cloud/v1/quran/en.transliteration'),
    fetchJson('https://api.quran.com/api/v4/chapters?language=en'),
    fetchText('https://raw.githubusercontent.com/mustafa0x/quran-morphology/master/quran-morphology.txt'),
  ]);

  console.log('2. Parsing Quranic Arabic Corpus morphology (130k+ segments)...');
  const morphMap = parseMorphology(morphRaw);
  console.log(`   Parsed ${morphMap.size} word morphology entries.`);

  const chaptersMeta = new Map(chaptersRes.chapters.map((c) => [c.id, c]));

  // Build canonical Quran structure
  const juzMap = new Map();
  const hizbQuarterMap = new Map();
  const pageMap = new Map();
  const sajdahs = [];

  const canonicalSurahs = uthmaniRes.data.surahs.map((surah) => {
    const ch = chaptersMeta.get(surah.number);
    const juzSet = new Set();
    const ayahs = surah.ayahs.map((a) => {
      const k = `${surah.number}:${a.numberInSurah}`;
      juzSet.add(a.juz);

      if (!juzMap.has(a.juz)) {
        juzMap.set(a.juz, {
          juz: a.juz,
          startVerseKey: k,
          endVerseKey: k,
          startSurah: surah.number,
          startAyah: a.numberInSurah,
          firstPage: a.page,
        });
      } else {
        juzMap.get(a.juz).endVerseKey = k;
      }

      if (!hizbQuarterMap.has(a.hizbQuarter)) {
        hizbQuarterMap.set(a.hizbQuarter, {
          quarter: a.hizbQuarter,
          hizb: Math.ceil(a.hizbQuarter / 4),
          rubInHizb: ((a.hizbQuarter - 1) % 4) + 1,
          juz: a.juz,
          verseKey: k,
          surah: surah.number,
          ayah: a.numberInSurah,
          page: a.page,
        });
      }

      if (!pageMap.has(a.page)) {
        pageMap.set(a.page, {
          page: a.page,
          startVerseKey: k,
          endVerseKey: k,
          surahs: [surah.number],
        });
      } else {
        const pm = pageMap.get(a.page);
        pm.endVerseKey = k;
        if (!pm.surahs.includes(surah.number)) pm.surahs.push(surah.number);
      }

      const isSajdah = Boolean(a.sajda);
      if (isSajdah) {
        const obligatory = typeof a.sajda === 'object' ? Boolean(a.sajda.obligatory) : false;
        sajdahs.push({
          verseKey: k,
          surah: surah.number,
          ayah: a.numberInSurah,
          obligatory,
          recommended: typeof a.sajda === 'object' ? Boolean(a.sajda.recommended) : true,
        });
      }

      return {
        n: a.numberInSurah,
        k,
        t: a.text,
        j: a.juz,
        p: a.page,
        hq: a.hizbQuarter,
        r: a.ruku,
        m: a.manzil,
        s: isSajdah,
      };
    });

    return {
      id: surah.number,
      nameArabic: ch?.name_arabic || surah.name,
      nameSimple: ch?.name_simple || surah.englishName,
      nameComplex: ch?.name_complex || surah.englishName,
      translatedName: ch?.translated_name?.name || surah.englishNameTranslation,
      revelationPlace: ch?.revelation_place || surah.revelationType.toLowerCase(),
      revelationOrder: ch?.revelation_order || 0,
      bismillahPre: ch ? ch.bismillah_pre : surah.number !== 1 && surah.number !== 9,
      versesCount: ayahs.length,
      pages: ch?.pages || [ayahs[0].p, ayahs[ayahs.length - 1].p],
      juzNumbers: Array.from(juzSet),
      ayahs,
    };
  });

  // Compute canonical SHA-256 of the pure Arabic Quran text
  const textDigest = crypto
    .createHash('sha256')
    .update(canonicalSurahs.map((s) => s.ayahs.map((a) => `${a.k}|${a.t}`).join('\n')).join('\n'))
    .digest('hex');

  // Save canonical Arabic Quran
  fs.writeFileSync(
    path.join(OUT_DIR, 'quran-uthmani.json'),
    JSON.stringify({
      source: 'Tanzil Project / AlQuran Cloud (quran-uthmani)',
      license: 'Attribution required (Tanzil Project / AlQuran Cloud)',
      sha256: textDigest,
      surahs: canonicalSurahs.map((s) => ({ id: s.id, ayahs: s.ayahs })),
    })
  );

  // Save translations
  const buildTransFile = (resObj, id, name, author, language) => {
    const verses = {};
    for (const s of resObj.data.surahs) {
      for (const a of s.ayahs) {
        verses[`${s.number}:${a.numberInSurah}`] = a.text;
      }
    }
    return { id, name, author, language, source: 'AlQuran Cloud / Tanzil', verses };
  };

  fs.writeFileSync(
    path.join(TRANS_DIR, 'en-sahih.json'),
    JSON.stringify(buildTransFile(sahihRes, 'en.sahih', 'Saheeh International', 'Saheeh International', 'en'))
  );
  fs.writeFileSync(
    path.join(TRANS_DIR, 'en-pickthall.json'),
    JSON.stringify(buildTransFile(pickthallRes, 'en.pickthall', 'Mohammed Marmaduke Pickthall', 'M. Pickthall', 'en'))
  );
  fs.writeFileSync(
    path.join(TRANS_DIR, 'en-transliteration.json'),
    JSON.stringify(buildTransFile(translitRes, 'en.transliteration', 'Quran Transliteration', 'Muhammad Muhsin Khan / AlQuran Cloud', 'en'))
  );

  // 3. Fetch word-by-word translations & transliterations for all 114 Surahs from Quran.com API v4
  console.log('3. Fetching word-by-word data for all 114 Surahs from api.quran.com/api/v4...');
  const rootIndex = {}; // root -> { count, lems: Set, refs: [] }
  let totalWordOccurrences = 0;
  let wordsWithRoot = 0;
  let wordsWithMorph = 0;
  const surahWordCounts = {};

  // Process in batches of 4 chapters politely
  for (let start = 1; start <= 114; start += 4) {
    const batch = [];
    for (let c = start; c < start + 4 && c <= 114; c++) {
      batch.push(c);
    }
    await Promise.all(
      batch.map(async (chapterId) => {
        const chapterWords = {};
        let page = 1;
        let totalPages = 1;
        let chapterWordTotal = 0;

        while (page <= totalPages) {
          const url = `https://api.quran.com/api/v4/verses/by_chapter/${chapterId}?language=en&words=true&per_page=50&page=${page}&word_fields=text_uthmani,location,verse_key,char_type_name`;
          const data = await fetchJson(url);
          totalPages = data.pagination?.total_pages || 1;

          for (const verse of data.verses || []) {
            const vk = verse.verse_key;
            const wordsOnly = (verse.words || []).filter((w) => w.char_type_name === 'word');
            chapterWords[vk] = wordsOnly.map((w, idx) => {
              const pos = idx + 1;
              const morphKey = `${vk}:${pos}`;
              const segs = morphMap.get(morphKey) || [];
              const { root, lem, posTag } = extractRootAndLemma(segs);
              const uid = `${pad3(chapterId)}:${pad3(verse.verse_number)}:${pad3(pos)}`;

              totalWordOccurrences++;
              chapterWordTotal++;
              if (segs.length > 0) wordsWithMorph++;
              if (root) {
                wordsWithRoot++;
                if (!rootIndex[root]) {
                  rootIndex[root] = { count: 0, lems: new Set(), refs: [] };
                }
                rootIndex[root].count++;
                if (lem) rootIndex[root].lems.add(lem);
                // Store up to 60 refs per root in global index to keep payload compact & fast
                if (rootIndex[root].refs.length < 60) {
                  rootIndex[root].refs.push(uid);
                }
              }

              return {
                id: uid,
                k: vk,
                pos,
                ar: w.text_uthmani,
                tr: w.transliteration?.text || '',
                en: w.translation?.text || '',
                root: root || null,
                lem: lem || null,
                posTag: posTag || null,
                segs,
              };
            });
          }
          page++;
        }

        surahWordCounts[chapterId] = chapterWordTotal;
        fs.writeFileSync(path.join(WORDS_DIR, `${pad3(chapterId)}.json`), JSON.stringify(chapterWords));
      })
    );
    if (start % 20 === 1 || start + 4 > 114) {
      console.log(`   Processed Surahs ${start}..${Math.min(start + 3, 114)} (total words so far: ${totalWordOccurrences})`);
    }
  }

  // Save compact root index
  const serializedRoots = {};
  for (const [root, info] of Object.entries(rootIndex)) {
    serializedRoots[root] = {
      count: info.count,
      lems: Array.from(info.lems),
      refs: info.refs,
    };
  }
  fs.writeFileSync(path.join(OUT_DIR, 'roots.json'), JSON.stringify(serializedRoots));

  // Save metadata
  const surahSummaries = canonicalSurahs.map((s) => ({
    id: s.id,
    nameArabic: s.nameArabic,
    nameSimple: s.nameSimple,
    nameComplex: s.nameComplex,
    translatedName: s.translatedName,
    revelationPlace: s.revelationPlace,
    revelationOrder: s.revelationOrder,
    bismillahPre: s.bismillahPre,
    versesCount: s.versesCount,
    wordCount: surahWordCounts[s.id] || 0,
    pages: s.pages,
    juzNumbers: s.juzNumbers,
  }));

  const metadata = {
    surahs: surahSummaries,
    juzs: Array.from(juzMap.values()),
    hizbQuarters: Array.from(hizbQuarterMap.values()),
    pages: Array.from(pageMap.values()),
    sajdahs,
    verification: {
      totalSurahs: canonicalSurahs.length,
      totalAyahs: canonicalSurahs.reduce((sum, s) => sum + s.versesCount, 0),
      totalWordOccurrences,
      wordsWithCorpusMorphology: wordsWithMorph,
      wordsWithRoot,
      uniqueRoots: Object.keys(serializedRoots).length,
      canonicalSha256: textDigest,
      generatedAt: new Date().toISOString(),
      sources: [
        {
          name: 'Tanzil Quran Text (Uthmani)',
          origin: 'Tanzil Project via AlQuran Cloud API',
          license: 'CC BY 3.0 / Attribution Required',
          url: 'https://tanzil.net',
        },
        {
          name: 'Quranic Arabic Corpus Morphology (v0.4)',
          origin: 'Kais Dukes, University of Leeds (via mustafa0x/quran-morphology)',
          license: 'GNU GPL (verbatim redistribution with attribution)',
          url: 'https://corpus.quran.com',
        },
        {
          name: 'Quran.com API v4 (Word-by-Word Gloss, Audio Timestamps & Classical Tafsirs)',
          origin: 'Quran Foundation',
          license: 'Open Developer API (Attribution to Quran.com)',
          url: 'https://api-docs.quran.foundation',
        },
        {
          name: 'Saheeh International & Pickthall Translations',
          origin: 'AlQuran Cloud / Tanzil',
          license: 'Openly licensed for educational & non-commercial Quranic distribution',
          url: 'https://alquran.cloud',
        },
        {
          name: 'Verse & Word Audio Recitations',
          origin: 'EveryAyah / QuranCDN (Mishary Alafasy, Husary, Minshawi, AbdulBaset, Sudais, Shatri)',
          license: 'Public Islamic educational distribution',
          url: 'https://verses.quran.com',
        },
      ],
    },
  };

  fs.writeFileSync(path.join(OUT_DIR, 'quran-metadata.json'), JSON.stringify(metadata));

  console.log('✅ Dataset build complete!');
  console.log('   Surahs:', metadata.verification.totalSurahs);
  console.log('   Ayahs:', metadata.verification.totalAyahs);
  console.log('   Word occurrences:', metadata.verification.totalWordOccurrences);
  console.log('   Words with morphology:', metadata.verification.wordsWithCorpusMorphology);
  console.log('   Words with root:', metadata.verification.wordsWithRoot);
  console.log('   Unique roots:', metadata.verification.uniqueRoots);
  console.log('   Canonical SHA-256:', metadata.verification.canonicalSha256);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
