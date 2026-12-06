import { CheckCircle2, Eye, EyeOff, Lock, ShieldCheck, UserPlus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { api } from '../lib/api.ts';
import type { CustomerPublicRecord, ThemeConfig } from '../types.ts';

interface CreateAccountPageProps {
  theme: ThemeConfig;
  siteName: string;
  onAccountCreated: (
    token: string,
    customer: CustomerPublicRecord,
    createAccountLink: string,
  ) => void;
  onGoToLogin: () => void;
  onGoToPay: () => void;
}

function getPasswordStrength(password: string): {
  label: string;
  score: number;
  colorClass: string;
} {
  if (!password) {
    return { label: '', score: 0, colorClass: 'bg-neutral-200' };
  }
  let score = 0;
  if (password.length >= 6) score += 1;
  if (password.length >= 10) score += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
  if (/\d/.test(password) || /[^A-Za-z0-9]/.test(password)) score += 1;

  if (score <= 1) return { label: 'Weak (min. 6 characters)', score: 1, colorClass: 'bg-red-500' };
  if (score === 2) return { label: 'Fair', score: 2, colorClass: 'bg-amber-500' };
  if (score === 3) return { label: 'Good', score: 3, colorClass: 'bg-emerald-600' };
  return { label: 'Strong', score: 4, colorClass: 'bg-emerald-700' };
}

export function CreateAccountPage({
  theme,
  siteName,
  onAccountCreated,
  onGoToLogin,
  onGoToPay,
}: CreateAccountPageProps) {
  const [fullName, setFullName] = useState('');
  const [storeName, setStoreName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [recommendedBy, setRecommendedBy] = useState('');
  const [paymentReference, setPaymentReference] = useState('');
  const [alreadyPaidMode, setAlreadyPaidMode] = useState(false);

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const strength = getPasswordStrength(password);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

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
      setError('Please enter a valid Ghana phone number (e.g. 024 123 4567).');
      return;
    }
    if (password.length < 6) {
      setError('Please create a password with at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match. Please confirm your password.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.registerCustomer({
        fullName: fullName.trim(),
        storeName: storeName.trim(),
        email: email.trim(),
        phone: phone.trim(),
        recommendedBy: recommendedBy.trim(),
        password,
        confirmPassword,
        paymentReference: paymentReference.trim() || undefined,
      });
      setPassword('');
      setConfirmPassword('');
      onAccountCreated(res.token, res.customer, res.createAccountLink);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create your account right now.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="max-w-xl mx-auto px-4 sm:px-6 py-10 sm:py-14">
      <div
        className="rounded-2xl border p-6 sm:p-8 shadow-sm space-y-6"
        style={{
          backgroundColor: theme.surfaceColor,
          borderColor: 'rgba(20, 23, 26, 0.1)',
          color: theme.textColor,
        }}
      >
        <div className="space-y-2 border-b border-black/10 pb-5">
          <div
            className="inline-flex items-center gap-2 text-xs font-semibold"
            style={{ color: theme.primaryColor }}
          >
            <UserPlus className="w-4 h-4" aria-hidden="true" />
            <span>{siteName} Client Area</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Create Your Account</h1>
          <p className="text-sm leading-relaxed" style={{ color: theme.mutedTextColor }}>
            Set up your Client Area account to manage your activation payment, download your receipt,
            and unlock step-by-step tutorial videos.
          </p>
        </div>

        {/* Toggle between New Registration and Claiming an Existing Payment */}
        <div className="flex flex-wrap items-center gap-2 p-1 rounded-xl bg-black/[0.04]">
          <button
            type="button"
            onClick={() => setAlreadyPaidMode(false)}
            className="flex-1 min-h-[40px] rounded-lg px-3 py-2 text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
            style={
              !alreadyPaidMode
                ? { backgroundColor: theme.buttonColor, color: theme.buttonTextColor }
                : { color: theme.textColor }
            }
          >
            New Merchant Account
          </button>
          <button
            type="button"
            onClick={() => setAlreadyPaidMode(true)}
            className="flex-1 min-h-[40px] rounded-lg px-3 py-2 text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
            style={
              alreadyPaidMode
                ? { backgroundColor: theme.buttonColor, color: theme.buttonTextColor }
                : { color: theme.textColor }
            }
          >
            I Already Paid
          </button>
        </div>

        {alreadyPaidMode && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs sm:text-sm text-emerald-950 space-y-1">
            <div className="font-semibold flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" aria-hidden="true" />
              <span>Link your completed activation payment</span>
            </div>
            <p className="text-xs leading-relaxed text-emerald-900">
              Enter the same email address and phone number you used during checkout (or your
              Paystack reference) to unlock your Client Area and tutorial videos.
            </p>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="regFullName" className="block text-sm font-medium mb-1.5">
                Full Name <span className="text-red-600">*</span>
              </label>
              <input
                id="regFullName"
                type="text"
                required
                autoComplete="name"
                placeholder="Kwame Mensah"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-black/15 bg-white px-3.5 py-2.5 text-sm text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2"
              />
            </div>

            <div>
              <label htmlFor="regStoreName" className="block text-sm font-medium mb-1.5">
                Store Name <span className="text-red-600">*</span>
              </label>
              <input
                id="regStoreName"
                type="text"
                required
                placeholder="Akwaa Essentials"
                value={storeName}
                onChange={(e) => setStoreName(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-black/15 bg-white px-3.5 py-2.5 text-sm text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="regEmail" className="block text-sm font-medium mb-1.5">
                Email Address <span className="text-red-600">*</span>
              </label>
              <input
                id="regEmail"
                type="email"
                required
                autoComplete="email"
                placeholder="kwame@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-black/15 bg-white px-3.5 py-2.5 text-sm text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2"
              />
            </div>

            <div>
              <label htmlFor="regPhone" className="block text-sm font-medium mb-1.5">
                Phone Number (MoMo / Call) <span className="text-red-600">*</span>
              </label>
              <input
                id="regPhone"
                type="tel"
                required
                autoComplete="tel"
                placeholder="024 123 4567"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-black/15 bg-white px-3.5 py-2.5 text-sm text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2 tabular-nums"
              />
            </div>
          </div>

          {alreadyPaidMode ? (
            <div>
              <label htmlFor="regPayRef" className="block text-sm font-medium mb-1.5">
                Payment Reference{' '}
                <span className="text-xs font-normal" style={{ color: theme.mutedTextColor }}>
                  (Optional if using same phone number)
                </span>
              </label>
              <input
                id="regPayRef"
                type="text"
                placeholder="ACT-..."
                value={paymentReference}
                onChange={(e) => setPaymentReference(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-black/15 bg-white px-3.5 py-2.5 text-sm text-neutral-900 font-mono-tabular placeholder:text-neutral-400 focus:outline-none focus:ring-2"
              />
            </div>
          ) : (
            <div>
              <label htmlFor="regRecommendedBy" className="block text-sm font-medium mb-1.5">
                Who Recommended You?{' '}
                <span className="text-xs font-normal" style={{ color: theme.mutedTextColor }}>
                  (Optional)
                </span>
              </label>
              <input
                id="regRecommendedBy"
                type="text"
                placeholder="Name or partner referral code"
                value={recommendedBy}
                onChange={(e) => setRecommendedBy(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-black/15 bg-white px-3.5 py-2.5 text-sm text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2"
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="regPassword" className="block text-sm font-medium mb-1.5">
                Password <span className="text-red-600">*</span>
              </label>
              <div className="relative">
                <input
                  id="regPassword"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="new-password"
                  placeholder="Min. 6 characters"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-black/15 bg-white pl-3.5 pr-11 py-2.5 text-sm text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2"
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
              {password.length > 0 && (
                <div className="mt-2 space-y-1">
                  <div className="grid grid-cols-4 gap-1 h-1.5">
                    {[1, 2, 3, 4].map((step) => (
                      <div
                        key={step}
                        className={`rounded-full ${
                          step <= strength.score ? strength.colorClass : 'bg-black/10'
                        }`}
                      />
                    ))}
                  </div>
                  <p className="text-xs" style={{ color: theme.mutedTextColor }}>
                    Strength: {strength.label}
                  </p>
                </div>
              )}
            </div>

            <div>
              <label htmlFor="regConfirmPassword" className="block text-sm font-medium mb-1.5">
                Confirm Password <span className="text-red-600">*</span>
              </label>
              <div className="relative">
                <input
                  id="regConfirmPassword"
                  type={showConfirm ? 'text' : 'password'}
                  required
                  autoComplete="new-password"
                  placeholder="Re-enter password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-black/15 bg-white pl-3.5 pr-11 py-2.5 text-sm text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirm((prev) => !prev)}
                  aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
                  className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[40px] min-w-[40px] flex items-center justify-center text-neutral-500 hover:text-neutral-800"
                >
                  {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {confirmPassword.length > 0 && password !== confirmPassword && (
                <p className="mt-1.5 text-xs text-red-700">Passwords do not match yet.</p>
              )}
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm sm:text-base font-semibold transition-opacity hover:opacity-95 disabled:opacity-60 cursor-pointer"
            style={{
              backgroundColor: theme.buttonColor,
              color: theme.buttonTextColor,
            }}
          >
            <UserPlus className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>
              {submitting
                ? 'Creating Account...'
                : alreadyPaidMode
                  ? 'Activate Client Account & Unlock Videos'
                  : 'Create Client Account'}
            </span>
          </button>
        </form>

        <div
          className="pt-4 border-t border-black/10 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm"
          style={{ color: theme.mutedTextColor }}
        >
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 shrink-0" style={{ color: theme.primaryColor }} aria-hidden="true" />
            <span>Encrypted account security</span>
          </span>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={onGoToLogin}
              className="inline-flex items-center gap-1 font-medium underline underline-offset-4 cursor-pointer min-h-[36px]"
              style={{ color: theme.primaryColor }}
            >
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Already have an account? Sign in</span>
            </button>
            <button
              type="button"
              onClick={onGoToPay}
              className="font-medium underline underline-offset-4 cursor-pointer min-h-[36px]"
              style={{ color: theme.primaryColor }}
            >
              Pay Now
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
