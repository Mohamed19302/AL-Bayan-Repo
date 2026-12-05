import {Download, Monitor, Smartphone, WifiOff, X} from 'lucide-react';
import {useState} from 'react';
import type {UILanguage} from '../types/quran';
import {useOnlineStatus, usePWAInstall} from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  language: UILanguage;
  compact?: boolean;
}

export function PWAInstallButton({language, compact = false}: PWAInstallButtonProps) {
  const isAr = language === 'ar';
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={`flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] font-medium text-white shadow-xs transition hover:opacity-95 ${
          compact ? 'h-8 px-2 text-xs sm:h-9 sm:px-2.5' : 'px-3.5 py-2 text-xs'
        }`}
        title={isAr ? 'تثبيت التطبيق' : 'Install App'}
      >
        <Download className="h-3.5 w-3.5 shrink-0" />
        <span className={compact ? 'hidden lg:inline' : ''}>
          {isAr ? 'تثبيت التطبيق' : 'Install App'}
        </span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-[85] flex items-center justify-center bg-black/55 p-3 backdrop-blur-xs sm:p-4">
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-4 shadow-2xl sm:p-5">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2.5">
              <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                {isAr ? 'تثبيت تطبيق البيان للعمل دون إنترنت' : 'Install Al-Bayan Quran App'}
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="rounded-lg p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)]"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3 space-y-3 text-xs leading-relaxed text-[var(--text-secondary)]">
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-page)] p-3">
                <div className="mb-1 flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                  <Monitor className="h-4 w-4 text-[var(--accent-primary)]" />
                  <span>{isAr ? 'تثبيت فوري على الكمبيوتر (Windows / Mac)' : 'Desktop App Install (Windows / Mac)'}</span>
                </div>
                <p>
                  {isAr
                    ? 'افتح التطبيق في علامة تبويب مستقلة على Chrome أو Edge، ثم اضغط أيقونة التثبيت في شريط العنوان ليُضاف كبرنامج مستقل على سطح المكتب ويعمل دون إنترنت.'
                    : 'Open this app in its own Chrome or Edge browser tab and click the Install icon in the address bar to add it as a standalone offline desktop app.'}
                </p>
              </div>

              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-page)] p-3">
                <div className="mb-1 flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                  <Smartphone className="h-4 w-4 text-[var(--accent-primary)]" />
                  <span>{isAr ? 'تثبيت فوري على الهاتف (Android / iPhone)' : 'Phone App Install (Android / iPhone)'}</span>
                </div>
                {isIOS ? (
                  <p>
                    {isAr
                      ? 'في متصفح Safari اضغط زر المشاركة (Share) ثم اختر «إضافة إلى الشاشة الرئيسية» (Add to Home Screen).'
                      : 'In Safari, tap the Share button and choose Add to Home Screen.'}
                  </p>
                ) : (
                  <p>
                    {isAr
                      ? 'على أندرويد: افتح في Chrome واضغط القائمة (⋮) ثم «تثبيت التطبيق». وعلى آيفون: في Safari اختر «إضافة إلى الشاشة الرئيسية».'
                      : 'On Android Chrome: tap Menu (⋮) → Install app. On iPhone Safari: tap Share → Add to Home Screen.'}
                  </p>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-4 w-full rounded-lg border border-[var(--border-subtle)] py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-elevated)]"
            >
              {isAr ? 'إغلاق' : 'Close'}
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineIndicator({language}: {language: UILanguage}) {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="no-print fixed bottom-24 start-4 z-[75] flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-600 px-3 py-1.5 text-xs font-medium text-white shadow-lg">
      <WifiOff className="h-3.5 w-3.5 shrink-0" />
      <span>{language === 'ar' ? 'وضع عدم الاتصال — يتم استخدام البيانات المحفوظة' : 'Offline Mode — Using cached data'}</span>
    </div>
  );
}
