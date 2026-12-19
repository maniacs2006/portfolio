import {
  useEffect,
  useMemo,
  useRef,
  useState,
  MouseEvent as ReactMouseEvent,
  KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { Headphones, Play, Pause, Maximize2 } from 'lucide-react';
import { extractdriveid } from '../utils/helpers';

const PREVIEW_SYNC_EVENT = 'portfolio:commentary-preview-play';
const BAR_COUNT = 44;

interface CommentaryWaveformPreviewProps {
  id: string;
  title: string;
  commentaryAudioUrl?: string;
  directorNote?: string;
  description?: string;
  onOpenFullCommentary: () => void;
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function buildWaveformBars(seedKey: string, count = BAR_COUNT): number[] {
  let seed = hashSeed(seedKey) || 1337;
  const nextRand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const bars: number[] = [];
  for (let i = 0; i < count; i += 1) {
    const pos = i / Math.max(1, count - 1);
    // Natural spoken-phrase envelope with gentle pauses between sentences
    const phrase = Math.abs(Math.sin(pos * Math.PI * 3.4 + (seed % 7)));
    const micro = 0.28 + nextRand() * 0.72;
    const edgeTaper = 0.42 + 0.58 * Math.sin(pos * Math.PI);
    const pauseDip = (i % 13 === 0 || i % 19 === 0) ? 0.38 : 1;
    const amplitude = Math.min(1, Math.max(0.16, (phrase * 0.58 + micro * 0.42) * edgeTaper * pauseDip));
    bars.push(Number(amplitude.toFixed(3)));
  }
  return bars;
}

function buildPreviewSegments(directorNote?: string, description?: string): string[] {
  const source = (directorNote || description || '').trim();
  if (!source) return [];
  return source
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export default function CommentaryWaveformPreview({
  id,
  title,
  commentaryAudioUrl,
  directorNote,
  description,
  onOpenFullCommentary,
}: CommentaryWaveformPreviewProps) {
  const cleanUrl = (commentaryAudioUrl || '').trim();
  const driveId = useMemo(
    () => (cleanUrl ? extractdriveid(cleanUrl) : null),
    [cleanUrl]
  );
  const isDirectAudio = Boolean(cleanUrl && !driveId);

  const bars = useMemo(
    () => buildWaveformBars(`${id}:${title}:${directorNote || description || ''}`),
    [id, title, directorNote, description]
  );

  const segments = useMemo(
    () => buildPreviewSegments(directorNote, description),
    [directorNote, description]
  );

  const speechText = useMemo(() => segments.join(' '), [segments]);
  const estimatedSpeechDuration = useMemo(() => {
    const words = speechText.split(/\s+/).filter(Boolean).length;
    return Math.max(8, Math.round(words / 2.35));
  }, [speechText]);

  const audioRef = useRef<HTMLAudioElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const speechTimerRef = useRef<number | null>(null);
  const speechStartRef = useRef<number>(0);

  const [isPlaying, setIsPlaying] = useState(false);
  const [progress, setProgress] = useState(0); // 0..1
  const [duration, setDuration] = useState<number>(estimatedSpeechDuration);
  const [hoverRatio, setHoverRatio] = useState<number | null>(null);
  const [audioFailed, setAudioFailed] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const speechSupported =
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined';

  useEffect(() => {
    if (!isDirectAudio) {
      setDuration(estimatedSpeechDuration);
    }
  }, [isDirectAudio, estimatedSpeechDuration]);

  const stopSpeech = (resetProgress = false) => {
    if (speechTimerRef.current !== null) {
      window.clearInterval(speechTimerRef.current);
      speechTimerRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsPlaying(false);
    if (resetProgress) setProgress(0);
  };

  const stopAll = (resetProgress = false) => {
    if (audioRef.current && !audioRef.current.paused) {
      audioRef.current.pause();
    }
    stopSpeech(resetProgress);
  };

  // Pause this card's preview if another card starts playing
  useEffect(() => {
    const onOtherPreviewStart = (e: Event) => {
      const custom = e as CustomEvent<string>;
      if (custom.detail !== id) {
        stopAll(false);
      }
    };
    window.addEventListener(PREVIEW_SYNC_EVENT, onOtherPreviewStart);
    return () => {
      window.removeEventListener(PREVIEW_SYNC_EVENT, onOtherPreviewStart);
      stopAll(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // Reset when track changes
  useEffect(() => {
    stopAll(true);
    setAudioFailed(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cleanUrl, title, directorNote]);

  const startSpeechFromRatio = (startRatio: number) => {
    if (!speechSupported || !speechText) {
      onOpenFullCommentary();
      return;
    }

    stopSpeech(false);
    window.dispatchEvent(new CustomEvent(PREVIEW_SYNC_EVENT, { detail: id }));

    const clampedRatio = Math.max(0, Math.min(0.98, startRatio));
    const totalChars = speechText.length;
    const rawIdx = Math.floor(clampedRatio * totalChars);
    // Snap forward to next word boundary so speech starts cleanly
    const boundary = rawIdx === 0 ? 0 : speechText.indexOf(' ', rawIdx);
    const sliceFrom = boundary === -1 ? 0 : boundary === 0 ? 0 : boundary + 1;
    const spokenSlice = speechText.slice(sliceFrom).trim() || speechText;
    const effectiveRatio = sliceFrom / Math.max(1, totalChars);

    setProgress(effectiveRatio);
    setIsPlaying(true);

    const remainingDuration = Math.max(2, duration * (1 - effectiveRatio));
    speechStartRef.current = performance.now();

    const utterance = new SpeechSynthesisUtterance(spokenSlice);
    utterance.rate = 1;
    utterance.onend = () => {
      if (speechTimerRef.current !== null) {
        window.clearInterval(speechTimerRef.current);
        speechTimerRef.current = null;
      }
      setIsPlaying(false);
      setProgress(1);
      window.setTimeout(() => setProgress(0), 600);
    };
    utterance.onerror = () => {
      stopSpeech(false);
    };

    speechTimerRef.current = window.setInterval(() => {
      const elapsedSec = (performance.now() - speechStartRef.current) / 1000;
      const next = Math.min(0.99, effectiveRatio + (elapsedSec / remainingDuration) * (1 - effectiveRatio));
      setProgress(next);
    }, 80);

    window.speechSynthesis.speak(utterance);
  };

  const handleTogglePlay = async (e: ReactMouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();

    if (driveId) {
      onOpenFullCommentary();
      return;
    }

    if (isDirectAudio && !audioFailed && audioRef.current) {
      const el = audioRef.current;
      if (isPlaying) {
        el.pause();
        setIsPlaying(false);
      } else {
        window.dispatchEvent(new CustomEvent(PREVIEW_SYNC_EVENT, { detail: id }));
        try {
          await el.play();
          setIsPlaying(true);
        } catch {
          setAudioFailed(true);
          setIsPlaying(false);
        }
      }
      return;
    }

    if (isPlaying) {
      stopSpeech(false);
    } else {
      startSpeechFromRatio(progress >= 0.98 ? 0 : progress);
    }
  };

  const computeRatioFromClientX = (clientX: number): number => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return 0;
    return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  };

  const seekToRatio = (ratio: number, startIfSpeech = false) => {
    const clamped = Math.max(0, Math.min(1, ratio));
    setProgress(clamped);

    if (isDirectAudio && !audioFailed && audioRef.current) {
      const targetDur = audioRef.current.duration || duration;
      if (Number.isFinite(targetDur) && targetDur > 0) {
        audioRef.current.currentTime = clamped * targetDur;
      }
      return;
    }

    if (isPlaying || startIfSpeech) {
      startSpeechFromRatio(clamped);
    }
  };

  const handleTrackMouseDown = (e: ReactMouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (driveId) {
      onOpenFullCommentary();
      return;
    }
    setIsDragging(true);
    const ratio = computeRatioFromClientX(e.clientX);
    seekToRatio(ratio, isPlaying);

    const onWindowMove = (moveEvent: globalThis.MouseEvent) => {
      const nextRatio = computeRatioFromClientX(moveEvent.clientX);
      setProgress(nextRatio);
      if (isDirectAudio && !audioFailed && audioRef.current) {
        const targetDur = audioRef.current.duration || duration;
        if (Number.isFinite(targetDur) && targetDur > 0) {
          audioRef.current.currentTime = nextRatio * targetDur;
        }
      }
    };

    const onWindowUp = (upEvent: globalThis.MouseEvent) => {
      window.removeEventListener('mousemove', onWindowMove);
      window.removeEventListener('mouseup', onWindowUp);
      setIsDragging(false);
      const finalRatio = computeRatioFromClientX(upEvent.clientX);
      if (!isDirectAudio && isPlaying) {
        startSpeechFromRatio(finalRatio);
      }
    };

    window.addEventListener('mousemove', onWindowMove);
    window.addEventListener('mouseup', onWindowUp);
  };

  const handleTrackMouseMove = (e: ReactMouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    setHoverRatio(computeRatioFromClientX(e.clientX));
  };

  const handleTrackKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      e.stopPropagation();
      seekToRatio(progress + 0.08, false);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      e.stopPropagation();
      seekToRatio(progress - 0.08, false);
    } else if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      if (driveId) {
        onOpenFullCommentary();
      } else if (isDirectAudio && !audioFailed && audioRef.current) {
        if (isPlaying) {
          audioRef.current.pause();
          setIsPlaying(false);
        } else {
          window.dispatchEvent(new CustomEvent(PREVIEW_SYNC_EVENT, { detail: id }));
          void audioRef.current.play().then(() => setIsPlaying(true)).catch(() => setAudioFailed(true));
        }
      } else if (isPlaying) {
        stopSpeech(false);
      } else {
        startSpeechFromRatio(progress >= 0.98 ? 0 : progress);
      }
    }
  };

  const currentSeconds = (hoverRatio !== null ? hoverRatio : progress) * duration;
  const activeModeLabel = driveId
    ? 'Drive Track'
    : isDirectAudio && !audioFailed
      ? 'Audio Track'
      : 'Note Preview';

  const activeSnippet = useMemo(() => {
    if (!segments.length) return '';
    const refRatio = hoverRatio !== null ? hoverRatio : progress;
    const idx = Math.min(segments.length - 1, Math.floor(refRatio * segments.length));
    return segments[idx];
  }, [segments, hoverRatio, progress]);

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      className="absolute inset-x-0 bottom-0 z-20 bg-[#0c0c0e]/92 backdrop-blur-xs border-t border-accent/55 px-3 py-2.5 select-none"
    >
      {isDirectAudio && (
        <audio
          ref={audioRef}
          src={cleanUrl}
          preload="none"
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) setDuration(d);
          }}
          onTimeUpdate={(e) => {
            const el = e.currentTarget;
            if (el.duration > 0) {
              setProgress(Math.min(1, el.currentTime / el.duration));
            }
          }}
          onEnded={() => {
            setIsPlaying(false);
            setProgress(0);
          }}
          onError={() => {
            setAudioFailed(true);
            setIsPlaying(false);
          }}
        />
      )}

      {/* Top Meta Row */}
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <div className="flex items-center gap-1.5 font-mono text-[0.58rem] uppercase tracking-[0.12em] min-w-0">
          <Headphones size={10} className="text-accent shrink-0" aria-hidden="true" />
          <span className="text-accent truncate">Director&apos;s Commentary</span>
          <span className="text-ink-dim/50 hidden sm:inline" aria-hidden="true">·</span>
          <span className="text-ink-dim hidden sm:inline whitespace-nowrap">{activeModeLabel}</span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="font-mono text-[0.58rem] text-ink/85 tabular-nums whitespace-nowrap">
            {formatTime(currentSeconds)}
            <span className="text-ink-dim"> / {formatTime(duration)}</span>
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              stopAll(false);
              onOpenFullCommentary();
            }}
            title="Open full commentary in video viewer"
            aria-label="Open full commentary in video viewer"
            className="inline-flex items-center gap-1 font-mono text-[0.56rem] uppercase tracking-[0.1em] text-ink-dim hover:text-accent transition-colors cursor-pointer whitespace-nowrap"
          >
            <Maximize2 size={9} aria-hidden="true" />
            <span className="hidden sm:inline">Full</span>
          </button>
        </div>
      </div>

      {/* Play Control + Scrubbable Waveform */}
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={(e) => void handleTogglePlay(e)}
          aria-label={
            driveId
              ? 'Open commentary track in viewer'
              : isPlaying
                ? 'Pause commentary preview'
                : 'Play commentary preview'
          }
          className={`w-7 h-7 shrink-0 inline-flex items-center justify-center border transition-colors cursor-pointer ${
            isPlaying
              ? 'bg-accent border-accent text-ink'
              : 'bg-[#151518] border-accent/70 text-ink hover:bg-accent hover:border-accent'
          }`}
        >
          {isPlaying ? (
            <Pause size={11} aria-hidden="true" />
          ) : (
            <Play size={11} className="ml-[1px]" aria-hidden="true" />
          )}
        </button>

        <div
          ref={trackRef}
          role="slider"
          tabIndex={0}
          aria-label={`Scrub ${title} director commentary waveform`}
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(progress * duration)}
          onMouseDown={handleTrackMouseDown}
          onMouseMove={handleTrackMouseMove}
          onMouseLeave={() => {
            if (!isDragging) setHoverRatio(null);
          }}
          onKeyDown={handleTrackKeyDown}
          className="relative flex-1 h-8 flex items-center gap-[2px] cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent"
        >
          {bars.map((amp, idx) => {
            const barRatio = (idx + 0.5) / bars.length;
            const isPast = barRatio <= progress;
            const isHoveredAhead =
              hoverRatio !== null && barRatio > progress && barRatio <= hoverRatio;
            const isHoveredBehind =
              hoverRatio !== null && barRatio <= progress && barRatio > hoverRatio;
            const isPlayheadBar = Math.abs(barRatio - progress) < 1 / bars.length && isPlaying;

            let barColor = 'bg-ink/28';
            if (isPast && !isHoveredBehind) barColor = 'bg-accent';
            else if (isHoveredBehind) barColor = 'bg-accent/55';
            else if (isHoveredAhead) barColor = 'bg-ink/60';

            const heightPercent = Math.round(amp * 100);
            const eqClass = isPlayheadBar
              ? `commentary-eq-${(idx % 3) + 1}`
              : '';

            return (
              <span
                key={idx}
                style={{ height: `${heightPercent}%` }}
                className={`flex-1 min-w-[2px] transition-colors duration-100 ${barColor} ${eqClass}`}
              />
            );
          })}

          {/* Crisp Vertical Playhead */}
          <span
            aria-hidden="true"
            style={{ left: `${Math.max(0, Math.min(100, progress * 100))}%` }}
            className="pointer-events-none absolute top-0 bottom-0 w-[1.5px] bg-ink shadow-[0_0_6px_rgba(255,62,0,0.85)]"
          />

          {/* Subtle Hover Scrub Line */}
          {hoverRatio !== null && (
            <span
              aria-hidden="true"
              style={{ left: `${Math.max(0, Math.min(100, hoverRatio * 100))}%` }}
              className="pointer-events-none absolute top-0 bottom-0 w-px bg-ink/50"
            />
          )}
        </div>
      </div>

      {/* Live Note Snippet while playing or scrubbing */}
      {activeSnippet && (isPlaying || hoverRatio !== null) && (
        <p className="mt-1.5 pt-1.5 border-t border-ink-faint/60 font-mono text-[0.6rem] text-ink/80 truncate">
          &ldquo;{activeSnippet}&rdquo;
        </p>
      )}
    </div>
  );
}
