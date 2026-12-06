import { DEFAULT_CONTENT, DEFAULT_MENU, DEFAULT_SETTINGS, DEFAULT_THEME } from './defaults.ts';
import type { PublicSiteConfig } from '../types.ts';

export function safeStorageGet(key: string): string | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function safeStorageSet(key: string, value: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota or private-mode security errors
  }
}

export function safeStorageRemove(key: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(key);
  } catch {
    // Ignore storage access errors
  }
}

export function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw || typeof raw !== 'string') return fallback;
  try {
    const parsed = JSON.parse(raw) as T;
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

export function getViteEnv(key: string): string {
  try {
    const env = import.meta.env as Record<string, unknown> | undefined;
    const value = env ? env[key] : undefined;
    return typeof value === 'string' ? value.trim() : '';
  } catch {
    return '';
  }
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isValidPublicSiteConfig(data: unknown): data is PublicSiteConfig {
  if (!isPlainObject(data)) return false;
  if (!isPlainObject(data.theme)) return false;
  if (!isPlainObject(data.content)) return false;
  if (!Array.isArray(data.menu)) return false;
  if (typeof data.activationFeeGhs !== 'number' || Number.isNaN(data.activationFeeGhs)) return false;
  return true;
}

export function normalizePublicSiteConfig(data: unknown): PublicSiteConfig {
  const fallback: PublicSiteConfig = {
    theme: DEFAULT_THEME,
    content: DEFAULT_CONTENT,
    menu: DEFAULT_MENU,
    activationFeeGhs: DEFAULT_SETTINGS.activationFeeGhs,
    paystackPublicKey: '',
    paystackConfigured: true,
    createAccountLink: DEFAULT_SETTINGS.createAccountLink,
  };

  if (!isPlainObject(data)) return fallback;

  const theme = isPlainObject(data.theme) ? { ...DEFAULT_THEME, ...data.theme } : DEFAULT_THEME;
  const content = isPlainObject(data.content)
    ? { ...DEFAULT_CONTENT, ...data.content }
    : DEFAULT_CONTENT;
  const menu = Array.isArray(data.menu)
    ? data.menu.filter((item) => isPlainObject(item) && typeof item.id === 'string' && typeof item.label === 'string')
    : DEFAULT_MENU;

  return {
    theme,
    content,
    menu: menu.length > 0 ? (menu as PublicSiteConfig['menu']) : DEFAULT_MENU,
    activationFeeGhs:
      typeof data.activationFeeGhs === 'number' && !Number.isNaN(data.activationFeeGhs)
        ? data.activationFeeGhs
        : DEFAULT_SETTINGS.activationFeeGhs,
    paystackPublicKey: typeof data.paystackPublicKey === 'string' ? data.paystackPublicKey : '',
    paystackConfigured:
      typeof data.paystackConfigured === 'boolean' ? data.paystackConfigured : true,
    createAccountLink:
      typeof data.createAccountLink === 'string'
        ? data.createAccountLink
        : DEFAULT_SETTINGS.createAccountLink,
  };
}
