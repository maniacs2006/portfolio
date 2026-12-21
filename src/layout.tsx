import { ReactNode, useState, UIEvent, useEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import Newsletter from './components/newsletter';
import GlobalSearchModal from './components/global-search-modal';
import ShortcutsHelpTooltip from './components/shortcuts-help-tooltip';
import KeyboardShortcutsDialog from './components/keyboard-shortcuts-dialog';
import {
  ArrowUp,
  Search,
  HelpCircle,
  Film,
  Aperture,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { hasOpenModal, isEditableTarget } from './utils/keyboard';
import { useWatchlist } from './context/watchlist-context';
import {
  playArchiveClick,
  readUiSoundEnabled,
  subscribeUiSoundChange,
  writeUiSoundEnabled,
} from './utils/sound';

type FilmGrainLevel = 'off' | 'normal' | 'high';

const FILM_GRAIN_STORAGE_KEY = 'portfolio:film-grain';

const GRAIN_OPTIONS: ReadonlyArray<{
  value: FilmGrainLevel;
  label: string;
  title: string;
  opacityClass: string;
}> = [
  { value: 'off', label: 'Off', title: 'Disable film grain overlay', opacityClass: 'opacity-0' },
  {
    value: 'normal',
    label: 'Low',
    title: 'Standard subtle film grain',
    opacityClass: 'opacity-[0.045]',
  },
  {
    value: 'high',
    label: 'High',
    title: 'Increased analog film grain intensity',
    opacityClass: 'opacity-[0.13]',
  },
];

function readFilmGrainPreference(): FilmGrainLevel {
  if (typeof window === 'undefined') return 'normal';
  try {
    const stored = window.localStorage.getItem(FILM_GRAIN_STORAGE_KEY);
    if (stored === 'off' || stored === 'normal' || stored === 'high') {
      return stored;
    }
  } catch {
    // Ignore storage access restrictions
  }
  return 'normal';
}

type CinemaGradeLevel = 'off' | 'soft' | 'cine';

const CINEMA_GRADE_STORAGE_KEY = 'portfolio:cinema-grade';

const GRADE_OPTIONS: ReadonlyArray<{
  value: CinemaGradeLevel;
  label: string;
  title: string;
}> = [
  { value: 'off', label: 'Off', title: 'Disable theatrical vignette and color grade' },
  {
    value: 'soft',
    label: 'Vign.',
    title: 'Subtle optical edge vignette',
  },
  {
    value: 'cine',
    label: 'Cine',
    title: 'Theatrical vignette with subtle warm-teal film color grade',
  },
];

function readCinemaGradePreference(): CinemaGradeLevel {
  if (typeof window === 'undefined') return 'off';
  try {
    const stored = window.localStorage.getItem(CINEMA_GRADE_STORAGE_KEY);
    if (stored === 'off' || stored === 'soft' || stored === 'cine') {
      return stored;
    }
  } catch {
    // Ignore storage access restrictions
  }
  return 'off';
}

export default function Layout({ children }: { children: ReactNode }) {
  const location = useLocation();
  const isActive = (path: string) => location.pathname === path;
  const watchlist = useWatchlist();
  const [scrollProgress, setScrollProgress] = useState(0);
  const mainRef = useRef<HTMLElement>(null);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const [isGlitchingNav, setIsGlitchingNav] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [lookOpen, setLookOpen] = useState(false);
  const [grainLevel, setGrainLevel] = useState<FilmGrainLevel>(() => readFilmGrainPreference());
  const [gradeLevel, setGradeLevel] = useState<CinemaGradeLevel>(() => readCinemaGradePreference());
  const [uiSoundEnabled, setUiSoundEnabled] = useState<boolean>(() => readUiSoundEnabled());
  const lookContainerRef = useRef<HTMLDivElement>(null);
  const lookButtonRef = useRef<HTMLButtonElement>(null);
  const prevPathRef = useRef(location.pathname);

  useEffect(() => {
    return subscribeUiSoundChange((enabled) => {
      setUiSoundEnabled(enabled);
    });
  }, []);

  const handleToggleGlobalSound = () => {
    const next = !uiSoundEnabled;
    setUiSoundEnabled(next);
    writeUiSoundEnabled(next);
    if (next) {
      playArchiveClick('tab', true);
    }
  };

  const hasEnhancedLook = grainLevel === 'high' || gradeLevel !== 'off';

  const handleGrainChange = (next: FilmGrainLevel) => {
    setGrainLevel(next);
    try {
      window.localStorage.setItem(FILM_GRAIN_STORAGE_KEY, next);
    } catch {
      // Ignore storage write restrictions
    }
  };

  const handleGradeChange = (next: CinemaGradeLevel) => {
    setGradeLevel(next);
    try {
      window.localStorage.setItem(CINEMA_GRADE_STORAGE_KEY, next);
    } catch {
      // Ignore storage write restrictions
    }
  };

  const activeGrainOption =
    GRAIN_OPTIONS.find((option) => option.value === grainLevel) ?? GRAIN_OPTIONS[1];

  useEffect(() => {
    setLookOpen(false);
    if (mainRef.current && !location.hash) {
      mainRef.current.scrollTo(0, 0);
    }

    let hashTimer: number | undefined;
    if (location.hash) {
      const targetId = location.hash.slice(1);
      hashTimer = window.setTimeout(() => {
        const el = document.getElementById(targetId);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }, 120);
    }

    let glitchTimer: number | undefined;
    if (prevPathRef.current !== location.pathname) {
      prevPathRef.current = location.pathname;
      setIsGlitchingNav(true);
      glitchTimer = window.setTimeout(() => setIsGlitchingNav(false), 260);
    }

    return () => {
      if (hashTimer) window.clearTimeout(hashTimer);
      if (glitchTimer) window.clearTimeout(glitchTimer);
    };
  }, [location.pathname, location.hash]);

  useEffect(() => {
    if (!lookOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        lookContainerRef.current?.contains(target) ||
        lookButtonRef.current?.contains(target)
      ) {
        return;
      }
      setLookOpen(false);
    };
    window.addEventListener('mousedown', handlePointerDown);
    return () => window.removeEventListener('mousedown', handlePointerDown);
  }, [lookOpen]);

  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      const lowerKey = e.key.toLowerCase();
      const isCmdOrCtrlK = (e.metaKey || e.ctrlKey) && lowerKey === 'k';

      if (isCmdOrCtrlK) {
        if (!searchOpen && hasOpenModal()) return;
        e.preventDefault();
        setSearchOpen((prev) => !prev);
        return;
      }

      if (e.key === 'Escape') {
        if (lookOpen) {
          e.preventDefault();
          setLookOpen(false);
          return;
        }
        if (shortcutsOpen) {
          e.preventDefault();
          setShortcutsOpen(false);
          return;
        }
        if (searchOpen) {
          e.preventDefault();
          setSearchOpen(false);
          return;
        }
        window.dispatchEvent(new CustomEvent('portfolio:escape'));
        if (document.activeElement instanceof HTMLElement && !hasOpenModal()) {
          document.activeElement.blur();
        }
        return;
      }

      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (isEditableTarget(e.target)) return;

      if (e.key === '?') {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
        return;
      }

      if (hasOpenModal()) return;

      if (lowerKey === 's' || e.key === '/') {
        e.preventDefault();
        setSearchOpen(true);
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [searchOpen, shortcutsOpen, lookOpen]);

  const handleScroll = (e: UIEvent<HTMLElement>) => {
    const target = e.currentTarget;
    const scrollAmount = target.scrollTop;
    const maxScroll = target.scrollHeight - target.clientHeight;
    
    if (scrollAmount > 300) {
      setShowScrollTop(true);
    } else {
      setShowScrollTop(false);
    }

    if (maxScroll <= 0) {
      setScrollProgress(0);
      return;
    }
    
    const progress = (scrollAmount / maxScroll) * 100;
    setScrollProgress(progress);
  };

  const scrollToTop = () => {
    if (mainRef.current) {
      mainRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  return (
    <div className="flex flex-col md:grid md:grid-cols-[260px_1fr] h-screen bg-bg text-ink font-sans overflow-hidden relative print:block print:h-auto print:overflow-visible print:bg-white print:text-black">
      <div
        data-grain-level={grainLevel}
        className={`film-grain-overlay pointer-events-none fixed inset-0 z-40 transition-opacity duration-200 print:hidden ${activeGrainOption.opacityClass}`}
        aria-hidden="true"
      />
      <div
        data-grade-level={gradeLevel}
        className={`pointer-events-none fixed inset-0 z-30 transition-opacity duration-300 print:hidden ${
          gradeLevel === 'cine'
            ? 'cinema-vignette-cine opacity-100'
            : gradeLevel === 'soft'
              ? 'cinema-vignette-soft opacity-100'
              : 'cinema-vignette-soft opacity-0'
        }`}
        aria-hidden="true"
      />
      <div
        className={`cinema-grade-warm pointer-events-none fixed inset-0 z-30 transition-opacity duration-300 print:hidden ${
          gradeLevel === 'cine' ? 'opacity-100' : 'opacity-0'
        }`}
        aria-hidden="true"
      />
      {/* Fixed Progress Bar Container */}
      <div className="fixed top-0 left-0 md:left-[260px] right-0 h-[2px] z-50 pointer-events-none print:hidden">
        <div 
          className="h-full bg-accent transition-all duration-150 ease-out origin-left" 
          style={{ width: `${scrollProgress}%` }}
        />
      </div>

      <aside className="border-b md:border-b-0 md:border-r border-ink-faint flex flex-row md:flex-col justify-between p-4 md:p-8 h-auto md:h-screen relative z-10 shrink-0 min-w-0 print:hidden">
        <div className="top flex flex-row md:flex-col items-center md:items-start justify-between w-full md:w-auto gap-3 min-w-0">
          <div className="brand md:mb-16 flex items-center md:items-start gap-3 md:block shrink-0">
            <h1 className="font-display text-base sm:text-lg md:text-2xl leading-[0.95] tracking-[-0.04em] uppercase mb-0 md:mb-2">
              Hussain<br className="hidden md:block" /><span className="md:hidden"> </span>Ahmad
            </h1>
            <span className="font-mono text-[0.6rem] uppercase tracking-[0.15em] text-ink-dim hidden md:block">Writer & Director</span>
          </div>
          <nav className="flex flex-row md:flex-col gap-3 md:gap-4 items-center md:items-start overflow-x-auto min-w-0 max-w-full pb-0.5 md:pb-0">
            <Link
              to="/"
              className={`nav-link-cinematic font-medium text-[0.65rem] md:text-[0.8rem] uppercase tracking-[0.05em] whitespace-nowrap shrink-0 ${
                isGlitchingNav ? 'nav-link-glitching' : ''
              } ${isActive('/') ? 'nav-link-active text-ink' : 'text-ink-dim hover:text-ink'}`}
            >
              Selected Works
            </Link>
            <Link
              to="/about"
              style={isGlitchingNav ? { animationDelay: '25ms' } : undefined}
              className={`nav-link-cinematic font-medium text-[0.65rem] md:text-[0.8rem] uppercase tracking-[0.05em] whitespace-nowrap shrink-0 ${
                isGlitchingNav ? 'nav-link-glitching' : ''
              } ${isActive('/about') ? 'nav-link-active text-ink' : 'text-ink-dim hover:text-ink'}`}
            >
              About
            </Link>
            <Link
              to="/crew"
              style={isGlitchingNav ? { animationDelay: '35ms' } : undefined}
              className={`nav-link-cinematic font-medium text-[0.65rem] md:text-[0.8rem] uppercase tracking-[0.05em] whitespace-nowrap shrink-0 ${
                isGlitchingNav ? 'nav-link-glitching' : ''
              } ${isActive('/crew') ? 'nav-link-active text-ink' : 'text-ink-dim hover:text-ink'}`}
            >
              Crew
            </Link>
            <Link
              to="/queue"
              style={isGlitchingNav ? { animationDelay: '40ms' } : undefined}
              className={`nav-link-cinematic font-medium text-[0.65rem] md:text-[0.8rem] uppercase tracking-[0.05em] whitespace-nowrap shrink-0 tabular-nums ${
                isGlitchingNav ? 'nav-link-glitching' : ''
              } ${isActive('/queue') ? 'nav-link-active text-ink' : 'text-ink-dim hover:text-ink'}`}
            >
              Queue{watchlist.count > 0 ? ` (${watchlist.count})` : ''}
            </Link>
            <a
              href="https://linktr.ee/hussainwithacybershot"
              target="_blank"
              rel="noopener noreferrer"
              style={isGlitchingNav ? { animationDelay: '45ms' } : undefined}
              className={`nav-link-cinematic font-medium text-[0.65rem] md:text-[0.8rem] uppercase tracking-[0.05em] whitespace-nowrap shrink-0 ${
                isGlitchingNav ? 'nav-link-glitching' : ''
              } text-ink-dim hover:text-ink`}
            >
              Linktree
            </a>
            <Link
              to="/contact"
              style={isGlitchingNav ? { animationDelay: '65ms' } : undefined}
              className={`nav-link-cinematic font-medium text-[0.65rem] md:text-[0.8rem] uppercase tracking-[0.05em] whitespace-nowrap shrink-0 ${
                isGlitchingNav ? 'nav-link-glitching' : ''
              } ${isActive('/contact') ? 'nav-link-active text-ink' : 'text-ink-dim hover:text-ink'}`}
            >
              Contact
            </Link>
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Search films and credits (Press S)"
              className="inline-flex items-center gap-2 md:mt-2 min-h-[34px] px-2.5 md:px-3 py-1.5 font-mono text-[0.62rem] md:text-[0.7rem] uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-ink hover:border-ink transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Search size={12} aria-hidden="true" />
              <span>Search</span>
              <span className="hidden md:inline text-ink-dim/70 border-l border-ink-faint pl-2">S</span>
            </button>
            <button
              ref={lookButtonRef}
              type="button"
              onClick={() => setLookOpen((prev) => !prev)}
              aria-expanded={lookOpen}
              aria-controls="cinema-look-popover"
              aria-label="Adjust film grain and theatrical color grade"
              className={`relative inline-flex items-center justify-between gap-2 md:w-full md:mt-1 min-h-[34px] px-2.5 md:px-3 py-1.5 font-mono text-[0.62rem] md:text-[0.7rem] uppercase tracking-[0.1em] border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                lookOpen
                  ? 'border-accent text-ink bg-[#151518]'
                  : 'border-ink-faint text-ink-dim hover:text-ink hover:border-ink'
              }`}
            >
              <span className="inline-flex items-center gap-2">
                <SlidersHorizontal size={12} aria-hidden="true" />
                <span>Look</span>
              </span>
              {hasEnhancedLook && (
                <span
                  className="w-1.5 h-1.5 bg-accent shrink-0"
                  aria-label="Custom cinema look active"
                />
              )}
            </button>
            <button
              type="button"
              onClick={handleToggleGlobalSound}
              aria-pressed={!uiSoundEnabled}
              aria-label={
                uiSoundEnabled
                  ? 'Mute all UI sound effects'
                  : 'Unmute all UI sound effects'
              }
              title={uiSoundEnabled ? 'Mute UI Sound Effects' : 'Unmute UI Sound Effects'}
              className={`inline-flex items-center justify-between gap-2 md:w-full md:mt-1 min-h-[34px] px-2.5 md:px-3 py-1.5 font-mono text-[0.62rem] md:text-[0.7rem] uppercase tracking-[0.1em] border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                !uiSoundEnabled
                  ? 'border-accent/65 text-accent bg-[#151518]'
                  : 'border-ink-faint text-ink-dim hover:text-ink hover:border-ink'
              }`}
            >
              <span className="inline-flex items-center gap-2">
                {uiSoundEnabled ? (
                  <Volume2 size={12} aria-hidden="true" />
                ) : (
                  <VolumeX size={12} aria-hidden="true" />
                )}
                <span className="hidden sm:inline">
                  {uiSoundEnabled ? 'Sound' : 'Muted'}
                </span>
              </span>
              <span className="hidden md:inline text-[0.58rem] uppercase tracking-[0.1em] text-ink-dim/80">
                {uiSoundEnabled ? 'On' : 'Off'}
              </span>
            </button>
          </nav>
          {lookOpen && (
            <div
              ref={lookContainerRef}
              id="cinema-look-popover"
              role="dialog"
              aria-label="Cinema look controls"
              className="fixed top-[68px] right-4 md:top-auto md:right-auto md:left-8 md:bottom-28 z-50 w-[236px] md:w-[196px] bg-[#121215] border border-ink-faint shadow-2xl p-3 space-y-3"
            >
              <div className="flex items-center justify-between gap-2 border-b border-ink-faint pb-2">
                <span className="font-mono text-[0.6rem] uppercase tracking-[0.14em] text-ink">
                  Cinema Look
                </span>
                <button
                  type="button"
                  onClick={() => setLookOpen(false)}
                  aria-label="Close cinema look panel"
                  className="text-ink-dim hover:text-ink p-0.5 cursor-pointer"
                >
                  <X size={12} aria-hidden="true" />
                </button>
              </div>

              <div className="space-y-1.5">
                <span className="inline-flex items-center gap-1.5 font-mono text-[0.58rem] uppercase tracking-[0.12em] text-ink-dim">
                  <Film size={11} className={grainLevel === 'high' ? 'text-accent' : 'text-ink-dim'} aria-hidden="true" />
                  <span>Film Grain</span>
                </span>
                <div
                  role="radiogroup"
                  aria-label="Film grain intensity"
                  className="grid grid-cols-3 border border-ink-faint bg-[#0c0c0e]"
                >
                  {GRAIN_OPTIONS.map((option) => {
                    const isSelected = grainLevel === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        title={option.title}
                        onClick={() => handleGrainChange(option.value)}
                        className={`min-h-[32px] px-1 py-1 font-mono text-[0.58rem] uppercase tracking-[0.06em] transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-accent ${
                          isSelected
                            ? option.value === 'high'
                              ? 'bg-accent text-ink'
                              : 'bg-ink text-bg'
                            : 'text-ink-dim hover:text-ink'
                        }`}
                      >
                        {option.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="inline-flex items-center gap-1.5 font-mono text-[0.58rem] uppercase tracking-[0.12em] text-ink-dim">
                  <Aperture size={11} className={gradeLevel !== 'off' ? 'text-accent' : 'text-ink-dim'} aria-hidden="true" />
                  <span>Color Grade</span>
                </span>
                <div
                  role="radiogroup"
                  aria-label="Theatrical vignette and color grading"
                  className="grid grid-cols-3 border border-ink-faint bg-[#0c0c0e]"
                >
                  {GRADE_OPTIONS.map((option) => {
                    const isSelected = gradeLevel === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        title={option.title}
                        onClick={() => handleGradeChange(option.value)}
                        className={`min-h-[32px] px-1 py-1 font-mono text-[0.58rem] uppercase tracking-[0.06em] transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-accent ${
                          isSelected
                            ? option.value === 'cine'
                              ? 'bg-accent text-ink'
                              : 'bg-ink text-bg'
                            : 'text-ink-dim hover:text-ink'
                        }`}
                      >
                        {option.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
        <div className="bottom hidden md:flex md:flex-col gap-3">
          <button
            type="button"
            onClick={() => setShortcutsOpen(true)}
            className="text-left font-mono text-[0.58rem] uppercase tracking-[0.13em] text-ink-dim/80 hover:text-ink transition-colors leading-relaxed cursor-pointer group"
          >
            <span className="inline-flex items-center gap-1.5 text-ink-dim group-hover:text-accent transition-colors mb-0.5">
              <HelpCircle size={11} aria-hidden="true" />
              <span>Shortcuts · ?</span>
            </span>
            <span className="block">S Search · ↑↓ Archive · ? Help</span>
          </button>
          <span className="font-mono text-[0.6rem] uppercase tracking-[0.15em] text-ink-dim">Folio © {new Date().getFullYear()}</span>
        </div>
      </aside>

      <main 
        ref={mainRef}
        className="flex-1 overflow-y-auto overflow-x-hidden px-4 md:px-16 snap-y snap-proximity relative print:overflow-visible print:px-0 print:snap-none"
        onScroll={handleScroll}
      >
        <div key={location.pathname} className="route-page-transition">
          {children}
        </div>
        
        {/* Footer Content */}
        <div className="py-24 grid grid-cols-1 md:grid-cols-[1.5fr_1fr] gap-16 snap-start print:hidden">
          <div className="newsletter">
            <span className="font-mono text-[0.6rem] uppercase tracking-[0.15em] text-ink-dim block mb-4">Mailing List</span>
            <Newsletter />
          </div>
          <div className="contacts"></div>
        </div>

        <footer className="pt-10 pb-28 md:pb-10 border-t border-ink-faint flex flex-col md:flex-row justify-between items-center gap-6 font-mono text-[0.65rem] uppercase tracking-[0.1em] text-ink-dim snap-start relative print:hidden">
          <div>© {new Date().getFullYear()} Hussain Ahmad</div>
          <div className="flex flex-wrap justify-center gap-6 md:gap-8 md:pr-16">
            <a href="https://letterboxd.com/hussainrates5_5/" target="_blank" rel="noopener noreferrer" className="hover:text-ink transition-colors">Letterboxd</a>
            <a href="https://www.youtube.com/@HussainwithaCyber-shot/featured" target="_blank" rel="noopener noreferrer" className="hover:text-ink transition-colors">YouTube</a>
            <a href="https://www.instagram.com/hussainwithacybershot" target="_blank" rel="noopener noreferrer" className="hover:text-ink transition-colors">Instagram</a>
            <Link
              to="/studio-dashboard"
              className={`nav-link-cinematic hover:text-ink whitespace-nowrap ${
                isGlitchingNav ? 'nav-link-glitching' : ''
              }`}
            >
              Studio Dashboard
            </Link>
          </div>
        </footer>
      </main>

      {/* Corner Floating Shortcuts Help Tooltip + Scroll to Top */}
      <div className="fixed bottom-5 right-5 md:bottom-8 md:right-8 z-40 flex items-center gap-2.5 print:hidden">
        <ShortcutsHelpTooltip onOpenDialog={() => setShortcutsOpen(true)} />

        {showScrollTop && (
          <button
            type="button"
            onClick={scrollToTop}
            className="inline-flex items-center justify-center w-[38px] h-[38px] bg-ink text-bg border border-ink shadow-lg transition-transform duration-200 ease-out hover:scale-105 cursor-pointer focus:outline-none focus:ring-2 focus:ring-accent"
            aria-label="Scroll to top"
          >
            <ArrowUp size={17} aria-hidden="true" />
          </button>
        )}
      </div>

      <GlobalSearchModal isOpen={searchOpen} onClose={() => setSearchOpen(false)} />
      <KeyboardShortcutsDialog isOpen={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
    </div>
  );
}
