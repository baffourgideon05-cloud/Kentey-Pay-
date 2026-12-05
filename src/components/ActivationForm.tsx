import { ArrowRight, Eye, EyeOff, Lock, ShieldCheck, Smartphone } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { api, formatGhs, type PaymentVerifyResponse } from '../lib/api.ts';
import type { ContentConfig, ThemeConfig } from '../types.ts';

interface ActivationFormProps {
  activationFeeGhs: number;
  paystackConfigured: boolean;
  siteLoaded: boolean;
  content: ContentConfig;
  theme: ThemeConfig;
  onPaymentVerified: (result: PaymentVerifyResponse) => void;
  onGoToLogin: () => void;
}

export function ActivationForm({
  activationFeeGhs,
  paystackConfigured,
  siteLoaded,
  content,
  theme,
  onPaymentVerified,
  onGoToLogin,
}: ActivationFormProps) {
  const [fullName, setFullName] = useState('');
  const [storeName, setStoreName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [recommendedBy, setRecommendedBy] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [verifyingRef, setVerifyingRef] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fallbackCheckoutUrl, setFallbackCheckoutUrl] = useState<string | null>(null);

  async function verifyReference(reference: string) {
    setVerifyingRef(reference);
    setError(null);
    try {
      const result = await api.verifyPayment(reference);
      onPaymentVerified(result);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not verify your Paystack payment yet. Please try again.',
      );
    } finally {
      setVerifyingRef(null);
      setSubmitting(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setFallbackCheckoutUrl(null);

    if (fullName.trim().length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (storeName.trim().length < 2) {
      setError('Please enter your store name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Please enter a valid email address.');
      return;
    }
    if (phone.replace(/\D/g, '').length < 9) {
      setError('Please enter a valid Ghana phone number (e.g. 024 000 0000).');
      return;
    }
    if (password.length < 6) {
      setError('Please create a password with at least 6 characters.');
      return;
    }

    setSubmitting(true);
    try {
      const init = await api.initializePayment({
        fullName: fullName.trim(),
        storeName: storeName.trim(),
        email: email.trim(),
        phone: phone.trim(),
        recommendedBy: recommendedBy.trim(),
        password,
      });

      if (init.authorizationUrl) {
        setFallbackCheckoutUrl(init.authorizationUrl);
      }

      const { default: PaystackPop } = await import('@paystack/inline-js');
      const popup = new PaystackPop();
      popup.resumeTransaction(init.accessCode, {
        onSuccess: (transaction: { reference?: string }) => {
          const ref = transaction?.reference || init.reference;
          void verifyReference(ref);
        },
        onCancel: () => {
          setSubmitting(false);
          setError('Payment window was closed before completion. You can click Continue to try again.');
        },
        onError: (err: { message?: string }) => {
          setSubmitting(false);
          setError(err?.message || 'Paystack checkout encountered an error. Please try again.');
        },
      });
    } catch (err) {
      setSubmitting(false);
      setError(err instanceof Error ? err.message : 'Unable to start payment.');
    }
  }

  return (
    <div
      className="rounded-2xl border p-6 sm:p-8 shadow-sm"
      style={{
        backgroundColor: theme.surfaceColor,
        borderColor: 'rgba(20, 23, 26, 0.1)',
        color: theme.textColor,
      }}
    >
      <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-black/10">
        <div className="min-w-0">
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight">{content.formTitle}</h2>
          <p className="mt-1.5 text-sm leading-relaxed" style={{ color: theme.mutedTextColor }}>
            {content.formSubtitle}
          </p>
        </div>
        <div className="text-left sm:text-right shrink-0">
          <div className="text-xs font-medium" style={{ color: theme.mutedTextColor }}>
            Activation Fee
          </div>
          <div
            className="text-2xl font-bold tabular-nums tracking-tight mt-0.5"
            style={{ color: theme.primaryColor }}
          >
            {formatGhs(activationFeeGhs)}
          </div>
        </div>
      </div>

      {siteLoaded && !paystackConfigured && (
        <div className="mt-5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Online payments are temporarily unavailable while checkout setup is being completed.
          Please try again shortly or contact support.
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {error}
        </div>
      )}

      {verifyingRef && (
        <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          Verifying payment <span className="font-mono-tabular font-semibold">{verifyingRef}</span>{' '}
          with Paystack. Please wait...
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="fullName" className="block text-sm font-medium mb-1.5">
              Full Name <span className="text-red-600">*</span>
            </label>
            <input
              id="fullName"
              name="fullName"
              type="text"
              required
              autoComplete="name"
              placeholder="Kwame Mensah"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-black/15 bg-white px-3.5 py-2.5 text-sm text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-offset-1"
            />
          </div>

          <div>
            <label htmlFor="storeName" className="block text-sm font-medium mb-1.5">
              Store Name <span className="text-red-600">*</span>
            </label>
            <input
              id="storeName"
              name="storeName"
              type="text"
              required
              placeholder="Akwaa Essentials"
              value={storeName}
              onChange={(e) => setStoreName(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-black/15 bg-white px-3.5 py-2.5 text-sm text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-offset-1"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="email" className="block text-sm font-medium mb-1.5">
              Email Address <span className="text-red-600">*</span>
            </label>
            <input
              id="email"
              name="email"
              type="email"
              required
              autoComplete="email"
              placeholder="kwame@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-black/15 bg-white px-3.5 py-2.5 text-sm text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-offset-1"
            />
          </div>

          <div>
            <label htmlFor="phone" className="block text-sm font-medium mb-1.5">
              Phone Number (MoMo / Call) <span className="text-red-600">*</span>
            </label>
            <input
              id="phone"
              name="phone"
              type="tel"
              required
              autoComplete="tel"
              placeholder="024 123 4567"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-black/15 bg-white px-3.5 py-2.5 text-sm text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-offset-1 tabular-nums"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="recommendedBy" className="block text-sm font-medium mb-1.5">
              Who Recommended You?{' '}
              <span className="text-xs font-normal" style={{ color: theme.mutedTextColor }}>
                (Optional)
              </span>
            </label>
            <input
              id="recommendedBy"
              name="recommendedBy"
              type="text"
              placeholder="Name or partner code"
              value={recommendedBy}
              onChange={(e) => setRecommendedBy(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-black/15 bg-white px-3.5 py-2.5 text-sm text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-offset-1"
            />
          </div>

          <div>
            <label htmlFor="password" className="block text-sm font-medium mb-1.5">
              Create Password <span className="text-red-600">*</span>
            </label>
            <div className="relative">
              <input
                id="password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="new-password"
                placeholder="Min. 6 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-black/15 bg-white pl-3.5 pr-11 py-2.5 text-sm text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-offset-1"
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
        </div>

        <button
          type="submit"
          disabled={submitting || Boolean(verifyingRef)}
          className="w-full min-h-[48px] rounded-xl px-5 py-3 text-sm sm:text-base font-semibold flex items-center justify-center gap-2 transition-opacity hover:opacity-95 disabled:opacity-60 cursor-pointer"
          style={{
            backgroundColor: theme.buttonColor,
            color: theme.buttonTextColor,
          }}
        >
          <span>
            {verifyingRef
              ? 'Verifying Payment...'
              : submitting
                ? 'Opening Paystack...'
                : `Continue to Pay ${formatGhs(activationFeeGhs)}`}
          </span>
          <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
        </button>

        {fallbackCheckoutUrl && (
          <div className="text-center pt-1">
            <a
              href={fallbackCheckoutUrl}
              className="text-xs font-medium underline underline-offset-4"
              style={{ color: theme.primaryColor }}
            >
              Popup blocked? Open Paystack hosted checkout page
            </a>
          </div>
        )}
      </form>

      <div className="mt-5 pt-4 border-t border-black/10 space-y-2.5 text-xs" style={{ color: theme.mutedTextColor }}>
        <div className="flex items-start gap-2">
          <Smartphone className="w-4 h-4 shrink-0 mt-0.5" style={{ color: theme.primaryColor }} aria-hidden="true" />
          <span>{content.paymentMethodsNote}</span>
        </div>
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <span className="flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 shrink-0" style={{ color: theme.primaryColor }} aria-hidden="true" />
            <span>Verified directly via Paystack Ghana</span>
          </span>
          <button
            type="button"
            onClick={onGoToLogin}
            className="inline-flex items-center gap-1 font-medium underline underline-offset-4 hover:opacity-80 cursor-pointer min-h-[36px]"
            style={{ color: theme.primaryColor }}
          >
            <Lock className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Already paid? Login here</span>
          </button>
        </div>
      </div>
    </div>
  );
}
