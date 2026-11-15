import { useState, useRef, useEffect } from 'react';
import { extractdriveid } from '../utils/helpers';
import { project } from '../data/projects';
import { Clock, FileText, Layers, Maximize2, Eye } from 'lucide-react';
import ProjectLightbox, { LightboxTab } from './project-lightbox';

export default function Projectcard({ data }: { data: project }) {
  const [lightboxTab, setLightboxTab] = useState<LightboxTab | null>(null);
  const [inlineLoaded, setInlineLoaded] = useState<{ script: boolean; storyboard: boolean }>({
    script: false,
    storyboard: false,
  });
  const sectionRef = useRef<HTMLElement>(null);
  const [isVisible, setIsVisible] = useState(false);
  const [thumbError, setThumbError] = useState(false);

  useEffect(() => {
    setThumbError(false);
    setInlineLoaded({ script: false, storyboard: false });
  }, [data.youtubevideoid, data.title]);

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setIsVisible(true);
          if (sectionRef.current) {
            observer.unobserve(sectionRef.current);
          }
        }
      },
      {
        root: null,
        rootMargin: '0px',
        threshold: 0.05,
      }
    );

    if (sectionRef.current) {
      observer.observe(sectionRef.current);
    }

    return () => {
      if (sectionRef.current) {
        observer.unobserve(sectionRef.current);
      }
    };
  }, []);

  const scriptid = extractdriveid(data.scriptpdfurl);
  const storyboardid = extractdriveid(data.storyboardpdfurl);

  const calcProgress = () => {
    const len = data.description.length;
    return Math.min(100, Math.max(15, Math.floor((len / 120) * 100)));
  };
  const progressPercent = calcProgress();
  const radius = 6;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (progressPercent / 100) * circumference;

  const formattedDateAdded = (() => {
    const parsed = new Date(`${data.dateAdded}T00:00:00`);
    if (Number.isNaN(parsed.getTime())) return data.dateAdded;
    return parsed.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  })();

  const watchTime = data.duration || `${Math.max(4, Math.round(data.description.length / 8))} min`;
  const shortTitle = data.title.split('|')[0].trim();

  return (
    <>
      <section
        ref={sectionRef}
        id={data.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}
        className={`min-h-[85vh] snap-start flex flex-col justify-center py-14 md:py-16 border-b border-ink-faint transition-all duration-700 ease-out ${
          isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8'
        }`}
      >
        <div className="w-full transition-transform duration-500 ease-out hover:scale-[1.01]">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between mb-8 gap-6">
            <div className="flex-1 min-w-0 pr-0 lg:pr-8">
              <div className="flex flex-wrap items-center gap-3 mb-4">
                <span className="font-mono text-[0.9rem] text-accent tabular-nums">Release / {data.year}</span>
                <span className="font-mono text-xs text-ink-dim" aria-hidden="true">·</span>
                <span className="font-mono text-xs text-ink-dim tabular-nums">Added {formattedDateAdded}</span>
                <span className="font-mono text-xs text-ink-dim" aria-hidden="true">·</span>
                <span
                  className="font-mono text-xs text-ink-dim tabular-nums inline-flex items-center gap-1.5"
                  title="Estimated Watch Time"
                >
                  <Clock size={12} className="text-ink-dim shrink-0" aria-hidden="true" />
                  <span>Watch Time ~{watchTime}</span>
                </span>
                <div className="relative flex items-center justify-center" title="Project Scope Indicator">
                  <svg width="20" height="20" className="transform -rotate-90">
                    <circle
                      cx="10"
                      cy="10"
                      r={radius}
                      fill="transparent"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      className="text-ink-faint"
                    />
                    <circle
                      cx="10"
                      cy="10"
                      r={radius}
                      fill="transparent"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      className="text-accent transition-all duration-1000 ease-out"
                      strokeDasharray={circumference}
                      strokeDashoffset={isVisible ? strokeDashoffset : circumference}
                    />
                  </svg>
                  <span className="absolute text-[0.45rem] font-mono text-ink-dim opacity-70">
                    {progressPercent}
                  </span>
                </div>
              </div>

              <h2
                className="font-display text-[clamp(1.5rem,3.5vw,3.5rem)] leading-[0.92] tracking-[-0.04em] mb-4 group cursor-pointer break-words text-balance"
                style={{ position: 'relative', display: 'inline-block' }}
                onClick={() => setLightboxTab('video')}
              >
                <span className="relative z-10 transition-colors duration-300 group-hover:text-transparent group-hover:bg-clip-text group-hover:bg-gradient-to-r group-hover:from-accent group-hover:to-ink">
                  {data.title.split('|').map((part, index) =>
                    index === 0 ? (
                      <span key={index} className="uppercase">
                        {part}
                      </span>
                    ) : (
                      <span key={index} className="lowercase">
                        |{part}
                      </span>
                    )
                  )}
                </span>
              </h2>

              <p className="max-w-[580px] text-[1.05rem] text-ink-dim leading-relaxed">
                {data.description}
              </p>

              {data.directorNote && (
                <p className="max-w-[580px] text-sm text-ink/75 leading-relaxed mt-3">
                  <span className="font-mono text-[0.68rem] uppercase tracking-[0.14em] text-ink-dim mr-2">
                    Director&apos;s Note ·
                  </span>
                  {data.directorNote}
                </p>
              )}
            </div>

            <div className="pb-1 shrink-0 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setLightboxTab('video')}
                className="min-h-[42px] font-mono bg-ink text-bg border border-ink py-2.5 px-5 text-[0.7rem] uppercase tracking-[0.1em] hover:bg-accent hover:border-accent hover:text-ink transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Watch Final Cut
              </button>
              <a
                href={data.substackurl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[42px] inline-flex items-center font-mono text-ink border border-ink-faint py-2.5 px-5 text-[0.7rem] uppercase tracking-[0.1em] hover:border-ink transition-colors whitespace-nowrap shrink-0"
              >
                Project Substack
              </a>
            </div>
          </div>

          {/* Unboxed Production Credits & Festival Selections */}
          {(data.credits?.length || data.selections?.length) && (
            <div className="mb-8 py-4 border-y border-ink-faint/80 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs font-mono">
              {data.credits && data.credits.length > 0 && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-ink-dim">
                  {data.credits.map((credit, idx) => (
                    <span key={`${credit.role}-${idx}`} className="inline-flex items-center gap-1.5">
                      <span className="text-ink-dim/70">{credit.role}:</span>
                      <span className="text-ink/90">{credit.name}</span>
                      {idx < data.credits!.length - 1 && (
                        <span className="ml-2.5 text-ink-faint" aria-hidden="true">
                          /
                        </span>
                      )}
                    </span>
                  ))}
                </div>
              )}

              {data.selections && data.selections.length > 0 && (
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-accent/90 md:text-right">
                  {data.selections.map((sel, idx) => (
                    <span key={sel} className="inline-flex items-center gap-2">
                      <span>{sel}</span>
                      {idx < data.selections!.length - 1 && (
                        <span className="text-ink-dim" aria-hidden="true">
                          ·
                        </span>
                      )}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 3-Panel Media Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 h-auto lg:h-[430px]">
            {/* 01 Script Panel (Fast Cover Facade + On-Demand Inline Drive Preview) */}
            <div className="bg-[#151518] border border-ink-faint flex flex-col relative transition-all duration-300 ease-out hover:scale-[1.02] hover:border-ink/30 z-10 hover:z-20 h-[310px] lg:h-auto">
              <div className="p-3 flex justify-between items-center border-b border-ink-faint gap-2">
                <span className="font-mono text-[0.65rem] uppercase tracking-[0.14em] text-ink-dim whitespace-nowrap">
                  01. Script Document
                </span>
                <button
                  type="button"
                  onClick={() => setLightboxTab('script')}
                  className="font-mono text-[0.6rem] uppercase tracking-[0.12em] text-ink-dim hover:text-ink inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Maximize2 size={11} aria-hidden="true" />
                  <span>Expand</span>
                </button>
              </div>

              <div className="flex-1 relative overflow-hidden">
                {inlineLoaded.script && scriptid ? (
                  <>
                    <div
                      className="absolute inset-0 z-20 cursor-pointer"
                      onClick={() => setLightboxTab('script')}
                      title="Open Script in Full Viewer"
                    />
                    <iframe
                      src={`https://drive.google.com/file/d/${scriptid}/preview`}
                      className="w-full h-full border-0 absolute inset-0 z-10"
                      allow="autoplay"
                      title={`${data.title} script`}
                      loading="lazy"
                    />
                  </>
                ) : (
                  <div className="h-full flex flex-col justify-between p-6 bg-gradient-to-b from-[#18181c] to-[#121215]">
                    <div className="flex items-start justify-between gap-4">
                      <FileText size={22} className="text-accent shrink-0" aria-hidden="true" />
                      <span className="font-mono text-[0.6rem] uppercase tracking-[0.15em] text-ink-dim tabular-nums">
                        PDF · {data.year}
                      </span>
                    </div>

                    <div className="my-auto py-4">
                      <p className="font-display text-lg uppercase tracking-tight text-ink mb-2">
                        {shortTitle}
                      </p>
                      <p className="font-mono text-xs text-ink-dim leading-relaxed">
                        Shooting screenplay & scene beats available in the document viewer.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-ink-faint">
                      <button
                        type="button"
                        onClick={() => setLightboxTab('script')}
                        className="min-h-[38px] px-3.5 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] bg-ink text-bg hover:bg-accent hover:text-ink transition-colors cursor-pointer whitespace-nowrap"
                      >
                        Open Viewer
                      </button>
                      {scriptid && (
                        <button
                          type="button"
                          onClick={() => setInlineLoaded((prev) => ({ ...prev, script: true }))}
                          className="min-h-[38px] px-3.5 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] text-ink-dim border border-ink-faint hover:text-ink hover:border-ink transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <Eye size={12} aria-hidden="true" />
                          <span>Preview Inline</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* 02 Storyboard Panel (Fast Cover Facade + On-Demand Inline Drive Preview) */}
            <div className="bg-[#151518] border border-ink-faint flex flex-col relative transition-all duration-300 ease-out hover:scale-[1.02] hover:border-ink/30 z-10 hover:z-20 h-[310px] lg:h-auto">
              <div className="p-3 flex justify-between items-center border-b border-ink-faint gap-2">
                <span className="font-mono text-[0.65rem] uppercase tracking-[0.14em] text-ink-dim whitespace-nowrap">
                  02. Storyboard Frames
                </span>
                <button
                  type="button"
                  onClick={() => setLightboxTab('storyboard')}
                  className="font-mono text-[0.6rem] uppercase tracking-[0.12em] text-ink-dim hover:text-ink inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Maximize2 size={11} aria-hidden="true" />
                  <span>Expand</span>
                </button>
              </div>

              <div className="flex-1 relative overflow-hidden">
                {inlineLoaded.storyboard && storyboardid ? (
                  <>
                    <div
                      className="absolute inset-0 z-20 cursor-pointer"
                      onClick={() => setLightboxTab('storyboard')}
                      title="Open Storyboard in Full Viewer"
                    />
                    <iframe
                      src={`https://drive.google.com/file/d/${storyboardid}/preview`}
                      className="w-full h-full border-0 absolute inset-0 z-10"
                      allow="autoplay"
                      title={`${data.title} storyboard`}
                      loading="lazy"
                    />
                  </>
                ) : (
                  <div className="h-full flex flex-col justify-between p-6 bg-gradient-to-b from-[#18181c] to-[#121215]">
                    <div className="flex items-start justify-between gap-4">
                      <Layers size={22} className="text-accent shrink-0" aria-hidden="true" />
                      <span className="font-mono text-[0.6rem] uppercase tracking-[0.15em] text-ink-dim tabular-nums">
                        Boards · {data.year}
                      </span>
                    </div>

                    <div className="my-auto py-4">
                      <p className="font-display text-lg uppercase tracking-tight text-ink mb-2">
                        Visual Breakdown
                      </p>
                      <p className="font-mono text-xs text-ink-dim leading-relaxed">
                        Frame compositions, camera blocking diagrams, and shot continuity boards.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-ink-faint">
                      <button
                        type="button"
                        onClick={() => setLightboxTab('storyboard')}
                        className="min-h-[38px] px-3.5 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] bg-ink text-bg hover:bg-accent hover:text-ink transition-colors cursor-pointer whitespace-nowrap"
                      >
                        Open Viewer
                      </button>
                      {storyboardid && (
                        <button
                          type="button"
                          onClick={() => setInlineLoaded((prev) => ({ ...prev, storyboard: true }))}
                          className="min-h-[38px] px-3.5 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] text-ink-dim border border-ink-faint hover:text-ink hover:border-ink transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <Eye size={12} aria-hidden="true" />
                          <span>Preview Inline</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* 03 Motion Sequence Panel (YouTube Thumbnail) */}
            <div className="bg-[#151518] border border-ink-faint flex flex-col relative transition-all duration-300 ease-out hover:scale-[1.02] hover:border-ink/30 z-10 hover:z-20 h-[310px] lg:h-auto">
              <div className="p-3 flex justify-between items-center border-b border-ink-faint gap-2">
                <span className="font-mono text-[0.65rem] uppercase tracking-[0.14em] text-ink-dim whitespace-nowrap">
                  03. Motion Sequence
                </span>
                <span className="font-mono text-[0.6rem] uppercase tracking-[0.12em] text-ink-dim tabular-nums whitespace-nowrap">
                  Est. {watchTime}
                </span>
              </div>
              <div
                className="flex-1 relative overflow-hidden cursor-pointer group"
                onClick={() => setLightboxTab('video')}
              >
                {!thumbError ? (
                  <img
                    src={`https://img.youtube.com/vi/${data.youtubevideoid}/maxresdefault.jpg`}
                    referrerPolicy="no-referrer"
                    decoding="async"
                    loading="lazy"
                    onError={(e) => {
                      const target = e.target as HTMLImageElement;
                      if (target.src.includes('maxresdefault.jpg')) {
                        target.src = `https://img.youtube.com/vi/${data.youtubevideoid}/hqdefault.jpg`;
                      } else {
                        setThumbError(true);
                      }
                    }}
                    className="w-full h-full object-cover opacity-60 transition-opacity duration-300 group-hover:opacity-40"
                    alt={`${data.title} video thumbnail`}
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-br from-[#1d1d22] to-[#111114] flex items-end p-4">
                    <span className="font-mono text-[0.65rem] uppercase tracking-[0.15em] text-ink-dim">
                      {data.title}
                    </span>
                  </div>
                )}
                <div className="absolute inset-0 flex items-center justify-center">
                  <div className="w-[60px] h-[60px] border border-ink-dim rounded-full flex items-center justify-center bg-black/30 backdrop-blur-[4px] transition-transform duration-300 group-hover:scale-110">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="var(--color-ink)">
                      <path d="M5 3l14 9-14 9V3z"></path>
                    </svg>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {lightboxTab && (
        <ProjectLightbox
          item={data}
          initialTab={lightboxTab}
          onClose={() => setLightboxTab(null)}
        />
      )}
    </>
  );
}
