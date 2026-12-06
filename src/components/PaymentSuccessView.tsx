import {
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Pause,
  PlayCircle,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { api, formatDateTime, formatGhs } from '../lib/api.ts';
import type { CustomerPublicRecord, ThemeConfig } from '../types.ts';

interface PaymentSuccessViewProps {
  token: string | null;
  customer: CustomerPublicRecord;
  createAccountLink: string;
  theme: ThemeConfig;
  onAccountClaimed: (updated: CustomerPublicRecord) => void;
  onOpenPortal: () => void;
  onOpenTutorials?: () => void;
}

export function PaymentSuccessView({
  token,
  customer,
  createAccountLink,
  theme,
  onAccountClaimed,
  onOpenPortal,
  onOpenTutorials,
}: PaymentSuccessViewProps) {
  const [secondsLeft, setSecondsLeft] = useState(8);
  const [redirectPaused, setRedirectPaused] = useState(false);

  // Optional 1-step post-payment password creation
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSaved, setPasswordSaved] = useState(Boolean(customer.hasAccount));

  useEffect(() => {
    setPasswordSaved(Boolean(customer.hasAccount));
  }, [customer.hasAccount]);

  useEffect(() => {
    if (!createAccountLink || redirectPaused) return;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          window.location.assign(createAccountLink);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [createAccountLink, redirectPaused]);

  function handleOpenTutorials() {
    setRedirectPaused(true);
    onOpenTutorials?.();
  }

  async function handleSavePassword(e: FormEvent) {
    e.preventDefault();
    setRedirectPaused(true);
    setPasswordError(null);

    if (!token) {
      setPasswordError('Please open the Create Account page to set your password.');
      return;
    }
    if (password.length < 6) {
      setPasswordError('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setPasswordError('Passwords do not match.');
      return;
    }

    setSavingPassword(true);
    try {
      const res = await api.setCustomerPassword(token, password, confirmPassword);
      setPassword('');
      setConfirmPassword('');
      setPasswordSaved(true);
      onAccountClaimed(res.customer);
    } catch (err) {
      setPasswordError(err instanceof Error ? err.message : 'Could not save password.');
    } finally {
      setSavingPassword(false);
    }
  }

  return (
    <section className="max-w-2xl mx-auto px-4 sm:px-6 py-10 sm:py-16">
      <div
        className="rounded-2xl border p-6 sm:p-8 shadow-sm"
        style={{
          backgroundColor: theme.surfaceColor,
          borderColor: 'rgba(20, 23, 26, 0.1)',
          color: theme.textColor,
        }}
      >
        <div className="flex items-center gap-3">
          <CheckCircle2
            className="w-9 h-9 shrink-0"
            style={{ color: theme.primaryColor }}
            aria-hidden="true"
          />
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Activation Payment Verified</h1>
            <p className="text-sm mt-0.5" style={{ color: theme.mutedTextColor }}>
              Your details and payment record have been saved.
            </p>
          </div>
        </div>

        <dl className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-4 py-5 border-y border-black/10 text-sm">
          <div>
            <dt className="text-xs" style={{ color: theme.mutedTextColor }}>
              Customer Name
            </dt>
            <dd className="font-semibold mt-0.5">{customer.fullName}</dd>
          </div>
          <div>
            <dt className="text-xs" style={{ color: theme.mutedTextColor }}>
              Store Name
            </dt>
            <dd className="font-semibold mt-0.5">{customer.storeName}</dd>
          </div>
          <div>
            <dt className="text-xs" style={{ color: theme.mutedTextColor }}>
              Amount Paid
            </dt>
            <dd className="font-semibold tabular-nums mt-0.5" style={{ color: theme.primaryColor }}>
              {formatGhs(customer.amountPaid)}
            </dd>
          </div>
          <div>
            <dt className="text-xs" style={{ color: theme.mutedTextColor }}>
              Payment Reference
            </dt>
            <dd className="font-mono-tabular text-xs sm:text-sm font-medium mt-0.5 break-all">
              {customer.paymentReference}
            </dd>
          </div>
          <div>
            <dt className="text-xs" style={{ color: theme.mutedTextColor }}>
              Channel
            </dt>
            <dd className="font-medium capitalize mt-0.5">{customer.paymentChannel || 'Paystack'}</dd>
          </div>
          <div>
            <dt className="text-xs" style={{ color: theme.mutedTextColor }}>
              Paid On
            </dt>
            <dd className="font-medium tabular-nums mt-0.5">{formatDateTime(customer.paidAt)}</dd>
          </div>
        </dl>

        {/* Save Client Area Password right after payment */}
        {!passwordSaved && token ? (
          <form
            onSubmit={handleSavePassword}
            className="mt-6 rounded-xl border border-black/15 p-4 sm:p-5 space-y-3 bg-black/[0.02]"
          >
            <div className="flex items-start gap-2.5">
              <KeyRound
                className="w-5 h-5 shrink-0 mt-0.5"
                style={{ color: theme.primaryColor }}
                aria-hidden="true"
              />
              <div>
                <h2 className="text-sm font-bold">Create Your Client Area Password</h2>
                <p className="text-xs mt-0.5" style={{ color: theme.mutedTextColor }}>
                  Save a password for <strong>{customer.email}</strong> so you can sign back in
                  anytime to download receipts or watch tutorial videos.
                </p>
              </div>
            </div>

            {passwordError && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
              >
                {passwordError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="new-password"
                  placeholder="New password (min. 6 chars)"
                  value={password}
                  onFocus={() => setRedirectPaused(true)}
                  onChange={(e) => {
                    setRedirectPaused(true);
                    setPassword(e.target.value);
                  }}
                  className="w-full min-h-[42px] rounded-xl border border-black/15 bg-white pl-3 pr-10 py-2 text-sm text-neutral-900"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center text-neutral-500"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <input
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="new-password"
                placeholder="Confirm password"
                value={confirmPassword}
                onFocus={() => setRedirectPaused(true)}
                onChange={(e) => {
                  setRedirectPaused(true);
                  setConfirmPassword(e.target.value);
                }}
                className="w-full min-h-[42px] rounded-xl border border-black/15 bg-white px-3 py-2 text-sm text-neutral-900"
              />
            </div>

            <button
              type="submit"
              disabled={savingPassword}
              className="min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold cursor-pointer disabled:opacity-60"
              style={{
                backgroundColor: theme.buttonColor,
                color: theme.buttonTextColor,
              }}
            >
              <span>{savingPassword ? 'Saving Account...' : 'Save Password & Activate Account'}</span>
            </button>
          </form>
        ) : (
          passwordSaved && (
            <div className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs sm:text-sm text-emerald-900 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" aria-hidden="true" />
              <span>
                Your Client Area account is active for <strong>{customer.email}</strong>.
              </span>
            </div>
          )
        )}

        {onOpenTutorials && (
          <div
            className="mt-6 rounded-xl border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            style={{
              backgroundColor: `${theme.primaryColor}0D`,
              borderColor: `${theme.primaryColor}33`,
            }}
          >
            <div className="space-y-1">
              <div
                className="inline-flex items-center gap-1.5 text-xs font-semibold"
                style={{ color: theme.primaryColor }}
              >
                <PlayCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Store Setup Tutorial Videos</span>
              </div>
              <p className="text-sm font-semibold">Learn how to use your store after payment</p>
              <p className="text-xs leading-relaxed" style={{ color: theme.mutedTextColor }}>
                Watch our step-by-step video guides online or download them to your phone before
                launching your store account.
              </p>
            </div>
            <button
              type="button"
              onClick={handleOpenTutorials}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-opacity hover:opacity-95"
              style={{
                backgroundColor: theme.primaryColor,
                color: theme.buttonTextColor,
              }}
            >
              <PlayCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Watch Tutorials</span>
            </button>
          </div>
        )}

        {createAccountLink ? (
          <div className="mt-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <p style={{ color: theme.mutedTextColor }}>
                {redirectPaused ? (
                  'Auto-redirect paused. Continue to create your store account whenever you are ready.'
                ) : (
                  <>
                    Redirecting you automatically to create your store account in{' '}
                    <span className="font-bold tabular-nums" style={{ color: theme.textColor }}>
                      {secondsLeft}s
                    </span>
                    ...
                  </>
                )}
              </p>
              {!redirectPaused && (
                <button
                  type="button"
                  onClick={() => setRedirectPaused(true)}
                  className="inline-flex items-center gap-1 text-xs font-semibold underline underline-offset-4 cursor-pointer"
                  style={{ color: theme.primaryColor }}
                >
                  <Pause className="w-3 h-3" aria-hidden="true" />
                  <span>Stay &amp; watch tutorials first</span>
                </button>
              )}
            </div>
            <div className="flex flex-col sm:flex-row gap-3">
              <a
                href={createAccountLink}
                className="flex-1 min-h-[48px] rounded-xl px-5 py-3 text-sm font-semibold flex items-center justify-center gap-2 transition-opacity hover:opacity-95"
                style={{
                  backgroundColor: theme.buttonColor,
                  color: theme.buttonTextColor,
                }}
              >
                <span>Create Your Store Account Now</span>
                <ExternalLink className="w-4 h-4 shrink-0" aria-hidden="true" />
              </a>
              <button
                type="button"
                onClick={() => {
                  setRedirectPaused(true);
                  onOpenPortal();
                }}
                className="min-h-[48px] rounded-xl border border-black/15 px-5 py-3 text-sm font-medium hover:bg-black/5 cursor-pointer"
              >
                Open Client Area
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-6 flex flex-col sm:flex-row gap-3">
            <button
              type="button"
              onClick={onOpenPortal}
              className="flex-1 min-h-[48px] rounded-xl px-5 py-3 text-sm font-semibold cursor-pointer"
              style={{
                backgroundColor: theme.buttonColor,
                color: theme.buttonTextColor,
              }}
            >
              Open Client Area
            </button>
            {onOpenTutorials && (
              <button
                type="button"
                onClick={handleOpenTutorials}
                className="min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl border border-black/15 px-5 py-3 text-sm font-semibold hover:bg-black/5 cursor-pointer"
              >
                <PlayCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Watch Tutorial Videos</span>
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
