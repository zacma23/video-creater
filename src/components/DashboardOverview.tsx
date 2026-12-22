import { ArrowRight, Film, Plus, Trash2, Upload } from 'lucide-react';
import {
  formatBytes,
  formatDuration,
  formatTimestamp,
  type ProcessingJob,
  type UserProfile,
  type VideoProject,
} from '../types/studio';

interface DashboardOverviewProps {
  profile: UserProfile;
  projects: VideoProject[];
  jobs: ProcessingJob[];
  loading: boolean;
  onNewUpload: () => void;
  onOpenProject: (project: VideoProject) => void;
  onDeleteProject: (project: VideoProject) => void;
}

function statusLabel(status: VideoProject['status']): { text: string; colorClass: string } {
  switch (status) {
    case 'completed':
      return { text: 'Completed', colorClass: 'text-emerald-700' };
    case 'analyzing':
      return { text: 'Analyzing', colorClass: 'text-blue-800' };
    case 'regenerating':
      return { text: 'Rendering', colorClass: 'text-blue-800' };
    case 'analyzed':
      return { text: 'Analyzed', colorClass: 'text-slate-700' };
    case 'uploaded':
      return { text: 'Uploaded', colorClass: 'text-slate-700' };
    case 'failed':
      return { text: 'Failed', colorClass: 'text-red-700' };
    default:
      return { text: 'Draft', colorClass: 'text-slate-500' };
  }
}

export function DashboardOverview({
  profile,
  projects,
  jobs,
  loading,
  onNewUpload,
  onOpenProject,
  onDeleteProject,
}: DashboardOverviewProps) {
  const uploadedCount = projects.filter((p) => Boolean(p.sourceFileName)).length;
  const completedCount = projects.filter((p) => p.status === 'completed').length;
  const processingCount = projects.filter((p) => p.status === 'analyzing' || p.status === 'regenerating').length;
  const failedCount = projects.filter((p) => p.status === 'failed').length;
  const totalStorage = projects.reduce(
    (sum, p) => sum + (p.sourceFileSize || 0) + (p.outputFileSize || 0),
    0,
  );
  const activeJobs = jobs.filter((j) => j.status === 'queued' || j.status === 'running');

  return (
    <div className="space-y-8">
      {/* Header strip */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Studio Overview
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Upload an authorized video to analyze speech, rewrite your script, and render fresh social exports.
          </p>
        </div>
        <button
          type="button"
          onClick={onNewUpload}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          New Video Project
        </button>
      </div>

      {/* KPI Metrics Strip — single-elevation hairline grid */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 bg-white border border-slate-200 rounded-xl divide-y md:divide-y-0 md:divide-x divide-slate-200">
        {[
          { label: 'Uploaded', value: String(Math.max(uploadedCount, profile.videosUploaded || 0)) },
          { label: 'Generated', value: String(Math.max(completedCount, profile.videosGenerated || 0)) },
          { label: 'Processing', value: String(processingCount) },
          { label: 'Completed', value: String(completedCount) },
          { label: 'Failed', value: String(failedCount), accent: failedCount > 0 ? 'text-red-700' : 'text-slate-900' },
          { label: 'AI Credits', value: profile.credits.toLocaleString(), accent: 'text-blue-800' },
        ].map((kpi) => (
          <div key={kpi.label} className="p-4 sm:p-5">
            <p className="text-xs font-medium text-slate-500">{kpi.label}</p>
            <p className={`font-display text-2xl font-bold mt-1 tabular-nums ${kpi.accent || 'text-slate-900'}`}>
              {kpi.value}
            </p>
          </div>
        ))}
      </div>

      {/* Secondary Storage + Plan Summary Row */}
      <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 bg-white border border-slate-200 rounded-xl text-sm">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-600">
          <span>
            Active plan: <strong className="text-slate-900 capitalize">{profile.plan}</strong>
          </span>
          <span aria-hidden="true" className="text-slate-300">|</span>
          <span>
            Storage used: <strong className="font-mono text-slate-900 tabular-nums">{formatBytes(Math.max(totalStorage, profile.storageUsedBytes || 0))}</strong>
          </span>
          <span aria-hidden="true" className="text-slate-300">|</span>
          <span>
            Compliance workflow: <strong className="text-slate-900">Source Rights Required</strong>
          </span>
        </div>
        <button
          type="button"
          onClick={onNewUpload}
          className="text-sm font-semibold text-blue-800 hover:text-blue-900 inline-flex items-center gap-1 whitespace-nowrap"
        >
          Start uploading
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Active Jobs */}
      {activeJobs.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <h2 className="font-display text-base font-semibold text-slate-900">Active Processing Tasks</h2>
          <div className="divide-y divide-slate-100">
            {activeJobs.map((job) => (
              <div key={job.id} className="py-3 first:pt-0 last:pb-0">
                <div className="flex items-center justify-between text-sm mb-1.5">
                  <span className="font-medium text-slate-800 capitalize">
                    {job.jobType} — {job.stage}
                  </span>
                  <span className="font-mono text-xs text-blue-800 tabular-nums">{job.progress}%</span>
                </div>
                <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-blue-800 transition-all duration-300"
                    style={{ width: `${Math.min(100, Math.max(5, job.progress))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Recent Projects Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-slate-900">Recent Projects</h2>
          <span className="text-xs text-slate-500 tabular-nums">{projects.length} total</span>
        </div>

        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-11 bg-slate-100 rounded-lg animate-pulse" />
            ))}
          </div>
        ) : projects.length === 0 ? (
          <div className="p-12 text-center">
            <Film className="w-8 h-8 text-slate-300 mx-auto mb-3" />
            <h3 className="font-display text-base font-semibold text-slate-900">No video projects yet</h3>
            <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
              Upload your first MP4, MOV, or WebM video to transcribe speech, build a storyboard, and generate an original social-ready export.
            </p>
            <button
              type="button"
              onClick={onNewUpload}
              className="mt-5 inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg transition-colors"
            >
              <Upload className="w-4 h-4" />
              Upload First Video
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs font-medium text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-5 py-3">Project</th>
                  <th className="px-5 py-3">Style / Format</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Compliance</th>
                  <th className="px-5 py-3 text-right">Duration</th>
                  <th className="px-5 py-3 text-right">Updated</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {projects.slice(0, 12).map((p) => {
                  const st = statusLabel(p.status);
                  return (
                    <tr
                      key={p.id}
                      onClick={() => onOpenProject(p)}
                      className="hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      <td className="px-5 py-3.5">
                        <div className="font-semibold text-slate-900 truncate max-w-[260px]">{p.title}</div>
                        <div className="text-xs text-slate-500 truncate max-w-[260px]">
                          {p.sourceFileName || 'No source file uploaded'}
                        </div>
                      </td>
                      <td className="px-5 py-3.5 text-slate-600 whitespace-nowrap">
                        {p.style} · {p.aspectRatio}
                      </td>
                      <td className={`px-5 py-3.5 font-medium whitespace-nowrap ${st.colorClass}`}>
                        {st.text}
                      </td>
                      <td className="px-5 py-3.5 text-slate-600 whitespace-nowrap capitalize">
                        {p.complianceStatus.replace('_', ' ')}
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {formatDuration(p.outputDuration || p.sourceDuration || p.targetDuration)}
                      </td>
                      <td className="px-5 py-3.5 text-right text-xs text-slate-500 whitespace-nowrap">
                        {formatTimestamp(p.updatedAt || p.createdAt)}
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenProject(p)}
                            className="text-xs font-semibold text-blue-800 hover:text-blue-900"
                          >
                            Open
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteProject(p)}
                            aria-label={`Delete ${p.title}`}
                            className="p-1 text-slate-400 hover:text-red-600 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
