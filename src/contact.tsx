import { Helmet } from 'react-helmet-async';
import ContactForm from './components/contact-form';

export default function Contact() {
  return (
    <>
      <Helmet>
        <title>Hussain Ahmad | Contact</title>
        <meta
          name="description"
          content="Get in touch with Hussain Ahmad for directing inquiries, script consultations, or general questions."
        />
      </Helmet>
      <div className="max-w-2xl py-16 min-h-[calc(100vh-80px)] snap-start">
        <div className="mb-12">
          <span className="font-mono text-xs text-accent uppercase tracking-[0.18em] block mb-4">
            Inquiries
          </span>
          <h2 className="font-display text-[clamp(2.5rem,7vw,5.25rem)] leading-[0.88] tracking-[-0.05em] uppercase mb-5 text-balance">
            Contact
          </h2>
          <p className="max-w-[520px] text-[1.05rem] text-ink-dim leading-relaxed">
            For directing inquiries, script consultations, or narrative collaborations, send a direct note below.
          </p>
        </div>

        <ContactForm />
      </div>
    </>
  );
}
