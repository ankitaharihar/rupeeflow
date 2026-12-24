import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { GoogleGenAI } from '@google/genai';
import nodemailer from 'nodemailer';

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const rootDir = import.meta.dirname;
const distDir = path.resolve(rootDir, 'dist');
const publicDir = path.resolve(rootDir, 'public');
const isDevFlag = process.argv.includes('--dev');
const isProd =
  !isDevFlag &&
  (process.env.NODE_ENV === 'production' || fs.existsSync(path.join(distDir, 'index.html')));

const ALLOWED_CATEGORIES = [
  'Food',
  'Transport',
  'Shopping',
  'Bills',
  'Health',
  'Fun',
  'Education',
  'Loan',
  'Other',
] as const;

const DATE_PATTERN = /^(19|20|21)\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const MAX_SMS_LENGTH = 1500;
const MAX_AMOUNT = 100_000_000;
const MAX_MERCHANT_LENGTH = 120;
const NOT_SPENDING_MESSAGE = "This doesn't look like a spending SMS";

// Initialize Firebase Admin solely with projectId (no IAM required for verifyIdToken)
let firebaseProjectId = '';
try {
  const rawConfig = JSON.parse(
    fs.readFileSync(path.join(rootDir, 'firebase-applet-config.json'), 'utf8')
  ) as { projectId?: unknown };
  if (
    typeof rawConfig.projectId === 'string' &&
    rawConfig.projectId.trim() &&
    rawConfig.projectId !== 'remixed-project-id'
  ) {
    firebaseProjectId = rawConfig.projectId.trim();
  }
} catch {
  firebaseProjectId = '';
}

const adminApp = firebaseProjectId
  ? getApps().length
    ? getApp()
    : initializeApp({ projectId: firebaseProjectId })
  : null;

// Per-user in-memory rate limit keyed by verified Firebase UID (no SMS content stored)
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 20;
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function isUserRateLimited(uid: string): boolean {
  const now = Date.now();
  const bucket = rateBuckets.get(uid);
  if (!bucket || now >= bucket.resetAt) {
    rateBuckets.set(uid, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    if (rateBuckets.size > 500) {
      for (const [key, val] of rateBuckets) {
        if (now >= val.resetAt) rateBuckets.delete(key);
      }
    }
    return false;
  }
  bucket.count += 1;
  return bucket.count > RATE_LIMIT_MAX_REQUESTS;
}

interface AuthenticatedRequest extends Request {
  userId?: string;
  userEmail?: string;
  userEmailVerified?: boolean;
  userName?: string;
}

async function requireFirebaseUser(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      valid: false,
      error: 'Authentication required. Please sign in with Google.',
    });
    return;
  }

  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken) {
    res.status(401).json({
      valid: false,
      error: 'Authentication required. Please sign in with Google.',
    });
    return;
  }

  if (!adminApp) {
    res.status(503).json({
      valid: false,
      error: 'Authentication verification is unavailable right now.',
    });
    return;
  }

  try {
    const decoded = await getAuth(adminApp).verifyIdToken(idToken);
    if (!decoded.uid) {
      res.status(401).json({
        valid: false,
        error: 'Invalid sign-in token. Please sign in again.',
      });
      return;
    }
    req.userId = decoded.uid;
    req.userEmail = typeof decoded.email === 'string' ? decoded.email.trim() : undefined;
    req.userEmailVerified = decoded.email_verified === true;
    req.userName = typeof decoded.name === 'string' ? decoded.name.trim() : undefined;
    next();
  } catch {
    res.status(401).json({
      valid: false,
      error: 'Invalid or expired sign-in token. Please sign in again.',
    });
  }
}

function maskAccountNumbers(input: string): string {
  // Mask labeled account / card numbers (e.g., "A/c XX1234", "Acct 9876543210", "Card ending 4321")
  let masked = input.replace(
    /\b(a\/c|ac|acct|account|card)\s*(?:no\.?|number|ending(?:\s+with)?|in)?\s*[:\-]?\s*[x*]*([0-9x*]{3,20})\b/gi,
    (_match, label: string, rawDigits: string) => {
      const digitsOnly = rawDigits.replace(/\D/g, '');
      const tail = digitsOnly.length >= 4 ? digitsOnly.slice(-4) : digitsOnly;
      return `${label} ${tail ? `XXXX${tail}` : 'XXXX'}`;
    }
  );

  // Mask bare long digit sequences (8-18 digits: account/card/UTR/ref numbers)
  masked = masked.replace(/\b\d{8,18}\b/g, (digits) => `XXXX${digits.slice(-4)}`);

  return masked;
}

function getServerTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function normalizeCategory(raw: unknown): (typeof ALLOWED_CATEGORIES)[number] {
  if (typeof raw === 'string') {
    const match = ALLOWED_CATEGORIES.find((c) => c.toLowerCase() === raw.trim().toLowerCase());
    if (match) return match;
  }
  return 'Other';
}

interface ParsedSmsPayload {
  isTransaction?: unknown;
  type?: unknown;
  amount?: unknown;
  merchant?: unknown;
  category?: unknown;
  date?: unknown;
}

const DEFAULT_APP_URL = 'https://rupeeflow-ani.ai.studio';
const welcomeEmailedUids = new Set<string>();

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getSafeAppUrl(): string {
  const raw = process.env.APP_URL?.trim();
  if (!raw) return DEFAULT_APP_URL;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString().replace(/\/+$/, '');
    }
  } catch {
    // Fall back to default URL
  }
  return DEFAULT_APP_URL;
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);

  // Small baseline security headers on all responses (no CSP or X-Frame-Options)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  // Public static legal/account-deletion pages (always read fresh from public/, no caching)
  const sendStaticHtmlPage = (fileName: string, res: Response) => {
    const filePath = path.join(publicDir, fileName);
    fs.readFile(filePath, 'utf8', (err, html) => {
      if (err) {
        res.status(404).type('text/plain').send('Not found');
        return;
      }
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      res.status(200).send(html);
    });
  };

  app.get(['/privacy', '/privacy/'], (_req, res) => {
    sendStaticHtmlPage('privacy.html', res);
  });

  app.get(['/delete-account', '/delete-account/'], (_req, res) => {
    sendStaticHtmlPage('delete-account.html', res);
  });

  // Serve /.well-known/assetlinks.json explicitly before static assets & SPA fallback
  const distAssetLinks = path.join(distDir, '.well-known', 'assetlinks.json');
  const publicAssetLinks = path.join(publicDir, '.well-known', 'assetlinks.json');

  app.get('/.well-known/assetlinks.json', (_req, res) => {
    const filePath = fs.existsSync(distAssetLinks) ? distAssetLinks : publicAssetLinks;
    if (!fs.existsSync(filePath)) {
      res.status(404).type('application/json').send(JSON.stringify({ error: 'Not found' }));
      return;
    }
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.sendFile(filePath, { dotfiles: 'allow' });
  });

  // Allow dotfiles solely inside /.well-known and never fall through to SPA index.html
  const wellKnownDir =
    isProd && fs.existsSync(path.join(distDir, '.well-known'))
      ? path.join(distDir, '.well-known')
      : path.join(publicDir, '.well-known');

  app.use('/.well-known', express.static(wellKnownDir, { dotfiles: 'allow' }));
  app.use('/.well-known', (_req, res) => {
    res.status(404).end();
  });

  // One-time welcome email for new users only (verified token email only; ignores request body)
  app.post('/api/welcome-email', requireFirebaseUser, async (req: AuthenticatedRequest, res: Response) => {
    const uid = req.userId;
    if (!uid) {
      res.status(401).json({ sent: false, error: 'Authentication required.' });
      return;
    }

    if (isUserRateLimited(uid)) {
      res.status(429).json({ sent: false, error: 'Too many requests.' });
      return;
    }

    if (!req.userEmailVerified || !req.userEmail) {
      res.status(200).json({ sent: false, skipped: true });
      return;
    }

    if (welcomeEmailedUids.has(uid)) {
      res.status(200).json({ sent: false, skipped: true });
      return;
    }

    const gmailUser = process.env.GMAIL_USER?.trim().replace(/^["']|["']$/g, '').trim();
    const gmailAppPassword = process.env.GMAIL_APP_PASSWORD?.trim()
      .replace(/^["']|["']$/g, '')
      .replace(/\s+/g, '');
    if (!gmailUser || !gmailUser.includes('@') || !gmailAppPassword) {
      res.status(200).json({ sent: false, skipped: true });
      return;
    }

    const rawName = (req.userName || '').trim() || 'there';
    const safeName = escapeHtml(rawName);
    const appUrl = getSafeAppUrl();
    const safeAppUrl = escapeHtml(appUrl);

    const textBody = [
      `Hi ${rawName},`,
      '',
      'Welcome to RupeeFlow! Track your daily spending, paste bank SMS alerts to pre-fill expenses, and set a monthly budget to see where your money goes.',
      '',
      `Open RupeeFlow: ${appUrl}`,
      '',
      '— RupeeFlow',
    ].join('\n');

    let htmlBody = '';
    try {
      const templatePath = path.join(rootDir, 'server', 'emails', 'welcome.html');
      const rawTemplate = await fs.promises.readFile(templatePath, 'utf8');
      if (rawTemplate.trim()) {
        htmlBody = rawTemplate
          .replace(/\{\{name\}\}/g, () => safeName)
          .replace(/\{\{appUrl\}\}/g, () => safeAppUrl);
      }
    } catch {
      htmlBody = '';
    }

    if (!htmlBody) {
      htmlBody = `<p>Hi ${safeName},</p><p>Welcome to RupeeFlow! Track your daily spending, paste bank SMS alerts to pre-fill expenses, and set a monthly budget to see where your money goes.</p><p><a href="${safeAppUrl}">Open RupeeFlow</a></p>`;
    }

    // Mark UID before sending to prevent concurrent duplicate emails
    welcomeEmailedUids.add(uid);

    try {
      const transporter = nodemailer.createTransport({
        host: 'smtp.gmail.com',
        port: 465,
        secure: true,
        auth: {
          user: gmailUser,
          pass: gmailAppPassword,
        },
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 15_000,
      });

      await transporter.sendMail({
        from: { name: 'RupeeFlow', address: gmailUser },
        to: req.userEmail,
        replyTo: gmailUser,
        subject: 'Welcome to RupeeFlow 🎉',
        text: textBody,
        html: htmlBody,
      });

      res.status(200).json({ sent: true });
    } catch (err) {
      welcomeEmailedUids.delete(uid);
      const rawCode =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code ?? '')
          : '';
      const code = /^[A-Z0-9_]{1,24}$/.test(rawCode) ? rawCode : 'unknown';
      const rawResponseCode =
        typeof err === 'object' && err !== null && 'responseCode' in err
          ? Number((err as { responseCode?: unknown }).responseCode)
          : 0;
      const responseCode = Number.isInteger(rawResponseCode) && rawResponseCode > 0 ? rawResponseCode : 0;
      const rawCommand =
        typeof err === 'object' && err !== null && 'command' in err
          ? String((err as { command?: unknown }).command ?? '')
          : '';
      const command = /^[A-Z0-9 _-]{1,20}$/.test(rawCommand) ? rawCommand : 'unknown';
      console.error('Welcome email send failed (metadata only):', {
        code,
        responseCode,
        command,
      });
      res.status(502).json({ sent: false });
    }
  });

  // Server-side bank/UPI SMS parser powered by Gemini (requires verified Firebase ID token)
  app.post(
    '/api/parse-sms',
    requireFirebaseUser,
    express.json({ limit: '16kb' }),
    async (req: AuthenticatedRequest, res: Response) => {
      const uid = req.userId;
      if (!uid) {
        res.status(401).json({
          valid: false,
          error: 'Authentication required. Please sign in with Google.',
        });
        return;
      }

      if (isUserRateLimited(uid)) {
        res.status(429).json({
          valid: false,
          error: 'Too many requests for your account. Please wait a minute and try again.',
        });
        return;
      }

      const body = req.body as { text?: unknown; today?: unknown } | undefined;
      const rawText = typeof body?.text === 'string' ? body.text.trim() : '';
      const clientToday =
        typeof body?.today === 'string' && DATE_PATTERN.test(body.today.trim())
          ? body.today.trim()
          : getServerTodayISO();

      if (!rawText) {
        res.status(400).json({
          valid: false,
          error: 'Please paste a bank or UPI SMS first.',
        });
        return;
      }

      if (rawText.length > MAX_SMS_LENGTH) {
        res.status(400).json({
          valid: false,
          error: 'That text is too long. Please paste a single transaction SMS.',
        });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          valid: false,
          error: 'SMS parsing is unavailable right now. Please check GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }

      // Mask account/card/long reference numbers before sending to Gemini
      const maskedSms = maskAccountNumbers(rawText);

      try {
        const interaction = await ai.interactions.create({
          model: 'gemini-helium',
          store: false,
          system_instruction: [
            'You extract structured spending details from Indian bank, credit card, debit card, or UPI transaction SMS messages.',
            `Today's date is ${clientToday}.`,
            'Rules:',
            '- Only mark isTransaction=true when the message confirms an actual completed payment, purchase, withdrawal, transfer, or credit.',
            '- Mark type="debit" only when money went OUT (spent, paid, debited, sent, purchased, withdrawn).',
            '- Mark type="credit" when money came IN (credited, received, refunded, deposited, cashback, salary).',
            '- Mark type="other" and isTransaction=false for OTPs, verification codes, login alerts, promotional offers, bills due/reminders, balance inquiries, or unrelated messages.',
            '- merchant must be a short, clean merchant/payee name (e.g., "Swiggy", "Uber", "Apollo Pharmacy", "DMart", or "UPI Payment"). Never include account numbers, card numbers, phone numbers, or UPI reference IDs in merchant.',
            '- category must be one of: Food, Transport, Shopping, Bills, Health, Fun, Education, Loan, Other. Use "Loan" for EMI or loan repayment messages.',
            `- date must be YYYY-MM-DD. If the SMS has no clear date, use ${clientToday}.`,
            '- amount must be a positive number in INR (0 when not a transaction).',
          ].join('\n'),
          input: `SMS:\n${maskedSms}`,
          generation_config: {
            thinking_level: 'low',
          },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                isTransaction: { type: 'boolean' },
                type: { type: 'string', enum: ['debit', 'credit', 'other'] },
                amount: { type: 'number' },
                merchant: { type: 'string' },
                category: { type: 'string', enum: [...ALLOWED_CATEGORIES] },
                date: { type: 'string' },
              },
              required: ['isTransaction', 'type', 'amount', 'merchant', 'category', 'date'],
            },
          },
        });

        const rawJson = interaction.output_text?.trim();
        if (!rawJson) {
          res.status(502).json({
            valid: false,
            error: 'Could not read a response from the parser. Please try again.',
          });
          return;
        }

        const parsed = JSON.parse(rawJson) as ParsedSmsPayload;
        const amount = typeof parsed.amount === 'number' ? Math.round(parsed.amount * 100) / 100 : 0;

        if (
          parsed.isTransaction !== true ||
          parsed.type !== 'debit' ||
          !Number.isFinite(amount) ||
          amount <= 0 ||
          amount > MAX_AMOUNT
        ) {
          res.status(200).json({
            valid: false,
            reason: 'not_spending',
            message: NOT_SPENDING_MESSAGE,
          });
          return;
        }

        const rawMerchant = typeof parsed.merchant === 'string' ? parsed.merchant.trim() : '';
        const merchant = maskAccountNumbers(rawMerchant).slice(0, MAX_MERCHANT_LENGTH);
        const rawDate = typeof parsed.date === 'string' ? parsed.date.trim() : '';
        const date = DATE_PATTERN.test(rawDate) ? rawDate : clientToday;
        const category = normalizeCategory(parsed.category);

        res.status(200).json({
          valid: true,
          amount,
          type: 'debit',
          merchant,
          category,
          date,
        });
      } catch (err) {
        const status =
          typeof err === 'object' && err !== null && 'status' in err
            ? Number((err as { status?: unknown }).status)
            : 0;
        console.error('SMS parse error (status only):', status || 'unknown');
        if (status === 429) {
          res.status(429).json({
            valid: false,
            error: 'Parser rate limit reached. Please try again shortly.',
          });
          return;
        }
        if (status === 401 || status === 403) {
          res.status(502).json({
            valid: false,
            error: 'Could not authenticate with Gemini. Check GEMINI_API_KEY in Settings > Secrets.',
          });
          return;
        }
        res.status(502).json({
          valid: false,
          error: 'Could not parse that SMS right now. Please try again.',
        });
      }
    }
  );

  if (isProd) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, HOST, () => {
    console.log(`RupeeFlow server listening on http://${HOST}:${PORT} (${isProd ? 'production' : 'development'})`);
  });
}

void startServer();
