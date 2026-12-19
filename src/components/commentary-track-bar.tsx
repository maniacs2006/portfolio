import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Headphones,
  Play,
  Pause,
  Square,
  Volume2,
  VolumeX,
  ExternalLink,
  X,
  AlertCircle,
  Link2,
  ChevronLeft,
  ChevronRight,
  FileText,
} from 'lucide-react';
import { extractdriveid } from '../utils/helpers';

interface CommentaryTrackBarProps {
  title: string;
  commentaryAudioUrl?: string;
  directorNote?: string;
  description?: string;
  filmMuted: boolean;
  isVideoPlaying: boolean;
  playbackRatio: number;
  onToggleFilmMute: () => void;
  onClose: () => void;
}

interface CommentaryBeat {
  id: number;
  label: string;
  text: string;
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function buildCommentaryBeats(directorNote?: string, description?: string): CommentaryBeat[] {
  const beats: CommentaryBeat[] = [];
  const noteClean = (directorNote || '').trim();
  const descClean = (description || '').trim();

  const splitSentences = (raw: string): string[] =>
    raw
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

  if (noteClean) {
    const parts = splitSentences(noteClean);
    parts.forEach((sentence, idx) => {
      beats.push({
        id: beats.length,
        label: parts.length > 1 ? `Director's Note · ${idx + 1}` : "Director's Note",
        text: sentence,
      });
    });
  }

  if (descClean && descClean.toLowerCase() !== noteClean.toLowerCase()) {
    const parts = splitSentences(descClean);
    parts.slice(0, 3).forEach((sentence, idx) => {
      beats.push({
        id: beats.length,
        label: parts.length > 1 ? `Behind the Story · ${idx + 1}` : 'Story Context',
        text: sentence,
      });
    });
  }

  return beats;
}

function AudioLevelBars({ active }: { active: boolean }) {
  return (
    <span
      className="inline-flex items-end gap-[2px] h-3 shrink-0"
      aria-hidden="true"
    >
      <span
        className={`w-[2px] bg-accent transition-all duration-150 ${
          active ? 'h-full commentary-eq-1' : 'h-1 opacity-45'
        }`}
      />
      <span
        className={`w-[2px] bg-accent transition-all duration-150 ${
          active ? 'h-2 commentary-eq-2' : 'h-1.5 opacity-45'
        }`}
      />
      <span
        className={`w-[2px] bg-accent transition-all duration-150 ${
          active ? 'h-2.5 commentary-eq-3' : 'h-1 opacity-45'
        }`}
      />
    </span>
  );
}

const SPEECH_RATES = [0.9, 1, 1.15, 1.3] as const;

export default function CommentaryTrackBar({
  title,
  commentaryAudioUrl,
  directorNote,
  description,
  filmMuted,
  isVideoPlaying,
  playbackRatio,
  onToggleFilmMute,
  onClose,
}: CommentaryTrackBarProps) {
  const cleanUrl = (commentaryAudioUrl || '').trim();
  const driveId = useMemo(
    () => (cleanUrl ? extractdriveid(cleanUrl) : null),
    [cleanUrl]
  );

  const beats = useMemo(
    () => buildCommentaryBeats(directorNote, description),
    [directorNote, description]
  );

  // Direct HTML5 audio state
  const audioRef = useRef<HTMLAudioElement>(null);
  const userInitiatedSyncRef = useRef(false);
  const lastSyncedRatioRef = useRef<number>(0);

  const [isPlaying, setIsPlaying] = useState(false);
  const [syncWithFilm, setSyncWithFilm] = useState(true);
  const [showNotesWithAudio, setShowNotesWithAudio] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.85);
  const [audioMuted, setAudioMuted] = useState(false);
  const [audioError, setAudioError] = useState(false);

  // Behind-the-scenes notes & Web Speech readout state
  const [activeBeatIdx, setActiveBeatIdx] = useState(0);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [speechRate, setSpeechRate] = useState<number>(1);
  const isSpeakingRef = useRef(false);
  const speechRateRef = useRef(1);

  const speechSupported =
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined';

  useEffect(() => {
    isSpeakingRef.current = isSpeaking;
  }, [isSpeaking]);

  useEffect(() => {
    speechRateRef.current = speechRate;
  }, [speechRate]);

  // Reset state & clean up media/speech on unmount or film switch
  useEffect(() => {
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setAudioError(false);
    setIsSpeaking(false);
    setActiveBeatIdx(0);
    lastSyncedRatioRef.current = 0;
    userInitiatedSyncRef.current = false;

    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [cleanUrl, title, directorNote]);

  // Sync volume with HTML5 audio element
  useEffect(() => {
    if (!audioRef.current) return;
    audioRef.current.volume = audioMuted ? 0 : volume;
  }, [volume, audioMuted]);

  // Sync direct audio commentary playback state with YouTube video
  useEffect(() => {
    const el = audioRef.current;
    if (!el || !cleanUrl || driveId || !syncWithFilm || audioError) return;

    if (isVideoPlaying && el.paused && userInitiatedSyncRef.current) {
      el.play()
        .then(() => setIsPlaying(true))
        .catch(() => {
          // Browser may block unmuted autoplay until user clicks play once
        });
    } else if (!isVideoPlaying && !el.paused) {
      el.pause();
      setIsPlaying(false);
    }
  }, [isVideoPlaying, cleanUrl, driveId, syncWithFilm, audioError]);

  // Sync direct audio seek position when viewer scrubs the YouTube film
  useEffect(() => {
    const el = audioRef.current;
    if (!el || !cleanUrl || driveId || !syncWithFilm || duration <= 0 || audioError) return;
    if (Math.abs(playbackRatio - lastSyncedRatioRef.current) > 0.04) {
      const targetTime = Math.min(duration, Math.max(0, playbackRatio * duration));
      if (Math.abs(el.currentTime - targetTime) > 3) {
        el.currentTime = targetTime;
        setCurrentTime(targetTime);
      }
      lastSyncedRatioRef.current = playbackRatio;
    }
  }, [playbackRatio, cleanUrl, driveId, syncWithFilm, duration, audioError]);

  // Sync active behind-the-scenes beat smoothly with video playback progress when not manually speaking
  useEffect(() => {
    if (isSpeaking || beats.length <= 1 || !isVideoPlaying) return;
    const mappedIndex = Math.min(
      beats.length - 1,
      Math.floor(playbackRatio * beats.length)
    );
    setActiveBeatIdx(mappedIndex);
  }, [playbackRatio, beats.length, isSpeaking, isVideoPlaying]);

  const handleToggleAudioPlay = async () => {
    const el = audioRef.current;
    if (!el) return;
    userInitiatedSyncRef.current = true;
    if (isPlaying) {
      el.pause();
      setIsPlaying(false);
    } else {
      try {
        await el.play();
        setIsPlaying(true);
        setAudioError(false);
      } catch {
        setAudioError(true);
        setIsPlaying(false);
      }
    }
  };

  const handleSeek = (value: number) => {
    if (!audioRef.current || !Number.isFinite(value)) return;
    audioRef.current.currentTime = value;
    setCurrentTime(value);
    if (duration > 0) {
      lastSyncedRatioRef.current = value / duration;
    }
  };

  const speakBeat = (index: number, autoAdvance: boolean) => {
    if (!speechSupported || beats.length === 0) return;
    const safeIdx = Math.max(0, Math.min(beats.length - 1, index));
    const beat = beats[safeIdx];
    if (!beat) return;

    window.speechSynthesis.cancel();
    setActiveBeatIdx(safeIdx);
    const utterance = new SpeechSynthesisUtterance(beat.text);
    utterance.rate = speechRateRef.current;
    utterance.onend = () => {
      if (autoAdvance && isSpeakingRef.current && safeIdx + 1 < beats.length) {
        speakBeat(safeIdx + 1, true);
      } else {
        setIsSpeaking(false);
      }
    };
    utterance.onerror = () => setIsSpeaking(false);
    setIsSpeaking(true);
    window.speechSynthesis.speak(utterance);
  };

  const handleToggleSpeech = () => {
    if (!speechSupported || beats.length === 0) return;
    if (isSpeaking) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      return;
    }
    speakBeat(activeBeatIdx, true);
  };

  const handleStepBeat = (direction: -1 | 1) => {
    if (beats.length === 0) return;
    const nextIdx = (activeBeatIdx + direction + beats.length) % beats.length;
    setActiveBeatIdx(nextIdx);
    if (isSpeaking) {
      speakBeat(nextIdx, true);
    }
  };

  const cycleSpeechRate = () => {
    const currentIdx = SPEECH_RATES.indexOf(speechRate as (typeof SPEECH_RATES)[number]);
    const next = SPEECH_RATES[(currentIdx + 1) % SPEECH_RATES.length];
    setSpeechRate(next);
    speechRateRef.current = next;
    if (isSpeaking) {
      speakBeat(activeBeatIdx, true);
    }
  };

  const activeBeat = beats[activeBeatIdx] ?? beats[0];
  const isAudioActive = isPlaying || isSpeaking;

  return (
    <section
      aria-label="Director's Cut Audio Commentary Track"
      className="px-4 py-3 border-t border-accent/50 bg-[#101014] shrink-0"
    >
      {/* Header Control Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 mb-2.5">
        <div className="flex flex-wrap items-center gap-2 font-mono text-[0.64rem] uppercase tracking-[0.14em] min-w-0">
          <Headphones size={12} className="text-accent shrink-0" aria-hidden="true" />
          <AudioLevelBars active={isAudioActive} />
          <span className="text-accent">Director&apos;s Commentary</span>
          <span className="text-ink-dim/60 hidden sm:inline" aria-hidden="true">·</span>
          <span className="text-ink-dim truncate hidden sm:inline">
            {cleanUrl
              ? driveId
                ? 'Hussain Ahmad · Drive Track'
                : 'Hussain Ahmad · Audio Track'
              : 'Hussain Ahmad · Behind-the-Scenes Notes'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {cleanUrl && !driveId && (
            <button
              type="button"
              onClick={() => setSyncWithFilm((prev) => !prev)}
              aria-pressed={syncWithFilm}
              title="Automatically play, pause, and seek commentary with the video"
              className={`inline-flex items-center gap-1.5 min-h-[28px] px-2.5 py-1 font-mono text-[0.6rem] uppercase tracking-[0.1em] border transition-colors cursor-pointer whitespace-nowrap ${
                syncWithFilm
                  ? 'border-accent/60 text-ink bg-[#1b1b20]'
                  : 'border-ink-faint text-ink-dim hover:text-ink hover:border-ink/40'
              }`}
            >
              <Link2 size={11} className={syncWithFilm ? 'text-accent' : ''} aria-hidden="true" />
              <span>{syncWithFilm ? 'Synced' : 'Free Play'}</span>
            </button>
          )}

          {cleanUrl && beats.length > 0 && (
            <button
              type="button"
              onClick={() => setShowNotesWithAudio((prev) => !prev)}
              aria-pressed={showNotesWithAudio}
              title="Show or hide written behind-the-scenes director notes alongside audio"
              className={`inline-flex items-center gap-1.5 min-h-[28px] px-2.5 py-1 font-mono text-[0.6rem] uppercase tracking-[0.1em] border transition-colors cursor-pointer whitespace-nowrap ${
                showNotesWithAudio
                  ? 'border-ink/50 text-ink bg-[#1b1b20]'
                  : 'border-ink-faint text-ink-dim hover:text-ink hover:border-ink/40'
              }`}
            >
              <FileText size={11} aria-hidden="true" />
              <span>Notes</span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleFilmMute}
            aria-pressed={filmMuted}
            title="Mute or unmute the film soundtrack while listening to commentary"
            className={`inline-flex items-center gap-1.5 min-h-[28px] px-2.5 py-1 font-mono text-[0.6rem] uppercase tracking-[0.1em] border transition-colors cursor-pointer whitespace-nowrap ${
              filmMuted
                ? 'border-accent/60 text-accent bg-[#1b1b20]'
                : 'border-ink-faint text-ink-dim hover:text-ink hover:border-ink/40'
            }`}
          >
            {filmMuted ? (
              <VolumeX size={11} aria-hidden="true" />
            ) : (
              <Volume2 size={11} aria-hidden="true" />
            )}
            <span>{filmMuted ? 'Film Muted' : 'Mute Film'}</span>
          </button>

          {cleanUrl && (
            <a
              href={cleanUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden sm:inline-flex items-center gap-1 min-h-[28px] px-2 py-1 font-mono text-[0.6rem] uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-ink hover:border-ink/40 transition-colors whitespace-nowrap"
            >
              <span>Source</span>
              <ExternalLink size={10} aria-hidden="true" />
            </a>
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label="Hide commentary track bar"
            className="inline-flex items-center justify-center min-w-[28px] min-h-[28px] border border-transparent text-ink-dim hover:text-ink hover:border-ink-faint transition-colors cursor-pointer"
          >
            <X size={13} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Mode 1: Google Drive hosted audio embed */}
      {cleanUrl && driveId ? (
        <div className="bg-[#0c0c0e] border border-ink-faint overflow-hidden h-[56px]">
          <iframe
            src={`https://drive.google.com/file/d/${driveId}/preview`}
            title={`${title} Audio Commentary`}
            allow="autoplay"
            className="w-full h-full border-0"
          />
        </div>
      ) : cleanUrl ? (
        /* Mode 2: Direct audio stream player with video-sync */
        <div className="space-y-2">
          <audio
            ref={audioRef}
            src={cleanUrl}
            preload="metadata"
            onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
            onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime || 0)}
            onEnded={() => setIsPlaying(false)}
            onError={() => {
              setAudioError(true);
              setIsPlaying(false);
            }}
          />

          {audioError ? (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-[#0c0c0e] border border-accent/50 font-mono text-[0.66rem] text-accent">
              <span className="inline-flex items-center gap-2">
                <AlertCircle size={13} className="shrink-0" aria-hidden="true" />
                <span>Unable to stream this audio URL directly in the browser.</span>
              </span>
              <a
                href={cleanUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-4 hover:text-ink"
              >
                Open Audio Track
              </a>
            </div>
          ) : (
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-3 px-3 py-2 bg-[#0c0c0e] border border-ink-faint">
              <button
                type="button"
                onClick={() => void handleToggleAudioPlay()}
                aria-label={isPlaying ? 'Pause commentary track' : 'Play commentary track'}
                className="inline-flex items-center justify-center w-8 h-8 bg-ink text-bg hover:bg-accent hover:text-ink transition-colors cursor-pointer shrink-0"
              >
                {isPlaying ? <Pause size={13} aria-hidden="true" /> : <Play size={13} aria-hidden="true" />}
              </button>

              <span className="font-mono text-[0.64rem] text-ink tabular-nums shrink-0 w-10">
                {formatTime(currentTime)}
              </span>

              <input
                type="range"
                min={0}
                max={duration > 0 ? duration : 100}
                step={0.5}
                value={Math.min(currentTime, duration > 0 ? duration : 100)}
                onChange={(e) => handleSeek(Number(e.target.value))}
                aria-label="Seek commentary track"
                className="flex-1 min-w-[100px] accent-[#ff3e00] h-1 bg-ink-faint cursor-pointer"
              />

              <span className="font-mono text-[0.64rem] text-ink-dim tabular-nums shrink-0 w-10 text-right">
                {formatTime(duration)}
              </span>

              <div className="hidden md:flex items-center gap-2 shrink-0 pl-2 border-l border-ink-faint">
                <button
                  type="button"
                  onClick={() => setAudioMuted((prev) => !prev)}
                  aria-label={audioMuted ? 'Unmute commentary' : 'Mute commentary'}
                  className="text-ink-dim hover:text-ink transition-colors cursor-pointer"
                >
                  {audioMuted || volume === 0 ? (
                    <VolumeX size={13} aria-hidden="true" />
                  ) : (
                    <Volume2 size={13} aria-hidden="true" />
                  )}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={audioMuted ? 0 : volume}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    setVolume(next);
                    if (next > 0 && audioMuted) setAudioMuted(false);
                  }}
                  aria-label="Commentary track volume"
                  className="w-16 accent-[#ff3e00] h-1 bg-ink-faint cursor-pointer"
                />
              </div>
            </div>
          )}
        </div>
      ) : null}

      {/* Behind-the-Scenes Director Notes Beats (primary when no audio URL, optional companion when audio URL is active) */}
      {(!cleanUrl || showNotesWithAudio) && (
        <div
          className={`${cleanUrl ? 'mt-2' : ''} bg-[#0c0c0e] border border-ink-faint px-3.5 py-2.5 flex flex-col md:flex-row md:items-center justify-between gap-3`}
        >
          <div className="min-w-0 flex-1 border-l-2 border-accent pl-3 space-y-1">
            <div className="flex flex-wrap items-center gap-2 font-mono text-[0.58rem] uppercase tracking-[0.13em] text-ink-dim tabular-nums">
              <span className="text-accent">
                {activeBeat?.label || "Director's Note"}
              </span>
              {beats.length > 1 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    {String(activeBeatIdx + 1).padStart(2, '0')} / {String(beats.length).padStart(2, '0')}
                  </span>
                </>
              )}
              {!cleanUrl && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Live Readout Mode</span>
                </>
              )}
            </div>
            <p className="text-xs sm:text-[0.8rem] text-ink/90 leading-relaxed">
              {activeBeat?.text ||
                "No recorded commentary track has been attached to this Director's Cut yet. Add an audio URL in Studio Dashboard."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {beats.length > 1 && (
              <div className="inline-flex items-center border border-ink-faint">
                <button
                  type="button"
                  onClick={() => handleStepBeat(-1)}
                  aria-label="Previous director note beat"
                  className="inline-flex items-center justify-center min-w-[30px] min-h-[30px] text-ink-dim hover:text-ink hover:bg-[#19191d] transition-colors cursor-pointer"
                >
                  <ChevronLeft size={13} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => handleStepBeat(1)}
                  aria-label="Next director note beat"
                  className="inline-flex items-center justify-center min-w-[30px] min-h-[30px] text-ink-dim hover:text-ink hover:bg-[#19191d] border-l border-ink-faint transition-colors cursor-pointer"
                >
                  <ChevronRight size={13} aria-hidden="true" />
                </button>
              </div>
            )}

            {speechSupported && activeBeat && (
              <>
                <button
                  type="button"
                  onClick={cycleSpeechRate}
                  title="Adjust commentary narration speed"
                  className="min-h-[30px] px-2 font-mono text-[0.6rem] uppercase tracking-[0.08em] border border-ink-faint text-ink-dim hover:text-ink transition-colors cursor-pointer tabular-nums"
                >
                  {speechRate.toFixed(2).replace(/\.00$/, '')}x
                </button>
                <button
                  type="button"
                  onClick={handleToggleSpeech}
                  className={`inline-flex items-center gap-1.5 min-h-[30px] px-3 font-mono text-[0.62rem] uppercase tracking-[0.1em] border transition-colors cursor-pointer whitespace-nowrap ${
                    isSpeaking
                      ? 'bg-accent text-ink border-accent'
                      : 'bg-ink text-bg border-ink hover:bg-accent hover:border-accent hover:text-ink'
                  }`}
                >
                  {isSpeaking ? (
                    <>
                      <Square size={10} aria-hidden="true" />
                      <span>Stop</span>
                    </>
                  ) : (
                    <>
                      <Play size={11} aria-hidden="true" />
                      <span>Listen</span>
                    </>
                  )}
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
