import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Download, QrCode, X } from 'lucide-react';

interface QrCodeModalProps {
  isOpen: boolean;
  url: string;
  title: string;
  subtitle?: string;
  downloadName?: string;
  onClose: () => void;
}

function sanitizeFileName(raw: string): string {
  return (
    raw
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'share-qr'
  );
}

export default function QrCodeModal({
  isOpen,
  url,
  title,
  subtitle,
  downloadName,
  onClose,
}: QrCodeModalProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const [renderError, setRenderError] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setCopied(false);
    setRenderError(false);

    const prevActive = document.activeElement as HTMLElement | null;
    const focusTimer = window.setTimeout(() => closeBtnRef.current?.focus(), 10);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown, true);
      if (prevActive && typeof prevActive.focus === 'function') {
        prevActive.focus();
      }
    };
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen || !url || !canvasRef.current) return;
    let cancelled = false;
    setRenderError(false);

    QRCode.toCanvas(
      canvasRef.current,
      url,
      {
        width: 248,
        margin: 2,
        errorCorrectionLevel: 'M',
        color: {
          dark: '#0c0c0e',
          light: '#f7f7f8',
        },
      },
      (err) => {
        if (!cancelled && err) {
          setRenderError(true);
        }
      }
    );

    return () => {
      cancelled = true;
    };
  }, [isOpen, url]);

  if (!isOpen) return null;

  const handleCopy = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2000);
        return;
      }
    } catch {
      // Fallback below
    }
    try {
      const textarea = document.createElement('textarea');
      textarea.value = url;
      textarea.setAttribute('readonly', '');
      textarea.className = 'sr-only';
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      if (ok) {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2000);
      }
    } catch {
      // Ignore copy failure
    }
  };

  const handleDownload = () => {
    if (!canvasRef.current) return;
    try {
      const dataUrl = canvasRef.current.toDataURL('image/png');
      const link = document.createElement('a');
      link.href = dataUrl;
      link.download = `${sanitizeFileName(downloadName || title)}-qr.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch {
      // Ignore download failure
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-[#0c0c0e]/88 backdrop-blur-sm p-4"
    >
      <div className="teaser-modal-panel bg-[#151518] border border-ink-faint w-full max-w-sm shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-ink-faint bg-[#121215] flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 font-mono text-[0.6rem] uppercase tracking-[0.14em] text-accent mb-1">
              <QrCode size={11} aria-hidden="true" />
              <span>Shareable QR Code</span>
            </div>
            <h2
              id="qr-modal-title"
              className="font-display text-sm sm:text-base uppercase tracking-[0.02em] text-ink truncate"
            >
              {title}
            </h2>
            {subtitle && (
              <p className="font-mono text-[0.6rem] text-ink-dim mt-1 leading-relaxed">
                {subtitle}
              </p>
            )}
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close QR code dialog"
            className="inline-flex items-center justify-center min-w-[34px] min-h-[34px] border border-ink-faint text-ink-dim hover:text-ink hover:border-ink transition-colors cursor-pointer shrink-0"
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>

        <div className="p-6 flex flex-col items-center gap-5">
          <div className="bg-[#f7f7f8] p-3 border border-ink-faint shadow-inner">
            {renderError ? (
              <div className="w-[248px] h-[248px] flex items-center justify-center text-center px-4 font-mono text-xs text-[#0c0c0e]">
                Unable to render QR code for this link.
              </div>
            ) : (
              <canvas
                ref={canvasRef}
                width={248}
                height={248}
                aria-label={`QR code linking to ${title}`}
                className="block w-[220px] h-[220px] sm:w-[248px] sm:h-[248px]"
              />
            )}
          </div>

          <div className="w-full bg-[#0c0c0e] border border-ink-faint px-3 py-2 font-mono text-[0.6rem] text-ink-dim truncate">
            {url}
          </div>

          <div className="w-full grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => void handleCopy()}
              className={`inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 py-2 font-mono text-[0.64rem] uppercase tracking-[0.1em] border transition-colors cursor-pointer whitespace-nowrap ${
                copied
                  ? 'border-accent bg-accent/15 text-accent'
                  : 'border-ink-faint text-ink-dim hover:text-ink hover:border-ink'
              }`}
            >
              {copied ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
              <span>{copied ? 'Copied' : 'Copy Link'}</span>
            </button>
            <button
              type="button"
              onClick={handleDownload}
              disabled={renderError}
              className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 py-2 font-mono text-[0.64rem] uppercase tracking-[0.1em] bg-ink text-bg hover:bg-accent hover:text-ink transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <Download size={12} aria-hidden="true" />
              <span>Save PNG</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
