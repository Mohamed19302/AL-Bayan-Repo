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
import type {AudioChapterPayload, AudioPlaylist, QuranMetadata, UILanguage} from '../types/quran';
import {UI_COPY} from '../lib/i18n';
import {
  clearOfflineSurahWords,
  deleteOfflineAudioKey,
  deleteOfflineTranslation,
  listOfflineAudioKeys,
  listOfflineSurahIds,
  listOfflineTranslations,
  saveOfflineAudioChapter,
} from '../lib/offlineDb';
import {loadSurahWords, loadTranslation, RECITERS, TRANSLATION_CATALOG} from '../lib/quranData';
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

  // Batch download task with Pause / Resume / Cancel
  const [dlStatus, setDlStatus] = useState<'idle' | 'downloading' | 'paused'>('idle');
  const [dlProgress, setDlProgress] = useState({done: 0, total: 114});
  const dlControlRef = useRef<{paused: boolean; cancelled: boolean; nextIndex: number}>({
    paused: false,
    cancelled: false,
    nextIndex: 1,
  });

  const [audioSurahPick, setAudioSurahPick] = useState(currentSurahId);
  const [audioDownloading, setAudioDownloading] = useState(false);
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
    setDlStatus('downloading');
    setDlProgress({done: startFrom - 1, total: 114});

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
      await loadSurahWords(s).catch(() => undefined);
      setDlProgress({done: s, total: 114});
    }

    if (!dlControlRef.current.cancelled && !dlControlRef.current.paused) {
      setDlStatus('idle');
    }
    await refreshInventory();
  };

  const handleDownloadAudioChapter = async () => {
    setAudioDownloading(true);
    try {
      const res = await fetch(`/api/audio/chapter?reciterId=${activeReciterId}&chapter=${audioSurahPick}`);
      if (!res.ok) return;
      const meta = (await res.json()) as AudioChapterPayload;
      const audioRes = await fetch(meta.audioUrl);
      if (!audioRes.ok) return;
      const blob = await audioRes.blob();
      await saveOfflineAudioChapter(activeReciterId, audioSurahPick, blob, meta);
      await refreshInventory();
    } finally {
      setAudioDownloading(false);
    }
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

  return (
    <div className="mx-auto max-w-[960px] space-y-5 pb-36 sm:space-y-6 sm:pb-28">
      {/* Install on Desktop & Mobile (PWA + Native Build Configs) */}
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
                  ? 'ثبّت التطبيق مباشرةً على الكمبيوتر (Windows / Mac) أو الهاتف (Android / iOS) كبرنامج مستقل يعمل دون إنترنت، أو حمّل حزمة بناء .exe و .apk.'
                  : 'Install directly onto Windows/Mac desktop or Android/iOS phones as a standalone offline app, or download the native .exe & .apk build kit.'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <PWAInstallButton language={language} />
            <a
              href="/api/downloads/native-build-kit.zip"
              download="Al-Bayan-Quran-Native-Build-Kit.zip"
              className="flex items-center gap-1.5 rounded-lg border border-[var(--accent-primary)] bg-[var(--surface-card)] px-3 py-2 text-xs font-medium text-[var(--accent-primary)] transition hover:bg-[var(--accent-soft)]"
            >
              <Download className="h-3.5 w-3.5 shrink-0" />
              <span>{isAr ? 'تحميل حزمة .exe / .apk (.zip)' : 'Download .exe / .apk Kit (.zip)'}</span>
            </a>
          </div>
        </div>

        <div className="mt-3 grid gap-2 border-t border-[var(--accent-primary)]/20 pt-3 text-xs text-[var(--text-secondary)] sm:grid-cols-2">
          <div className="flex items-start gap-2 rounded-xl bg-[var(--surface-card)]/80 p-2.5">
            <Monitor className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
            <div>
              <div className="font-semibold text-[var(--text-primary)]">
                {isAr ? 'تطبيق Windows (.exe / PWA)' : 'Windows Desktop App (.exe / PWA)'}
              </div>
              <p className="mt-0.5 text-[11px] leading-relaxed">
                {isAr
                  ? 'التثبيت الفوري متاح عبر المتصفح (Chrome / Edge). ولتوليد ملف setup.exe على جهاز ويندوز شغّل build-windows-exe.bat داخل الحزمة المحمّلة.'
                  : 'Install immediately via Chrome/Edge, or run packaging/electron/build-windows-exe.bat on Windows (or GitHub Actions) to compile the .exe installer.'}
              </p>
            </div>
          </div>
          <div className="flex items-start gap-2 rounded-xl bg-[var(--surface-card)]/80 p-2.5">
            <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
            <div>
              <div className="font-semibold text-[var(--text-primary)]">
                {isAr ? 'تطبيق Android / iPhone (.apk / PWA)' : 'Android & iOS App (.apk / PWA)'}
              </div>
              <p className="mt-0.5 text-[11px] leading-relaxed">
                {isAr
                  ? 'تثبيت فوري على أندرويد وآيفون عبر المتصفح. ولتصدير ملف APK محلياً مع Android SDK شغّل build-android-apk.bat أو سير عمل GitHub Actions.'
                  : 'Install from Chrome on Android or Safari Add to Home Screen on iOS, or compile a standalone .apk via packaging/capacitor/build-android-apk.bat or GitHub Actions.'}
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
        </div>

        {/* Translations Pack */}
        <div className="space-y-2">
          <h3 className="text-xs font-semibold text-[var(--text-secondary)] uppercase">
            {isAr ? 'التفاسير والترجمات المحمّلة' : 'Translations & Tafsir Packages'}
          </h3>
          <div className="grid gap-2 sm:grid-cols-2">
            {TRANSLATION_CATALOG.map((tr) => {
              const isCached = downloadedTranslations.includes(tr.id);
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
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={async () => {
                        await loadTranslation(tr.id);
                        await refreshInventory();
                      }}
                      className="rounded-md border border-[var(--border-subtle)] px-2.5 py-1 hover:bg-[var(--surface-elevated)]"
                    >
                      {isAr ? 'تحميل' : 'Download'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Audio Surah Downloads */}
        <div className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-[var(--text-secondary)] uppercase">
              {isAr ? 'تحميل تلاوة سورة للاستماع دون اتصال' : 'Offline Audio Downloads'}
            </h3>
            <div className="flex w-full flex-wrap items-center gap-2 text-xs sm:w-auto">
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
                disabled={audioDownloading}
                onClick={handleDownloadAudioChapter}
                className="flex shrink-0 items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 font-medium text-white disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{audioDownloading ? '...' : isAr ? 'تحميل التلاوة' : 'Download Audio'}</span>
              </button>
            </div>
          </div>

          {downloadedAudio.length > 0 && (
            <div className="grid gap-2 sm:grid-cols-2">
              {downloadedAudio.map((item) => {
                const s = metadata.surahs.find((x) => x.id === item.chapter);
                const r = RECITERS.find((x) => x.id === item.reciterId);
                return (
                  <div key={item.key} className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-page)] px-3 py-2 text-xs">
                    <div>
                      <div className="font-medium">
                        {isAr ? `سورة ${s?.nameArabic}` : s?.nameSimple} · {(item.size / (1024 * 1024)).toFixed(1)} MB
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        {isAr ? r?.nameAr : r?.nameEn}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteOfflineAudioKey(item.key);
                        await refreshInventory();
                      }}
                      className="text-[var(--text-secondary)] hover:text-rose-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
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
