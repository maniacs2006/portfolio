import { useEffect, useRef } from 'react';
import { X, Compass, Search, Play, HelpCircle } from 'lucide-react';

interface ShortcutRow {
  keys: string[];
  separator?: 'slash' | 'plus';
  description: string;
}

interface ShortcutGroup {
  id: string;
  title: string;
  icon: typeof Compass;
  items: ShortcutRow[];
}

const SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    id: 'navigation',
    title: '01. Navigation',
    icon: Compass,
    items: [
      { keys: ['↑', '↓'], separator: 'slash', description: 'Step through films in the archive' },
      { keys: ['←', '→'], separator: 'slash', description: 'Select previous or next film card' },
      { keys: ['Enter'], description: 'Open selected film in viewer' },
      { keys: ['?'], description: 'Open or close Keyboard Shortcuts' },
      { keys: ['Esc'], description: 'Close active overlay or clear selection' },
    ],
  },
  {
    id: 'search',
    title: '02. Search & Discovery',
    icon: Search,
    items: [
      { keys: ['S', '/'], separator: 'slash', description: 'Open global archive search' },
      { keys: ['⌘', 'K'], separator: 'plus', description: 'Toggle quick search (Ctrl+K on Win/Linux)' },
      { keys: ['↑', '↓'], separator: 'slash', description: 'Move across matching film results' },
      { keys: ['Enter'], description: 'Jump directly to highlighted result' },
      { keys: ['Esc'], description: 'Dismiss search dialog' },
    ],
  },
  {
    id: 'playback',
    title: '03. Playback & Viewer Controls',
    icon: Play,
    items: [
      { keys: ['Space', 'K'], separator: 'slash', description: 'Play or pause Final Cut video' },
      { keys: ['M'], description: 'Mute or unmute video audio' },
      { keys: ['←', '→'], separator: 'slash', description: 'Switch Script, Storyboard, Film & Credits tabs' },
      { keys: ['A'], description: 'Toggle automatic video playback' },
      { keys: ['L'], description: 'Toggle Ambient Lighting canvas glow' },
      { keys: ['T'], description: 'Toggle Theater Mode (hide extra strips)' },
      { keys: ['C'], description: "Toggle Director's Cut audio commentary" },
    ],
  },
];

interface KeyboardShortcutsDialogProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function KeyboardShortcutsDialog({
  isOpen,
  onClose,
}: KeyboardShortcutsDialogProps) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    const prevActive = document.activeElement as HTMLElement | null;
    const focusTimer = window.setTimeout(() => {
      closeButtonRef.current?.focus();
    }, 10);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown, true);
      if (prevActive && typeof prevActive.focus === 'function') {
        prevActive.focus();
      }
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-dialog-title"
      data-shortcuts-dialog="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-[#0c0c0e]/88 backdrop-blur-sm p-4 md:p-8"
    >
      <div className="bg-[#151518] border border-ink-faint w-full max-w-3xl max-h-[88vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Dialog Header */}
        <div className="px-5 py-4 border-b border-ink-faint flex items-center justify-between gap-4 bg-[#121215]">
          <div className="flex items-center gap-2.5 min-w-0">
            <HelpCircle size={15} className="text-accent shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h2
                id="shortcuts-dialog-title"
                className="font-display text-sm sm:text-base uppercase tracking-[0.06em] text-ink"
              >
                Keyboard Shortcuts
              </h2>
              <p className="font-mono text-[0.62rem] uppercase tracking-[0.12em] text-ink-dim">
                Navigation, Search &amp; Cinema Playback Controls
              </p>
            </div>
          </div>

          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close Keyboard Shortcuts dialog"
            className="inline-flex items-center justify-center min-w-[36px] min-h-[36px] border border-ink-faint text-ink-dim hover:text-ink hover:border-ink transition-colors cursor-pointer shrink-0"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        {/* Categorized Shortcuts Grid */}
        <div className="overflow-y-auto p-5 md:p-6 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {SHORTCUT_GROUPS.map((group, groupIdx) => {
              const GroupIcon = group.icon;
              const isFullWidth = groupIdx === 2;
              return (
                <section
                  key={group.id}
                  aria-label={group.title}
                  className={`border border-ink-faint bg-[#111114] ${
                    isFullWidth ? 'md:col-span-2' : ''
                  }`}
                >
                  <div className="px-4 py-2.5 border-b border-ink-faint bg-[#0c0c0e]/70 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 font-mono text-[0.68rem] uppercase tracking-[0.14em] text-accent">
                      <GroupIcon size={12} aria-hidden="true" />
                      <span>{group.title}</span>
                    </span>
                    <span className="font-mono text-[0.58rem] uppercase tracking-[0.12em] text-ink-dim tabular-nums">
                      {group.items.length} keys
                    </span>
                  </div>

                  <ul
                    className={`divide-y divide-ink-faint/70 ${
                      isFullWidth ? 'md:grid md:grid-cols-2 md:divide-y-0 md:gap-x-6 md:px-4' : 'px-4'
                    }`}
                  >
                    {group.items.map((item) => (
                      <li
                        key={item.description}
                        className={`py-2.5 flex items-center justify-between gap-4 font-mono text-[0.68rem] ${
                          isFullWidth ? 'px-4 md:px-0 border-b border-ink-faint/60 last:border-b-0' : ''
                        }`}
                      >
                        <span className="text-ink/85 leading-snug">{item.description}</span>
                        <span className="inline-flex items-center gap-1 shrink-0">
                          {item.keys.map((keyLabel, idx) => (
                            <span key={`${keyLabel}-${idx}`} className="inline-flex items-center gap-1">
                              {idx > 0 && (
                                <span
                                  className="text-ink-dim/60 text-[0.6rem]"
                                  aria-hidden="true"
                                >
                                  {item.separator === 'plus' ? '+' : '/'}
                                </span>
                              )}
                              <kbd className="min-w-[24px] px-1.5 py-0.5 text-center bg-[#0c0c0e] border border-ink-faint text-ink text-[0.62rem] tracking-[0.06em]">
                                {keyLabel}
                              </kbd>
                            </span>
                          ))}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        </div>

        {/* Dialog Footer */}
        <div className="px-5 py-3 border-t border-ink-faint bg-[#121215] flex flex-wrap items-center justify-between gap-3 font-mono text-[0.62rem] uppercase tracking-[0.12em] text-ink-dim">
          <span>Playback keys apply while the Final Cut viewer is active</span>
          <div className="flex items-center gap-2 shrink-0">
            <span>Press</span>
            <kbd className="px-1.5 py-0.5 bg-[#0c0c0e] border border-ink-faint text-ink">?</kbd>
            <span>or</span>
            <kbd className="px-1.5 py-0.5 bg-[#0c0c0e] border border-ink-faint text-ink">Esc</kbd>
            <span>to toggle</span>
          </div>
        </div>
      </div>
    </div>
  );
}
