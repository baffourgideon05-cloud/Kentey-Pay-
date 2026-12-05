import { CheckCircle2, ExternalLink, PlayCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatDateTime, formatGhs } from '../lib/api.ts';
import type { CustomerPublicRecord, ThemeConfig } from '../types.ts';

interface PaymentSuccessViewProps {
  customer: CustomerPublicRecord;
  createAccountLink: string;
  theme: ThemeConfig;
  onOpenPortal: () => void;
  onOpenTutorials?: () => void;
}

export function PaymentSuccessView({
  customer,
  createAccountLink,
  theme,
  onOpenPortal,
  onOpenTutorials,
}: PaymentSuccessViewProps) {
  const [secondsLeft, setSecondsLeft] = useState(4);

  useEffect(() => {
    if (!createAccountLink) return;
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
  }, [createAccountLink]);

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

        {createAccountLink ? (
          <div className="mt-6 space-y-3">
            <p className="text-sm" style={{ color: theme.mutedTextColor }}>
              Redirecting you automatically to create your store account in{' '}
              <span className="font-bold tabular-nums" style={{ color: theme.textColor }}>
                {secondsLeft}s
              </span>
              ...
            </p>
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
                onClick={onOpenPortal}
                className="min-h-[48px] rounded-xl border border-black/15 px-5 py-3 text-sm font-medium hover:bg-black/5 cursor-pointer"
              >
                View My Receipt
              </button>
            </div>
            {onOpenTutorials && (
              <button
                type="button"
                onClick={onOpenTutorials}
                className="min-h-[42px] inline-flex items-center gap-2 text-sm font-semibold underline underline-offset-4 cursor-pointer pt-1"
                style={{ color: theme.primaryColor }}
              >
                <PlayCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Watch Tutorial Videos: How to Use the Site</span>
              </button>
            )}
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
              View Payment Receipt
            </button>
            {onOpenTutorials && (
              <button
                type="button"
                onClick={onOpenTutorials}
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
