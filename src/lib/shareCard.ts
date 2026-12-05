export interface ShareCardOptions {
  arabicText: string;
  translationText?: string;
  surahName: string;
  verseRef: string;
  isRtl: boolean;
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';

  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export async function generateVerseShareCardPng(opts: ShareCardOptions): Promise<Blob | null> {
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const padX = 110;
  const maxWidth = canvas.width - padX * 2;

  ctx.font = '600 44px "Amiri Quran", "Noto Naskh Arabic", serif';
  const arLines = wrapText(ctx, opts.arabicText, maxWidth);

  ctx.font = '400 24px "Noto Naskh Arabic", "Plus Jakarta Sans", sans-serif';
  const trLines = opts.translationText ? wrapText(ctx, opts.translationText, maxWidth) : [];

  const totalHeight = Math.max(660, 260 + arLines.length * 76 + trLines.length * 40 + 140);
  canvas.height = totalHeight;

  // Warm parchment background
  const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
  grad.addColorStop(0, '#fbf8f1');
  grad.addColorStop(1, '#f1e9d8');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle double Mushaf border
  ctx.strokeStyle = '#9a6e1e';
  ctx.lineWidth = 2;
  ctx.strokeRect(36, 36, canvas.width - 72, canvas.height - 72);
  ctx.strokeStyle = 'rgba(20, 83, 45, 0.25)';
  ctx.lineWidth = 1;
  ctx.strokeRect(48, 48, canvas.width - 96, canvas.height - 96);

  // Header reference
  ctx.fillStyle = '#14532d';
  ctx.font = '600 24px "Noto Naskh Arabic", "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${opts.surahName}  ·  ${opts.verseRef}`, canvas.width / 2, 112);

  // Divider line
  ctx.strokeStyle = 'rgba(154, 110, 30, 0.35)';
  ctx.beginPath();
  ctx.moveTo(canvas.width / 2 - 140, 136);
  ctx.lineTo(canvas.width / 2 + 140, 136);
  ctx.stroke();

  // Arabic Ayah
  ctx.fillStyle = '#1a1815';
  ctx.font = '500 44px "Amiri Quran", "Noto Naskh Arabic", serif';
  ctx.direction = 'rtl';
  let y = 215;
  for (const line of arLines) {
    ctx.fillText(line, canvas.width / 2, y);
    y += 76;
  }

  // Translation / Tafsir
  if (trLines.length > 0) {
    y += 22;
    ctx.fillStyle = '#4e463b';
    ctx.font = '400 24px "Noto Naskh Arabic", "Plus Jakarta Sans", sans-serif';
    ctx.direction = opts.isRtl ? 'rtl' : 'ltr';
    for (const line of trLines) {
      ctx.fillText(line, canvas.width / 2, y);
      y += 40;
    }
  }

  // Footer
  ctx.fillStyle = '#7c6f5b';
  ctx.font = '500 18px "Noto Naskh Arabic", "Plus Jakarta Sans", sans-serif';
  ctx.direction = opts.isRtl ? 'rtl' : 'ltr';
  ctx.fillText(
    opts.isRtl ? 'البيان في علوم القرآن' : 'Al-Bayan Quran  ·  البيان في علوم القرآن',
    canvas.width / 2,
    canvas.height - 74,
  );

  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), 'image/png'));
}

export interface WordShareCardOptions {
  arabicWord: string;
  subtitle?: string;
  simpleMeaning: string;
  contextualMeaning?: string;
  tafsirSummary?: string;
  surahName: string;
  verseRef: string;
  isRtl: boolean;
}

export async function generateWordShareCardPng(opts: WordShareCardOptions): Promise<Blob | null> {
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const padX = 110;
  const maxWidth = canvas.width - padX * 2;
  const isRtl = opts.isRtl;

  const blocks: Array<{label: string; lines: string[]}> = [];

  ctx.font = '400 25px "Noto Naskh Arabic", "Plus Jakarta Sans", sans-serif';
  if (opts.simpleMeaning.trim()) {
    blocks.push({
      label: isRtl ? 'المعنى المبسّط' : 'Simple Meaning',
      lines: wrapText(ctx, opts.simpleMeaning.trim(), maxWidth),
    });
  }
  if (opts.contextualMeaning && opts.contextualMeaning.trim() && opts.contextualMeaning.trim() !== opts.simpleMeaning.trim()) {
    blocks.push({
      label: isRtl ? 'المعنى في هذه الآية' : 'Meaning in This Verse',
      lines: wrapText(ctx, opts.contextualMeaning.trim(), maxWidth),
    });
  }
  if (opts.tafsirSummary && opts.tafsirSummary.trim()) {
    blocks.push({
      label: isRtl ? 'خلاصة التفسير الموثق' : 'Tafsir Summary',
      lines: wrapText(ctx, opts.tafsirSummary.trim(), maxWidth),
    });
  }

  let bodyHeight = 0;
  for (const b of blocks) {
    bodyHeight += 38 + b.lines.length * 40 + 26;
  }

  const wordSectionHeight = opts.subtitle ? 290 : 250;
  const totalHeight = Math.max(700, wordSectionHeight + bodyHeight + 130);
  canvas.height = totalHeight;

  // Warm parchment background matching Mushaf verse cards
  const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
  grad.addColorStop(0, '#fbf8f1');
  grad.addColorStop(1, '#f1e9d8');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle double Mushaf border
  ctx.strokeStyle = '#9a6e1e';
  ctx.lineWidth = 2;
  ctx.strokeRect(36, 36, canvas.width - 72, canvas.height - 72);
  ctx.strokeStyle = 'rgba(20, 83, 45, 0.25)';
  ctx.lineWidth = 1;
  ctx.strokeRect(48, 48, canvas.width - 96, canvas.height - 96);

  // Header reference
  ctx.fillStyle = '#14532d';
  ctx.font = '600 24px "Noto Naskh Arabic", "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.direction = isRtl ? 'rtl' : 'ltr';
  ctx.fillText(`${opts.surahName}  ·  ${opts.verseRef}`, canvas.width / 2, 102);

  // Hero single Quranic word
  ctx.fillStyle = '#14532d';
  ctx.font = '600 84px "Amiri Quran", "Noto Naskh Arabic", serif';
  ctx.direction = 'rtl';
  ctx.fillText(opts.arabicWord, canvas.width / 2, 204);

  let y = 248;
  if (opts.subtitle) {
    ctx.fillStyle = '#7c6f5b';
    ctx.font = '500 22px "Noto Naskh Arabic", "Plus Jakarta Sans", sans-serif';
    ctx.direction = isRtl ? 'rtl' : 'ltr';
    ctx.fillText(opts.subtitle, canvas.width / 2, y);
    y += 30;
  }

  // Gold divider line
  ctx.strokeStyle = 'rgba(154, 110, 30, 0.38)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(canvas.width / 2 - 180, y);
  ctx.lineTo(canvas.width / 2 + 180, y);
  ctx.stroke();

  y += 46;
  ctx.textAlign = isRtl ? 'right' : 'left';
  ctx.direction = isRtl ? 'rtl' : 'ltr';
  const anchorX = isRtl ? canvas.width - padX : padX;

  for (const block of blocks) {
    ctx.fillStyle = '#14532d';
    ctx.font = '700 22px "Noto Naskh Arabic", "Plus Jakarta Sans", sans-serif';
    ctx.fillText(block.label, anchorX, y);
    y += 36;

    ctx.fillStyle = '#2a241d';
    ctx.font = '400 25px "Noto Naskh Arabic", "Plus Jakarta Sans", sans-serif';
    for (const line of block.lines) {
      ctx.fillText(line, anchorX, y);
      y += 40;
    }
    y += 22;
  }

  // Footer
  ctx.fillStyle = '#7c6f5b';
  ctx.textAlign = 'center';
  ctx.font = '500 18px "Noto Naskh Arabic", "Plus Jakarta Sans", sans-serif';
  ctx.direction = isRtl ? 'rtl' : 'ltr';
  ctx.fillText(
    isRtl ? 'البيان في علوم القرآن' : 'Al-Bayan Quran  ·  البيان في علوم القرآن',
    canvas.width / 2,
    canvas.height - 68,
  );

  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), 'image/png'));
}
