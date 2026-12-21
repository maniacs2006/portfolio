import { useState } from 'react';
import { Helmet } from 'react-helmet-async';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Clock, Copy, Check, Mail, FileText } from 'lucide-react';
import ContactForm from './components/contact-form';

const DIRECT_EMAIL = 'maniacsaction2018@gmail.com';

const DIRECT_CHANNELS = [
  {
    label: 'YouTube',
    handle: '@HussainwithaCyber-shot',
    href: 'https://www.youtube.com/@HussainwithaCyber-shot/featured',
  },
  {
    label: 'Substack',
    handle: '@hussainwithacybershot',
    href: 'https://substack.com/@hussainwithacybershot',
  },
  {
    label: 'Letterboxd',
    handle: 'hussainrates5_5',
    href: 'https://letterboxd.com/hussainrates5_5/',
  },
  {
    label: 'Instagram',
    handle: '@hussainwithacybershot',
    href: 'https://www.instagram.com/hussainwithacybershot',
  },
  {
    label: 'Linktree',
    handle: 'All Releases & Links',
    href: 'https://linktr.ee/hussainwithacybershot',
  },
];

export default function Contact() {
  const [emailCopied, setEmailCopied] = useState(false);

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(DIRECT_EMAIL);
      setEmailCopied(true);
      window.setTimeout(() => setEmailCopied(false), 2400);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  return (
    <>
      <Helmet>
        <title>Contact Hussain Ahmad – Directing &amp; Festival Inquiries</title>
        <meta
          name="description"
          content="Reach Hussain Ahmad for narrative directing, editing collaborations, script notes, festival screenings, and press requests."
        />
        <link
          rel="canonical"
          href={typeof window !== 'undefined' ? `${window.location.origin}/contact` : '/contact'}
        />
        <meta property="og:type" content="website" />
        <meta property="og:title" content="Contact Hussain Ahmad – Directing & Festival Inquiries" />
        <meta
          property="og:description"
          content="Available for narrative directing, script consultations, festival screenings, and press requests."
        />
        <meta
          property="og:url"
          content={typeof window !== 'undefined' ? `${window.location.origin}/contact` : '/contact'}
        />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content="Contact Hussain Ahmad – Directing & Festival Inquiries" />
        <meta
          name="twitter:description"
          content="Available for narrative directing, script consultations, festival screenings, and press requests."
        />
        <script type="application/ld+json">
          {JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'ContactPage',
            name: 'Contact Hussain Ahmad',
            url: typeof window !== 'undefined' ? `${window.location.origin}/contact` : '/contact',
            description:
              'Directing, script consultation, festival screening, and press inquiry desk.',
          })}
        </script>
      </Helmet>

      <div className="max-w-5xl py-12 md:py-16 min-h-[calc(100vh-80px)] snap-start">
        <div className="mb-12 pb-8 border-b border-ink-faint">
          <span className="font-mono text-xs text-accent uppercase tracking-[0.18em] block mb-4">
            Inquiries &amp; Bookings
          </span>
          <h2 className="font-display text-[clamp(2.5rem,7vw,5.25rem)] leading-[0.88] tracking-[-0.05em] uppercase mb-5 text-balance">
            Contact
          </h2>
          <p className="max-w-[580px] text-[1.05rem] text-ink-dim leading-relaxed">
            Available for narrative directing, script consultations, festival screenings, and press inquiries. Select an inquiry type below so your message routes straight to the studio desk.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
          {/* Primary Inquiry Form */}
          <div className="lg:col-span-7">
            <ContactForm />
          </div>

          {/* Availability & Direct Channels Rail */}
          <aside className="lg:col-span-5 flex flex-col gap-6">
            {/* Availability Status */}
            <div className="bg-[#151518] border border-ink-faint p-6 space-y-4">
              <div className="flex items-center justify-between gap-3 pb-3 border-b border-ink-faint">
                <span className="font-mono text-[0.65rem] uppercase tracking-[0.14em] text-ink-dim">
                  Availability
                </span>
                <span className="font-mono text-[0.62rem] uppercase tracking-[0.12em] text-accent">
                  Open · 2026
                </span>
              </div>

              <div className="space-y-3 font-mono text-xs">
                <div className="flex items-start gap-2.5 text-ink">
                  <Clock size={14} className="text-ink-dim shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="space-y-1">
                    <p className="text-ink">Booking 2026 Productions</p>
                    <p className="text-[0.68rem] text-ink-dim leading-relaxed">
                      Short film directing, editing collaborations, and remote script notes. Typical reply within 48 hours.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Direct Email Row */}
            <div className="bg-[#151518] border border-ink-faint p-6 space-y-3">
              <span className="font-mono text-[0.65rem] uppercase tracking-[0.14em] text-ink-dim block">
                Direct Email
              </span>
              <div className="flex items-center justify-between gap-3">
                <a
                  href={`mailto:${DIRECT_EMAIL}`}
                  className="inline-flex items-center gap-2 font-mono text-xs text-ink hover:text-accent transition-colors min-w-0 truncate"
                >
                  <Mail size={13} className="shrink-0 text-ink-dim" aria-hidden="true" />
                  <span className="truncate">{DIRECT_EMAIL}</span>
                </a>
                <button
                  type="button"
                  onClick={() => void handleCopyEmail()}
                  className="inline-flex items-center gap-1.5 min-h-[34px] px-3 font-mono text-[0.62rem] uppercase tracking-[0.1em] border border-ink-faint text-ink-dim hover:text-ink hover:border-ink transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  {emailCopied ? (
                    <Check size={12} className="text-accent" aria-hidden="true" />
                  ) : (
                    <Copy size={12} aria-hidden="true" />
                  )}
                  <span>{emailCopied ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            </div>

            {/* Direct Social & Release Channels */}
            <div className="bg-[#151518] border border-ink-faint divide-y divide-ink-faint">
              <div className="px-6 py-3.5 font-mono text-[0.65rem] uppercase tracking-[0.14em] text-ink-dim">
                Direct Channels
              </div>
              {DIRECT_CHANNELS.map((channel) => (
                <a
                  key={channel.label}
                  href={channel.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-6 py-3.5 flex items-center justify-between gap-4 hover:bg-[#19191d] transition-colors group"
                >
                  <div className="min-w-0">
                    <div className="font-mono text-xs uppercase tracking-[0.1em] text-ink group-hover:text-accent transition-colors">
                      {channel.label}
                    </div>
                    <div className="font-mono text-[0.65rem] text-ink-dim truncate mt-0.5">
                      {channel.handle}
                    </div>
                  </div>
                  <ArrowUpRight
                    size={14}
                    className="text-ink-dim group-hover:text-ink shrink-0 transition-colors"
                    aria-hidden="true"
                  />
                </a>
              ))}
            </div>

            {/* Press Kit Link */}
            <Link
              to="/about#press-kit"
              className="bg-[#121215] border border-ink-faint p-5 flex items-center justify-between gap-4 hover:border-ink/50 transition-colors group"
            >
              <div className="flex items-center gap-3 min-w-0">
                <FileText size={16} className="text-accent shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <div className="font-mono text-xs uppercase tracking-[0.1em] text-ink">
                    Festival &amp; Press Kit
                  </div>
                  <div className="font-mono text-[0.65rem] text-ink-dim mt-0.5">
                    Approved bio, laurels, and gear list
                  </div>
                </div>
              </div>
              <ArrowUpRight
                size={14}
                className="text-ink-dim group-hover:text-ink shrink-0 transition-colors"
                aria-hidden="true"
              />
            </Link>
          </aside>
        </div>
      </div>
    </>
  );
}
