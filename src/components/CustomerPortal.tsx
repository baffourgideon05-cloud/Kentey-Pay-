import {
  CheckCircle2,
  Clock,
  CreditCard,
  ExternalLink,
  Eye,
  EyeOff,
  LogOut,
  PlayCircle,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { api, formatDateTime, formatGhs, type PaymentVerifyResponse } from '../lib/api.ts';
import type { CustomerPublicRecord, ThemeConfig } from '../types.ts';

interface CustomerPortalProps {
  token: string | null;
  customer: CustomerPublicRecord | null;
  createAccountLink: string;
  activationFeeGhs: number;
  theme: ThemeConfig;
  onAuthenticated: (token: string, customer: CustomerPublicRecord, createAccountLink: string) => void;
  onAdminAuthenticated: (token: string, email: string) => void;
  onPaymentVerified: (result: PaymentVerifyResponse) => void;
  onLogout: () => void;
  onGoToPay: () => void;
  onOpenTutorials?: () => void;
}

export function CustomerPortal({
  token,
  customer,
  createAccountLink,
  activationFeeGhs,
  theme,
  onAuthenticated,
  onAdminAuthenticated,
  onPaymentVerified,
  onLogout,
  onGoToPay,
  onOpenTutorials,
}: CustomerPortalProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await api.customerLogin(email.trim(), password);
      setPassword('');
      if (res.role === 'admin') {
        onAdminAuthenticated(res.token, res.email);
        return;
      }
      onAuthenticated(res.token, res.customer, res.createAccountLink);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to log in.');
    } finally {
      setLoading(false);
    }
  }

  async function handleCompletePendingPayment() {
    if (!token) return;
    setError(null);
    setPaying(true);
    try {
      const init = await api.customerRetryPayment(token);
      const { default: PaystackPop } = await import('@paystack/inline-js');
      const popup = new PaystackPop();
      popup.resumeTransaction(init.accessCode, {
        onSuccess: (tx: { reference?: string }) => {
          const ref = tx?.reference || init.reference;
          void api
            .verifyPayment(ref)
            .then((verified) => {
              onPaymentVerified(verified);
            })
            .catch((err) => {
              setError(err instanceof Error ? err.message : 'Payment verification failed.');
            })
            .finally(() => setPaying(false));
        },
        onCancel: () => {
          setPaying(false);
          setError('Payment window closed before completion.');
        },
        onError: (err: { message?: string }) => {
          setPaying(false);
          setError(err?.message || 'Paystack checkout encountered an error.');
        },
      });
    } catch (err) {
      setPaying(false);
      setError(err instanceof Error ? err.message : 'Could not initiate payment.');
    }
  }

  if (!token || !customer) {
    return (
      <section className="max-w-md mx-auto px-4 sm:px-6 py-12 sm:py-16">
        <div
          className="rounded-2xl border p-6 sm:p-8 shadow-sm"
          style={{
            backgroundColor: theme.surfaceColor,
            borderColor: 'rgba(20, 23, 26, 0.1)',
            color: theme.textColor,
          }}
        >
          <h1 className="text-2xl font-bold tracking-tight">Customer Payment Login</h1>
          <p className="mt-1.5 text-sm" style={{ color: theme.mutedTextColor }}>
            Sign in with the email and password you created to view your activation status and
            store setup link.
          </p>

          {error && (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleLogin} className="mt-6 space-y-4">
            <div>
              <label htmlFor="loginEmail" className="block text-sm font-medium mb-1.5">
                Email Address
              </label>
              <input
                id="loginEmail"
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
              <label htmlFor="loginPassword" className="block text-sm font-medium mb-1.5">
                Password
              </label>
              <div className="relative">
                <input
                  id="loginPassword"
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
              disabled={loading}
              className="w-full min-h-[48px] rounded-xl px-5 py-3 text-sm font-semibold transition-opacity hover:opacity-95 disabled:opacity-60 cursor-pointer"
              style={{
                backgroundColor: theme.buttonColor,
                color: theme.buttonTextColor,
              }}
            >
              {loading ? 'Signing In...' : 'Check My Payment Status'}
            </button>
          </form>

          <div className="mt-5 pt-4 border-t border-black/10 text-center">
            <button
              type="button"
              onClick={onGoToPay}
              className="text-sm font-medium underline underline-offset-4 cursor-pointer min-h-[40px]"
              style={{ color: theme.primaryColor }}
            >
              New merchant? Register and pay activation fee
            </button>
          </div>
        </div>
      </section>
    );
  }

  const isPaid = customer.paymentStatus === 'paid';

  return (
    <section className="max-w-3xl mx-auto px-4 sm:px-6 py-10 sm:py-14">
      <div
        className="rounded-2xl border p-6 sm:p-8 shadow-sm"
        style={{
          backgroundColor: theme.surfaceColor,
          borderColor: 'rgba(20, 23, 26, 0.1)',
          color: theme.textColor,
        }}
      >
        <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-black/10">
          <div>
            <p className="text-xs font-medium" style={{ color: theme.mutedTextColor }}>
              Merchant Activation Record
            </p>
            <h1 className="text-2xl font-bold tracking-tight mt-0.5">{customer.storeName}</h1>
            <p className="text-sm mt-0.5" style={{ color: theme.mutedTextColor }}>
              {customer.fullName} · {customer.email}
            </p>
          </div>

          <button
            type="button"
            onClick={onLogout}
            className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-black/15 px-4 py-2 text-sm font-medium hover:bg-black/5 cursor-pointer"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 py-4 px-4 rounded-xl bg-black/[0.03]">
          <div className="flex items-center gap-2.5">
            {isPaid ? (
              <CheckCircle2 className="w-6 h-6 text-emerald-700 shrink-0" aria-hidden="true" />
            ) : (
              <Clock className="w-6 h-6 text-amber-700 shrink-0" aria-hidden="true" />
            )}
            <div>
              <div className="text-xs" style={{ color: theme.mutedTextColor }}>
                Payment Status
              </div>
              <div
                className={`text-base font-bold ${isPaid ? 'text-emerald-700' : 'text-amber-700'}`}
              >
                {isPaid ? 'Paid & Verified' : 'Pending Payment'}
              </div>
            </div>
          </div>

          <div className="text-left sm:text-right">
            <div className="text-xs" style={{ color: theme.mutedTextColor }}>
              {isPaid ? 'Amount Paid' : 'Activation Fee Due'}
            </div>
            <div className="text-xl font-bold tabular-nums">
              {formatGhs(isPaid ? customer.amountPaid : activationFeeGhs)}
            </div>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            {error}
          </div>
        )}

        <dl className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div>
            <dt className="text-xs" style={{ color: theme.mutedTextColor }}>
              Phone Number
            </dt>
            <dd className="font-medium tabular-nums mt-0.5">{customer.phone}</dd>
          </div>
          <div>
            <dt className="text-xs" style={{ color: theme.mutedTextColor }}>
              Recommended By
            </dt>
            <dd className="font-medium mt-0.5">{customer.recommendedBy || '—'}</dd>
          </div>
          <div>
            <dt className="text-xs" style={{ color: theme.mutedTextColor }}>
              Payment Reference
            </dt>
            <dd className="font-mono-tabular text-xs sm:text-sm font-medium mt-0.5 break-all">
              {customer.paymentReference || 'Not paid yet'}
            </dd>
          </div>
          <div>
            <dt className="text-xs" style={{ color: theme.mutedTextColor }}>
              Date & Time Paid
            </dt>
            <dd className="font-medium tabular-nums mt-0.5">{formatDateTime(customer.paidAt)}</dd>
          </div>
        </dl>

        <div className="mt-8 pt-5 border-t border-black/10 flex flex-wrap items-center gap-3">
          {isPaid ? (
            <>
              {createAccountLink ? (
                <a
                  href={createAccountLink}
                  className="w-full sm:w-auto min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl px-6 py-3 text-sm font-semibold transition-opacity hover:opacity-95"
                  style={{
                    backgroundColor: theme.buttonColor,
                    color: theme.buttonTextColor,
                  }}
                >
                  <span>Open Create Store Account Link</span>
                  <ExternalLink className="w-4 h-4 shrink-0" aria-hidden="true" />
                </a>
              ) : (
                <p className="text-sm" style={{ color: theme.mutedTextColor }}>
                  Your activation fee is verified. Please contact support for your store onboarding link.
                </p>
              )}
              {onOpenTutorials && (
                <button
                  type="button"
                  onClick={onOpenTutorials}
                  className="w-full sm:w-auto min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl border border-black/15 px-5 py-3 text-sm font-semibold hover:bg-black/5 cursor-pointer"
                >
                  <PlayCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Watch How-To Video Tutorials</span>
                </button>
              )}
            </>
          ) : (
            <button
              type="button"
              disabled={paying}
              onClick={handleCompletePendingPayment}
              className="w-full sm:w-auto min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl px-6 py-3 text-sm font-semibold transition-opacity hover:opacity-95 disabled:opacity-60 cursor-pointer"
              style={{
                backgroundColor: theme.buttonColor,
                color: theme.buttonTextColor,
              }}
            >
              <CreditCard className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>
                {paying
                  ? 'Opening Paystack...'
                  : `Complete Activation Payment (${formatGhs(activationFeeGhs)})`}
              </span>
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
