import {
  CheckCircle2,
  Code2,
  Eye,
  FilePlus2,
  History,
  KeyRound,
  Mail,
  Send,
  Trash2,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { api, formatDateTime, formatGhs } from '../lib/api.ts';
import type {
  BrevoConfigView,
  CustomerPublicRecord,
  EmailLogRecord,
  EmailTemplate,
} from '../types.ts';

type EmailSubTab = 'compose' | 'templates' | 'settings';

const TEMPLATE_VARIABLES: Array<{ token: string; label: string }> = [
  { token: '{{fullName}}', label: 'Customer Name' },
  { token: '{{storeName}}', label: 'Store Name' },
  { token: '{{email}}', label: 'Customer Email' },
  { token: '{{phone}}', label: 'Phone' },
  { token: '{{amountPaid}}', label: 'Amount Paid' },
  { token: '{{paymentReference}}', label: 'Payment Ref' },
  { token: '{{siteName}}', label: 'Site Name' },
  { token: '{{createAccountLink}}', label: 'Create Account Link' },
  { token: '{{tutorialsLink}}', label: 'Tutorial Videos Link' },
  { token: '{{loginLink}}', label: 'Client Area Link' },
];

function escapeHtmlClient(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderPreviewHtml(
  htmlTemplate: string,
  siteName: string,
  sampleCustomer?: CustomerPublicRecord | null,
): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://your-site.example';
  const vars: Record<string, string> = {
    fullName: sampleCustomer?.fullName || 'Kwame Mensah',
    storeName: sampleCustomer?.storeName || 'Accra Fresh Mart',
    email: sampleCustomer?.email || 'kwame@accrafresh.com',
    phone: sampleCustomer?.phone || '0241234567',
    recommendedBy: sampleCustomer?.recommendedBy || 'Kofi Boateng',
    amountPaid: formatGhs(sampleCustomer?.amountPaid || 150),
    paymentReference: sampleCustomer?.paymentReference || 'KENTE_DEMO_1024',
    siteName: siteName || 'KentePay Activation',
    createAccountLink: `${origin}/#register`,
    tutorialsLink: `${origin}/#tutorials`,
    loginLink: `${origin}/#login`,
  };

  let out = htmlTemplate || '<p style="font-family:Arial,sans-serif;color:#52606D;">Empty template body.</p>';
  for (const [key, val] of Object.entries(vars)) {
    out = out.split(`{{${key}}}`).join(escapeHtmlClient(val));
  }
  return out;
}

interface AdminEmailSectionProps {
  token: string;
  customers: CustomerPublicRecord[];
  siteName: string;
  onNotify: (type: 'ok' | 'err', text: string) => void;
}

export function AdminEmailSection({
  token,
  customers,
  siteName,
  onNotify,
}: AdminEmailSectionProps) {
  const [subTab, setSubTab] = useState<EmailSubTab>('compose');
  const [loading, setLoading] = useState(true);

  // Brevo API config state
  const [brevoConfig, setBrevoConfig] = useState<BrevoConfigView | null>(null);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [senderNameInput, setSenderNameInput] = useState(siteName || '');
  const [senderEmailInput, setSenderEmailInput] = useState('');
  const [replyToInput, setReplyToInput] = useState('');
  const [autoActivationEmail, setAutoActivationEmail] = useState(true);
  const [autoWelcomeEmail, setAutoWelcomeEmail] = useState(true);
  const [savingConfig, setSavingConfig] = useState(false);

  // Connection verification & test email
  const [testRecipient, setTestRecipient] = useState('');
  const [testingConnection, setTestingConnection] = useState(false);
  const [verifiedAccountLabel, setVerifiedAccountLabel] = useState('');

  // Templates state
  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState<number | 'new'>('new');
  const [tplName, setTplName] = useState('');
  const [tplSlug, setTplSlug] = useState('');
  const [tplCategory, setTplCategory] = useState<'transactional' | 'reminder' | 'announcement'>('transactional');
  const [tplSubject, setTplSubject] = useState('');
  const [tplHtmlBody, setTplHtmlBody] = useState('');
  const [tplTextBody, setTplTextBody] = useState('');
  const [tplIsActive, setTplIsActive] = useState(true);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [deletingTemplate, setDeletingTemplate] = useState(false);
  const [showTplPreview, setShowTplPreview] = useState(true);

  // Compose & Send state
  const [sendMode, setSendMode] = useState<'single' | 'broadcast'>('single');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [manualEmail, setManualEmail] = useState('');
  const [manualName, setManualName] = useState('');
  const [broadcastAudience, setBroadcastAudience] = useState<'all' | 'paid' | 'pending'>('all');
  const [composeTemplateId, setComposeTemplateId] = useState<string>('');
  const [composeSubject, setComposeSubject] = useState('');
  const [composeHtml, setComposeHtml] = useState('');
  const [composeText, setComposeText] = useState('');
  const [sendingEmail, setSendingEmail] = useState(false);
  const [showComposePreview, setShowComposePreview] = useState(false);

  // Delivery logs
  const [logs, setLogs] = useState<EmailLogRecord[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [cfgRes, tplRes, logRes] = await Promise.all([
        api.adminGetEmailConfig(token),
        api.adminListEmailTemplates(token),
        api.adminListEmailLogs(token, 60),
      ]);
      setBrevoConfig(cfgRes.config);
      setSenderNameInput(cfgRes.config.senderName || siteName || '');
      setSenderEmailInput(cfgRes.config.senderEmail || '');
      setReplyToInput(cfgRes.config.replyTo || '');
      setAutoActivationEmail(cfgRes.config.autoSendActivationEmail);
      setAutoWelcomeEmail(cfgRes.config.autoSendWelcomeEmail);

      setTemplates(tplRes.templates);
      if (tplRes.templates.length > 0) {
        const first = tplRes.templates[0];
        setSelectedTemplateId((curr) => (curr === 'new' ? first.id : curr));
        setComposeTemplateId((curr) => curr || String(first.id));
        if (!composeSubject && !composeHtml) {
          setComposeSubject(first.subject);
          setComposeHtml(first.htmlBody);
          setComposeText(first.textBody);
        }
      }
      setLogs(logRes.logs);
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'Failed to load Brevo email data.');
    } finally {
      setLoading(false);
    }
  }, [token, siteName, onNotify]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // Sync editor fields when selecting a template in Templates tab
  useEffect(() => {
    if (selectedTemplateId === 'new') return;
    const found = templates.find((t) => t.id === selectedTemplateId);
    if (!found) return;
    setTplName(found.name);
    setTplSlug(found.slug);
    setTplCategory(found.category);
    setTplSubject(found.subject);
    setTplHtmlBody(found.htmlBody);
    setTplTextBody(found.textBody);
    setTplIsActive(found.isActive);
  }, [selectedTemplateId, templates]);

  const selectedCustomerObj = useMemo(() => {
    const idNum = Number(selectedCustomerId);
    if (!idNum) return null;
    return customers.find((c) => c.id === idNum) || null;
  }, [selectedCustomerId, customers]);

  const composePreviewDoc = useMemo(
    () => renderPreviewHtml(composeHtml, siteName, selectedCustomerObj),
    [composeHtml, siteName, selectedCustomerObj],
  );

  const templatePreviewDoc = useMemo(
    () => renderPreviewHtml(tplHtmlBody, siteName, null),
    [tplHtmlBody, siteName],
  );

  function startNewTemplate() {
    setSelectedTemplateId('new');
    setTplName('');
    setTplSlug('');
    setTplCategory('announcement');
    setTplSubject(`${siteName} – Important Update for {{storeName}}`);
    setTplHtmlBody(
      `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px;color:#14171A;">
  <h2 style="color:#0F5132;margin-bottom:8px;">Hello {{fullName}},</h2>
  <p style="line-height:1.6;">Write your message for <strong>{{storeName}}</strong> here.</p>
  <p style="margin-top:24px;">
    <a href="{{loginLink}}" style="display:inline-block;background:#0F5132;color:#FFFFFF;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold;">Open Client Area</a>
  </p>
</div>`,
    );
    setTplTextBody('Hello {{fullName}}, visit {{loginLink}} to open your Client Area.');
    setTplIsActive(true);
  }

  function applyComposeTemplate(templateIdStr: string) {
    setComposeTemplateId(templateIdStr);
    if (!templateIdStr) return;
    const found = templates.find((t) => t.id === Number(templateIdStr));
    if (!found) return;
    setComposeSubject(found.subject);
    setComposeHtml(found.htmlBody);
    setComposeText(found.textBody);
  }

  async function refreshLogs() {
    setLoadingLogs(true);
    try {
      const res = await api.adminListEmailLogs(token, 60);
      setLogs(res.logs);
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'Could not refresh delivery logs.');
    } finally {
      setLoadingLogs(false);
    }
  }

  async function handleSaveConfig(e: FormEvent) {
    e.preventDefault();
    setSavingConfig(true);
    try {
      const res = await api.adminSaveEmailConfig(token, {
        brevoApiKey: apiKeyInput.trim() || undefined,
        senderEmail: senderEmailInput.trim(),
        senderName: senderNameInput.trim(),
        replyTo: replyToInput.trim(),
        autoSendActivationEmail: autoActivationEmail,
        autoSendWelcomeEmail: autoWelcomeEmail,
      });
      setBrevoConfig(res.config);
      setApiKeyInput('');
      onNotify('ok', 'Brevo API settings saved cleanly.');
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'Failed to save Brevo settings.');
    } finally {
      setSavingConfig(false);
    }
  }

  async function handleTestConnection() {
    setTestingConnection(true);
    try {
      const res = await api.adminTestEmailConfig(token, {
        brevoApiKey: apiKeyInput.trim() || undefined,
        testRecipientEmail: testRecipient.trim() || undefined,
      });
      setVerifiedAccountLabel(res.accountEmail || res.companyName || 'Verified');
      if (testRecipient.trim()) {
        onNotify('ok', `Brevo connected & test email delivered to ${testRecipient.trim()}.`);
        void refreshLogs();
      } else {
        onNotify('ok', `Brevo API key verified (${res.accountEmail || res.companyName || 'Connected'}).`);
      }
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'Brevo connection test failed.');
    } finally {
      setTestingConnection(false);
    }
  }

  async function handleSaveTemplate(e: FormEvent) {
    e.preventDefault();
    setSavingTemplate(true);
    try {
      if (selectedTemplateId === 'new') {
        const res = await api.adminCreateEmailTemplate(token, {
          name: tplName.trim(),
          slug: tplSlug.trim() || undefined,
          subject: tplSubject.trim(),
          htmlBody: tplHtmlBody.trim(),
          textBody: tplTextBody.trim(),
          category: tplCategory,
          isActive: tplIsActive,
        });
        setTemplates((prev) => [...prev, res.template]);
        setSelectedTemplateId(res.template.id);
        onNotify('ok', `Template "${res.template.name}" created.`);
      } else {
        const res = await api.adminUpdateEmailTemplate(token, selectedTemplateId, {
          name: tplName.trim(),
          subject: tplSubject.trim(),
          htmlBody: tplHtmlBody.trim(),
          textBody: tplTextBody.trim(),
          category: tplCategory,
          isActive: tplIsActive,
        });
        setTemplates((prev) => prev.map((t) => (t.id === res.template.id ? res.template : t)));
        onNotify('ok', `Template "${res.template.name}" updated.`);
      }
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'Failed to save email template.');
    } finally {
      setSavingTemplate(false);
    }
  }

  async function handleDeleteTemplate(id: number) {
    setDeletingTemplate(true);
    try {
      await api.adminDeleteEmailTemplate(token, id);
      const remaining = templates.filter((t) => t.id !== id);
      setTemplates(remaining);
      if (remaining.length > 0) {
        setSelectedTemplateId(remaining[0].id);
      } else {
        startNewTemplate();
      }
      onNotify('ok', 'Email template deleted.');
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'Failed to delete email template.');
    } finally {
      setDeletingTemplate(false);
    }
  }

  async function handleSendEmailSubmit(e: FormEvent) {
    e.preventDefault();
    if (!brevoConfig?.hasBrevoApiKey || !brevoConfig.senderEmail) {
      onNotify('err', 'Configure your Brevo API Key and verified Sender Email under "Brevo API & Logs" first.');
      setSubTab('settings');
      return;
    }

    setSendingEmail(true);
    try {
      if (sendMode === 'single') {
        const res = await api.adminSendEmail(token, {
          customerId: selectedCustomerObj?.id,
          toEmail: selectedCustomerObj ? undefined : manualEmail.trim(),
          toName: selectedCustomerObj ? undefined : manualName.trim(),
          templateId: composeTemplateId ? Number(composeTemplateId) : undefined,
          subject: composeSubject.trim(),
          htmlBody: composeHtml.trim(),
          textBody: composeText.trim(),
        });
        onNotify('ok', `Email sent via Brevo to ${res.toEmail}.`);
      } else {
        const res = await api.adminBroadcastEmail(token, {
          audience: broadcastAudience,
          templateId: composeTemplateId ? Number(composeTemplateId) : undefined,
          subject: composeSubject.trim(),
          htmlBody: composeHtml.trim(),
          textBody: composeText.trim(),
        });
        if (res.failed > 0 && res.sent === 0) {
          onNotify('err', res.firstError || `Failed to send to ${res.failed} recipient(s).`);
        } else {
          onNotify(
            res.failed > 0 ? 'err' : 'ok',
            `Broadcast complete: ${res.sent} sent, ${res.failed} failed (out of ${res.total}).`,
          );
        }
      }
      void refreshLogs();
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'Email send failed.');
    } finally {
      setSendingEmail(false);
    }
  }

  if (loading) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
        Loading Brevo email workspace...
      </div>
    );
  }

  const isBrevoReady = Boolean(brevoConfig?.hasBrevoApiKey && brevoConfig?.senderEmail);

  return (
    <div className="space-y-6">
      {/* Brevo Status + Sub-navigation */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSubTab('compose')}
            className={`min-h-[40px] inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs sm:text-sm font-medium cursor-pointer ${
              subTab === 'compose'
                ? 'bg-emerald-800 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Send className="w-4 h-4" aria-hidden="true" />
            <span>Compose &amp; Send</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('templates')}
            className={`min-h-[40px] inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs sm:text-sm font-medium cursor-pointer ${
              subTab === 'templates'
                ? 'bg-emerald-800 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Code2 className="w-4 h-4" aria-hidden="true" />
            <span>Email Templates ({templates.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('settings')}
            className={`min-h-[40px] inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs sm:text-sm font-medium cursor-pointer ${
              subTab === 'settings'
                ? 'bg-emerald-800 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <KeyRound className="w-4 h-4" aria-hidden="true" />
            <span>Brevo API &amp; Logs</span>
          </button>
        </div>

        <div className="text-xs font-medium">
          {isBrevoReady ? (
            <span className="inline-flex items-center gap-1.5 text-emerald-800">
              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
              <span>Brevo Ready ({brevoConfig?.senderEmail})</span>
            </span>
          ) : (
            <button
              type="button"
              onClick={() => setSubTab('settings')}
              className="text-amber-800 underline underline-offset-4 cursor-pointer"
            >
              Setup Brevo API Key &amp; Sender Email
            </button>
          )}
        </div>
      </div>

      {/* SUB-TAB 1: COMPOSE & SEND */}
      {subTab === 'compose' && (
        <form onSubmit={handleSendEmailSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">Send Customer Email via Brevo</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Send to an individual merchant or broadcast a template to an audience segment.
                </p>
              </div>
              <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
                <button
                  type="button"
                  onClick={() => setSendMode('single')}
                  className={`min-h-[34px] px-3 py-1 rounded-md text-xs font-medium cursor-pointer ${
                    sendMode === 'single' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Single Recipient
                </button>
                <button
                  type="button"
                  onClick={() => setSendMode('broadcast')}
                  className={`min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium cursor-pointer ${
                    sendMode === 'broadcast' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Broadcast</span>
                </button>
              </div>
            </div>

            {sendMode === 'single' ? (
              <div className="space-y-3 border border-slate-200 rounded-xl p-4 bg-slate-50/70">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Select Registered Customer (Optional)
                  </label>
                  <select
                    value={selectedCustomerId}
                    onChange={(e) => setSelectedCustomerId(e.target.value)}
                    className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    <option value="">-- Enter custom recipient email below --</option>
                    {customers.map((c) => (
                      <option key={c.id} value={String(c.id)}>
                        {c.fullName} ({c.storeName}) · {c.email} [{c.paymentStatus.toUpperCase()}]
                      </option>
                    ))}
                  </select>
                </div>

                {!selectedCustomerId && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Recipient Email
                      </label>
                      <input
                        type="email"
                        required
                        value={manualEmail}
                        onChange={(e) => setManualEmail(e.target.value)}
                        placeholder="merchant@example.com"
                        className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Recipient Name
                      </label>
                      <input
                        type="text"
                        value={manualName}
                        onChange={(e) => setManualName(e.target.value)}
                        placeholder="Kwame Mensah"
                        className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                      />
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/70 space-y-2">
                <label className="block text-xs font-medium text-slate-700">Target Customer Group</label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'all', label: `All Customers (${customers.length})` },
                      {
                        id: 'paid',
                        label: `Paid Only (${customers.filter((c) => c.paymentStatus === 'paid').length})`,
                      },
                      {
                        id: 'pending',
                        label: `Pending Only (${customers.filter((c) => c.paymentStatus !== 'paid').length})`,
                      },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setBroadcastAudience(opt.id)}
                      className={`min-h-[40px] rounded-lg border px-3 py-2 text-xs font-semibold cursor-pointer ${
                        broadcastAudience === opt.id
                          ? 'border-emerald-800 bg-emerald-50 text-emerald-900'
                          : 'border-slate-300 bg-white text-slate-700'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Load Email Template
              </label>
              <select
                value={composeTemplateId}
                onChange={(e) => applyComposeTemplate(e.target.value)}
                className="w-full min-h-[42px] rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                <option value="">-- Custom message --</option>
                {templates.map((t) => (
                  <option key={t.id} value={String(t.id)}>
                    {t.name} ({t.category})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Email Subject</label>
              <input
                type="text"
                required
                value={composeSubject}
                onChange={(e) => setComposeSubject(e.target.value)}
                placeholder="Subject line (supports {{fullName}}, {{storeName}})"
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-medium text-slate-700">HTML Message Body</label>
                <button
                  type="button"
                  onClick={() => setShowComposePreview((v) => !v)}
                  className="lg:hidden inline-flex items-center gap-1 text-xs font-medium text-emerald-800 cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{showComposePreview ? 'Hide Preview' : 'Preview'}</span>
                </button>
              </div>
              <textarea
                rows={8}
                required
                value={composeHtml}
                onChange={(e) => setComposeHtml(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-xs font-mono-tabular"
              />
              <div className="flex flex-wrap gap-1.5 mt-2">
                {TEMPLATE_VARIABLES.map((v) => (
                  <button
                    key={v.token}
                    type="button"
                    onClick={() => setComposeHtml((prev) => `${prev} ${v.token}`)}
                    className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-mono-tabular text-slate-700 hover:bg-slate-100 cursor-pointer"
                  >
                    + {v.token}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Plain-Text Fallback (Optional)
              </label>
              <textarea
                rows={3}
                value={composeText}
                onChange={(e) => setComposeText(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-xs"
              />
            </div>

            <button
              type="submit"
              disabled={sendingEmail}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-emerald-800 text-white px-6 py-2.5 text-sm font-semibold hover:bg-emerald-900 disabled:opacity-60 cursor-pointer"
            >
              <Send className="w-4 h-4" aria-hidden="true" />
              <span>
                {sendingEmail
                  ? 'Sending via Brevo...'
                  : sendMode === 'single'
                    ? 'Send Email Now'
                    : 'Send Broadcast'}
              </span>
            </button>
          </div>

          <div
            className={`lg:col-span-5 bg-white rounded-xl border border-slate-200 p-5 space-y-3 ${
              showComposePreview ? 'block' : 'hidden lg:block'
            }`}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Sandboxed Live Email Preview</h3>
              <span className="text-[11px] text-slate-500">
                {selectedCustomerObj ? selectedCustomerObj.fullName : 'Sample merchant data'}
              </span>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
              <span className="text-slate-500">Subject: </span>
              <span className="font-semibold text-slate-900">
                {composeSubject || '(No subject)'}
              </span>
            </div>
            <iframe
              title="Email compose preview"
              sandbox=""
              srcDoc={composePreviewDoc}
              className="w-full h-[420px] rounded-xl border border-slate-200 bg-white"
            />
          </div>
        </form>
      )}

      {/* SUB-TAB 2: EMAIL TEMPLATES */}
      {subTab === 'templates' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4 bg-white rounded-xl border border-slate-200 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900">Saved Templates</h2>
              <button
                type="button"
                onClick={startNewTemplate}
                className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg bg-emerald-800 text-white px-3 py-1.5 text-xs font-semibold hover:bg-emerald-900 cursor-pointer"
              >
                <FilePlus2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>New Template</span>
              </button>
            </div>

            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
              {templates.map((tpl) => {
                const selected = selectedTemplateId === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => setSelectedTemplateId(tpl.id)}
                    className={`w-full text-left p-3.5 transition-colors cursor-pointer ${
                      selected ? 'bg-emerald-50' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900 truncate">{tpl.name}</span>
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-md ${
                          tpl.isActive
                            ? 'bg-emerald-100 text-emerald-900'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {tpl.isActive ? 'Active' : 'Paused'}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 font-mono-tabular">
                      {tpl.slug} · {tpl.category}
                    </div>
                  </button>
                );
              })}
              {templates.length === 0 && (
                <div className="p-4 text-xs text-slate-500 text-center">No templates yet.</div>
              )}
            </div>
          </div>

          <form
            onSubmit={handleSaveTemplate}
            className="lg:col-span-8 bg-white rounded-xl border border-slate-200 p-5 sm:p-6 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  {selectedTemplateId === 'new' ? 'Create New Email Template' : `Edit: ${tplName}`}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Automatic templates (payment-confirmed &amp; welcome-account) fire automatically
                  when enabled in Brevo settings.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowTplPreview((v) => !v)}
                  className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{showTplPreview ? 'Hide Preview' : 'Show Preview'}</span>
                </button>
                {selectedTemplateId !== 'new' && (
                  <button
                    type="button"
                    disabled={deletingTemplate}
                    onClick={() => handleDeleteTemplate(selectedTemplateId)}
                    className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Delete</span>
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Template Name</label>
                <input
                  type="text"
                  required
                  value={tplName}
                  onChange={(e) => setTplName(e.target.value)}
                  placeholder="e.g. Onboarding Welcome"
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                <select
                  value={tplCategory}
                  onChange={(e) =>
                    setTplCategory(
                      e.target.value as 'transactional' | 'reminder' | 'announcement',
                    )
                  }
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  <option value="transactional">Transactional</option>
                  <option value="reminder">Reminder</option>
                  <option value="announcement">Announcement</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Template Slug</label>
                <input
                  type="text"
                  disabled={selectedTemplateId !== 'new'}
                  value={tplSlug}
                  onChange={(e) => setTplSlug(e.target.value)}
                  placeholder="auto-generated"
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono-tabular disabled:bg-slate-100"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Email Subject</label>
              <input
                type="text"
                required
                value={tplSubject}
                onChange={(e) => setTplSubject(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">HTML Template Body</label>
              <textarea
                rows={8}
                required
                value={tplHtmlBody}
                onChange={(e) => setTplHtmlBody(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-xs font-mono-tabular"
              />
              <div className="flex flex-wrap gap-1.5 mt-2">
                {TEMPLATE_VARIABLES.map((v) => (
                  <button
                    key={v.token}
                    type="button"
                    onClick={() => setTplHtmlBody((prev) => `${prev} ${v.token}`)}
                    className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-mono-tabular text-slate-700 hover:bg-slate-100 cursor-pointer"
                  >
                    + {v.token}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Plain-Text Body</label>
              <textarea
                rows={3}
                value={tplTextBody}
                onChange={(e) => setTplTextBody(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-xs"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={tplIsActive}
                  onChange={(e) => setTplIsActive(e.target.checked)}
                />
                <span>Template is active and available for auto-sending</span>
              </label>

              <button
                type="submit"
                disabled={savingTemplate}
                className="min-h-[44px] rounded-xl bg-emerald-800 text-white px-6 py-2.5 text-sm font-semibold hover:bg-emerald-900 disabled:opacity-60 cursor-pointer"
              >
                {savingTemplate
                  ? 'Saving...'
                  : selectedTemplateId === 'new'
                    ? 'Create Template'
                    : 'Save Template Changes'}
              </button>
            </div>

            {showTplPreview && (
              <div className="pt-3 border-t border-slate-200 space-y-2">
                <div className="text-xs font-semibold text-slate-700">Live Template Preview</div>
                <iframe
                  title="Email template preview"
                  sandbox=""
                  srcDoc={templatePreviewDoc}
                  className="w-full h-[320px] rounded-xl border border-slate-200 bg-white"
                />
              </div>
            )}
          </form>
        </div>
      )}

      {/* SUB-TAB 3: BREVO API & DELIVERY LOGS */}
      {subTab === 'settings' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSaveConfig}
            className="lg:col-span-6 bg-white rounded-xl border border-slate-200 p-5 sm:p-6 space-y-4"
          >
            <div>
              <h2 className="text-base font-bold text-slate-900">Brevo API Credentials &amp; Triggers</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Stored securely on the server only. Never exposed to customers or public API responses.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Brevo API Key (v3)</label>
              <input
                type="password"
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                placeholder={
                  brevoConfig?.hasBrevoApiKey
                    ? `Saved (${brevoConfig.brevoApiKeyMasked}) — leave blank to keep`
                    : 'xkeysib-...'
                }
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm font-mono-tabular"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Verified Sender Email
                </label>
                <input
                  type="email"
                  required
                  value={senderEmailInput}
                  onChange={(e) => setSenderEmailInput(e.target.value)}
                  placeholder="noreply@yourdomain.com"
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Sender Name</label>
                <input
                  type="text"
                  required
                  value={senderNameInput}
                  onChange={(e) => setSenderNameInput(e.target.value)}
                  placeholder={siteName}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Reply-To Email (Optional)
              </label>
              <input
                type="email"
                value={replyToInput}
                onChange={(e) => setReplyToInput(e.target.value)}
                placeholder="support@yourdomain.com"
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>

            <div className="space-y-2.5 pt-2 border-t border-slate-100">
              <label className="flex items-center gap-2.5 text-xs font-medium text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoActivationEmail}
                  onChange={(e) => setAutoActivationEmail(e.target.checked)}
                />
                <span>
                  Auto-send <strong>Payment Confirmed</strong> template immediately after Paystack
                  payment verification
                </span>
              </label>
              <label className="flex items-center gap-2.5 text-xs font-medium text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoWelcomeEmail}
                  onChange={(e) => setAutoWelcomeEmail(e.target.checked)}
                />
                <span>
                  Auto-send <strong>Welcome Account</strong> template when a customer registers an
                  account
                </span>
              </label>
            </div>

            <button
              type="submit"
              disabled={savingConfig}
              className="min-h-[44px] rounded-xl bg-emerald-800 text-white px-6 py-2.5 text-sm font-semibold hover:bg-emerald-900 disabled:opacity-60 cursor-pointer"
            >
              {savingConfig ? 'Saving...' : 'Save Brevo Settings'}
            </button>

            <div className="pt-4 border-t border-slate-200 space-y-3">
              <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wide">
                Verify Connection &amp; Send Test Email
              </h3>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="email"
                  value={testRecipient}
                  onChange={(e) => setTestRecipient(e.target.value)}
                  placeholder="Optional test email recipient"
                  className="flex-1 min-h-[42px] rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
                <button
                  type="button"
                  disabled={testingConnection}
                  onClick={handleTestConnection}
                  className="min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  <Mail className="w-4 h-4" aria-hidden="true" />
                  <span>{testingConnection ? 'Checking...' : 'Verify / Send Test'}</span>
                </button>
              </div>
              {verifiedAccountLabel && (
                <p className="text-xs text-emerald-800 font-medium">
                  Verified Brevo account: {verifiedAccountLabel}
                </p>
              )}
            </div>
          </form>

          <div className="lg:col-span-6 bg-white rounded-xl border border-slate-200 p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-slate-600" aria-hidden="true" />
                <h2 className="text-base font-bold text-slate-900">Recent Email Delivery Logs</h2>
              </div>
              <button
                type="button"
                disabled={loadingLogs}
                onClick={refreshLogs}
                className="min-h-[36px] rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                {loadingLogs ? 'Refreshing...' : 'Refresh'}
              </button>
            </div>

            {logs.length === 0 ? (
              <div className="rounded-xl border border-slate-200 p-6 text-center text-xs text-slate-500">
                No emails sent yet. Sent and failed Brevo deliveries will appear here.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl max-h-[540px] overflow-y-auto">
                {logs.map((log) => (
                  <div key={log.id} className="p-3.5 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900 truncate">
                        {log.recipientEmail}
                      </span>
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded-md ${
                          log.status === 'sent'
                            ? 'bg-emerald-100 text-emerald-900'
                            : 'bg-red-100 text-red-900'
                        }`}
                      >
                        {log.status}
                      </span>
                    </div>
                    <div className="text-xs text-slate-700 truncate">{log.subject}</div>
                    <div className="text-[11px] text-slate-500 flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono-tabular">{log.templateSlug || 'custom'}</span>
                      <span>{formatDateTime(log.createdAt)}</span>
                    </div>
                    {log.errorMessage && (
                      <div className="text-[11px] text-red-700 pt-0.5">{log.errorMessage}</div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
