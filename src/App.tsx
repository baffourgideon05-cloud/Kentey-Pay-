import { Clock, Mail, MapPin, Menu, Phone, X } from 'lucide-react';
import { lazy, Suspense, useEffect, useState } from 'react';
import { ActivationForm } from './components/ActivationForm.tsx';
import { ResilientImage } from './components/ResilientImage.tsx';
import { api, formatGhs, type PaymentVerifyResponse } from './lib/api.ts';
import { DEFAULT_CONTENT, DEFAULT_MENU, DEFAULT_SETTINGS, DEFAULT_THEME } from './lib/defaults.ts';
import type { CustomerPublicRecord, MenuItem, PublicSiteConfig } from './types.ts';

const AdminPortal = lazy(() =>
  import('./components/AdminPortal.tsx').then((m) => ({ default: m.AdminPortal })),
);
const CustomerPortal = lazy(() =>
  import('./components/CustomerPortal.tsx').then((m) => ({ default: m.CustomerPortal })),
);
const PaymentSuccessView = lazy(() =>
  import('./components/PaymentSuccessView.tsx').then((m) => ({ default: m.PaymentSuccessView })),
);
const TutorialsPage = lazy(() =>
  import('./components/TutorialsPage.tsx').then((m) => ({ default: m.TutorialsPage })),
);

const SITE_CACHE_KEY = 'kentepay_public_site_v2';
const LEGACY_SITE_CACHE_KEY = 'kentepay_public_site_v1';

const INITIAL_SITE: PublicSiteConfig = {
  theme: DEFAULT_THEME,
  content: DEFAULT_CONTENT,
  menu: DEFAULT_MENU,
  activationFeeGhs: DEFAULT_SETTINGS.activationFeeGhs,
  paystackPublicKey: '',
  paystackConfigured: true,
  createAccountLink: DEFAULT_SETTINGS.createAccountLink,
};

function readCachedSiteConfig(): PublicSiteConfig {
  try {
    window.localStorage.removeItem(LEGACY_SITE_CACHE_KEY);
    const raw = window.localStorage.getItem(SITE_CACHE_KEY);
    if (!raw) return INITIAL_SITE;
    const parsed = JSON.parse(raw) as Partial<PublicSiteConfig>;
    if (!parsed || !parsed.theme || !parsed.content || !Array.isArray(parsed.menu)) {
      return INITIAL_SITE;
    }
    return {
      ...INITIAL_SITE,
      ...parsed,
      paystackConfigured: true,
      theme: { ...DEFAULT_THEME, ...parsed.theme },
      content: { ...DEFAULT_CONTENT, ...parsed.content },
    };
  } catch {
    return INITIAL_SITE;
  }
}

function writeCachedSiteConfig(data: PublicSiteConfig): void {
  try {
    window.localStorage.setItem(SITE_CACHE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}

function resolveInitialPage(): string {
  const hash = window.location.hash.replace(/^#\/?/, '').trim();
  if (hash && hash !== 'admin') return hash;
  return 'home';
}

export default function App() {
  const [site, setSite] = useState<PublicSiteConfig>(readCachedSiteConfig);
  const [siteLoaded, setSiteLoaded] = useState(false);
  const [activeSlug, setActiveSlug] = useState<string>(resolveInitialPage);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Customer and admin sessions kept strictly in React memory
  const [customerToken, setCustomerToken] = useState<string | null>(null);
  const [customer, setCustomer] = useState<CustomerPublicRecord | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminEmail, setAdminEmail] = useState<string>('');
  const [showAdminArea, setShowAdminArea] = useState<boolean>(false);
  const [successReceipt, setSuccessReceipt] = useState<PaymentVerifyResponse | null>(null);
  const [callbackError, setCallbackError] = useState<string | null>(null);
  const [verifyingCallback, setVerifyingCallback] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;

    async function loadSite(attempt = 0) {
      try {
        const data = await api.getSite();
        if (cancelled) return;
        setSite(data);
        writeCachedSiteConfig(data);
        setSiteLoaded(true);
      } catch {
        if (cancelled) return;
        if (attempt < 3) {
          timer = window.setTimeout(() => {
            void loadSite(attempt + 1);
          }, 800 * (attempt + 1));
        } else {
          setSiteLoaded(true);
        }
      }
    }

    void loadSite();
    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
    };
  }, []);

  // Sync URL hash for clean back/forward navigation (never expose #admin)
  useEffect(() => {
    if (window.location.hash === '#admin' || window.location.hash === '#/admin') {
      window.history.replaceState({}, '', window.location.pathname + window.location.search);
    }
    const onHashChange = () => {
      const raw = window.location.hash.replace(/^#\/?/, '').trim() || 'home';
      if (raw === 'admin') {
        setActiveSlug('home');
        window.history.replaceState({}, '', window.location.pathname + window.location.search);
      } else {
        setActiveSlug(raw);
      }
      setMobileMenuOpen(false);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // Detect Paystack redirect callback reference (?paystack_ref=... or ?reference=...)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const ref = params.get('paystack_ref') || params.get('reference') || params.get('trxref');
    if (!ref) return;

    setVerifyingCallback(true);
    api
      .verifyPayment(ref)
      .then((res) => {
        setCustomerToken(res.token);
        setCustomer(res.customer);
        setSuccessReceipt(res);
        setActiveSlug('success');
        window.history.replaceState({}, '', window.location.pathname + '#success');
      })
      .catch((err) => {
        setCallbackError(
          err instanceof Error ? err.message : 'Unable to verify Paystack transaction.',
        );
      })
      .finally(() => {
        setVerifyingCallback(false);
      });
  }, []);

  // Apply dynamic theme variables and site title immediately
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--site-bg', site.theme.backgroundColor);
    root.style.setProperty('--site-surface', site.theme.surfaceColor);
    root.style.setProperty('--site-text', site.theme.textColor);
    root.style.setProperty('--site-muted', site.theme.mutedTextColor);
    root.style.setProperty('--site-primary', site.theme.primaryColor);
    root.style.setProperty('--site-secondary', site.theme.secondaryColor);
    root.style.setProperty('--site-btn', site.theme.buttonColor);
    root.style.setProperty('--site-btn-text', site.theme.buttonTextColor);
    root.style.setProperty('--site-font', `"${site.theme.fontFamily}"`);
    document.title = site.content.siteName || 'Merchant Activation';
  }, [site]);

  function navigateTo(slug: string) {
    const safeSlug = slug === 'admin' ? 'home' : slug;
    if (safeSlug === 'login' && adminToken) {
      setShowAdminArea(true);
      setMobileMenuOpen(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setSuccessReceipt(null);
    setShowAdminArea(false);
    setActiveSlug(safeSlug);
    setMobileMenuOpen(false);
    window.location.hash = safeSlug === 'home' ? '' : `#${safeSlug}`;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleMenuClick(item: MenuItem) {
    if (item.type === 'external' && item.customUrl) {
      window.location.assign(item.customUrl);
      return;
    }
    navigateTo(item.slug);
  }

  function handlePaymentVerified(res: PaymentVerifyResponse) {
    setCustomerToken(res.token);
    setCustomer(res.customer);
    setSuccessReceipt(res);
    setActiveSlug('success');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  if (adminToken && showAdminArea) {
    return (
      <Suspense
        fallback={
          <div className="min-h-screen bg-slate-50 flex items-center justify-center text-sm text-slate-600">
            Loading workspace...
          </div>
        }
      >
        <AdminPortal
          token={adminToken}
          adminEmail={adminEmail}
          site={site}
          onSiteUpdated={(updated) => {
            setSite(updated);
            writeCachedSiteConfig(updated);
          }}
          onExitAdmin={() => {
            setShowAdminArea(false);
            navigateTo('home');
          }}
          onLogout={() => {
            setAdminToken(null);
            setAdminEmail('');
            setShowAdminArea(false);
            navigateTo('home');
          }}
        />
      </Suspense>
    );
  }

  const headerLinks = site.menu.filter((m) => m.showToCustomer !== false && m.showInHeader);
  const footerLinks = site.menu.filter((m) => m.showToCustomer !== false && m.showInFooter);

  function isPageVisible(slug: string): boolean {
    const matches = site.menu.filter((m) => m.slug === slug);
    if (matches.length === 0) return true;
    return matches.some((m) => m.showToCustomer !== false);
  }

  const tutorialsEnabled = isPageVisible('tutorials');
  const customPage = site.menu.find(
    (m) => m.type === 'custom' && m.slug === activeSlug && m.showToCustomer !== false,
  );
  const hiddenCustomPage = site.menu.find(
    (m) => m.type === 'custom' && m.slug === activeSlug && m.showToCustomer === false,
  );

  return (
    <div
      className="min-h-screen flex flex-col"
      style={{
        backgroundColor: site.theme.backgroundColor,
        color: site.theme.textColor,
        fontFamily: `"${site.theme.fontFamily}", system-ui, sans-serif`,
      }}
    >
      {/* 3-Zone Top Bar */}
      <header
        className="sticky top-0 z-30 border-b border-black/10 backdrop-blur-md"
        style={{ backgroundColor: `${site.theme.surfaceColor}EB` }}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Brand Wordmark / Uploaded Logo */}
          <button
            type="button"
            onClick={() => navigateTo('home')}
            className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 cursor-pointer min-h-[44px]"
          >
            {site.content.logoUrl && (
              <img
                src={site.content.logoUrl}
                alt={site.content.siteName}
                className="h-8 w-8 rounded-lg object-contain shrink-0"
              />
            )}
            <span className="text-lg font-bold tracking-tight whitespace-nowrap shrink-0">
              {site.content.siteName}
            </span>
          </button>

          {/* Zone 2: Dynamic Single-Line Menu Links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            {headerLinks.map((item) => {
              const isActive = activeSlug === item.slug;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleMenuClick(item)}
                  className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                    isActive ? 'font-semibold' : 'border-transparent hover:opacity-80'
                  }`}
                  style={{
                    color: isActive ? site.theme.primaryColor : site.theme.textColor,
                    borderColor: isActive ? site.theme.primaryColor : 'transparent',
                  }}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single Primary Action + Mobile Drawer Toggle */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => navigateTo(customer || adminToken ? 'login' : 'pay')}
              className="hidden sm:inline-flex min-h-[40px] items-center justify-center rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-opacity hover:opacity-95 cursor-pointer"
              style={{
                backgroundColor: site.theme.buttonColor,
                color: site.theme.buttonTextColor,
              }}
            >
              {customer || adminToken ? 'My Account' : site.content.heroCtaText || 'Pay Activation Fee'}
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              className="md:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-black/15 cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Navigation Drawer */}
        {mobileMenuOpen && (
          <div
            className="md:hidden border-t border-black/10 px-4 py-3 space-y-1"
            style={{ backgroundColor: site.theme.surfaceColor }}
          >
            {headerLinks.map((item) => {
              const isActive = activeSlug === item.slug;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleMenuClick(item)}
                  className="w-full min-h-[44px] flex items-center justify-between px-3 rounded-xl text-sm font-medium text-left cursor-pointer"
                  style={{
                    backgroundColor: isActive ? `${site.theme.primaryColor}14` : 'transparent',
                    color: isActive ? site.theme.primaryColor : site.theme.textColor,
                  }}
                >
                  <span>{item.label}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => navigateTo(customer || adminToken ? 'login' : 'pay')}
              className="w-full min-h-[46px] mt-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-center cursor-pointer"
              style={{
                backgroundColor: site.theme.buttonColor,
                color: site.theme.buttonTextColor,
              }}
            >
              {customer || adminToken ? 'My Account' : site.content.heroCtaText || 'Pay Activation Fee'}
            </button>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1">
        {verifyingCallback && (
          <div className="max-w-3xl mx-auto px-4 pt-8">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-5 py-4 text-sm text-emerald-900 font-medium">
              Verifying your Paystack payment with the server...
            </div>
          </div>
        )}

        {callbackError && (
          <div className="max-w-3xl mx-auto px-4 pt-8">
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-900"
            >
              {callbackError}
            </div>
          </div>
        )}

        {/* SUCCESS / AUTO-REDIRECT VIEW */}
        {activeSlug === 'success' && successReceipt && (
          <Suspense
            fallback={
              <div className="max-w-2xl mx-auto px-4 py-12 text-center text-sm opacity-70">
                Loading payment receipt...
              </div>
            }
          >
            <PaymentSuccessView
              customer={successReceipt.customer}
              createAccountLink={successReceipt.createAccountLink}
              theme={site.theme}
              onOpenPortal={() => navigateTo('login')}
              onOpenTutorials={tutorialsEnabled ? () => navigateTo('tutorials') : undefined}
            />
          </Suspense>
        )}

        {/* HOME PAGE: Proposition + Hero Image + Live Pre-Payment Registration Form */}
        {(activeSlug === 'home' || (!customPage && !hiddenCustomPage && !['about', 'pay', 'contact', 'login', 'success', 'tutorials'].includes(activeSlug))) && (
          <>
            <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 sm:pt-12 pb-12 sm:pb-16">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
                {/* Left Column: Hero Copy & Visual */}
                <div className="lg:col-span-6 space-y-6">
                  {site.content.heroKicker && (
                    <p
                      className="text-xs sm:text-sm font-semibold tracking-tight"
                      style={{ color: site.theme.secondaryColor }}
                    >
                      {site.content.heroKicker}
                    </p>
                  )}

                  <h1
                    className="font-bold tracking-tight leading-[1.12] [text-wrap:balance]"
                    style={{ fontSize: 'clamp(2.1rem, 4vw, 3.25rem)' }}
                  >
                    {site.content.heroTitle}
                  </h1>

                  <p
                    className="text-base sm:text-lg leading-relaxed max-w-xl"
                    style={{ color: site.theme.mutedTextColor }}
                  >
                    {site.content.heroSubtitle}
                  </p>

                  {/* Hero Image */}
                  <div className="aspect-video rounded-2xl overflow-hidden border border-black/10">
                    <ResilientImage
                      src={site.content.heroImageUrl}
                      alt={site.content.siteName}
                      priority
                      className="w-full h-full object-cover"
                    />
                  </div>

                  {/* Quick 3-Step Workflow Strip */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-black/10 text-sm">
                    <div>
                      <div className="text-xs font-semibold" style={{ color: site.theme.primaryColor }}>
                        01. Register
                      </div>
                      <div className="font-medium mt-0.5">Enter store & contact details</div>
                    </div>
                    <div>
                      <div className="text-xs font-semibold" style={{ color: site.theme.primaryColor }}>
                        02. Pay {siteLoaded ? formatGhs(site.activationFeeGhs) : '...'}
                      </div>
                      <div className="font-medium mt-0.5">MoMo, Card, or Bank via Paystack</div>
                    </div>
                    <div>
                      <div className="text-xs font-semibold" style={{ color: site.theme.primaryColor }}>
                        03. Launch Store
                      </div>
                      <div className="font-medium mt-0.5">Auto-redirect to create account</div>
                    </div>
                  </div>
                </div>

                {/* Right Column: Registration & Activation Form */}
                <div className="lg:col-span-6" id="activation-form">
                  <ActivationForm
                    activationFeeGhs={site.activationFeeGhs}
                    paystackConfigured={site.paystackConfigured}
                    siteLoaded={siteLoaded}
                    content={site.content}
                    theme={site.theme}
                    onPaymentVerified={handlePaymentVerified}
                    onGoToLogin={() => navigateTo('login')}
                  />
                </div>
              </div>
            </section>

            {/* Feature Banner Section */}
            <section className="border-t border-black/10 py-12 sm:py-16">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
                <div className="lg:col-span-6 aspect-video lg:aspect-auto rounded-2xl overflow-hidden border border-black/10">
                  <ResilientImage
                    src={site.content.bannerImageUrl}
                    alt={site.content.bannerTitle}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="lg:col-span-6 flex flex-col justify-center space-y-4">
                  <h2 className="text-2xl sm:text-3xl font-bold tracking-tight [text-wrap:balance]">
                    {site.content.bannerTitle}
                  </h2>
                  <p
                    className="text-base leading-relaxed"
                    style={{ color: site.theme.mutedTextColor }}
                  >
                    {site.content.bannerDescription}
                  </p>
                  <div className="pt-2 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => navigateTo('pay')}
                      className="min-h-[46px] rounded-xl px-5 py-2.5 text-sm font-semibold cursor-pointer"
                      style={{
                        backgroundColor: site.theme.buttonColor,
                        color: site.theme.buttonTextColor,
                      }}
                    >
                      {site.content.heroCtaText || 'Pay Activation Fee'}
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateTo('about')}
                      className="min-h-[46px] rounded-xl border border-black/15 px-5 py-2.5 text-sm font-medium hover:bg-black/5 cursor-pointer"
                    >
                      How Activation Works
                    </button>
                  </div>
                </div>
              </div>
            </section>
          </>
        )}

        {/* DEDICATED PAY NOW PAGE */}
        {activeSlug === 'pay' && (
          isPageVisible('pay') ? (
            <section className="max-w-2xl mx-auto px-4 sm:px-6 py-10 sm:py-14">
              <ActivationForm
                activationFeeGhs={site.activationFeeGhs}
                paystackConfigured={site.paystackConfigured}
                siteLoaded={siteLoaded}
                content={site.content}
                theme={site.theme}
                onPaymentVerified={handlePaymentVerified}
                onGoToLogin={() => navigateTo('login')}
              />
            </section>
          ) : (
            <section className="max-w-xl mx-auto px-4 sm:px-6 py-14">
              <div
                className="rounded-2xl border p-6 sm:p-8 text-center space-y-4"
                style={{
                  backgroundColor: site.theme.surfaceColor,
                  borderColor: 'rgba(20, 23, 26, 0.1)',
                }}
              >
                <h1 className="text-2xl font-bold tracking-tight">Page Currently Unavailable</h1>
                <p className="text-sm" style={{ color: site.theme.mutedTextColor }}>
                  This page is currently hidden by the store owner.
                </p>
                <button
                  type="button"
                  onClick={() => navigateTo('home')}
                  className="min-h-[44px] rounded-xl px-5 py-2.5 text-sm font-semibold cursor-pointer"
                  style={{
                    backgroundColor: site.theme.buttonColor,
                    color: site.theme.buttonTextColor,
                  }}
                >
                  Back to Home
                </button>
              </div>
            </section>
          )
        )}

        {/* TUTORIAL VIDEOS PAGE (SHAREABLE AFTER-PAYMENT GUIDE) */}
        {activeSlug === 'tutorials' && (
          <Suspense
            fallback={
              <div className="max-w-4xl mx-auto px-4 py-12 text-center text-sm opacity-70">
                Loading video tutorials...
              </div>
            }
          >
            <TutorialsPage
              content={site.content}
              theme={site.theme}
              createAccountLink={site.createAccountLink}
              pageEnabled={tutorialsEnabled}
              onBackHome={() => navigateTo('home')}
            />
          </Suspense>
        )}

        {/* ABOUT PAGE */}
        {activeSlug === 'about' && (
          isPageVisible('about') ? (
            <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
                <div className="lg:col-span-6 space-y-5 flex flex-col justify-center">
                  <h1 className="text-3xl sm:text-4xl font-bold tracking-tight [text-wrap:balance]">
                    {site.content.aboutHeading}
                  </h1>
                  <p className="text-lg font-medium leading-relaxed">{site.content.aboutLead}</p>
                  <p
                    className="text-base leading-relaxed whitespace-pre-line"
                    style={{ color: site.theme.mutedTextColor }}
                  >
                    {site.content.aboutBody}
                  </p>
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => navigateTo('pay')}
                      className="min-h-[48px] rounded-xl px-6 py-3 text-sm font-semibold cursor-pointer"
                      style={{
                        backgroundColor: site.theme.buttonColor,
                        color: site.theme.buttonTextColor,
                      }}
                    >
                      {site.content.heroCtaText || 'Pay Activation Fee'}
                    </button>
                  </div>
                </div>
                <div className="lg:col-span-6 aspect-4/3 lg:aspect-auto rounded-2xl overflow-hidden border border-black/10">
                  <ResilientImage
                    src={site.content.aboutImageUrl}
                    alt={site.content.aboutHeading}
                    className="w-full h-full object-cover"
                  />
                </div>
              </div>
            </section>
          ) : (
            <section className="max-w-xl mx-auto px-4 sm:px-6 py-14">
              <div
                className="rounded-2xl border p-6 sm:p-8 text-center space-y-4"
                style={{
                  backgroundColor: site.theme.surfaceColor,
                  borderColor: 'rgba(20, 23, 26, 0.1)',
                }}
              >
                <h1 className="text-2xl font-bold tracking-tight">Page Currently Unavailable</h1>
                <p className="text-sm" style={{ color: site.theme.mutedTextColor }}>
                  This page is currently hidden by the store owner.
                </p>
                <button
                  type="button"
                  onClick={() => navigateTo('home')}
                  className="min-h-[44px] rounded-xl px-5 py-2.5 text-sm font-semibold cursor-pointer"
                  style={{
                    backgroundColor: site.theme.buttonColor,
                    color: site.theme.buttonTextColor,
                  }}
                >
                  Back to Home
                </button>
              </div>
            </section>
          )
        )}

        {/* CONTACT PAGE */}
        {activeSlug === 'contact' && (
          isPageVisible('contact') ? (
            <section className="max-w-4xl mx-auto px-4 sm:px-6 py-12 sm:py-16">
              <div
                className="rounded-2xl border p-6 sm:p-10 space-y-8"
                style={{
                  backgroundColor: site.theme.surfaceColor,
                  borderColor: 'rgba(20, 23, 26, 0.1)',
                }}
              >
                <div className="space-y-2 max-w-2xl">
                  <h1 className="text-3xl font-bold tracking-tight [text-wrap:balance]">
                    {site.content.contactHeading}
                  </h1>
                  <p className="text-base leading-relaxed" style={{ color: site.theme.mutedTextColor }}>
                    {site.content.contactDescription}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-4 border-t border-black/10 text-sm">
                  <div className="flex items-start gap-3">
                    <Phone
                      className="w-5 h-5 shrink-0 mt-0.5"
                      style={{ color: site.theme.primaryColor }}
                      aria-hidden="true"
                    />
                    <div>
                      <div className="text-xs" style={{ color: site.theme.mutedTextColor }}>
                        Phone / WhatsApp Support
                      </div>
                      <div className="font-semibold tabular-nums mt-0.5">
                        {site.content.contactPhone}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-start gap-3">
                    <Mail
                      className="w-5 h-5 shrink-0 mt-0.5"
                      style={{ color: site.theme.primaryColor }}
                      aria-hidden="true"
                    />
                    <div>
                      <div className="text-xs" style={{ color: site.theme.mutedTextColor }}>
                        Support Email
                      </div>
                      <div className="font-semibold mt-0.5 break-all">{site.content.contactEmail}</div>
                    </div>
                  </div>

                  <div className="flex items-start gap-3">
                    <MapPin
                      className="w-5 h-5 shrink-0 mt-0.5"
                      style={{ color: site.theme.primaryColor }}
                      aria-hidden="true"
                    />
                    <div>
                      <div className="text-xs" style={{ color: site.theme.mutedTextColor }}>
                        Office Location
                      </div>
                      <div className="font-semibold mt-0.5">{site.content.contactAddress}</div>
                    </div>
                  </div>

                  <div className="flex items-start gap-3">
                    <Clock
                      className="w-5 h-5 shrink-0 mt-0.5"
                      style={{ color: site.theme.primaryColor }}
                      aria-hidden="true"
                    />
                    <div>
                      <div className="text-xs" style={{ color: site.theme.mutedTextColor }}>
                        Support Hours
                      </div>
                      <div className="font-semibold mt-0.5">{site.content.contactHours}</div>
                    </div>
                  </div>
                </div>
              </div>
            </section>
          ) : (
            <section className="max-w-xl mx-auto px-4 sm:px-6 py-14">
              <div
                className="rounded-2xl border p-6 sm:p-8 text-center space-y-4"
                style={{
                  backgroundColor: site.theme.surfaceColor,
                  borderColor: 'rgba(20, 23, 26, 0.1)',
                }}
              >
                <h1 className="text-2xl font-bold tracking-tight">Page Currently Unavailable</h1>
                <p className="text-sm" style={{ color: site.theme.mutedTextColor }}>
                  This page is currently hidden by the store owner.
                </p>
                <button
                  type="button"
                  onClick={() => navigateTo('home')}
                  className="min-h-[44px] rounded-xl px-5 py-2.5 text-sm font-semibold cursor-pointer"
                  style={{
                    backgroundColor: site.theme.buttonColor,
                    color: site.theme.buttonTextColor,
                  }}
                >
                  Back to Home
                </button>
              </div>
            </section>
          )
        )}

        {/* CUSTOMER LOGIN & RECEIPT PORTAL */}
        {activeSlug === 'login' && (
          <Suspense
            fallback={
              <div className="max-w-md mx-auto px-4 py-12 text-center text-sm opacity-70">
                Loading customer portal...
              </div>
            }
          >
            <CustomerPortal
              token={customerToken}
              customer={customer}
              createAccountLink={site.createAccountLink}
              activationFeeGhs={site.activationFeeGhs}
              theme={site.theme}
              onAuthenticated={(tok, cust) => {
                setCustomerToken(tok);
                setCustomer(cust);
              }}
              onAdminAuthenticated={(tok, email) => {
                setCustomerToken(null);
                setCustomer(null);
                setAdminToken(tok);
                setAdminEmail(email);
                setShowAdminArea(true);
                window.history.replaceState({}, '', window.location.pathname + window.location.search);
              }}
              onPaymentVerified={handlePaymentVerified}
              onLogout={() => {
                setCustomerToken(null);
                setCustomer(null);
              }}
              onGoToPay={() => navigateTo('pay')}
              onOpenTutorials={tutorialsEnabled ? () => navigateTo('tutorials') : undefined}
            />
          </Suspense>
        )}

        {/* CUSTOM ADMIN-CREATED PAGES */}
        {customPage && (
          <section className="max-w-3xl mx-auto px-4 sm:px-6 py-12 sm:py-16">
            <div
              className="rounded-2xl border p-6 sm:p-10 space-y-4"
              style={{
                backgroundColor: site.theme.surfaceColor,
                borderColor: 'rgba(20, 23, 26, 0.1)',
              }}
            >
              <h1 className="text-3xl font-bold tracking-tight">
                {customPage.pageTitle || customPage.label}
              </h1>
              <p
                className="text-base leading-relaxed whitespace-pre-line"
                style={{ color: site.theme.mutedTextColor }}
              >
                {customPage.pageBody}
              </p>
            </div>
          </section>
        )}

        {hiddenCustomPage && (
          <section className="max-w-xl mx-auto px-4 sm:px-6 py-14">
            <div
              className="rounded-2xl border p-6 sm:p-8 text-center space-y-4"
              style={{
                backgroundColor: site.theme.surfaceColor,
                borderColor: 'rgba(20, 23, 26, 0.1)',
              }}
            >
              <h1 className="text-2xl font-bold tracking-tight">Page Currently Unavailable</h1>
              <p className="text-sm" style={{ color: site.theme.mutedTextColor }}>
                This page is currently hidden by the store owner.
              </p>
              <button
                type="button"
                onClick={() => navigateTo('home')}
                className="min-h-[44px] rounded-xl px-5 py-2.5 text-sm font-semibold cursor-pointer"
                style={{
                  backgroundColor: site.theme.buttonColor,
                  color: site.theme.buttonTextColor,
                }}
              >
                Back to Home
              </button>
            </div>
          </section>
        )}
      </main>

      {/* Clean Footer */}
      <footer
        className="border-t border-black/10 mt-auto"
        style={{ backgroundColor: site.theme.surfaceColor }}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div className="space-y-1">
            <div className="text-sm font-bold">{site.content.siteName}</div>
            <p className="text-xs" style={{ color: site.theme.mutedTextColor }}>
              {site.content.footerText}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-5 text-xs font-medium">
            {footerLinks.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleMenuClick(item)}
                className="hover:underline underline-offset-4 cursor-pointer min-h-[36px]"
                style={{ color: site.theme.mutedTextColor }}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </footer>
    </div>
  );
}
