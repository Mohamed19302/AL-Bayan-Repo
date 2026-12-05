import {useCallback, useEffect, useRef, useState} from 'react';
import type {AudioChapterPayload, AudioTimestampVerse, QuranMetadata, UILanguage} from '../types/quran';
import {makeWordId} from '../lib/arabic';
import {getOfflineAudioChapter, listOfflineAudioKeys} from '../lib/offlineDb';
import {RECITERS} from '../lib/quranData';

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
      }, 7000);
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
  if (Math.abs(audio.currentTime - clamped) > 0.08) {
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
      audio.currentTime = clamped;
    });
  }
}

export function useQuranAudio(
  metadata: QuranMetadata | null,
  initialReciterId: number,
  language: UILanguage,
  onNavigateSurah?: (surahId: number, ayahNum?: number) => void,
) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const wordAudioRef = useRef<HTMLAudioElement | null>(null);
  const wordSnippetTimerRef = useRef<number | null>(null);
  const wordRequestSeqRef = useRef(0);
  const playRequestSeqRef = useRef(0);
  const chapterMetaRef = useRef<AudioChapterPayload | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const snippetEndMsRef = useRef<number | null>(null);
  const loadedKeyRef = useRef<string | null>(null);

  const [state, setState] = useState<AudioState>({
    isPlaying: false,
    isLoading: false,
    reciterId: initialReciterId || 7,
    surahId: 1,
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
          language === 'ar'
            ? 'هذه السورة غير محمّلة للاستماع دون اتصال. حمّلها أولاً من قسم الصوت والعمل دون اتصال.'
            : 'This Surah is not downloaded for offline playback yet. Download it in Audio & Offline.',
        );
      }

      const res = await fetch(`/api/audio/chapter?reciterId=${reciterId}&chapter=${surahId}`);
      if (!res.ok) {
        throw new Error(language === 'ar' ? 'تعذر تحميل التلاوة (تحقق من الاتصال أو التحميل المسبق)' : 'Unable to load audio (check network or offline downloads)');
      }
      const data = (await res.json()) as AudioChapterPayload;
      if (audioRef.current) {
        audioRef.current.src = data.audioUrl;
        audioRef.current.playbackRate = stateRef.current.playbackRate;
      }
      chapterMetaRef.current = data;
      loadedKeyRef.current = cacheKey;
      setState((prev) => ({...prev, isLoading: false}));
      return data;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Audio error';
      setState((prev) => ({...prev, isLoading: false, isPlaying: false, error: msg}));
      return null;
    }
  }, [language]);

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
    snippetEndMsRef.current = null;
  }, []);

  const playVerse = useCallback(
    async (surahId: number, ayahNum: number, customReciterId?: number) => {
      const reciterId = customReciterId ?? stateRef.current.reciterId;
      const reqSeq = ++playRequestSeqRef.current;
      wordRequestSeqRef.current += 1;
      clearWordPlayback();
      audioRef.current?.pause();

      const meta = await ensureChapterLoaded(reciterId, surahId);
      if (playRequestSeqRef.current !== reqSeq || !meta || !audioRef.current) return;

      const verseKey = `${surahId}:${ayahNum}`;
      const ts = meta.timestamps.find((t) => t.verse_key === verseKey);
      const targetSec = ts ? Math.max(0, ts.timestamp_from / 1000) : 0;

      audioRef.current.playbackRate = stateRef.current.playbackRate;
      await waitForMetadataAndSeek(audioRef.current, targetSec).catch(() => undefined);
      if (playRequestSeqRef.current !== reqSeq) return;

      try {
        await audioRef.current.play();
        if (playRequestSeqRef.current !== reqSeq) return;
        setState((prev) => ({
          ...prev,
          isPlaying: true,
          surahId,
          reciterId,
          activeVerseKey: verseKey,
          activeWordId: null,
          currentTimeSec: targetSec,
          error: null,
        }));
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setState((prev) => ({
          ...prev,
          isPlaying: false,
          error:
            language === 'ar'
              ? 'تعذر تشغيل التلاوة لهذا القارئ حالياً، جرّب قارئاً آخر أو تحقق من الاتصال.'
              : 'Unable to start audio for this reciter right now. Try another reader or check your connection.',
        }));
      }
    },
    [clearWordPlayback, ensureChapterLoaded, language],
  );

  const playSurah = useCallback(
    async (surahId: number, customReciterId?: number) => {
      await playVerse(surahId, 1, customReciterId);
    },
    [playVerse],
  );

  const playWordSnippet = useCallback(
    async (surahId: number, ayahNum: number, wordPos: number) => {
      const reqId = ++wordRequestSeqRef.current;
      clearWordPlayback();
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

      // 1. Play dedicated isolated single-word Quranic audio recording (online or cached in SW)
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

      // 2. Offline / fallback: exact word timestamp slice ONLY (never play from verse start)
      let meta = await ensureChapterLoaded(stateRef.current.reciterId, surahId);
      if (wordRequestSeqRef.current !== reqId) return;
      let ts = meta?.timestamps.find((t) => t.verse_key === verseKey);
      let seg = ts?.segments?.find((s) => s[0] === wordPos);

      if ((!meta || !seg || seg.length < 3 || seg[2] <= seg[1]) && !isOnline) {
        const offlineKeys = await listOfflineAudioKeys().catch(() => []);
        const candidates = offlineKeys.filter((item) => item.chapter === surahId && item.reciterId !== stateRef.current.reciterId);
        for (const cand of candidates) {
          const candOffline = await getOfflineAudioChapter(cand.reciterId, surahId).catch(() => null);
          const candTs = candOffline?.meta?.timestamps?.find((t) => t.verse_key === verseKey);
          const candSeg = candTs?.segments?.find((s) => s[0] === wordPos);
          if (candOffline && candSeg && candSeg.length >= 3 && candSeg[2] > candSeg[1]) {
            meta = await ensureChapterLoaded(cand.reciterId, surahId);
            if (wordRequestSeqRef.current !== reqId) return;
            ts = meta?.timestamps.find((t) => t.verse_key === verseKey);
            seg = ts?.segments?.find((s) => s[0] === wordPos);
            break;
          }
        }
      }

      if (meta && audioRef.current && seg && seg.length >= 3 && seg[2] > seg[1]) {
        const startSec = Math.max(0, seg[1] / 1000);
        const endMs = seg[2] + 35;
        snippetEndMsRef.current = endMs;
        audioRef.current.playbackRate = stateRef.current.playbackRate;
        await waitForMetadataAndSeek(audioRef.current, startSec).catch(() => undefined);
        if (wordRequestSeqRef.current !== reqId) return;

        const durationMs = Math.max(220, (endMs - seg[1]) / stateRef.current.playbackRate);
        wordSnippetTimerRef.current = window.setTimeout(() => {
          if (wordRequestSeqRef.current !== reqId) return;
          audioRef.current?.pause();
          snippetEndMsRef.current = null;
          setState((prev) => ({...prev, isPlaying: false, activeWordId: null}));
        }, durationMs);

        await audioRef.current.play().catch(() => undefined);
        setState((prev) => ({
          ...prev,
          isPlaying: true,
          surahId,
          activeVerseKey: verseKey,
          activeWordId: wordId,
        }));
        return;
      }

      setState((prev) => ({
        ...prev,
        isPlaying: false,
        activeWordId: null,
        error:
          language === 'ar'
            ? 'تعذر تشغيل صوت هذه الكلمة منفردة. تحقق من الاتصال بالإنترنت أو اختر قارئاً يدعم تقطيع الكلمات.'
            : 'Unable to play isolated word audio. Check your connection or select a word-segmented reciter.',
      }));
    },
    [clearWordPlayback, ensureChapterLoaded, language],
  );

  const togglePlay = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio) return;
    wordRequestSeqRef.current += 1;
    clearWordPlayback();
    if (stateRef.current.isPlaying) {
      playRequestSeqRef.current += 1;
      audio.pause();
      setState((prev) => ({...prev, isPlaying: false}));
      return;
    }
    const expectedKey = `${stateRef.current.reciterId}:${stateRef.current.surahId}`;
    if (!audio.src || loadedKeyRef.current !== expectedKey) {
      const curVerse = stateRef.current.activeVerseKey;
      const ayahNum = curVerse && Number(curVerse.split(':')[0]) === stateRef.current.surahId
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
      const ayahNum = curVerse ? Number(curVerse.split(':')[1]) || 1 : 1;
      await playVerse(stateRef.current.surahId, ayahNum, stateRef.current.reciterId);
    }
  }, [clearWordPlayback, playVerse]);

  const stop = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    playRequestSeqRef.current += 1;
    wordRequestSeqRef.current += 1;
    clearWordPlayback();
    audio.pause();
    audio.currentTime = 0;
    setState((prev) => ({...prev, isPlaying: false, currentTimeSec: 0, activeWordId: null}));
  }, [clearWordPlayback]);

  const seekTo = useCallback((sec: number) => {
    if (!audioRef.current) return;
    snippetEndMsRef.current = null;
    audioRef.current.currentTime = Math.max(0, sec);
  }, []);

  const setPlaybackRate = useCallback((rate: number) => {
    if (audioRef.current) {
      audioRef.current.playbackRate = rate;
    }
    setState((prev) => ({...prev, playbackRate: rate}));
  }, []);

  const setReciter = useCallback(
    async (reciterId: number) => {
      const wasPlaying = stateRef.current.isPlaying;
      const curVerse = stateRef.current.activeVerseKey;
      const curSurah = stateRef.current.surahId;
      loadedKeyRef.current = null;
      chapterMetaRef.current = null;
      stateRef.current = {...stateRef.current, reciterId};
      setState((prev) => ({...prev, reciterId, error: null}));
      if (wasPlaying) {
        const ayahNum = curVerse ? Number(curVerse.split(':')[1]) || 1 : 1;
        await playVerse(curSurah, ayahNum, reciterId);
      } else if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.removeAttribute('src');
        audioRef.current.load();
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
      onNavigateSurah?.(nextSurah, 1);
      await playVerse(nextSurah, 1);
    }
  }, [onNavigateSurah, playVerse]);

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
      onNavigateSurah?.(prevSurah, 1);
      await playVerse(prevSurah, 1);
    }
  }, [onNavigateSurah, playVerse]);

  // Initialize HTMLAudioElement & sync time / MediaSession
  useEffect(() => {
    const audio = new Audio();
    audio.preload = 'metadata';
    audioRef.current = audio;

    const onTimeUpdate = () => {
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

          // Verse repeat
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

          // Range repeat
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
        onNavigateSurah?.(nextS, 1);
        await playVerse(nextS, 1);
      } else {
        setState((prev) => ({...prev, isPlaying: false, activeWordId: null}));
      }
    };

    const onError = () => {
      if (!audio.getAttribute('src')) return;
      setState((prev) => ({
        ...prev,
        isPlaying: false,
        isLoading: false,
        error: language === 'ar' ? 'تعذر تشغيل ملف التلاوة' : 'Audio playback error',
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
    };
  }, [findVerseTimestamp, language, onNavigateSurah, playVerse]);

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
