import { useState, FormEvent } from 'react';
import { CheckCircle2, AlertCircle, ArrowUpRight } from 'lucide-react';
import { collection, addDoc, serverTimestamp } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';

export default function Newsletter() {
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<'idle' | 'submitting' | 'success' | 'error'>('idle');
  const [feedback, setFeedback] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed) || trimmed.length > 254) {
      setStatus('error');
      setFeedback('Please enter a valid email address.');
      return;
    }

    setStatus('submitting');
    setFeedback('');

    try {
      try {
        await addDoc(collection(db, 'newsletterSubscribers'), {
          email: trimmed,
          source: 'Dispatch Footer',
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, 'newsletterSubscribers');
      }

      // Best-effort keyless email notification alongside database persistence
      void fetch('/api/newsletter', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ email: trimmed }),
      }).catch(() => undefined);

      setStatus('success');
      setFeedback('Subscribed. Welcome to the Dispatch.');
      setEmail('');
    } catch {
      setStatus('error');
      setFeedback('Could not complete signup right now. Please try again.');
    }
  };

  return (
    <div>
      <h3 className="font-display uppercase text-3xl mb-3">Dispatch</h3>
      <p className="text-[0.9rem] text-ink-dim leading-relaxed max-w-md">
        Join the mailing list for new short film releases, production notes, and screening updates.
      </p>

      <form onSubmit={handleSubmit} className="flex items-center gap-3 mt-7 border-b-2 border-ink py-2">
        <label htmlFor="dispatch-email" className="sr-only">
          Email address
        </label>
        <input
          id="dispatch-email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="YOUR EMAIL ADDRESS"
          required
          maxLength={254}
          autoComplete="email"
          className="flex-1 min-w-0 bg-transparent border-0 text-ink font-mono text-sm md:text-base focus:outline-none placeholder:text-ink-dim"
        />
        <button
          type="submit"
          disabled={status === 'submitting'}
          className="bg-transparent text-ink border-0 font-mono uppercase text-xs tracking-[0.18em] cursor-pointer hover:text-accent transition-colors whitespace-nowrap shrink-0 min-h-[40px] px-2 disabled:opacity-50"
        >
          {status === 'submitting' ? 'Sending...' : 'Subscribe'}
        </button>
      </form>

      {status === 'success' && (
        <div role="status" className="mt-4 flex items-center gap-2 font-mono text-xs text-ink">
          <CheckCircle2 size={15} className="text-ink shrink-0" aria-hidden="true" />
          <span>{feedback}</span>
        </div>
      )}

      {status === 'error' && (
        <div role="alert" className="mt-4 flex items-center gap-2 font-mono text-xs text-accent">
          <AlertCircle size={15} className="text-accent shrink-0" aria-hidden="true" />
          <span>{feedback}</span>
        </div>
      )}

      <div className="mt-4">
        <a
          href="https://substack.com/@hussainwithacybershot"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 font-mono text-[0.68rem] uppercase tracking-[0.14em] text-ink-dim hover:text-ink transition-colors"
        >
          <span>Or read essays directly on Substack</span>
          <ArrowUpRight size={12} aria-hidden="true" />
        </a>
      </div>
    </div>
  );
}
