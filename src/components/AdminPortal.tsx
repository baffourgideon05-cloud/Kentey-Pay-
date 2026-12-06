import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CheckCircle2,
  Clock,
  Cloud,
  Download,
  FileText,
  LayoutList,
  Lock,
  LogOut,
  Mail,
  Palette,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Settings as SettingsIcon,
  Trash2,
  TrendingUp,
  Upload,
  Users,
  Video,
  Eye,
} from 'lucide-react';
import {
  Suspense,
  useCallback,
  useEffect,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import type { User as FirebaseUser } from 'firebase/auth';
import { api, formatDateTime, formatGhs } from '../lib/api.ts';
import {
  hasRealFirebaseConfig,
  signInAdminWithGoogle,
  signOutFirebase,
  subscribeToFirebaseAuth,
} from '../lib/firebase.ts';
import {
  syncCustomersToFirestore,
  syncSiteConfigToFirestore,
  syncTutorialVideosToFirestore,
} from '../lib/firestoreStore.ts';
import type {
  AdminCustomerSummary,
  AdminSettingsView,
  ContentConfig,
  FontChoice,
  MenuItem,
  PublicSiteConfig,
  ThemeConfig,
} from '../types.ts';
import { lazyWithRetry } from '../lib/lazyWithRetry.ts';
import { ResilientImage } from './ResilientImage.tsx';

const PaymentTrendsSection = lazyWithRetry(() =>
  import('./PaymentTrendsSection.tsx').then((m) => ({ default: m.PaymentTrendsSection })),
);
const AdminVideosSection = lazyWithRetry(() =>
  import('./AdminVideosSection.tsx').then((m) => ({ default: m.AdminVideosSection })),
);
const AdminEmailSection = lazyWithRetry(() =>
  import('./AdminEmailSection.tsx').then((m) => ({ default: m.AdminEmailSection })),
);

type AdminTab =
  | 'customers'
  | 'trends'
  | 'videos'
  | 'email'
  | 'settings'
  | 'theme'
  | 'content'
  | 'menu';

const FONT_OPTIONS: FontChoice[] = [
  'Plus Jakarta Sans',
  'Outfit',
  'Manrope',
  'DM Sans',
  'Bricolage Grotesque',
  'Public Sans',
  'Playfair Display',
];

interface AdminPortalProps {
  token: string;
  adminEmail: string;
  site: PublicSiteConfig;
  onSiteUpdated: (next: PublicSiteConfig) => void;
  onAdminMenuLoaded?: (menu: MenuItem[]) => void;
  onOpenPagePreview?: (slug: string) => void;
  onExitAdmin: () => void;
  onLogout: () => void;
}

export function AdminPortal({
  token: adminToken,
  adminEmail,
  site,
  onSiteUpdated,
  onAdminMenuLoaded,
  onOpenPagePreview,
  onExitAdmin,
  onLogout,
}: AdminPortalProps) {

  const [activeTab, setActiveTab] = useState<AdminTab>('customers');
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Customers state
  const [summary, setSummary] = useState<AdminCustomerSummary | null>(null);
  const [customersLoading, setCustomersLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'paid' | 'pending'>('all');

  // Settings state
  const [settingsForm, setSettingsForm] = useState<AdminSettingsView | null>(null);
  const [activationFeeInput, setActivationFeeInput] = useState('');
  const [createAccountInput, setCreateAccountInput] = useState('');
  const [paystackPubInput, setPaystackPubInput] = useState('');
  const [paystackSecInput, setPaystackSecInput] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);

  // Theme state
  const [themeDraft, setThemeDraft] = useState<ThemeConfig>(site.theme);
  const [themeSiteNameDraft, setThemeSiteNameDraft] = useState(site.content.siteName);
  const [themeHeroTitleDraft, setThemeHeroTitleDraft] = useState(site.content.heroTitle);
  const [themeHeroSubDraft, setThemeHeroSubDraft] = useState(site.content.heroSubtitle);
  const [savingTheme, setSavingTheme] = useState(false);

  // Content state
  const [contentDraft, setContentDraft] = useState<ContentConfig>(site.content);
  const [uploadingField, setUploadingField] = useState<string | null>(null);
  const [savingContent, setSavingContent] = useState(false);

  // Menu state
  const [menuDraft, setMenuDraft] = useState<MenuItem[]>(site.menu);
  const [adminMenuReady, setAdminMenuReady] = useState(false);
  const [newMenuLabel, setNewMenuLabel] = useState('');
  const [newMenuType, setNewMenuType] = useState<'builtin' | 'custom' | 'external'>('custom');
  const [newMenuBuiltinSlug, setNewMenuBuiltinSlug] = useState('about');
  const [newMenuSlug, setNewMenuSlug] = useState('');
  const [newMenuUrl, setNewMenuUrl] = useState('');
  const [newMenuPageBody, setNewMenuPageBody] = useState('');
  const [newMenuAccess, setNewMenuAccess] = useState<'public' | 'hidden' | 'admin'>('public');
  const [savingMenu, setSavingMenu] = useState(false);

  // Firebase Cloud Database sync state (Admin Portal only)
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [cloudSyncing, setCloudSyncing] = useState(false);

  const notify = useCallback((type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => {
      setToast((curr) => (curr?.text === text ? null : curr));
    }, 4500);
  }, []);

  useEffect(() => {
    if (!hasRealFirebaseConfig) return;
    const unsubscribe = subscribeToFirebaseAuth((user) => {
      setFirebaseUser(user);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    setThemeDraft(site.theme);
    setContentDraft(site.content);
    setThemeSiteNameDraft(site.content.siteName);
    setThemeHeroTitleDraft(site.content.heroTitle);
    setThemeHeroSubDraft(site.content.heroSubtitle);
    if (!adminMenuReady) {
      setMenuDraft(site.menu);
    }
  }, [site, adminMenuReady]);

  const fetchCustomers = useCallback(async () => {
    if (!adminToken) return;
    setCustomersLoading(true);
    try {
      const data = await api.adminCustomers(adminToken, {
        search,
        fromDate,
        toDate,
        status: statusFilter === 'all' ? '' : statusFilter,
      });
      setSummary(data);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Failed to load customers.');
    } finally {
      setCustomersLoading(false);
    }
  }, [adminToken, search, fromDate, toDate, statusFilter]);

  useEffect(() => {
    if (adminToken && (activeTab === 'customers' || activeTab === 'email')) {
      void fetchCustomers();
    }
  }, [adminToken, activeTab, fetchCustomers]);

  useEffect(() => {
    if (!adminToken) return;
    api
      .adminGetSettings(adminToken)
      .then((s) => {
        setSettingsForm(s);
        setActivationFeeInput(String(s.activationFeeGhs));
        setCreateAccountInput(s.createAccountLink);
        setPaystackPubInput(s.paystackPublicKey);
        setPaystackSecInput('');
      })
      .catch((err) => {
        notify('err', err instanceof Error ? err.message : 'Failed to load settings.');
      });

    api
      .adminGetMenu(adminToken)
      .then((res) => {
        if (Array.isArray(res.menu) && res.menu.length > 0) {
          setMenuDraft(res.menu);
          setAdminMenuReady(true);
          onAdminMenuLoaded?.(res.menu);
        }
      })
      .catch(() => {
        // Keep fallback site.menu
      });
  }, [adminToken]);

  function applyDatePreset(preset: 'all' | 'today' | '7d' | 'month') {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    const todayStr = `${yyyy}-${mm}-${dd}`;

    if (preset === 'all') {
      setFromDate('');
      setToDate('');
    } else if (preset === 'today') {
      setFromDate(todayStr);
      setToDate(todayStr);
    } else if (preset === '7d') {
      const prev = new Date(now);
      prev.setDate(now.getDate() - 6);
      setFromDate(
        `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}-${String(prev.getDate()).padStart(2, '0')}`,
      );
      setToDate(todayStr);
    } else if (preset === 'month') {
      setFromDate(`${yyyy}-${mm}-01`);
      setToDate(todayStr);
    }
  }

  async function handleExportCsv() {
    if (!adminToken) return;
    try {
      const qs = new URLSearchParams();
      if (search) qs.set('search', search);
      if (fromDate) qs.set('fromDate', fromDate);
      if (toDate) qs.set('toDate', toDate);
      if (statusFilter !== 'all') qs.set('status', statusFilter);

      const res = await fetch(`/api/admin/customers/export?${qs.toString()}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (!res.ok || contentType.includes('text/html')) {
        throw new Error('Could not export CSV from server.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'activation-customers.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'CSV export failed.');
    }
  }

  async function handleConnectCloudDb() {
    setCloudSyncing(true);
    try {
      const user = await signInAdminWithGoogle();
      setFirebaseUser(user);
      notify('ok', `Connected cloud database as ${user.email || 'admin'}.`);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Google sign-in was cancelled or failed.');
    } finally {
      setCloudSyncing(false);
    }
  }

  async function handleDisconnectCloudDb() {
    try {
      await signOutFirebase();
      setFirebaseUser(null);
      notify('ok', 'Disconnected Firebase cloud session.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Could not sign out.');
    }
  }

  async function handleSyncAllToCloud() {
    if (!adminToken || !firebaseUser) return;
    setCloudSyncing(true);
    try {
      await syncSiteConfigToFirestore(site);
      const [custRes, vidRes] = await Promise.all([
        api.adminCustomers(adminToken, {}),
        api.adminListVideos(adminToken),
      ]);
      const customerCount = await syncCustomersToFirestore(custRes.customers || []);
      const videoCount = await syncTutorialVideosToFirestore(vidRes.videos || []);
      notify(
        'ok',
        `Cloud database synced: storefront config, ${customerCount} customer records, and ${videoCount} tutorial videos.`,
      );
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Cloud database sync failed.');
    } finally {
      setCloudSyncing(false);
    }
  }

  async function handleSaveSettings(e: FormEvent) {
    e.preventDefault();
    if (!adminToken) return;
    setSavingSettings(true);
    try {
      const res = await api.adminSaveSettings(adminToken, {
        activationFeeGhs: Number(activationFeeInput),
        createAccountLink: createAccountInput.trim(),
        paystackPublicKey: paystackPubInput.trim(),
        paystackSecretKey: paystackSecInput.trim(),
      });
      setSettingsForm(res.settings);
      setPaystackSecInput('');
      onSiteUpdated(res.site);
      if (firebaseUser) {
        void syncSiteConfigToFirestore(res.site).catch(() => {});
      }
      notify('ok', 'Payment settings saved and reflected live for customers.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleSaveTheme(e: FormEvent) {
    e.preventDefault();
    if (!adminToken) return;
    setSavingTheme(true);
    try {
      const themeRes = await api.adminSaveTheme(adminToken, themeDraft);
      const contentRes = await api.adminSaveContent(adminToken, {
        ...contentDraft,
        siteName: themeSiteNameDraft.trim() || contentDraft.siteName,
        heroTitle: themeHeroTitleDraft.trim() || contentDraft.heroTitle,
        heroSubtitle: themeHeroSubDraft.trim() || contentDraft.heroSubtitle,
      });
      const updatedSite = contentRes.site || themeRes.site;
      onSiteUpdated(updatedSite);
      if (firebaseUser) {
        void syncSiteConfigToFirestore(updatedSite).catch(() => {});
      }
      notify('ok', 'Theme and homepage styles updated live for all visitors.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Failed to save theme.');
    } finally {
      setSavingTheme(false);
    }
  }

  async function handleResetTheme() {
    if (!adminToken) return;
    setSavingTheme(true);
    try {
      const res = await api.adminResetTheme(adminToken);
      setThemeDraft(res.theme);
      onSiteUpdated(res.site);
      if (firebaseUser) {
        void syncSiteConfigToFirestore(res.site).catch(() => {});
      }
      notify('ok', 'Theme reset to default palette.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Failed to reset theme.');
    } finally {
      setSavingTheme(false);
    }
  }

  async function handleImageFileUpload(
    field: 'logoUrl' | 'heroImageUrl' | 'bannerImageUrl' | 'aboutImageUrl',
    e: ChangeEvent<HTMLInputElement>,
  ) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !adminToken) return;

    setUploadingField(field);
    try {
      const { url } = await api.adminUploadImage(adminToken, file);
      const nextContent = { ...contentDraft, [field]: url };
      setContentDraft(nextContent);
      const saved = await api.adminSaveContent(adminToken, nextContent);
      onSiteUpdated(saved.site);
      notify('ok', 'Image uploaded and saved to the website.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setUploadingField(null);
    }
  }

  async function handleSaveContent(e: FormEvent) {
    e.preventDefault();
    if (!adminToken) return;
    setSavingContent(true);
    try {
      const res = await api.adminSaveContent(adminToken, contentDraft);
      onSiteUpdated(res.site);
      if (firebaseUser) {
        void syncSiteConfigToFirestore(res.site).catch(() => {});
      }
      notify('ok', 'Website content saved and published live.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Failed to save content.');
    } finally {
      setSavingContent(false);
    }
  }

  function moveMenuItem(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= menuDraft.length) return;
    const copy = [...menuDraft];
    const [removed] = copy.splice(index, 1);
    copy.splice(target, 0, removed);
    setMenuDraft(copy.map((item, idx) => ({ ...item, sortOrder: idx })));
  }

  function updateMenuItem(index: number, patch: Partial<MenuItem>) {
    setMenuDraft((prev) => prev.map((item, idx) => (idx === index ? { ...item, ...patch } : item)));
  }

  function removeMenuItem(index: number) {
    if (menuDraft.length <= 1) {
      notify('err', 'At least one menu item must remain.');
      return;
    }
    setMenuDraft((prev) =>
      prev.filter((_, idx) => idx !== index).map((item, idx) => ({ ...item, sortOrder: idx })),
    );
  }

  function handleAddMenuItem(e: FormEvent) {
    e.preventDefault();
    const label = newMenuLabel.trim();
    if (!label) {
      notify('err', 'Enter a menu label first.');
      return;
    }

    const slug =
      newMenuType === 'builtin'
        ? newMenuBuiltinSlug
        : (newMenuSlug.trim() || label)
            .toLowerCase()
            .replace(/[^a-z0-9-_]/g, '-')
            .replace(/-+/g, '-')
            .replace(/^-|-$/g, '') || `page-${Date.now()}`;

    const isAdminOnly = newMenuAccess === 'admin';
    const isPublic = newMenuAccess === 'public';

    const item: MenuItem = {
      id: `menu-${Date.now()}`,
      label,
      slug,
      type: newMenuType,
      customUrl: newMenuType === 'external' ? newMenuUrl.trim() : undefined,
      pageTitle: newMenuType === 'custom' ? label : undefined,
      pageBody:
        newMenuType === 'custom'
          ? newMenuPageBody.trim() || `Information about ${label}.`
          : undefined,
      adminOnly: isAdminOnly,
      showToCustomer: isPublic,
      showInHeader: isPublic,
      showInFooter: isPublic,
      sortOrder: menuDraft.length,
    };

    setMenuDraft((prev) => [...prev, item]);
    setNewMenuLabel('');
    setNewMenuSlug('');
    setNewMenuUrl('');
    setNewMenuPageBody('');
    setNewMenuAccess('public');
  }

  async function handleSaveMenu() {
    if (!adminToken) return;
    setSavingMenu(true);
    try {
      const res = await api.adminSaveMenu(adminToken, menuDraft);
      setMenuDraft(res.menu);
      setAdminMenuReady(true);
      onAdminMenuLoaded?.(res.menu);
      onSiteUpdated(res.site);
      if (firebaseUser) {
        void syncSiteConfigToFirestore(res.site).catch(() => {});
      }
      notify('ok', 'Navigation menu & page access updated.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Failed to save menu.');
    } finally {
      setSavingMenu(false);
    }
  }

  async function handleResetMenu() {
    if (!adminToken) return;
    setSavingMenu(true);
    try {
      const res = await api.adminResetMenu(adminToken);
      setMenuDraft(res.menu);
      setAdminMenuReady(true);
      onAdminMenuLoaded?.(res.menu);
      onSiteUpdated(res.site);
      if (firebaseUser) {
        void syncSiteConfigToFirestore(res.site).catch(() => {});
      }
      notify('ok', 'Default menu restored.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Failed to reset menu.');
    } finally {
      setSavingMenu(false);
    }
  }

  const navItems: Array<{ id: AdminTab; label: string; icon: typeof Users }> = [
    { id: 'customers', label: 'Customers & Payments', icon: Users },
    { id: 'trends', label: 'Payment Trends', icon: TrendingUp },
    { id: 'videos', label: 'Tutorial Videos', icon: Video },
    { id: 'email', label: 'Email & Brevo', icon: Mail },
    { id: 'settings', label: 'Settings & Paystack', icon: SettingsIcon },
    { id: 'theme', label: 'Theme Customizer', icon: Palette },
    { id: 'content', label: 'Content & Photos', icon: FileText },
    { id: 'menu', label: 'Menu & Access Control', icon: LayoutList },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col lg:flex-row">
      {/* Sidebar on Desktop */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white border-r border-slate-200">
        <div className="px-5 py-5 border-b border-slate-200">
          <div className="text-base font-bold tracking-tight text-slate-900 truncate">
            {site.content.siteName}
          </div>
          <div className="text-xs text-slate-500 mt-0.5 truncate">{adminEmail}</div>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full min-h-[44px] flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-emerald-800 text-white'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200 space-y-1.5">
          <button
            type="button"
            onClick={onExitAdmin}
            className="w-full min-h-[44px] flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-sm font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>View Live Site</span>
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="w-full min-h-[44px] flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-sm font-medium text-red-700 hover:bg-red-50 cursor-pointer"
          >
            <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Workspace */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Admin Header */}
        <header className="sticky top-0 z-20 bg-white border-b border-slate-200 px-4 sm:px-8 py-3.5 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 truncate">
              {navItems.find((n) => n.id === activeTab)?.label}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onExitAdmin}
              className="lg:hidden min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Site</span>
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="lg:hidden min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Exit</span>
            </button>
          </div>
        </header>

        {/* Mobile Tab Strip */}
        <div className="lg:hidden bg-white border-b border-slate-200 px-4 py-2 overflow-x-auto flex items-center gap-1.5">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                  active ? 'bg-emerald-800 text-white' : 'bg-slate-100 text-slate-700'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <main className="flex-1 p-4 sm:p-8 max-w-6xl w-full mx-auto space-y-6">
          {toast && (
            <div
              role="status"
              className={`rounded-xl border px-4 py-3 text-sm font-medium ${
                toast.type === 'ok'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-red-200 bg-red-50 text-red-900'
              }`}
            >
              {toast.text}
            </div>
          )}

          {/* TAB 1: CUSTOMERS & PAYMENTS */}
          {activeTab === 'customers' && (
            <div className="space-y-6">
              {/* KPI Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-white rounded-xl border border-slate-200 p-5">
                  <div className="text-xs font-medium text-slate-500">Total Paid Customers</div>
                  <div className="text-2xl sm:text-3xl font-bold tabular-nums text-slate-900 mt-1.5">
                    {summary?.totalPaidCustomers ?? 0}
                  </div>
                </div>
                <div className="bg-white rounded-xl border border-slate-200 p-5">
                  <div className="text-xs font-medium text-slate-500">Total Amount Collected</div>
                  <div className="text-2xl sm:text-3xl font-bold tabular-nums text-emerald-800 mt-1.5">
                    {formatGhs(summary?.totalAmountCollected ?? 0)}
                  </div>
                </div>
                <div className="bg-white rounded-xl border border-slate-200 p-5">
                  <div className="text-xs font-medium text-slate-500">Pending Registrations</div>
                  <div className="text-2xl sm:text-3xl font-bold tabular-nums text-slate-900 mt-1.5">
                    {summary?.pendingCustomers ?? 0}
                  </div>
                </div>
              </div>

              {/* Search & Date Filter Toolbar */}
              <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-4">
                <div className="flex flex-col md:flex-row gap-3">
                  <div className="relative flex-1">
                    <Search
                      className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search by full name, store name, email, or phone..."
                      className="w-full min-h-[44px] rounded-xl border border-slate-200 pl-10 pr-4 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700"
                    />
                  </div>

                  <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl shrink-0">
                    {(['all', 'paid', 'pending'] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setStatusFilter(st)}
                        className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-medium capitalize cursor-pointer ${
                          statusFilter === st
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-end justify-between gap-3 pt-2 border-t border-slate-100">
                  <div className="flex flex-wrap items-end gap-3">
                    <div>
                      <label htmlFor="fromDate" className="block text-xs text-slate-500 mb-1">
                        From Date
                      </label>
                      <input
                        id="fromDate"
                        type="date"
                        value={fromDate}
                        onChange={(e) => setFromDate(e.target.value)}
                        className="min-h-[40px] rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-800"
                      />
                    </div>
                    <div>
                      <label htmlFor="toDate" className="block text-xs text-slate-500 mb-1">
                        To Date
                      </label>
                      <input
                        id="toDate"
                        type="date"
                        value={toDate}
                        onChange={(e) => setToDate(e.target.value)}
                        className="min-h-[40px] rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-800"
                      />
                    </div>
                    <div className="flex items-center gap-1.5">
                      {(
                        [
                          ['all', 'All'],
                          ['today', 'Today'],
                          ['7d', '7 Days'],
                          ['month', 'This Month'],
                        ] as const
                      ).map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => applyDatePreset(key)}
                          className="min-h-[36px] px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="min-h-[40px] inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Download CSV</span>
                  </button>
                </div>
              </div>

              {/* Customer Records Table (Desktop) + Cards (Mobile) */}
              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                {customersLoading && !summary ? (
                  <div className="p-8 text-center text-sm text-slate-500">
                    Loading customer payment records...
                  </div>
                ) : !summary || summary.customers.length === 0 ? (
                  <div className="p-10 text-center space-y-2">
                    <div className="text-sm font-semibold text-slate-800">
                      No matching customer records yet
                    </div>
                    <p className="text-xs text-slate-500 max-w-md mx-auto">
                      When customers submit the activation registration form and pay through Paystack,
                      their verified payment details appear here automatically.
                    </p>
                  </div>
                ) : (
                  <>
                    {/* Desktop Table */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
                            <th className="py-3 px-4">Customer</th>
                            <th className="py-3 px-4">Store Name</th>
                            <th className="py-3 px-4">Phone</th>
                            <th className="py-3 px-4">Recommended By</th>
                            <th className="py-3 px-4 text-right">Amount</th>
                            <th className="py-3 px-4">Reference</th>
                            <th className="py-3 px-4">Date & Time</th>
                            <th className="py-3 px-4">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-sm">
                          {summary.customers.map((c) => (
                            <tr key={c.id} className="hover:bg-slate-50/70">
                              <td className="py-3 px-4">
                                <div className="font-semibold text-slate-900">{c.fullName}</div>
                                <div className="text-xs text-slate-500">{c.email}</div>
                                <div className="text-[11px] text-slate-500 mt-0.5">
                                  {c.hasAccount ? 'Client Account Active' : 'Guest Checkout'}
                                </div>
                              </td>
                              <td className="py-3 px-4 font-medium text-slate-800">{c.storeName}</td>
                              <td className="py-3 px-4 tabular-nums text-slate-700">{c.phone}</td>
                              <td className="py-3 px-4 text-slate-600">{c.recommendedBy || '—'}</td>
                              <td className="py-3 px-4 text-right font-semibold tabular-nums text-slate-900">
                                {formatGhs(c.amountPaid)}
                              </td>
                              <td className="py-3 px-4 font-mono-tabular text-xs text-slate-600">
                                {c.paymentReference || '—'}
                              </td>
                              <td className="py-3 px-4 tabular-nums text-xs text-slate-600 whitespace-nowrap">
                                {formatDateTime(c.paidAt || c.createdAt)}
                              </td>
                              <td className="py-3 px-4">
                                {c.paymentStatus === 'paid' ? (
                                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>Paid</span>
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
                                    <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>Pending</span>
                                  </span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Mobile Card List */}
                    <div className="md:hidden divide-y divide-slate-100">
                      {summary.customers.map((c) => (
                        <div key={c.id} className="p-4 space-y-2.5 text-sm">
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <div className="font-semibold text-slate-900">{c.fullName}</div>
                              <div className="text-xs text-slate-500">
                                {c.storeName} · {c.email}
                              </div>
                              <div className="text-[11px] text-slate-500 mt-0.5">
                                {c.hasAccount ? 'Client Account Active' : 'Guest Checkout'}
                              </div>
                            </div>
                            {c.paymentStatus === 'paid' ? (
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 shrink-0">
                                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Paid</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 shrink-0">
                                <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Pending</span>
                              </span>
                            )}
                          </div>
                          <div className="grid grid-cols-2 gap-2 text-xs text-slate-600">
                            <div>
                              Phone: <span className="tabular-nums text-slate-900">{c.phone}</span>
                            </div>
                            <div className="text-right font-semibold tabular-nums text-slate-900">
                              {formatGhs(c.amountPaid)}
                            </div>
                            <div>Rec: {c.recommendedBy || '—'}</div>
                            <div className="text-right tabular-nums">
                              {formatDateTime(c.paidAt || c.createdAt)}
                            </div>
                          </div>
                          {c.paymentReference && (
                            <div className="text-xs font-mono-tabular text-slate-500 break-all">
                              Ref: {c.paymentReference}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: PAYMENT TRENDS */}
          {activeTab === 'trends' && (
            <Suspense
              fallback={
                <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
                  Loading collection trend charts...
                </div>
              }
            >
              <PaymentTrendsSection token={adminToken} />
            </Suspense>
          )}

          {/* TAB 3: TUTORIAL VIDEOS */}
          {activeTab === 'videos' && (
            <Suspense
              fallback={
                <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
                  Loading tutorial video manager...
                </div>
              }
            >
              <AdminVideosSection
                token={adminToken}
                content={site.content}
                menu={menuDraft}
                onSiteUpdated={onSiteUpdated}
                onGoToMenu={() => setActiveTab('menu')}
                onNotify={notify}
              />
            </Suspense>
          )}

          {/* TAB 4: EMAIL & BREVO */}
          {activeTab === 'email' && (
            <Suspense
              fallback={
                <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
                  Loading Brevo email manager...
                </div>
              }
            >
              <AdminEmailSection
                token={adminToken}
                customers={summary?.customers ?? []}
                siteName={site.content.siteName}
                onNotify={notify}
              />
            </Suspense>
          )}

          {/* TAB 3: SETTINGS & PAYSTACK */}
          {activeTab === 'settings' && (
            <form
              onSubmit={handleSaveSettings}
              className="bg-white rounded-xl border border-slate-200 p-5 sm:p-7 space-y-5 max-w-2xl"
            >
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Activation Fee, Redirect Link & Paystack Keys
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  Changes apply immediately on the customer registration form and backend Paystack
                  verification.
                </p>
              </div>

              <div>
                <label
                  htmlFor="activationFee"
                  className="block text-sm font-medium text-slate-800 mb-1.5"
                >
                  Activation Fee Amount (GHS)
                </label>
                <input
                  id="activationFee"
                  type="number"
                  step="0.01"
                  min="1"
                  required
                  value={activationFeeInput}
                  onChange={(e) => setActivationFeeInput(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm tabular-nums"
                />
              </div>

              <div>
                <label
                  htmlFor="createAccountLink"
                  className="block text-sm font-medium text-slate-800 mb-1.5"
                >
                  Create Account Redirect Link (Main Store Website)
                </label>
                <input
                  id="createAccountLink"
                  type="url"
                  required
                  value={createAccountInput}
                  onChange={(e) => setCreateAccountInput(e.target.value)}
                  placeholder="https://your-main-store.com/create-account"
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                />
                <p className="text-xs text-slate-500 mt-1">
                  Customers are automatically redirected here after backend Paystack verification.
                </p>
              </div>

              <div>
                <label
                  htmlFor="paystackPublicKey"
                  className="block text-sm font-medium text-slate-800 mb-1.5"
                >
                  Paystack Public Key
                </label>
                <input
                  id="paystackPublicKey"
                  type="text"
                  value={paystackPubInput}
                  onChange={(e) => setPaystackPubInput(e.target.value)}
                  placeholder="pk_live_... or pk_test_..."
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-mono-tabular"
                />
              </div>

              <div>
                <label
                  htmlFor="paystackSecretKey"
                  className="block text-sm font-medium text-slate-800 mb-1.5"
                >
                  Paystack Secret Key
                </label>
                <input
                  id="paystackSecretKey"
                  type="password"
                  value={paystackSecInput}
                  onChange={(e) => setPaystackSecInput(e.target.value)}
                  placeholder={
                    settingsForm?.hasPaystackSecretKey
                      ? `Saved (${settingsForm.paystackSecretKeyMasked}) — leave blank to keep`
                      : 'sk_live_... or sk_test_...'
                  }
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-mono-tabular"
                />
                <p className="text-xs text-slate-500 mt-1">
                  Stored securely on the server only and never sent to customer browsers.
                </p>
              </div>

              <button
                type="submit"
                disabled={savingSettings}
                className="min-h-[44px] rounded-xl bg-emerald-800 text-white px-5 py-2.5 text-sm font-semibold hover:bg-emerald-900 disabled:opacity-60 cursor-pointer"
              >
                {savingSettings ? 'Saving...' : 'Save Settings'}
              </button>
            </form>
          )}

          {activeTab === 'settings' && hasRealFirebaseConfig && (
            <div className="bg-white rounded-xl border border-slate-200 p-5 sm:p-7 space-y-4 max-w-2xl mt-5">
              <div className="flex items-start justify-between gap-4 flex-wrap">
                <div className="flex items-start gap-3">
                  <div className="rounded-xl bg-emerald-50 p-2.5 text-emerald-800 shrink-0">
                    <Cloud className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      Cloud Database Backup &amp; Sync (Firebase Firestore)
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Persist storefront theme, menu, tutorial videos, and customer payment
                      records in Firestore so Netlify and static deploys stay synced across restarts.
                    </p>
                  </div>
                </div>
              </div>

              {firebaseUser ? (
                <div className="space-y-3 pt-2 border-t border-slate-100">
                  <div className="text-xs text-slate-600">
                    Signed in to cloud database as{' '}
                    <span className="font-semibold text-slate-900">{firebaseUser.email}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      disabled={cloudSyncing}
                      onClick={handleSyncAllToCloud}
                      className="min-h-[42px] inline-flex items-center gap-2 rounded-xl bg-emerald-800 text-white px-4 py-2 text-sm font-semibold hover:bg-emerald-900 disabled:opacity-60 cursor-pointer"
                    >
                      <RefreshCw
                        className={`w-4 h-4 ${cloudSyncing ? 'animate-spin' : ''}`}
                        aria-hidden="true"
                      />
                      <span>
                        {cloudSyncing ? 'Syncing...' : 'Sync Storefront, Videos & Customers'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDisconnectCloudDb}
                      className="min-h-[42px] rounded-xl border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      Disconnect Cloud Session
                    </button>
                  </div>
                </div>
              ) : (
                <div className="pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    disabled={cloudSyncing}
                    onClick={handleConnectCloudDb}
                    className="min-h-[42px] inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
                  >
                    <Cloud className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                    <span>{cloudSyncing ? 'Connecting...' : 'Connect Google Account for Cloud Sync'}</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: THEME CUSTOMIZER */}
          {activeTab === 'theme' && (
            <form
              onSubmit={handleSaveTheme}
              className="bg-white rounded-xl border border-slate-200 p-5 sm:p-7 space-y-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900">Theme & Typography Customizer</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Colors, typography, site name, and hero headlines update across all customer
                    screens immediately.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleResetTheme}
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Reset Defaults</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {(
                  [
                    ['primaryColor', 'Primary Color'],
                    ['secondaryColor', 'Secondary Color'],
                    ['backgroundColor', 'Background Color'],
                    ['surfaceColor', 'Card / Surface Color'],
                    ['textColor', 'Text Color'],
                    ['mutedTextColor', 'Muted Text Color'],
                    ['buttonColor', 'Button Color'],
                    ['buttonTextColor', 'Button Text Color'],
                  ] as const
                ).map(([key, label]) => (
                  <div key={key} className="rounded-xl border border-slate-200 p-3">
                    <label htmlFor={`color-${key}`} className="block text-xs font-medium text-slate-700 mb-2">
                      {label}
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        id={`color-${key}`}
                        type="color"
                        value={themeDraft[key]}
                        onChange={(e) =>
                          setThemeDraft((prev) => ({ ...prev, [key]: e.target.value }))
                        }
                        className="w-10 h-10 rounded-lg border border-slate-200 cursor-pointer p-0.5"
                      />
                      <input
                        type="text"
                        value={themeDraft[key]}
                        onChange={(e) =>
                          setThemeDraft((prev) => ({ ...prev, [key]: e.target.value }))
                        }
                        className="flex-1 min-w-0 min-h-[38px] rounded-lg border border-slate-200 px-2.5 text-xs font-mono-tabular uppercase"
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                <div>
                  <label htmlFor="themeFont" className="block text-sm font-medium text-slate-800 mb-1.5">
                    Font Style
                  </label>
                  <select
                    id="themeFont"
                    value={themeDraft.fontFamily}
                    onChange={(e) =>
                      setThemeDraft((prev) => ({
                        ...prev,
                        fontFamily: e.target.value as FontChoice,
                      }))
                    }
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm bg-white"
                  >
                    {FONT_OPTIONS.map((font) => (
                      <option key={font} value={font}>
                        {font}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="themeSiteName" className="block text-sm font-medium text-slate-800 mb-1.5">
                    Site Name
                  </label>
                  <input
                    id="themeSiteName"
                    type="text"
                    value={themeSiteNameDraft}
                    onChange={(e) => setThemeSiteNameDraft(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4">
                <div>
                  <label htmlFor="themeHeroTitle" className="block text-sm font-medium text-slate-800 mb-1.5">
                    Homepage Main Heading
                  </label>
                  <input
                    id="themeHeroTitle"
                    type="text"
                    value={themeHeroTitleDraft}
                    onChange={(e) => setThemeHeroTitleDraft(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="themeHeroSub" className="block text-sm font-medium text-slate-800 mb-1.5">
                    Homepage Description
                  </label>
                  <textarea
                    id="themeHeroSub"
                    rows={3}
                    value={themeHeroSubDraft}
                    onChange={(e) => setThemeHeroSubDraft(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                  />
                </div>
              </div>

              {/* Live Preview Box */}
              <div
                className="rounded-xl border border-slate-200 p-5"
                style={{
                  backgroundColor: themeDraft.backgroundColor,
                  color: themeDraft.textColor,
                  fontFamily: themeDraft.fontFamily,
                }}
              >
                <div className="text-xs font-medium" style={{ color: themeDraft.secondaryColor }}>
                  Live Theme Preview
                </div>
                <div className="text-lg font-bold mt-1">{themeHeroTitleDraft}</div>
                <p className="text-xs mt-1" style={{ color: themeDraft.mutedTextColor }}>
                  {themeHeroSubDraft}
                </p>
                <span
                  className="inline-block mt-3 px-4 py-2 rounded-lg text-xs font-semibold"
                  style={{
                    backgroundColor: themeDraft.buttonColor,
                    color: themeDraft.buttonTextColor,
                  }}
                >
                  {contentDraft.heroCtaText || 'Pay Activation Fee'}
                </span>
              </div>

              <button
                type="submit"
                disabled={savingTheme}
                className="min-h-[44px] rounded-xl bg-emerald-800 text-white px-5 py-2.5 text-sm font-semibold hover:bg-emerald-900 disabled:opacity-60 cursor-pointer"
              >
                {savingTheme ? 'Applying Theme...' : 'Save & Apply Theme'}
              </button>
            </form>
          )}

          {/* TAB 4: CONTENT & LOGO/IMAGE UPLOADS */}
          {activeTab === 'content' && (
            <form
              onSubmit={handleSaveContent}
              className="bg-white rounded-xl border border-slate-200 p-5 sm:p-7 space-y-6"
            >
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Website Content, Logo & Photo Uploader
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Upload your logo and section photos directly from your phone or computer and
                  customize every page text.
                </p>
              </div>

              {/* Brand & Logo */}
              <div className="space-y-4 pb-6 border-b border-slate-100">
                <h3 className="text-sm font-semibold text-slate-900">Brand & Logo</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
                  <div>
                    <label htmlFor="siteName" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Site Name
                    </label>
                    <input
                      id="siteName"
                      type="text"
                      required
                      value={contentDraft.siteName}
                      onChange={(e) =>
                        setContentDraft((p) => ({ ...p, siteName: e.target.value }))
                      }
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                    />
                  </div>

                  <div>
                    <span className="block text-xs font-medium text-slate-700 mb-1.5">
                      Upload Logo (PNG, JPG, WEBP)
                    </span>
                    <div className="flex flex-wrap items-center gap-3">
                      {contentDraft.logoUrl && (
                        <img
                          src={contentDraft.logoUrl}
                          alt="Current logo"
                          className="h-11 w-11 rounded-lg object-contain border border-slate-200 bg-white p-1"
                        />
                      )}
                      <label className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer">
                        <Upload className="w-4 h-4" aria-hidden="true" />
                        <span>
                          {uploadingField === 'logoUrl' ? 'Uploading...' : 'Choose Logo File'}
                        </span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={(e) => handleImageFileUpload('logoUrl', e)}
                          className="sr-only"
                        />
                      </label>
                      {contentDraft.logoUrl && (
                        <button
                          type="button"
                          onClick={() => setContentDraft((p) => ({ ...p, logoUrl: '' }))}
                          className="min-h-[40px] text-xs font-medium text-red-700 hover:underline cursor-pointer"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Homepage Hero & Payment Form */}
              <div className="space-y-4 pb-6 border-b border-slate-100">
                <h3 className="text-sm font-semibold text-slate-900">Homepage & Payment Form</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Hero Kicker Line
                    </label>
                    <input
                      type="text"
                      value={contentDraft.heroKicker}
                      onChange={(e) =>
                        setContentDraft((p) => ({ ...p, heroKicker: e.target.value }))
                      }
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Hero CTA Button Text
                    </label>
                    <input
                      type="text"
                      value={contentDraft.heroCtaText}
                      onChange={(e) =>
                        setContentDraft((p) => ({ ...p, heroCtaText: e.target.value }))
                      }
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Hero Main Headline
                  </label>
                  <input
                    type="text"
                    value={contentDraft.heroTitle}
                    onChange={(e) => setContentDraft((p) => ({ ...p, heroTitle: e.target.value }))}
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Hero Subheading
                  </label>
                  <textarea
                    rows={3}
                    value={contentDraft.heroSubtitle}
                    onChange={(e) =>
                      setContentDraft((p) => ({ ...p, heroSubtitle: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Payment Form Heading
                    </label>
                    <input
                      type="text"
                      value={contentDraft.formTitle}
                      onChange={(e) =>
                        setContentDraft((p) => ({ ...p, formTitle: e.target.value }))
                      }
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Payment Methods Line
                    </label>
                    <input
                      type="text"
                      value={contentDraft.paymentMethodsNote}
                      onChange={(e) =>
                        setContentDraft((p) => ({ ...p, paymentMethodsNote: e.target.value }))
                      }
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Payment Form Description
                  </label>
                  <textarea
                    rows={2}
                    value={contentDraft.formSubtitle}
                    onChange={(e) =>
                      setContentDraft((p) => ({ ...p, formSubtitle: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                  />
                </div>

                {/* Uploadable Section Images */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
                  {(
                    [
                      ['heroImageUrl', 'Homepage Hero Photo'],
                      ['bannerImageUrl', 'Feature Banner Photo'],
                      ['aboutImageUrl', 'About Page Photo'],
                    ] as const
                  ).map(([field, label]) => (
                    <div key={field} className="rounded-xl border border-slate-200 p-3 space-y-2.5">
                      <div className="text-xs font-semibold text-slate-800">{label}</div>
                      <div className="aspect-video rounded-lg overflow-hidden bg-slate-100">
                        <ResilientImage
                          src={contentDraft[field]}
                          alt={label}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <label className="w-full min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 cursor-pointer">
                        <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>
                          {uploadingField === field ? 'Uploading...' : 'Upload New Photo'}
                        </span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={(e) => handleImageFileUpload(field, e)}
                          className="sr-only"
                        />
                      </label>
                    </div>
                  ))}
                </div>
              </div>

              {/* Banner & About Section */}
              <div className="space-y-4 pb-6 border-b border-slate-100">
                <h3 className="text-sm font-semibold text-slate-900">Banner & About Page</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Banner Heading
                    </label>
                    <input
                      type="text"
                      value={contentDraft.bannerTitle}
                      onChange={(e) =>
                        setContentDraft((p) => ({ ...p, bannerTitle: e.target.value }))
                      }
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      About Page Heading
                    </label>
                    <input
                      type="text"
                      value={contentDraft.aboutHeading}
                      onChange={(e) =>
                        setContentDraft((p) => ({ ...p, aboutHeading: e.target.value }))
                      }
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Banner Description
                  </label>
                  <textarea
                    rows={2}
                    value={contentDraft.bannerDescription}
                    onChange={(e) =>
                      setContentDraft((p) => ({ ...p, bannerDescription: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    About Lead Text
                  </label>
                  <textarea
                    rows={2}
                    value={contentDraft.aboutLead}
                    onChange={(e) => setContentDraft((p) => ({ ...p, aboutLead: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    About Body Text
                  </label>
                  <textarea
                    rows={3}
                    value={contentDraft.aboutBody}
                    onChange={(e) => setContentDraft((p) => ({ ...p, aboutBody: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                  />
                </div>
              </div>

              {/* Contact & Footer */}
              <div className="space-y-4">
                <h3 className="text-sm font-semibold text-slate-900">Contact Page & Footer</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Contact Heading
                    </label>
                    <input
                      type="text"
                      value={contentDraft.contactHeading}
                      onChange={(e) =>
                        setContentDraft((p) => ({ ...p, contactHeading: e.target.value }))
                      }
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Support Phone
                    </label>
                    <input
                      type="text"
                      value={contentDraft.contactPhone}
                      onChange={(e) =>
                        setContentDraft((p) => ({ ...p, contactPhone: e.target.value }))
                      }
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Support Email
                    </label>
                    <input
                      type="email"
                      value={contentDraft.contactEmail}
                      onChange={(e) =>
                        setContentDraft((p) => ({ ...p, contactEmail: e.target.value }))
                      }
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Location / Office Address
                    </label>
                    <input
                      type="text"
                      value={contentDraft.contactAddress}
                      onChange={(e) =>
                        setContentDraft((p) => ({ ...p, contactAddress: e.target.value }))
                      }
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Support Hours
                    </label>
                    <input
                      type="text"
                      value={contentDraft.contactHours}
                      onChange={(e) =>
                        setContentDraft((p) => ({ ...p, contactHours: e.target.value }))
                      }
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Footer Note
                    </label>
                    <input
                      type="text"
                      value={contentDraft.footerText}
                      onChange={(e) =>
                        setContentDraft((p) => ({ ...p, footerText: e.target.value }))
                      }
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Contact Description
                  </label>
                  <textarea
                    rows={2}
                    value={contentDraft.contactDescription}
                    onChange={(e) =>
                      setContentDraft((p) => ({ ...p, contactDescription: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={savingContent}
                className="min-h-[44px] rounded-xl bg-emerald-800 text-white px-6 py-2.5 text-sm font-semibold hover:bg-emerald-900 disabled:opacity-60 cursor-pointer"
              >
                {savingContent ? 'Saving Content...' : 'Save All Website Content'}
              </button>
            </form>
          )}

          {/* TAB 5: MENU CUSTOMIZER */}
          {activeTab === 'menu' && (
            <div className="space-y-6">
              <div className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      Header & Footer Menu Manager
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Rename pages, reorder navigation items, choose header/footer visibility, or
                      remove pages.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleResetMenu}
                      disabled={savingMenu}
                      className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Reset Default</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveMenu}
                      disabled={savingMenu}
                      className="min-h-[40px] rounded-lg bg-emerald-800 text-white px-4 py-1.5 text-xs font-semibold hover:bg-emerald-900 disabled:opacity-60 cursor-pointer"
                    >
                      {savingMenu ? 'Saving...' : 'Save Menu Changes'}
                    </button>
                  </div>
                </div>

                <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
                  {menuDraft.map((item, idx) => {
                    const accessMode: 'public' | 'hidden' | 'admin' = item.adminOnly
                      ? 'admin'
                      : item.showToCustomer === false
                        ? 'hidden'
                        : 'public';
                    const isRestricted = accessMode !== 'public';

                    return (
                      <div key={item.id} className="p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[200px]">
                            <input
                              type="text"
                              aria-label="Menu label"
                              value={item.label}
                              onChange={(e) => updateMenuItem(idx, { label: e.target.value })}
                              className="min-h-[40px] rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-900 w-44"
                            />
                            <span className="text-xs text-slate-500 font-mono-tabular">
                              /{item.slug} · {item.type}
                            </span>
                            {accessMode === 'admin' && (
                              <span className="inline-flex items-center gap-1 rounded-md bg-slate-900 text-white px-2 py-0.5 text-[11px] font-semibold">
                                <Lock className="w-3 h-3" aria-hidden="true" />
                                <span>Admin Only</span>
                              </span>
                            )}
                            {accessMode === 'hidden' && (
                              <span className="inline-flex items-center rounded-md bg-amber-100 text-amber-900 px-2 py-0.5 text-[11px] font-semibold">
                                Hidden
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-3">
                            <select
                              aria-label={`Access level for ${item.label}`}
                              value={accessMode}
                              onChange={(e) => {
                                const next = e.target.value as 'public' | 'hidden' | 'admin';
                                updateMenuItem(idx, {
                                  adminOnly: next === 'admin',
                                  showToCustomer: next === 'public',
                                  showInHeader: next === 'public' ? item.showInHeader : false,
                                  showInFooter: next === 'public' ? item.showInFooter : false,
                                });
                              }}
                              className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800"
                            >
                              <option value="public">Visible to Clients</option>
                              <option value="hidden">Hidden from Clients</option>
                              <option value="admin">Admin Only (Hidden from Clients)</option>
                            </select>

                            <label
                              className={`inline-flex items-center gap-1.5 text-xs ${
                                isRestricted
                                  ? 'text-slate-400 cursor-not-allowed'
                                  : 'text-slate-700 cursor-pointer'
                              }`}
                            >
                              <input
                                type="checkbox"
                                disabled={isRestricted}
                                checked={!isRestricted && item.showInHeader}
                                onChange={(e) =>
                                  updateMenuItem(idx, { showInHeader: e.target.checked })
                                }
                              />
                              <span>Header</span>
                            </label>
                            <label
                              className={`inline-flex items-center gap-1.5 text-xs ${
                                isRestricted
                                  ? 'text-slate-400 cursor-not-allowed'
                                  : 'text-slate-700 cursor-pointer'
                              }`}
                            >
                              <input
                                type="checkbox"
                                disabled={isRestricted}
                                checked={!isRestricted && item.showInFooter}
                                onChange={(e) =>
                                  updateMenuItem(idx, { showInFooter: e.target.checked })
                                }
                              />
                              <span>Footer</span>
                            </label>

                            {item.type !== 'external' && onOpenPagePreview && (
                              <button
                                type="button"
                                onClick={() => onOpenPagePreview(item.slug)}
                                className="min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Open</span>
                              </button>
                            )}

                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => moveMenuItem(idx, -1)}
                                disabled={idx === 0}
                                aria-label={`Move ${item.label} up`}
                                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => moveMenuItem(idx, 1)}
                                disabled={idx === menuDraft.length - 1}
                                aria-label={`Move ${item.label} down`}
                                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => removeMenuItem(idx)}
                                aria-label={`Remove ${item.label}`}
                                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border border-red-200 text-red-600 hover:bg-red-50 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>

                      {item.type === 'custom' && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                          <input
                            type="text"
                            placeholder="Custom page heading"
                            value={item.pageTitle || ''}
                            onChange={(e) => updateMenuItem(idx, { pageTitle: e.target.value })}
                            className="min-h-[40px] rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
                          />
                          <textarea
                            rows={2}
                            placeholder="Custom page content"
                            value={item.pageBody || ''}
                            onChange={(e) => updateMenuItem(idx, { pageBody: e.target.value })}
                            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
                          />
                        </div>
                      )}

                      {item.type === 'external' && (
                        <input
                          type="url"
                          placeholder="https://..."
                          value={item.customUrl || ''}
                          onChange={(e) => updateMenuItem(idx, { customUrl: e.target.value })}
                          className="w-full min-h-[40px] rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
                        />
                      )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Add Page / Menu Item */}
              <form
                onSubmit={handleAddMenuItem}
                className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6 space-y-4"
              >
                <h3 className="text-sm font-bold text-slate-900">Add New Page or Link to Menu</h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Menu Label
                    </label>
                    <input
                      type="text"
                      required
                      value={newMenuLabel}
                      onChange={(e) => setNewMenuLabel(e.target.value)}
                      placeholder="e.g. FAQ or Internal SOP"
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Item Type
                    </label>
                    <select
                      value={newMenuType}
                      onChange={(e) =>
                        setNewMenuType(e.target.value as 'builtin' | 'custom' | 'external')
                      }
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm bg-white"
                    >
                      <option value="custom">New Custom Page</option>
                      <option value="builtin">Built-in Page</option>
                      <option value="external">External Link</option>
                    </select>
                  </div>
                  {newMenuType === 'builtin' ? (
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Target Page
                      </label>
                      <select
                        value={newMenuBuiltinSlug}
                        onChange={(e) => setNewMenuBuiltinSlug(e.target.value)}
                        className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm bg-white"
                      >
                        <option value="home">Home</option>
                        <option value="about">About</option>
                        <option value="pay">Pay Now</option>
                        <option value="tutorials">Tutorials (Video Guides)</option>
                        <option value="contact">Contact</option>
                        <option value="register">Create Account</option>
                        <option value="login">Login</option>
                      </select>
                    </div>
                  ) : newMenuType === 'external' ? (
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Destination URL
                      </label>
                      <input
                        type="url"
                        required
                        value={newMenuUrl}
                        onChange={(e) => setNewMenuUrl(e.target.value)}
                        placeholder="https://example.com"
                        className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                      />
                    </div>
                  ) : (
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        URL Slug (Optional)
                      </label>
                      <input
                        type="text"
                        value={newMenuSlug}
                        onChange={(e) => setNewMenuSlug(e.target.value)}
                        placeholder="e.g. faq"
                        className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                      />
                    </div>
                  )}
                </div>

                {newMenuType === 'custom' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Custom Page Content
                    </label>
                    <textarea
                      rows={3}
                      value={newMenuPageBody}
                      onChange={(e) => setNewMenuPageBody(e.target.value)}
                      placeholder="Write the text for this page..."
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                    />
                  </div>
                )}

                <div className="max-w-xs">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Who can see &amp; open this page?
                  </label>
                  <select
                    value={newMenuAccess}
                    onChange={(e) =>
                      setNewMenuAccess(e.target.value as 'public' | 'hidden' | 'admin')
                    }
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm bg-white"
                  >
                    <option value="public">Visible to Clients (Header &amp; Footer)</option>
                    <option value="hidden">Hidden from Clients (Disabled)</option>
                    <option value="admin">Admin Only (Hidden from Clients)</option>
                  </select>
                </div>

                <div className="flex items-center gap-3">
                  <button
                    type="submit"
                    className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    <span>Add to Menu List</span>
                  </button>
                  <span className="text-xs text-slate-500">
                    Click &ldquo;Save Menu Changes&rdquo; above after adding or reordering items.
                  </span>
                </div>
              </form>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
