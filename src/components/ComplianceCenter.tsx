import { useState } from 'react';
import { CheckCircle2, ShieldAlert, ShieldCheck } from 'lucide-react';
import { createComplianceReport } from '../lib/firestoreService';
import { formatTimestamp, type ComplianceReport, type UserProfile, type VideoProject } from '../types/studio';

interface ComplianceCenterProps {
  profile: UserProfile;
  projects: VideoProject[];
  reports: ComplianceReport[];
  onRefresh: () => void;
}

export function ComplianceCenter({ profile, projects, reports, onRefresh }: ComplianceCenterProps) {
  const [projectId, setProjectId] = useState(projects[0]?.id || '');
  const [category, setCategory] = useState<ComplianceReport['category']>('music');
  const [severity, setSeverity] = useState<ComplianceReport['severity']>('medium');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectId || !notes.trim()) return;
    setSaving(true);
    try {
      await createComplianceReport(profile.uid, {
        projectId,
        category,
        severity,
        status: 'open',
        notes: notes.trim(),
      });
      setNotes('');
      setSavedMsg('Compliance report logged for review.');
      setTimeout(() => setSavedMsg(null), 3500);
      onRefresh();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
          Copyright & Compliance Center
        </h1>
        <p className="text-sm text-slate-600 mt-1 max-w-3xl">
          Review flagged third-party music or visual assets, track source authorization, and log content reports. Zacma never applies copyright-evasion tricks and never guarantees outputs are automatically copyright-free.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-900">Compliance Flags & Reports</h2>
            <span className="text-xs text-slate-500 tabular-nums">{reports.length} records</span>
          </div>
          {reports.length === 0 ? (
            <div className="p-12 text-center">
              <ShieldCheck className="w-8 h-8 text-emerald-600 mx-auto mb-3" />
              <p className="font-display text-base font-semibold text-slate-900">No open compliance reports</p>
              <p className="text-sm text-slate-500 mt-1">Flags discovered during AI video analysis appear here automatically.</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {reports.map((r) => {
                const proj = projects.find((p) => p.id === r.projectId);
                return (
                  <div key={r.id} className="p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-slate-900">
                        {proj?.title || r.projectId} ·{' '}
                        <span className="capitalize text-blue-800">{r.category.replace('_', ' ')}</span>
                      </p>
                      <p className="text-sm text-slate-600">{r.notes}</p>
                      {r.resolution && (
                        <p className="text-xs text-emerald-700 pt-1">Resolution: {r.resolution}</p>
                      )}
                    </div>
                    <div className="text-xs sm:text-right shrink-0 space-y-1">
                      <p className={r.status === 'resolved' ? 'text-emerald-700 font-semibold capitalize' : r.severity === 'high' ? 'text-red-700 font-semibold capitalize' : 'text-amber-700 font-semibold capitalize'}>
                        {r.status} · {r.severity}
                      </p>
                      <p className="text-slate-500">{formatTimestamp(r.createdAt)}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <form onSubmit={handleSubmit} className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2 text-slate-900">
            <ShieldAlert className="w-4 h-4 text-red-700" />
            <h2 className="font-display text-base font-semibold">Log Compliance Report</h2>
          </div>

          {savedMsg && (
            <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {savedMsg}
            </div>
          )}

          <div>
            <label className="text-xs font-medium text-slate-700 block mb-1">Project</label>
            <select
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              required
            >
              <option value="">Select a project...</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>{p.title}</option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-slate-700 block mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ComplianceReport['category'])}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="music">Music</option>
                <option value="visual">Visual Asset</option>
                <option value="voice_rights">Voice Rights</option>
                <option value="source_ownership">Source Rights</option>
                <option value="content_report">Content Report</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700 block mb-1">Severity</label>
              <select
                value={severity}
                onChange={(e) => setSeverity(e.target.value as ComplianceReport['severity'])}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
            </div>
          </div>

          <div>
            <label className="text-xs font-medium text-slate-700 block mb-1">Details</label>
            <textarea
              rows={4}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Describe the asset, timestamp, or licensing question..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg resize-none"
              required
            />
          </div>

          <button
            type="submit"
            disabled={saving || !projectId || !notes.trim()}
            className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg disabled:opacity-50"
          >
            {saving ? 'Submitting...' : 'Submit Report'}
          </button>
        </form>
      </div>
    </div>
  );
}
