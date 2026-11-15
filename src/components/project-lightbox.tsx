import { useState, useEffect, useCallback } from 'react';
import { X, FileText, Layers, Play, ExternalLink } from 'lucide-react';
import { project } from '../data/projects';
import { extractdriveid } from '../utils/helpers';

export type LightboxTab = 'script' | 'storyboard' | 'video';

interface ProjectLightboxProps {
  item: project;
  initialTab: LightboxTab;
  onClose: () => void;
}

const TABS: { id: LightboxTab; label: string; icon: typeof FileText }[] = [
  { id: 'script', label: 'Script', icon: FileText },
  { id: 'storyboard', label: 'Storyboard', icon: Layers },
  { id: 'video', label: 'Final Cut', icon: Play },
];

export default function ProjectLightbox({ item, initialTab, onClose }: ProjectLightboxProps) {
  const [activeTab, setActiveTab] = useState<LightboxTab>(initialTab);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab, item.title]);

  const cycleTab = useCallback((direction: 1 | -1) => {
    setActiveTab((current) => {
      const idx = TABS.findIndex((t) => t.id === current);
      const next = (idx + direction + TABS.length) % TABS.length;
      return TABS[next].id;
    });
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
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

  const scriptId = extractdriveid(item.scriptpdfurl);
  const storyboardId = extractdriveid(item.storyboardpdfurl);
  const shortTitle = item.title.split('|')[0].trim();

  const activeMedia = (() => {
    if (activeTab === 'script') {
      return {
        url: scriptId ? `https://drive.google.com/file/d/${scriptId}/preview` : null,
        externalUrl: item.scriptpdfurl,
        frameTitle: `${shortTitle} Script`,
        allow: 'autoplay',
      };
    }
    if (activeTab === 'storyboard') {
      return {
        url: storyboardId ? `https://drive.google.com/file/d/${storyboardId}/preview` : null,
        externalUrl: item.storyboardpdfurl,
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

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${shortTitle} media viewer`}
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
            {TABS.map((tab) => {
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
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <a
              href={activeMedia.externalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden sm:inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 font-mono text-[0.65rem] uppercase tracking-[0.1em] text-ink-dim border border-ink-faint hover:text-ink hover:border-ink transition-colors whitespace-nowrap shrink-0"
            >
              <span>Open Source</span>
              <ExternalLink size={11} aria-hidden="true" />
            </a>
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

        <div className="flex-1 bg-black relative">
          {activeMedia.url ? (
            <iframe
              key={`${item.youtubevideoid}-${activeTab}`}
              src={activeMedia.url}
              className="w-full h-full border-0 absolute inset-0"
              allow={activeMedia.allow}
              allowFullScreen
              title={activeMedia.frameTitle}
            />
          ) : (
            <div className="flex flex-col items-center justify-center h-full p-8 text-center gap-3">
              <p className="font-mono text-xs uppercase tracking-[0.14em] text-ink-dim">
                Document preview URL is unavailable for {activeTab}.
              </p>
              <a
                href={activeMedia.externalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-mono text-xs uppercase tracking-[0.12em] text-ink border border-ink px-4 py-2 hover:bg-ink hover:text-bg transition-colors"
              >
                Open Link Directly
              </a>
            </div>
          )}
        </div>

        <div className="px-4 py-2 border-t border-ink-faint bg-[#151518] flex items-center justify-between text-[0.65rem] font-mono text-ink-dim">
          <span>Use Left / Right arrows to switch artifacts</span>
          <span>Press ESC to close</span>
        </div>
      </div>
    </div>
  );
}
