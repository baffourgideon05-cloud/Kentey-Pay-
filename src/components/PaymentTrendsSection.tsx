import { useCallback, useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api, formatGhs } from '../lib/api.ts';
import type { AdminTrendsResponse } from '../types.ts';

interface PaymentTrendsSectionProps {
  token: string;
}

const CHANNEL_LABELS: Record<string, string> = {
  mobile_money: 'Mobile Money (MoMo / Telecel / AirtelTigo)',
  card: 'Bank Card',
  bank_transfer: 'Bank Transfer',
  bank: 'Bank',
  ussd: 'USSD',
  paystack: 'Paystack',
};

export function PaymentTrendsSection({ token }: PaymentTrendsSectionProps) {
  const [granularity, setGranularity] = useState<'daily' | 'monthly'>('daily');
  const [range, setRange] = useState<number>(14);
  const [data, setData] = useState<AdminTrendsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadTrends = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.adminTrends(token, granularity, range);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load payment trends.');
    } finally {
      setLoading(false);
    }
  }, [token, granularity, range]);

  useEffect(() => {
    void loadTrends();
  }, [loadTrends]);

  function switchGranularity(next: 'daily' | 'monthly') {
    setGranularity(next);
    setRange(next === 'daily' ? 14 : 6);
  }

  const peakPeriod = data?.series.reduce(
    (best, cur) => (cur.amountCollected > best.amountCollected ? cur : best),
    data.series[0] || { label: '—', amountCollected: 0, paidCount: 0, periodKey: '' },
  );

  return (
    <div className="space-y-6">
      {/* Controls Header */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Payment Collection Trends
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Track daily and monthly activation fee revenue and verified customer signups over time.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => switchGranularity('daily')}
              className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                granularity === 'daily'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Daily
            </button>
            <button
              type="button"
              onClick={() => switchGranularity('monthly')}
              className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                granularity === 'monthly'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Monthly
            </button>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
            {(granularity === 'daily'
              ? [
                  { value: 14, label: '14 Days' },
                  { value: 30, label: '30 Days' },
                ]
              : [
                  { value: 6, label: '6 Months' },
                  { value: 12, label: '12 Months' },
                ]
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setRange(opt.value)}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap ${
                  range === opt.value
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {error}
        </div>
      )}

      {/* Period Summary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500">
            Collected ({granularity === 'daily' ? `Last ${range} Days` : `Last ${range} Months`})
          </div>
          <div className="text-xl sm:text-2xl font-bold tabular-nums text-emerald-800 mt-1.5">
            {loading && !data ? '—' : formatGhs(data?.periodTotalAmount ?? 0)}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500">Verified Payments in Period</div>
          <div className="text-xl sm:text-2xl font-bold tabular-nums text-slate-900 mt-1.5">
            {loading && !data ? '—' : data?.periodPaidCount ?? 0}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500">Average Payment</div>
          <div className="text-xl sm:text-2xl font-bold tabular-nums text-slate-900 mt-1.5">
            {loading && !data ? '—' : formatGhs(data?.averagePayment ?? 0)}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500">
            Peak {granularity === 'daily' ? 'Day' : 'Month'}
          </div>
          <div className="text-base sm:text-lg font-bold tabular-nums text-slate-900 mt-1.5 truncate">
            {loading && !data
              ? '—'
              : peakPeriod && peakPeriod.amountCollected > 0
                ? `${peakPeriod.label} (${formatGhs(peakPeriod.amountCollected)})`
                : 'No payments yet'}
          </div>
        </div>
      </div>

      {/* Revenue Over Time Area Chart */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              {granularity === 'daily' ? 'Daily' : 'Monthly'} Amount Collected (GHS)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Verified Paystack activation fee totals across the selected window
            </p>
          </div>
        </div>

        {loading && !data ? (
          <div className="h-72 rounded-xl bg-slate-100 animate-pulse" />
        ) : (
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={data?.series ?? []}
                margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="ghsAreaFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0F5132" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#0F5132" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                  minTickGap={16}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                  width={72}
                  tickFormatter={(v) => `₵${Number(v).toLocaleString('en-GH')}`}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0F172A',
                    border: 'none',
                    borderRadius: '10px',
                    color: '#F8FAFC',
                    fontSize: '12px',
                  }}
                  formatter={(value) => [formatGhs(Number(value ?? 0)), 'Collected']}
                />
                <Area
                  type="monotone"
                  dataKey="amountCollected"
                  stroke="#0F5132"
                  strokeWidth={2.25}
                  fill="url(#ghsAreaFill)"
                  activeDot={{ r: 5, fill: '#0F5132', stroke: '#FFFFFF', strokeWidth: 2 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Paid Customers Count & Channel Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 p-5 sm:p-6">
          <h3 className="text-sm font-bold text-slate-900">
            {granularity === 'daily' ? 'Daily' : 'Monthly'} Paid Customers
          </h3>
          <p className="text-xs text-slate-500 mt-0.5 mb-4">
            Number of stores activated per {granularity === 'daily' ? 'day' : 'month'}
          </p>

          {loading && !data ? (
            <div className="h-60 rounded-xl bg-slate-100 animate-pulse" />
          ) : (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={data?.series ?? []}
                  margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                    minTickGap={16}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0F172A',
                      border: 'none',
                      borderRadius: '10px',
                      color: '#F8FAFC',
                      fontSize: '12px',
                    }}
                    formatter={(value) => [
                      `${Number(value ?? 0)} store${Number(value ?? 0) === 1 ? '' : 's'}`,
                      'Activated',
                    ]}
                  />
                  <Bar dataKey="paidCount" fill="#D97706" radius={[6, 6, 0, 0]} maxBarSize={36} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 p-5 sm:p-6 flex flex-col">
          <h3 className="text-sm font-bold text-slate-900">Payment Channel Breakdown</h3>
          <p className="text-xs text-slate-500 mt-0.5 mb-4">
            Verified collections by Paystack Ghana channel
          </p>

          {!data || data.channels.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-center py-8 px-4 text-xs text-slate-500">
              Channel breakdown will appear once verified Paystack payments are recorded in this
              period.
            </div>
          ) : (
            <div className="space-y-4">
              {data.channels.map((ch) => {
                const pct =
                  data.periodTotalAmount > 0
                    ? Math.round((ch.amountCollected / data.periodTotalAmount) * 100)
                    : 0;
                return (
                  <div key={ch.channel} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-800 truncate">
                        {CHANNEL_LABELS[ch.channel] || ch.channel}
                      </span>
                      <span className="tabular-nums font-semibold text-slate-900 shrink-0">
                        {formatGhs(ch.amountCollected)} · {ch.paidCount}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-emerald-800"
                        style={{ width: `${Math.max(pct, 4)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
