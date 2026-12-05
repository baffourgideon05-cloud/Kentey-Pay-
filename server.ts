import compression from 'compression';
import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import {
  createTutorialVideo,
  db,
  deleteTutorialVideo,
  getAdminCustomerSummary,
  getAdminCredentials,
  getAdminPaymentTrends,
  getAdminSettingsView,
  getContentConfig,
  getCustomerPublicById,
  getInternalSettings,
  getMenuConfig,
  getPublicSiteConfig,
  getThemeConfig,
  hashPassword,
  isAdminEmail,
  listTutorialVideos,
  reorderTutorialVideos,
  signToken,
  updateTutorialVideo,
  UPLOADS_DIR,
  VIDEOS_DIR,
  verifyPassword,
  verifyToken,
  writeConfig,
  type TokenPayload,
} from './server/db.ts';
import { DEFAULT_CONTENT, DEFAULT_MENU, DEFAULT_THEME } from './src/lib/defaults.ts';
import type { ContentConfig, FontChoice, MenuItem, ThemeConfig } from './src/types.ts';

const PORT = 3000;
const ALLOWED_FONTS = new Set<FontChoice>([
  'Plus Jakarta Sans',
  'Outfit',
  'Manrope',
  'DM Sans',
  'Bricolage Grotesque',
  'Public Sans',
  'Playfair Display',
]);

interface AuthedRequest extends Request {
  auth?: TokenPayload;
}

function isValidHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function isValidImageUrl(raw: string): boolean {
  if (!raw) return true;
  if (raw.startsWith('/src/assets/images/') || raw.startsWith('/api/uploads/')) {
    return !raw.includes('..');
  }
  return isValidHttpUrl(raw);
}

function isValidVideoUrl(raw: string): boolean {
  if (!raw) return false;
  if (raw.startsWith('/api/videos/stream/')) {
    return !raw.includes('..');
  }
  return isValidHttpUrl(raw);
}

function isValidHexColor(raw: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(raw);
}

function sanitizeEmail(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().toLowerCase() : '';
}

function isEmailFormat(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 160;
}

function sanitizeText(raw: unknown, maxLen = 200): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().slice(0, maxLen);
}

function requireRole(role: 'admin' | 'customer') {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    const header = req.headers.authorization || '';
    if (!header.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const token = header.slice(7).trim();
    const payload = verifyToken(token);
    if (!payload || payload.role !== role) {
      res.status(401).json({ error: 'Session expired or unauthorized.' });
      return;
    }
    req.auth = payload;
    next();
  };
}

function getRequestOrigin(req: Request): string {
  const appUrl = (process.env.APP_URL || '').trim();
  if (appUrl && isValidHttpUrl(appUrl)) {
    return appUrl.replace(/\/+$/, '');
  }
  const proto = (req.headers['x-forwarded-proto'] as string)?.split(',')[0]?.trim() || req.protocol || 'http';
  const host = (req.headers['x-forwarded-host'] as string)?.split(',')[0]?.trim() || req.get('host') || 'localhost:3000';
  return `${proto}://${host}`;
}

function csvSafeCell(value: unknown): string {
  let str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(
    compression({
      filter: (req, res) => {
        if (req.path.startsWith('/api/videos/stream/')) return false;
        return compression.filter(req, res);
      },
    }),
  );
  app.use(express.json({ limit: '6mb' }));

  // Serve uploaded images safely
  app.get('/api/uploads/:filename', (req: Request, res: Response) => {
    const rawName = String(req.params.filename || '');
    if (!/^[a-f0-9-]+\.(png|jpg|webp)$/.test(rawName)) {
      res.status(400).json({ error: 'Invalid filename.' });
      return;
    }
    const resolved = path.resolve(UPLOADS_DIR, rawName);
    if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    if (!fs.existsSync(resolved)) {
      res.status(404).json({ error: 'File not found.' });
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.sendFile(resolved);
  });

  // Stream or download uploaded tutorial videos (supports HTTP 206 Range requests)
  app.get('/api/videos/stream/:filename', (req: Request, res: Response) => {
    const rawName = String(req.params.filename || '');
    if (!/^[a-f0-9-]+\.(mp4|webm|mov)$/.test(rawName)) {
      res.status(400).json({ error: 'Invalid video filename.' });
      return;
    }
    const resolved = path.resolve(VIDEOS_DIR, rawName);
    if (!resolved.startsWith(VIDEOS_DIR + path.sep)) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    if (!fs.existsSync(resolved)) {
      res.status(404).json({ error: 'Video not found.' });
      return;
    }

    const ext = path.extname(rawName).toLowerCase();
    const mime =
      ext === '.webm' ? 'video/webm' : ext === '.mov' ? 'video/quicktime' : 'video/mp4';

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Type', mime);
    if (req.query.download === '1') {
      const requestedName = sanitizeText(req.query.name, 80)
        .replace(/[^a-zA-Z0-9._ -]/g, '')
        .trim();
      const downloadName = requestedName ? `${requestedName}${ext}` : `tutorial-video${ext}`;
      res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);
    }
    res.sendFile(resolved);
  });

  // Public site configuration (never stale-cached by browser or CDN)
  app.get('/api/site', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.json(getPublicSiteConfig());
  });

  // Public tutorial videos feed (respects Menu Customizer customer visibility)
  app.get('/api/tutorials', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const menu = getMenuConfig();
    const tutorialMenuItems = menu.filter((m) => m.slug === 'tutorials');
    const visible =
      tutorialMenuItems.length === 0 ||
      tutorialMenuItems.some((m) => m.showToCustomer !== false);
    if (!visible) {
      res.json({ visible: false, videos: [] });
      return;
    }
    res.json({ visible: true, videos: listTutorialVideos(true) });
  });

  // Customer Registration + Paystack Transaction Initialization
  app.post('/api/payments/initialize', async (req: Request, res: Response) => {
    try {
      const fullName = sanitizeText(req.body?.fullName, 120);
      const storeName = sanitizeText(req.body?.storeName, 120);
      const email = sanitizeEmail(req.body?.email);
      const phone = sanitizeText(req.body?.phone, 32);
      const recommendedBy = sanitizeText(req.body?.recommendedBy, 120);
      const password = typeof req.body?.password === 'string' ? req.body.password : '';

      if (fullName.length < 2) {
        res.status(400).json({ error: 'Please enter your full name.' });
        return;
      }
      if (storeName.length < 2) {
        res.status(400).json({ error: 'Please enter your store name.' });
        return;
      }
      if (!isEmailFormat(email)) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }
      if (phone.replace(/\D/g, '').length < 9) {
        res.status(400).json({ error: 'Please enter a valid phone number.' });
        return;
      }
      if (password.length < 6 || password.length > 128) {
        res.status(400).json({ error: 'Password must be between 6 and 128 characters.' });
        return;
      }

      const settings = getInternalSettings();
      if (!settings.paystackPublicKey.trim() || !settings.paystackSecretKey.trim()) {
        res.status(400).json({
          error: 'Online checkout is temporarily unavailable. Please try again shortly or contact support.',
        });
        return;
      }

      if (isAdminEmail(email)) {
        res.status(409).json({
          error: 'This email is already registered. Please log in to check your payment.',
        });
        return;
      }

      const existing = db
        .prepare('SELECT id, password_hash, payment_status FROM customers WHERE email = ?')
        .get(email) as { id: number; password_hash: string; payment_status: string } | undefined;

      let customerId: number;
      if (existing) {
        if (existing.payment_status === 'paid') {
          res.status(409).json({
            error: 'This email has already completed activation payment. Please log in to check your payment.',
          });
          return;
        }
        if (!verifyPassword(password, existing.password_hash)) {
          res.status(401).json({
            error:
              'An unpaid registration already exists for this email. Enter your original password or sign in from the Login page.',
          });
          return;
        }
        db.prepare(
          `UPDATE customers
           SET full_name = ?, store_name = ?, phone = ?, recommended_by = ?
           WHERE id = ?`,
        ).run(fullName, storeName, phone, recommendedBy, existing.id);
        customerId = existing.id;
      } else {
        const passwordHash = hashPassword(password);
        const info = db
          .prepare(
            `INSERT INTO customers (full_name, store_name, email, phone, recommended_by, password_hash, payment_status)
             VALUES (?, ?, ?, ?, ?, ?, 'pending')`,
          )
          .run(fullName, storeName, email, phone, recommendedBy, passwordHash);
        customerId = Number(info.lastInsertRowid);
      }

      const reference = `ACT-${Date.now()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      const expectedAmountPesewas = Math.round(settings.activationFeeGhs * 100);
      const callbackUrl = `${getRequestOrigin(req)}/?paystack_ref=${encodeURIComponent(reference)}`;

      const paystackRes = await fetch('https://api.paystack.co/transaction/initialize', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${settings.paystackSecretKey.trim()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email,
          amount: expectedAmountPesewas,
          currency: 'GHS',
          reference,
          callback_url: callbackUrl,
          channels: ['mobile_money', 'card', 'bank', 'bank_transfer', 'ussd'],
          metadata: {
            customerId,
            fullName,
            storeName,
            phone,
            recommendedBy,
          },
        }),
      });

      const paystackJson = (await paystackRes.json()) as {
        status?: boolean;
        message?: string;
        data?: { authorization_url?: string; access_code?: string; reference?: string };
      };

      if (!paystackRes.ok || !paystackJson.status || !paystackJson.data?.access_code) {
        res.status(400).json({
          error: paystackJson.message || 'Unable to initialize Paystack transaction. Please verify Paystack keys.',
        });
        return;
      }

      db.prepare(
        `INSERT INTO payment_attempts (reference, customer_id, expected_amount_pesewas, currency, status)
         VALUES (?, ?, ?, 'GHS', 'pending')`,
      ).run(reference, customerId, expectedAmountPesewas);

      res.json({
        reference,
        accessCode: paystackJson.data.access_code,
        authorizationUrl: paystackJson.data.authorization_url,
        publicKey: settings.paystackPublicKey.trim(),
        amountGhs: settings.activationFeeGhs,
        amountPesewas: expectedAmountPesewas,
        email,
      });
    } catch (err) {
      console.error('Payment init error:', err);
      res.status(500).json({ error: 'Unable to start payment right now. Please try again.' });
    }
  });

  // Authenticated Customer Retry Payment
  app.post('/api/customers/pay', requireRole('customer'), async (req: AuthedRequest, res: Response) => {
    try {
      const customerId = req.auth?.customerId;
      if (!customerId) {
        res.status(401).json({ error: 'Unauthorized.' });
        return;
      }
      const customer = getCustomerPublicById(customerId);
      if (!customer) {
        res.status(404).json({ error: 'Customer account not found.' });
        return;
      }
      if (customer.paymentStatus === 'paid') {
        res.status(409).json({ error: 'Your activation fee is already paid.' });
        return;
      }

      const settings = getInternalSettings();
      if (!settings.paystackPublicKey.trim() || !settings.paystackSecretKey.trim()) {
        res.status(400).json({
          error: 'Paystack keys are not configured yet. Please contact support.',
        });
        return;
      }

      const reference = `ACT-${Date.now()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      const expectedAmountPesewas = Math.round(settings.activationFeeGhs * 100);
      const callbackUrl = `${getRequestOrigin(req)}/?paystack_ref=${encodeURIComponent(reference)}`;

      const paystackRes = await fetch('https://api.paystack.co/transaction/initialize', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${settings.paystackSecretKey.trim()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email: customer.email,
          amount: expectedAmountPesewas,
          currency: 'GHS',
          reference,
          callback_url: callbackUrl,
          channels: ['mobile_money', 'card', 'bank', 'bank_transfer', 'ussd'],
          metadata: {
            customerId: customer.id,
            fullName: customer.fullName,
            storeName: customer.storeName,
            phone: customer.phone,
            recommendedBy: customer.recommendedBy,
          },
        }),
      });

      const paystackJson = (await paystackRes.json()) as {
        status?: boolean;
        message?: string;
        data?: { authorization_url?: string; access_code?: string };
      };

      if (!paystackRes.ok || !paystackJson.status || !paystackJson.data?.access_code) {
        res.status(400).json({ error: paystackJson.message || 'Could not initialize Paystack payment.' });
        return;
      }

      db.prepare(
        `INSERT INTO payment_attempts (reference, customer_id, expected_amount_pesewas, currency, status)
         VALUES (?, ?, ?, 'GHS', 'pending')`,
      ).run(reference, customer.id, expectedAmountPesewas);

      res.json({
        reference,
        accessCode: paystackJson.data.access_code,
        authorizationUrl: paystackJson.data.authorization_url,
        publicKey: settings.paystackPublicKey.trim(),
        amountGhs: settings.activationFeeGhs,
        amountPesewas: expectedAmountPesewas,
        email: customer.email,
      });
    } catch (err) {
      console.error('Customer pay init error:', err);
      res.status(500).json({ error: 'Unable to start payment.' });
    }
  });

  // Backend Paystack Verification (must succeed on Paystack before marking paid)
  app.post('/api/payments/verify', async (req: Request, res: Response) => {
    try {
      const reference = typeof req.body?.reference === 'string' ? req.body.reference.trim() : '';
      if (!/^[A-Za-z0-9_-]{6,80}$/.test(reference)) {
        res.status(400).json({ error: 'Invalid payment reference.' });
        return;
      }

      const attempt = db
        .prepare(
          `SELECT reference, customer_id, expected_amount_pesewas, currency, status
           FROM payment_attempts WHERE reference = ?`,
        )
        .get(reference) as
        | {
            reference: string;
            customer_id: number;
            expected_amount_pesewas: number;
            currency: string;
            status: string;
          }
        | undefined;

      if (!attempt) {
        res.status(404).json({ error: 'Payment reference not found in our records.' });
        return;
      }

      const settings = getInternalSettings();
      if (attempt.status === 'paid') {
        const customer = getCustomerPublicById(attempt.customer_id);
        if (!customer) {
          res.status(404).json({ error: 'Customer record missing.' });
          return;
        }
        const token = signToken({ role: 'customer', sub: customer.email, customerId: customer.id });
        res.json({
          verified: true,
          customer,
          token,
          createAccountLink: isValidHttpUrl(settings.createAccountLink) ? settings.createAccountLink : '',
        });
        return;
      }

      if (!settings.paystackSecretKey.trim()) {
        res.status(400).json({ error: 'Paystack secret key is not configured.' });
        return;
      }

      const verifyRes = await fetch(
        `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${settings.paystackSecretKey.trim()}`,
          },
        },
      );

      const verifyJson = (await verifyRes.json()) as {
        status?: boolean;
        message?: string;
        data?: {
          status?: string;
          amount?: number;
          currency?: string;
          channel?: string;
          paid_at?: string;
          reference?: string;
        };
      };

      const data = verifyJson.data;
      if (
        !verifyRes.ok ||
        !verifyJson.status ||
        !data ||
        data.status !== 'success' ||
        data.currency !== 'GHS' ||
        Number(data.amount) < attempt.expected_amount_pesewas
      ) {
        res.status(400).json({
          error: verifyJson.message || 'Payment has not been confirmed as successful by Paystack.',
        });
        return;
      }

      const amountGhs = Number(data.amount) / 100;
      const channel = sanitizeText(data.channel || 'paystack', 60);
      const paidAt = sanitizeText(data.paid_at || new Date().toISOString(), 60);

      const markPaid = db.transaction(() => {
        db.prepare(
          `UPDATE payment_attempts
           SET status = 'paid', verified_at = datetime('now')
           WHERE reference = ?`,
        ).run(reference);

        db.prepare(
          `UPDATE customers
           SET payment_status = 'paid',
               amount_paid = ?,
               payment_reference = ?,
               payment_channel = ?,
               paid_at = ?
           WHERE id = ?`,
        ).run(amountGhs, reference, channel, paidAt, attempt.customer_id);
      });
      markPaid();

      const customer = getCustomerPublicById(attempt.customer_id);
      if (!customer) {
        res.status(500).json({ error: 'Customer record update failed.' });
        return;
      }
      const token = signToken({ role: 'customer', sub: customer.email, customerId: customer.id });

      res.json({
        verified: true,
        customer,
        token,
        createAccountLink: isValidHttpUrl(settings.createAccountLink) ? settings.createAccountLink : '',
      });
    } catch (err) {
      console.error('Payment verify error:', err);
      res.status(500).json({ error: 'Could not verify payment with Paystack.' });
    }
  });

  // Unified Login (customers + stealth admin authentication via same endpoint)
  app.post('/api/customers/login', (req: Request, res: Response) => {
    const email = sanitizeEmail(req.body?.email);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!isEmailFormat(email) || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const admin = getAdminCredentials();
    if (email === admin.email) {
      if (!verifyPassword(password, admin.password_hash)) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }
      const token = signToken({ role: 'admin', sub: admin.email });
      res.json({
        role: 'admin',
        token,
        email: admin.email,
      });
      return;
    }

    const row = db
      .prepare('SELECT id, email, password_hash FROM customers WHERE email = ?')
      .get(email) as { id: number; email: string; password_hash: string } | undefined;

    if (!row || !verifyPassword(password, row.password_hash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const customer = getCustomerPublicById(row.id);
    if (!customer) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }

    const token = signToken({ role: 'customer', sub: customer.email, customerId: customer.id });
    const settings = getInternalSettings();

    res.json({
      role: 'customer',
      token,
      customer,
      createAccountLink: isValidHttpUrl(settings.createAccountLink) ? settings.createAccountLink : '',
    });
  });

  app.get('/api/customers/me', requireRole('customer'), (req: AuthedRequest, res: Response) => {
    const customerId = req.auth?.customerId;
    if (!customerId) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }
    const customer = getCustomerPublicById(customerId);
    if (!customer) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    const settings = getInternalSettings();
    res.json({
      customer,
      createAccountLink: isValidHttpUrl(settings.createAccountLink) ? settings.createAccountLink : '',
    });
  });

  // Admin Customers & KPIs
  app.get('/api/admin/customers', requireRole('admin'), (req: AuthedRequest, res: Response) => {
    const search = typeof req.query.search === 'string' ? req.query.search : '';
    const fromDate = typeof req.query.fromDate === 'string' ? req.query.fromDate : '';
    const toDate = typeof req.query.toDate === 'string' ? req.query.toDate : '';
    const status = typeof req.query.status === 'string' ? req.query.status : '';
    res.json(getAdminCustomerSummary({ search, fromDate, toDate, status }));
  });

  // Admin Daily & Monthly Payment Collection Trends
  app.get('/api/admin/trends', requireRole('admin'), (req: AuthedRequest, res: Response) => {
    const granularity = req.query.granularity === 'monthly' ? 'monthly' : 'daily';
    const rawRange = Number(req.query.range);
    const defaultRange = granularity === 'daily' ? 14 : 6;
    const range = Number.isFinite(rawRange) && rawRange > 0 ? Math.floor(rawRange) : defaultRange;
    res.json(getAdminPaymentTrends(granularity, range));
  });

  app.get('/api/admin/customers/export', requireRole('admin'), (req: AuthedRequest, res: Response) => {
    const search = typeof req.query.search === 'string' ? req.query.search : '';
    const fromDate = typeof req.query.fromDate === 'string' ? req.query.fromDate : '';
    const toDate = typeof req.query.toDate === 'string' ? req.query.toDate : '';
    const status = typeof req.query.status === 'string' ? req.query.status : '';
    const summary = getAdminCustomerSummary({ search, fromDate, toDate, status });

    const headers = [
      'Full Name',
      'Store Name',
      'Email',
      'Phone',
      'Recommended By',
      'Amount Paid (GHS)',
      'Payment Reference',
      'Payment Channel',
      'Payment Status',
      'Paid At',
      'Registered At',
    ];
    const lines = [
      headers.map(csvSafeCell).join(','),
      ...summary.customers.map((c) =>
        [
          c.fullName,
          c.storeName,
          c.email,
          c.phone,
          c.recommendedBy || '-',
          c.amountPaid.toFixed(2),
          c.paymentReference || '-',
          c.paymentChannel || '-',
          c.paymentStatus,
          c.paidAt || '-',
          c.createdAt,
        ]
          .map(csvSafeCell)
          .join(','),
      ),
    ];

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="activation-customers.csv"');
    res.send(lines.join('\n'));
  });

  // Admin Settings
  app.get('/api/admin/settings', requireRole('admin'), (_req: AuthedRequest, res: Response) => {
    res.json(getAdminSettingsView());
  });

  app.put('/api/admin/settings', requireRole('admin'), (req: AuthedRequest, res: Response) => {
    const current = getInternalSettings();
    const fee = Number(req.body?.activationFeeGhs);
    const createAccountLink = sanitizeText(req.body?.createAccountLink, 500);
    const paystackPublicKey = sanitizeText(req.body?.paystackPublicKey, 200);
    const paystackSecretKeyRaw =
      typeof req.body?.paystackSecretKey === 'string' ? req.body.paystackSecretKey.trim() : '';

    if (!Number.isFinite(fee) || fee <= 0 || fee > 1000000) {
      res.status(400).json({ error: 'Activation fee must be a positive number.' });
      return;
    }
    if (!isValidHttpUrl(createAccountLink)) {
      res.status(400).json({ error: 'Create account link must be a valid http:// or https:// URL.' });
      return;
    }

    const updated = {
      activationFeeGhs: Math.round(fee * 100) / 100,
      createAccountLink,
      paystackPublicKey,
      paystackSecretKey:
        paystackSecretKeyRaw.length > 0 && !paystackSecretKeyRaw.includes('••••')
          ? paystackSecretKeyRaw
          : current.paystackSecretKey,
    };

    writeConfig('settings', updated);
    res.json({
      settings: getAdminSettingsView(),
      site: getPublicSiteConfig(),
    });
  });

  // Admin Theme Customizer
  app.put('/api/admin/theme', requireRole('admin'), (req: AuthedRequest, res: Response) => {
    const current = getThemeConfig();
    const input = (req.body || {}) as Partial<ThemeConfig>;

    const nextTheme: ThemeConfig = {
      primaryColor: isValidHexColor(String(input.primaryColor || ''))
        ? String(input.primaryColor)
        : current.primaryColor,
      secondaryColor: isValidHexColor(String(input.secondaryColor || ''))
        ? String(input.secondaryColor)
        : current.secondaryColor,
      backgroundColor: isValidHexColor(String(input.backgroundColor || ''))
        ? String(input.backgroundColor)
        : current.backgroundColor,
      surfaceColor: isValidHexColor(String(input.surfaceColor || ''))
        ? String(input.surfaceColor)
        : current.surfaceColor,
      textColor: isValidHexColor(String(input.textColor || ''))
        ? String(input.textColor)
        : current.textColor,
      mutedTextColor: isValidHexColor(String(input.mutedTextColor || ''))
        ? String(input.mutedTextColor)
        : current.mutedTextColor,
      buttonColor: isValidHexColor(String(input.buttonColor || ''))
        ? String(input.buttonColor)
        : current.buttonColor,
      buttonTextColor: isValidHexColor(String(input.buttonTextColor || ''))
        ? String(input.buttonTextColor)
        : current.buttonTextColor,
      fontFamily: ALLOWED_FONTS.has(input.fontFamily as FontChoice)
        ? (input.fontFamily as FontChoice)
        : current.fontFamily,
    };

    writeConfig('theme', nextTheme);
    res.json({ theme: nextTheme, site: getPublicSiteConfig() });
  });

  app.post('/api/admin/theme/reset', requireRole('admin'), (_req: AuthedRequest, res: Response) => {
    writeConfig('theme', DEFAULT_THEME);
    res.json({ theme: DEFAULT_THEME, site: getPublicSiteConfig() });
  });

  // Admin Content Customizer
  app.put('/api/admin/content', requireRole('admin'), (req: AuthedRequest, res: Response) => {
    const current = getContentConfig();
    const body = (req.body || {}) as Partial<ContentConfig>;

    const imageFields: Array<keyof ContentConfig> = [
      'logoUrl',
      'heroImageUrl',
      'bannerImageUrl',
      'aboutImageUrl',
    ];
    for (const field of imageFields) {
      const val = body[field];
      if (typeof val === 'string' && !isValidImageUrl(val)) {
        res.status(400).json({ error: `Invalid image URL for ${field}.` });
        return;
      }
    }

    const nextContent: ContentConfig = {
      siteName: sanitizeText(body.siteName ?? current.siteName, 80) || DEFAULT_CONTENT.siteName,
      logoUrl: typeof body.logoUrl === 'string' ? body.logoUrl.trim() : current.logoUrl,
      heroKicker: sanitizeText(body.heroKicker ?? current.heroKicker, 120),
      heroTitle: sanitizeText(body.heroTitle ?? current.heroTitle, 200) || DEFAULT_CONTENT.heroTitle,
      heroSubtitle: sanitizeText(body.heroSubtitle ?? current.heroSubtitle, 600),
      heroCtaText: sanitizeText(body.heroCtaText ?? current.heroCtaText, 60) || DEFAULT_CONTENT.heroCtaText,
      heroImageUrl:
        typeof body.heroImageUrl === 'string' ? body.heroImageUrl.trim() : current.heroImageUrl,
      formTitle: sanitizeText(body.formTitle ?? current.formTitle, 140) || DEFAULT_CONTENT.formTitle,
      formSubtitle: sanitizeText(body.formSubtitle ?? current.formSubtitle, 400),
      paymentMethodsNote: sanitizeText(body.paymentMethodsNote ?? current.paymentMethodsNote, 200),
      bannerTitle: sanitizeText(body.bannerTitle ?? current.bannerTitle, 180),
      bannerDescription: sanitizeText(body.bannerDescription ?? current.bannerDescription, 500),
      bannerImageUrl:
        typeof body.bannerImageUrl === 'string' ? body.bannerImageUrl.trim() : current.bannerImageUrl,
      aboutHeading: sanitizeText(body.aboutHeading ?? current.aboutHeading, 180),
      aboutLead: sanitizeText(body.aboutLead ?? current.aboutLead, 400),
      aboutBody: sanitizeText(body.aboutBody ?? current.aboutBody, 2500),
      aboutImageUrl:
        typeof body.aboutImageUrl === 'string' ? body.aboutImageUrl.trim() : current.aboutImageUrl,
      contactHeading: sanitizeText(body.contactHeading ?? current.contactHeading, 180),
      contactDescription: sanitizeText(body.contactDescription ?? current.contactDescription, 500),
      contactPhone: sanitizeText(body.contactPhone ?? current.contactPhone, 60),
      contactEmail: sanitizeText(body.contactEmail ?? current.contactEmail, 160),
      contactAddress: sanitizeText(body.contactAddress ?? current.contactAddress, 240),
      contactHours: sanitizeText(body.contactHours ?? current.contactHours, 160),
      tutorialsHeading:
        sanitizeText(body.tutorialsHeading ?? current.tutorialsHeading, 180) ||
        DEFAULT_CONTENT.tutorialsHeading,
      tutorialsSubtitle: sanitizeText(body.tutorialsSubtitle ?? current.tutorialsSubtitle, 600),
      footerText: sanitizeText(body.footerText ?? current.footerText, 240),
    };

    writeConfig('content', nextContent);
    res.json({ content: nextContent, site: getPublicSiteConfig() });
  });

  // Admin Menu Customizer
  app.put('/api/admin/menu', requireRole('admin'), (req: AuthedRequest, res: Response) => {
    const rawItems = Array.isArray(req.body?.items) ? (req.body.items as MenuItem[]) : null;
    if (!rawItems || rawItems.length === 0) {
      res.status(400).json({ error: 'At least one menu item is required.' });
      return;
    }

    const sanitized: MenuItem[] = [];
    const seenSlugs = new Set<string>();

    for (let i = 0; i < rawItems.length; i++) {
      const item = rawItems[i];
      const label = sanitizeText(item.label, 40);
      const rawSlug = sanitizeText(item.slug, 60)
        .toLowerCase()
        .replace(/[^a-z0-9-_]/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '');
      const slug = rawSlug || `page-${i + 1}`;

      if (!label) {
        res.status(400).json({ error: 'Every menu item must have a label.' });
        return;
      }

      const type =
        item.type === 'builtin' || item.type === 'custom' || item.type === 'external'
          ? item.type
          : 'custom';

      if (type === 'external' && (!item.customUrl || !isValidHttpUrl(item.customUrl))) {
        res.status(400).json({ error: `External link "${label}" must be a valid http(s) URL.` });
        return;
      }

      const uniqueSlug = seenSlugs.has(slug) ? `${slug}-${i + 1}` : slug;
      seenSlugs.add(uniqueSlug);

      const showToCustomer = item.showToCustomer !== false;

      sanitized.push({
        id: sanitizeText(item.id, 60) || `menu-${crypto.randomUUID().slice(0, 8)}`,
        label,
        slug: uniqueSlug,
        type,
        customUrl: type === 'external' ? String(item.customUrl).trim() : undefined,
        pageTitle: type === 'custom' ? sanitizeText(item.pageTitle || label, 160) : undefined,
        pageBody: type === 'custom' ? sanitizeText(item.pageBody || '', 4000) : undefined,
        showToCustomer,
        showInHeader: showToCustomer && Boolean(item.showInHeader),
        showInFooter: showToCustomer && Boolean(item.showInFooter),
        sortOrder: i,
      });
    }

    writeConfig('menu', sanitized);
    res.json({ menu: sanitized, site: getPublicSiteConfig() });
  });

  app.post('/api/admin/menu/reset', requireRole('admin'), (_req: AuthedRequest, res: Response) => {
    writeConfig('menu', DEFAULT_MENU);
    res.json({ menu: DEFAULT_MENU, site: getPublicSiteConfig() });
  });

  // Admin Image Upload (PNG, JPG, WEBP with magic-byte verification)
  app.post('/api/admin/upload', requireRole('admin'), (req: AuthedRequest, res: Response) => {
    const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl : '';
    const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
    if (!match) {
      res.status(400).json({ error: 'Only PNG, JPG, and WEBP image uploads are supported.' });
      return;
    }

    const mime = match[1];
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length === 0 || buffer.length > 4 * 1024 * 1024) {
      res.status(400).json({ error: 'Image must be smaller than 4 MB.' });
      return;
    }

    // Verify magic bytes
    let ext: 'png' | 'jpg' | 'webp' | null = null;
    if (
      mime === 'image/png' &&
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    ) {
      ext = 'png';
    } else if (
      mime === 'image/jpeg' &&
      buffer.length >= 3 &&
      buffer[0] === 0xff &&
      buffer[1] === 0xd8 &&
      buffer[2] === 0xff
    ) {
      ext = 'jpg';
    } else if (
      mime === 'image/webp' &&
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    ) {
      ext = 'webp';
    }

    if (!ext) {
      res.status(400).json({ error: 'File contents do not match a valid PNG, JPG, or WEBP image.' });
      return;
    }

    const filename = `${crypto.randomUUID()}.${ext}`;
    const dest = path.resolve(UPLOADS_DIR, filename);
    if (!dest.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(403).json({ error: 'Invalid storage path.' });
      return;
    }

    fs.writeFileSync(dest, buffer);
    res.json({ url: `/api/uploads/${filename}` });
  });

  // Admin Tutorial Videos Management & Binary Upload (MP4, WebM, MOV up to 150 MB)
  app.get('/api/admin/videos', requireRole('admin'), (_req: AuthedRequest, res: Response) => {
    res.json({ videos: listTutorialVideos(false) });
  });

  app.post(
    '/api/admin/videos/upload',
    requireRole('admin'),
    express.raw({
      type: ['video/mp4', 'video/webm', 'video/quicktime', 'application/octet-stream'],
      limit: '150mb',
    }),
    (req: AuthedRequest, res: Response) => {
      const buffer = Buffer.isBuffer(req.body) ? req.body : null;
      if (!buffer || buffer.length === 0) {
        res.status(400).json({ error: 'Please select a valid video file to upload.' });
        return;
      }

      // Inspect magic bytes: MP4/MOV ('ftyp' at offset 4..8) or WebM (0x1A45DFA3)
      let ext: 'mp4' | 'webm' | 'mov' | null = null;
      let mimeType = 'video/mp4';

      const contentType = String(req.headers['content-type'] || '').toLowerCase();
      const rawFileName = String(req.headers['x-file-name'] || '').toLowerCase();

      if (
        buffer.length >= 4 &&
        buffer[0] === 0x1a &&
        buffer[1] === 0x45 &&
        buffer[2] === 0xdf &&
        buffer[3] === 0xa3
      ) {
        ext = 'webm';
        mimeType = 'video/webm';
      } else if (buffer.length >= 12 && buffer.subarray(4, 8).toString('ascii') === 'ftyp') {
        const brand = buffer.subarray(8, 12).toString('ascii').toLowerCase();
        if (brand.startsWith('qt') || contentType.includes('quicktime') || rawFileName.endsWith('.mov')) {
          ext = 'mov';
          mimeType = 'video/quicktime';
        } else {
          ext = 'mp4';
          mimeType = 'video/mp4';
        }
      }

      if (!ext) {
        res.status(400).json({
          error: 'Unsupported or invalid video format. Please upload an MP4, WebM, or MOV video.',
        });
        return;
      }

      const filename = `${crypto.randomUUID()}.${ext}`;
      const dest = path.resolve(VIDEOS_DIR, filename);
      if (!dest.startsWith(VIDEOS_DIR + path.sep)) {
        res.status(403).json({ error: 'Invalid storage path.' });
        return;
      }

      fs.writeFileSync(dest, buffer);
      res.json({
        url: `/api/videos/stream/${filename}`,
        mimeType,
        fileSizeBytes: buffer.length,
      });
    },
  );

  app.post('/api/admin/videos', requireRole('admin'), (req: AuthedRequest, res: Response) => {
    const title = sanitizeText(req.body?.title, 160);
    const description = sanitizeText(req.body?.description, 1500);
    const videoUrl = typeof req.body?.videoUrl === 'string' ? req.body.videoUrl.trim() : '';
    const mimeType = sanitizeText(req.body?.mimeType, 60) || 'video/mp4';
    const fileSizeBytes = Number(req.body?.fileSizeBytes || 0);
    const isPublished = req.body?.isPublished !== false;

    if (title.length < 2) {
      res.status(400).json({ error: 'Please enter a title for the tutorial video.' });
      return;
    }
    if (!isValidVideoUrl(videoUrl)) {
      res.status(400).json({ error: 'Please upload a video file or provide a valid http(s) video URL.' });
      return;
    }

    const video = createTutorialVideo({
      title,
      description,
      videoUrl,
      mimeType,
      fileSizeBytes: Number.isFinite(fileSizeBytes) && fileSizeBytes >= 0 ? fileSizeBytes : 0,
      isPublished,
    });
    res.json({ video });
  });

  app.put('/api/admin/videos/reorder', requireRole('admin'), (req: AuthedRequest, res: Response) => {
    const ids = Array.isArray(req.body?.orderedIds)
      ? req.body.orderedIds.map((x: unknown) => Number(x)).filter((n: number) => Number.isInteger(n) && n > 0)
      : [];
    if (ids.length === 0) {
      res.status(400).json({ error: 'Ordered video IDs are required.' });
      return;
    }
    res.json({ videos: reorderTutorialVideos(ids) });
  });

  app.put('/api/admin/videos/:id', requireRole('admin'), (req: AuthedRequest, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid video ID.' });
      return;
    }

    const patch: { title?: string; description?: string; isPublished?: boolean } = {};
    if (typeof req.body?.title === 'string') {
      const cleanTitle = sanitizeText(req.body.title, 160);
      if (cleanTitle.length < 2) {
        res.status(400).json({ error: 'Title must be at least 2 characters.' });
        return;
      }
      patch.title = cleanTitle;
    }
    if (typeof req.body?.description === 'string') {
      patch.description = sanitizeText(req.body.description, 1500);
    }
    if (typeof req.body?.isPublished === 'boolean') {
      patch.isPublished = req.body.isPublished;
    }

    const updated = updateTutorialVideo(id, patch);
    if (!updated) {
      res.status(404).json({ error: 'Tutorial video not found.' });
      return;
    }
    res.json({ video: updated });
  });

  app.delete('/api/admin/videos/:id', requireRole('admin'), (req: AuthedRequest, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid video ID.' });
      return;
    }

    const removed = deleteTutorialVideo(id);
    if (!removed) {
      res.status(404).json({ error: 'Tutorial video not found.' });
      return;
    }

    if (removed.videoUrl.startsWith('/api/videos/stream/')) {
      const filename = removed.videoUrl.slice('/api/videos/stream/'.length);
      if (/^[a-f0-9-]+\.(mp4|webm|mov)$/.test(filename)) {
        const target = path.resolve(VIDEOS_DIR, filename);
        if (target.startsWith(VIDEOS_DIR + path.sep) && fs.existsSync(target)) {
          try {
            fs.unlinkSync(target);
          } catch {
            // Ignore unlink error
          }
        }
      }
    }

    res.json({ deleted: true, id });
  });

  // Vite / Static Asset Serving
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(
      '/assets',
      express.static(path.join(distDir, 'assets'), {
        maxAge: '1y',
        immutable: true,
      }),
    );
    app.use(express.static(distDir, { maxAge: '5m' }));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
