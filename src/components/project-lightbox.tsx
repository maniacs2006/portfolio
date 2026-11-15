import { useState, useEffect, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import {
  X,
  FileText,
  Layers,
  Play,
  ExternalLink,
  Users,
  Clock,
  Calendar,
  ArrowUpRight,
} from 'lucide-react';
import { project } from '../data/projects';
import { extractdriveid } from '../utils/helpers';
import { buildFilmMeta, getProjectSlug } from '../utils/seo';
import FestivalLaurels from './festival-laurels';

export type LightboxTab = 'script' | 'storyboard' | 'video' | 'details';

interface ProjectLightboxProps {
  item: project;
  initialTab: LightboxTab;
  onClose: () => void;
}

export default function ProjectLightbox({ item, initialTab, onClose }: ProjectLightboxProps) {
  const scriptId = item.scriptpdfurl ? extractdriveid(item.scriptpdfurl) : null;
  const storyboardId = item.storyboardpdfurl ? extractdriveid(item.storyboardpdfurl) : null;
  const credits = useMemo(
    () =>
      Array.isArray(item.credits)
        ? item.credits.filter(
            (credit) =>
              Boolean(
                credit &&
                  typeof credit.role === 'string' &&
                  typeof credit.name === 'string' &&
                  (credit.role.trim().length > 0 || credit.name.trim().length > 0)
              )
          )
        : [],
    [item.credits]
  );
  const selections = Array.isArray(item.selections) ? item.selections : [];

  const availableTabs = useMemo(() => {
    const list: { id: LightboxTab; label: string; icon: typeof FileText }[] = [];
    if (scriptId) {
      list.push({ id: 'script', label: 'Script', icon: FileText });
    }
    if (storyboardId) {
      list.push({ id: 'storyboard', label: 'Storyboard', icon: Layers });
    }
    list.push({ id: 'video', label: 'Final Cut', icon: Play });
    list.push({
      id: 'details',
      label: credits.length > 0 ? `Cast & Crew (${credits.length})` : 'Cast & Crew',
      icon: Users,
    });
    return list;
  }, [scriptId, storyboardId, credits.length]);

  const resolvedInitialTab = useMemo<LightboxTab>(() => {
    return availableTabs.some((t) => t.id === initialTab) ? initialTab : 'video';
  }, [availableTabs, initialTab]);

  const [activeTab, setActiveTab] = useState<LightboxTab>(resolvedInitialTab);

  useEffect(() => {
    setActiveTab(resolvedInitialTab);
  }, [resolvedInitialTab, item.title]);

  const cycleTab = useCallback(
    (direction: 1 | -1) => {
      if (availableTabs.length <= 1) return;
      setActiveTab((current) => {
        const idx = availableTabs.findIndex((t) => t.id === current);
        const safeIdx = idx === -1 ? 0 : idx;
        const next = (safeIdx + direction + availableTabs.length) % availableTabs.length;
        return availableTabs[next].id;
      });
    },
    [availableTabs]
  );

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        cycleTab(1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        cycleTab(-1);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, cycleTab]);

  const shortTitle = item.title.split('|')[0].trim();
  const watchTime = item.duration || `${Math.max(4, Math.round(item.description.length / 8))} min`;

  const formattedDateAdded = (() => {
    const parsed = new Date(`${item.dateAdded}T00:00:00`);
    if (Number.isNaN(parsed.getTime())) return item.dateAdded;
    return parsed.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  })();

  const activeMedia = (() => {
    if (activeTab === 'script' && scriptId) {
      return {
        url: `https://drive.google.com/file/d/${scriptId}/preview`,
        externalUrl: item.scriptpdfurl || '',
        frameTitle: `${shortTitle} Script`,
        allow: 'autoplay',
      };
    }
    if (activeTab === 'storyboard' && storyboardId) {
      return {
        url: `https://drive.google.com/file/d/${storyboardId}/preview`,
        externalUrl: item.storyboardpdfurl || '',
        frameTitle: `${shortTitle} Storyboard`,
        allow: 'autoplay',
      };
    }
    return {
      url: `https://www.youtube.com/embed/${item.youtubevideoid}?autoplay=1`,
      externalUrl: `https://www.youtube.com/watch?v=${item.youtubevideoid}`,
      frameTitle: `${shortTitle} Final Cut`,
      allow: 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture',
    };
  })();

  const filmSlug = getProjectSlug(item);
  const seoMeta = useMemo(() => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    return buildFilmMeta(item, origin, `/films/${filmSlug}`);
  }, [item, filmSlug]);

  return (
    <>
      <Helmet>
        <title>{seoMeta.pageTitle}</title>
        <meta name="description" content={seoMeta.description} />
        <meta property="og:title" content={seoMeta.pageTitle} />
        <meta property="og:description" content={seoMeta.description} />
        <meta property="og:image" content={seoMeta.imageUrl} />
        <meta property="og:url" content={seoMeta.canonicalUrl} />
        <meta name="twitter:title" content={seoMeta.pageTitle} />
        <meta name="twitter:description" content={seoMeta.description} />
        <meta name="twitter:image" content={seoMeta.imageUrl} />
      </Helmet>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`${shortTitle} project detail modal`}
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
        className="fixed inset-0 z-50 flex items-center justify-center bg-[#0c0c0e]/92 backdrop-blur-sm p-3 md:p-8"
      >
      <div className="bg-[#151518] border border-ink-faint w-full max-w-6xl h-full max-h-[92vh] flex flex-col shadow-2xl overflow-hidden relative">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-ink-faint bg-[#151518]">
          <div className="flex items-center gap-3 min-w-0">
            <h3 className="font-mono text-xs uppercase tracking-[0.14em] text-ink truncate">
              {shortTitle}
            </h3>
            <span className="font-mono text-xs text-ink-dim hidden sm:inline tabular-nums" aria-hidden="true">
              · {item.year}
            </span>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto" role="tablist" aria-label="Project artifacts">
            {availableTabs.map((tab) => {
              const Icon = tab.icon;
              const isSelected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 font-mono text-[0.68rem] uppercase tracking-[0.1em] border transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                    isSelected
                      ? 'bg-ink text-bg border-ink'
                      : 'bg-transparent text-ink-dim border-ink-faint hover:text-ink hover:border-ink/40'
                  }`}
                >
                  <Icon size={12} aria-hidden="true" />
                  <span className="tabular-nums">{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              to={`/films/${filmSlug}`}
              onClick={onClose}
              className="hidden sm:inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] text-ink-dim border border-ink-faint hover:text-ink hover:border-ink transition-colors whitespace-nowrap shrink-0"
            >
              <span>Share Page</span>
              <ArrowUpRight size={11} aria-hidden="true" />
            </Link>
            {activeMedia.externalUrl && (
              <a
                href={activeMedia.externalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="hidden sm:inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] text-ink-dim border border-ink-faint hover:text-ink hover:border-ink transition-colors whitespace-nowrap shrink-0"
              >
                <span>Open Source</span>
                <ExternalLink size={11} aria-hidden="true" />
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close viewer (Escape)"
              title="Close (Esc)"
              className="inline-flex items-center justify-center min-w-[36px] min-h-[36px] text-ink-dim hover:text-ink border border-transparent hover:border-ink-faint transition-colors cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Festival Laurels SVG Gallery at Top of Project Detail Modal */}
        <FestivalLaurels
          selections={selections}
          year={item.year}
          projectTitle={shortTitle}
        />

        {activeTab === 'details' ? (
          <div className="flex-1 overflow-y-auto bg-[#0f0f12] p-6 md:p-10">
            <div className="max-w-4xl mx-auto space-y-10">
              {/* Film Header & Synopsis */}
              <div className="border-b border-ink-faint pb-8 space-y-4">
                <div className="flex flex-wrap items-center gap-3 font-mono text-xs text-ink-dim tabular-nums">
                  <span className="text-accent uppercase tracking-[0.14em]">
                    Release / {item.year}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1.5">
                    <Clock size={12} aria-hidden="true" />
                    <span>{watchTime}</span>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar size={12} aria-hidden="true" />
                    <span>Added {formattedDateAdded}</span>
                  </span>
                </div>

                <h2 className="font-display text-2xl md:text-4xl uppercase tracking-[-0.03em] text-ink text-balance">
                  {item.title}
                </h2>

                <p className="text-base text-ink/85 leading-relaxed max-w-2xl">
                  {item.description}
                </p>

                {item.directorNote && (
                  <div className="pt-3">
                    <span className="font-mono text-[0.65rem] uppercase tracking-[0.14em] text-accent block mb-1.5">
                      Director&apos;s Note
                    </span>
                    <p className="text-sm text-ink-dim leading-relaxed max-w-2xl">
                      {item.directorNote}
                    </p>
                  </div>
                )}
              </div>

              {/* Cast & Crew Credits */}
              <div className="space-y-5">
                <div className="flex items-baseline justify-between gap-4">
                  <h3 className="font-mono text-xs uppercase tracking-[0.16em] text-accent">
                    Cast &amp; Crew
                  </h3>
                  <span className="font-mono text-xs text-ink-dim tabular-nums">
                    {credits.length} {credits.length === 1 ? 'credit' : 'credits'}
                  </span>
                </div>

                {credits.length === 0 ? (
                  <p className="font-mono text-xs text-ink-dim py-6 border-y border-ink-faint">
                    No cast or crew credits listed for this project yet.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 border-t border-ink-faint">
                    {credits.map((credit, idx) => (
                      <div
                        key={`${credit.role}-${credit.name}-${idx}`}
                        className="py-4 sm:pr-6 border-b border-ink-faint flex items-baseline justify-between gap-4"
                      >
                        <div className="min-w-0">
                          <span className="font-mono text-[0.65rem] uppercase tracking-[0.14em] text-ink-dim block mb-1">
                            {String(idx + 1).padStart(2, '0')} · {credit.role}
                          </span>
                          <span className="font-sans text-sm md:text-base text-ink font-medium break-words">
                            {credit.name}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Project Links */}
              {(item.substackurl || item.scriptpdfurl || item.storyboardpdfurl) && (
                <div className="pt-2">
                  <h3 className="font-mono text-xs uppercase tracking-[0.16em] text-ink-dim mb-3">
                    Project Links
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveTab('video')}
                      className="min-h-[38px] px-4 py-2 font-mono text-xs uppercase tracking-[0.1em] bg-ink text-bg hover:bg-accent hover:text-ink transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Watch Final Cut
                    </button>
                    {item.substackurl && (
                      <a
                        href={item.substackurl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 min-h-[38px] px-4 py-2 font-mono text-xs uppercase tracking-[0.1em] border border-ink-faint text-ink hover:border-ink transition-colors whitespace-nowrap"
                      >
                        <span>Substack</span>
                        <ExternalLink size={11} aria-hidden="true" />
                      </a>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="flex-1 bg-black relative">
            <iframe
              key={`${item.youtubevideoid}-${activeTab}`}
              src={activeMedia.url}
              className="w-full h-full border-0 absolute inset-0"
              allow={activeMedia.allow}
              allowFullScreen
              title={activeMedia.frameTitle}
            />
          </div>
        )}

        <div className="px-4 py-2 border-t border-ink-faint bg-[#151518] flex flex-wrap items-center justify-between gap-2 text-[0.65rem] font-mono text-ink-dim">
          <div className="flex items-center gap-3">
            <span>
              {availableTabs.length > 1
                ? 'Use Left / Right arrows to switch views & credits'
                : 'Viewing final film sequence'}
            </span>
            {activeTab !== 'details' && (
              <>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => setActiveTab('details')}
                  className="text-ink hover:text-accent transition-colors cursor-pointer underline underline-offset-4 whitespace-nowrap tabular-nums"
                >
                  View Cast &amp; Crew{credits.length > 0 ? ` (${credits.length})` : ''}
                </button>
              </>
            )}
          </div>
          <span>Press ESC to close</span>
        </div>
      </div>
      </div>
    </>
  );
}
