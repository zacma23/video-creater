import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, CheckCircle2, FileVideo, RefreshCw, ShieldAlert, Trash2, UploadCloud } from 'lucide-react';
import { pollJobUntilDone, uploadVideoInChunks, apiFetch } from '../lib/api';
import {
  addProjectAsset,
  createComplianceReport,
  createVideoProject,
  recordProcessingJob,
  updateUserCounters,
  updateVideoProject,
  writeAuditLog,
} from '../lib/firestoreService';
import {
  DURATION_OPTIONS,
  formatBytes,
  formatDuration,
  VIDEO_STYLES,
  type AspectRatio,
  type CopyrightFlag,
  type UserProfile,
  type VideoProject,
  type VideoStyle,
} from '../types/studio';

interface UploadWorkspaceProps {
  profile: UserProfile;
  onProjectReady: (project: VideoProject) => void;
  onProfileRefresh: () => void;
}

interface DetectedFileInfo {
  duration: number;
  width: number;
  height: number;
}

export function UploadWorkspace({ profile, onProjectReady, onProfileRefresh }: UploadWorkspaceProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [detected, setDetected] = useState<DetectedFileInfo | null>(null);

  const [title, setTitle] = useState('');
  const [style, setStyle] = useState<VideoStyle>('Social Media');
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('9:16');
  const [targetDuration, setTargetDuration] = useState<number>(30);
  const [creativePrompt, setCreativePrompt] = useState('');
  const [rightsConfirmed, setRightsConfirmed] = useState(false);

  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [lastCreatedProject, setLastCreatedProject] = useState<VideoProject | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleFileSelect = (selected: File | null) => {
    setError(null);
    if (!selected) return;
    if (!selected.type.startsWith('video/') && !/\.(mp4|mov|webm|m4v|mkv|avi)$/i.test(selected.name)) {
      setError('Unsupported file type. Please choose an MP4, MOV, WebM, M4V, MKV, or AVI video.');
      return;
    }
    if (selected.size > 250 * 1024 * 1024) {
      setError('File exceeds the 250 MB upload limit. Please compress or trim the source video.');
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    const objUrl = URL.createObjectURL(selected);
    setFile(selected);
    setPreviewUrl(objUrl);
    setDetected(null);
    setLastCreatedProject(null);
    if (!title) {
      setTitle(selected.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 80));
    }
  };

  const clearFile = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(null);
    setPreviewUrl(null);
    setDetected(null);
    setLastCreatedProject(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleStart = async () => {
    setError(null);
    if (!file) {
      setError('Please select or drop a video file to begin.');
      return;
    }
    if (!rightsConfirmed) {
      setError('Please confirm that you own or hold authorization to transform this source video.');
      return;
    }
    if (profile.credits < 1) {
      setError('You have run out of AI credits. Contact your administrator or upgrade your plan.');
      return;
    }

    setBusy(true);
    setProgress(4);
    setStage('Creating project record');

    let project = lastCreatedProject;
    try {
      if (!project) {
        project = await createVideoProject(profile.uid, {
          title: title.trim() || file.name,
          style,
          aspectRatio,
          targetDuration,
          creativePrompt,
          rightsConfirmed: true,
        });
        setLastCreatedProject(project);
      }

      // 1. Resumable chunked upload + FFmpeg probe & keyframe extraction
      const uploaded = await uploadVideoInChunks(project.id, file, (pct, detail) => {
        setProgress(Math.round(pct * 0.5));
        setStage(detail);
      });

      await updateVideoProject(project.id, {
        status: 'analyzing',
        sourceFileName: uploaded.metadata.fileName,
        sourceFileSize: uploaded.metadata.fileSize,
        sourceDuration: uploaded.metadata.duration,
        sourceWidth: uploaded.metadata.width,
        sourceHeight: uploaded.metadata.height,
        sourceMimeType: uploaded.metadata.mimeType,
        thumbnailUrl: uploaded.links.thumbnailUrl || '',
      });

      await addProjectAsset(profile.uid, project.id, {
        assetType: 'source_video',
        label: uploaded.metadata.fileName,
        source: 'User Uploaded Authorized Source',
        licenseType: 'Owner Confirmed Rights',
        verified: true,
      });

      await updateUserCounters(profile.uid, {
        videosUploaded: (profile.videosUploaded || 0) + 1,
        storageUsedBytes: (profile.storageUsedBytes || 0) + uploaded.metadata.fileSize,
      });

      // 2. Async AI Analysis (Audio Extraction -> Gemini Transcribe -> Gemini Multimodal Analysis)
      setStage('Starting AI transcription and scene analysis');
      setProgress(54);
      const startRes = await apiFetch<{ jobId: string }>(`/api/projects/${project.id}/analyze`, {
        method: 'POST',
        body: JSON.stringify({ title: project.title }),
      });

      await recordProcessingJob(profile.uid, project.id, 'analyze', 'running', 'Starting AI analysis', 55, undefined, startRes.jobId);

      const job = await pollJobUntilDone<{
        transcript: string;
        analysis: {
          topic: string;
          summary: string;
          structureNotes: string;
          detectedObjects: string[];
          copyrightFlags: CopyrightFlag[];
          complianceStatus: 'review_needed' | 'cleared';
        };
      }>(startRes.jobId, (j) => {
        setProgress(55 + Math.round(j.progress * 0.43));
        setStage(j.stage);
      });

      if (job.status === 'failed' || !job.result) {
        const msg = job.errorMessage || 'Video analysis failed.';
        await updateVideoProject(project.id, { status: 'failed', errorMessage: msg });
        await recordProcessingJob(profile.uid, project.id, 'analyze', 'failed', 'Analysis failed', 0, msg, startRes.jobId);
        throw new Error(msg);
      }

      const { transcript, analysis } = job.result;
      const mergedSummary = [analysis.summary, analysis.structureNotes].filter(Boolean).join('\n\n');

      const finalPatch: Partial<VideoProject> = {
        status: 'analyzed',
        topic: analysis.topic,
        summary: mergedSummary,
        transcript,
        detectedObjects: analysis.detectedObjects,
        copyrightFlags: analysis.copyrightFlags,
        complianceStatus: analysis.complianceStatus,
        sourceFileName: uploaded.metadata.fileName,
        sourceFileSize: uploaded.metadata.fileSize,
        sourceDuration: uploaded.metadata.duration,
        sourceWidth: uploaded.metadata.width,
        sourceHeight: uploaded.metadata.height,
        sourceMimeType: uploaded.metadata.mimeType,
        thumbnailUrl: uploaded.links.thumbnailUrl || '',
        errorMessage: '',
      };

      await updateVideoProject(project.id, finalPatch);
      await recordProcessingJob(profile.uid, project.id, 'analyze', 'completed', 'Analysis complete', 100, undefined, startRes.jobId);

      // Log any flagged items to Compliance Center
      for (const flag of analysis.copyrightFlags.slice(0, 3)) {
        await createComplianceReport(profile.uid, {
          projectId: project.id,
          category: flag.category,
          severity: flag.severity,
          status: 'open',
          notes: `${flag.reason} — ${flag.recommendation}`,
        });
      }

      await updateUserCounters(profile.uid, {
        credits: Math.max(0, profile.credits - 1),
      });
      await writeAuditLog(profile.uid, profile.email, 'project.analyzed', project.id, 'info');

      setProgress(100);
      setStage('Analysis complete');
      onProfileRefresh();
      onProjectReady({ ...project, ...finalPatch });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Upload or analysis failed.';
      setError(msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-5xl space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
          Upload & Analyze Video
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Files transfer in resumable 4 MB chunks. Once uploaded, Zacma transcribes audio, detects scenes, and checks for third-party content needing review.
        </p>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 flex items-start gap-3 text-sm text-red-800">
          <ShieldAlert className="w-4 h-4 mt-0.5 shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="font-semibold">Action could not complete</p>
            <p className="mt-0.5 break-words">{error}</p>
          </div>
          {!busy && file && (
            <button
              type="button"
              onClick={handleStart}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Retry
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Dropzone & Preview */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <input
            ref={fileInputRef}
            type="file"
            accept="video/mp4,video/quicktime,video/webm,video/x-m4v,video/x-matroska,video/x-msvideo,.mp4,.mov,.webm,.m4v,.mkv,.avi"
            className="hidden"
            onChange={(e) => handleFileSelect(e.target.files?.[0] || null)}
          />

          {!file ? (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                handleFileSelect(e.dataTransfer.files?.[0] || null);
              }}
              className={`w-full py-16 px-6 rounded-xl border-2 border-dashed transition-colors flex flex-col items-center justify-center text-center ${
                dragging
                  ? 'border-blue-800 bg-blue-50/70'
                  : 'border-slate-300 bg-slate-50 hover:border-blue-700 hover:bg-blue-50/30'
              }`}
            >
              <UploadCloud className="w-10 h-10 text-blue-800 mb-3" />
              <p className="font-display text-base font-semibold text-slate-900">
                Drag and drop your source video here
              </p>
              <p className="text-sm text-slate-500 mt-1">
                or click to browse files · MP4, MOV, WebM, M4V, MKV up to 250 MB
              </p>
            </button>
          ) : (
            <div className="space-y-4">
              {previewUrl && (
                <div className="rounded-xl overflow-hidden bg-slate-950 border border-slate-200">
                  <video
                    src={previewUrl}
                    controls
                    className="w-full max-h-[360px] object-contain"
                    onLoadedMetadata={(e) => {
                      const v = e.currentTarget;
                      setDetected({
                        duration: v.duration || 0,
                        width: v.videoWidth || 0,
                        height: v.videoHeight || 0,
                      });
                    }}
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
                <div className="flex items-center gap-3 min-w-0">
                  <FileVideo className="w-5 h-5 text-blue-800 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">{file.name}</p>
                    <p className="text-xs text-slate-500 font-mono tabular-nums">
                      {formatBytes(file.size)}
                      {detected && detected.duration > 0 ? ` · ${formatDuration(detected.duration)}` : ''}
                      {detected && detected.width > 0 ? ` · ${detected.width}×${detected.height}` : ''}
                    </p>
                  </div>
                </div>
                {!busy && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                    >
                      Replace
                    </button>
                    <button
                      type="button"
                      onClick={clearFile}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Remove
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {busy && (
            <div className="pt-4 border-t border-slate-200 space-y-2">
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium text-slate-800">{stage}</span>
                <span className="font-mono text-xs text-blue-800 tabular-nums">{progress}%</span>
              </div>
              <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-blue-800 transition-all duration-300"
                  style={{ width: `${Math.min(100, Math.max(4, progress))}%` }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Project Details & Rights Confirmation */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h2 className="font-display text-base font-semibold text-slate-900">Project Setup</h2>

          <div className="space-y-1.5">
            <label htmlFor="project-title" className="text-xs font-medium text-slate-700">
              Project title
            </label>
            <input
              id="project-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Q4 Product Launch Recap"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="video-style" className="text-xs font-medium text-slate-700">
                Video style
              </label>
              <select
                id="video-style"
                value={style}
                onChange={(e) => setStyle(e.target.value as VideoStyle)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800"
              >
                {VIDEO_STYLES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="target-duration" className="text-xs font-medium text-slate-700">
                Target duration
              </label>
              <select
                id="target-duration"
                value={targetDuration}
                onChange={(e) => setTargetDuration(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800"
              >
                {DURATION_OPTIONS.map((d) => (
                  <option key={d} value={d}>{d} seconds</option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="text-xs font-medium text-slate-700 block">Aspect ratio</span>
            <div className="grid grid-cols-3 gap-2">
              {(['9:16', '16:9', '1:1'] as AspectRatio[]).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setAspectRatio(r)}
                  className={`py-2 px-3 text-xs font-semibold rounded-lg border transition-colors ${
                    aspectRatio === r
                      ? 'bg-blue-800 border-blue-800 text-white'
                      : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="creative-prompt" className="text-xs font-medium text-slate-700">
              Describe how you want your new video to look
            </label>
            <textarea
              id="creative-prompt"
              rows={3}
              value={creativePrompt}
              onChange={(e) => setCreativePrompt(e.target.value)}
              placeholder="Clear executive summary with confident pacing, clean captions, and modern studio visuals..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800 resize-none"
            />
          </div>

          <label className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={rightsConfirmed}
              onChange={(e) => setRightsConfirmed(e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-blue-800 focus:ring-blue-800"
            />
            <span className="text-xs text-slate-600 leading-relaxed">
              I confirm that I own this source video or hold authorization to transform it, and I understand Zacma does not guarantee regenerated outputs are automatically copyright-free.
            </span>
          </label>

          <button
            type="button"
            onClick={handleStart}
            disabled={busy || !file || !rightsConfirmed}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg transition-colors disabled:opacity-50"
          >
            {busy ? (
              <span>Processing video...</span>
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4" />
                Upload & Analyze Video (1 credit)
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
