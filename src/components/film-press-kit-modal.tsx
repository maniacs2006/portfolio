import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Award, Check, Download, Printer, Scissors, X } from 'lucide-react';
import type { project, projectCredit } from '../data/projects';
import { getProjectSlug } from '../utils/seo';
import type { FilmMetricsRecord } from '../utils/film-metrics';

interface FilmPressKitModalProps {
  isOpen: boolean;
  film: project;
  credits: projectCredit[];
  shareUrl: string;
  watchTime: string;
  formattedDateAdded: string;
  metrics?: FilmMetricsRecord | null;
  onClose: () => void;
  onDownloaded?: () => void;
}

const CONTACT_EMAIL = 'hussainahmad1408@gmail.com';
const DIRECTOR_NAME = 'Hussain Ahmad';

function escapeHtml(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildSafeUrl(raw: string): string {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return '';
}

function buildFilmOneSheetHtml(params: {
  shortTitle: string;
  subtitle: string;
  film: project;
  credits: projectCredit[];
  selections: string[];
  shareUrl: string;
  watchTime: string;
  formattedDateAdded: string;
  generatedDate: string;
  stillUrl: string;
  qrDataUrl: string;
}): string {
  const {
    shortTitle,
    subtitle,
    film,
    credits,
    selections,
    shareUrl,
    watchTime,
    formattedDateAdded,
    generatedDate,
    stillUrl,
    qrDataUrl,
  } = params;

  const safeTitle = escapeHtml(shortTitle);
  const safeSubtitle = subtitle ? `<p class="subtitle">${escapeHtml(subtitle)}</p>` : '';
  const safeDirectorNote = film.directorNote?.trim()
    ? `
      <section class="block">
        <p class="eyebrow">Commentary</p>
        <h2>Director&rsquo;s Note</h2>
        <div class="callout">${escapeHtml(film.directorNote.trim()).replace(/\n/g, '<br />')}</div>
      </section>
    `
    : '';

  const selectionsHtml =
    selections.length > 0
      ? `
      <section class="block">
        <p class="eyebrow">Recognition</p>
        <h2>Festival Selections &amp; Highlights</h2>
        <div class="laurel-grid">
          ${selections
            .map(
              (sel) => `
              <div class="laurel-card">
                <div class="laurel-year">${escapeHtml(String(film.year))}</div>
                <div class="laurel-title">${escapeHtml(sel)}</div>
              </div>
            `
            )
            .join('')}
        </div>
      </section>
    `
      : '';

  const creditsRows =
    credits.length > 0
      ? credits
          .map(
            (credit, idx) => `
            <tr>
              <td class="num">${String(idx + 1).padStart(2, '0')}</td>
              <td class="role">${escapeHtml(credit.role)}</td>
              <td class="name">${escapeHtml(credit.name)}</td>
            </tr>
          `
          )
          .join('')
      : `<tr><td colspan="3" class="empty">No credits listed yet.</td></tr>`;

  const companionLinks = [
    { label: 'Watch Film', url: buildSafeUrl(`https://www.youtube.com/watch?v=${film.youtubevideoid}`) },
    { label: 'Portfolio Page', url: buildSafeUrl(shareUrl) },
    { label: 'Screenplay', url: buildSafeUrl(film.scriptpdfurl || '') },
    { label: 'Storyboard', url: buildSafeUrl(film.storyboardpdfurl || '') },
  ].filter((item) => Boolean(item.url));

  const formatLabel = film.filmFormat?.trim() || 'Digital';
  const ratioLabel = film.aspectRatio?.trim() || '16:9';
  const editionLabel = film.isDirectorsCut ? "Director's Cut" : 'Original Cut';
  const safeStillUrl = buildSafeUrl(stillUrl);
  const safeShareUrl = buildSafeUrl(shareUrl) || shareUrl;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${safeTitle} — Film Press Kit One-Sheet</title>
  <style>
    @page { margin: 14mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, Helvetica, Arial, sans-serif;
      background: #e8e8e5;
      color: #111114;
      line-height: 1.5;
      padding: 24px;
    }
    .sheet {
      max-width: 820px;
      margin: 0 auto;
      background: #ffffff;
      border: 1px solid #d4d4d0;
      padding: 40px 44px;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: 20px;
      padding-bottom: 18px;
      border-bottom: 2px solid #111114;
      margin-bottom: 24px;
    }
    .eyebrow {
      margin: 0 0 4px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 9.5px;
      letter-spacing: 0.16em;
      text-transform: uppercase;
      color: #ff3e00;
    }
    h1 {
      margin: 0;
      font-size: 34px;
      font-weight: 800;
      line-height: 0.96;
      letter-spacing: -0.03em;
      text-transform: uppercase;
    }
    .subtitle {
      margin: 6px 0 0;
      font-size: 12px;
      color: #555;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      text-transform: uppercase;
      letter-spacing: 0.08em;
    }
    .meta-right {
      text-align: right;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 10px;
      text-transform: uppercase;
      letter-spacing: 0.1em;
      color: #555;
      line-height: 1.65;
      white-space: nowrap;
    }
    .edition {
      display: inline-block;
      margin-top: 6px;
      padding: 2px 7px;
      border: 1px solid #ff3e00;
      color: #ff3e00;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 9px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.12em;
    }
    .hero-still {
      width: 100%;
      aspect-ratio: 16 / 9;
      object-fit: cover;
      display: block;
      border: 1px solid #d4d4d0;
      background: #111114;
      margin-bottom: 18px;
    }
    .specs {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 14px;
      padding: 14px 0;
      border-top: 1px solid #d4d4d0;
      border-bottom: 1px solid #d4d4d0;
      margin-bottom: 22px;
    }
    .spec-label {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 9px;
      text-transform: uppercase;
      letter-spacing: 0.12em;
      color: #666;
      margin-bottom: 3px;
    }
    .spec-val {
      font-size: 13px;
      font-weight: 700;
      color: #111114;
    }
    .block {
      padding-bottom: 20px;
      margin-bottom: 20px;
      border-bottom: 1px solid #d4d4d0;
      break-inside: avoid;
    }
    h2 {
      margin: 0 0 10px;
      font-size: 15px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: -0.01em;
    }
    .synopsis {
      margin: 0;
      font-size: 13px;
      color: #222;
      white-space: pre-line;
    }
    .callout {
      padding: 12px 14px;
      background: #f7f7f5;
      border: 1px solid #e0e0dc;
      border-left: 3px solid #ff3e00;
      font-size: 12.5px;
      color: #222;
    }
    .laurel-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 10px;
    }
    .laurel-card {
      border: 1px solid #d4d4d0;
      padding: 10px 12px;
    }
    .laurel-year {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 9px;
      color: #ff3e00;
      margin-bottom: 4px;
    }
    .laurel-title {
      font-size: 11.5px;
      font-weight: 700;
      text-transform: uppercase;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 12px;
    }
    th {
      text-align: left;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 9px;
      text-transform: uppercase;
      letter-spacing: 0.12em;
      color: #666;
      padding: 7px 6px;
      border-bottom: 1px solid #111114;
    }
    td {
      padding: 7px 6px;
      border-bottom: 1px solid #e5e5e0;
    }
    td.num {
      width: 44px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 10px;
      color: #666;
    }
    td.role {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 10px;
      text-transform: uppercase;
      color: #444;
    }
    td.name {
      font-weight: 600;
    }
    td.empty {
      color: #666;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 11px;
    }
    .share-strip {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 20px;
      break-inside: avoid;
    }
    .links-list {
      margin: 8px 0 0;
      padding: 0;
      list-style: none;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 10px;
    }
    .links-list li {
      margin-bottom: 4px;
    }
    .links-list a {
      color: #111114;
      text-decoration: underline;
    }
    .qr-box {
      border: 1px solid #d4d4d0;
      padding: 6px;
      text-align: center;
      background: #fff;
      flex-shrink: 0;
    }
    .qr-box img {
      display: block;
      width: 104px;
      height: 104px;
    }
    .qr-caption {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 8px;
      text-transform: uppercase;
      letter-spacing: 0.1em;
      color: #666;
      margin-top: 4px;
    }
    .footer {
      margin-top: 22px;
      padding-top: 12px;
      border-top: 1px solid #d4d4d0;
      display: flex;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 9.5px;
      text-transform: uppercase;
      letter-spacing: 0.1em;
      color: #666;
    }
    @media print {
      body { background: #fff; padding: 0; }
      .sheet { border: 0; padding: 0; max-width: none; }
    }
    @media (max-width: 640px) {
      .header { flex-direction: column; align-items: flex-start; }
      .meta-right { text-align: left; }
      .specs { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .laurel-grid { grid-template-columns: 1fr; }
      .share-strip { flex-direction: column; align-items: flex-start; }
    }
  </style>
</head>
<body>
  <article class="sheet">
    <header class="header">
      <div>
        <p class="eyebrow">Electronic Press Kit &middot; Film One-Sheet</p>
        <h1>${safeTitle}</h1>
        ${safeSubtitle}
        ${film.isDirectorsCut ? '<span class="edition">Director&rsquo;s Cut</span>' : ''}
      </div>
      <div class="meta-right">
        <div>Directed by ${escapeHtml(DIRECTOR_NAME)}</div>
        <div>${escapeHtml(CONTACT_EMAIL)}</div>
        <div>Generated ${escapeHtml(generatedDate)}</div>
      </div>
    </header>

    ${safeStillUrl ? `<img class="hero-still" src="${escapeHtml(safeStillUrl)}" alt="${safeTitle} still" />` : ''}

    <div class="specs">
      <div>
        <div class="spec-label">Release Year</div>
        <div class="spec-val">${escapeHtml(String(film.year))}</div>
      </div>
      <div>
        <div class="spec-label">Runtime</div>
        <div class="spec-val">~${escapeHtml(watchTime)}</div>
      </div>
      <div>
        <div class="spec-label">Format</div>
        <div class="spec-val">${escapeHtml(formatLabel)} &middot; ${escapeHtml(ratioLabel)}</div>
      </div>
      <div>
        <div class="spec-label">Edition</div>
        <div class="spec-val">${escapeHtml(editionLabel)}</div>
      </div>
    </div>

    <section class="block">
      <p class="eyebrow">Logline &amp; Story</p>
      <h2>Synopsis</h2>
      <p class="synopsis">${escapeHtml(film.description || 'Short film directed by Hussain Ahmad.')}</p>
    </section>

    ${safeDirectorNote}
    ${selectionsHtml}

    <section class="block">
      <p class="eyebrow">Production Roster</p>
      <h2>Cast &amp; Crew</h2>
      <table>
        <thead>
          <tr>
            <th>No.</th>
            <th>Role</th>
            <th>Name</th>
          </tr>
        </thead>
        <tbody>
          ${creditsRows}
        </tbody>
      </table>
    </section>

    <section class="share-strip">
      <div>
        <p class="eyebrow">Press &amp; Exhibition Access</p>
        <p style="margin:0;font-size:11px;color:#444;">Canonical link: <a href="${escapeHtml(safeShareUrl)}" style="color:#111114;">${escapeHtml(safeShareUrl)}</a></p>
        <p style="margin:4px 0 0;font-size:10px;color:#666;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;">Added ${escapeHtml(formattedDateAdded)}</p>
        <ul class="links-list">
          ${companionLinks.map((item) => `<li>${escapeHtml(item.label)}: <a href="${escapeHtml(item.url)}">${escapeHtml(item.url)}</a></li>`).join('')}
        </ul>
      </div>
      ${
        qrDataUrl
          ? `
        <div class="qr-box">
          <img src="${qrDataUrl}" alt="QR code for ${safeTitle}" />
          <div class="qr-caption">Scan to Watch</div>
        </div>
      `
          : ''
      }
    </section>

    <footer class="footer">
      <span>Inquiries: ${escapeHtml(CONTACT_EMAIL)}</span>
      <span>${escapeHtml(DIRECTOR_NAME)} &middot; Filmmaker Portfolio</span>
    </footer>
  </article>
</body>
</html>`;
}

export default function FilmPressKitModal({
  isOpen,
  film,
  credits,
  shareUrl,
  watchTime,
  formattedDateAdded,
  metrics,
  onClose,
  onDownloaded,
}: FilmPressKitModalProps) {
  const qrCanvasRef = useRef<HTMLCanvasElement>(null);
  const [downloadState, setDownloadState] = useState<'idle' | 'packaging' | 'downloaded'>('idle');
  const [stillSrc, setStillSrc] = useState<string>(
    `https://img.youtube.com/vi/${film.youtubevideoid}/maxresdefault.jpg`
  );
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  useEffect(() => {
    setStillSrc(`https://img.youtube.com/vi/${film.youtubevideoid}/maxresdefault.jpg`);
  }, [film.youtubevideoid]);

  useEffect(() => {
    if (!isOpen) return;
    setDownloadState('idle');
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen || !shareUrl) return;
    let cancelled = false;

    if (qrCanvasRef.current) {
      QRCode.toCanvas(
        qrCanvasRef.current,
        shareUrl,
        {
          width: 112,
          margin: 1,
          errorCorrectionLevel: 'M',
          color: {
            dark: '#111114',
            light: '#ffffff',
          },
        },
        () => undefined
      );
    }

    QRCode.toDataURL(shareUrl, {
      width: 240,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#111114', light: '#ffffff' },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, shareUrl]);

  if (!isOpen) return null;

  const titleParts = film.title.split('|');
  const shortTitle = titleParts[0].trim();
  const subtitle = titleParts.slice(1).join(' | ').trim();
  const selections = Array.isArray(film.selections) ? film.selections : [];
  const generatedDate = new Date().toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
  const formatLabel = [film.filmFormat, film.aspectRatio].filter(Boolean).join(' · ') || 'Digital · 16:9';

  const handlePrintClick = () => {
    try {
      window.print();
    } catch {
      // Sandboxed iframes may block native print dialog
    }
  };

  const handleDownloadHtml = () => {
    setDownloadState('packaging');
    try {
      const html = buildFilmOneSheetHtml({
        shortTitle,
        subtitle,
        film,
        credits,
        selections,
        shareUrl,
        watchTime,
        formattedDateAdded,
        generatedDate,
        stillUrl: stillSrc,
        qrDataUrl,
      });
      const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = `${getProjectSlug(film)}-press-kit.html`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
      setDownloadState('downloaded');
      onDownloaded?.();
      window.setTimeout(() => setDownloadState('idle'), 2400);
    } catch {
      setDownloadState('idle');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${shortTitle} Printable One-Sheet Press Kit`}
      className="fixed inset-0 z-[70] overflow-y-auto bg-[#e8e8e5] text-[#111114] print:static print:inset-auto print:z-auto print:bg-white print:overflow-visible"
    >
      {/* Sticky Toolbar */}
      <div className="sticky top-0 z-20 bg-[#111114] text-[#f0f0f2] border-b border-black/20 px-4 md:px-8 py-3 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="min-w-0">
          <p className="font-mono text-[0.65rem] uppercase tracking-[0.16em] text-[#ff3e00]">
            Film One-Sheet · Electronic Press Kit
          </p>
          <p className="font-mono text-[0.6rem] text-neutral-400 mt-0.5 hidden sm:block">
            Print directly or download a self-contained HTML one-sheet with embedded QR code.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleDownloadHtml}
            disabled={downloadState === 'packaging'}
            className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 py-1.5 font-mono text-[0.64rem] uppercase tracking-[0.1em] border border-neutral-600 text-white hover:border-[#ff3e00] hover:text-[#ff3e00] transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
          >
            {downloadState === 'downloaded' ? (
              <Check size={12} aria-hidden="true" />
            ) : (
              <Download size={12} aria-hidden="true" />
            )}
            <span>
              {downloadState === 'packaging'
                ? 'Packaging...'
                : downloadState === 'downloaded'
                  ? 'Downloaded'
                  : 'Download HTML'}
            </span>
          </button>

          <button
            type="button"
            onClick={handlePrintClick}
            className="inline-flex items-center gap-1.5 min-h-[36px] px-4 py-1.5 font-mono text-[0.64rem] uppercase tracking-[0.1em] bg-[#ff3e00] text-white border border-[#ff3e00] hover:bg-[#e03700] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Printer size={12} aria-hidden="true" />
            <span>Print / Save PDF</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Exit film press kit preview (Escape)"
            className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 font-mono text-[0.64rem] uppercase tracking-[0.1em] border border-neutral-600 text-neutral-300 hover:text-white hover:border-white transition-colors cursor-pointer whitespace-nowrap"
          >
            <X size={13} aria-hidden="true" />
            <span>Exit</span>
          </button>
        </div>
      </div>

      {/* Printable One-Sheet Paper Container */}
      <div className="max-w-[850px] mx-auto my-6 md:my-10 bg-white border border-neutral-300 shadow-xl px-6 py-8 sm:px-10 sm:py-10 print:my-0 print:max-w-none print:border-0 print:shadow-none print:p-0">
        {/* Header */}
        <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b-2 border-[#111114] mb-6">
          <div className="min-w-0">
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#ff3e00] mb-1">
              Electronic Press Kit · Film One-Sheet
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-extrabold leading-[0.94] tracking-[-0.04em] uppercase text-[#111114] break-words">
              {shortTitle}
            </h1>
            {subtitle && (
              <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-neutral-600 mt-1.5">
                {subtitle}
              </p>
            )}
            {film.isDirectorsCut && (
              <span className="mt-2 inline-flex items-center gap-1 px-2 py-0.5 border border-[#ff3e00] text-[#ff3e00] font-mono text-[9px] font-bold uppercase tracking-[0.12em]">
                <Scissors size={10} aria-hidden="true" />
                <span>Director&apos;s Cut</span>
              </span>
            )}
          </div>
          <div className="sm:text-right font-mono text-[10px] uppercase tracking-[0.1em] text-neutral-600 leading-relaxed shrink-0">
            <div>Directed by {DIRECTOR_NAME}</div>
            <div>{CONTACT_EMAIL}</div>
            <div>Generated {generatedDate}</div>
          </div>
        </header>

        {/* Film Still */}
        <figure className="mb-5 border border-neutral-300 bg-[#111114] overflow-hidden">
          <img
            src={stillSrc}
            alt={`${shortTitle} production still`}
            referrerPolicy="no-referrer"
            onError={() => {
              if (stillSrc.includes('maxresdefault.jpg')) {
                setStillSrc(`https://img.youtube.com/vi/${film.youtubevideoid}/hqdefault.jpg`);
              }
            }}
            className="w-full aspect-video object-cover block"
          />
          <figcaption className="px-3 py-1.5 bg-neutral-50 border-t border-neutral-300 flex items-center justify-between font-mono text-[9px] uppercase tracking-[0.12em] text-neutral-600">
            <span>{shortTitle}</span>
            <span>Official Still · {film.year}</span>
          </figcaption>
        </figure>

        {/* Spec Grid */}
        <section className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-4 border-y border-neutral-300 mb-6">
          <div>
            <p className="font-mono text-[9px] uppercase tracking-[0.13em] text-neutral-500 mb-1">
              Release Year
            </p>
            <p className="text-[14px] font-bold text-[#111114] tabular-nums">{film.year}</p>
          </div>
          <div>
            <p className="font-mono text-[9px] uppercase tracking-[0.13em] text-neutral-500 mb-1">
              Runtime
            </p>
            <p className="text-[14px] font-bold text-[#111114] tabular-nums">~{watchTime}</p>
          </div>
          <div>
            <p className="font-mono text-[9px] uppercase tracking-[0.13em] text-neutral-500 mb-1">
              Format
            </p>
            <p className="text-[14px] font-bold text-[#111114]">{formatLabel}</p>
          </div>
          <div>
            <p className="font-mono text-[9px] uppercase tracking-[0.13em] text-neutral-500 mb-1">
              Edition
            </p>
            <p className={`text-[14px] font-bold ${film.isDirectorsCut ? 'text-[#ff3e00]' : 'text-[#111114]'}`}>
              {film.isDirectorsCut ? "Director's Cut" : 'Original Cut'}
            </p>
          </div>
        </section>

        {/* Synopsis & Director's Note */}
        <section className="pb-6 mb-6 border-b border-neutral-300 space-y-4 print:break-inside-avoid">
          <div>
            <p className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-[#ff3e00] mb-1">
              Logline &amp; Story
            </p>
            <h2 className="text-base font-extrabold uppercase tracking-tight mb-2 text-[#111114]">
              Synopsis
            </h2>
            <p className="text-[13px] leading-relaxed text-[#222] whitespace-pre-line">
              {film.description}
            </p>
          </div>

          {film.directorNote?.trim() && (
            <div className="p-4 bg-neutral-50 border border-neutral-200 border-l-2 border-l-[#ff3e00]">
              <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-neutral-500 mb-1">
                Director&apos;s Note
              </p>
              <p className="text-[12px] leading-relaxed text-[#111114] whitespace-pre-line">
                {film.directorNote}
              </p>
            </div>
          )}
        </section>

        {/* Festival Selections */}
        {selections.length > 0 && (
          <section className="pb-6 mb-6 border-b border-neutral-300 print:break-inside-avoid">
            <p className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-[#ff3e00] mb-1">
              Recognition
            </p>
            <h2 className="text-base font-extrabold uppercase tracking-tight mb-3 text-[#111114]">
              Festival Selections &amp; Highlights
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {selections.map((sel, idx) => (
                <div key={`${sel}-${idx}`} className="border border-neutral-300 p-3">
                  <div className="inline-flex items-center gap-1 font-mono text-[9px] uppercase tracking-[0.1em] text-[#ff3e00] mb-1 tabular-nums">
                    <Award size={11} aria-hidden="true" />
                    <span>{film.year}</span>
                  </div>
                  <p className="text-xs font-bold uppercase text-[#111114] leading-snug">{sel}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Cast & Crew Table */}
        <section className="pb-6 mb-6 border-b border-neutral-300 print:break-inside-avoid">
          <p className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-[#ff3e00] mb-1">
            Production Roster
          </p>
          <h2 className="text-base font-extrabold uppercase tracking-tight mb-3 text-[#111114]">
            Cast &amp; Crew
          </h2>
          {credits.length === 0 ? (
            <p className="font-mono text-xs text-neutral-600">No cast or crew credits listed yet.</p>
          ) : (
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#111114] font-mono text-[9px] uppercase tracking-[0.12em] text-neutral-600">
                  <th className="py-2 pr-3 text-left font-semibold w-12">No.</th>
                  <th className="py-2 px-2 text-left font-semibold">Role</th>
                  <th className="py-2 pl-2 text-left font-semibold">Name</th>
                </tr>
              </thead>
              <tbody>
                {credits.map((credit, idx) => (
                  <tr key={`${credit.role}-${credit.name}-${idx}`} className="border-b border-neutral-200">
                    <td className="py-2 pr-3 font-mono text-[10px] text-neutral-500 tabular-nums">
                      {String(idx + 1).padStart(2, '0')}
                    </td>
                    <td className="py-2 px-2 font-mono text-[10px] uppercase tracking-[0.06em] text-neutral-700">
                      {credit.role}
                    </td>
                    <td className="py-2 pl-2 font-semibold text-[#111114]">{credit.name}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        {/* Share Link + QR Code */}
        <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-5 print:break-inside-avoid">
          <div className="space-y-1.5 min-w-0">
            <p className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-[#ff3e00]">
              Press &amp; Exhibition Access
            </p>
            <p className="text-xs text-[#111114] font-medium break-all">
              {shareUrl}
            </p>
            <p className="font-mono text-[9.5px] text-neutral-600 tabular-nums">
              Added {formattedDateAdded} · Direct YouTube ID: {film.youtubevideoid}
            </p>
            {metrics && (metrics.views > 0 || metrics.pressKitOpens > 0 || metrics.pressKitDownloads > 0) && (
              <p className="font-mono text-[9px] uppercase tracking-[0.1em] text-neutral-500 pt-1 tabular-nums print:hidden">
                Portfolio Activity: {metrics.views} views · {metrics.pressKitOpens} press kit views ·{' '}
                {metrics.pressKitDownloads} downloads
              </p>
            )}
          </div>

          <div className="border border-neutral-300 bg-white p-2 text-center shrink-0 self-start">
            <canvas
              ref={qrCanvasRef}
              width={112}
              height={112}
              aria-label={`QR code linking to ${shortTitle}`}
              className="block w-[104px] h-[104px]"
            />
            <p className="font-mono text-[8px] uppercase tracking-[0.12em] text-neutral-600 mt-1">
              Scan to Watch
            </p>
          </div>
        </section>

        {/* Footer */}
        <footer className="mt-6 pt-3 border-t border-neutral-300 flex flex-wrap items-center justify-between gap-2 font-mono text-[9.5px] uppercase tracking-[0.1em] text-neutral-600">
          <span>Inquiries: {CONTACT_EMAIL}</span>
          <span>{DIRECTOR_NAME} · Filmmaker Portfolio</span>
        </footer>
      </div>
    </div>
  );
}
