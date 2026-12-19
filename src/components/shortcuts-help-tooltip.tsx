import { useState } from 'react';
import { HelpCircle } from 'lucide-react';

interface ShortcutEntry {
  keys: string[];
  description: string;
}

const COMPACT_SHORTCUTS: ShortcutEntry[] = [
  { keys: ['S', '/'], description: 'Open archive search' },
  { keys: ['⌘K'], description: 'Toggle quick search' },
  { keys: ['↑', '↓'], description: 'Navigate film archive' },
  { keys: ['←', '→'], description: 'Switch viewer tabs' },
  { keys: ['?'], description: 'All shortcuts dialog' },
  { keys: ['Esc'], description: 'Close modal or search' },
];

interface ShortcutsHelpTooltipProps {
  onOpenDialog: () => void;
}

export default function ShortcutsHelpTooltip({ onOpenDialog }: ShortcutsHelpTooltipProps) {
  const [hovered, setHovered] = useState(false);

  return (
    <div
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className="relative"
    >
      {/* Hover Preview Tooltip */}
      <div
        id="keyboard-shortcuts-tooltip"
        role="tooltip"
        aria-hidden={!hovered}
        className={`hidden sm:block absolute bottom-full right-0 mb-2.5 w-72 bg-[#151518] border border-ink-faint shadow-2xl transition-all duration-150 ease-out origin-bottom-right pointer-events-none ${
          hovered ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-1.5'
        }`}
      >
        <div className="px-3.5 py-2 border-b border-ink-faint flex items-center justify-between gap-2 bg-[#121215]">
          <span className="font-mono text-[0.6rem] uppercase tracking-[0.15em] text-accent">
            Quick Keys
          </span>
          <span className="font-mono text-[0.56rem] uppercase tracking-[0.12em] text-ink-dim">
            Click or press ? for all
          </span>
        </div>

        <ul className="divide-y divide-ink-faint/70 px-3.5 py-1">
          {COMPACT_SHORTCUTS.map((item) => (
            <li
              key={item.description}
              className="py-1.5 flex items-center justify-between gap-3 font-mono text-[0.64rem]"
            >
              <span className="text-ink-dim">{item.description}</span>
              <span className="inline-flex items-center gap-1 shrink-0">
                {item.keys.map((keyLabel, idx) => (
                  <span key={keyLabel} className="inline-flex items-center gap-1">
                    {idx > 0 && (
                      <span className="text-ink-dim/50 text-[0.55rem]" aria-hidden="true">
                        /
                      </span>
                    )}
                    <kbd className="min-w-[20px] px-1.5 py-0.5 text-center bg-[#0c0c0e] border border-ink-faint text-ink text-[0.6rem] tracking-[0.06em]">
                      {keyLabel}
                    </kbd>
                  </span>
                ))}
              </span>
            </li>
          ))}
        </ul>
      </div>

      {/* Corner Help Icon Button */}
      <button
        type="button"
        onClick={onOpenDialog}
        onFocus={() => setHovered(true)}
        onBlur={() => setHovered(false)}
        aria-describedby="keyboard-shortcuts-tooltip"
        aria-label="Open keyboard shortcuts dialog (Press ?)"
        title="Keyboard Shortcuts (?)"
        className={`inline-flex items-center gap-2 min-h-[38px] px-3 py-2 bg-[#151518] border font-mono text-[0.65rem] uppercase tracking-[0.12em] shadow-lg transition-colors cursor-pointer whitespace-nowrap focus:outline-none focus:border-ink ${
          hovered
            ? 'border-accent/70 text-ink'
            : 'border-ink-faint text-ink-dim hover:text-ink hover:border-ink'
        }`}
      >
        <HelpCircle size={14} className={hovered ? 'text-accent' : 'text-ink-dim'} aria-hidden="true" />
        <span>Help</span>
        <span className="border-l border-ink-faint pl-2 text-ink-dim/80" aria-hidden="true">
          ?
        </span>
      </button>
    </div>
  );
}
