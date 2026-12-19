import { useEffect } from 'react';
import { Award, Check, Download, Printer, X } from 'lucide-react';
import type { project } from '../data/projects';

interface PrintPreviewProps {
  isOpen: boolean;
  onClose: () => void;
  onDownloadHtml: () => void;
  pressKitState: 'idle' | 'packaging' | 'downloaded';
  name: string;
  role: string;
  email: string;
  portraitUrl: string;
  shortBio: string;
  fullBioParagraphs: string[];
  metrics: Array<{ label: string; value: string }>;
  laurels: Array<{
    selection: string;
    filmTitle: string;
    year: number;
    format: string;
    isDirectorsCut: boolean;
  }>;
  filmography: project[];
  gear: Array<{
    category: string;
    primary: string;
    details: string;
  }>;
  skills: Array<{
    index: string;
    discipline: string;
    summary: string;
    focus: string;
  }>;
}

export default function PressKitPrintPreview({
  isOpen,
  onClose,
  onDownloadHtml,
  pressKitState,
  name,
  role,
  email,
  portraitUrl,
  shortBio,
  fullBioParagraphs,
  metrics,
  laurels,
  filmography,
  gear,
  skills,
}: PrintPreviewProps) {
  useEffect(() => {
    if (!isOpen) return;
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

  if (!isOpen) return null;

  const generatedDate = new Date().toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

  const handlePrintClick = () => {
    try {
      window.print();
    } catch {
      // Sandboxed preview iframes may block native print dialog
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Printable Press Kit Preview"
      className="fixed inset-0 z-[70] overflow-y-auto bg-[#e8e8e5] text-[#111114] print:static print:inset-auto print:z-auto print:bg-white print:overflow-visible"
    >
      {/* Sticky Print Preview Toolbar */}
      <div className="sticky top-0 z-20 bg-[#111114] text-[#f0f0f2] border-b border-black/20 px-4 md:px-8 py-3 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="min-w-0">
          <p className="font-mono text-[0.65rem] uppercase tracking-[0.16em] text-[#ff3e00]">
            Print Preview · Electronic Press Kit
          </p>
          <p className="font-mono text-[0.6rem] text-neutral-400 mt-0.5 hidden sm:block">
            If your browser blocks direct printing inside this preview, use Download HTML and print from the saved file.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onDownloadHtml}
            disabled={pressKitState === 'packaging'}
            className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 py-1.5 font-mono text-[0.64rem] uppercase tracking-[0.1em] border border-neutral-600 text-white hover:border-[#ff3e00] hover:text-[#ff3e00] transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
          >
            {pressKitState === 'downloaded' ? (
              <Check size={12} aria-hidden="true" />
            ) : (
              <Download size={12} aria-hidden="true" />
            )}
            <span>
              {pressKitState === 'packaging'
                ? 'Packaging...'
                : pressKitState === 'downloaded'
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
            aria-label="Exit print preview (Escape)"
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
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#ff3e00] mb-1">
              Electronic Press Kit · One-Sheet
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-extrabold leading-[0.92] tracking-[-0.04em] uppercase text-[#111114]">
              {name}
            </h1>
          </div>
          <div className="sm:text-right font-mono text-[10px] uppercase tracking-[0.1em] text-neutral-600 leading-relaxed">
            <div>{role}</div>
            <div>{email}</div>
            <div>Generated {generatedDate}</div>
          </div>
        </header>

        {/* Bio + Headshot */}
        <section className="grid grid-cols-1 sm:grid-cols-12 gap-6 pb-6 border-b border-neutral-300">
          <div className="sm:col-span-8 space-y-3">
            {fullBioParagraphs.map((paragraph, idx) => (
              <p
                key={idx}
                className={`text-[13px] leading-relaxed ${
                  idx === 0 ? 'text-[#111114] font-medium' : 'text-neutral-700'
                }`}
              >
                {paragraph}
              </p>
            ))}
            <div className="mt-4 p-3.5 bg-neutral-50 border border-neutral-200 border-l-2 border-l-[#ff3e00]">
              <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-neutral-500 mb-1">
                Approved Short Program Bio
              </p>
              <p className="text-[11.5px] leading-relaxed text-[#111114]">
                {shortBio}
              </p>
            </div>
          </div>

          <figure className="sm:col-span-4 border border-neutral-300 bg-neutral-50 flex flex-col overflow-hidden">
            <img
              src={portraitUrl}
              alt={`Headshot portrait of ${name}`}
              className="w-full h-[250px] sm:h-full sm:min-h-[240px] object-cover object-center flex-1"
            />
            <figcaption className="px-2.5 py-2 border-t border-neutral-300 flex items-center justify-between font-mono text-[9px] uppercase tracking-[0.12em] text-neutral-600">
              <span>{name}</span>
              <span>Headshot</span>
            </figcaption>
          </figure>
        </section>

        {/* Summary Metrics */}
        <section className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-5 border-b border-neutral-300">
          {metrics.map((m) => (
            <div key={m.label}>
              <p className="font-mono text-[9px] uppercase tracking-[0.13em] text-neutral-500 mb-1">
                {m.label}
              </p>
              <p className="text-[15px] font-bold tracking-tight text-[#111114] tabular-nums">
                {m.value}
              </p>
            </div>
          ))}
        </section>

        {/* Selections & Laurels */}
        <section className="py-5 border-b border-neutral-300 print:break-inside-avoid">
          <p className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-[#ff3e00] mb-1">
            Recognition &amp; Releases
          </p>
          <h2 className="text-base font-extrabold uppercase tracking-tight mb-3 text-[#111114]">
            Selections, Laurels &amp; Editions
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {laurels.map((entry, idx) => (
              <div key={`${entry.filmTitle}-${entry.selection}-${idx}`} className="border border-neutral-300 p-3">
                <div className="flex items-center justify-between gap-2 mb-1.5 font-mono text-[9px] uppercase tracking-[0.1em] text-neutral-600">
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Award size={11} aria-hidden="true" />
                    <span>{entry.year}</span>
                  </span>
                  {entry.isDirectorsCut && (
                    <span className="text-[#ff3e00] font-bold">Director&apos;s Cut</span>
                  )}
                </div>
                <p className="text-xs font-bold uppercase text-[#111114] leading-snug">
                  {entry.selection}
                </p>
                <p className="font-mono text-[9px] text-neutral-600 mt-1">
                  {entry.filmTitle} · {entry.format}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Filmography Table */}
        <section className="py-5 border-b border-neutral-300 print:break-inside-avoid">
          <p className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-[#ff3e00] mb-1">
            Filmography
          </p>
          <h2 className="text-base font-extrabold uppercase tracking-tight mb-3 text-[#111114]">
            Selected Short Films
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#111114] font-mono text-[9px] uppercase tracking-[0.12em] text-neutral-600">
                  <th className="py-2 pr-3 text-left font-semibold">Title</th>
                  <th className="py-2 px-2 text-left font-semibold">Year</th>
                  <th className="py-2 px-2 text-left font-semibold">Runtime</th>
                  <th className="py-2 px-2 text-left font-semibold">Format</th>
                  <th className="py-2 pl-2 text-left font-semibold">Edition</th>
                </tr>
              </thead>
              <tbody>
                {filmography.map((film) => {
                  const shortTitle = film.title.split('|')[0].trim();
                  const format =
                    [film.filmFormat, film.aspectRatio].filter(Boolean).join(' · ') || 'Digital';
                  return (
                    <tr key={film.id || film.youtubevideoid} className="border-b border-neutral-200">
                      <td className="py-2 pr-3 font-bold text-[#111114]">{shortTitle}</td>
                      <td className="py-2 px-2 font-mono tabular-nums">{film.year}</td>
                      <td className="py-2 px-2 font-mono tabular-nums">
                        {film.duration || 'Short Film'}
                      </td>
                      <td className="py-2 px-2">{format}</td>
                      <td
                        className={`py-2 pl-2 font-mono text-[10px] uppercase ${
                          film.isDirectorsCut ? 'text-[#ff3e00] font-bold' : 'text-neutral-700'
                        }`}
                      >
                        {film.isDirectorsCut ? "Director's Cut" : 'Original Cut'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Camera & Production Kit */}
        <section className="py-5 border-b border-neutral-300 print:break-inside-avoid">
          <p className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-[#ff3e00] mb-1">
            Technical Profile
          </p>
          <h2 className="text-base font-extrabold uppercase tracking-tight mb-3 text-[#111114]">
            Camera &amp; Production Kit
          </h2>
          <div className="border border-neutral-300 divide-y divide-neutral-200">
            {gear.map((item) => (
              <div
                key={item.category}
                className="grid grid-cols-1 sm:grid-cols-[160px_1fr_1fr] gap-1 sm:gap-4 px-3 py-2.5 items-baseline"
              >
                <span className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[#ff3e00]">
                  {item.category}
                </span>
                <span className="text-[11.5px] font-semibold text-[#111114]">
                  {item.primary}
                </span>
                <span className="font-mono text-[9.5px] text-neutral-600">
                  {item.details}
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* Skills & Expertise */}
        <section className="py-5 print:break-inside-avoid">
          <p className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-[#ff3e00] mb-1">
            Capabilities
          </p>
          <h2 className="text-base font-extrabold uppercase tracking-tight mb-3 text-[#111114]">
            Skills &amp; Filmmaking Expertise
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {skills.map((skill) => (
              <div
                key={skill.index}
                className="border border-neutral-300 p-3 flex flex-col justify-between gap-2"
              >
                <div>
                  <p className="text-xs font-bold uppercase border-b border-neutral-200 pb-1.5 mb-1.5 text-[#111114]">
                    {skill.index}. {skill.discipline}
                  </p>
                  <p className="text-[10.5px] text-neutral-700 leading-relaxed">
                    {skill.summary}
                  </p>
                </div>
                <p className="font-mono text-[8.5px] text-neutral-600 pt-1.5 border-t border-neutral-200">
                  {skill.focus}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Footer */}
        <footer className="mt-4 pt-3 border-t border-neutral-300 flex flex-wrap items-center justify-between gap-2 font-mono text-[9.5px] uppercase tracking-[0.1em] text-neutral-600">
          <span>Inquiries: {email}</span>
          <span>YouTube · Substack · Letterboxd · Instagram</span>
        </footer>
      </div>
    </div>
  );
}
