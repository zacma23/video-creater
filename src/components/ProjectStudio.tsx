import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  FileCheck2,
  Film,
  ImagePlus,
  Mic,
  Play,
  RefreshCw,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Upload,
  Volume2,
} from 'lucide-react';
import { apiFetch, apiFetchBlob, pollJobUntilDone } from '../lib/api';
import {
  addProjectAsset,
  createComplianceReport,
  listProjectAssets,
  logDownload,
  recordProcessingJob,
  updateUserCounters,
  updateVideoProject,
  writeAuditLog,
} from '../lib/firestoreService';
import {
  ACCENT_OPTIONS,
  DURATION_OPTIONS,
  formatBytes,
  formatDuration,
  LANGUAGE_OPTIONS,
  MUSIC_TRACKS,
  STUDIO_VISUALS,
  SUBTITLE_STYLES,
  VIDEO_STYLES,
  VOICE_OPTIONS,
  type AnimationIntensity,
  type AspectRatio,
  type DownloadLog,
  type MediaLinks,
  type ProjectAsset,
  type StoryboardScene,
  type TransitionStyle,
  type UserProfile,
  type VideoProject,
  type VideoStyle,
} from '../types/studio';

type StudioTab = 'analysis' | 'customize' | 'audio' | 'export';

interface ProjectStudioProps {
  profile: UserProfile;
  project: VideoProject;
  onBack: () => void;
  onProjectUpdated: (updated: VideoProject) => void;
  onProfileRefresh: () => void;
}

const EXPORT_PRESETS: Array<{
  id: DownloadLog['assetFormat'];
  label: string;
  spec: string;
  ratio: AspectRatio;
}> = [
  { id: 'mp4_tiktok', label: 'TikTok', spec: '9:16 · H.264 MP4', ratio: '9:16' },
  { id: 'mp4_reels', label: 'Instagram Reels', spec: '9:16 · H.264 MP4', ratio: '9:16' },
  { id: 'mp4_shorts', label: 'YouTube Shorts', spec: '9:16 · H.264 MP4', ratio: '9:16' },
  { id: 'mp4_facebook', label: 'Facebook Reels', spec: '9:16 · H.264 MP4', ratio: '9:16' },
  { id: 'mp4_landscape', label: 'YouTube Wide', spec: '16:9 · H.264 MP4', ratio: '16:9' },
  { id: 'mp4_square', label: 'Square Feed', spec: '1:1 · H.264 MP4', ratio: '1:1' },
];

export function ProjectStudio({
  profile,
  project: initialProject,
  onBack,
  onProjectUpdated,
  onProfileRefresh,
}: ProjectStudioProps) {
  const [project, setProject] = useState<VideoProject>(initialProject);
  const [tab, setTab] = useState<StudioTab>(
    initialProject.outputUrl || initialProject.status === 'completed'
      ? 'export'
      : initialProject.storyboard && initialProject.storyboard.length > 0
        ? 'customize'
        : 'analysis',
  );
  const [links, setLinks] = useState<MediaLinks | null>(null);
  const [assets, setAssets] = useState<ProjectAsset[]>([]);

  const [style, setStyle] = useState<VideoStyle>(initialProject.style);
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>(initialProject.aspectRatio);
  const [targetDuration, setTargetDuration] = useState<number>(initialProject.targetDuration);
  const [language, setLanguage] = useState<string>(initialProject.language || 'English');
  const [creativePrompt, setCreativePrompt] = useState<string>(initialProject.creativePrompt || '');
  const [animationIntensity, setAnimationIntensity] = useState<AnimationIntensity>(
    initialProject.animationIntensity || 'balanced',
  );
  const [transitionStyle, setTransitionStyle] = useState<TransitionStyle>(
    initialProject.transitionStyle || 'crossfade',
  );
  const [primaryColor, setPrimaryColor] = useState(initialProject.brandPrimaryColor || '#1E40AF');
  const [accentColor, setAccentColor] = useState(initialProject.brandAccentColor || '#DC2626');

  const [voiceName, setVoiceName] = useState(initialProject.voiceName || 'Kore');
  const [voiceAccent, setVoiceAccent] = useState(initialProject.voiceAccent || ACCENT_OPTIONS[0]);
  const [speakingSpeed, setSpeakingSpeed] = useState(initialProject.speakingSpeed || 1.0);
  const [musicTrack, setMusicTrack] = useState(initialProject.musicTrack || MUSIC_TRACKS[0]);
  const [subtitleStyle, setSubtitleStyle] = useState(initialProject.subtitleStyle || SUBTITLE_STYLES[0]);
  const [voiceConsent, setVoiceConsent] = useState(false);

  const [scriptText, setScriptText] = useState(initialProject.rewrittenScript || '');
  const [storyboard, setStoryboard] = useState<StoryboardScene[]>(initialProject.storyboard || []);
  const [socialTitle, setSocialTitle] = useState(initialProject.socialTitle || initialProject.title);
  const [socialCaption, setSocialCaption] = useState(initialProject.socialCaption || '');
  const [hashtagsText, setHashtagsText] = useState((initialProject.hashtags || []).join(' '));

  const [busyStage, setBusyStage] = useState<string | null>(null);
  const [busyPct, setBusyPct] = useState<number>(0);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [previewAudioUrl, setPreviewAudioUrl] = useState<string | null>(null);

  const logoInputRef = useRef<HTMLInputElement>(null);
  const visualInputRef = useRef<HTMLInputElement>(null);
  const voiceInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setProject(initialProject);
    void (async () => {
      try {
        const res = await apiFetch<{ links: MediaLinks }>(`/api/projects/${initialProject.id}/media-links`);
        setLinks(res.links);
      } catch {
        // ignore if no server files yet
      }
      try {
        const list = await listProjectAssets(profile.uid, initialProject.id);
        setAssets(list);
      } catch {
        // ignore
      }
    })();
  }, [initialProject.id, profile.uid]);

  useEffect(() => {
    return () => {
      if (previewAudioUrl) URL.revokeObjectURL(previewAudioUrl);
    };
  }, [previewAudioUrl]);

  const applyUpdate = async (patch: Partial<VideoProject>) => {
    const next = { ...project, ...patch };
    setProject(next);
    await updateVideoProject(project.id, patch);
    onProjectUpdated(next);
  };

  const refreshAssets = async () => {
    try {
      const list = await listProjectAssets(profile.uid, project.id);
      setAssets(list);
    } catch {
      // ignore
    }
  };

  const showNotice = (text: string) => {
    setNotice(text);
    setTimeout(() => setNotice(null), 4000);
  };

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleReAnalyze = async () => {
    setError(null);
    setBusyStage('Extracting frames and re-analyzing source video');
    setBusyPct(15);
    try {
      const start = await apiFetch<{ jobId: string }>(`/api/projects/${project.id}/analyze`, {
        method: 'POST',
        body: JSON.stringify({ title: project.title }),
      });
      await recordProcessingJob(profile.uid, project.id, 'analyze', 'running', 'Re-analyzing source', 20, undefined, start.jobId);
      const job = await pollJobUntilDone<{
        transcript: string;
        analysis: {
          topic: string;
          summary: string;
          structureNotes: string;
          detectedObjects: string[];
          copyrightFlags: VideoProject['copyrightFlags'];
          complianceStatus: VideoProject['complianceStatus'];
        };
        links: MediaLinks;
      }>(start.jobId, (j) => {
        setBusyPct(j.progress);
        setBusyStage(j.stage);
      });
      if (job.status === 'failed' || !job.result) {
        throw new Error(job.errorMessage || 'Analysis failed.');
      }
      setLinks(job.result.links);
      await applyUpdate({
        status: 'analyzed',
        topic: job.result.analysis.topic,
        summary: [job.result.analysis.summary, job.result.analysis.structureNotes].filter(Boolean).join('\n\n'),
        transcript: job.result.transcript,
        detectedObjects: job.result.analysis.detectedObjects,
        copyrightFlags: job.result.analysis.copyrightFlags || [],
        complianceStatus: job.result.analysis.complianceStatus,
        errorMessage: '',
      });
      await recordProcessingJob(profile.uid, project.id, 'analyze', 'completed', 'Analysis complete', 100, undefined, start.jobId);
      showNotice('Analysis refreshed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Analysis failed.');
    } finally {
      setBusyStage(null);
      setBusyPct(0);
    }
  };

  const handleGenerateConcept = async () => {
    if (profile.credits < 1) {
      setError('Not enough AI credits. Please request additional credits from your administrator.');
      return;
    }
    setError(null);
    setBusyStage('Generating original creative concept and storyboard');
    setBusyPct(18);
    try {
      const start = await apiFetch<{ jobId: string }>(`/api/projects/${project.id}/regenerate`, {
        method: 'POST',
        body: JSON.stringify({
          title: project.title,
          topic: project.topic || project.title,
          summary: project.summary || '',
          transcript: project.transcript || '',
          style,
          aspectRatio,
          targetDuration,
          language,
          creativePrompt,
        }),
      });
      await recordProcessingJob(profile.uid, project.id, 'regenerate', 'running', 'Drafting concept & storyboard', 25, undefined, start.jobId);

      const job = await pollJobUntilDone<{
        creativeConcept: string;
        rewrittenScript: string;
        storyboard: StoryboardScene[];
        socialTitle: string;
        socialCaption: string;
        hashtags: string[];
      }>(start.jobId, (j) => {
        setBusyPct(j.progress);
        setBusyStage(j.stage);
      });
      if (job.status === 'failed' || !job.result) {
        throw new Error(job.errorMessage || 'Creative generation failed.');
      }

      setScriptText(job.result.rewrittenScript);
      setStoryboard(job.result.storyboard);
      setSocialTitle(job.result.socialTitle);
      setSocialCaption(job.result.socialCaption);
      setHashtagsText(job.result.hashtags.join(' '));

      await applyUpdate({
        style,
        aspectRatio,
        targetDuration,
        language,
        creativePrompt,
        animationIntensity,
        transitionStyle,
        brandPrimaryColor: primaryColor,
        brandAccentColor: accentColor,
        creativeConcept: job.result.creativeConcept,
        rewrittenScript: job.result.rewrittenScript,
        storyboard: job.result.storyboard,
        socialTitle: job.result.socialTitle,
        socialCaption: job.result.socialCaption,
        hashtags: job.result.hashtags,
      });

      await addProjectAsset(profile.uid, project.id, {
        assetType: 'ai_visual',
        label: `Storyboard Visual Set (${job.result.storyboard.length} scenes)`,
        source: 'Zacma Studio Visual Library',
        licenseType: 'Zacma Original AI Visual',
        verified: true,
      });
      await refreshAssets();

      await recordProcessingJob(profile.uid, project.id, 'regenerate', 'completed', 'Storyboard ready', 100, undefined, start.jobId);
      await updateUserCounters(profile.uid, { credits: Math.max(0, profile.credits - 1) });
      onProfileRefresh();
      showNotice('Original script, storyboard, and social kit generated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Generation failed.');
    } finally {
      setBusyStage(null);
      setBusyPct(0);
    }
  };

  const handleSaveScript = async () => {
    setError(null);
    await applyUpdate({
      rewrittenScript: scriptText,
      storyboard,
      socialTitle,
      socialCaption,
      hashtags: hashtagsText
        .split(/\s+/)
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 20),
      style,
      aspectRatio,
      targetDuration,
      language,
      creativePrompt,
      animationIntensity,
      transitionStyle,
      brandPrimaryColor: primaryColor,
      brandAccentColor: accentColor,
      voiceName,
      voiceAccent,
      speakingSpeed,
      musicTrack,
      subtitleStyle,
    });
    showNotice('Changes saved to project.');
  };

  const handlePreviewVoice = async () => {
    setError(null);
    setBusyStage('Generating short voice preview');
    setBusyPct(50);
    try {
      const langCode = LANGUAGE_OPTIONS.find((l) => l.label === language)?.code || 'en-US';
      const blob = await apiFetchBlob('/api/voice-preview', {
        method: 'POST',
        body: JSON.stringify({
          voiceName,
          accentStyle: voiceAccent,
          language: langCode,
          text: scriptText.trim().slice(0, 180) || 'Welcome to Zacma AI Video Studio. Your original story starts right here.',
        }),
      });
      if (previewAudioUrl) URL.revokeObjectURL(previewAudioUrl);
      const url = URL.createObjectURL(blob);
      setPreviewAudioUrl(url);
      showNotice('Voice preview ready below.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Voice preview failed.');
    } finally {
      setBusyStage(null);
      setBusyPct(0);
    }
  };

  const handleGenerateVoiceover = async () => {
    if (!scriptText.trim()) {
      setError('Generate or write a narration script first.');
      return;
    }
    setError(null);
    setBusyStage('Synthesizing full AI narration audio');
    setBusyPct(45);
    try {
      const langCode = LANGUAGE_OPTIONS.find((l) => l.label === language)?.code || 'en-US';
      const selectedVoice = VOICE_OPTIONS.find((v) => v.name === voiceName);
      const res = await apiFetch<{ voiceoverUrl: string }>(`/api/projects/${project.id}/voiceover`, {
        method: 'POST',
        body: JSON.stringify({
          text: scriptText,
          voiceName,
          accentStyle: voiceAccent,
          language: langCode,
        }),
      });
      setLinks((prev) => ({
        sourceUrl: prev?.sourceUrl || null,
        outputUrl: prev?.outputUrl || null,
        outputStreamUrl: prev?.outputStreamUrl || null,
        outputSrtUrl: prev?.outputSrtUrl || null,
        thumbnailUrl: prev?.thumbnailUrl || null,
        sourceThumbUrl: prev?.sourceThumbUrl || null,
        logoUrl: prev?.logoUrl || null,
        customVisualUrl: prev?.customVisualUrl || null,
        frames: prev?.frames || [],
        voiceoverUrl: res.voiceoverUrl,
      }));
      await applyUpdate({
        voiceName,
        voiceGender: selectedVoice?.gender || 'female',
        voiceAccent,
        speakingSpeed,
        rewrittenScript: scriptText,
      });
      await addProjectAsset(profile.uid, project.id, {
        assetType: 'voiceover',
        label: `AI Narration (${voiceName})`,
        source: 'Gemini Text-to-Speech',
        licenseType: 'Synthesized Original Narration',
        verified: true,
      });
      await refreshAssets();
      showNotice('AI voiceover synthesized and attached to render.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Voiceover synthesis failed.');
    } finally {
      setBusyStage(null);
      setBusyPct(0);
    }
  };

  const handleUploadAssetFile = async (
    kind: 'logo' | 'visual' | 'voice',
    file: File | null,
  ) => {
    if (!file) return;
    if (kind === 'voice' && !voiceConsent) {
      setError('Confirm you have permission to use this voice recording before uploading.');
      return;
    }
    setError(null);
    setBusyStage(`Uploading ${kind} asset`);
    setBusyPct(50);
    try {
      const form = new FormData();
      form.append('file', file);
      const endpoint =
        kind === 'logo'
          ? `/api/projects/${project.id}/upload-logo`
          : kind === 'visual'
            ? `/api/projects/${project.id}/upload-visual`
            : `/api/projects/${project.id}/upload-voice`;
      const res = await apiFetch<{ logoUrl?: string; visualUrl?: string; voiceoverUrl?: string }>(endpoint, {
        method: 'POST',
        body: form,
      });
      setLinks((prev) => ({
        sourceUrl: prev?.sourceUrl || null,
        outputUrl: prev?.outputUrl || null,
        outputStreamUrl: prev?.outputStreamUrl || null,
        outputSrtUrl: prev?.outputSrtUrl || null,
        thumbnailUrl: prev?.thumbnailUrl || null,
        sourceThumbUrl: prev?.sourceThumbUrl || null,
        frames: prev?.frames || [],
        logoUrl: res.logoUrl || prev?.logoUrl || null,
        customVisualUrl: res.visualUrl || prev?.customVisualUrl || null,
        voiceoverUrl: res.voiceoverUrl || prev?.voiceoverUrl || null,
      }));
      await addProjectAsset(profile.uid, project.id, {
        assetType: kind === 'logo' ? 'logo' : kind === 'visual' ? 'uploaded_visual' : 'voiceover',
        label: file.name.slice(0, 120),
        source: 'User Uploaded Authorized Asset',
        licenseType: 'Owner Authorized',
        verified: true,
      });
      await refreshAssets();
      showNotice(`Uploaded ${kind} asset successfully.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to upload ${kind}.`);
    } finally {
      setBusyStage(null);
      setBusyPct(0);
    }
  };

  const handleRenderVideo = async () => {
    if (storyboard.length === 0) {
      setError('Generate a storyboard in the Customize & Script tab before rendering.');
      return;
    }
    if (profile.credits < 2) {
      setError('Rendering requires 2 AI credits. Contact your administrator or upgrade your plan.');
      return;
    }
    setError(null);
    setBusyStage('Starting FFmpeg H.264 rendering pipeline');
    setBusyPct(10);

    try {
      await applyUpdate({
        status: 'regenerating',
        style,
        aspectRatio,
        musicTrack,
        subtitleStyle,
        animationIntensity,
        transitionStyle,
        brandPrimaryColor: primaryColor,
        brandAccentColor: accentColor,
        storyboard,
        rewrittenScript: scriptText,
      });

      const start = await apiFetch<{ jobId: string }>(`/api/projects/${project.id}/render`, {
        method: 'POST',
        body: JSON.stringify({
          storyboard,
          aspectRatio,
          musicTrack,
          subtitleStyle,
          primaryColor,
          accentColor,
          animationIntensity,
          watermark: profile.plan === 'free',
        }),
      });
      await recordProcessingJob(profile.uid, project.id, 'render', 'running', 'Rendering video scenes', 15, undefined, start.jobId);

      const job = await pollJobUntilDone<{
        outputWidth: number;
        outputHeight: number;
        outputDuration: number;
        outputFileSize: number;
        links: MediaLinks;
      }>(start.jobId, (j) => {
        setBusyPct(j.progress);
        setBusyStage(j.stage);
      });

      if (job.status === 'failed' || !job.result) {
        const msg = job.errorMessage || 'Video render failed.';
        await applyUpdate({ status: 'failed', errorMessage: msg });
        await recordProcessingJob(profile.uid, project.id, 'render', 'failed', 'Render failed', 0, msg, start.jobId);
        throw new Error(msg);
      }

      setLinks(job.result.links);
      await applyUpdate({
        status: 'completed',
        outputUrl: job.result.links.outputUrl || '',
        outputSrtUrl: job.result.links.outputSrtUrl || '',
        thumbnailUrl: job.result.links.thumbnailUrl || '',
        outputWidth: job.result.outputWidth,
        outputHeight: job.result.outputHeight,
        outputDuration: job.result.outputDuration,
        outputFileSize: job.result.outputFileSize,
        errorMessage: '',
      });

      if (musicTrack !== 'None') {
        await addProjectAsset(profile.uid, project.id, {
          assetType: 'music',
          label: `${musicTrack} (Ambient Bed)`,
          source: 'Zacma Synthesized Royalty-Free Audio',
          licenseType: 'Royalty-Free Original Composition',
          verified: true,
        });
      }
      await addProjectAsset(profile.uid, project.id, {
        assetType: 'subtitle',
        label: 'captions.srt',
        source: 'Generated from Rewritten Script',
        licenseType: 'Project Original',
        verified: true,
      });
      await refreshAssets();

      await recordProcessingJob(profile.uid, project.id, 'render', 'completed', 'Export ready', 100, undefined, start.jobId);
      await updateUserCounters(profile.uid, {
        credits: Math.max(0, profile.credits - 2),
        videosGenerated: (profile.videosGenerated || 0) + 1,
        storageUsedBytes: (profile.storageUsedBytes || 0) + job.result.outputFileSize,
      });
      await writeAuditLog(profile.uid, profile.email, 'project.rendered', project.id, 'info');
      onProfileRefresh();
      setTab('export');
      showNotice('Your regenerated MP4 video is ready to preview and download.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Video rendering failed.');
    } finally {
      setBusyStage(null);
      setBusyPct(0);
    }
  };

  const handleDownloadAsset = async (
    url: string | null | undefined,
    format: DownloadLog['assetFormat'],
    fileName: string,
  ) => {
    if (!url) {
      setError('Render your video first to generate this download.');
      return;
    }
    try {
      await logDownload(profile.uid, project.id, project.title, format, fileName);
      const a = document.createElement('a');
      a.href = `${url}${url.includes('?') ? '&' : '?'}download=1`;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      showNotice(`Download started: ${fileName}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Download failed.');
    }
  };

  const handleFlagIssue = async () => {
    await createComplianceReport(profile.uid, {
      projectId: project.id,
      category: 'content_report',
      severity: 'medium',
      status: 'open',
      notes: 'Creator requested manual compliance review before social publishing.',
    });
    await applyUpdate({ complianceStatus: 'review_needed' });
    showNotice('Submitted to Compliance Center for review.');
  };

  const availableVisualChoices = [
    ...STUDIO_VISUALS.map((v) => ({ key: v.key, label: `${v.label} (${v.aspect})` })),
    ...(links?.customVisualUrl ? [{ key: 'custom_visual', label: 'Uploaded Custom Visual' }] : []),
    ...(links?.frames && links.frames.length > 0 ? [{ key: 'source_frame_1', label: 'Authorized Source Frame 1' }] : []),
  ];

  return (
    <div className="space-y-6">
      {/* Studio Top Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="p-2 text-slate-600 hover:text-slate-900 bg-white border border-slate-200 rounded-lg shrink-0"
            aria-label="Back to overview"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 truncate">
              {project.title}
            </h1>
            <p className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2">
              <span className="capitalize">{project.status}</span>
              <span aria-hidden="true">·</span>
              <span>{style}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{aspectRatio}</span>
              <span aria-hidden="true">·</span>
              <span className="capitalize">Compliance: {project.complianceStatus.replace('_', ' ')}</span>
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleRenderVideo}
          disabled={Boolean(busyStage) || storyboard.length === 0}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
        >
          <Film className="w-4 h-4" />
          Render Video (2 credits)
        </button>
      </div>

      {/* Live Progress Bar */}
      {busyStage && (
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between text-sm">
            <span className="font-semibold text-blue-900">{busyStage}</span>
            <span className="font-mono text-xs text-blue-800 tabular-nums">{busyPct}%</span>
          </div>
          <div className="h-2 w-full bg-blue-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-blue-800 transition-all duration-300"
              style={{ width: `${Math.min(100, Math.max(5, busyPct))}%` }}
            />
          </div>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 flex items-start gap-3 text-sm text-red-800">
          <ShieldAlert className="w-4 h-4 mt-0.5 shrink-0" />
          <div className="flex-1">{error}</div>
        </div>
      )}

      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center gap-2.5 text-sm text-emerald-800">
          <Check className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Segmented Navigation Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto w-fit max-w-full">
        {(
          [
            { id: 'analysis', label: '01. Analysis', icon: Sparkles },
            { id: 'customize', label: '02. Script & Storyboard', icon: SlidersHorizontal },
            { id: 'audio', label: '03. Voice & Music', icon: Mic },
            { id: 'export', label: '04. Preview & Export', icon: Download },
          ] as Array<{ id: StudioTab; label: string; icon: typeof Sparkles }>
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                active ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: ANALYSIS */}
      {tab === 'analysis' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 space-y-6">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-4">
                <h2 className="font-display text-base font-semibold text-slate-900">Source Video & Topic</h2>
                <button
                  type="button"
                  onClick={handleReAnalyze}
                  disabled={Boolean(busyStage) || !links?.sourceUrl}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg disabled:opacity-50"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Re-analyze
                </button>
              </div>
              {links?.sourceUrl ? (
                <div className="rounded-lg overflow-hidden bg-slate-950 border border-slate-200">
                  <video src={links.sourceUrl} controls className="w-full max-h-[300px] object-contain" />
                </div>
              ) : (
                <p className="text-sm text-slate-500">
                  Original source stream unavailable. Upload or replace the video file to inspect playback.
                </p>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-3 border-t border-slate-100 text-xs">
                <div>
                  <span className="text-slate-500 block">Resolution</span>
                  <span className="font-mono text-slate-900 tabular-nums">
                    {project.sourceWidth ? `${project.sourceWidth}×${project.sourceHeight}` : '—'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Duration</span>
                  <span className="font-mono text-slate-900 tabular-nums">{formatDuration(project.sourceDuration)}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">File size</span>
                  <span className="font-mono text-slate-900 tabular-nums">{formatBytes(project.sourceFileSize)}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Rights</span>
                  <span className="text-emerald-700 font-medium">{project.rightsConfirmed ? 'Confirmed' : 'Pending'}</span>
                </div>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Summary & Extracted Transcript
              </h2>
              <p className="text-sm font-semibold text-blue-800">{project.topic || 'Topic awaiting analysis'}</p>
              <p className="text-sm text-slate-600 whitespace-pre-line leading-relaxed">
                {project.summary || 'Run AI analysis to extract the message, structure, and educational value of your video.'}
              </p>
              <div className="pt-3 border-t border-slate-100">
                <h3 className="text-xs font-semibold text-slate-500 mb-2">Speech Transcript</h3>
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700 max-h-56 overflow-y-auto whitespace-pre-line leading-relaxed">
                  {project.transcript || 'No transcript recorded yet.'}
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 space-y-6">
            {links?.frames && links.frames.length > 0 && (
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <h2 className="font-display text-base font-semibold text-slate-900">Extracted Keyframes</h2>
                <div className="grid grid-cols-2 gap-3">
                  {links.frames.map((src, i) => (
                    <div key={src} className="aspect-video rounded-lg overflow-hidden bg-slate-100 border border-slate-200">
                      <img
                        src={src}
                        alt={`Extracted scene keyframe ${i + 1}`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h2 className="font-display text-base font-semibold text-slate-900">Detected Visual Objects</h2>
              <p className="text-sm text-slate-600">
                {project.detectedObjects && project.detectedObjects.length > 0
                  ? project.detectedObjects.join(' · ')
                  : 'Objects will appear after AI video analysis completes.'}
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-base font-semibold text-slate-900">Compliance Review Flags</h2>
                <button
                  type="button"
                  onClick={handleFlagIssue}
                  className="text-xs font-semibold text-red-700 hover:text-red-800"
                >
                  Request review
                </button>
              </div>
              {project.copyrightFlags && project.copyrightFlags.length > 0 ? (
                <div className="divide-y divide-slate-100">
                  {project.copyrightFlags.map((f, idx) => (
                    <div key={`${f.category}-${idx}`} className="py-3 first:pt-0 last:pb-0 text-sm">
                      <p className="font-semibold text-slate-900 capitalize">
                        {f.category.replace('_', ' ')} ·{' '}
                        <span className={f.severity === 'high' ? 'text-red-700' : f.severity === 'medium' ? 'text-amber-700' : 'text-slate-600'}>
                          {f.severity} priority
                        </span>
                      </p>
                      <p className="text-slate-600 mt-1">{f.reason}</p>
                      <p className="text-xs text-blue-800 mt-1">{f.recommendation}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-slate-500">
                  No third-party music or visual issues were flagged. Always verify licensing manually before publishing.
                </p>
              )}
              <button
                type="button"
                onClick={() => setTab('customize')}
                className="w-full mt-2 py-2.5 px-4 text-sm font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg transition-colors"
              >
                Continue to Script & Storyboard
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: CUSTOMIZE & SCRIPT */}
      {tab === 'customize' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h2 className="font-display text-base font-semibold text-slate-900">Creative Direction</h2>

            <div className="space-y-1.5">
              <label htmlFor="custom-prompt" className="text-xs font-medium text-slate-700">
                Describe how you want your new video to look
              </label>
              <textarea
                id="custom-prompt"
                rows={3}
                value={creativePrompt}
                onChange={(e) => setCreativePrompt(e.target.value)}
                placeholder="Clean corporate pacing, sharp headlines, royal blue lower thirds, welcoming tone..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800 resize-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-700 block mb-1">Video style</label>
                <select
                  value={style}
                  onChange={(e) => setStyle(e.target.value as VideoStyle)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {VIDEO_STYLES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700 block mb-1">Duration</label>
                <select
                  value={targetDuration}
                  onChange={(e) => setTargetDuration(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {DURATION_OPTIONS.map((d) => <option key={d} value={d}>{d} seconds</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700 block mb-1">Aspect ratio</label>
                <select
                  value={aspectRatio}
                  onChange={(e) => setAspectRatio(e.target.value as AspectRatio)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="9:16">9:16 Vertical</option>
                  <option value="16:9">16:9 Landscape</option>
                  <option value="1:1">1:1 Square</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700 block mb-1">Language</label>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {LANGUAGE_OPTIONS.map((l) => <option key={l.code} value={l.label}>{l.label}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700 block mb-1">Animation intensity</label>
                <select
                  value={animationIntensity}
                  onChange={(e) => setAnimationIntensity(e.target.value as AnimationIntensity)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="subtle">Subtle</option>
                  <option value="balanced">Balanced</option>
                  <option value="dynamic">Dynamic</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700 block mb-1">Transition style</label>
                <select
                  value={transitionStyle}
                  onChange={(e) => setTransitionStyle(e.target.value as TransitionStyle)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="crossfade">Crossfade</option>
                  <option value="cut">Clean Cut</option>
                  <option value="slide">Slide</option>
                  <option value="zoom">Zoom</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100">
              <div>
                <label className="text-xs font-medium text-slate-700 block mb-1">Primary brand color</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={primaryColor}
                    onChange={(e) => setPrimaryColor(e.target.value)}
                    className="h-9 w-12 rounded border border-slate-300 cursor-pointer"
                  />
                  <span className="font-mono text-xs text-slate-600">{primaryColor}</span>
                </div>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700 block mb-1">Accent color</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={accentColor}
                    onChange={(e) => setAccentColor(e.target.value)}
                    className="h-9 w-12 rounded border border-slate-300 cursor-pointer"
                  />
                  <span className="font-mono text-xs text-slate-600">{accentColor}</span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100">
              <input
                ref={logoInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => void handleUploadAssetFile('logo', e.target.files?.[0] || null)}
              />
              <button
                type="button"
                onClick={() => logoInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                <Upload className="w-3.5 h-3.5" />
                {links?.logoUrl ? 'Replace Logo' : 'Upload Logo'}
              </button>

              <input
                ref={visualInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => void handleUploadAssetFile('visual', e.target.files?.[0] || null)}
              />
              <button
                type="button"
                onClick={() => visualInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                <ImagePlus className="w-3.5 h-3.5" />
                {links?.customVisualUrl ? 'Replace Visual' : 'Add Visual'}
              </button>
            </div>

            <button
              type="button"
              onClick={handleGenerateConcept}
              disabled={Boolean(busyStage)}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg transition-colors disabled:opacity-50"
            >
              <Sparkles className="w-4 h-4" />
              Generate Concept & Storyboard (1 credit)
            </button>
          </div>

          <div className="lg:col-span-7 space-y-6">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-semibold text-slate-900">Original Script</h2>
                <button
                  type="button"
                  onClick={handleSaveScript}
                  className="px-3 py-1.5 text-xs font-semibold text-blue-800 bg-blue-50 hover:bg-blue-100 rounded-lg"
                >
                  Save edits
                </button>
              </div>
              {project.creativeConcept && (
                <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3 leading-relaxed">
                  <strong className="text-slate-800">Concept:</strong> {project.creativeConcept}
                </p>
              )}
              <textarea
                rows={6}
                value={scriptText}
                onChange={(e) => setScriptText(e.target.value)}
                placeholder="Click 'Generate Concept & Storyboard' to draft a fresh, original narration script preserving the educational value of your video..."
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800 leading-relaxed"
              />
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Storyboard Scenes ({storyboard.length})
              </h2>
              {storyboard.length === 0 ? (
                <p className="text-sm text-slate-500">
                  Your AI-generated scene sequence will appear here so you can customize headlines, timings, narration lines, and licensed visuals before rendering.
                </p>
              ) : (
                <div className="divide-y divide-slate-200">
                  {storyboard.map((scene, idx) => (
                    <div key={scene.sceneNumber} className="py-4 first:pt-0 last:pb-0 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-blue-800 tabular-nums">
                          Scene {String(idx + 1).padStart(2, '0')}
                        </span>
                        <div className="flex items-center gap-2">
                          <select
                            value={scene.visualKey}
                            onChange={(e) => {
                              const copy = [...storyboard];
                              copy[idx] = { ...scene, visualKey: e.target.value };
                              setStoryboard(copy);
                            }}
                            className="px-2.5 py-1 text-xs border border-slate-300 rounded-md bg-white"
                          >
                            {availableVisualChoices.map((c) => (
                              <option key={c.key} value={c.key}>{c.label}</option>
                            ))}
                          </select>
                          <input
                            type="number"
                            min={3}
                            max={25}
                            value={scene.durationSec}
                            onChange={(e) => {
                              const copy = [...storyboard];
                              copy[idx] = { ...scene, durationSec: Math.max(3, Math.min(25, Number(e.target.value) || 6)) };
                              setStoryboard(copy);
                            }}
                            className="w-16 px-2 py-1 text-xs font-mono border border-slate-300 rounded-md tabular-nums"
                          />
                          <span className="text-xs text-slate-500">sec</span>
                        </div>
                      </div>
                      <input
                        type="text"
                        value={scene.headline}
                        onChange={(e) => {
                          const copy = [...storyboard];
                          copy[idx] = { ...scene, headline: e.target.value };
                          setStoryboard(copy);
                        }}
                        className="w-full px-3 py-1.5 text-sm font-semibold border border-slate-200 rounded-lg"
                        placeholder="On-screen headline"
                      />
                      <textarea
                        rows={2}
                        value={scene.narrationLine}
                        onChange={(e) => {
                          const copy = [...storyboard];
                          copy[idx] = { ...scene, narrationLine: e.target.value };
                          setStoryboard(copy);
                        }}
                        className="w-full px-3 py-1.5 text-sm text-slate-700 border border-slate-200 rounded-lg resize-none"
                        placeholder="Scene narration & caption text"
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: VOICE & AUDIO */}
      {tab === 'audio' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
            <h2 className="font-display text-base font-semibold text-slate-900">AI Voiceover Generator</h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-medium text-slate-700 block mb-1">Voice</label>
                <select
                  value={voiceName}
                  onChange={(e) => setVoiceName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {VOICE_OPTIONS.map((v) => (
                    <option key={v.name} value={v.name}>{v.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700 block mb-1">Delivery & accent</label>
                <select
                  value={voiceAccent}
                  onChange={(e) => setVoiceAccent(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {ACCENT_OPTIONS.map((a) => <option key={a} value={a}>{a}</option>)}
                </select>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="font-medium text-slate-700">Speaking pace</span>
                <span className="font-mono text-slate-600 tabular-nums">{speakingSpeed.toFixed(1)}×</span>
              </div>
              <input
                type="range"
                min={0.8}
                max={1.3}
                step={0.1}
                value={speakingSpeed}
                onChange={(e) => setSpeakingSpeed(Number(e.target.value))}
                className="w-full accent-blue-800"
              />
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handlePreviewVoice}
                disabled={Boolean(busyStage)}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg disabled:opacity-50"
              >
                <Play className="w-4 h-4" />
                Preview voice
              </button>
              <button
                type="button"
                onClick={handleGenerateVoiceover}
                disabled={Boolean(busyStage)}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg disabled:opacity-50"
              >
                <Volume2 className="w-4 h-4" />
                Generate Full Narration
              </button>
            </div>

            {previewAudioUrl && (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
                <p className="text-xs font-medium text-slate-600">Voice Preview</p>
                <audio controls src={previewAudioUrl} className="w-full h-9" />
              </div>
            )}

            {links?.voiceoverUrl && (
              <div className="p-3 bg-blue-50/70 border border-blue-200 rounded-lg space-y-1.5">
                <p className="text-xs font-semibold text-blue-900">Active Project Narration Track</p>
                <audio controls src={links.voiceoverUrl} className="w-full h-9" />
              </div>
            )}

            <div className="pt-4 border-t border-slate-200 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">Or upload an authorized voice recording</h3>
              <label className="flex items-start gap-2.5 text-xs text-slate-600">
                <input
                  type="checkbox"
                  checked={voiceConsent}
                  onChange={(e) => setVoiceConsent(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-blue-800"
                />
                <span>I confirm I hold explicit permission to use this recorded voice in my video.</span>
              </label>
              <input
                ref={voiceInputRef}
                type="file"
                accept="audio/mpeg,audio/wav,audio/mp4,audio/webm,audio/ogg"
                className="hidden"
                onChange={(e) => void handleUploadAssetFile('voice', e.target.files?.[0] || null)}
              />
              <button
                type="button"
                onClick={() => voiceInputRef.current?.click()}
                disabled={!voiceConsent || Boolean(busyStage)}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-50"
              >
                <Upload className="w-3.5 h-3.5" />
                Upload Authorized Audio
              </button>
            </div>
          </div>

          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h2 className="font-display text-base font-semibold text-slate-900">Music & Subtitles</h2>
            <div>
              <label className="text-xs font-medium text-slate-700 block mb-1">
                Licensed background music bed
              </label>
              <select
                value={musicTrack}
                onChange={(e) => setMusicTrack(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {MUSIC_TRACKS.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
              <p className="text-xs text-slate-500 mt-1.5">
                All built-in tracks are freshly synthesized royalty-free ambient beds mixed smoothly beneath your narration.
              </p>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700 block mb-1">Subtitle style</label>
              <select
                value={subtitleStyle}
                onChange={(e) => setSubtitleStyle(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {SUBTITLE_STYLES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <button
              type="button"
              onClick={handleSaveScript}
              className="w-full py-2 px-4 text-sm font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg"
            >
              Save audio settings
            </button>
          </div>
        </div>
      )}

      {/* TAB 4: PREVIEW, EXPORT & LICENSING */}
      {tab === 'export' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Final Preview */}
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-semibold text-slate-900">Regenerated Video Preview</h2>
                {project.outputDuration ? (
                  <span className="font-mono text-xs text-slate-500 tabular-nums">
                    {project.outputWidth}×{project.outputHeight} · {formatDuration(project.outputDuration)} · {formatBytes(project.outputFileSize)}
                  </span>
                ) : null}
              </div>

              {links?.outputStreamUrl ? (
                <div className="rounded-xl overflow-hidden bg-slate-950 border border-slate-200">
                  <video
                    src={links.outputStreamUrl}
                    controls
                    poster={links.thumbnailUrl || undefined}
                    className="w-full max-h-[460px] object-contain"
                  />
                </div>
              ) : (
                <div className="py-16 px-6 text-center bg-slate-50 border border-dashed border-slate-300 rounded-xl">
                  <Film className="w-9 h-9 text-slate-300 mx-auto mb-3" />
                  <p className="font-display text-base font-semibold text-slate-900">Not rendered yet</p>
                  <p className="text-sm text-slate-500 mt-1 max-w-sm mx-auto">
                    Render your storyboard to compose scenes, Ken Burns motion, subtitles, voiceover narration, and licensed music into a downloadable MP4.
                  </p>
                  <button
                    type="button"
                    onClick={handleRenderVideo}
                    disabled={Boolean(busyStage) || storyboard.length === 0}
                    className="mt-5 px-4 py-2 text-sm font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg disabled:opacity-50"
                  >
                    Render Regenerated MP4
                  </button>
                </div>
              )}

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => handleDownloadAsset(links?.outputUrl, 'mp4_tiktok', `zacma-${project.id}.mp4`)}
                  disabled={!links?.outputUrl}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg disabled:opacity-50"
                >
                  <Download className="w-4 h-4" />
                  Download MP4
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadAsset(links?.outputSrtUrl, 'srt', `zacma-${project.id}.srt`)}
                  disabled={!links?.outputSrtUrl}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg disabled:opacity-50"
                >
                  <Download className="w-4 h-4" />
                  Download Subtitles (.srt)
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadAsset(links?.thumbnailUrl, 'thumbnail', `zacma-${project.id}-thumb.jpg`)}
                  disabled={!links?.thumbnailUrl}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg disabled:opacity-50"
                >
                  <Download className="w-4 h-4" />
                  Download Thumbnail
                </button>
              </div>
            </div>

            {/* Social Media Kit & Export Presets */}
            <div className="lg:col-span-5 space-y-6">
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <h2 className="font-display text-base font-semibold text-slate-900">Platform Export Presets</h2>
                <div className="grid grid-cols-2 gap-2.5">
                  {EXPORT_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        setAspectRatio(preset.ratio);
                        if (links?.outputUrl) {
                          void handleDownloadAsset(
                            links.outputUrl,
                            preset.id,
                            `zacma-${preset.id}-${project.id}.mp4`,
                          );
                        } else {
                          showNotice(`Preset selected: ${preset.label} (${preset.ratio}). Render video to download.`);
                        }
                      }}
                      className="text-left p-3 rounded-lg border border-slate-200 hover:border-blue-800 hover:bg-blue-50/40 transition-colors"
                    >
                      <p className="text-xs font-semibold text-slate-900">{preset.label}</p>
                      <p className="text-[11px] font-mono text-slate-500 mt-0.5">{preset.spec}</p>
                    </button>
                  ))}
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <h2 className="font-display text-base font-semibold text-slate-900">Social Publishing Copy</h2>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-medium text-slate-500">Title</span>
                    <button
                      type="button"
                      onClick={() => handleCopy('title', socialTitle)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-blue-800"
                    >
                      {copiedKey === 'title' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      {copiedKey === 'title' ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <input
                    type="text"
                    value={socialTitle}
                    onChange={(e) => setSocialTitle(e.target.value)}
                    className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-medium text-slate-500">Caption</span>
                    <button
                      type="button"
                      onClick={() => handleCopy('caption', socialCaption)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-blue-800"
                    >
                      {copiedKey === 'caption' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      {copiedKey === 'caption' ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <textarea
                    rows={3}
                    value={socialCaption}
                    onChange={(e) => setSocialCaption(e.target.value)}
                    className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-lg resize-none"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-medium text-slate-500">Hashtags</span>
                    <button
                      type="button"
                      onClick={() => handleCopy('tags', hashtagsText)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-blue-800"
                    >
                      {copiedKey === 'tags' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      {copiedKey === 'tags' ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <input
                    type="text"
                    value={hashtagsText}
                    onChange={(e) => setHashtagsText(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs font-mono border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Asset Source & Licensing Record */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-2">
              <FileCheck2 className="w-4 h-4 text-blue-800" />
              <h2 className="font-display text-base font-semibold text-slate-900">
                Asset Source & Licensing Record
              </h2>
            </div>
            {assets.length === 0 ? (
              <p className="p-5 text-sm text-slate-500">
                Asset source and license entries are recorded automatically as you upload, generate storyboards, synthesize narration, and render exports.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 text-xs font-medium text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="px-5 py-2.5">Asset</th>
                      <th className="px-5 py-2.5">Type</th>
                      <th className="px-5 py-2.5">Source</th>
                      <th className="px-5 py-2.5">License</th>
                      <th className="px-5 py-2.5 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {assets.map((a) => (
                      <tr key={a.id}>
                        <td className="px-5 py-3 font-medium text-slate-900">{a.label}</td>
                        <td className="px-5 py-3 text-slate-600 capitalize">{a.assetType.replace('_', ' ')}</td>
                        <td className="px-5 py-3 text-slate-600">{a.source}</td>
                        <td className="px-5 py-3 text-slate-600">{a.licenseType}</td>
                        <td className="px-5 py-3 text-right font-medium text-emerald-700">
                          {a.verified ? 'Logged' : 'Review'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
