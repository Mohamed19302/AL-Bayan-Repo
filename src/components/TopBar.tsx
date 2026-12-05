import {BookOpen, Compass, Headphones, Search, Settings, BookmarkCheck} from 'lucide-react';
import type {AppSection, SurahMeta, UILanguage} from '../types/quran';
import {toArabicDigits} from '../lib/arabic';
import {UI_COPY} from '../lib/i18n';
import {IslamicStarLogo} from './IslamicStarLogo';

interface TopBarProps {
  language: UILanguage;
  activeSection: AppSection;
  currentSurah: SurahMeta | undefined;
  currentPage: number;
  currentJuz: number;
  onSelectSection: (section: AppSection) => void;
  onOpenNavigator: () => void;
  onOpenSettings: () => void;
  onToggleLanguage: () => void;
  audioBarVisible?: boolean;
  onToggleAudioBar?: () => void;
}

export function TopBar({
  language,
  activeSection,
  currentSurah,
  currentPage,
  currentJuz,
  onSelectSection,
  onOpenNavigator,
  onOpenSettings,
  onToggleLanguage,
  audioBarVisible = true,
  onToggleAudioBar,
}: TopBarProps) {
  const t = UI_COPY[language];
  const isAr = language === 'ar';

  const navItems: Array<{id: AppSection; label: string; icon: typeof BookOpen}> = [
    {id: 'quran', label: t.navQuran, icon: BookOpen},
    {id: 'search', label: t.navSearch, icon: Search},
    {id: 'saved', label: t.navSaved, icon: BookmarkCheck},
    {id: 'audio', label: t.navAudio, icon: Headphones},
  ];

  const locationSummary = currentSurah
    ? isAr
      ? `${currentSurah.nameArabic} · ص ${toArabicDigits(currentPage)} · ج ${toArabicDigits(currentJuz)}`
      : `${currentSurah.nameSimple} · P.${currentPage} · Juz ${currentJuz}`
    : '';

  return (
    <header className="no-print sticky top-0 z-40 border-b border-[var(--border-subtle)] bg-[var(--surface-card)]/95 backdrop-blur">
      <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
        {/* Zone 1: Brand + Current Mushaf Location */}
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={() => onSelectSection('quran')}
            className="flex items-center gap-2.5 text-start focus:outline-none"
          >
            <IslamicStarLogo className="h-9 w-9 shrink-0 shadow-xs" />
            <span className="flex flex-col leading-tight">
              <span className="font-display text-base font-semibold tracking-tight text-[var(--text-primary)]">
                {t.brandName}
              </span>
              {locationSummary && (
                <span className="hidden truncate text-xs text-[var(--text-secondary)] sm:block">
                  {locationSummary}
                </span>
              )}
            </span>
          </button>
        </div>

        {/* Zone 2: Concise Single-Line Navigation */}
        <nav aria-label="Main navigation" className="flex items-center gap-1 overflow-x-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectSection(item.id)}
                className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                  active
                    ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="hidden md:inline">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Language Switch, Settings & Primary Index Drawer CTA */}
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onToggleLanguage}
            className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)]"
            aria-label="Switch interface language"
          >
            {isAr ? 'EN' : 'عربي'}
          </button>

          {onToggleAudioBar && !audioBarVisible && (
            <button
              type="button"
              onClick={onToggleAudioBar}
              className="flex h-9 items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2.5 text-xs font-medium text-[var(--accent-primary)] hover:bg-[var(--accent-soft)]"
              aria-label={t.showAudioBar}
              title={t.showAudioBar}
            >
              <Headphones className="h-4 w-4" />
              <span className="hidden sm:inline">{t.showAudioBar}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenSettings}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)]"
            aria-label={t.settingsTitle}
            title={t.settingsTitle}
          >
            <Settings className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onOpenNavigator}
            className="flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 text-sm font-medium text-white shadow-sm transition hover:opacity-95"
          >
            <Compass className="h-4 w-4" />
            <span>{t.navIndex}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
