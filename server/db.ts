import Database from 'better-sqlite3';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_CONTENT,
  DEFAULT_MENU,
  DEFAULT_SETTINGS,
  DEFAULT_THEME,
} from '../src/lib/defaults.ts';
import type {
  AdminCustomerSummary,
  AdminSettingsView,
  AdminTrendsResponse,
  BrevoConfigView,
  ChannelBreakdownItem,
  ContentConfig,
  CustomerPublicRecord,
  EmailLogRecord,
  EmailTemplate,
  MenuItem,
  PublicSiteConfig,
  ThemeConfig,
  TrendPoint,
  TutorialVideo,
} from '../src/types.ts';

const IS_SERVERLESS = Boolean(
  process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.VERCEL,
);
const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : IS_SERVERLESS
    ? '/tmp/kentepay-data'
    : path.resolve(process.cwd(), 'data');
export const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');
export const VIDEOS_DIR = path.resolve(UPLOADS_DIR, 'videos');
const DB_PATH = path.resolve(DATA_DIR, 'activation.db');

fs.mkdirSync(UPLOADS_DIR, { recursive: true });
fs.mkdirSync(VIDEOS_DIR, { recursive: true });

export const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS app_config (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS admin_credentials (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    email TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS customers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    full_name TEXT NOT NULL,
    store_name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    phone TEXT NOT NULL,
    recommended_by TEXT NOT NULL DEFAULT '',
    password_hash TEXT NOT NULL,
    amount_paid REAL NOT NULL DEFAULT 0,
    payment_reference TEXT NOT NULL DEFAULT '',
    payment_channel TEXT NOT NULL DEFAULT '',
    payment_status TEXT NOT NULL DEFAULT 'pending',
    paid_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS payment_attempts (
    reference TEXT PRIMARY KEY,
    customer_id INTEGER NOT NULL,
    expected_amount_pesewas INTEGER NOT NULL,
    currency TEXT NOT NULL DEFAULT 'GHS',
    status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    verified_at TEXT,
    FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS tutorial_videos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    video_url TEXT NOT NULL,
    mime_type TEXT NOT NULL DEFAULT 'video/mp4',
    file_size_bytes INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_published INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS email_templates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    subject TEXT NOT NULL,
    html_body TEXT NOT NULL,
    text_body TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL DEFAULT 'transactional',
    is_active INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS email_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    recipient_email TEXT NOT NULL,
    recipient_name TEXT NOT NULL DEFAULT '',
    subject TEXT NOT NULL,
    template_slug TEXT NOT NULL DEFAULT '',
    provider TEXT NOT NULL DEFAULT 'brevo',
    message_id TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'sent',
    error_message TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_customers_status_paid_at ON customers(payment_status, paid_at);
  CREATE INDEX IF NOT EXISTS idx_customers_created_at ON customers(created_at);
  CREATE INDEX IF NOT EXISTS idx_tutorial_videos_order ON tutorial_videos(sort_order, id);
  CREATE INDEX IF NOT EXISTS idx_email_logs_created_at ON email_logs(created_at, id);
`);

function ensureConfigKey(key: string, defaultValue: unknown): void {
  const existing = db.prepare('SELECT value FROM app_config WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  if (!existing) {
    db.prepare('INSERT INTO app_config (key, value) VALUES (?, ?)').run(
      key,
      JSON.stringify(defaultValue),
    );
  }
}

ensureConfigKey('theme', DEFAULT_THEME);
ensureConfigKey('content', DEFAULT_CONTENT);
ensureConfigKey('menu', DEFAULT_MENU);
ensureConfigKey('settings', DEFAULT_SETTINGS);
ensureConfigKey('brevo_settings', {
  brevoApiKey: '',
  senderEmail: '',
  senderName: DEFAULT_CONTENT.siteName,
  replyTo: '',
  autoSendActivationEmail: false,
  autoSendWelcomeEmail: false,
});

// Seed default Brevo email templates if empty
const emailTemplateCountRow = db
  .prepare('SELECT COUNT(*) AS cnt FROM email_templates')
  .get() as { cnt: number };
if (Number(emailTemplateCountRow?.cnt || 0) === 0) {
  const seedTemplates: Array<{
    slug: string;
    name: string;
    subject: string;
    category: 'transactional' | 'reminder' | 'announcement';
    htmlBody: string;
    textBody: string;
  }> = [
    {
      slug: 'payment-confirmed',
      name: 'Activation Payment Confirmed',
      subject: 'Payment Verified – Welcome to {{siteName}}',
      category: 'transactional',
      htmlBody: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px;color:#14171A;">
  <h2 style="color:#0F5132;margin-bottom:8px;">Activation Payment Confirmed</h2>
  <p>Hello {{fullName}},</p>
  <p>Thank you! Your activation payment of <strong>{{amountPaid}}</strong> for <strong>{{storeName}}</strong> has been verified (Ref: <code>{{paymentReference}}</code>).</p>
  <p style="margin:20px 0;">
    <a href="{{tutorialsLink}}" style="background:#0F5132;color:#FFFFFF;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold;display:inline-block;">Watch Setup Tutorial Videos</a>
  </p>
  <p>You can also launch your store onboarding link anytime from your Client Area:<br/><a href="{{createAccountLink}}">{{createAccountLink}}</a></p>
  <p style="color:#52606D;font-size:13px;margin-top:24px;">Sent by {{siteName}}</p>
</div>`,
      textBody:
        'Hello {{fullName}},\n\nYour activation payment of {{amountPaid}} for {{storeName}} is verified (Ref: {{paymentReference}}).\n\nWatch your setup tutorial videos: {{tutorialsLink}}\nStore Setup Link: {{createAccountLink}}\n\nSent by {{siteName}}',
    },
    {
      slug: 'welcome-account',
      name: 'Client Account Created',
      subject: 'Your {{siteName}} Client Area Account is Ready',
      category: 'transactional',
      htmlBody: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px;color:#14171A;">
  <h2 style="color:#0F5132;margin-bottom:8px;">Welcome to {{siteName}}</h2>
  <p>Hello {{fullName}},</p>
  <p>Your Client Area account for <strong>{{storeName}}</strong> has been created.</p>
  <p style="margin:20px 0;">
    <a href="{{loginLink}}" style="background:#0F5132;color:#FFFFFF;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold;display:inline-block;">Open Client Area</a>
  </p>
  <p style="color:#52606D;font-size:13px;margin-top:24px;">Sent by {{siteName}}</p>
</div>`,
      textBody:
        'Hello {{fullName}},\n\nYour Client Area account for {{storeName}} is ready.\n\nSign in anytime: {{loginLink}}\n\nSent by {{siteName}}',
    },
    {
      slug: 'payment-reminder',
      name: 'Pending Activation Payment Reminder',
      subject: 'Complete Your {{storeName}} Activation Payment',
      category: 'reminder',
      htmlBody: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px;color:#14171A;">
  <h2 style="color:#0F5132;margin-bottom:8px;">Finish Activating {{storeName}}</h2>
  <p>Hello {{fullName}},</p>
  <p>We noticed your activation registration for <strong>{{storeName}}</strong> is still pending payment. Complete your payment via MTN MoMo, Telecel Cash, AirtelTigo Money, or card to unlock your store account and setup tutorials.</p>
  <p style="margin:20px 0;">
    <a href="{{loginLink}}" style="background:#0F5132;color:#FFFFFF;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold;display:inline-block;">Complete Activation Payment</a>
  </p>
  <p style="color:#52606D;font-size:13px;margin-top:24px;">Sent by {{siteName}}</p>
</div>`,
      textBody:
        'Hello {{fullName}},\n\nYour activation registration for {{storeName}} is still pending payment. Sign in to finish payment: {{loginLink}}\n\nSent by {{siteName}}',
    },
    {
      slug: 'tutorial-access',
      name: 'New Tutorial Video Guide Available',
      subject: 'Watch Your Store Tutorial Videos on {{siteName}}',
      category: 'announcement',
      htmlBody: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px;color:#14171A;">
  <h2 style="color:#0F5132;margin-bottom:8px;">Your Tutorial Videos Are Ready</h2>
  <p>Hello {{fullName}},</p>
  <p>Step-by-step setup tutorial videos for <strong>{{storeName}}</strong> are ready inside your Client Area. Watch online or download them to your phone anytime.</p>
  <p style="margin:20px 0;">
    <a href="{{tutorialsLink}}" style="background:#0F5132;color:#FFFFFF;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold;display:inline-block;">Open Tutorial Videos</a>
  </p>
  <p style="color:#52606D;font-size:13px;margin-top:24px;">Sent by {{siteName}}</p>
</div>`,
      textBody:
        'Hello {{fullName}},\n\nStep-by-step tutorial videos for {{storeName}} are ready in your Client Area: {{tutorialsLink}}\n\nSent by {{siteName}}',
    },
  ];

  const insertTpl = db.prepare(
    `INSERT INTO email_templates (slug, name, subject, html_body, text_body, category, is_active)
     VALUES (?, ?, ?, ?, ?, ?, 1)`,
  );
  for (const tpl of seedTemplates) {
    insertTpl.run(tpl.slug, tpl.name, tpl.subject, tpl.htmlBody, tpl.textBody, tpl.category);
  }
}

// One-time migration for existing databases so the Tutorials page appears in Menu Customizer & navigation
const seededTutorialsFlag = db
  .prepare('SELECT value FROM app_config WHERE key = ?')
  .get('tutorials_menu_seeded') as { value: string } | undefined;
if (!seededTutorialsFlag) {
  const menuRow = db.prepare('SELECT value FROM app_config WHERE key = ?').get('menu') as
    | { value: string }
    | undefined;
  if (menuRow) {
    try {
      const parsed = JSON.parse(menuRow.value) as MenuItem[];
      if (Array.isArray(parsed) && !parsed.some((m) => m.slug === 'tutorials')) {
        const nextMenu: MenuItem[] = [
          ...parsed,
          {
            id: 'menu-tutorials',
            label: 'Tutorials',
            slug: 'tutorials',
            type: 'builtin',
            showToCustomer: true,
            showInHeader: true,
            showInFooter: true,
            sortOrder: parsed.length,
          },
        ];
        db.prepare('UPDATE app_config SET value = ?, updated_at = datetime(\'now\') WHERE key = ?').run(
          JSON.stringify(nextMenu),
          'menu',
        );
      }
    } catch {
      // Ignore malformed menu JSON
    }
  }
  db.prepare('INSERT INTO app_config (key, value) VALUES (?, ?)').run(
    'tutorials_menu_seeded',
    'true',
  );
}

const tutorialsNavFlag = db
  .prepare('SELECT value FROM app_config WHERE key = ?')
  .get('tutorials_menu_nav_v2') as { value: string } | undefined;
if (!tutorialsNavFlag) {
  const menuRow = db.prepare('SELECT value FROM app_config WHERE key = ?').get('menu') as
    | { value: string }
    | undefined;
  if (menuRow) {
    try {
      const parsed = JSON.parse(menuRow.value) as MenuItem[];
      if (Array.isArray(parsed)) {
        let changed = false;
        const nextMenu = parsed.map((item) => {
          if (
            item.slug === 'tutorials' &&
            item.showToCustomer !== false &&
            !item.showInHeader &&
            !item.showInFooter
          ) {
            changed = true;
            return { ...item, showInHeader: true, showInFooter: true };
          }
          return item;
        });
        if (changed) {
          db.prepare('UPDATE app_config SET value = ?, updated_at = datetime(\'now\') WHERE key = ?').run(
            JSON.stringify(nextMenu),
            'menu',
          );
        }
      }
    } catch {
      // Ignore malformed menu JSON
    }
  }
  db.prepare('INSERT INTO app_config (key, value) VALUES (?, ?)').run(
    'tutorials_menu_nav_v2',
    'true',
  );
}

const seededRegisterFlag = db
  .prepare('SELECT value FROM app_config WHERE key = ?')
  .get('register_menu_seeded') as { value: string } | undefined;
if (!seededRegisterFlag) {
  const menuRow = db.prepare('SELECT value FROM app_config WHERE key = ?').get('menu') as
    | { value: string }
    | undefined;
  if (menuRow) {
    try {
      const parsed = JSON.parse(menuRow.value) as MenuItem[];
      if (Array.isArray(parsed) && !parsed.some((m) => m.slug === 'register')) {
        const loginIdx = parsed.findIndex((m) => m.slug === 'login');
        const insertAt = loginIdx >= 0 ? loginIdx : parsed.length;
        const nextMenu = [...parsed];
        nextMenu.splice(insertAt, 0, {
          id: 'menu-register',
          label: 'Create Account',
          slug: 'register',
          type: 'builtin',
          showToCustomer: true,
          showInHeader: true,
          showInFooter: true,
          sortOrder: insertAt,
        });
        const reordered = nextMenu.map((item, idx) => ({ ...item, sortOrder: idx }));
        db.prepare('UPDATE app_config SET value = ?, updated_at = datetime(\'now\') WHERE key = ?').run(
          JSON.stringify(reordered),
          'menu',
        );
      }
    } catch {
      // Ignore malformed menu JSON
    }
  }
  db.prepare('INSERT INTO app_config (key, value) VALUES (?, ?)').run(
    'register_menu_seeded',
    'true',
  );
}

const PERMANENT_ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'baffourgideon05@gmail.com')
  .trim()
  .toLowerCase();
const PERMANENT_ADMIN_HASH = (
  process.env.ADMIN_PASSWORD_HASH ||
  'ade602f65c450d014ea04b351dccf622:b2f1f588e60fa50bb3cc18ed72992d285c0e164593df206cb96bf3ad48b9a2ddb51a20cb180ff1dc21a4a0a3f6c6a201e38d7f35851f27b7c5f9b21a29eff65a'
).trim();

db.prepare(
  `INSERT INTO admin_credentials (id, email, password_hash)
   VALUES (1, ?, ?)
   ON CONFLICT(id) DO UPDATE SET
     email = excluded.email,
     password_hash = excluded.password_hash`,
).run(PERMANENT_ADMIN_EMAIL, PERMANENT_ADMIN_HASH);

export function isAdminEmail(email: string): boolean {
  return email.trim().toLowerCase() === PERMANENT_ADMIN_EMAIL;
}

export function getAdminCredentials(): { email: string; password_hash: string } {
  const row = db
    .prepare('SELECT email, password_hash FROM admin_credentials WHERE id = 1')
    .get() as { email: string; password_hash: string } | undefined;
  return row ?? { email: PERMANENT_ADMIN_EMAIL, password_hash: PERMANENT_ADMIN_HASH };
}

function readJsonConfig<T>(key: string, fallback: T): T {
  const row = db.prepare('SELECT value FROM app_config WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  if (!row) return fallback;
  try {
    return { ...fallback, ...JSON.parse(row.value) };
  } catch {
    return fallback;
  }
}

function readJsonArrayConfig<T>(key: string, fallback: T[]): T[] {
  const row = db.prepare('SELECT value FROM app_config WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  if (!row) return fallback;
  try {
    const parsed = JSON.parse(row.value);
    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

let cachedPublicSiteConfig: PublicSiteConfig | null = null;

export function invalidateSiteConfigCache(): void {
  cachedPublicSiteConfig = null;
}

export function writeConfig(key: string, value: unknown): void {
  db.prepare(
    `INSERT INTO app_config (key, value, updated_at)
     VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`,
  ).run(key, JSON.stringify(value));
  invalidateSiteConfigCache();
}

export interface InternalSettings {
  activationFeeGhs: number;
  createAccountLink: string;
  paystackPublicKey: string;
  paystackSecretKey: string;
}

export function getInternalSettings(): InternalSettings {
  const stored = readJsonConfig<InternalSettings>('settings', DEFAULT_SETTINGS);
  const envPublicKey = (process.env.PAYSTACK_PUBLIC_KEY || '').trim();
  const envSecretKey = (process.env.PAYSTACK_SECRET_KEY || '').trim();
  return {
    activationFeeGhs: Number(stored.activationFeeGhs) > 0 ? Number(stored.activationFeeGhs) : 150,
    createAccountLink: stored.createAccountLink || DEFAULT_SETTINGS.createAccountLink,
    paystackPublicKey: (stored.paystackPublicKey || '').trim() || envPublicKey,
    paystackSecretKey: (stored.paystackSecretKey || '').trim() || envSecretKey,
  };
}

export function getAdminSettingsView(): AdminSettingsView {
  const s = getInternalSettings();
  const hasSecret = s.paystackSecretKey.trim().length > 0;
  const masked = hasSecret
    ? `${s.paystackSecretKey.slice(0, 7)}••••${s.paystackSecretKey.slice(-4)}`
    : '';
  return {
    activationFeeGhs: s.activationFeeGhs,
    createAccountLink: s.createAccountLink,
    paystackPublicKey: s.paystackPublicKey,
    hasPaystackSecretKey: hasSecret,
    paystackSecretKeyMasked: masked,
  };
}

export function getThemeConfig(): ThemeConfig {
  return readJsonConfig<ThemeConfig>('theme', DEFAULT_THEME);
}

export function getContentConfig(): ContentConfig {
  return readJsonConfig<ContentConfig>('content', DEFAULT_CONTENT);
}

export function getMenuConfig(): MenuItem[] {
  const items = readJsonArrayConfig<MenuItem>('menu', DEFAULT_MENU);
  return [...items]
    .map((item) => {
      const adminOnly = Boolean(item.adminOnly);
      const showToCustomer = !adminOnly && item.showToCustomer !== false;
      return {
        ...item,
        adminOnly,
        showToCustomer,
        showInHeader: showToCustomer && Boolean(item.showInHeader),
        showInFooter: showToCustomer && Boolean(item.showInFooter),
      };
    })
    .sort((a, b) => a.sortOrder - b.sortOrder);
}

export function getPublicMenuConfig(): MenuItem[] {
  return getMenuConfig()
    .filter((item) => !(item.adminOnly && item.type !== 'builtin'))
    .map((item) => {
      if (item.adminOnly || item.showToCustomer === false) {
        return {
          id: item.id,
          label: item.adminOnly ? '' : item.label,
          slug: item.slug,
          type: item.type,
          showToCustomer: false,
          adminOnly: Boolean(item.adminOnly),
          showInHeader: false,
          showInFooter: false,
          sortOrder: item.sortOrder,
        };
      }
      return item;
    });
}

export function getPublicSiteConfig(): PublicSiteConfig {
  if (cachedPublicSiteConfig && cachedPublicSiteConfig.paystackConfigured) {
    return cachedPublicSiteConfig;
  }
  const settings = getInternalSettings();
  const nextConfig: PublicSiteConfig = {
    theme: getThemeConfig(),
    content: getContentConfig(),
    menu: getPublicMenuConfig(),
    activationFeeGhs: settings.activationFeeGhs,
    paystackPublicKey: settings.paystackPublicKey,
    paystackConfigured:
      settings.paystackPublicKey.trim().length > 0 &&
      settings.paystackSecretKey.trim().length > 0,
    createAccountLink: settings.createAccountLink,
  };
  cachedPublicSiteConfig = nextConfig;
  return nextConfig;
}

// --- Password Hashing (scrypt + random salt) ---
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const expectedBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (expectedBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, derivedBuf);
}

export function normalizePhoneLast9(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  return digits.length >= 9 ? digits.slice(-9) : digits;
}

// --- HMAC Signed Bearer Tokens ---
const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : crypto
        .createHash('sha256')
        .update(`${PERMANENT_ADMIN_HASH}:${process.env.URL || 'local-dev'}`)
        .digest('hex');

export interface TokenPayload {
  role: 'admin' | 'customer' | 'media';
  sub: string;
  customerId?: number;
  exp: number;
}

export function signToken(payload: Omit<TokenPayload, 'exp'>, ttlSeconds = 60 * 60 * 24): string {
  const fullPayload: TokenPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyToken(token: string): TokenPayload | null {
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;
  const encoded = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as TokenPayload;
    if (!parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

// --- Customer Queries (never expose password_hash!) ---
interface RawCustomerPublicRow {
  id: number;
  full_name: string;
  store_name: string;
  email: string;
  phone: string;
  recommended_by: string;
  amount_paid: number;
  payment_reference: string;
  payment_channel: string;
  payment_status: string;
  paid_at: string | null;
  created_at: string;
  has_account?: number;
}

function mapCustomerPublic(row: RawCustomerPublicRow): CustomerPublicRecord {
  return {
    id: row.id,
    fullName: row.full_name,
    storeName: row.store_name,
    email: row.email,
    phone: row.phone,
    recommendedBy: row.recommended_by,
    amountPaid: Number(row.amount_paid) || 0,
    paymentReference: row.payment_reference,
    paymentChannel: row.payment_channel,
    paymentStatus: row.payment_status === 'paid' ? 'paid' : 'pending',
    paidAt: row.paid_at,
    createdAt: row.created_at,
    hasAccount: Number(row.has_account) === 1,
  };
}

export function getCustomerPublicById(id: number): CustomerPublicRecord | null {
  const row = db
    .prepare(
      `SELECT id, full_name, store_name, email, phone, recommended_by,
              amount_paid, payment_reference, payment_channel, payment_status, paid_at, created_at,
              (CASE WHEN TRIM(password_hash) != '' THEN 1 ELSE 0 END) AS has_account
       FROM customers WHERE id = ?`,
    )
    .get(id) as RawCustomerPublicRow | undefined;
  return row ? mapCustomerPublic(row) : null;
}

export function getAdminCustomerSummary(filters: {
  search?: string;
  fromDate?: string;
  toDate?: string;
  status?: string;
}): AdminCustomerSummary {
  const conditions: string[] = [];
  const params: (string | number)[] = [];

  if (filters.search && filters.search.trim().length > 0) {
    const q = `%${filters.search.trim().toLowerCase()}%`;
    conditions.push(
      '(LOWER(full_name) LIKE ? OR LOWER(email) LIKE ? OR LOWER(phone) LIKE ? OR LOWER(store_name) LIKE ?)',
    );
    params.push(q, q, q, q);
  }

  if (filters.status === 'paid' || filters.status === 'pending') {
    conditions.push('payment_status = ?');
    params.push(filters.status);
  }

  if (filters.fromDate && /^\d{4}-\d{2}-\d{2}$/.test(filters.fromDate)) {
    conditions.push("date(COALESCE(paid_at, created_at)) >= date(?)");
    params.push(filters.fromDate);
  }

  if (filters.toDate && /^\d{4}-\d{2}-\d{2}$/.test(filters.toDate)) {
    conditions.push("date(COALESCE(paid_at, created_at)) <= date(?)");
    params.push(filters.toDate);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT id, full_name, store_name, email, phone, recommended_by,
              amount_paid, payment_reference, payment_channel, payment_status, paid_at, created_at,
              (CASE WHEN TRIM(password_hash) != '' THEN 1 ELSE 0 END) AS has_account
       FROM customers
       ${whereClause}
       ORDER BY COALESCE(paid_at, created_at) DESC, id DESC`,
    )
    .all(...params) as RawCustomerPublicRow[];

  const totals = db
    .prepare(
      `SELECT
         SUM(CASE WHEN payment_status = 'paid' THEN 1 ELSE 0 END) AS paid_count,
         COALESCE(SUM(CASE WHEN payment_status = 'paid' THEN amount_paid ELSE 0 END), 0) AS total_amount,
         SUM(CASE WHEN payment_status != 'paid' THEN 1 ELSE 0 END) AS pending_count
       FROM customers`,
    )
    .get() as { paid_count: number | null; total_amount: number | null; pending_count: number | null };

  return {
    totalPaidCustomers: Number(totals.paid_count || 0),
    totalAmountCollected: Number(totals.total_amount || 0),
    pendingCustomers: Number(totals.pending_count || 0),
    customers: rows.map(mapCustomerPublic),
  };
}

export function getAdminPaymentTrends(
  granularity: 'daily' | 'monthly',
  range: number,
): AdminTrendsResponse {
  const safeRange =
    granularity === 'daily'
      ? Math.min(Math.max(range, 7), 90)
      : Math.min(Math.max(range, 3), 24);

  const now = new Date();
  const buckets = new Map<string, TrendPoint>();
  const orderedKeys: string[] = [];

  if (granularity === 'daily') {
    for (let i = safeRange - 1; i >= 0; i--) {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - i));
      const key = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('en-GH', {
        month: 'short',
        day: 'numeric',
        timeZone: 'UTC',
      });
      buckets.set(key, { periodKey: key, label, amountCollected: 0, paidCount: 0 });
      orderedKeys.push(key);
    }

    const startKey = orderedKeys[0];
    const rows = db
      .prepare(
        `SELECT substr(COALESCE(paid_at, created_at), 1, 10) AS period_key,
                COALESCE(SUM(amount_paid), 0) AS amount_collected,
                COUNT(*) AS paid_count
         FROM customers
         WHERE payment_status = 'paid'
           AND substr(COALESCE(paid_at, created_at), 1, 10) >= ?
         GROUP BY period_key
         ORDER BY period_key ASC`,
      )
      .all(startKey) as Array<{
      period_key: string;
      amount_collected: number;
      paid_count: number;
    }>;

    for (const r of rows) {
      const target = buckets.get(r.period_key);
      if (target) {
        target.amountCollected = Number(r.amount_collected || 0);
        target.paidCount = Number(r.paid_count || 0);
      }
    }
  } else {
    for (let i = safeRange - 1; i >= 0; i--) {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
      const key = d.toISOString().slice(0, 7);
      const label = d.toLocaleDateString('en-GH', {
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
      });
      buckets.set(key, { periodKey: key, label, amountCollected: 0, paidCount: 0 });
      orderedKeys.push(key);
    }

    const startKey = orderedKeys[0];
    const rows = db
      .prepare(
        `SELECT substr(COALESCE(paid_at, created_at), 1, 7) AS period_key,
                COALESCE(SUM(amount_paid), 0) AS amount_collected,
                COUNT(*) AS paid_count
         FROM customers
         WHERE payment_status = 'paid'
           AND substr(COALESCE(paid_at, created_at), 1, 7) >= ?
         GROUP BY period_key
         ORDER BY period_key ASC`,
      )
      .all(startKey) as Array<{
      period_key: string;
      amount_collected: number;
      paid_count: number;
    }>;

    for (const r of rows) {
      const target = buckets.get(r.period_key);
      if (target) {
        target.amountCollected = Number(r.amount_collected || 0);
        target.paidCount = Number(r.paid_count || 0);
      }
    }
  }

  const startPeriod = orderedKeys[0];
  const channelRows = db
    .prepare(
      `SELECT CASE WHEN TRIM(payment_channel) = '' THEN 'paystack' ELSE LOWER(TRIM(payment_channel)) END AS channel,
              COALESCE(SUM(amount_paid), 0) AS amount_collected,
              COUNT(*) AS paid_count
       FROM customers
       WHERE payment_status = 'paid'
         AND substr(COALESCE(paid_at, created_at), 1, ?) >= ?
       GROUP BY channel
       ORDER BY amount_collected DESC`,
    )
    .all(granularity === 'daily' ? 10 : 7, startPeriod) as Array<{
    channel: string;
    amount_collected: number;
    paid_count: number;
  }>;

  const series = orderedKeys.map((k) => buckets.get(k)!);
  const periodTotalAmount = series.reduce((sum, p) => sum + p.amountCollected, 0);
  const periodPaidCount = series.reduce((sum, p) => sum + p.paidCount, 0);
  const channels: ChannelBreakdownItem[] = channelRows.map((c) => ({
    channel: c.channel,
    amountCollected: Number(c.amount_collected || 0),
    paidCount: Number(c.paid_count || 0),
  }));

  return {
    granularity,
    range: safeRange,
    periodTotalAmount,
    periodPaidCount,
    averagePayment: periodPaidCount > 0 ? periodTotalAmount / periodPaidCount : 0,
    series,
    channels,
  };
}

// --- Tutorial Videos ---
interface RawTutorialVideoRow {
  id: number;
  title: string;
  description: string;
  video_url: string;
  mime_type: string;
  file_size_bytes: number;
  sort_order: number;
  is_published: number;
  created_at: string;
}

function mapTutorialVideo(row: RawTutorialVideoRow): TutorialVideo {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    videoUrl: row.video_url,
    mimeType: row.mime_type,
    fileSizeBytes: Number(row.file_size_bytes || 0),
    sortOrder: Number(row.sort_order || 0),
    isPublished: Number(row.is_published) === 1,
    createdAt: row.created_at,
  };
}

export function listTutorialVideos(publishedOnly: boolean): TutorialVideo[] {
  const sql = publishedOnly
    ? `SELECT id, title, description, video_url, mime_type, file_size_bytes, sort_order, is_published, created_at
       FROM tutorial_videos
       WHERE is_published = 1
       ORDER BY sort_order ASC, id ASC`
    : `SELECT id, title, description, video_url, mime_type, file_size_bytes, sort_order, is_published, created_at
       FROM tutorial_videos
       ORDER BY sort_order ASC, id ASC`;
  const rows = db.prepare(sql).all() as RawTutorialVideoRow[];
  return rows.map(mapTutorialVideo);
}

export function createTutorialVideo(input: {
  title: string;
  description: string;
  videoUrl: string;
  mimeType: string;
  fileSizeBytes: number;
  isPublished: boolean;
}): TutorialVideo {
  const maxRow = db
    .prepare('SELECT COALESCE(MAX(sort_order), -1) AS max_order FROM tutorial_videos')
    .get() as { max_order: number };
  const nextOrder = Number(maxRow.max_order) + 1;

  const info = db
    .prepare(
      `INSERT INTO tutorial_videos (title, description, video_url, mime_type, file_size_bytes, sort_order, is_published)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      input.title,
      input.description,
      input.videoUrl,
      input.mimeType,
      input.fileSizeBytes,
      nextOrder,
      input.isPublished ? 1 : 0,
    );

  const created = db
    .prepare(
      `SELECT id, title, description, video_url, mime_type, file_size_bytes, sort_order, is_published, created_at
       FROM tutorial_videos WHERE id = ?`,
    )
    .get(Number(info.lastInsertRowid)) as RawTutorialVideoRow;
  return mapTutorialVideo(created);
}

export function updateTutorialVideo(
  id: number,
  patch: { title?: string; description?: string; isPublished?: boolean },
): TutorialVideo | null {
  const existing = db
    .prepare(
      `SELECT id, title, description, video_url, mime_type, file_size_bytes, sort_order, is_published, created_at
       FROM tutorial_videos WHERE id = ?`,
    )
    .get(id) as RawTutorialVideoRow | undefined;
  if (!existing) return null;

  const nextTitle = patch.title !== undefined ? patch.title : existing.title;
  const nextDescription = patch.description !== undefined ? patch.description : existing.description;
  const nextPublished =
    patch.isPublished !== undefined ? (patch.isPublished ? 1 : 0) : existing.is_published;

  db.prepare(
    `UPDATE tutorial_videos
     SET title = ?, description = ?, is_published = ?
     WHERE id = ?`,
  ).run(nextTitle, nextDescription, nextPublished, id);

  const updated = db
    .prepare(
      `SELECT id, title, description, video_url, mime_type, file_size_bytes, sort_order, is_published, created_at
       FROM tutorial_videos WHERE id = ?`,
    )
    .get(id) as RawTutorialVideoRow;
  return mapTutorialVideo(updated);
}

export function reorderTutorialVideos(orderedIds: number[]): TutorialVideo[] {
  const stmt = db.prepare('UPDATE tutorial_videos SET sort_order = ? WHERE id = ?');
  const tx = db.transaction(() => {
    orderedIds.forEach((id, idx) => {
      stmt.run(idx, id);
    });
  });
  tx();
  return listTutorialVideos(false);
}

export function deleteTutorialVideo(id: number): TutorialVideo | null {
  const existing = db
    .prepare(
      `SELECT id, title, description, video_url, mime_type, file_size_bytes, sort_order, is_published, created_at
       FROM tutorial_videos WHERE id = ?`,
    )
    .get(id) as RawTutorialVideoRow | undefined;
  if (!existing) return null;
  db.prepare('DELETE FROM tutorial_videos WHERE id = ?').run(id);
  return mapTutorialVideo(existing);
}

// --- Brevo Settings, Email Templates & Logs ---
export interface InternalBrevoConfig {
  brevoApiKey: string;
  senderEmail: string;
  senderName: string;
  replyTo: string;
  autoSendActivationEmail: boolean;
  autoSendWelcomeEmail: boolean;
}

export function getInternalBrevoConfig(): InternalBrevoConfig {
  const stored = readJsonConfig<InternalBrevoConfig>('brevo_settings', {
    brevoApiKey: '',
    senderEmail: '',
    senderName: DEFAULT_CONTENT.siteName,
    replyTo: '',
    autoSendActivationEmail: false,
    autoSendWelcomeEmail: false,
  });
  const envKey = (process.env.BREVO_API_KEY || '').trim();
  const envEmail = (process.env.BREVO_SENDER_EMAIL || '').trim();
  const envName = (process.env.BREVO_SENDER_NAME || '').trim();
  return {
    brevoApiKey: (stored.brevoApiKey || '').trim() || envKey,
    senderEmail: (stored.senderEmail || '').trim() || envEmail,
    senderName: (stored.senderName || '').trim() || envName || getContentConfig().siteName,
    replyTo: (stored.replyTo || '').trim(),
    autoSendActivationEmail: Boolean(stored.autoSendActivationEmail),
    autoSendWelcomeEmail: Boolean(stored.autoSendWelcomeEmail),
  };
}

export function getBrevoAdminView(): BrevoConfigView {
  const b = getInternalBrevoConfig();
  const hasKey = b.brevoApiKey.length > 0;
  const masked = hasKey
    ? b.brevoApiKey.length > 12
      ? `${b.brevoApiKey.slice(0, 8)}••••${b.brevoApiKey.slice(-4)}`
      : `${b.brevoApiKey.slice(0, 3)}••••`
    : '';
  return {
    hasBrevoApiKey: hasKey,
    brevoApiKeyMasked: masked,
    senderEmail: b.senderEmail,
    senderName: b.senderName,
    replyTo: b.replyTo,
    autoSendActivationEmail: b.autoSendActivationEmail,
    autoSendWelcomeEmail: b.autoSendWelcomeEmail,
  };
}

export function saveBrevoConfig(next: InternalBrevoConfig): void {
  writeConfig('brevo_settings', next);
}

interface RawEmailTemplateRow {
  id: number;
  slug: string;
  name: string;
  subject: string;
  html_body: string;
  text_body: string;
  category: string;
  is_active: number;
  updated_at: string;
  created_at: string;
}

function mapEmailTemplate(row: RawEmailTemplateRow): EmailTemplate {
  const category =
    row.category === 'reminder' || row.category === 'announcement'
      ? row.category
      : 'transactional';
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    subject: row.subject,
    htmlBody: row.html_body,
    textBody: row.text_body,
    category,
    isActive: Number(row.is_active) === 1,
    updatedAt: row.updated_at,
    createdAt: row.created_at,
  };
}

export function listEmailTemplates(): EmailTemplate[] {
  const rows = db
    .prepare(
      `SELECT id, slug, name, subject, html_body, text_body, category, is_active, updated_at, created_at
       FROM email_templates
       ORDER BY id ASC`,
    )
    .all() as RawEmailTemplateRow[];
  return rows.map(mapEmailTemplate);
}

export function getEmailTemplateById(id: number): EmailTemplate | null {
  const row = db
    .prepare(
      `SELECT id, slug, name, subject, html_body, text_body, category, is_active, updated_at, created_at
       FROM email_templates WHERE id = ?`,
    )
    .get(id) as RawEmailTemplateRow | undefined;
  return row ? mapEmailTemplate(row) : null;
}

export function getEmailTemplateBySlug(slug: string): EmailTemplate | null {
  const row = db
    .prepare(
      `SELECT id, slug, name, subject, html_body, text_body, category, is_active, updated_at, created_at
       FROM email_templates WHERE slug = ?`,
    )
    .get(slug) as RawEmailTemplateRow | undefined;
  return row ? mapEmailTemplate(row) : null;
}

export function createEmailTemplate(input: {
  slug: string;
  name: string;
  subject: string;
  htmlBody: string;
  textBody: string;
  category: 'transactional' | 'reminder' | 'announcement';
  isActive: boolean;
}): EmailTemplate {
  const info = db
    .prepare(
      `INSERT INTO email_templates (slug, name, subject, html_body, text_body, category, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      input.slug,
      input.name,
      input.subject,
      input.htmlBody,
      input.textBody,
      input.category,
      input.isActive ? 1 : 0,
    );
  return getEmailTemplateById(Number(info.lastInsertRowid))!;
}

export function updateEmailTemplate(
  id: number,
  patch: {
    name?: string;
    subject?: string;
    htmlBody?: string;
    textBody?: string;
    category?: 'transactional' | 'reminder' | 'announcement';
    isActive?: boolean;
  },
): EmailTemplate | null {
  const existing = getEmailTemplateById(id);
  if (!existing) return null;
  db.prepare(
    `UPDATE email_templates
     SET name = ?, subject = ?, html_body = ?, text_body = ?, category = ?, is_active = ?, updated_at = datetime('now')
     WHERE id = ?`,
  ).run(
    patch.name ?? existing.name,
    patch.subject ?? existing.subject,
    patch.htmlBody ?? existing.htmlBody,
    patch.textBody ?? existing.textBody,
    patch.category ?? existing.category,
    (patch.isActive ?? existing.isActive) ? 1 : 0,
    id,
  );
  return getEmailTemplateById(id);
}

export function deleteEmailTemplate(id: number): boolean {
  const info = db.prepare('DELETE FROM email_templates WHERE id = ?').run(id);
  return info.changes > 0;
}

interface RawEmailLogRow {
  id: number;
  recipient_email: string;
  recipient_name: string;
  subject: string;
  template_slug: string;
  provider: string;
  message_id: string;
  status: string;
  error_message: string;
  created_at: string;
}

export function insertEmailLog(entry: {
  recipientEmail: string;
  recipientName: string;
  subject: string;
  templateSlug?: string;
  provider?: string;
  messageId?: string;
  status: 'sent' | 'failed';
  errorMessage?: string;
}): void {
  db.prepare(
    `INSERT INTO email_logs (recipient_email, recipient_name, subject, template_slug, provider, message_id, status, error_message)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    entry.recipientEmail,
    entry.recipientName,
    entry.subject,
    entry.templateSlug || '',
    entry.provider || 'brevo',
    entry.messageId || '',
    entry.status,
    entry.errorMessage || '',
  );
}

export function listEmailLogs(limitCount = 100): EmailLogRecord[] {
  const rows = db
    .prepare(
      `SELECT id, recipient_email, recipient_name, subject, template_slug, provider, message_id, status, error_message, created_at
       FROM email_logs
       ORDER BY id DESC
       LIMIT ?`,
    )
    .all(Math.min(Math.max(limitCount, 1), 250)) as RawEmailLogRow[];

  return rows.map((r) => ({
    id: r.id,
    recipientEmail: r.recipient_email,
    recipientName: r.recipient_name,
    subject: r.subject,
    templateSlug: r.template_slug,
    provider: r.provider,
    messageId: r.message_id,
    status: r.status === 'failed' ? 'failed' : 'sent',
    errorMessage: r.error_message,
    createdAt: r.created_at,
  }));
}


