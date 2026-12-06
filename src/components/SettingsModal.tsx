import {AlertTriangle, CheckCircle2, Download, RotateCcw, ShieldCheck, Upload, X} from 'lucide-react';
import {useState} from 'react';
import type {AppSettings, QuranUthmaniDataset, UILanguage} from '../types/quran';
import {CANONICAL_UTHMANI_SHA256, computeSha256Hex} from '../lib/arabic';
import {UI_COPY} from '../lib/i18n';
import {TRANSLATION_CATALOG} from '../lib/quranData';

interface SettingsModalProps {
  open: boolean;
  settings: AppSettings;
  uthmani: QuranUthmaniDataset | null;
  onClose: () => void;
  onUpdate: (partial: Partial<AppSettings>) => void;
  onExportBackup: () => void;
  onImportBackup: (file: File) => void;
  onResetAllData: () => Promise<void> | void;
}

export function SettingsModal({
  open,
  settings,
  uthmani,
  onClose,
  onUpdate,
  onExportBackup,
  onImportBackup,
  onResetAllData,
}: SettingsModalProps) {
  const isAr = settings.language === 'ar';
  const t = UI_COPY[settings.language];
  const [integrityResult, setIntegrityResult] = useState<'idle' | 'ok' | 'fail'>('idle');
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [resetting, setResetting] = useState(false);

  if (!open) return null;

  const verifyCanonicalIntegrity = async () => {
    if (!uthmani) return;
    try {
      const fullText = uthmani.surahs
        .map((s) => s.ayahs.map((a) => `${a.k}|${a.t}`).join('\n'))
        .join('\n');
      const computed = await computeSha256Hex(fullText);
      setIntegrityResult(computed === CANONICAL_UTHMANI_SHA256 ? 'ok' : 'fail');
    } catch {
      setIntegrityResult('fail');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4">
      <div className="fixed inset-0 bg-black/50 backdrop-blur-xs" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-4 shadow-2xl sm:p-6">
        <div className="mb-5 flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
          <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">{t.settingsTitle}</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)]"
            aria-label={t.close}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-6 text-sm">
          {/* Language & Theme */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                {isAr ? 'لغة الواجهة' : 'Interface Language'}
              </label>
              <div className="flex rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-page)] p-1">
                {([
                  {id: 'ar' as UILanguage, label: 'العربية'},
                  {id: 'en' as UILanguage, label: 'English'},
                ]).map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() =>
                      onUpdate({
                        language: l.id,
                        primaryTranslation: l.id === 'ar' ? 'ar.muyassar' : 'en.sahih',
                      })
                    }
                    className={`flex-1 rounded-md py-1.5 text-xs font-medium ${
                      settings.language === l.id
                        ? 'bg-[var(--accent-primary)] text-white'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    {l.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                {isAr ? 'مظهر القراءة' : 'Reading Theme'}
              </label>
              <div className="grid grid-cols-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-page)] p-1 text-xs">
                {([
                  {id: 'light' as const, ar: 'مضيء', en: 'Light'},
                  {id: 'sepia' as const, ar: 'ورقي', en: 'Sepia'},
                  {id: 'dark' as const, ar: 'ليلي', en: 'Dark'},
                ]).map((th) => (
                  <button
                    key={th.id}
                    type="button"
                    onClick={() => onUpdate({theme: th.id})}
                    className={`rounded-md py-1.5 font-medium ${
                      settings.theme === th.id
                        ? 'bg-[var(--accent-primary)] text-white'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    {isAr ? th.ar : th.en}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Typography */}
          <div className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
            <h3 className="text-xs font-semibold text-[var(--text-secondary)] uppercase">
              {isAr ? 'الخط العربي والتشكيل' : 'Arabic Typography'}
            </h3>
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs text-[var(--text-secondary)]">
                  {isAr ? 'نوع الخط العثماني' : 'Arabic Font'}
                </label>
                <select
                  value={settings.arabicFont}
                  onChange={(e) => onUpdate({arabicFont: e.target.value as AppSettings['arabicFont']})}
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-page)] px-2.5 py-2 text-xs"
                >
                  <option value="amiri">Amiri Quran</option>
                  <option value="scheherazade">Scheherazade New</option>
                  <option value="naskh">Noto Naskh Arabic</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-[var(--text-secondary)]">
                  {isAr ? `حجم الخط: ${settings.arabicFontSize}px` : `Arabic Size: ${settings.arabicFontSize}px`}
                </label>
                <input
                  type="range"
                  min={22}
                  max={48}
                  value={settings.arabicFontSize}
                  onChange={(e) => onUpdate({arabicFontSize: Number(e.target.value)})}
                  className="w-full accent-[var(--accent-primary)]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[var(--text-secondary)]">
                  {isAr ? `تباعد الأسطر: ${settings.lineSpacing}` : `Line Height: ${settings.lineSpacing}`}
                </label>
                <input
                  type="range"
                  min={2.0}
                  max={3.0}
                  step={0.1}
                  value={Math.max(settings.lineSpacing, 2.0)}
                  onChange={(e) => onUpdate({lineSpacing: Number(e.target.value)})}
                  className="w-full accent-[var(--accent-primary)]"
                />
              </div>
            </div>
          </div>

          {/* Translations & Word Panel */}
          <div className="grid gap-4 border-t border-[var(--border-subtle)] pt-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                {isAr ? 'التفسير / الترجمة الأساسية' : 'Primary Translation'}
              </label>
              <select
                value={settings.primaryTranslation}
                onChange={(e) => onUpdate({primaryTranslation: e.target.value})}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-page)] px-3 py-2 text-xs"
              >
                {TRANSLATION_CATALOG.map((tr) => (
                  <option key={tr.id} value={tr.id}>
                    {isAr ? tr.nameAr : tr.nameEn}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                {isAr ? 'ترجمة المقارنة الثانية' : 'Comparison Translation'}
              </label>
              <select
                value={settings.comparisonTranslation}
                onChange={(e) => onUpdate({comparisonTranslation: e.target.value})}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-page)] px-3 py-2 text-xs"
              >
                {TRANSLATION_CATALOG.map((tr) => (
                  <option key={tr.id} value={tr.id}>
                    {isAr ? tr.nameAr : tr.nameEn}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Accessibility & Interaction Toggles */}
          <div className="space-y-2.5 border-t border-[var(--border-subtle)] pt-4 text-xs">
            <h3 className="font-semibold text-[var(--text-secondary)] uppercase">
              {isAr ? 'إمكانية الوصول والتفاعل' : 'Accessibility & Interaction'}
            </h3>
            {[
              {key: 'enableWordTafsir' as const, ar: 'تفعيل تفسير الكلمات (تفسير كل كلمة)', en: 'Enable Word-by-Word Tafsir'},
              {key: 'highContrast' as const, ar: 'وضع التباين العالي', en: 'High Contrast Mode'},
              {key: 'reduceMotion' as const, ar: 'تقليل الحركة والانتقالات', en: 'Reduce Motion'},
              {key: 'hoverPreviewWords' as const, ar: 'معاينة معنى الكلمة عند تمرير المؤشر', en: 'Word Hover Preview on Desktop'},
              {key: 'autoScrollAudio' as const, ar: 'تمرير تلقائي للآية أثناء التلاوة', en: 'Auto-scroll during Audio Recitation'},
            ].map((item) => (
              <label key={item.key} className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] px-3 py-2 cursor-pointer">
                <span>{isAr ? item.ar : item.en}</span>
                <input
                  type="checkbox"
                  checked={settings[item.key]}
                  onChange={(e) => onUpdate({[item.key]: e.target.checked})}
                  className="h-4 w-4 accent-[var(--accent-primary)]"
                />
              </label>
            ))}
            <p className="text-[11px] text-[var(--text-secondary)]">
              {isAr
                ? 'اختصارات لوحة المفاتيح: الأسهم للتنقل بين الكلمات، Enter لاختيار الكلمة، Esc لإغلاق لوحة التفسير.'
                : 'Keyboard navigation: Arrow Left/Right moves between words, Enter opens explanation, Esc closes panel.'}
            </p>
          </div>

          {/* Canonical SHA-256 Verification + Backup */}
          <div className="space-y-3 border-t border-[var(--border-subtle)] pt-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={verifyCanonicalIntegrity}
                className="flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-page)] px-3 py-2 font-medium hover:bg-[var(--surface-elevated)]"
              >
                <ShieldCheck className="h-4 w-4 text-[var(--accent-primary)]" />
                <span>{t.verifyIntegrity}</span>
              </button>
              {integrityResult === 'ok' && (
                <span className="flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>{t.integrityOk}</span>
                </span>
              )}
              {integrityResult === 'fail' && <span className="text-rose-600">{t.integrityFailed}</span>}
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={onExportBackup}
                className="flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] px-3 py-2 hover:bg-[var(--surface-elevated)]"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{t.backupExport}</span>
              </button>
              <label className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] px-3 py-2 hover:bg-[var(--surface-elevated)]">
                <Upload className="h-3.5 w-3.5" />
                <span>{t.backupImport}</span>
                <input
                  type="file"
                  accept="application/json"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) onImportBackup(file);
                  }}
                />
              </label>

              <button
                type="button"
                onClick={() => setConfirmResetOpen((v) => !v)}
                className="flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 font-medium text-rose-700 hover:bg-rose-500/20 dark:text-rose-300"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{t.resetAllData}</span>
              </button>
            </div>

            {confirmResetOpen && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs">
                <div className="mb-2 flex items-start gap-2 text-rose-800 dark:text-rose-200">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <p className="leading-relaxed">{t.resetConfirmPrompt}</p>
                </div>
                <div className="flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    disabled={resetting}
                    onClick={() => setConfirmResetOpen(false)}
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-card)] px-3 py-1.5 text-[var(--text-primary)] hover:bg-[var(--surface-elevated)]"
                  >
                    {t.cancel}
                  </button>
                  <button
                    type="button"
                    disabled={resetting}
                    onClick={async () => {
                      setResetting(true);
                      try {
                        await onResetAllData();
                        setConfirmResetOpen(false);
                      } finally {
                        setResetting(false);
                      }
                    }}
                    className="rounded-lg bg-rose-600 px-3 py-1.5 font-medium text-white hover:bg-rose-700 disabled:opacity-60"
                  >
                    {resetting ? (isAr ? 'جارٍ المسح...' : 'Resetting...') : t.resetConfirmYes}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Research Attribution & Licensing */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-page)] p-3.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
            <div className="mb-1 font-semibold text-[var(--text-primary)]">
              {isAr ? 'المصادر الموثوقة والتراخيص' : 'Trusted Sources & Licensing Attribution'}
            </div>
            {isAr ? (
              <ul className="space-y-1">
                <li>
                  • <strong>مشروع التنزيل</strong>: النص العثماني الموثق للقرآن الكريم دون تعديل، ومتحقق منه عبر البصمة الرقمية.
                </li>
                <li>
                  • <strong>مدونة القرآن الكريم اللغوية (جامعة ليدز)</strong>: التحليل الصرفي والجذور والأقسام النحوية لكل كلمة قرآنية.
                </li>
                <li>
                  • <strong>مؤسسة القرآن (الطبري، ابن كثير، القرطبي، البغوي، السعدي، والتفسير الميسر)</strong>: نصوص التفاسير المعتمدة والتلاوات المرتبطة بمواضع الكلمات.
                </li>
                <li>
                  • <strong>دراسة مرجعية لتطبيق آيات (جامعة الملك سعود)</strong>: استُلهمت منها سلاسة القراءة في المصحف مع بناء التطبيق بالكامل بشفرة مستقلة ومصادر مفتوحة موثقة.
                </li>
              </ul>
            ) : (
              <ul className="space-y-1">
                <li>
                  • <strong>Tanzil Project (tanzil.net)</strong>: Canonical Uthmani Quran script (CC BY 3.0 — verbatim unedited text, SHA-256 verified).
                </li>
                <li>
                  • <strong>Quranic Arabic Corpus v0.4</strong> (Kais Dukes, University of Leeds): Word-level morphology, POS & roots (GNU GPL).
                </li>
                <li>
                  • <strong>Quran Foundation / Quran.com API v4</strong>: Classical Tafsirs (al-Tabari, Ibn Kathir, al-Qurtubi, al-Baghawi, al-Sa‘di, al-Muyassar) & word-segmented audio timestamps.
                </li>
                <li>
                  • <strong>Ayat – Al Quran Research Note</strong> (King Saud University, quran.ksu.edu.sa): Studied as an architectural reference for clean Mushaf folio reading and calm user interaction; rebuilt cleanly with independent code and open-licensed text/morphological datasets.
                </li>
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
