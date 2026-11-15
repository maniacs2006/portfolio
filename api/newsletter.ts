import type { IncomingMessage } from 'node:http';
import type { VercelRequest, VercelResponse } from './contact.ts';

interface NewsletterPayload {
  email: string;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function parseBody(rawBody: unknown): Partial<NewsletterPayload> {
  if (!rawBody) return {};
  if (typeof rawBody === 'string') {
    try {
      return JSON.parse(rawBody) as Partial<NewsletterPayload>;
    } catch {
      return {};
    }
  }
  if (typeof rawBody === 'object') {
    return rawBody as Partial<NewsletterPayload>;
  }
  return {};
}

async function readStreamBody(req: IncomingMessage): Promise<Partial<NewsletterPayload>> {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 50_000) {
        req.destroy();
        resolve({});
      }
    });
    req.on('end', () => {
      if (!data) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(data) as Partial<NewsletterPayload>);
      } catch {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}

function sendJson(res: VercelResponse, statusCode: number, payload: unknown) {
  if ('status' in res && typeof res.status === 'function' && 'json' in res && typeof res.json === 'function') {
    res.status(statusCode).json(payload);
    return;
  }
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    sendJson(res, 204, null);
    return;
  }

  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed. Use POST.' });
    return;
  }

  const parsed = req.body !== undefined ? parseBody(req.body) : await readStreamBody(req);
  const email = typeof parsed.email === 'string' ? parsed.email.trim() : '';

  if (!email || !EMAIL_REGEX.test(email) || email.length > 254) {
    sendJson(res, 400, { error: 'Please provide a valid email address.' });
    return;
  }

  const recipientEmail = process.env.CONTACT_TO_EMAIL || 'maniacsaction2018@gmail.com';
  const forwardedOrigin =
    (typeof req.headers.origin === 'string' && req.headers.origin) ||
    (typeof req.headers.host === 'string' ? `https://${req.headers.host}` : 'https://localhost:3000');
  const forwardedReferer =
    (typeof req.headers.referer === 'string' && req.headers.referer) || `${forwardedOrigin}/`;

  try {
    const forwardResponse = await fetch(
      `https://formsubmit.co/ajax/${encodeURIComponent(recipientEmail)}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Origin: forwardedOrigin,
          Referer: forwardedReferer,
        },
        body: JSON.stringify({
          subscriber_email: email,
          source: 'Portfolio Dispatch Newsletter',
          _subject: `New Dispatch Subscriber — ${email}`,
          _replyto: email,
          _template: 'table',
        }),
      }
    );

    const result = (await forwardResponse.json().catch(() => ({}))) as {
      success?: string | boolean;
      message?: string;
    };

    const isSuccess =
      forwardResponse.ok && (result.success === true || result.success === 'true');

    if (!isSuccess) {
      console.error('Newsletter forward error:', forwardResponse.status, result);
      sendJson(res, 502, {
        error: result.message || 'Unable to register subscription right now. Please try again shortly.',
      });
      return;
    }

    sendJson(res, 200, {
      ok: true,
      message: 'Subscribed. Welcome to the Dispatch.',
    });
  } catch (error) {
    console.error('Newsletter serverless handler error:', error);
    sendJson(res, 500, { error: 'Unexpected server error while subscribing.' });
  }
}
