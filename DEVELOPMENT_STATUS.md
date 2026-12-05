# Development Status — Al-Bayan Quran & Word-by-Word Tafsir

## 1. Phase 1 Research & Licensing Record
Before rebuilding, official developer documentation and licensing models were investigated:
- **Ayat – Al Quran (King Saud University, `quran.ksu.edu.sa`)**: Official applications are managed internally by KSU's Electronic Transactions and Communications (ETC) Center; studied strictly as an architectural and UX inspiration for serene Mushaf reading, verse navigation, and quiet study controls. Zero proprietary KSU code or copyrighted assets were copied.
- **Tanzil Project (`tanzil.net`)**: Canonical Uthmani Quran script (`quran-uthmani`), 114 Surahs, 6,236 Ayahs, SHA-256 `0aa144c88bc9724d4e52bc8c322c3b67ae72538fc4a98d90c5dcfade4266feb2`. Licensed under **CC BY 3.0** (verbatim unedited text with attribution).
- **Quranic Arabic Corpus v0.4 (Kais Dukes, University of Leeds)**: Complete morphological segmentation, Part-of-Speech tags, lemmas, and 1,651 triliteral Arabic roots across all 77,429 Quranic word occurrences. Licensed under **GNU GPL** with academic attribution.
- **Quran Foundation / Quran.com API v4 (`api.quran.com/api/v4`)**: Word-level glosses, transliterations, chapter audio recitations with word-by-word timestamp segments, and classical tafsirs (`Tafsir al-Muyassar`, `Ibn Kathir`, `al-Tabari`, `al-Qurtubi`, `al-Baghawi`, `al-Sa‘di`, `Ma‘arif al-Qur’an`).

## 2. Implemented & Verified Features
- **Mushaf-First Architecture**: Launches directly into the Quran Mushaf without any clutter or dashboard grid. Clean 3-zone header (`Quran`, `Search`, `Saved & Learn`, `Audio & Offline` + `Navigate` Index Drawer + `Settings` + instant `AR / EN` language switch).
- **Complete Quran Reader**:
  - 114 Surahs, 6,236 Ayahs, 30 Juzs, 240 Hizb/Rub quarters, 604 standard Madani pages, 15 Sajdah verses, Makki/Madani & Bismillah rules.
  - Traditional **Mushaf Page**, **Verse Study**, and **Continuous Surah** layouts.
  - **Arabic Only**, **Arabic + Translation/Tafsir**, and **Side-by-Side Comparison** (`ar.muyassar`, `en.sahih`, `en.pickthall`, `en.transliteration`).
  - **Light**, **Sepia**, **Dark**, and **High Contrast** themes, 3 Arabic Quran fonts (`Amiri Quran`, `Scheherazade New`, `Noto Naskh Arabic`), font size & line height controls, Fullscreen mode, Reading history & Last-read restoration.
- **One-Click Word-by-Word Tafsir Intelligence (`Simple` + `Advanced` Modes)**:
  - Every word occurrence across all 77,429 words (`SSS:AAA:WWW`) is interactive, keyboard-navigable (Arrow Left/Right + Enter + Esc), and shows optional desktop hover previews.
  - **Simple Mode (Default)**: Word Header + Simple Meaning + Meaning in This Verse + Brief Verified Summary.
  - **Advanced Mode**: Arabic Root (`1,651` roots + core meanings), Expandable Morphology & I'rab Decoder (POS, verb forms I–X, tense, voice, person/number/gender, prefixes/suffixes, case), Semantic Alternatives, Multi-Source Classical Tafsir Switcher (clearly separating verse-level classical passages from word-level summaries), Exact-Word + Same-Root Occurrences Explorer, Related Derivatives, Traceable References, and Grounded Server-Side Gemini RAG Synthesis (`gemini-4-hydrogen`).
- **Search, Saved & Learning Tools**:
  - Diacritic-insensitive Arabic search, translation/tafsir search, root concordance, Surah/verse refs (`2:255`), and Quranic topic index.
  - Bookmarks, color Verse Highlights, Personal Notes, Saved Word Explanations, Memorization Hide/Reveal Studio, Quranic Root Vocabulary Quiz, Daily Reading Goals & Notification Reminders, HTML5 Canvas Share Card PNG Export, and JSON Backup/Restore.
- **Synchronized Audio & Offline PWA**:
  - 10 reciters, chapter + verse + word-segment playback, speeds (`0.5x`–`2x`), repeat (`Off`/`Ayah`/`Surah`/`Range`), Sleep Timer, Custom Playlists, MediaSession lock-screen controls.
  - IndexedDB Offline Download Manager with Pause/Resume/Cancel, storage quota readout, Service Worker caching (`vite-plugin-pwa`), and PWA Install support.

## 3. Honest Coverage & Known Boundaries
- **Corpus Morphology & Linguistic Coverage**: 100% of all 77,429 word occurrences (`data_imported`) include verified Quranic Arabic Corpus segmentation, POS tags, lemmas, roots, and word-level English glosses offline.
- **Scholarly Word-by-Word Statuses**: Curated scholarly entries (Surah Al-Fatihah, Ayat al-Kursi, Al-Asr, Al-Kawthar, Al-Ikhlas, Al-Falaq, Al-Nas) are marked `approved`. All remaining words combine immediate offline Corpus linguistics + live/cached Classical Verse Tafsirs, with optional on-demand grounded synthesis saved honestly as `ai_generated` until reviewed via the integrated Scholarly Editorial Review modal (`sources_checked`, `linguistically_reviewed`, `tafsir_reviewed`, `approved`, `needs_correction`).
- **Network Dependency Note**: Initial classical verse tafsir text beyond bundled `ar.muyassar` and initial reciter MP3 streaming require connectivity to `api.quran.com` unless cached offline beforehand in the Download Manager; Gemini synthesis requires `GEMINI_API_KEY` on the server and gracefully informs the user when unavailable without blocking reading.
