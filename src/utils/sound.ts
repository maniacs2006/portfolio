const UI_SOUND_STORAGE_KEY = 'portfolio:ui-sound-enabled';

let sharedAudioContext: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioContext) {
    try {
      sharedAudioContext = new AudioCtx();
    } catch {
      return null;
    }
  }
  return sharedAudioContext;
}

export function readUiSoundEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(UI_SOUND_STORAGE_KEY);
    if (raw === '0' || raw === 'false') return false;
    if (raw === '1' || raw === 'true') return true;
  } catch {
    // Ignore storage access errors
  }
  return true;
}

const UI_SOUND_EVENT = 'portfolio:ui-sound-change';

export function writeUiSoundEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(UI_SOUND_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // Ignore storage write errors
  }
  try {
    window.dispatchEvent(new CustomEvent<boolean>(UI_SOUND_EVENT, { detail: enabled }));
  } catch {
    // Ignore event dispatch failures
  }
}

export function subscribeUiSoundChange(listener: (enabled: boolean) => void): () => void {
  if (typeof window === 'undefined') return () => undefined;

  const onCustomEvent = (e: Event) => {
    const detail = (e as CustomEvent<boolean>).detail;
    listener(typeof detail === 'boolean' ? detail : readUiSoundEnabled());
  };

  const onStorage = (e: StorageEvent) => {
    if (e.key === UI_SOUND_STORAGE_KEY) {
      listener(readUiSoundEnabled());
    }
  };

  window.addEventListener(UI_SOUND_EVENT, onCustomEvent);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(UI_SOUND_EVENT, onCustomEvent);
    window.removeEventListener('storage', onStorage);
  };
}

export type ArchiveClickVariant = 'tab' | 'view';

/**
 * Synthesizes a subtle, organic mechanical-shutter acoustic click using the
 * Web Audio API. Designed to stay warm and unobtrusive with zero external assets.
 */
export function playArchiveClick(
  variant: ArchiveClickVariant = 'tab',
  enabledOverride?: boolean
): void {
  const isEnabled = enabledOverride !== undefined ? enabledOverride : readUiSoundEnabled();
  if (!isEnabled) return;

  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }

    const now = ctx.currentTime;
    const isViewSwitch = variant === 'view';

    // Layer 1: Short filtered-noise mechanical detent transient
    const noiseDuration = isViewSwitch ? 0.022 : 0.015;
    const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * noiseDuration));
    const noiseBuffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const channelData = noiseBuffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      const env = Math.pow(1 - i / sampleCount, 2.2);
      channelData[i] = (Math.random() * 2 - 1) * env;
    }

    const noiseSource = ctx.createBufferSource();
    noiseSource.buffer = noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(isViewSwitch ? 1850 : 2550, now);
    filter.Q.setValueAtTime(isViewSwitch ? 2.4 : 2.9, now);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.0001, now);
    noiseGain.gain.linearRampToValueAtTime(isViewSwitch ? 0.055 : 0.042, now + 0.0015);
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + noiseDuration);

    noiseSource.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(ctx.destination);
    noiseSource.start(now);
    noiseSource.stop(now + noiseDuration + 0.005);

    // Layer 2: Soft warm acoustic body resonance
    const bodyOsc = ctx.createOscillator();
    bodyOsc.type = 'triangle';
    bodyOsc.frequency.setValueAtTime(isViewSwitch ? 195 : 240, now);
    bodyOsc.frequency.exponentialRampToValueAtTime(isViewSwitch ? 72 : 98, now + (isViewSwitch ? 0.045 : 0.032));

    const bodyGain = ctx.createGain();
    bodyGain.gain.setValueAtTime(0.0001, now);
    bodyGain.gain.linearRampToValueAtTime(isViewSwitch ? 0.048 : 0.032, now + 0.002);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, now + (isViewSwitch ? 0.05 : 0.036));

    bodyOsc.connect(bodyGain);
    bodyGain.connect(ctx.destination);
    bodyOsc.start(now);
    bodyOsc.stop(now + (isViewSwitch ? 0.06 : 0.045));
  } catch {
    // Fail silently if audio graph cannot start
  }
}
