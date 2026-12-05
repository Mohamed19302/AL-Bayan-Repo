import {CheckCircle2, ShieldCheck, X} from 'lucide-react';
import {useEffect, useState} from 'react';
import type {CoverageStats, QuranWord, ReviewStatus, StoredWordExplanation, UILanguage} from '../types/quran';
import {REVIEW_STATUS_LABELS, UI_COPY} from '../lib/i18n';
import {toArabicDigits} from '../lib/arabic';

interface ScholarlyReviewModalProps {
  open: boolean;
  language: UILanguage;
  word: QuranWord;
  record: StoredWordExplanation | null;
  onClose: () => void;
  onSaved: (updated: StoredWordExplanation) => void;
}

const ALL_STATUSES: ReviewStatus[] = [
  'not_processed',
  'data_imported',
  'sources_checked',
  'linguistically_reviewed',
  'tafsir_reviewed',
  'approved',
  'needs_correction',
];

export function ScholarlyReviewModal({
  open,
  language,
  word,
  record,
  onClose,
  onSaved,
}: ScholarlyReviewModalProps) {
  const isAr = language === 'ar';
  const t = UI_COPY[language];

  const [status, setStatus] = useState<ReviewStatus>(record?.status || 'data_imported');
  const [simpleMeaning, setSimpleMeaning] = useState(
    (isAr ? record?.simpleMeaningAr : record?.simpleMeaningEn) || '',
  );
  const [contextualMeaning, setContextualMeaning] = useState(
    (isAr ? record?.contextualMeaningAr : record?.contextualMeaningEn) || '',
  );
  const [grammaticalRole, setGrammaticalRole] = useState(
    (isAr ? record?.grammaticalRoleAr : record?.grammaticalRoleEn) || '',
  );
  const [tafsirAnalysis, setTafsirAnalysis] = useState(
    (isAr ? record?.tafsirAnalysisAr : record?.tafsirAnalysisEn) || '',
  );
  const [reviewerNote, setReviewerNote] = useState(record?.reviewerNote || '');
  const [stats, setStats] = useState<CoverageStats | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setStatus(record?.status || 'data_imported');
    setSimpleMeaning((isAr ? record?.simpleMeaningAr : record?.simpleMeaningEn) || '');
    setContextualMeaning((isAr ? record?.contextualMeaningAr : record?.contextualMeaningEn) || '');
    setGrammaticalRole((isAr ? record?.grammaticalRoleAr : record?.grammaticalRoleEn) || '');
    setTafsirAnalysis((isAr ? record?.tafsirAnalysisAr : record?.tafsirAnalysisEn) || '');
    setReviewerNote(record?.reviewerNote || '');

    fetch('/api/explanations/stats')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setStats(d))
      .catch(() => undefined);
  }, [open, record, isAr]);

  if (!open) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const body: Record<string, any> = {
        status,
        reviewerNote,
      };
      if (isAr) {
        body.simpleMeaningAr = simpleMeaning;
        body.contextualMeaningAr = contextualMeaning;
        body.grammaticalRoleAr = grammaticalRole;
        body.tafsirAnalysisAr = tafsirAnalysis;
      } else {
        body.simpleMeaningEn = simpleMeaning;
        body.contextualMeaningEn = contextualMeaning;
        body.grammaticalRoleEn = grammaticalRole;
        body.tafsirAnalysisEn = tafsirAnalysis;
      }

      const res = await fetch(`/api/explanations/${encodeURIComponent(word.id)}/review`, {
        method: 'PATCH',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(body),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.record) {
          onSaved(data.record);
          onClose();
        }
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[85] flex items-center justify-center p-2.5 sm:p-4">
      <div className="fixed inset-0 bg-black/50 backdrop-blur-xs" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-4 shadow-2xl sm:p-6">
        <div className="mb-4 flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-[var(--accent-primary)]" />
            <div>
              <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">{t.coverageTitle}</h2>
              <p className="font-mono-code text-xs text-[var(--text-secondary)]">
                {word.ar} · {isAr ? toArabicDigits(word.id) : word.id}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Honest Full-Quran Word Coverage Breakdown */}
        {stats && (
          <div className="mb-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-page)] p-4">
            <div className="mb-2 flex items-center justify-between text-xs font-medium text-[var(--text-primary)]">
              <span>{isAr ? 'إحصائيات التحقق عبر كامل القرآن' : 'Full-Quran Verification Coverage'}</span>
              <span className="font-mono-code">
                {isAr
                  ? `${toArabicDigits(stats.totalCorpusWords)} موضع كلمة`
                  : `${stats.totalCorpusWords.toLocaleString()} occurrences`}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
              {ALL_STATUSES.map((st) => (
                <div key={st} className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-card)] p-2">
                  <div className="text-[11px] text-[var(--text-secondary)]">{REVIEW_STATUS_LABELS[st][language]}</div>
                  <div className="mt-0.5 font-mono-code text-sm font-semibold text-[var(--text-primary)]">
                    {isAr ? toArabicDigits(stats.counts[st] || 0) : (stats.counts[st] || 0).toLocaleString()}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-4 text-sm">
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
              {t.referencesAndStatus}
            </label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as ReviewStatus)}
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-page)] px-3 py-2 text-sm text-[var(--text-primary)]"
            >
              {ALL_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {REVIEW_STATUS_LABELS[st][language]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">{t.simpleMeaning}</label>
            <textarea
              rows={2}
              value={simpleMeaning}
              onChange={(e) => setSimpleMeaning(e.target.value)}
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-page)] p-2.5 text-sm text-[var(--text-primary)]"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">{t.meaningInVerse}</label>
            <textarea
              rows={2}
              value={contextualMeaning}
              onChange={(e) => setContextualMeaning(e.target.value)}
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-page)] p-2.5 text-sm text-[var(--text-primary)]"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">{t.irabLabel}</label>
            <input
              type="text"
              value={grammaticalRole}
              onChange={(e) => setGrammaticalRole(e.target.value)}
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-page)] p-2.5 text-sm text-[var(--text-primary)]"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">{t.tafsirOfWord}</label>
            <textarea
              rows={3}
              value={tafsirAnalysis}
              onChange={(e) => setTafsirAnalysis(e.target.value)}
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-page)] p-2.5 text-sm text-[var(--text-primary)]"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
              {isAr ? 'ملاحظات المراجع العلمي' : 'Reviewer Audit Note'}
            </label>
            <input
              type="text"
              value={reviewerNote}
              onChange={(e) => setReviewerNote(e.target.value)}
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-page)] p-2.5 text-sm text-[var(--text-primary)]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[var(--border-subtle)] px-4 py-2 text-sm text-[var(--text-secondary)]"
            >
              {t.close}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>{saving ? '...' : isAr ? 'حفظ المراجعة' : 'Save Review'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
