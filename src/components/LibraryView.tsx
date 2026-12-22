import { useMemo, useState } from 'react';
import { Download, Film, Search, Trash2 } from 'lucide-react';
import {
  formatBytes,
  formatDuration,
  formatTimestamp,
  type DownloadLog,
  type VideoProject,
} from '../types/studio';

interface LibraryViewProps {
  projects: VideoProject[];
  downloads: DownloadLog[];
  onOpenProject: (project: VideoProject) => void;
  onDeleteProject: (project: VideoProject) => void;
  onNewUpload: () => void;
}

type FilterMode = 'all' | 'originals' | 'completed' | 'drafts' | 'failed' | 'downloads';

export function LibraryView({
  projects,
  downloads,
  onOpenProject,
  onDeleteProject,
  onNewUpload,
}: LibraryViewProps) {
  const [filter, setFilter] = useState<FilterMode>('all');
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects.filter((p) => {
      if (q && !p.title.toLowerCase().includes(q) && !(p.sourceFileName || '').toLowerCase().includes(q)) {
        return false;
      }
      if (filter === 'originals') return Boolean(p.sourceFileName);
      if (filter === 'completed') return p.status === 'completed';
      if (filter === 'drafts') return p.status === 'draft' || p.status === 'uploaded' || p.status === 'analyzed';
      if (filter === 'failed') return p.status === 'failed';
      return true;
    });
  }, [projects, filter, search]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Video Library
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Browse original uploads, drafts, regenerated exports, and your download history.
          </p>
        </div>
        <button
          type="button"
          onClick={onNewUpload}
          className="px-4 py-2.5 text-sm font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg whitespace-nowrap shrink-0"
        >
          Upload Video
        </button>
      </div>

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto w-fit max-w-full">
          {(
            [
              { id: 'all', label: 'All Projects' },
              { id: 'originals', label: 'Originals' },
              { id: 'completed', label: 'Completed' },
              { id: 'drafts', label: 'Drafts' },
              { id: 'failed', label: 'Failed' },
              { id: 'downloads', label: 'Downloads' },
            ] as Array<{ id: FilterMode; label: string }>
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                filter === f.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {filter !== 'downloads' && (
          <div className="relative w-full md:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search projects..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800"
            />
          </div>
        )}
      </div>

      {filter === 'downloads' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {downloads.length === 0 ? (
            <div className="p-12 text-center">
              <Download className="w-8 h-8 text-slate-300 mx-auto mb-3" />
              <p className="font-display text-base font-semibold text-slate-900">No downloads yet</p>
              <p className="text-sm text-slate-500 mt-1">Exported videos, SRT subtitles, and thumbnails will appear here.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 text-xs font-medium text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-5 py-3">File Name</th>
                    <th className="px-5 py-3">Project</th>
                    <th className="px-5 py-3">Preset</th>
                    <th className="px-5 py-3 text-right">Downloaded</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {downloads.map((d) => (
                    <tr key={d.id}>
                      <td className="px-5 py-3 font-mono text-xs text-slate-900">{d.fileName}</td>
                      <td className="px-5 py-3 text-slate-700">{d.projectTitle}</td>
                      <td className="px-5 py-3 text-slate-600 capitalize">{d.assetFormat.replace('_', ' ')}</td>
                      <td className="px-5 py-3 text-right text-xs text-slate-500">{formatTimestamp(d.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <Film className="w-8 h-8 text-slate-300 mx-auto mb-3" />
          <p className="font-display text-base font-semibold text-slate-900">No matching projects</p>
          <p className="text-sm text-slate-500 mt-1">Adjust your filter or upload a new video to get started.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filtered.map((p) => (
            <div
              key={p.id}
              onClick={() => onOpenProject(p)}
              className="bg-white border border-slate-200 rounded-xl overflow-hidden hover:border-blue-700 transition-colors cursor-pointer flex flex-col justify-between"
            >
              <div className="p-5 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <h3 className="font-display text-base font-semibold text-slate-900 line-clamp-1">{p.title}</h3>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteProject(p);
                    }}
                    aria-label={`Delete ${p.title}`}
                    className="p-1 text-slate-400 hover:text-red-600 shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                <p className="text-xs text-slate-500">
                  {p.style} · {p.aspectRatio} · <span className="capitalize">{p.status}</span>
                </p>
                <p className="text-sm text-slate-600 line-clamp-2 min-h-[2.5rem]">
                  {p.summary || p.creativeConcept || p.sourceFileName || 'Ready to analyze and regenerate.'}
                </p>
              </div>
              <div className="px-5 py-3 bg-slate-50 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                <span className="font-mono tabular-nums">
                  {formatDuration(p.outputDuration || p.sourceDuration || p.targetDuration)} · {formatBytes(p.outputFileSize || p.sourceFileSize)}
                </span>
                <span>{formatTimestamp(p.updatedAt || p.createdAt)}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
