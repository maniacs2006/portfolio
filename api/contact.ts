import type { IncomingMessage, ServerResponse } from 'node:http';

export interface VercelRequest extends IncomingMessage {
  body?: unknown;
  query?: Record<string, string | string[]>;
  cookies?: Record<string, string>;
}

export interface VercelResponse extends ServerResponse {
  status: (statusCode: number) => VercelResponse;
  json: (body: unknown) => VercelResponse;
  send: (body: unknown) => VercelResponse;
}

interface ContactPayload {
  name: string;
  email: string;
  category?: string;
  message: string;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function parseBody(rawBody: unknown): Partial<ContactPayload> {
  if (!rawBody) return {};
  if (typeof rawBody === 'string') {
    try {
      return JSON.parse(rawBody) as Partial<ContactPayload>;
    } catch {
      return {};
    }
  }
  if (typeof rawBody === 'object') {
    return rawBody as Partial<ContactPayload>;
  }
  return {};
}

async function readStreamBody(req: IncomingMessage): Promise<Partial<ContactPayload>> {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 100_000) {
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
        resolve(JSON.parse(data) as Partial<ContactPayload>);
      } catch {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}

function sendJson(res: VercelResponse | ServerResponse, statusCode: number, payload: unknown) {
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
  const name = typeof parsed.name === 'string' ? parsed.name.trim() : '';
  const email = typeof parsed.email === 'string' ? parsed.email.trim() : '';
  const category =
    typeof parsed.category === 'string' ? parsed.category.trim().slice(0, 60) : '';
  const message = typeof parsed.message === 'string' ? parsed.message.trim() : '';

  if (!name || name.length < 2 || name.length > 120) {
    sendJson(res, 400, { error: 'Please provide your name (2–120 characters).' });
    return;
  }

  if (!email || !EMAIL_REGEX.test(email) || email.length > 254) {
    sendJson(res, 400, { error: 'Please provide a valid email address.' });
    return;
  }

  if (!message || message.length < 10 || message.length > 5000) {
    sendJson(res, 400, { error: 'Please enter a message between 10 and 5000 characters.' });
    return;
  }

  const recipientEmail = process.env.CONTACT_TO_EMAIL || 'maniacsaction2018@gmail.com';
  const forwardedOrigin =
    (typeof req.headers.origin === 'string' && req.headers.origin) ||
    (typeof req.headers.host === 'string' ? `https://${req.headers.host}` : 'https://localhost:3000');
  const forwardedReferer =
    (typeof req.headers.referer === 'string' && req.headers.referer) || `${forwardedOrigin}/contact`;

  const subjectLine = category
    ? `Film Portfolio Inquiry [${category}] — ${name}`
    : `Film Portfolio Inquiry — ${name}`;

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
          name,
          email,
          category: category || 'General',
          message,
          _subject: subjectLine,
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
      console.error('Email forward error:', forwardResponse.status, result);
      sendJson(res, 502, {
        error: result.message || 'Unable to forward inquiry right now. Please try again shortly.',
      });
      return;
    }

    sendJson(res, 200, {
      ok: true,
      message: 'Thank you. Your inquiry has been forwarded.',
    });
  } catch (error) {
    console.error('Contact serverless handler error:', error);
    sendJson(res, 500, { error: 'Unexpected server error while forwarding your inquiry.' });
  }
}
