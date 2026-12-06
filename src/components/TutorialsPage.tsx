import {
  ArrowLeft,
  CreditCard,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Lock,
  PlayCircle,
  Video,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { api, formatFileSize } from '../lib/api.ts';
import { loadPublishedTutorialsFromFirestore } from '../lib/firestoreStore.ts';
import { isPlainObject } from '../lib/safe.ts';
import type {
  ContentConfig,
  CustomerPublicRecord,
  ThemeConfig,
  TutorialVideo,
} from '../types.ts';

interface TutorialsPageProps {
  content: ContentConfig;
  theme: ThemeConfig;
  createAccountLink: string;
  pageEnabled: boolean;
  authToken: string | null;
  isPaidCustomer: boolean;
  isPendingCustomer: boolean;
  onAuthenticated: (token: string, customer: CustomerPublicRecord, createAccountLink: string) => void;
  onAdminAuthenticated: (token: string, email: string) => void;
  onGoToPay: () => void;
  onGoToRegister: () => void;
  onBackHome: () => void;
  embedded?: boolean;
}

function buildDownloadHref(video: TutorialVideo): string {
  if (video.videoUrl.startsWith('/api/videos/stream/')) {
    const safeName = video.title.replace(/[^a-zA-Z0-9._ -]/g, '').trim();
    const qs = new URLSearchParams({ download: '1' });
    if (safeName) qs.set('name', safeName);
    const sep = video.videoUrl.includes('?') ? '&' : '?';
    return `${video.videoUrl}${sep}${qs.toString()}`;
  }
  return video.videoUrl;
}

export function TutorialsPage({
  content,
  theme,
  createAccountLink,
  pageEnabled,
  authToken,
  isPaidCustomer,
  isPendingCustomer,
  onAuthenticated,
  onAdminAuthenticated,
  onGoToPay,
  onGoToRegister,
  onBackHome,
  embedded = false,
}: TutorialsPageProps) {
  const [videos, setVideos] = useState<TutorialVideo[]>([]);
  const [serverVisible, setServerVisible] = useState(true);
  const [serverUnlocked, setServerUnlocked] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Client Area sign-in state when visiting #tutorials before signing in
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  useEffect(() => {
    if (!pageEnabled) {
      setServerVisible(false);
      setLoading(false);
      return;
    }

    if (!isPaidCustomer) {
      setVideos([]);
      setServerUnlocked(false);
      setLoading(false);
      return;
    }

    let cancelled = false;
    async function loadTutorials() {
      setLoading(true);
      setError(null);
      try {
        const res = await api.getTutorials(authToken);
        if (cancelled) return;
        if (!isPlainObject(res) || !Array.isArray(res.videos)) {
          throw new Error('Tutorial video data could not be loaded.');
        }
        setServerVisible(typeof res.visible === 'boolean' ? res.visible : true);
        setServerUnlocked(res.unlocked !== false);
        setVideos(res.videos);
      } catch (err) {
        if (cancelled) return;
        const cloudVideos = await loadPublishedTutorialsFromFirestore().catch(() => null);
        if (cancelled) return;
        if (cloudVideos !== null) {
          setServerVisible(true);
          setServerUnlocked(true);
          setVideos(cloudVideos);
        } else {
          setServerVisible(true);
          setVideos([]);
          setError(err instanceof Error ? err.message : 'Could not load tutorial videos.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadTutorials();
    return () => {
      cancelled = true;
    };
  }, [pageEnabled, isPaidCustomer, authToken]);

  async function handleClientSignIn(e: FormEvent) {
    e.preventDefault();
    setLoginError(null);
    setSigningIn(true);
    try {
      const res = await api.customerLogin(email.trim(), password);
      setPassword('');
      if (res.role === 'admin') {
        onAdminAuthenticated(res.token, res.email);
        return;
      }
      onAuthenticated(res.token, res.customer, res.createAccountLink);
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setSigningIn(false);
    }
  }

  if (!pageEnabled || !serverVisible) {
    return (
      <section className={embedded ? 'py-6' : 'max-w-xl mx-auto px-4 sm:px-6 py-14'}>
        <div
          className="rounded-2xl border p-6 sm:p-8 text-center space-y-4"
          style={{
            backgroundColor: theme.surfaceColor,
            borderColor: 'rgba(20, 23, 26, 0.1)',
          }}
        >
          <h1 className="text-2xl font-bold tracking-tight">Page Currently Unavailable</h1>
          <p className="text-sm leading-relaxed" style={{ color: theme.mutedTextColor }}>
            This page is not currently shown to customers. Please check back later or return to the
            home page.
          </p>
          {!embedded && (
            <button
              type="button"
              onClick={onBackHome}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold cursor-pointer"
              style={{
                backgroundColor: theme.buttonColor,
                color: theme.buttonTextColor,
              }}
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Back to Home</span>
            </button>
          )}
        </div>
      </section>
    );
  }

  if (!isPaidCustomer || (!loading && !serverUnlocked)) {
    return (
      <section className={embedded ? 'py-4' : 'max-w-lg mx-auto px-4 sm:px-6 py-12 sm:py-16'}>
        <div
          className="rounded-2xl border p-6 sm:p-8 shadow-sm space-y-6"
          style={{
            backgroundColor: theme.surfaceColor,
            borderColor: 'rgba(20, 23, 26, 0.1)',
            color: theme.textColor,
          }}
        >
          <div className="space-y-2">
            <div
              className="inline-flex items-center gap-2 text-xs font-semibold"
              style={{ color: theme.primaryColor }}
            >
              <Lock className="w-4 h-4" aria-hidden="true" />
              <span>Paid Client Area</span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight">
              {content.tutorialsHeading || 'Customer Tutorial Videos'}
            </h1>
            <p className="text-sm leading-relaxed" style={{ color: theme.mutedTextColor }}>
              {isPendingCustomer
                ? 'Your account is still awaiting activation payment. Complete your payment to unlock all step-by-step setup videos.'
                : 'These tutorial videos are exclusively for customers who have completed activation payment. Sign in below to unlock and watch them.'}
            </p>
          </div>

          {isPendingCustomer ? (
            <div className="space-y-3">
              <button
                type="button"
                onClick={onGoToPay}
                className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold transition-opacity hover:opacity-95 cursor-pointer"
                style={{
                  backgroundColor: theme.buttonColor,
                  color: theme.buttonTextColor,
                }}
              >
                <CreditCard className="w-4 h-4" aria-hidden="true" />
                <span>Complete Activation Payment</span>
              </button>
              {!embedded && (
                <button
                  type="button"
                  onClick={onBackHome}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-black/15 px-4 py-2.5 text-sm font-medium hover:bg-black/5 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                  <span>Back to Home</span>
                </button>
              )}
            </div>
          ) : (
            <>
              {loginError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
                >
                  {loginError}
                </div>
              )}

              <form onSubmit={handleClientSignIn} className="space-y-4">
                <div>
                  <label htmlFor="tutorialLoginEmail" className="block text-sm font-medium mb-1.5">
                    Email Address
                  </label>
                  <input
                    id="tutorialLoginEmail"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="kwame@example.com"
                    className="w-full min-h-[44px] rounded-xl border border-black/15 bg-white px-3.5 py-2.5 text-sm text-neutral-900 focus:outline-none focus:ring-2"
                  />
                </div>

                <div>
                  <label
                    htmlFor="tutorialLoginPassword"
                    className="block text-sm font-medium mb-1.5"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="tutorialLoginPassword"
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full min-h-[44px] rounded-xl border border-black/15 bg-white pl-3.5 pr-11 py-2.5 text-sm text-neutral-900 focus:outline-none focus:ring-2"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[40px] min-w-[40px] flex items-center justify-center text-neutral-500 hover:text-neutral-800"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={signingIn}
                  className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold transition-opacity hover:opacity-95 disabled:opacity-60 cursor-pointer"
                  style={{
                    backgroundColor: theme.buttonColor,
                    color: theme.buttonTextColor,
                  }}
                >
                  <PlayCircle className="w-4 h-4" aria-hidden="true" />
                  <span>{signingIn ? 'Checking Access...' : 'Unlock Tutorial Videos'}</span>
                </button>
              </form>

              <div className="pt-4 border-t border-black/10 flex flex-wrap items-center justify-center gap-4 text-center">
                <button
                  type="button"
                  onClick={onGoToRegister}
                  className="text-sm font-medium underline underline-offset-4 cursor-pointer min-h-[40px]"
                  style={{ color: theme.primaryColor }}
                >
                  Create a Client Account
                </button>
                <button
                  type="button"
                  onClick={onGoToPay}
                  className="text-sm font-medium underline underline-offset-4 cursor-pointer min-h-[40px]"
                  style={{ color: theme.primaryColor }}
                >
                  Pay Activation Fee
                </button>
              </div>
            </>
          )}
        </div>
      </section>
    );
  }

  return (
    <section
      className={
        embedded
          ? 'space-y-6'
          : 'max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-8'
      }
    >
      {/* Header Banner */}
      <div
        className="rounded-2xl border p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6"
        style={{
          backgroundColor: theme.surfaceColor,
          borderColor: 'rgba(20, 23, 26, 0.1)',
        }}
      >
        <div className="space-y-2 max-w-2xl">
          <div
            className="inline-flex items-center gap-2 text-xs font-semibold"
            style={{ color: theme.primaryColor }}
          >
            <PlayCircle className="w-4 h-4" aria-hidden="true" />
            <span>Client Video Guide</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight [text-wrap:balance]">
            {content.tutorialsHeading}
          </h1>
          <p className="text-sm sm:text-base leading-relaxed" style={{ color: theme.mutedTextColor }}>
            {content.tutorialsSubtitle}
          </p>
        </div>

        {createAccountLink && (
          <a
            href={createAccountLink}
            className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0 transition-opacity hover:opacity-95"
            style={{
              backgroundColor: theme.buttonColor,
              color: theme.buttonTextColor,
            }}
          >
            <span>Open Store Setup</span>
            <ExternalLink className="w-4 h-4 shrink-0" aria-hidden="true" />
          </a>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
        >
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-4">
          <p className="text-sm font-medium" style={{ color: theme.mutedTextColor }}>
            Loading...
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {[1, 2].map((n) => (
              <div
                key={n}
                className="rounded-2xl border p-5 space-y-4 animate-pulse"
                style={{
                  backgroundColor: theme.surfaceColor,
                  borderColor: 'rgba(20, 23, 26, 0.08)',
                }}
              >
                <div className="aspect-video rounded-xl bg-black/10" />
                <div className="h-5 w-2/3 rounded bg-black/10" />
                <div className="h-4 w-full rounded bg-black/5" />
              </div>
            ))}
          </div>
        </div>
      ) : videos.length === 0 ? (
        <div
          className="rounded-2xl border p-10 text-center space-y-3"
          style={{
            backgroundColor: theme.surfaceColor,
            borderColor: 'rgba(20, 23, 26, 0.1)',
          }}
        >
          <Video
            className="w-8 h-8 mx-auto opacity-70"
            style={{ color: theme.primaryColor }}
            aria-hidden="true"
          />
          <h2 className="text-lg font-bold">Tutorial videos coming soon</h2>
          <p className="text-sm max-w-md mx-auto" style={{ color: theme.mutedTextColor }}>
            Step-by-step setup videos have not been uploaded yet. Please check back shortly or
            reach out to support if you need help setting up your store.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {videos.map((video, idx) => {
            const downloadHref = buildDownloadHref(video);
            const sizeText = formatFileSize(video.fileSizeBytes);
            return (
              <article
                key={video.id}
                className="rounded-2xl border overflow-hidden flex flex-col"
                style={{
                  backgroundColor: theme.surfaceColor,
                  borderColor: 'rgba(20, 23, 26, 0.1)',
                }}
              >
                <div className="aspect-video bg-neutral-950 relative">
                  <video
                    controls
                    playsInline
                    preload="metadata"
                    className="w-full h-full object-contain"
                    src={video.videoUrl}
                  >
                    Your browser does not support video playback. Use the Download button below to
                    watch on your device.
                  </video>
                </div>

                <div className="p-5 sm:p-6 flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                      <span style={{ color: theme.primaryColor }}>
                        Tutorial {String(idx + 1).padStart(2, '0')}
                      </span>
                      {sizeText && (
                        <span className="tabular-nums" style={{ color: theme.mutedTextColor }}>
                          {sizeText}
                        </span>
                      )}
                    </div>
                    <h2 className="text-lg font-bold tracking-tight">{video.title}</h2>
                    {video.description && (
                      <p
                        className="text-sm leading-relaxed whitespace-pre-line"
                        style={{ color: theme.mutedTextColor }}
                      >
                        {video.description}
                      </p>
                    )}
                  </div>

                  <div className="pt-3 border-t border-black/10 flex flex-wrap items-center justify-between gap-3">
                    <span className="text-xs" style={{ color: theme.mutedTextColor }}>
                      Watch online or save offline
                    </span>
                    <a
                      href={downloadHref}
                      download
                      target={video.videoUrl.startsWith('http') ? '_blank' : undefined}
                      rel={video.videoUrl.startsWith('http') ? 'noopener noreferrer' : undefined}
                      className="min-h-[42px] inline-flex items-center gap-2 rounded-xl border border-black/15 px-4 py-2 text-xs sm:text-sm font-semibold hover:bg-black/5 transition-colors"
                      style={{ color: theme.textColor }}
                    >
                      <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>Download Video</span>
                    </a>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
