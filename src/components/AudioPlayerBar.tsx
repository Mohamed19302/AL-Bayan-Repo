import {
  Clock,
  Headphones,
  Pause,
  Play,
  Repeat,
  SkipBack,
  SkipForward,
  Square,
  X,
} from 'lucide-react';
import {useEffect, useState} from 'react';
import type {AudioState, RepeatMode} from '../hooks/useQuranAudio';
import type {QuranMetadata, UILanguage} from '../types/quran';
import {toArabicDigits} from '../lib/arabic';
import {UI_COPY} from '../lib/i18n';
import {RECITERS} from '../lib/quranData';

interface AudioPlayerBarProps {
  language: UILanguage;
  metadata: QuranMetadata | null;
  audioState: AudioState;
  currentSurahId: number;
  selectedAyahKey: string | null;
  onTogglePlay: () => void;
  onStop: () => void;
  onPrevVerse: () => void;
  onNextVerse: () => void;
  onSeek: (sec: number) => void;
  onChangeRate: (rate: number) => void;
  onChangeRepeat: (mode: RepeatMode) => void;
  onChangeReciter: (reciterId: number) => void;
  onChangeSleepTimer: (mins: number) => void;
  onPlayFromVerse: (surahId: number, ayahNum: number) => void;
  onClose: () => void;
}

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function AudioPlayerBar({
  language,
  metadata,
  audioState,
  currentSurahId,
  selectedAyahKey,
  onTogglePlay,
  onStop,
  onPrevVerse,
  onNextVerse,
  onSeek,
  onChangeRate,
  onChangeRepeat,
  onChangeReciter,
  onChangeSleepTimer,
  onPlayFromVerse,
  onClose,
}: AudioPlayerBarProps) {
  const isAr = language === 'ar';
  const t = UI_COPY[language];

  const [startSurahId, setStartSurahId] = useState(currentSurahId || 1);
  const [startAyahNum, setStartAyahNum] = useState(1);

  useEffect(() => {
    const activeKey = audioState.activeVerseKey || selectedAyahKey;
    if (activeKey) {
      const [s, a] = activeKey.split(':').map(Number);
      if (s && a) {
        setStartSurahId(s);
        setStartAyahNum(a);
        return;
      }
    }
    setStartSurahId(audioState.surahId || currentSurahId || 1);
  }, [audioState.activeVerseKey, audioState.surahId, currentSurahId, selectedAyahKey]);

  const surahMeta = metadata?.surahs.find((s) => s.id === audioState.surahId);
  const pickerSurahMeta = metadata?.surahs.find((s) => s.id === startSurahId);
  const maxPickerAyah = pickerSurahMeta?.versesCount || 286;
  const speeds = [0.5, 0.75, 1, 1.25, 1.5, 2];
  const repeats: RepeatMode[] = ['off', 'verse', 'surah', 'range'];

  const cycleRepeat = () => {
    const idx = repeats.indexOf(audioState.repeatMode);
    onChangeRepeat(repeats[(idx + 1) % repeats.length]);
  };

  const cycleSpeed = () => {
    const idx = speeds.indexOf(audioState.playbackRate);
    onChangeRate(speeds[(idx + 1) % speeds.length]);
  };

  const repeatLabel =
    audioState.repeatMode === 'verse'
      ? t.repeatVerse
      : audioState.repeatMode === 'surah'
        ? t.repeatSurah
        : audioState.repeatMode === 'range'
          ? t.repeatRange
          : t.repeatOff;

  return (
    <footer className="no-print fixed inset-x-0 bottom-0 z-[70] border-t border-[var(--border-subtle)] bg-[var(--surface-card)]/95 px-4 py-2 backdrop-blur">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2.5">
        {/* Track Info + Reciter Selector */}
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onPrevVerse}
              className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)]"
              aria-label="Previous Ayah"
            >
              {isAr ? <SkipForward className="h-4 w-4" /> : <SkipBack className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={onTogglePlay}
              disabled={audioState.isLoading}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--accent-primary)] text-white shadow-sm hover:opacity-95 disabled:opacity-50"
              aria-label={audioState.isPlaying ? 'Pause' : 'Play'}
            >
              {audioState.isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={onNextVerse}
              className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)]"
              aria-label="Next Ayah"
            >
              {isAr ? <SkipBack className="h-4 w-4" /> : <SkipForward className="h-4 w-4" />}
            </button>
            {audioState.isPlaying && (
              <button
                type="button"
                onClick={onStop}
                className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)]"
                aria-label="Stop"
              >
                <Square className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="min-w-0">
            <div className="truncate text-xs font-semibold text-[var(--text-primary)]">
              {surahMeta ? (isAr ? `سورة ${surahMeta.nameArabic}` : surahMeta.nameSimple) : ''}
              {audioState.activeVerseKey ? ` · ${audioState.activeVerseKey}` : ''}
            </div>
            <div className="mt-1 flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-page)] px-2 py-0.5">
              <Headphones className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" />
              <span className="hidden sm:inline text-[11px] font-medium text-[var(--text-secondary)]">
                {t.reciterLabel}:
              </span>
              <select
                value={audioState.reciterId}
                onChange={(e) => onChangeReciter(Number(e.target.value))}
                aria-label={t.reciterLabel}
                className="max-w-[180px] sm:max-w-[230px] truncate bg-transparent text-[11px] font-medium text-[var(--text-primary)] focus:outline-none"
              >
                {RECITERS.map((r) => (
                  <option key={r.id} value={r.id} className="bg-[var(--surface-card)] text-[var(--text-primary)]">
                    {isAr ? `${r.nameAr} (${r.styleAr})` : `${r.nameEn}`}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Scrubber */}
        <div className="flex flex-1 items-center gap-2 min-w-[160px] max-w-sm">
          <span className="font-mono-code text-[11px] text-[var(--text-secondary)]">
            {formatTime(audioState.currentTimeSec)}
          </span>
          <input
            type="range"
            min={0}
            max={audioState.durationSec || 100}
            value={audioState.currentTimeSec}
            onChange={(e) => onSeek(Number(e.target.value))}
            aria-label="Seek audio position"
            className="h-1.5 w-full cursor-pointer accent-[var(--accent-primary)]"
          />
          <span className="font-mono-code text-[11px] text-[var(--text-secondary)]">
            {formatTime(audioState.durationSec)}
          </span>
        </div>

        {/* Direct Start Position Picker (Surah + Ayah) */}
        {metadata && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const clampedAyah = Math.max(1, Math.min(maxPickerAyah, startAyahNum || 1));
              onPlayFromVerse(startSurahId, clampedAyah);
            }}
            className="hidden lg:flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-page)] px-2 py-1 text-[11px]"
          >
            <span className="text-[var(--text-secondary)]">{isAr ? 'ابدأ من:' : 'Start:'}</span>
            <select
              value={startSurahId}
              onChange={(e) => {
                setStartSurahId(Number(e.target.value));
                setStartAyahNum(1);
              }}
              aria-label={isAr ? 'سورة البداية' : 'Starting Surah'}
              className="max-w-[110px] bg-transparent font-medium text-[var(--text-primary)] focus:outline-none"
            >
              {metadata.surahs.map((s) => (
                <option key={s.id} value={s.id} className="bg-[var(--surface-card)] text-[var(--text-primary)]">
                  {isAr ? `${toArabicDigits(s.id)}. ${s.nameArabic}` : `${s.id}. ${s.nameSimple}`}
                </option>
              ))}
            </select>
            <input
              type="number"
              min={1}
              max={maxPickerAyah}
              value={startAyahNum}
              onChange={(e) => setStartAyahNum(Number(e.target.value))}
              aria-label={isAr ? 'رقم الآية' : 'Starting Ayah'}
              className="w-12 rounded border border-[var(--border-subtle)] bg-[var(--surface-card)] px-1 py-0.5 text-center font-mono-code text-[11px] text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
            <button
              type="submit"
              className="flex items-center gap-0.5 rounded bg-[var(--accent-primary)] px-2 py-0.5 font-medium text-white hover:opacity-95"
              title={t.playVerseAudio}
            >
              <Play className="h-3 w-3" />
            </button>
          </form>
        )}

        {/* Speed, Repeat, Sleep Timer */}
        <div className="flex items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={cycleSpeed}
            className="rounded-lg border border-[var(--border-subtle)] px-2 py-1 font-mono-code text-[11px] hover:bg-[var(--surface-elevated)]"
            title={t.speedLabel}
          >
            {audioState.playbackRate}x
          </button>

          <button
            type="button"
            onClick={cycleRepeat}
            className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] ${
              audioState.repeatMode !== 'off'
                ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                : 'border-[var(--border-subtle)] text-[var(--text-secondary)]'
            }`}
            title={t.repeatLabel}
          >
            <Repeat className="h-3 w-3" />
            <span>{repeatLabel}</span>
          </button>

          <select
            value={audioState.sleepTimerMinutes}
            onChange={(e) => onChangeSleepTimer(Number(e.target.value))}
            aria-label={t.sleepTimer}
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-card)] px-2 py-1 text-[11px] text-[var(--text-secondary)]"
          >
            <option value={0}>{isAr ? 'المؤقت: إيقاف' : 'Sleep: Off'}</option>
            <option value={15}>15m</option>
            <option value={30}>30m</option>
            <option value={45}>45m</option>
            <option value={60}>60m</option>
          </select>

          {audioState.sleepRemainingSec !== null && (
            <span className="flex items-center gap-1 font-mono-code text-[11px] text-[var(--accent-gold)]">
              <Clock className="h-3 w-3" />
              {formatTime(audioState.sleepRemainingSec)}
            </span>
          )}

          <button
            type="button"
            onClick={onClose}
            className="ms-1 flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)]"
            aria-label={t.hideAudioBar}
            title={t.hideAudioBar}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {audioState.error && (
        <div className="mx-auto mt-1 max-w-[1440px] text-center text-[11px] text-rose-600">{audioState.error}</div>
      )}
    </footer>
  );
}
