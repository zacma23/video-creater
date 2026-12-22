import { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Check, RefreshCw, ShieldCheck } from 'lucide-react';
import { apiFetch } from '../lib/api';
import {
  adminCreatePayment,
  adminListAllProjects,
  adminListAuditLogs,
  adminListProviderConfigs,
  adminListUsers,
  adminSaveProviderConfig,
  adminUpdateUserPlanCredits,
  listComplianceReports,
  listPayments,
  listProcessingJobs,
  resolveComplianceReport,
  savePlanConfig,
  writeAuditLog,
} from '../lib/firestoreService';
import {
  formatBytes,
  formatTimestamp,
  type AuditLog,
  type ComplianceReport,
  type PaymentRecord,
  type PlanConfig,
  type PlanTier,
  type ProcessingJob,
  type ProviderConfig,
  type UserProfile,
  type VideoProject,
} from '../types/studio';

type AdminTab = 'analytics' | 'users' | 'plans' | 'providers' | 'compliance' | 'jobs' | 'logs';

interface AdminConsoleProps {
  adminProfile: UserProfile;
  plans: PlanConfig[];
  onPlansUpdated: () => void;
}

interface ServerProviderStatus {
  id: string;
  category: ProviderConfig['category'];
  providerName: string;
  modelLabel: string;
  envVarName: string;
  configured: boolean;
}

export function AdminConsole({ adminProfile, plans, onPlansUpdated }: AdminConsoleProps) {
  const [tab, setTab] = useState<AdminTab>('analytics');
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [projects, setProjects] = useState<VideoProject[]>([]);
  const [jobs, setJobs] = useState<ProcessingJob[]>([]);
  const [reports, setReports] = useState<ComplianceReport[]>([]);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [savedProviders, setSavedProviders] = useState<ProviderConfig[]>([]);
  const [serverProviders, setServerProviders] = useState<ServerProviderStatus[]>([]);
  const [draftPlans, setDraftPlans] = useState<PlanConfig[]>(plans);

  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const notify = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 3500);
  };

  const loadAll = async () => {
    setLoading(true);
    setError(null);
    try {
      const [u, pr, j, r, l, py, pc, sp] = await Promise.all([
        adminListUsers(),
        adminListAllProjects(),
        listProcessingJobs(adminProfile.uid, true),
        listComplianceReports(adminProfile.uid, true),
        adminListAuditLogs(),
        listPayments(adminProfile.uid, true),
        adminListProviderConfigs(),
        apiFetch<{ providers: ServerProviderStatus[] }>('/api/system/providers').catch(() => ({ providers: [] })),
      ]);
      setUsers(u);
      setProjects(pr);
      setJobs(j);
      setReports(r);
      setLogs(l);
      setPayments(py);
      setSavedProviders(pc);
      setServerProviders(sp.providers);
      setDraftPlans(plans);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load admin records.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  useEffect(() => {
    setDraftPlans(plans);
  }, [plans]);

  const totalStorage = projects.reduce((acc, p) => acc + (p.sourceFileSize || 0) + (p.outputFileSize || 0), 0);
  const failedJobs = jobs.filter((j) => j.status === 'failed');
  const chartData = [
    { label: 'Drafts', count: projects.filter((p) => p.status === 'draft' || p.status === 'uploaded').length },
    { label: 'Analyzed', count: projects.filter((p) => p.status === 'analyzed').length },
    { label: 'Running', count: projects.filter((p) => p.status === 'analyzing' || p.status === 'regenerating').length },
    { label: 'Completed', count: projects.filter((p) => p.status === 'completed').length },
    { label: 'Failed', count: projects.filter((p) => p.status === 'failed').length },
  ];

  const handleSaveUser = async (user: UserProfile, nextPlan: PlanTier, nextCredits: number, nextRole: UserProfile['role']) => {
    try {
      await adminUpdateUserPlanCredits(user.uid, nextPlan, nextCredits, nextRole);
      if (nextPlan !== user.plan) {
        const planObj = draftPlans.find((p) => p.id === nextPlan);
        await adminCreatePayment(
          user.uid,
          nextPlan,
          planObj?.monthlyPrice || 0,
          Math.max(0, nextCredits - user.credits),
          `ADMIN-${Date.now()}`,
        );
      }
      await writeAuditLog(adminProfile.uid, adminProfile.email, 'admin.user_updated', user.email, 'info');
      notify(`Updated ${user.displayName}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update user.');
    }
  };

  const handleSavePlan = async (plan: PlanConfig) => {
    try {
      await savePlanConfig(plan);
      await writeAuditLog(adminProfile.uid, adminProfile.email, 'admin.plan_updated', plan.id, 'info');
      onPlansUpdated();
      notify(`Saved ${plan.name} plan settings.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save plan.');
    }
  };

  const handleToggleProvider = async (sp: ServerProviderStatus) => {
    try {
      const existing = savedProviders.find((p) => p.id === sp.id);
      const nextEnabled = existing ? !existing.enabled : !sp.configured;
      await adminSaveProviderConfig({
        id: sp.id,
        category: sp.category,
        providerName: sp.providerName,
        modelLabel: sp.modelLabel,
        enabled: nextEnabled,
        envVarName: sp.envVarName,
      });
      await writeAuditLog(adminProfile.uid, adminProfile.email, 'admin.provider_toggled', sp.id, 'info');
      notify(`${sp.providerName} ${nextEnabled ? 'enabled' : 'disabled'}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update provider setting.');
    }
  };

  const handleResolveReport = async (report: ComplianceReport) => {
    try {
      await resolveComplianceReport(report.id, 'resolved', 'Reviewed by Zacma administrator.');
      await writeAuditLog(adminProfile.uid, adminProfile.email, 'admin.compliance_resolved', report.id, 'info');
      notify('Compliance report marked resolved.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to resolve report.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-800 mb-1">
            <ShieldCheck className="w-4 h-4" />
            Administrator Workspace
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Admin Console
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Manage users, credit allocations, subscription tiers, provider routing, processing jobs, compliance reviews, and audit logs.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadAll()}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg shrink-0"
        >
          <RefreshCw className="w-4 h-4" />
          Refresh
        </button>
      </div>

      {notice && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800 flex items-center gap-2">
          <Check className="w-4 h-4" />
          {notice}
        </div>
      )}
      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">{error}</div>
      )}

      {/* Segmented Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto w-fit max-w-full">
        {(
          [
            { id: 'analytics', label: 'Analytics' },
            { id: 'users', label: 'Users & Credits' },
            { id: 'plans', label: 'Plans' },
            { id: 'providers', label: 'AI Providers' },
            { id: 'compliance', label: 'Compliance' },
            { id: 'jobs', label: 'Jobs' },
            { id: 'logs', label: 'Audit Logs' },
          ] as Array<{ id: AdminTab; label: string }>
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-3">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-10 bg-slate-100 rounded-lg animate-pulse" />
          ))}
        </div>
      ) : (
        <>
          {tab === 'analytics' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-5 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
                {[
                  { label: 'Users', value: String(users.length) },
                  { label: 'Projects', value: String(projects.length) },
                  { label: 'Storage', value: formatBytes(totalStorage) },
                  { label: 'Open Reports', value: String(reports.filter((r) => r.status !== 'resolved').length) },
                  { label: 'Failed Jobs', value: String(failedJobs.length) },
                ].map((m) => (
                  <div key={m.label} className="p-5">
                    <p className="text-xs font-medium text-slate-500">{m.label}</p>
                    <p className="font-display text-2xl font-bold text-slate-900 mt-1 tabular-nums">{m.value}</p>
                  </div>
                ))}
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <h2 className="font-display text-base font-semibold text-slate-900 mb-4">
                  Video Project Pipeline Distribution
                </h2>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#475569' }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#475569' }} />
                      <Tooltip />
                      <Bar dataKey="count" fill="#1E40AF" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200">
                  <h2 className="font-display text-base font-semibold text-slate-900">Recent Payment Ledger</h2>
                </div>
                {payments.length === 0 ? (
                  <p className="p-5 text-sm text-slate-500">No payment records recorded yet.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left">
                      <thead className="bg-slate-50 text-xs font-medium text-slate-500 border-b border-slate-200">
                        <tr>
                          <th className="px-5 py-3">Reference</th>
                          <th className="px-5 py-3">Plan</th>
                          <th className="px-5 py-3 text-right">Amount</th>
                          <th className="px-5 py-3 text-right">Credits</th>
                          <th className="px-5 py-3 text-right">Date</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {payments.map((pay) => (
                          <tr key={pay.id}>
                            <td className="px-5 py-3 font-mono text-xs">{pay.reference}</td>
                            <td className="px-5 py-3 capitalize">{pay.plan}</td>
                            <td className="px-5 py-3 text-right font-mono tabular-nums">${pay.amountUsd.toFixed(2)}</td>
                            <td className="px-5 py-3 text-right font-mono tabular-nums">+{pay.creditsGranted}</td>
                            <td className="px-5 py-3 text-right text-xs text-slate-500">{formatTimestamp(pay.createdAt)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'users' && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 text-xs font-medium text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="px-5 py-3">User</th>
                      <th className="px-5 py-3">Role</th>
                      <th className="px-5 py-3">Plan</th>
                      <th className="px-5 py-3 text-right">Credits</th>
                      <th className="px-5 py-3 text-right">Storage</th>
                      <th className="px-5 py-3 text-right">Quick Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {users.map((u) => (
                      <tr key={u.uid}>
                        <td className="px-5 py-3.5">
                          <p className="font-semibold text-slate-900">{u.displayName}</p>
                          <p className="text-xs text-slate-500">{u.email}</p>
                        </td>
                        <td className="px-5 py-3.5 capitalize">{u.role}</td>
                        <td className="px-5 py-3.5">
                          <select
                            defaultValue={u.plan}
                            onChange={(e) => void handleSaveUser(u, e.target.value as PlanTier, u.credits, u.role)}
                            className="px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                          >
                            <option value="free">Free</option>
                            <option value="starter">Starter</option>
                            <option value="pro">Pro</option>
                            <option value="business">Business</option>
                          </select>
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono tabular-nums">{u.credits.toLocaleString()}</td>
                        <td className="px-5 py-3.5 text-right font-mono text-xs text-slate-600 tabular-nums">
                          {formatBytes(u.storageUsedBytes)}
                        </td>
                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => void handleSaveUser(u, u.plan, u.credits + 50, u.role)}
                            className="text-xs font-semibold text-blue-800 hover:text-blue-900"
                          >
                            +50 credits
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'plans' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {draftPlans.map((plan, idx) => (
                <div key={plan.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-base font-bold text-slate-900">{plan.name}</h3>
                    <button
                      type="button"
                      onClick={() => void handleSavePlan(plan)}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg"
                    >
                      Save
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <label className="space-y-1">
                      <span className="text-slate-500">Monthly Price (USD)</span>
                      <input
                        type="number"
                        min={0}
                        value={plan.monthlyPrice}
                        onChange={(e) => {
                          const copy = [...draftPlans];
                          copy[idx] = { ...plan, monthlyPrice: Number(e.target.value) || 0 };
                          setDraftPlans(copy);
                        }}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono tabular-nums"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-500">Monthly Credits</span>
                      <input
                        type="number"
                        min={0}
                        value={plan.monthlyCredits}
                        onChange={(e) => {
                          const copy = [...draftPlans];
                          copy[idx] = { ...plan, monthlyCredits: Number(e.target.value) || 0 };
                          setDraftPlans(copy);
                        }}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono tabular-nums"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-500">Max File Size (MB)</span>
                      <input
                        type="number"
                        min={10}
                        max={10240}
                        value={plan.maxFileSizeMb}
                        onChange={(e) => {
                          const copy = [...draftPlans];
                          copy[idx] = { ...plan, maxFileSizeMb: Number(e.target.value) || 50 };
                          setDraftPlans(copy);
                        }}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono tabular-nums"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-500">Team Seats</span>
                      <input
                        type="number"
                        min={1}
                        value={plan.teamSeats}
                        onChange={(e) => {
                          const copy = [...draftPlans];
                          copy[idx] = { ...plan, teamSeats: Math.max(1, Number(e.target.value) || 1) };
                          setDraftPlans(copy);
                        }}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono tabular-nums"
                      />
                    </label>
                  </div>
                  <div className="flex items-center gap-5 pt-2 text-xs text-slate-700">
                    <label className="inline-flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={plan.watermark}
                        onChange={(e) => {
                          const copy = [...draftPlans];
                          copy[idx] = { ...plan, watermark: e.target.checked };
                          setDraftPlans(copy);
                        }}
                      />
                      Watermarked preview
                    </label>
                    <label className="inline-flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={plan.priorityProcessing}
                        onChange={(e) => {
                          const copy = [...draftPlans];
                          copy[idx] = { ...plan, priorityProcessing: e.target.checked };
                          setDraftPlans(copy);
                        }}
                      />
                      Priority queue
                    </label>
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === 'providers' && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200">
                <h2 className="font-display text-base font-semibold text-slate-900">Modular AI & Rendering Providers</h2>
                <p className="text-xs text-slate-500 mt-1">
                  Provider credentials are configured strictly via server-side environment secrets and never exposed to the browser.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 text-xs font-medium text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="px-5 py-3">Provider</th>
                      <th className="px-5 py-3">Category</th>
                      <th className="px-5 py-3">Model / Engine</th>
                      <th className="px-5 py-3">Environment Variable</th>
                      <th className="px-5 py-3">Availability</th>
                      <th className="px-5 py-3 text-right">Routing</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {serverProviders.map((sp) => {
                      const saved = savedProviders.find((p) => p.id === sp.id);
                      const enabled = saved ? saved.enabled : sp.configured;
                      return (
                        <tr key={sp.id}>
                          <td className="px-5 py-3.5 font-semibold text-slate-900">{sp.providerName}</td>
                          <td className="px-5 py-3.5 capitalize text-slate-600">{sp.category.replace('_', ' ')}</td>
                          <td className="px-5 py-3.5 font-mono text-xs text-slate-700">{sp.modelLabel}</td>
                          <td className="px-5 py-3.5 font-mono text-xs text-slate-500">{sp.envVarName}</td>
                          <td className={`px-5 py-3.5 text-xs font-semibold ${sp.configured ? 'text-emerald-700' : 'text-amber-700'}`}>
                            {sp.configured ? 'Connected' : 'Env Not Set'}
                          </td>
                          <td className="px-5 py-3.5 text-right">
                            <button
                              type="button"
                              onClick={() => void handleToggleProvider(sp)}
                              className="text-xs font-semibold text-blue-800 hover:text-blue-900"
                            >
                              {enabled ? 'Enabled' : 'Disabled'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'compliance' && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              {reports.length === 0 ? (
                <p className="p-6 text-sm text-slate-500">No compliance reports submitted.</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {reports.map((r) => (
                    <div key={r.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-semibold text-slate-900 capitalize">
                          {r.category.replace('_', ' ')} · {r.severity} priority · {r.status}
                        </p>
                        <p className="text-sm text-slate-600 mt-1">{r.notes}</p>
                        <p className="text-xs text-slate-400 font-mono mt-1">Project: {r.projectId}</p>
                      </div>
                      {r.status !== 'resolved' && (
                        <button
                          type="button"
                          onClick={() => void handleResolveReport(r)}
                          className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg shrink-0"
                        >
                          Mark Resolved
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'jobs' && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              {jobs.length === 0 ? (
                <p className="p-6 text-sm text-slate-500">No processing jobs recorded yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-slate-50 text-xs font-medium text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="px-5 py-3">Job</th>
                        <th className="px-5 py-3">Type</th>
                        <th className="px-5 py-3">Stage</th>
                        <th className="px-5 py-3">Status</th>
                        <th className="px-5 py-3 text-right">Progress</th>
                        <th className="px-5 py-3 text-right">Updated</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {jobs.map((j) => (
                        <tr key={j.id}>
                          <td className="px-5 py-3 font-mono text-xs text-slate-700">{j.id}</td>
                          <td className="px-5 py-3 capitalize">{j.jobType}</td>
                          <td className="px-5 py-3 text-slate-600">{j.errorMessage || j.stage}</td>
                          <td className={`px-5 py-3 capitalize font-medium ${j.status === 'failed' ? 'text-red-700' : j.status === 'completed' ? 'text-emerald-700' : 'text-blue-800'}`}>
                            {j.status}
                          </td>
                          <td className="px-5 py-3 text-right font-mono text-xs tabular-nums">{j.progress}%</td>
                          <td className="px-5 py-3 text-right text-xs text-slate-500">{formatTimestamp(j.updatedAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {tab === 'logs' && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              {logs.length === 0 ? (
                <p className="p-6 text-sm text-slate-500">No audit entries recorded yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-slate-50 text-xs font-medium text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="px-5 py-3">Action</th>
                        <th className="px-5 py-3">Actor</th>
                        <th className="px-5 py-3">Target</th>
                        <th className="px-5 py-3">Level</th>
                        <th className="px-5 py-3 text-right">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {logs.map((l) => (
                        <tr key={l.id}>
                          <td className="px-5 py-3 font-mono text-xs text-slate-900">{l.action}</td>
                          <td className="px-5 py-3 text-slate-600">{l.actorEmail}</td>
                          <td className="px-5 py-3 font-mono text-xs text-slate-500">{l.target}</td>
                          <td className={`px-5 py-3 capitalize text-xs font-semibold ${l.level === 'error' ? 'text-red-700' : l.level === 'warning' ? 'text-amber-700' : 'text-slate-600'}`}>
                            {l.level}
                          </td>
                          <td className="px-5 py-3 text-right text-xs text-slate-500">{formatTimestamp(l.createdAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
