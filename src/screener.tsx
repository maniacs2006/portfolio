import { FormEvent, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { doc, getDoc } from 'firebase/firestore';
import { AlertCircle, ArrowLeft, Clock, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { db } from './lib/firebase';
import {
  deriveScreenerAccessKey,
  isScreenerExpired,
  resolveScreenerEmbed,
  type ScreenerMeta,
  type ScreenerPayload,
} from './utils/screener';
import { BreakableTitle } from './components/breakable-title';

export default function ScreenerRoom() {
  const { token = '' } = useParams<{ token: string }>();
  const [meta, setMeta] = useState<ScreenerMeta | null>(null);
  const [loadingMeta, setLoadingMeta] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const [passcode, setPasscode] = useState('');
  const [unlocking, setUnlocking] = useState(false);
  const [error, setError] = useState('');
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [payload, setPayload] = useState<ScreenerPayload | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoadingMeta(true);
    setNotFound(false);
    setPayload(null);
    setError('');
    setPasscode('');

    if (!token || !/^[a-zA-Z0-9_-]{12,64}$/.test(token)) {
      setLoadingMeta(false);
      setNotFound(true);
      return;
    }

    getDoc(doc(db, 'screenerMeta', token))
      .then((snap) => {
        if (cancelled) return;
        if (!snap.exists()) {
          setNotFound(true);
        } else {
          const data = snap.data();
          setMeta({
            title: String(data.title || 'Private Screener'),
            recipient: typeof data.recipient === 'string' ? data.recipient : '',
            expiresAt: typeof data.expiresAt === 'string' ? data.expiresAt : '',
            active: data.active === true,
          });
        }
        setLoadingMeta(false);
      })
      .catch(() => {
        if (cancelled) return;
        setNotFound(true);
        setLoadingMeta(false);
      });

    return () => {
      cancelled = true;
    };
  }, [token]);

  const expired = meta ? isScreenerExpired(meta.expiresAt) : false;

  const handleUnlock = async (e: FormEvent) => {
    e.preventDefault();
    if (!meta || !meta.active || expired) return;
    const trimmed = passcode.trim();
    if (trimmed.length < 4) {
      setError('Enter the screening passcode provided in your invitation.');
      return;
    }

    setUnlocking(true);
    setError('');

    // Gentle pacing after repeated wrong attempts
    if (failedAttempts >= 3) {
      await new Promise((resolve) => window.setTimeout(resolve, 900));
    }

    try {
      const accessKey = await deriveScreenerAccessKey(token, trimmed);
      const snap = await getDoc(doc(db, 'screenerPayloads', accessKey));

      if (!snap.exists()) {
        setFailedAttempts((n) => n + 1);
        setError('Invalid passcode or this screener link is no longer active.');
        return;
      }

      const data = snap.data();
      const loadedExpiry = typeof data.expiresAt === 'string' ? data.expiresAt : '';
      if (isScreenerExpired(loadedExpiry)) {
        setError('This screener link has expired. Request an updated link from the filmmaker.');
        return;
      }

      setPayload({
        token: String(data.token || token),
        title: String(data.title || meta.title),
        recipient: typeof data.recipient === 'string' ? data.recipient : meta.recipient,
        filmRef: typeof data.filmRef === 'string' ? data.filmRef : '',
        videoUrl: String(data.videoUrl || ''),
        runtime: typeof data.runtime === 'string' ? data.runtime : '',
        notes: typeof data.notes === 'string' ? data.notes : '',
        watermarkText: typeof data.watermarkText === 'string' ? data.watermarkText : '',
        expiresAt: loadedExpiry,
      });
      setFailedAttempts(0);
    } catch {
      setError('Unable to verify screener access right now. Please try again.');
    } finally {
      setUnlocking(false);
    }
  };

  const resolvedEmbed = payload ? resolveScreenerEmbed(payload.videoUrl) : null;

  return (
    <>
      <Helmet>
        <title>
          {meta ? `${meta.title} | Private Screener` : 'Private Screening Room | Hussain Ahmad'}
        </title>
        <meta name="robots" content="noindex,nofollow" />
      </Helmet>

      <div className="py-12 md:py-16 max-w-5xl min-h-[calc(100vh-140px)] flex flex-col justify-center">
        <div className="mb-8">
          <Link
            to="/"
            className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-[0.12em] text-ink-dim hover:text-ink transition-colors"
          >
            <ArrowLeft size={13} aria-hidden="true" />
            <span>Back to Portfolio</span>
          </Link>
        </div>

        {loadingMeta ? (
          <div className="bg-[#151518] border border-ink-faint p-10 font-mono text-xs uppercase tracking-[0.16em] text-ink-dim">
            Checking screener invitation...
          </div>
        ) : notFound || !meta ? (
          <div className="bg-[#151518] border border-ink-faint p-10 space-y-4 max-w-xl">
            <Lock size={22} className="text-accent" aria-hidden="true" />
            <h1 className="font-display text-2xl uppercase text-ink">
              Screener Link Unavailable
            </h1>
            <p className="text-sm text-ink-dim leading-relaxed">
              This private screening link does not exist or has been removed by the filmmaker. Reach out if you need a fresh invitation.
            </p>
            <Link
              to="/contact"
              className="inline-flex items-center min-h-[40px] px-5 py-2 font-mono text-xs uppercase tracking-[0.1em] border border-ink text-ink hover:bg-ink hover:text-bg transition-colors"
            >
              Contact Studio
            </Link>
          </div>
        ) : !meta.active || expired ? (
          <div className="bg-[#151518] border border-ink-faint p-10 space-y-4 max-w-xl">
            <Clock size={22} className="text-accent" aria-hidden="true" />
            <span className="font-mono text-[0.65rem] uppercase tracking-[0.16em] text-accent block">
              {expired ? 'Link Expired' : 'Screening Paused'}
            </span>
            <h1 className="font-display text-2xl uppercase text-ink leading-tight">
              <BreakableTitle text={meta.title} />
            </h1>
            <p className="text-sm text-ink-dim leading-relaxed">
              {expired
                ? `Access to this private screener ended on ${meta.expiresAt}. Contact the filmmaker to request an extended window.`
                : 'This private screening room is currently paused by the filmmaker.'}
            </p>
            <Link
              to="/contact"
              className="inline-flex items-center min-h-[40px] px-5 py-2 font-mono text-xs uppercase tracking-[0.1em] border border-ink text-ink hover:bg-ink hover:text-bg transition-colors"
            >
              Request Updated Link
            </Link>
          </div>
        ) : !payload ? (
          /* Passcode Gate */
          <div className="bg-[#151518] border border-ink-faint p-8 md:p-10 max-w-xl space-y-6">
            <div className="h-[2px] w-16 bg-accent" aria-hidden="true" />

            <div className="space-y-2.5">
              <span className="inline-flex items-center gap-2 font-mono text-[0.65rem] uppercase tracking-[0.16em] text-accent">
                <Lock size={12} aria-hidden="true" />
                <span>Private Festival Screener</span>
              </span>
              <h1 className="font-display text-[clamp(1.6rem,3.6vw,2.5rem)] uppercase tracking-[-0.03em] leading-[0.98] text-ink">
                <BreakableTitle text={meta.title} />
              </h1>
              {meta.recipient && (
                <p className="font-mono text-xs text-ink-dim uppercase tracking-[0.1em]">
                  Prepared for: <span className="text-ink">{meta.recipient}</span>
                </p>
              )}
              {meta.expiresAt && (
                <p className="font-mono text-[0.65rem] text-ink-dim tabular-nums uppercase tracking-[0.12em]">
                  Access valid through {meta.expiresAt}
                </p>
              )}
            </div>

            <form onSubmit={handleUnlock} className="space-y-4 pt-2 border-t border-ink-faint">
              <div>
                <label
                  htmlFor="screener-gate-passcode"
                  className="font-mono text-[0.65rem] uppercase tracking-[0.14em] text-ink-dim block mb-2"
                >
                  Enter Screening Passcode
                </label>
                <div className="relative">
                  <KeyRound
                    size={14}
                    className="text-ink-dim absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="screener-gate-passcode"
                    type="password"
                    required
                    autoComplete="off"
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    placeholder="XXXX-XXXX"
                    className="w-full bg-[#0c0c0e] border border-ink-faint pl-10 pr-4 py-3 font-mono text-sm tracking-[0.16em] uppercase text-ink focus:outline-none focus:border-accent"
                  />
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="flex items-center gap-2 p-3 bg-[#0c0c0e] border border-accent/60 font-mono text-xs text-accent"
                >
                  <AlertCircle size={14} className="shrink-0" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={unlocking}
                className="w-full min-h-[44px] px-5 py-3 font-mono text-xs uppercase tracking-[0.14em] bg-ink text-bg hover:bg-accent hover:text-ink transition-colors cursor-pointer disabled:opacity-60"
              >
                {unlocking ? 'Verifying Passcode...' : 'Unlock Private Screener'}
              </button>
            </form>
          </div>
        ) : (
          /* Unlocked Private Screening Room */
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-ink-faint pb-6">
              <div className="space-y-2">
                <span className="inline-flex items-center gap-2 font-mono text-[0.65rem] uppercase tracking-[0.16em] text-accent">
                  <ShieldCheck size={13} aria-hidden="true" />
                  <span>
                    Unlocked Screener
                    {payload.recipient ? ` · ${payload.recipient}` : ''}
                  </span>
                </span>
                <h1 className="font-display text-[clamp(1.75rem,3.6vw,2.75rem)] uppercase tracking-[-0.03em] leading-[0.96] text-ink">
                  <BreakableTitle text={payload.title} />
                </h1>
                <div className="flex flex-wrap items-center gap-3 font-mono text-[0.65rem] uppercase tracking-[0.12em] text-ink-dim tabular-nums">
                  {payload.filmRef && <span>{payload.filmRef}</span>}
                  {payload.runtime && (
                    <>
                      <span>·</span>
                      <span>{payload.runtime}</span>
                    </>
                  )}
                  {payload.expiresAt && (
                    <>
                      <span>·</span>
                      <span>Expires {payload.expiresAt}</span>
                    </>
                  )}
                  {resolvedEmbed && (
                    <>
                      <span>·</span>
                      <span>{resolvedEmbed.label}</span>
                    </>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setPayload(null);
                  setPasscode('');
                }}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-4 py-2 font-mono text-[0.65rem] uppercase tracking-[0.12em] border border-ink-faint text-ink-dim hover:text-ink hover:border-ink transition-colors cursor-pointer shrink-0"
              >
                <Lock size={12} aria-hidden="true" />
                <span>Lock Screener</span>
              </button>
            </div>

            <div className="relative aspect-video w-full bg-black border border-ink-faint overflow-hidden">
              {resolvedEmbed?.kind === 'video' ? (
                <video
                  src={resolvedEmbed.src}
                  controls
                  controlsList="nodownload"
                  playsInline
                  className="w-full h-full object-contain bg-black"
                />
              ) : resolvedEmbed?.kind === 'iframe' ? (
                <iframe
                  src={resolvedEmbed.src}
                  title={`${payload.title} private screener`}
                  className="absolute inset-0 w-full h-full border-0"
                  allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
                  allowFullScreen
                />
              ) : (
                <div className="flex items-center justify-center h-full font-mono text-xs text-ink-dim">
                  Playback source unavailable.
                </div>
              )}

              {payload.watermarkText && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none select-none absolute top-4 right-4 px-2.5 py-1 bg-black/35 font-mono text-[0.58rem] uppercase tracking-[0.16em] text-ink/50"
                >
                  {payload.watermarkText}
                </div>
              )}
            </div>

            {payload.notes && (
              <div className="bg-[#151518] border border-ink-faint p-6 space-y-2">
                <span className="font-mono text-[0.65rem] uppercase tracking-[0.14em] text-accent block">
                  Director&apos;s Screening Note
                </span>
                <p className="text-sm text-ink/85 leading-relaxed whitespace-pre-line max-w-[68ch]">
                  {payload.notes}
                </p>
              </div>
            )}

            <p className="font-mono text-[0.6rem] uppercase tracking-[0.14em] text-ink-dim">
              Confidential preview copy intended solely for invited viewers. Please do not redistribute or share this passcode.
            </p>
          </div>
        )}
      </div>
    </>
  );
}
