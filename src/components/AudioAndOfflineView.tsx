import {
  CheckCircle2,
  Download,
  HardDrive,
  Headphones,
  ListMusic,
  Monitor,
  Pause,
  Play,
  Plus,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';
import type {AudioPlaylist, QuranMetadata, UILanguage} from '../types/quran';
import {UI_COPY} from '../lib/i18n';
import {
  clearOfflineSurahWords,
  deleteOfflineAudioKey,
  deleteOfflineTranslation,
  listOfflineAudioKeys,
  listOfflineSurahIds,
  listOfflineTranslations,
} from '../lib/offlineDb';
import {
  cacheCoreOfflineBundle,
  downloadAudioChapterOffline,
  loadSurahWords,
  loadTranslation,
  RECITERS,
  TRANSLATION_CATALOG,
} from '../lib/quranData';
import {toArabicDigits} from '../lib/arabic';
import {PWAInstallButton} from './PWAInstallButton';

interface AudioAndOfflineViewProps {
  language: UILanguage;
  metadata: QuranMetadata;
  currentSurahId: number;
  activeReciterId: number;
  playlists: AudioPlaylist[];
  onSelectReciter: (reciterId: number) => void;
  onPlaySurah: (surahId: number, reciterId?: number) => void;
  onPlayRange: (surahId: number, startAyah: number, endAyah: number) => void;
  onSavePlaylists: (lists: AudioPlaylist[]) => void;
}

export function AudioAndOfflineView({
  language,
  metadata,
  currentSurahId,
  activeReciterId,
  playlists,
  onSelectReciter,
  onPlaySurah,
  onPlayRange,
  onSavePlaylists,
}: AudioAndOfflineViewProps) {
  const isAr = language === 'ar';
  const t = UI_COPY[language];

  const [downloadedSurahs, setDownloadedSurahs] = useState<number[]>([]);
  const [downloadedTranslations, setDownloadedTranslations] = useState<string[]>([]);
  const [downloadedAudio, setDownloadedAudio] = useState<Array<{key: string; reciterId: number; chapter: number; size: number}>>([]);
  const [storageEstimate, setStorageEstimate] = useState<{usedMb: number; quotaMb: number} | null>(null);

  // Batch Quran download task with Pause / Resume / Cancel
  const [dlStatus, setDlStatus] = useState<'idle' | 'downloading' | 'paused'>('idle');
  const [dlProgress, setDlProgress] = useState({done: 0, total: 114});
  const [quranError, setQuranError] = useState<string | null>(null);
  const dlControlRef = useRef<{paused: boolean; cancelled: boolean; nextIndex: number}>({
    paused: false,
    cancelled: false,
    nextIndex: 1,
  });

  // Translations download state
  const [downloadingTransId, setDownloadingTransId] = useState<string | null>(null);
  const [downloadingAllTrans, setDownloadingAllTrans] = useState(false);
  const [transError, setTransError] = useState<string | null>(null);

  // Audio download state (single surah or batch)
  const [audioSurahPick, setAudioSurahPick] = useState(currentSurahId);
  const [audioDownloading, setAudioDownloading] = useState(false);
  const [audioBatchStatus, setAudioBatchStatus] = useState<'idle' | 'downloading' | 'paused'>('idle');
  const [audioBatchProgress, setAudioBatchProgress] = useState({done: 0, total: 0, start: 1, end: 114});
  const [audioError, setAudioError] = useState<string | null>(null);
  const audioBatchControlRef = useRef<{paused: boolean; cancelled: boolean; nextChapter: number; endChapter: number; reciterId: number}>({
    paused: false,
    cancelled: false,
    nextChapter: 1,
    endChapter: 114,
    reciterId: activeReciterId,
  });

  const [newPlaylistName, setNewPlaylistName] = useState('');

  const refreshInventory = async () => {
    const [surahs, trans, audios] = await Promise.all([
      listOfflineSurahIds().catch(() => []),
      listOfflineTranslations().catch(() => []),
      listOfflineAudioKeys().catch(() => []),
    ]);
    setDownloadedSurahs(surahs);
    setDownloadedTranslations(trans);
    setDownloadedAudio(audios);

    if (navigator.storage?.estimate) {
      const est = await navigator.storage.estimate().catch(() => null);
      if (est) {
        setStorageEstimate({
          usedMb: Math.round(((est.usage || 0) / (1024 * 1024)) * 10) / 10,
          quotaMb: Math.round(((est.quota || 0) / (1024 * 1024)) * 10) / 10,
        });
      }
    }
  };

  useEffect(() => {
    refreshInventory();
  }, []);

  const runBatchSurahDownload = async (startFrom = 1) => {
    dlControlRef.current = {paused: false, cancelled: false, nextIndex: startFrom};
    setQuranError(null);
    setDlStatus('downloading');
    setDlProgress({done: startFrom - 1, total: 114});

    try {
      await cacheCoreOfflineBundle();
    } catch {
      setQuranError(
        isAr
          ? 'تعذر تحميل ملفات القرآن الأساسية. تأكد من اتصالك بالإنترنت ثم أعد المحاولة.'
          : 'Unable to cache core Quran datasets. Check your internet connection and retry.',
      );
      setDlStatus('idle');
      return;
    }

    for (let s = startFrom; s <= 114; s += 1) {
      if (dlControlRef.current.cancelled) {
        setDlStatus('idle');
        break;
      }
      if (dlControlRef.current.paused) {
        dlControlRef.current.nextIndex = s;
        setDlStatus('paused');
        return;
      }
      try {
        await loadSurahWords(s);
        setDlProgress({done: s, total: 114});
      } catch {
        setQuranError(
          isAr
            ? `توقف التحميل عند السورة ${toArabicDigits(s)}. تأكد من الاتصال بالإنترنت واضغط استئناف.`
            : `Download paused at Surah ${s}. Check your internet connection and resume.`,
        );
        dlControlRef.current.nextIndex = s;
        setDlStatus('paused');
        await refreshInventory();
        return;
      }
    }

    if (!dlControlRef.current.cancelled && !dlControlRef.current.paused) {
      setDlStatus('idle');
    }
    await refreshInventory();
  };

  const handleDownloadTranslation = async (id: string) => {
    setTransError(null);
    setDownloadingTransId(id);
    try {
      await loadTranslation(id);
      await refreshInventory();
    } catch {
      setTransError(
        isAr
          ? 'تعذر تحميل الترجمة/التفسير. تأكد من اتصالك بالإنترنت.'
          : 'Unable to download translation. Check your internet connection.',
      );
    } finally {
      setDownloadingTransId(null);
    }
  };

  const handleDownloadAllTranslations = async () => {
    setTransError(null);
    setDownloadingAllTrans(true);
    try {
      for (const tr of TRANSLATION_CATALOG) {
        await loadTranslation(tr.id);
      }
      await refreshInventory();
    } catch {
      setTransError(
        isAr
          ? 'تعذر تحميل بعض الترجمات. تأكد من اتصالك بالإنترنت.'
          : 'Unable to download all translations. Check your internet connection.',
      );
    } finally {
      setDownloadingAllTrans(false);
    }
  };

  const handleDownloadAudioChapter = async () => {
    setAudioError(null);
    setAudioDownloading(true);
    try {
      await downloadAudioChapterOffline(activeReciterId, audioSurahPick);
      await refreshInventory();
    } catch (err) {
      setAudioError(
        err instanceof Error
          ? err.message
          : isAr
            ? 'تعذر تحميل تلاوة هذه السورة. جرّب قارئاً آخر أو تأكد من الاتصال.'
            : 'Unable to download this Surah audio. Try another reciter or check your connection.',
      );
    } finally {
      setAudioDownloading(false);
    }
  };

  const runBatchAudioDownload = async (startChapter: number, endChapter: number, reciterId = activeReciterId) => {
    const total = endChapter - startChapter + 1;
    audioBatchControlRef.current = {
      paused: false,
      cancelled: false,
      nextChapter: startChapter,
      endChapter,
      reciterId,
    };
    setAudioError(null);
    setAudioBatchStatus('downloading');
    setAudioBatchProgress({done: 0, total, start: startChapter, end: endChapter});

    let completed = 0;
    for (let ch = startChapter; ch <= endChapter; ch += 1) {
      if (audioBatchControlRef.current.cancelled) {
        setAudioBatchStatus('idle');
        break;
      }
      if (audioBatchControlRef.current.paused) {
        audioBatchControlRef.current.nextChapter = ch;
        setAudioBatchStatus('paused');
        await refreshInventory();
        return;
      }
      try {
        await downloadAudioChapterOffline(reciterId, ch);
        completed += 1;
        setAudioBatchProgress({done: completed, total, start: startChapter, end: endChapter});
        if (ch % 3 === 0 || ch === endChapter) {
          await refreshInventory();
        }
      } catch (err) {
        setAudioError(
          err instanceof Error
            ? err.message
            : isAr
              ? `تعذر تحميل السورة ${toArabicDigits(ch)}.`
              : `Failed downloading Surah ${ch}.`,
        );
        audioBatchControlRef.current.nextChapter = ch;
        setAudioBatchStatus('paused');
        await refreshInventory();
        return;
      }
    }

    if (!audioBatchControlRef.current.cancelled && !audioBatchControlRef.current.paused) {
      setAudioBatchStatus('idle');
    }
    await refreshInventory();
  };

  const handleCreatePlaylist = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPlaylistName.trim()) return;
    const pl: AudioPlaylist = {
      id: `pl-${Date.now()}`,
      name: newPlaylistName.trim(),
      reciterId: activeReciterId,
      items: [{surahId: currentSurahId, startAyah: 1, endAyah: metadata.surahs.find((s) => s.id === currentSurahId)?.versesCount || 7}],
      createdAt: new Date().toISOString(),
    };
    onSavePlaylists([pl, ...playlists]);
    setNewPlaylistName('');
  };

  const activeReciterObj = RECITERS.find((r) => r.id === activeReciterId);
  const currentAudioDownloaded = downloadedAudio.some(
    (a) => a.reciterId === activeReciterId && a.chapter === audioSurahPick,
  );

  return (
    <div className="mx-auto max-w-[960px] space-y-5 pb-36 sm:space-y-6 sm:pb-28">
      {/* Install on Desktop & Mobile (PWA) */}
      <section className="rounded-2xl border border-[var(--accent-primary)]/35 bg-[var(--accent-soft)]/70 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-primary)] text-white">
              <Smartphone className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-[var(--text-primary)]">{t.installApp}</div>
              <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                {isAr
                  ? 'ثبّت التطبيق مباشرةً على الكمبيوتر (Windows / Mac) أو الهاتف (Android / iOS) عبر المتصفح كتطبيق مستقل يعمل دون إنترنت.'
                  : 'Install directly onto Windows/Mac desktop or Android/iOS phones from your browser as a standalone offline app.'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <PWAInstallButton language={language} />
          </div>
        </div>

        <div className="mt-3 grid gap-2 border-t border-[var(--accent-primary)]/20 pt-3 text-xs text-[var(--text-secondary)] sm:grid-cols-2">
          <div className="flex items-start gap-2 rounded-xl bg-[var(--surface-card)]/80 p-2.5">
            <Monitor className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
            <div>
              <div className="font-semibold text-[var(--text-primary)]">
                {isAr ? 'تثبيت على الكمبيوتر (Windows / Mac)' : 'Desktop App Install (Windows / Mac)'}
              </div>
              <p className="mt-0.5 text-[11px] leading-relaxed">
                {isAr
                  ? 'افتح التطبيق في علامة تبويب مستقلة على Chrome أو Edge ثم اضغط أيقونة التثبيت في شريط العنوان ليُضاف إلى سطح المكتب ويعمل دون إنترنت.'
                  : 'Open in a standalone Chrome or Edge tab and click the Install icon in the address bar to add it as an offline desktop app.'}
              </p>
            </div>
          </div>
          <div className="flex items-start gap-2 rounded-xl bg-[var(--surface-card)]/80 p-2.5">
            <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
            <div>
              <div className="font-semibold text-[var(--text-primary)]">
                {isAr ? 'تثبيت على الهاتف (Android / iPhone)' : 'Phone App Install (Android / iPhone)'}
              </div>
              <p className="mt-0.5 text-[11px] leading-relaxed">
                {isAr
                  ? 'على أندرويد: افتح في Chrome واضغط القائمة (⋮) ثم «تثبيت التطبيق». وعلى آيفون: في Safari اضغط مشاركة ثم «إضافة إلى الشاشة الرئيسية».'
                  : 'On Android Chrome: Menu (⋮) → Install app. On iPhone Safari: Share → Add to Home Screen.'}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Reciters & Playlists */}
      <div className="grid gap-5 md:grid-cols-2">
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-4 sm:p-5 space-y-3">
          <h2 className="flex items-center gap-2 font-display text-base font-semibold">
            <Headphones className="h-4 w-4 text-[var(--accent-primary)]" />
            <span>{t.reciterLabel}</span>
          </h2>
          <div className="space-y-1.5 max-h-72 overflow-y-auto">
            {RECITERS.map((r) => {
              const active = r.id === activeReciterId;
              return (
                <div
                  key={r.id}
                  className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs ${
                    active ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]' : 'border-[var(--border-subtle)] bg-[var(--surface-page)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectReciter(r.id)}
                    className="text-start font-medium text-[var(--text-primary)]"
                  >
                    <div>{isAr ? r.nameAr : r.nameEn}</div>
                    <div className="text-[11px] text-[var(--text-secondary)]">{isAr ? r.styleAr : r.styleEn}</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onPlaySurah(currentSurahId, r.id)}
                    className="flex items-center gap-1 rounded-lg bg-[var(--accent-primary)] px-2.5 py-1 text-white"
                  >
                    <Play className="h-3 w-3" />
                    <span>{isAr ? 'تشغيل' : 'Play'}</span>
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-4 sm:p-5 space-y-3">
          <h2 className="flex items-center gap-2 font-display text-base font-semibold">
            <ListMusic className="h-4 w-4 text-[var(--accent-gold)]" />
            <span>{t.playlistsTitle}</span>
          </h2>
          <form onSubmit={handleCreatePlaylist} className="flex flex-wrap gap-2 sm:flex-nowrap">
            <input
              type="text"
              value={newPlaylistName}
              onChange={(e) => setNewPlaylistName(e.target.value)}
              placeholder={isAr ? 'اسم القائمة (تحفظ السورة الحالية)...' : 'Playlist name (adds current Surah)...'}
              className="min-w-0 flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-page)] px-3 py-1.5 text-xs focus:outline-none"
            />
            <button
              type="submit"
              className="flex items-center gap-1 rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-medium text-white"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{isAr ? 'إضافة' : 'Add'}</span>
            </button>
          </form>

          {playlists.length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)]">
              {isAr ? 'أنشئ قوائم مخصصة لمراجعة الحفظ أو الاستماع الليلي.' : 'Save custom Surah & Ayah range playlists for study and listening.'}
            </p>
          ) : (
            <div className="space-y-2 max-h-56 overflow-y-auto">
              {playlists.map((pl) => {
                const first = pl.items[0];
                const sMeta = metadata.surahs.find((s) => s.id === first?.surahId);
                return (
                  <div key={pl.id} className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-page)] px-3 py-2 text-xs">
                    <div>
                      <div className="font-medium text-[var(--text-primary)]">{pl.name}</div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        {isAr ? `سورة ${sMeta?.nameArabic} (${first.startAyah}-${first.endAyah})` : `${sMeta?.nameSimple} (${first.startAyah}-${first.endAyah})`}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => first && onPlayRange(first.surahId, first.startAyah, first.endAyah)}
                        className="rounded-md bg-[var(--accent-soft)] p-1.5 text-[var(--accent-primary)]"
                      >
                        <Play className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onSavePlaylists(playlists.filter((p) => p.id !== pl.id))}
                        className="p-1.5 text-[var(--text-secondary)] hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Offline Download Manager */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-4 sm:p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
          <div className="flex items-center gap-2">
            <HardDrive className="h-5 w-5 text-[var(--accent-primary)]" />
            <h2 className="font-display text-base font-semibold">{t.offlineTitle}</h2>
          </div>
          {storageEstimate && (
            <span className="font-mono-code text-xs text-[var(--text-secondary)]">
              {t.storageUsed}: {storageEstimate.usedMb} MB / {storageEstimate.quotaMb} MB
            </span>
          )}
        </div>

        {/* Full Corpus + Morphology Pack */}
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-page)] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-sm font-medium text-[var(--text-primary)]">{t.downloadAllText}</div>
              <div className="text-xs text-[var(--text-secondary)]">
                {isAr
                  ? `السور المحمّلة محلياً: ${toArabicDigits(downloadedSurahs.length)} / ١١٤`
                  : `Surahs cached offline: ${downloadedSurahs.length} / 114`}
              </div>
            </div>

            <div className="flex items-center gap-2 text-xs">
              {dlStatus === 'idle' && (
                <button
                  type="button"
                  onClick={() => runBatchSurahDownload(1)}
                  className="flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 font-medium text-white"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>{downloadedSurahs.length === 114 ? (isAr ? 'تحديث الكل' : 'Verify All') : isAr ? 'تحميل الكل' : 'Download All'}</span>
                </button>
              )}
              {dlStatus === 'downloading' && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      dlControlRef.current.paused = true;
                    }}
                    className="flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-card)] px-2.5 py-1.5"
                  >
                    <Pause className="h-3.5 w-3.5" />
                    <span>{t.pause}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      dlControlRef.current.cancelled = true;
                    }}
                    className="flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-card)] px-2.5 py-1.5"
                  >
                    <X className="h-3.5 w-3.5" />
                    <span>{t.cancel}</span>
                  </button>
                </>
              )}
              {dlStatus === 'paused' && (
                <button
                  type="button"
                  onClick={() => runBatchSurahDownload(dlControlRef.current.nextIndex)}
                  className="rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 font-medium text-white"
                >
                  {t.resume}
                </button>
              )}
              {downloadedSurahs.length > 0 && dlStatus === 'idle' && (
                <button
                  type="button"
                  onClick={async () => {
                    await clearOfflineSurahWords();
                    await refreshInventory();
                  }}
                  className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 text-[var(--text-secondary)] hover:text-rose-600"
                >
                  {t.remove}
                </button>
              )}
            </div>
          </div>

          {dlStatus !== 'idle' && (
            <div className="space-y-1">
              <div className="flex justify-between text-[11px] font-mono-code">
                <span>{dlProgress.done} / {dlProgress.total}</span>
                <span>{Math.round((dlProgress.done / dlProgress.total) * 100)}%</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-[var(--surface-elevated)]">
                <div
                  className="h-full bg-[var(--accent-primary)] transition-all"
                  style={{width: `${(dlProgress.done / dlProgress.total) * 100}%`}}
                />
              </div>
            </div>
          )}

          {quranError && (
            <p className="text-xs text-rose-600">{quranError}</p>
          )}
        </div>

        {/* Translations Pack */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-[var(--text-secondary)] uppercase">
              {isAr ? 'التفاسير والترجمات المحمّلة' : 'Translations & Tafsir Packages'}
            </h3>
            {downloadedTranslations.length < TRANSLATION_CATALOG.length && (
              <button
                type="button"
                disabled={downloadingAllTrans}
                onClick={handleDownloadAllTranslations}
                className="flex items-center gap-1.5 rounded-lg border border-[var(--accent-primary)] bg-[var(--accent-soft)] px-2.5 py-1 text-xs font-medium text-[var(--accent-primary)] disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{downloadingAllTrans ? '...' : isAr ? 'تحميل جميع الترجمات' : 'Download All'}</span>
              </button>
            )}
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {TRANSLATION_CATALOG.map((tr) => {
              const isCached = downloadedTranslations.includes(tr.id);
              const isBusy = downloadingTransId === tr.id || (downloadingAllTrans && !isCached);
              return (
                <div key={tr.id} className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] px-3 py-2.5 text-xs">
                  <span>{isAr ? tr.nameAr : tr.nameEn}</span>
                  {isCached ? (
                    <div className="flex items-center gap-2">
                      <span className="flex items-center gap-1 text-[var(--accent-primary)]">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>{t.downloaded}</span>
                      </span>
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteOfflineTranslation(tr.id);
                          await refreshInventory();
                        }}
                        className="text-[var(--text-secondary)] hover:text-rose-600"
                        aria-label={t.remove}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleDownloadTranslation(tr.id)}
                      className="rounded-md border border-[var(--border-subtle)] px-2.5 py-1 hover:bg-[var(--surface-elevated)] disabled:opacity-50"
                    >
                      {isBusy ? '...' : isAr ? 'تحميل' : 'Download'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          {transError && <p className="text-xs text-rose-600">{transError}</p>}
        </div>

        {/* Audio Surah Downloads */}
        <div className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-semibold text-[var(--text-secondary)] uppercase">
                {isAr ? 'تحميل التلاوات الصوتية للاستماع دون اتصال' : 'Offline Audio Downloads'}
              </h3>
              <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                {isAr
                  ? `القارئ المحدد للتحميل: ${activeReciterObj?.nameAr || ''}`
                  : `Selected reciter: ${activeReciterObj?.nameEn || ''}`}
              </p>
            </div>
            <div className="flex w-full flex-wrap items-center gap-2 text-xs sm:w-auto">
              <select
                value={activeReciterId}
                onChange={(e) => onSelectReciter(Number(e.target.value))}
                aria-label={t.reciterLabel}
                className="min-w-0 flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-page)] px-2.5 py-1.5 sm:max-w-[200px]"
              >
                {RECITERS.map((r) => (
                  <option key={r.id} value={r.id}>
                    {isAr ? r.nameAr : r.nameEn}
                  </option>
                ))}
              </select>
              <select
                value={audioSurahPick}
                onChange={(e) => setAudioSurahPick(Number(e.target.value))}
                className="min-w-0 flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-page)] px-2.5 py-1.5 sm:flex-none"
              >
                {metadata.surahs.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.id}. {isAr ? s.nameArabic : s.nameSimple}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={audioDownloading || audioBatchStatus === 'downloading' || currentAudioDownloaded}
                onClick={handleDownloadAudioChapter}
                className="flex shrink-0 items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 font-medium text-white disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                <span>
                  {audioDownloading
                    ? isAr
                      ? 'جارٍ التحميل...'
                      : 'Downloading...'
                    : currentAudioDownloaded
                      ? t.downloaded
                      : isAr
                        ? 'تحميل السورة'
                        : 'Download Surah'}
                </span>
              </button>
            </div>
          </div>

          {/* Batch Audio Download Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-page)] p-3 text-xs">
            <span className="text-[var(--text-secondary)]">
              {isAr
                ? 'تحميل مجموعات السور صوتياً بصوت القارئ المحدد:'
                : 'Batch download Surah audio for selected reciter:'}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {audioBatchStatus === 'idle' && (
                <>
                  <button
                    type="button"
                    disabled={audioDownloading}
                    onClick={() => runBatchAudioDownload(78, 114, activeReciterId)}
                    className="rounded-lg border border-[var(--accent-primary)] bg-[var(--accent-soft)] px-2.5 py-1 font-medium text-[var(--accent-primary)] hover:opacity-90 disabled:opacity-50"
                  >
                    {isAr ? 'تحميل جزء عمّ (٧٨–١١٤)' : 'Download Juz ‘Amma (78–114)'}
                  </button>
                  <button
                    type="button"
                    disabled={audioDownloading}
                    onClick={() => runBatchAudioDownload(1, 114, activeReciterId)}
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-card)] px-2.5 py-1 font-medium text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] disabled:opacity-50"
                  >
                    {isAr ? 'تحميل المصحف كاملاً (١–١١٤)' : 'Download Full Quran (1–114)'}
                  </button>
                </>
              )}
              {audioBatchStatus === 'downloading' && (
                <>
                  <span className="font-mono-code text-[11px] text-[var(--accent-primary)]">
                    {audioBatchProgress.done} / {audioBatchProgress.total}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      audioBatchControlRef.current.paused = true;
                    }}
                    className="flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-card)] px-2.5 py-1"
                  >
                    <Pause className="h-3.5 w-3.5" />
                    <span>{t.pause}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      audioBatchControlRef.current.cancelled = true;
                    }}
                    className="flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-card)] px-2.5 py-1"
                  >
                    <X className="h-3.5 w-3.5" />
                    <span>{t.cancel}</span>
                  </button>
                </>
              )}
              {audioBatchStatus === 'paused' && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      runBatchAudioDownload(
                        audioBatchControlRef.current.nextChapter,
                        audioBatchControlRef.current.endChapter,
                        audioBatchControlRef.current.reciterId,
                      )
                    }
                    className="rounded-lg bg-[var(--accent-primary)] px-2.5 py-1 font-medium text-white"
                  >
                    {t.resume}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      audioBatchControlRef.current.cancelled = true;
                      setAudioBatchStatus('idle');
                    }}
                    className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1"
                  >
                    {t.cancel}
                  </button>
                </>
              )}
            </div>
          </div>

          {audioBatchStatus !== 'idle' && audioBatchProgress.total > 0 && (
            <div className="h-2 overflow-hidden rounded-full bg-[var(--surface-elevated)]">
              <div
                className="h-full bg-[var(--accent-primary)] transition-all"
                style={{width: `${(audioBatchProgress.done / audioBatchProgress.total) * 100}%`}}
              />
            </div>
          )}

          {audioError && <p className="text-xs text-rose-600">{audioError}</p>}

          {downloadedAudio.length > 0 && (
            <div className="grid gap-2 sm:grid-cols-2">
              {downloadedAudio.map((item) => {
                const s = metadata.surahs.find((x) => x.id === item.chapter);
                const r = RECITERS.find((x) => x.id === item.reciterId);
                return (
                  <div key={item.key} className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-page)] px-3 py-2 text-xs">
                    <div className="min-w-0">
                      <div className="truncate font-medium">
                        {isAr ? `سورة ${s?.nameArabic}` : s?.nameSimple} · {(item.size / (1024 * 1024)).toFixed(1)} MB
                      </div>
                      <div className="truncate text-[11px] text-[var(--text-secondary)]">
                        {isAr ? r?.nameAr : r?.nameEn}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onPlaySurah(item.chapter, item.reciterId)}
                        className="rounded-md bg-[var(--accent-soft)] p-1.5 text-[var(--accent-primary)] hover:opacity-90"
                        title={isAr ? 'تشغيل دون اتصال' : 'Play offline'}
                      >
                        <Play className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteOfflineAudioKey(item.key);
                          await refreshInventory();
                        }}
                        className="p-1 text-[var(--text-secondary)] hover:text-rose-600"
                        aria-label={t.remove}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
