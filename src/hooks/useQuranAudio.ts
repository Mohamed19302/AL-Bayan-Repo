import {useCallback, useEffect, useRef, useState} from 'react';
import type {AudioChapterPayload, AudioTimestampVerse, QuranMetadata, UILanguage} from '../types/quran';
import {makeWordId} from '../lib/arabic';
import {getOfflineAudioChapter, listOfflineAudioKeys} from '../lib/offlineDb';
import {fetchChapterAudioMetadata, RECITERS} from '../lib/quranData';

export type RepeatMode = 'off' | 'verse' | 'surah' | 'range';

export interface AudioState {
  isPlaying: boolean;
  isLoading: boolean;
  reciterId: number;
  surahId: number;
  activeVerseKey: string | null;
  activeWordId: string | null;
  currentTimeSec: number;
  durationSec: number;
  playbackRate: number;
  repeatMode: RepeatMode;
  rangeStartAyah: number;
  rangeEndAyah: number;
  sleepTimerMinutes: number;
  sleepRemainingSec: number | null;
  error: string | null;
}

// 1-sample silent WAV to synchronously unlock HTMLAudioElement inside user gesture on Windows Chrome/Edge PWAs
const SILENT_UNLOCK_WAV = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

async function waitForMetadataAndSeek(audio: HTMLAudioElement, targetSec: number): Promise<void> {
  if (audio.readyState < 1) {
    await new Promise<void>((resolve, reject) => {
      const onLoaded = () => {
        cleanup();
        resolve();
      };
      const onErr = () => {
        cleanup();
        reject(new Error('Audio metadata failed to load'));
      };
      const timer = window.setTimeout(() => {
        cleanup();
        resolve();
      }, 6000);
      const cleanup = () => {
        window.clearTimeout(timer);
        audio.removeEventListener('loadedmetadata', onLoaded);
        audio.removeEventListener('canplay', onLoaded);
        audio.removeEventListener('error', onErr);
      };
      audio.addEventListener('loadedmetadata', onLoaded, {once: true});
      audio.addEventListener('canplay', onLoaded, {once: true});
      audio.addEventListener('error', onErr, {once: true});
    });
  }
  const clamped = Math.max(0, targetSec);
  if (clamped > 0.15 && Math.abs(audio.currentTime - clamped) > 0.08) {
    await new Promise<void>((resolve) => {
      const onSeeked = () => {
        window.clearTimeout(timer);
        audio.removeEventListener('seeked', onSeeked);
        resolve();
      };
      const timer = window.setTimeout(() => {
        audio.removeEventListener('seeked', onSeeked);
        resolve();
      }, 1500);
      audio.addEventListener('seeked', onSeeked, {once: true});
      try {
        audio.currentTime = clamped;
      } catch {
        window.clearTimeout(timer);
        audio.removeEventListener('seeked', onSeeked);
        resolve();
      }
    });
  }
}

export function useQuranAudio(
  metadata: QuranMetadata | null,
  initialReciterId: number,
  language: UILanguage,
  onNavigateSurah?: (surahId: number, ayahNum?: number) => void,
  currentSurahId = 1,
) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const wordAudioRef = useRef<HTMLAudioElement | null>(null);
  const wordSnippetTimerRef = useRef<number | null>(null);
  const wordRequestSeqRef = useRef(0);
  const playRequestSeqRef = useRef(0);
  const chapterMetaRef = useRef<AudioChapterPayload | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const wordObjectUrlRef = useRef<string | null>(null);
  const snippetEndMsRef = useRef<number | null>(null);
  const loadedKeyRef = useRef<string | null>(null);
  const isOfflineSourceRef = useRef(false);
  const audioUnlockedRef = useRef(false);
  const ignoreEventsRef = useRef(false);
  const manualReciterPickedRef = useRef(false);

  const languageRef = useRef(language);
  languageRef.current = language;
  const onNavigateSurahRef = useRef(onNavigateSurah);
  onNavigateSurahRef.current = onNavigateSurah;

  const [state, setState] = useState<AudioState>({
    isPlaying: false,
    isLoading: false,
    reciterId: initialReciterId || 7,
    surahId: currentSurahId || 1,
    activeVerseKey: null,
    activeWordId: null,
    currentTimeSec: 0,
    durationSec: 0,
    playbackRate: 1,
    repeatMode: 'off',
    rangeStartAyah: 1,
    rangeEndAyah: 7,
    sleepTimerMinutes: 0,
    sleepRemainingSec: null,
    error: null,
  });

  const stateRef = useRef(state);
  stateRef.current = state;

  // Sync saved user reciter when IndexedDB bundle finishes loading (before manual selection)
  useEffect(() => {
    if (!manualReciterPickedRef.current && initialReciterId && initialReciterId !== stateRef.current.reciterId && !stateRef.current.isPlaying) {
      loadedKeyRef.current = null;
      chapterMetaRef.current = null;
      setState((prev) => ({...prev, reciterId: initialReciterId}));
    }
  }, [initialReciterId]);

  // Keep idle bar aligned with the Surah currently being read
  useEffect(() => {
    if (!stateRef.current.isPlaying && !stateRef.current.isLoading && !loadedKeyRef.current && currentSurahId && currentSurahId !== stateRef.current.surahId) {
      setState((prev) => ({...prev, surahId: currentSurahId}));
    }
  }, [currentSurahId]);

  const primeAudioOnGesture = useCallback(() => {
    if (audioUnlockedRef.current || !audioRef.current) return;
    const audio = audioRef.current;
    if (audio.getAttribute('src')) {
      audioUnlockedRef.current = true;
      return;
    }
    try {
      ignoreEventsRef.current = true;
      audio.muted = true;
      audio.src = SILENT_UNLOCK_WAV;
      const p = audio.play();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          audio.pause();
          audio.muted = false;
          audio.removeAttribute('src');
          ignoreEventsRef.current = false;
          audioUnlockedRef.current = true;
        }).catch(() => {
          audio.muted = false;
          audio.removeAttribute('src');
          ignoreEventsRef.current = false;
        });
      } else {
        audio.muted = false;
        audio.removeAttribute('src');
        ignoreEventsRef.current = false;
      }
    } catch {
      audio.muted = false;
      ignoreEventsRef.current = false;
    }
  }, []);

  const ensureChapterLoaded = useCallback(async (reciterId: number, surahId: number): Promise<AudioChapterPayload | null> => {
    const cacheKey = `${reciterId}:${surahId}`;
    if (loadedKeyRef.current === cacheKey && chapterMetaRef.current && audioRef.current?.src) {
      return chapterMetaRef.current;
    }

    setState((prev) => ({...prev, isLoading: true, error: null, reciterId, surahId}));

    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }

    try {
      const offline = await getOfflineAudioChapter(reciterId, surahId).catch(() => null);
      if (offline && audioRef.current) {
        const objUrl = URL.createObjectURL(offline.blob);
        objectUrlRef.current = objUrl;
        isOfflineSourceRef.current = true;
        audioRef.current.muted = false;
        audioRef.current.src = objUrl;
        audioRef.current.playbackRate = stateRef.current.playbackRate;
        audioRef.current.load();
        chapterMetaRef.current = offline.meta;
        loadedKeyRef.current = cacheKey;
        setState((prev) => ({...prev, isLoading: false}));
        return offline.meta;
      }

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        throw new Error(
          languageRef.current === 'ar'
            ? 'هذه السورة غير محمّلة للاستماع دون اتصال. حمّلها أولاً من قسم الصوت والعمل دون اتصال.'
            : 'This Surah is not downloaded for offline playback yet. Download it in Audio & Offline.',
        );
      }

      const data = await fetchChapterAudioMetadata(reciterId, surahId);
      isOfflineSourceRef.current = false;
      if (audioRef.current) {
        audioRef.current.muted = false;
        audioRef.current.src = data.audioUrl;
        audioRef.current.playbackRate = stateRef.current.playbackRate;
        audioRef.current.load();
      }
      chapterMetaRef.current = data;
      loadedKeyRef.current = cacheKey;
      setState((prev) => ({...prev, isLoading: false}));
      return data;
    } catch {
      const msg =
        languageRef.current === 'ar'
          ? 'تعذر تحميل التلاوة (تحقق من الاتصال بالإنترنت أو التحميل المسبق)'
          : 'Unable to load audio (check your internet connection or offline downloads)';
      setState((prev) => ({...prev, isLoading: false, isPlaying: false, error: msg}));
      return null;
    }
  }, []);

  const findVerseTimestamp = useCallback((verseKey: string): AudioTimestampVerse | undefined => {
    return chapterMetaRef.current?.timestamps?.find((t) => t.verse_key === verseKey);
  }, []);

  const clearWordPlayback = useCallback(() => {
    if (wordSnippetTimerRef.current !== null) {
      window.clearTimeout(wordSnippetTimerRef.current);
      wordSnippetTimerRef.current = null;
    }
    if (wordAudioRef.current) {
      wordAudioRef.current.pause();
    }
    if (wordObjectUrlRef.current) {
      URL.revokeObjectURL(wordObjectUrlRef.current);
      wordObjectUrlRef.current = null;
    }
    snippetEndMsRef.current = null;
  }, []);

  const startAudioWithProxyFallback = useCallback(
    async (audio: HTMLAudioElement, reciterId: number, surahId: number, targetSec: number, reqSeq: number): Promise<boolean> => {
      const attemptPlay = async () => {
        audio.muted = false;
        audio.playbackRate = stateRef.current.playbackRate;
        if (targetSec > 0.25) {
          await waitForMetadataAndSeek(audio, targetSec);
        }
        if (playRequestSeqRef.current !== reqSeq) return false;
        await audio.play();
        if (targetSec > 0.25 && Math.abs(audio.currentTime - targetSec) > 0.5) {
          try {
            audio.currentTime = targetSec;
          } catch {
            // Ignore seek failure if stream hasn't buffered yet
          }
        }
        return true;
      };

      try {
        return await attemptPlay();
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return false;
        if (playRequestSeqRef.current !== reqSeq) return false;

        // If external CDN URL failed in Windows PWA / browser, transparently fall back to same-origin /api/audio/stream proxy
        if (!isOfflineSourceRef.current && !audio.src.includes('/api/audio/stream')) {
          try {
            ignoreEventsRef.current = true;
            audio.src = `/api/audio/stream?reciterId=${reciterId}&chapter=${surahId}`;
            audio.load();
            ignoreEventsRef.current = false;
            return await attemptPlay();
          } catch (proxyErr) {
            ignoreEventsRef.current = false;
            if (proxyErr instanceof DOMException && proxyErr.name === 'AbortError') return false;
          }
        }
        return false;
      }
    },
    [],
  );

  const playVerse = useCallback(
    async (surahId: number, ayahNum: number, customReciterId?: number) => {
      const reciterId = customReciterId ?? stateRef.current.reciterId;
      const reqSeq = ++playRequestSeqRef.current;
      wordRequestSeqRef.current += 1;
      clearWordPlayback();
      primeAudioOnGesture();
      if (audioRef.current && !ignoreEventsRef.current) {
        audioRef.current.pause();
      }

      const meta = await ensureChapterLoaded(reciterId, surahId);
      if (playRequestSeqRef.current !== reqSeq || !meta || !audioRef.current) return;

      const verseKey = `${surahId}:${ayahNum}`;
      const ts = meta.timestamps?.find((t) => t.verse_key === verseKey);
      const targetSec = ts ? Math.max(0, ts.timestamp_from / 1000) : 0;

      const ok = await startAudioWithProxyFallback(audioRef.current, reciterId, surahId, targetSec, reqSeq);
      if (playRequestSeqRef.current !== reqSeq) return;

      if (ok) {
        audioUnlockedRef.current = true;
        setState((prev) => ({
          ...prev,
          isPlaying: true,
          isLoading: false,
          surahId,
          reciterId,
          activeVerseKey: verseKey,
          activeWordId: null,
          currentTimeSec: targetSec,
          error: null,
        }));
      } else {
        setState((prev) => ({
          ...prev,
          isPlaying: false,
          isLoading: false,
          error:
            languageRef.current === 'ar'
              ? 'تعذر تشغيل التلاوة لهذا القارئ حالياً، جرّب قارئاً آخر أو تحقق من الاتصال.'
              : 'Unable to start audio for this reciter right now. Try another reader or check your connection.',
        }));
      }
    },
    [clearWordPlayback, ensureChapterLoaded, primeAudioOnGesture, startAudioWithProxyFallback],
  );

  const playVerseRef = useRef(playVerse);
  playVerseRef.current = playVerse;

  const playSurah = useCallback(
    async (surahId: number, customReciterId?: number) => {
      if (customReciterId !== undefined) {
        manualReciterPickedRef.current = true;
      }
      await playVerse(surahId, 1, customReciterId);
    },
    [playVerse],
  );

  const playWordSnippet = useCallback(
    async (surahId: number, ayahNum: number, wordPos: number) => {
      const reqId = ++wordRequestSeqRef.current;
      clearWordPlayback();
      primeAudioOnGesture();
      audioRef.current?.pause();

      const verseKey = `${surahId}:${ayahNum}`;
      const wordId = makeWordId(surahId, ayahNum, wordPos);
      const sPad = String(surahId).padStart(3, '0');
      const aPad = String(ayahNum).padStart(3, '0');
      const wPad = String(wordPos).padStart(3, '0');
      const wbwUrl = `https://audio.qurancdn.com/wbw/${sPad}_${aPad}_${wPad}.mp3`;

      setState((prev) => ({
        ...prev,
        isPlaying: false,
        activeVerseKey: verseKey,
        activeWordId: wordId,
        error: null,
      }));

      const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
      const hasCachedWbw =
        !isOnline && typeof caches !== 'undefined'
          ? Boolean(await caches.match(wbwUrl).catch(() => null))
          : false;

      // 1. Dedicated isolated single-word Quranic audio recording (online or cached in SW)
      if (isOnline || hasCachedWbw) {
        try {
          if (!wordAudioRef.current) {
            wordAudioRef.current = new Audio();
          }
          const wordAudio = wordAudioRef.current;
          wordAudio.onended = () => {
            if (wordRequestSeqRef.current === reqId) {
              setState((prev) => (prev.activeWordId === wordId ? {...prev, activeWordId: null} : prev));
            }
          };
          wordAudio.onerror = null;
          wordAudio.src = wbwUrl;
          wordAudio.playbackRate = stateRef.current.playbackRate;
          await wordAudio.play();
          if (wordRequestSeqRef.current !== reqId) {
            wordAudio.pause();
          }
          return;
        } catch {
          if (wordRequestSeqRef.current !== reqId) return;
        }
      }

      // 2. Fallback: exact word timestamp slice using isolated wordAudioRef so main reciter/player isn't overwritten
      const findWordSliceSource = async (): Promise<{srcUrl: string; seg: number[]} | null> => {
        const tryOfflineReciter = async (rId: number) => {
          const off = await getOfflineAudioChapter(rId, surahId).catch(() => null);
          const ts = off?.meta?.timestamps?.find((t) => t.verse_key === verseKey);
          const seg = ts?.segments?.find((s) => s[0] === wordPos);
          if (off && seg && seg.length >= 3 && seg[2] > seg[1]) {
            const objUrl = URL.createObjectURL(off.blob);
            wordObjectUrlRef.current = objUrl;
            return {srcUrl: objUrl, seg};
          }
          return null;
        };

        // Try current reciter offline first
        const curOff = await tryOfflineReciter(stateRef.current.reciterId);
        if (curOff) return curOff;

        // Try any other offline downloaded segmented reciter for this surah
        const offlineKeys = await listOfflineAudioKeys().catch(() => []);
        for (const cand of offlineKeys.filter((k) => k.chapter === surahId && k.reciterId !== stateRef.current.reciterId)) {
          const found = await tryOfflineReciter(cand.reciterId);
          if (found) return found;
        }

        // If online, try active reciter or Mishary Alafasy (id 7) which has complete word segments
        if (isOnline) {
          for (const rId of Array.from(new Set([stateRef.current.reciterId, 7]))) {
            try {
              const meta = await fetchChapterAudioMetadata(rId, surahId);
              const ts = meta.timestamps?.find((t) => t.verse_key === verseKey);
              const seg = ts?.segments?.find((s) => s[0] === wordPos);
              if (seg && seg.length >= 3 && seg[2] > seg[1]) {
                return {srcUrl: meta.audioUrl, seg};
              }
            } catch {
              // continue
            }
          }
        }
        return null;
      };

      const sliceSource = await findWordSliceSource();
      if (wordRequestSeqRef.current !== reqId) return;

      if (sliceSource) {
        if (!wordAudioRef.current) {
          wordAudioRef.current = new Audio();
        }
        const wordAudio = wordAudioRef.current;
        const {srcUrl, seg} = sliceSource;
        const startSec = Math.max(0, seg[1] / 1000);
        const endMs = seg[2] + 40;

        wordAudio.src = srcUrl;
        wordAudio.playbackRate = stateRef.current.playbackRate;
        wordAudio.load();
        await waitForMetadataAndSeek(wordAudio, startSec).catch(() => undefined);
        if (wordRequestSeqRef.current !== reqId) return;

        const durationMs = Math.max(240, (endMs - seg[1]) / stateRef.current.playbackRate);
        wordSnippetTimerRef.current = window.setTimeout(() => {
          if (wordRequestSeqRef.current !== reqId) return;
          wordAudio.pause();
          setState((prev) => ({...prev, activeWordId: null}));
        }, durationMs);

        await wordAudio.play().catch(() => undefined);
        return;
      }

      setState((prev) => ({
        ...prev,
        isPlaying: false,
        activeWordId: null,
        error:
          languageRef.current === 'ar'
            ? 'تعذر تشغيل صوت هذه الكلمة منفردة. تحقق من الاتصال بالإنترنت أو حمّل السورة للاستماع دون اتصال.'
            : 'Unable to play isolated word audio. Check your connection or download the Surah for offline playback.',
      }));
    },
    [clearWordPlayback, primeAudioOnGesture],
  );

  const togglePlay = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio) return;
    wordRequestSeqRef.current += 1;
    clearWordPlayback();
    primeAudioOnGesture();
    if (stateRef.current.isPlaying) {
      playRequestSeqRef.current += 1;
      audio.pause();
      setState((prev) => ({...prev, isPlaying: false}));
      return;
    }
    const expectedKey = `${stateRef.current.reciterId}:${stateRef.current.surahId}`;
    if (!audio.getAttribute('src') || loadedKeyRef.current !== expectedKey) {
      const curVerse = stateRef.current.activeVerseKey;
      const ayahNum =
        curVerse && Number(curVerse.split(':')[0]) === stateRef.current.surahId
          ? Number(curVerse.split(':')[1]) || 1
          : 1;
      await playVerse(stateRef.current.surahId, ayahNum, stateRef.current.reciterId);
      return;
    }
    try {
      await audio.play();
      setState((prev) => ({...prev, isPlaying: true, error: null}));
    } catch {
      const curVerse = stateRef.current.activeVerseKey;
      const ayahNum =
        curVerse && Number(curVerse.split(':')[0]) === stateRef.current.surahId
          ? Number(curVerse.split(':')[1]) || 1
          : 1;
      await playVerse(stateRef.current.surahId, ayahNum, stateRef.current.reciterId);
    }
  }, [clearWordPlayback, playVerse, primeAudioOnGesture]);

  const stop = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    playRequestSeqRef.current += 1;
    wordRequestSeqRef.current += 1;
    clearWordPlayback();
    audio.pause();
    try {
      audio.currentTime = 0;
    } catch {
      // ignore if not seekable
    }
    setState((prev) => ({...prev, isPlaying: false, currentTimeSec: 0, activeWordId: null, error: null}));
  }, [clearWordPlayback]);

  const seekTo = useCallback((sec: number) => {
    if (!audioRef.current) return;
    snippetEndMsRef.current = null;
    try {
      audioRef.current.currentTime = Math.max(0, sec);
    } catch {
      // ignore
    }
  }, []);

  const setPlaybackRate = useCallback((rate: number) => {
    if (audioRef.current) {
      audioRef.current.playbackRate = rate;
    }
    setState((prev) => ({...prev, playbackRate: rate}));
  }, []);

  const setReciter = useCallback(
    async (reciterId: number) => {
      manualReciterPickedRef.current = true;
      const wasPlaying = stateRef.current.isPlaying;
      const curVerse = stateRef.current.activeVerseKey;
      const curSurah = stateRef.current.surahId;
      loadedKeyRef.current = null;
      chapterMetaRef.current = null;
      stateRef.current = {...stateRef.current, reciterId};
      setState((prev) => ({...prev, reciterId, error: null}));
      if (wasPlaying) {
        const ayahNum =
          curVerse && Number(curVerse.split(':')[0]) === curSurah ? Number(curVerse.split(':')[1]) || 1 : 1;
        await playVerse(curSurah, ayahNum, reciterId);
      } else if (audioRef.current) {
        ignoreEventsRef.current = true;
        audioRef.current.pause();
        audioRef.current.removeAttribute('src');
        audioRef.current.load();
        ignoreEventsRef.current = false;
      }
    },
    [playVerse],
  );

  const setRepeatMode = useCallback((repeatMode: RepeatMode) => {
    setState((prev) => ({...prev, repeatMode}));
  }, []);

  const setRangeBounds = useCallback((rangeStartAyah: number, rangeEndAyah: number) => {
    setState((prev) => ({
      ...prev,
      rangeStartAyah: Math.min(rangeStartAyah, rangeEndAyah),
      rangeEndAyah: Math.max(rangeStartAyah, rangeEndAyah),
    }));
  }, []);

  const setSleepTimer = useCallback((minutes: number) => {
    setState((prev) => ({
      ...prev,
      sleepTimerMinutes: minutes,
      sleepRemainingSec: minutes > 0 ? minutes * 60 : null,
    }));
  }, []);

  const nextVerse = useCallback(async () => {
    const meta = chapterMetaRef.current;
    if (!meta || !meta.timestamps.length) return;
    const cur = stateRef.current.activeVerseKey;
    const idx = cur ? meta.timestamps.findIndex((t) => t.verse_key === cur) : -1;
    if (idx >= 0 && idx + 1 < meta.timestamps.length) {
      const next = meta.timestamps[idx + 1];
      const nextAyah = Number(next.verse_key.split(':')[1]);
      await playVerse(stateRef.current.surahId, nextAyah);
    } else if (stateRef.current.surahId < 114) {
      const nextSurah = stateRef.current.surahId + 1;
      onNavigateSurahRef.current?.(nextSurah, 1);
      await playVerse(nextSurah, 1);
    }
  }, [playVerse]);

  const prevVerse = useCallback(async () => {
    const meta = chapterMetaRef.current;
    if (!meta || !meta.timestamps.length) return;
    const cur = stateRef.current.activeVerseKey;
    const idx = cur ? meta.timestamps.findIndex((t) => t.verse_key === cur) : 0;
    if (idx > 0) {
      const prev = meta.timestamps[idx - 1];
      const prevAyah = Number(prev.verse_key.split(':')[1]);
      await playVerse(stateRef.current.surahId, prevAyah);
    } else if (stateRef.current.surahId > 1) {
      const prevSurah = stateRef.current.surahId - 1;
      onNavigateSurahRef.current?.(prevSurah, 1);
      await playVerse(prevSurah, 1);
    }
  }, [playVerse]);

  // Persistent single HTMLAudioElement for the lifetime of the app
  useEffect(() => {
    const audio = new Audio();
    audio.preload = 'metadata';
    audioRef.current = audio;

    const onTimeUpdate = () => {
      if (ignoreEventsRef.current) return;
      const ms = audio.currentTime * 1000;
      if (snippetEndMsRef.current !== null && ms >= snippetEndMsRef.current) {
        snippetEndMsRef.current = null;
        audio.pause();
        setState((prev) => ({...prev, isPlaying: false, activeWordId: null}));
        return;
      }

      const meta = chapterMetaRef.current;
      let activeVerseKey = stateRef.current.activeVerseKey;
      let activeWordId: string | null = null;

      if (meta?.timestamps) {
        const matchedVerse = meta.timestamps.find((v) => ms >= v.timestamp_from && ms < v.timestamp_to);
        if (matchedVerse) {
          activeVerseKey = matchedVerse.verse_key;

          if (
            stateRef.current.repeatMode === 'verse' &&
            stateRef.current.activeVerseKey &&
            matchedVerse.verse_key !== stateRef.current.activeVerseKey
          ) {
            const target = findVerseTimestamp(stateRef.current.activeVerseKey);
            if (target) {
              audio.currentTime = target.timestamp_from / 1000;
              return;
            }
          }

          if (stateRef.current.repeatMode === 'range') {
            const curAyah = Number(matchedVerse.verse_key.split(':')[1]);
            if (curAyah > stateRef.current.rangeEndAyah) {
              const startTs = findVerseTimestamp(`${stateRef.current.surahId}:${stateRef.current.rangeStartAyah}`);
              if (startTs) {
                audio.currentTime = startTs.timestamp_from / 1000;
                return;
              }
            }
          }

          if (matchedVerse.segments) {
            const matchedSeg = matchedVerse.segments.find((s) => s.length >= 3 && ms >= s[1] && ms <= s[2]);
            if (matchedSeg) {
              const [sId, aNum] = matchedVerse.verse_key.split(':').map(Number);
              activeWordId = makeWordId(sId, aNum, matchedSeg[0]);
            }
          }
        }
      }

      setState((prev) => ({
        ...prev,
        currentTimeSec: audio.currentTime,
        durationSec: Number.isFinite(audio.duration) ? audio.duration : prev.durationSec,
        activeVerseKey,
        activeWordId,
      }));
    };

    const onEnded = async () => {
      if (ignoreEventsRef.current) return;
      if (stateRef.current.repeatMode === 'surah') {
        audio.currentTime = 0;
        await audio.play().catch(() => undefined);
        return;
      }
      if (stateRef.current.repeatMode === 'range') {
        const startTs = findVerseTimestamp(`${stateRef.current.surahId}:${stateRef.current.rangeStartAyah}`);
        if (startTs) {
          audio.currentTime = startTs.timestamp_from / 1000;
          await audio.play().catch(() => undefined);
          return;
        }
      }
      if (stateRef.current.surahId < 114) {
        const nextS = stateRef.current.surahId + 1;
        onNavigateSurahRef.current?.(nextS, 1);
        await playVerseRef.current(nextS, 1);
      } else {
        setState((prev) => ({...prev, isPlaying: false, activeWordId: null}));
      }
    };

    const onError = () => {
      if (ignoreEventsRef.current || !audio.getAttribute('src')) return;
      // If external CDN URL errored during active load/playback, retry via same-origin /api/audio/stream once
      if (!isOfflineSourceRef.current && !audio.src.includes('/api/audio/stream') && !audio.src.startsWith('data:')) {
        const {reciterId, surahId} = stateRef.current;
        const wasPlaying = stateRef.current.isPlaying;
        audio.src = `/api/audio/stream?reciterId=${reciterId}&chapter=${surahId}`;
        audio.load();
        if (wasPlaying) {
          audio.play().catch(() => undefined);
        }
        return;
      }
      setState((prev) => ({
        ...prev,
        isPlaying: false,
        isLoading: false,
        error: languageRef.current === 'ar' ? 'تعذر تشغيل ملف التلاوة' : 'Audio playback error',
      }));
    };

    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('error', onError);

    return () => {
      audio.pause();
      wordAudioRef.current?.pause();
      if (wordSnippetTimerRef.current !== null) {
        window.clearTimeout(wordSnippetTimerRef.current);
      }
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('error', onError);
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
      if (wordObjectUrlRef.current) URL.revokeObjectURL(wordObjectUrlRef.current);
    };
  }, [findVerseTimestamp]);

  // Sleep timer countdown
  useEffect(() => {
    if (state.sleepRemainingSec === null || !state.isPlaying) return;
    const timer = window.setInterval(() => {
      setState((prev) => {
        if (prev.sleepRemainingSec === null) return prev;
        if (prev.sleepRemainingSec <= 1) {
          audioRef.current?.pause();
          return {...prev, isPlaying: false, sleepRemainingSec: null, sleepTimerMinutes: 0};
        }
        return {...prev, sleepRemainingSec: prev.sleepRemainingSec - 1};
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [state.sleepRemainingSec, state.isPlaying]);

  // MediaSession lock screen metadata
  useEffect(() => {
    if (!('mediaSession' in navigator) || !metadata) return;
    const surahMeta = metadata.surahs.find((s) => s.id === state.surahId);
    const reciter = RECITERS.find((r) => r.id === state.reciterId);
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: surahMeta ? `${surahMeta.nameArabic} · ${surahMeta.nameSimple}` : 'Al-Bayan Quran',
        artist: reciter ? (language === 'ar' ? reciter.nameAr : reciter.nameEn) : 'Quran Recitation',
        album: language === 'ar' ? 'القرآن الكريم — البيان' : 'Holy Quran — Al-Bayan',
      });
      navigator.mediaSession.setActionHandler('play', () => {
        togglePlay();
      });
      navigator.mediaSession.setActionHandler('pause', () => {
        togglePlay();
      });
      navigator.mediaSession.setActionHandler('previoustrack', () => {
        prevVerse();
      });
      navigator.mediaSession.setActionHandler('nexttrack', () => {
        nextVerse();
      });
    } catch {
      // Ignore unsupported MediaSession environments
    }
  }, [state.surahId, state.reciterId, language, metadata, togglePlay, prevVerse, nextVerse]);

  return {
    audioState: state,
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
  };
}
