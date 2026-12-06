import type { CustomerPublicRecord } from '../src/types.ts';
import {
  getContentConfig,
  getEmailTemplateBySlug,
  getInternalBrevoConfig,
  getInternalSettings,
  insertEmailLog,
} from './db.ts';

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatGhsText(amount: number): string {
  return `GHS ${Number(amount || 0).toLocaleString('en-GH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export interface EmailTemplateVariables {
  fullName: string;
  storeName: string;
  email: string;
  phone: string;
  recommendedBy: string;
  amountPaid: string;
  paymentReference: string;
  siteName: string;
  createAccountLink: string;
  tutorialsLink: string;
  loginLink: string;
}

export function buildCustomerTemplateVariables(
  customer: Partial<CustomerPublicRecord> & { email: string; fullName?: string; storeName?: string },
  origin: string,
): EmailTemplateVariables {
  const settings = getInternalSettings();
  const content = getContentConfig();
  const cleanOrigin = origin.replace(/\/+$/, '');
  const safeCreateLink = /^https?:\/\//i.test(settings.createAccountLink)
    ? settings.createAccountLink
    : `${cleanOrigin}/#login`;

  return {
    fullName: customer.fullName?.trim() || 'Merchant',
    storeName: customer.storeName?.trim() || 'Your Store',
    email: customer.email.trim(),
    phone: customer.phone?.trim() || '',
    recommendedBy: customer.recommendedBy?.trim() || '',
    amountPaid: formatGhsText(customer.amountPaid || settings.activationFeeGhs),
    paymentReference: customer.paymentReference?.trim() || 'Pending',
    siteName: content.siteName || 'KentePay Activation',
    createAccountLink: safeCreateLink,
    tutorialsLink: `${cleanOrigin}/#tutorials`,
    loginLink: `${cleanOrigin}/#login`,
  };
}

export function renderEmailTemplate(
  subjectTemplate: string,
  htmlTemplate: string,
  textTemplate: string,
  vars: EmailTemplateVariables,
): { subject: string; htmlContent: string; textContent: string } {
  const keys = Object.keys(vars) as Array<keyof EmailTemplateVariables>;

  let subject = subjectTemplate;
  let htmlContent = htmlTemplate;
  let textContent = textTemplate;

  for (const key of keys) {
    const token = `{{${key}}}`;
    const rawVal = vars[key] ?? '';
    const htmlSafeVal = escapeHtml(rawVal);
    subject = subject.split(token).join(rawVal);
    textContent = textContent.split(token).join(rawVal);
    htmlContent = htmlContent.split(token).join(htmlSafeVal);
  }

  return { subject, htmlContent, textContent };
}

export async function verifyBrevoConnection(apiKey: string): Promise<{
  email: string;
  companyName: string;
}> {
  const res = await fetch('https://api.brevo.com/v3/account', {
    method: 'GET',
    headers: {
      'api-key': apiKey.trim(),
      Accept: 'application/json',
    },
  });

  let data: { email?: string; companyName?: string; message?: string } = {};
  try {
    data = (await res.json()) as { email?: string; companyName?: string; message?: string };
  } catch {
    data = {};
  }

  if (!res.ok) {
    throw new Error(data.message || `Brevo rejected API key (${res.status}).`);
  }

  return {
    email: data.email || '',
    companyName: data.companyName || '',
  };
}

export async function sendBrevoEmail(input: {
  toEmail: string;
  toName?: string;
  subject: string;
  htmlContent: string;
  textContent?: string;
  templateSlug?: string;
}): Promise<{ messageId: string }> {
  const cfg = getInternalBrevoConfig();
  if (!cfg.brevoApiKey) {
    throw new Error('Brevo API key is not configured. Save it in Admin -> Email & Brevo.');
  }
  if (!cfg.senderEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cfg.senderEmail)) {
    throw new Error('A valid Brevo verified sender email is required.');
  }

  const payload: Record<string, unknown> = {
    sender: {
      name: cfg.senderName || 'Merchant Portal',
      email: cfg.senderEmail,
    },
    to: [
      {
        email: input.toEmail.trim(),
        name: (input.toName || input.toEmail).trim().slice(0, 120),
      },
    ],
    subject: input.subject.trim().slice(0, 220),
    htmlContent: input.htmlContent,
  };

  if (input.textContent && input.textContent.trim().length > 0) {
    payload.textContent = input.textContent.trim();
  }
  if (cfg.replyTo && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cfg.replyTo)) {
    payload.replyTo = {
      email: cfg.replyTo,
      name: cfg.senderName || cfg.replyTo,
    };
  }

  try {
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': cfg.brevoApiKey,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
    });

    let body: { messageId?: string; message?: string; code?: string } = {};
    try {
      body = (await res.json()) as { messageId?: string; message?: string; code?: string };
    } catch {
      body = {};
    }

    if (!res.ok) {
      const errMsg = body.message || body.code || `Brevo API error (${res.status})`;
      insertEmailLog({
        recipientEmail: input.toEmail.trim(),
        recipientName: input.toName || '',
        subject: input.subject,
        templateSlug: input.templateSlug,
        status: 'failed',
        errorMessage: errMsg,
      });
      throw new Error(errMsg);
    }

    const messageId = body.messageId || '';
    insertEmailLog({
      recipientEmail: input.toEmail.trim(),
      recipientName: input.toName || '',
      subject: input.subject,
      templateSlug: input.templateSlug,
      messageId,
      status: 'sent',
    });

    return { messageId };
  } catch (err) {
    if (err instanceof Error && err.message.includes('Brevo')) {
      throw err;
    }
    const reason = err instanceof Error ? err.message : 'Network error';
    insertEmailLog({
      recipientEmail: input.toEmail.trim(),
      recipientName: input.toName || '',
      subject: input.subject,
      templateSlug: input.templateSlug,
      status: 'failed',
      errorMessage: reason,
    });
    throw new Error(`Could not reach Brevo API: ${reason}`);
  }
}

export async function sendTemplateEmailToCustomer(params: {
  slug: string;
  customer: CustomerPublicRecord;
  origin: string;
}): Promise<void> {
  const cfg = getInternalBrevoConfig();
  if (!cfg.brevoApiKey || !cfg.senderEmail) return;

  const tpl = getEmailTemplateBySlug(params.slug);
  if (!tpl || !tpl.isActive) return;

  const vars = buildCustomerTemplateVariables(params.customer, params.origin);
  const rendered = renderEmailTemplate(tpl.subject, tpl.htmlBody, tpl.textBody, vars);

  await sendBrevoEmail({
    toEmail: params.customer.email,
    toName: params.customer.fullName,
    subject: rendered.subject,
    htmlContent: rendered.htmlContent,
    textContent: rendered.textContent,
    templateSlug: tpl.slug,
  });
}
