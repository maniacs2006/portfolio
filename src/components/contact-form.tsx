import { useState, FormEvent } from 'react';
import { CheckCircle2, AlertCircle, Send } from 'lucide-react';
import { collection, addDoc, serverTimestamp } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';

export const INQUIRY_CATEGORIES = [
  {
    value: 'Directing',
    placeholder: 'Share project scope, treatment link, target shoot dates, and location...',
  },
  {
    value: 'Script Consultation',
    placeholder: 'Tell me about your screenplay draft, page count, genre, and feedback goals...',
  },
  {
    value: 'Festival / Screening',
    placeholder: 'Include festival or venue name, screening dates, and format requirements...',
  },
  {
    value: 'Press / Interview',
    placeholder: 'Share publication name, story angle, deadline, and preferred interview format...',
  },
  {
    value: 'Collaboration',
    placeholder: 'Outline your idea, creative role, and how you envision working together...',
  },
  {
    value: 'General',
    placeholder: 'Write your message or question here...',
  },
] as const;

export type InquiryCategory = (typeof INQUIRY_CATEGORIES)[number]['value'];

interface ContactFormProps {
  endpoint?: string;
}

export default function ContactForm({ endpoint = '/api/contact' }: ContactFormProps) {
  const [category, setCategory] = useState<InquiryCategory>('Directing');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [status, setStatus] = useState<'idle' | 'submitting' | 'success' | 'error'>('idle');
  const [feedback, setFeedback] = useState('');

  const activeCategoryConfig =
    INQUIRY_CATEGORIES.find((item) => item.value === category) ?? INQUIRY_CATEGORIES[0];

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    const trimmedMessage = message.trim();

    if (trimmedName.length < 2 || trimmedName.length > 120) {
      setStatus('error');
      setFeedback('Please provide your name (2–120 characters).');
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail) || trimmedEmail.length > 254) {
      setStatus('error');
      setFeedback('Please provide a valid email address.');
      return;
    }

    if (trimmedMessage.length < 10 || trimmedMessage.length > 5000) {
      setStatus('error');
      setFeedback('Please enter a message between 10 and 5000 characters.');
      return;
    }

    setStatus('submitting');
    setFeedback('');

    try {
      try {
        await addDoc(collection(db, 'contactMessages'), {
          name: trimmedName,
          email: trimmedEmail,
          category,
          message: trimmedMessage,
          isRead: false,
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, 'contactMessages');
      }

      // Best-effort keyless email notification alongside database persistence
      void fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          name: trimmedName,
          email: trimmedEmail,
          category,
          message: trimmedMessage,
        }),
      }).catch(() => undefined);

      setStatus('success');
      setFeedback(`Thank you. Your ${category.toLowerCase()} inquiry has been saved to the studio inbox.`);
      setName('');
      setEmail('');
      setMessage('');
    } catch {
      setStatus('error');
      setFeedback('Unable to send your inquiry right now. Please try again.');
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-6" noValidate={false}>
      <fieldset className="flex flex-col gap-2.5">
        <legend className="font-mono text-xs tracking-[0.12em] uppercase text-ink-dim mb-1">
          Inquiry Type
        </legend>
        <div
          role="radiogroup"
          aria-label="Inquiry category"
          className="grid grid-cols-2 sm:grid-cols-3 gap-2"
        >
          {INQUIRY_CATEGORIES.map((item) => {
            const isSelected = category === item.value;
            return (
              <button
                key={item.value}
                type="button"
                role="radio"
                aria-checked={isSelected}
                onClick={() => setCategory(item.value)}
                className={`min-h-[40px] px-3 py-2 text-left font-mono text-[0.65rem] uppercase tracking-[0.09em] border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent ${
                  isSelected
                    ? 'bg-ink text-bg border-ink'
                    : 'bg-[#151518] border-ink-faint text-ink-dim hover:text-ink hover:border-ink/40'
                }`}
              >
                {item.value}
              </button>
            );
          })}
        </div>
      </fieldset>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
        <div className="flex flex-col gap-2">
          <label htmlFor="contact-name" className="font-mono text-xs tracking-[0.12em] uppercase text-ink-dim">
            Name
          </label>
          <input
            type="text"
            id="contact-name"
            name="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            minLength={2}
            maxLength={120}
            autoComplete="name"
            className="bg-[#151518] border border-ink-faint px-4 py-3.5 text-sm text-ink focus:outline-none focus-visible:border-ink transition-colors font-mono placeholder:text-ink-dim/60"
            placeholder="Your full name"
          />
        </div>

        <div className="flex flex-col gap-2">
          <label htmlFor="contact-email" className="font-mono text-xs tracking-[0.12em] uppercase text-ink-dim">
            Email
          </label>
          <input
            type="email"
            id="contact-email"
            name="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            maxLength={254}
            autoComplete="email"
            className="bg-[#151518] border border-ink-faint px-4 py-3.5 text-sm text-ink focus:outline-none focus-visible:border-ink transition-colors font-mono placeholder:text-ink-dim/60"
            placeholder="you@example.com"
          />
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor="contact-message" className="font-mono text-xs tracking-[0.12em] uppercase text-ink-dim">
          Message · {category}
        </label>
        <textarea
          id="contact-message"
          name="message"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          required
          minLength={10}
          maxLength={5000}
          rows={6}
          className="bg-[#151518] border border-ink-faint px-4 py-3.5 text-sm text-ink focus:outline-none focus-visible:border-ink transition-colors resize-y font-mono placeholder:text-ink-dim/60"
          placeholder={activeCategoryConfig.placeholder}
        />
      </div>

      <div className="pt-2">
        <button
          type="submit"
          disabled={status === 'submitting'}
          className="inline-flex items-center gap-2.5 min-h-[44px] font-mono text-bg bg-ink border border-ink px-6 py-3 text-xs uppercase tracking-[0.12em] hover:bg-accent hover:border-accent hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent transition-colors duration-200 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Send size={14} aria-hidden="true" />
          <span>{status === 'submitting' ? 'Sending...' : `Send ${category} Inquiry`}</span>
        </button>
      </div>

      {status === 'success' && (
        <div
          role="status"
          className="flex items-start gap-3 p-4 bg-[#151518] border border-ink/30 text-sm text-ink font-mono"
        >
          <CheckCircle2 size={18} className="text-ink shrink-0 mt-0.5" aria-hidden="true" />
          <span>{feedback}</span>
        </div>
      )}

      {status === 'error' && (
        <div
          role="alert"
          className="flex items-start gap-3 p-4 bg-[#151518] border border-accent/60 text-sm text-accent font-mono"
        >
          <AlertCircle size={18} className="text-accent shrink-0 mt-0.5" aria-hidden="true" />
          <span>{feedback}</span>
        </div>
      )}
    </form>
  );
}
