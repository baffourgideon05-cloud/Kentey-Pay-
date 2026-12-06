import type {
  AdminCustomerSummary,
  AdminSettingsView,
  AdminTrendsResponse,
  BrevoConfigView,
  ContentConfig,
  CustomerPublicRecord,
  EmailLogRecord,
  EmailTemplate,
  MenuItem,
  PublicSiteConfig,
  ThemeConfig,
  TutorialVideo,
} from '../types.ts';

import { getViteEnv, isPlainObject } from './safe.ts';

function resolveApiUrl(path: string): string {
  const baseUrl = getViteEnv('VITE_API_BASE_URL').replace(/\/+$/, '');
  if (baseUrl && path.startsWith('/')) {
    return `${baseUrl}${path}`;
  }
  return path;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null,
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body && typeof options.body === 'string') {
    headers.set('Content-Type', 'application/json');
  }
  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  let res: Response;
  try {
    res = await fetch(resolveApiUrl(path), {
      ...options,
      headers,
    });
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Network error';
    throw new Error(`Unable to reach the server (${reason}).`);
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const isJsonResponse =
    contentType.includes('application/json') || contentType.includes('+json');

  let parsedBody: unknown = null;
  if (isJsonResponse) {
    try {
      parsedBody = await res.json();
    } catch {
      throw new Error('Server returned invalid JSON data.');
    }
  } else {
    let textBody = '';
    try {
      textBody = await res.text();
    } catch {
      textBody = '';
    }
    const trimmed = textBody.trim();
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        parsedBody = JSON.parse(trimmed) as unknown;
      } catch {
        parsedBody = null;
      }
    }
    if (parsedBody === null) {
      if (trimmed.startsWith('<') || contentType.includes('text/html')) {
        throw new Error(
          'Backend API is unavailable on this host (received HTML instead of JSON).',
        );
      }
      if (!res.ok) {
        throw new Error(`Request failed (${res.status})`);
      }
      throw new Error('Unexpected non-JSON response from server.');
    }
  }

  if (!res.ok) {
    const message =
      isPlainObject(parsedBody) && 'error' in parsedBody
        ? String(parsedBody.error)
        : `Request failed (${res.status})`;
    throw new Error(message);
  }

  return parsedBody as T;
}

export function formatGhs(amount: number): string {
  return `GHS ${Number(amount || 0).toLocaleString('en-GH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const normalized = iso.includes('T') ? iso : iso.replace(' ', 'T') + 'Z';
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-GH', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read selected file.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });
}

export interface PaymentInitResponse {
  reference: string;
  accessCode: string;
  authorizationUrl?: string;
  publicKey: string;
  amountGhs: number;
  amountPesewas: number;
  email: string;
}

export interface PaymentVerifyResponse {
  verified: boolean;
  customer: CustomerPublicRecord;
  token: string;
  createAccountLink: string;
}

export type UnifiedLoginResponse =
  | {
      role: 'admin';
      token: string;
      email: string;
    }
  | {
      role: 'customer';
      token: string;
      customer: CustomerPublicRecord;
      createAccountLink: string;
    };

export const api = {
  getSite: () => apiRequest<PublicSiteConfig>('/api/site'),

  getTutorials: (token?: string | null) =>
    apiRequest<{ visible: boolean; unlocked?: boolean; videos: TutorialVideo[] }>(
      '/api/tutorials',
      {},
      token,
    ),

  initializePayment: (
    payload: {
      fullName: string;
      storeName: string;
      email: string;
      phone: string;
      recommendedBy: string;
    },
    token?: string | null,
  ) =>
    apiRequest<PaymentInitResponse>(
      '/api/payments/initialize',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      token,
    ),

  verifyPayment: (reference: string) =>
    apiRequest<PaymentVerifyResponse>('/api/payments/verify', {
      method: 'POST',
      body: JSON.stringify({ reference }),
    }),

  registerCustomer: (payload: {
    fullName: string;
    storeName: string;
    email: string;
    phone: string;
    recommendedBy: string;
    password: string;
    confirmPassword: string;
    paymentReference?: string;
  }) =>
    apiRequest<{
      role: 'customer';
      token: string;
      customer: CustomerPublicRecord;
      createAccountLink: string;
    }>('/api/customers/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  setCustomerPassword: (token: string, password: string, confirmPassword: string) =>
    apiRequest<{ customer: CustomerPublicRecord }>(
      '/api/customers/set-password',
      {
        method: 'POST',
        body: JSON.stringify({ password, confirmPassword }),
      },
      token,
    ),

  customerLogin: (email: string, password: string) =>
    apiRequest<UnifiedLoginResponse>('/api/customers/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  customerMe: (token: string) =>
    apiRequest<{ customer: CustomerPublicRecord; createAccountLink: string }>(
      '/api/customers/me',
      {},
      token,
    ),

  customerRetryPayment: (token: string) =>
    apiRequest<PaymentInitResponse>(
      '/api/customers/pay',
      {
        method: 'POST',
      },
      token,
    ),

  adminCustomers: (
    token: string,
    params: { search?: string; fromDate?: string; toDate?: string; status?: string },
  ) => {
    const qs = new URLSearchParams();
    if (params.search) qs.set('search', params.search);
    if (params.fromDate) qs.set('fromDate', params.fromDate);
    if (params.toDate) qs.set('toDate', params.toDate);
    if (params.status) qs.set('status', params.status);
    return apiRequest<AdminCustomerSummary>(`/api/admin/customers?${qs.toString()}`, {}, token);
  },

  adminTrends: (token: string, granularity: 'daily' | 'monthly', range: number) =>
    apiRequest<AdminTrendsResponse>(
      `/api/admin/trends?granularity=${encodeURIComponent(granularity)}&range=${encodeURIComponent(String(range))}`,
      {},
      token,
    ),

  adminGetSettings: (token: string) =>
    apiRequest<AdminSettingsView>('/api/admin/settings', {}, token),

  adminSaveSettings: (
    token: string,
    payload: {
      activationFeeGhs: number;
      createAccountLink: string;
      paystackPublicKey: string;
      paystackSecretKey: string;
    },
  ) =>
    apiRequest<{ settings: AdminSettingsView; site: PublicSiteConfig }>(
      '/api/admin/settings',
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      },
      token,
    ),

  adminSaveTheme: (token: string, theme: ThemeConfig) =>
    apiRequest<{ theme: ThemeConfig; site: PublicSiteConfig }>(
      '/api/admin/theme',
      {
        method: 'PUT',
        body: JSON.stringify(theme),
      },
      token,
    ),

  adminResetTheme: (token: string) =>
    apiRequest<{ theme: ThemeConfig; site: PublicSiteConfig }>(
      '/api/admin/theme/reset',
      { method: 'POST' },
      token,
    ),

  adminSaveContent: (token: string, content: ContentConfig) =>
    apiRequest<{ content: ContentConfig; site: PublicSiteConfig }>(
      '/api/admin/content',
      {
        method: 'PUT',
        body: JSON.stringify(content),
      },
      token,
    ),

  adminGetMenu: (token: string) =>
    apiRequest<{ menu: MenuItem[] }>('/api/admin/menu', {}, token),

  adminSaveMenu: (token: string, items: MenuItem[]) =>
    apiRequest<{ menu: MenuItem[]; site: PublicSiteConfig }>(
      '/api/admin/menu',
      {
        method: 'PUT',
        body: JSON.stringify({ items }),
      },
      token,
    ),

  adminResetMenu: (token: string) =>
    apiRequest<{ menu: MenuItem[]; site: PublicSiteConfig }>(
      '/api/admin/menu/reset',
      { method: 'POST' },
      token,
    ),

  adminUploadImage: async (token: string, file: File) => {
    const dataUrl = await fileToDataUrl(file);
    return apiRequest<{ url: string }>(
      '/api/admin/upload',
      {
        method: 'POST',
        body: JSON.stringify({ dataUrl, filename: file.name }),
      },
      token,
    );
  },

  adminListVideos: (token: string) =>
    apiRequest<{ videos: TutorialVideo[] }>('/api/admin/videos', {}, token),

  adminUploadVideoFile: (
    token: string,
    file: File,
    onProgress?: (percent: number) => void,
  ): Promise<{ url: string; mimeType: string; fileSizeBytes: number }> => {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/admin/videos/upload', true);
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
      xhr.setRequestHeader('X-File-Name', encodeURIComponent(file.name));

      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && onProgress) {
          onProgress(Math.min(99, Math.round((event.loaded / event.total) * 100)));
        }
      };

      xhr.onload = () => {
        try {
          const parsed = JSON.parse(xhr.responseText || '{}') as {
            url?: string;
            mimeType?: string;
            fileSizeBytes?: number;
            error?: string;
          };
          if (xhr.status >= 200 && xhr.status < 300 && parsed.url) {
            onProgress?.(100);
            resolve({
              url: parsed.url,
              mimeType: parsed.mimeType || 'video/mp4',
              fileSizeBytes: Number(parsed.fileSizeBytes || file.size),
            });
          } else {
            reject(new Error(parsed.error || `Upload failed (${xhr.status})`));
          }
        } catch {
          reject(new Error('Invalid server response during video upload.'));
        }
      };

      xhr.onerror = () => reject(new Error('Network error while uploading video.'));
      xhr.send(file);
    });
  },

  adminCreateVideo: (
    token: string,
    payload: {
      title: string;
      description: string;
      videoUrl: string;
      mimeType: string;
      fileSizeBytes: number;
      isPublished: boolean;
    },
  ) =>
    apiRequest<{ video: TutorialVideo }>(
      '/api/admin/videos',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      token,
    ),

  adminUpdateVideo: (
    token: string,
    id: number,
    patch: { title?: string; description?: string; isPublished?: boolean },
  ) =>
    apiRequest<{ video: TutorialVideo }>(
      `/api/admin/videos/${id}`,
      {
        method: 'PUT',
        body: JSON.stringify(patch),
      },
      token,
    ),

  adminReorderVideos: (token: string, orderedIds: number[]) =>
    apiRequest<{ videos: TutorialVideo[] }>(
      '/api/admin/videos/reorder',
      {
        method: 'PUT',
        body: JSON.stringify({ orderedIds }),
      },
      token,
    ),

  adminDeleteVideo: (token: string, id: number) =>
    apiRequest<{ deleted: boolean; id: number }>(
      `/api/admin/videos/${id}`,
      { method: 'DELETE' },
      token,
    ),

  adminGetEmailConfig: (token: string) =>
    apiRequest<{ config: BrevoConfigView }>('/api/admin/email/config', {}, token),

  adminSaveEmailConfig: (
    token: string,
    payload: {
      brevoApiKey?: string;
      senderEmail: string;
      senderName: string;
      replyTo: string;
      autoSendActivationEmail: boolean;
      autoSendWelcomeEmail: boolean;
    },
  ) =>
    apiRequest<{ config: BrevoConfigView }>(
      '/api/admin/email/config',
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      },
      token,
    ),

  adminTestEmailConfig: (
    token: string,
    payload: { brevoApiKey?: string; testRecipientEmail?: string },
  ) =>
    apiRequest<{
      connected: boolean;
      accountEmail: string;
      companyName: string;
      testMessageId: string;
    }>(
      '/api/admin/email/test',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      token,
    ),

  adminListEmailTemplates: (token: string) =>
    apiRequest<{ templates: EmailTemplate[] }>('/api/admin/email/templates', {}, token),

  adminCreateEmailTemplate: (
    token: string,
    payload: {
      name: string;
      slug?: string;
      subject: string;
      htmlBody: string;
      textBody: string;
      category: 'transactional' | 'reminder' | 'announcement';
      isActive: boolean;
    },
  ) =>
    apiRequest<{ template: EmailTemplate }>(
      '/api/admin/email/templates',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      token,
    ),

  adminUpdateEmailTemplate: (
    token: string,
    id: number,
    payload: {
      name?: string;
      subject?: string;
      htmlBody?: string;
      textBody?: string;
      category?: 'transactional' | 'reminder' | 'announcement';
      isActive?: boolean;
    },
  ) =>
    apiRequest<{ template: EmailTemplate }>(
      `/api/admin/email/templates/${id}`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      },
      token,
    ),

  adminDeleteEmailTemplate: (token: string, id: number) =>
    apiRequest<{ deleted: boolean; id: number }>(
      `/api/admin/email/templates/${id}`,
      { method: 'DELETE' },
      token,
    ),

  adminSendEmail: (
    token: string,
    payload: {
      customerId?: number;
      toEmail?: string;
      toName?: string;
      templateId?: number;
      subject?: string;
      htmlBody?: string;
      textBody?: string;
    },
  ) =>
    apiRequest<{ sent: boolean; messageId: string; toEmail: string }>(
      '/api/admin/email/send',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      token,
    ),

  adminBroadcastEmail: (
    token: string,
    payload: {
      audience: 'all' | 'paid' | 'pending';
      templateId?: number;
      subject?: string;
      htmlBody?: string;
      textBody?: string;
    },
  ) =>
    apiRequest<{ total: number; sent: number; failed: number; firstError?: string }>(
      '/api/admin/email/broadcast',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      token,
    ),

  adminListEmailLogs: (token: string, limit = 60) =>
    apiRequest<{ logs: EmailLogRecord[] }>(`/api/admin/email/logs?limit=${limit}`, {}, token),
};
