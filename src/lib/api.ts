import type {
  AdminCustomerSummary,
  AdminSettingsView,
  AdminTrendsResponse,
  ContentConfig,
  CustomerPublicRecord,
  MenuItem,
  PublicSiteConfig,
  ThemeConfig,
  TutorialVideo,
} from '../types.ts';

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null,
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body && typeof options.body === 'string') {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(path, {
    ...options,
    headers,
  });

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : await res.text();

  if (!res.ok) {
    const message =
      typeof data === 'object' && data && 'error' in data
        ? String((data as { error: unknown }).error)
        : `Request failed (${res.status})`;
    throw new Error(message);
  }

  return data as T;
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

  getTutorials: () => apiRequest<{ visible: boolean; videos: TutorialVideo[] }>('/api/tutorials'),

  initializePayment: (payload: {
    fullName: string;
    storeName: string;
    email: string;
    phone: string;
    recommendedBy: string;
    password: string;
  }) =>
    apiRequest<PaymentInitResponse>('/api/payments/initialize', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  verifyPayment: (reference: string) =>
    apiRequest<PaymentVerifyResponse>('/api/payments/verify', {
      method: 'POST',
      body: JSON.stringify({ reference }),
    }),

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
};
