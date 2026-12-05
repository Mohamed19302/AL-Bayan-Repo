import type {MorphSegment, QuranWord, UILanguage} from '../types/quran';

export interface DecodedMorphology {
  posLabel: string;
  wordType: string;
  nounOrVerbClass: string;
  verbForm: string | null;
  tenseOrMood: string | null;
  voice: string | null;
  personNumberGender: string | null;
  caseEnding: string | null;
  prefixes: string[];
  suffixes: string[];
  segmentDetails: Array<{
    ar: string;
    role: string;
    summary: string;
  }>;
  summaryText: string;
}

const POS_NAMES = {
  N: {ar: 'اسم', en: 'Noun'},
  V: {ar: 'فعل', en: 'Verb'},
  P: {ar: 'حرف', en: 'Particle'},
};

const FORM_ARABIC: Record<string, string> = {
  '1': 'الثلاثي المجرد (فَعَلَ)',
  '2': 'مزيد بالتضعيف (فَعَّلَ)',
  '3': 'مزيد بالألف (فَاعَلَ)',
  '4': 'مزيد بالهمزة (أَفْعَلَ)',
  '5': 'تَفَعَّلَ',
  '6': 'تَفَاعَلَ',
  '7': 'انْفَعَلَ',
  '8': 'افْتَعَلَ',
  '9': 'افْعَلَّ',
  '10': 'اسْتَفْعَلَ',
};

const FORM_ENGLISH: Record<string, string> = {
  '1': 'Form I (Base Triliteral)',
  '2': 'Form II (Intensive / Causative)',
  '3': 'Form III (Associative)',
  '4': 'Form IV (Causative)',
  '5': 'Form V (Reflexive of II)',
  '6': 'Form VI (Mutual / Reciprocal)',
  '7': 'Form VII (Passive / Intransitive)',
  '8': 'Form VIII (Reflexive)',
  '9': 'Form IX (Color / Defect)',
  '10': 'Form X (Seeking / Requesting)',
};

function decodeSegmentFeatures(seg: MorphSegment, lang: UILanguage): {
  role: string;
  summary: string;
  isPrefix: boolean;
  isSuffix: boolean;
  verbForm?: string;
  tense?: string;
  voice?: string;
  png?: string;
  caseName?: string;
  classTag?: string;
} {
  const parts = seg.feat.split('|');
  const isPrefix = parts.includes('PREF');
  const isSuffix = parts.includes('SUFF');
  const labels: string[] = [];

  let verbForm: string | undefined;
  let tense: string | undefined;
  let voice: string | undefined;
  let caseName: string | undefined;
  let classTag: string | undefined;
  const pngParts: string[] = [];

  for (const token of parts) {
    if (token === 'PREF') {
      labels.push(lang === 'ar' ? 'سابقة متصلة' : 'Attached prefix');
    } else if (token === 'SUFF') {
      labels.push(lang === 'ar' ? 'ضمير/لاحقة متصلة' : 'Attached suffix');
    } else if (token === 'DET') {
      classTag = lang === 'ar' ? 'أل التعريف' : 'Definite article (al-)';
      labels.push(classTag);
    } else if (token === 'PN') {
      classTag = lang === 'ar' ? 'اسم علم' : 'Proper Noun';
      labels.push(classTag);
    } else if (token === 'PRON') {
      classTag = lang === 'ar' ? 'ضمير' : 'Pronoun';
      labels.push(classTag);
    } else if (token === 'REL') {
      classTag = lang === 'ar' ? 'اسم موصول' : 'Relative Pronoun';
      labels.push(classTag);
    } else if (token === 'DEM') {
      classTag = lang === 'ar' ? 'اسم إشارة' : 'Demonstrative Pronoun';
      labels.push(classTag);
    } else if (token === 'ADJ') {
      classTag = lang === 'ar' ? 'صفة / نعت' : 'Adjective';
      labels.push(classTag);
    } else if (token === 'ACT_PCPL') {
      classTag = lang === 'ar' ? 'اسم فاعل' : 'Active Participle';
      labels.push(classTag);
    } else if (token === 'PASS_PCPL') {
      classTag = lang === 'ar' ? 'اسم مفعول' : 'Passive Participle';
      labels.push(classTag);
    } else if (token === 'VN') {
      classTag = lang === 'ar' ? 'مصدر' : 'Verbal Noun (Masdar)';
      labels.push(classTag);
    } else if (token === 'CONJ') {
      classTag = lang === 'ar' ? 'حرف عطف' : 'Conjunction';
      labels.push(classTag);
    } else if (token === 'NEG') {
      classTag = lang === 'ar' ? 'حرف نفي' : 'Negation Particle';
      labels.push(classTag);
    } else if (token === 'REM') {
      classTag = lang === 'ar' ? 'حرف استئناف' : 'Resumption Particle';
      labels.push(classTag);
    } else if (token === 'P' && !parts.includes('DET') && !parts.includes('CONJ') && !parts.includes('NEG')) {
      classTag = lang === 'ar' ? 'حرف جر' : 'Preposition';
      labels.push(classTag);
    } else if (token === 'PERF') {
      tense = lang === 'ar' ? 'فعل ماضٍ' : 'Perfect (Past)';
      labels.push(tense);
    } else if (token === 'IMPF') {
      tense = lang === 'ar' ? 'فعل مضارع' : 'Imperfect (Present/Future)';
      labels.push(tense);
    } else if (token === 'IMPV') {
      tense = lang === 'ar' ? 'فعل أمر' : 'Imperative (Command)';
      labels.push(tense);
    } else if (token === 'PASS') {
      voice = lang === 'ar' ? 'مبني للمجهول' : 'Passive voice';
      labels.push(voice);
    } else if (token.startsWith('VF:')) {
      const f = token.slice(3);
      verbForm = lang === 'ar' ? FORM_ARABIC[f] || `باب ${f}` : FORM_ENGLISH[f] || `Form ${f}`;
      labels.push(verbForm);
    } else if (token === 'NOM') {
      caseName = lang === 'ar' ? 'مرفوع (الرفع)' : 'Nominative';
      labels.push(caseName);
    } else if (token === 'ACC') {
      caseName = lang === 'ar' ? 'منصوب (النصب)' : 'Accusative';
      labels.push(caseName);
    } else if (token === 'GEN') {
      caseName = lang === 'ar' ? 'مجرور (الجر)' : 'Genitive';
      labels.push(caseName);
    } else if (token === 'MOOD:IND') {
      labels.push(lang === 'ar' ? 'مرفوع (صيغة الإثبات)' : 'Indicative mood');
    } else if (token === 'MOOD:SUBJ') {
      labels.push(lang === 'ar' ? 'منصوب (صيغة النصب)' : 'Subjunctive mood');
    } else if (token === 'MOOD:JUS') {
      labels.push(lang === 'ar' ? 'مجزوم (صيغة الجزم)' : 'Jussive mood');
    } else if (/^[123]?[MF]?[SDP]$/.test(token)) {
      if (token.includes('1')) pngParts.push(lang === 'ar' ? 'المتكلم' : '1st person');
      if (token.includes('2')) pngParts.push(lang === 'ar' ? 'المخاطب' : '2nd person');
      if (token.includes('3')) pngParts.push(lang === 'ar' ? 'الغائب' : '3rd person');
      if (token.includes('M')) pngParts.push(lang === 'ar' ? 'مذكر' : 'Masculine');
      if (token.includes('F')) pngParts.push(lang === 'ar' ? 'مؤنث' : 'Feminine');
      if (token.includes('S')) pngParts.push(lang === 'ar' ? 'مفرد' : 'Singular');
      if (token.includes('D')) pngParts.push(lang === 'ar' ? 'مثنى' : 'Dual');
      if (token.includes('P')) pngParts.push(lang === 'ar' ? 'جمع' : 'Plural');
    }
  }

  if (pngParts.length > 0) {
    labels.push(pngParts.join(lang === 'ar' ? ' · ' : ' · '));
  }

  const posInfo = POS_NAMES[seg.pos as keyof typeof POS_NAMES];
  const role = posInfo ? posInfo[lang] : seg.pos;

  return {
    role,
    summary: labels.join(lang === 'ar' ? ' — ' : ' · ') || role,
    isPrefix,
    isSuffix,
    verbForm,
    tense,
    voice,
    png: pngParts.length > 0 ? pngParts.join(' · ') : undefined,
    caseName,
    classTag,
  };
}

export function decodeWordMorphology(word: QuranWord, lang: UILanguage): DecodedMorphology {
  const segDetails = (word.segs || []).map((seg) => {
    const info = decodeSegmentFeatures(seg, lang);
    return {
      ...info,
      ar: seg.ar,
    };
  });

  const prefixes = segDetails.filter((s) => s.isPrefix).map((s) => `${s.ar} (${s.summary})`);
  const suffixes = segDetails.filter((s) => s.isSuffix).map((s) => `${s.ar} (${s.summary})`);
  const coreSeg = segDetails.find((s) => !s.isPrefix && !s.isSuffix) || segDetails[0];

  const posParts = (word.posTag || '')
    .split('+')
    .map((p) => p.trim())
    .map((p) => POS_NAMES[p as keyof typeof POS_NAMES]?.[lang] || p);

  const posLabel = posParts.join(' + ') || (lang === 'ar' ? 'كلمة قرآنية' : 'Quranic Word');
  const wordType = coreSeg?.role || posLabel;
  const nounOrVerbClass =
    coreSeg?.classTag ||
    coreSeg?.tense ||
    (word.root
      ? lang === 'ar'
        ? 'كلمة جذرية متصرفة'
        : 'Derived Lexical Word'
      : lang === 'ar'
        ? 'أداة / اسم مبني'
        : 'Particle / Closed-Class Word');

  const verbForm = segDetails.find((s) => s.verbForm)?.verbForm || null;
  const tenseOrMood = segDetails.find((s) => s.tense)?.tense || null;
  const voice =
    segDetails.find((s) => s.voice)?.voice ||
    (tenseOrMood ? (lang === 'ar' ? 'مبني للمعلوم' : 'Active voice') : null);
  const personNumberGender = coreSeg?.png || segDetails.find((s) => s.png)?.png || null;
  const caseEnding = segDetails.find((s) => s.caseName)?.caseName || null;

  const segmentDetails = segDetails.map((s) => ({
    ar: s.ar,
    role: s.role,
    summary: s.summary,
  }));

  const summaryText = segmentDetails.map((s) => `${s.ar}: ${s.summary}`).join(' | ');

  return {
    posLabel,
    wordType,
    nounOrVerbClass,
    verbForm,
    tenseOrMood,
    voice,
    personNumberGender,
    caseEnding,
    prefixes,
    suffixes,
    segmentDetails,
    summaryText,
  };
}
