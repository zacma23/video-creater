import { Check } from 'lucide-react';
import { formatTimestamp, type PaymentRecord, type PlanConfig, type UserProfile } from '../types/studio';

interface PlansCreditsViewProps {
  profile: UserProfile;
  plans: PlanConfig[];
  payments: PaymentRecord[];
}

export function PlansCreditsView({ profile, plans, payments }: PlansCreditsViewProps) {
  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Plans & AI Credits
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Review your active package, remaining monthly credits, and billing history.
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl px-5 py-3 flex items-center gap-6">
          <div>
            <p className="text-xs text-slate-500">Current plan</p>
            <p className="font-display text-lg font-bold text-slate-900 capitalize">{profile.plan}</p>
          </div>
          <div className="h-8 w-px bg-slate-200" />
          <div>
            <p className="text-xs text-slate-500">Remaining credits</p>
            <p className="font-display text-lg font-bold text-blue-800 tabular-nums">{profile.credits.toLocaleString()}</p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
        {plans.map((plan) => {
          const isCurrent = profile.plan === plan.id;
          return (
            <div
              key={plan.id}
              className={`bg-white rounded-xl p-6 flex flex-col justify-between border ${
                isCurrent ? 'border-blue-800' : 'border-slate-200'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-lg font-bold text-slate-900">{plan.name}</h2>
                  {isCurrent && (
                    <span className="text-xs font-semibold text-blue-800">Active</span>
                  )}
                </div>
                <p className="text-xs text-slate-500 mt-1 min-h-[2.25rem]">{plan.tagline}</p>
                <div className="mt-4 mb-5 flex items-baseline gap-1">
                  <span className="font-display text-3xl font-extrabold text-slate-900 tabular-nums">
                    ${plan.monthlyPrice}
                  </span>
                  <span className="text-xs text-slate-500">/ month</span>
                </div>
                <ul className="space-y-2.5 text-sm text-slate-700 border-t border-slate-100 pt-4">
                  <li className="flex items-center gap-2">
                    <Check className="w-4 h-4 text-blue-800 shrink-0" />
                    <span className="tabular-nums">{plan.monthlyCredits.toLocaleString()} credits / month</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="w-4 h-4 text-blue-800 shrink-0" />
                    <span>{plan.exportQuality} exports</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="w-4 h-4 text-blue-800 shrink-0" />
                    <span className="tabular-nums">Max {plan.maxFileSizeMb} MB upload</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="w-4 h-4 text-blue-800 shrink-0" />
                    <span>{plan.watermark ? 'Watermarked preview' : 'No watermark'}</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="w-4 h-4 text-blue-800 shrink-0" />
                    <span>{plan.priorityProcessing ? 'Priority rendering queue' : 'Standard rendering queue'}</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="w-4 h-4 text-blue-800 shrink-0" />
                    <span className="tabular-nums">{plan.teamSeats} team {plan.teamSeats === 1 ? 'seat' : 'seats'}</span>
                  </li>
                </ul>
              </div>
              <p className="mt-5 pt-3 border-t border-slate-100 text-xs text-slate-500">
                {isCurrent
                  ? 'Active on your account.'
                  : 'Contact Zacma billing or your administrator to change tiers.'}
              </p>
            </div>
          );
        })}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="font-display text-base font-semibold text-slate-900">Payment & Credit History</h2>
        </div>
        {payments.length === 0 ? (
          <p className="p-6 text-sm text-slate-500">No invoices recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs font-medium text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-5 py-3">Reference</th>
                  <th className="px-5 py-3">Plan</th>
                  <th className="px-5 py-3 text-right">Amount</th>
                  <th className="px-5 py-3 text-right">Credits</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payments.map((pay) => (
                  <tr key={pay.id}>
                    <td className="px-5 py-3 font-mono text-xs text-slate-900">{pay.reference}</td>
                    <td className="px-5 py-3 capitalize text-slate-700">{pay.plan}</td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums">${pay.amountUsd.toFixed(2)}</td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums">+{pay.creditsGranted}</td>
                    <td className="px-5 py-3 capitalize text-emerald-700 font-medium">{pay.status}</td>
                    <td className="px-5 py-3 text-right text-xs text-slate-500">{formatTimestamp(pay.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
