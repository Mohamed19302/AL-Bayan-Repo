import {Download, WifiOff, X} from 'lucide-react';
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

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] font-medium text-white shadow-xs transition hover:opacity-95 ${
          compact ? 'h-9 px-2.5 text-xs' : 'px-3.5 py-2 text-xs'
        }`}
        title={isAr ? 'تثبيت التطبيق على جهازك' : 'Install App'}
      >
        <Download className="h-3.5 w-3.5 shrink-0" />
        <span className={compact ? 'hidden lg:inline' : ''}>{isAr ? 'تثبيت' : 'Install'}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowGuide(true)}
          className={`flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] ${
            compact ? 'h-9 px-2.5 text-xs' : 'px-3 py-1.5 text-xs font-medium'
          }`}
        >
          <Download className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" />
          <span className={compact ? 'hidden lg:inline' : ''}>{isAr ? 'تثبيت iOS' : 'Install'}</span>
        </button>

        {showGuide && (
          <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
            <div className="w-full max-w-sm rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-5 shadow-2xl">
              <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2.5">
                <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                  {isAr ? 'تثبيت التطبيق على الآيفون والآيباد' : 'Install on iPhone & iPad'}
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
              <ol className="mt-3 space-y-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                <li>
                  {isAr
                    ? '١. اضغط على زر المشاركة (Share) في شريط Safari بالأسفل.'
                    : '1. Tap the Share button in Safari’s toolbar.'}
                </li>
                <li>
                  {isAr
                    ? '٢. مرّر للأسفل واختر «إضافة إلى الشاشة الرئيسية» (Add to Home Screen).'
                    : '2. Scroll down and tap Add to Home Screen.'}
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="mt-4 w-full rounded-lg bg-[var(--accent-primary)] py-2 text-xs font-medium text-white"
              >
                {isAr ? 'فهمت' : 'Got it'}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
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
