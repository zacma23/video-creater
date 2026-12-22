export type UserRole = 'user' | 'admin';
export type PlanTier = 'free' | 'starter' | 'pro' | 'business';
export type ProjectStatus =
  | 'draft'
  | 'uploaded'
  | 'analyzing'
  | 'analyzed'
  | 'regenerating'
  | 'completed'
  | 'failed';

export type ComplianceStatus = 'pending' | 'review_needed' | 'cleared';
export type VideoStyle =
  | 'Cinematic'
  | 'Corporate'
  | 'Documentary'
  | 'Educational'
  | 'Promotional'
  | 'Social Media';
export type AspectRatio = '9:16' | '16:9' | '1:1';
export type AnimationIntensity = 'subtle' | 'balanced' | 'dynamic';
export type TransitionStyle = 'crossfade' | 'cut' | 'slide' | 'zoom';

export interface StoryboardScene {
  sceneNumber: number;
  durationSec: number;
  visualKey: string;
  headline: string;
  narrationLine: string;
  transition: string;
  animationNote: string;
}

export interface CopyrightFlag {
  category: 'music' | 'visual' | 'voice_rights' | 'source_ownership';
  severity: 'low' | 'medium' | 'high';
  reason: string;
  recommendation: string;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
  role: UserRole;
  plan: PlanTier;
  credits: number;
  storageUsedBytes: number;
  videosUploaded: number;
  videosGenerated: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface VideoProject {
  id: string;
  ownerId: string;
  title: string;
  status: ProjectStatus;
  rightsConfirmed: boolean;
  complianceStatus: ComplianceStatus;
  style: VideoStyle;
  aspectRatio: AspectRatio;
  targetDuration: number;
  language: string;
  voiceGender?: 'female' | 'male';
  voiceAccent?: string;
  voiceName?: string;
  speakingSpeed?: number;
  musicTrack?: string;
  subtitleStyle?: string;
  animationIntensity?: AnimationIntensity;
  transitionStyle?: TransitionStyle;
  creativePrompt?: string;
  brandPrimaryColor?: string;
  brandAccentColor?: string;
  brandLogoPath?: string;
  sourceFileName?: string;
  sourceFileSize?: number;
  sourceDuration?: number;
  sourceWidth?: number;
  sourceHeight?: number;
  sourceMimeType?: string;
  sourceAssetId?: string;
  thumbnailUrl?: string;
  outputUrl?: string;
  outputSrtUrl?: string;
  outputFileSize?: number;
  outputWidth?: number;
  outputHeight?: number;
  outputDuration?: number;
  errorMessage?: string;
  topic?: string;
  summary?: string;
  transcript?: string;
  rewrittenScript?: string;
  creativeConcept?: string;
  socialTitle?: string;
  socialCaption?: string;
  hashtags?: string[];
  detectedObjects?: string[];
  copyrightFlags?: CopyrightFlag[];
  storyboard?: StoryboardScene[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProjectAsset {
  id: string;
  projectId: string;
  ownerId: string;
  assetType:
    | 'source_video'
    | 'ai_visual'
    | 'stock_visual'
    | 'uploaded_visual'
    | 'voiceover'
    | 'music'
    | 'logo'
    | 'subtitle'
    | 'thumbnail';
  label: string;
  source: string;
  licenseType: string;
  verified: boolean;
  attribution?: string;
  createdAt?: unknown;
}

export interface ComplianceReport {
  id: string;
  ownerId: string;
  projectId: string;
  category: 'music' | 'visual' | 'voice_rights' | 'source_ownership' | 'content_report';
  severity: 'low' | 'medium' | 'high';
  status: 'open' | 'reviewed' | 'resolved';
  notes: string;
  resolution?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProcessingJob {
  id: string;
  ownerId: string;
  projectId: string;
  jobType: 'analyze' | 'regenerate' | 'render' | 'voiceover';
  status: 'queued' | 'running' | 'completed' | 'failed';
  stage: string;
  progress: number;
  errorMessage?: string;
  attempts: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DownloadLog {
  id: string;
  ownerId: string;
  projectId: string;
  projectTitle: string;
  assetFormat:
    | 'mp4_tiktok'
    | 'mp4_reels'
    | 'mp4_shorts'
    | 'mp4_facebook'
    | 'mp4_landscape'
    | 'mp4_square'
    | 'srt'
    | 'thumbnail';
  fileName: string;
  createdAt?: unknown;
}

export interface PlanConfig {
  id: PlanTier;
  name: string;
  tagline: string;
  monthlyPrice: number;
  monthlyCredits: number;
  maxFileSizeMb: number;
  exportQuality: string;
  watermark: boolean;
  priorityProcessing: boolean;
  teamSeats: number;
  updatedAt?: unknown;
}

export interface ProviderConfig {
  id: string;
  category: 'video_analysis' | 'transcription' | 'scripting' | 'voiceover' | 'visuals' | 'rendering' | 'storage';
  providerName: string;
  modelLabel: string;
  enabled: boolean;
  envVarName: string;
  updatedAt?: unknown;
}

export interface AuditLog {
  id: string;
  actorId: string;
  actorEmail: string;
  action: string;
  target: string;
  level: 'info' | 'warning' | 'error';
  createdAt?: unknown;
}

export interface PaymentRecord {
  id: string;
  ownerId: string;
  plan: PlanTier;
  amountUsd: number;
  creditsGranted: number;
  status: 'paid' | 'pending' | 'refunded';
  reference: string;
  createdAt?: unknown;
}

export interface MediaLinks {
  sourceUrl: string | null;
  outputUrl: string | null;
  outputStreamUrl: string | null;
  outputSrtUrl: string | null;
  thumbnailUrl: string | null;
  sourceThumbUrl: string | null;
  voiceoverUrl: string | null;
  logoUrl: string | null;
  customVisualUrl: string | null;
  frames: string[];
}

export const DEFAULT_PLANS: PlanConfig[] = [
  {
    id: 'free',
    name: 'Free',
    tagline: 'For first-time creators testing workflows',
    monthlyPrice: 0,
    monthlyCredits: 20,
    maxFileSizeMb: 50,
    exportQuality: '720p HD',
    watermark: true,
    priorityProcessing: false,
    teamSeats: 1,
  },
  {
    id: 'starter',
    name: 'Starter',
    tagline: 'For solo creators publishing weekly',
    monthlyPrice: 29,
    monthlyCredits: 120,
    maxFileSizeMb: 150,
    exportQuality: '1080p Full HD',
    watermark: false,
    priorityProcessing: false,
    teamSeats: 1,
  },
  {
    id: 'pro',
    name: 'Pro',
    tagline: 'For growing brands and studios',
    monthlyPrice: 79,
    monthlyCredits: 400,
    maxFileSizeMb: 250,
    exportQuality: '1080p Full HD',
    watermark: false,
    priorityProcessing: true,
    teamSeats: 3,
  },
  {
    id: 'business',
    name: 'Business',
    tagline: 'For agencies and enterprise teams',
    monthlyPrice: 199,
    monthlyCredits: 250000,
    maxFileSizeMb: 250,
    exportQuality: '1080p Full HD',
    watermark: false,
    priorityProcessing: true,
    teamSeats: 15,
  },
];

export const STUDIO_VISUALS = [
  {
    key: 'hero_studio',
    label: 'Production Suite',
    aspect: '16:9',
    url: '/src/assets/images/zacma_hero_studio_1797953738714.jpg',
    license: 'Zacma Original AI Visual',
  },
  {
    key: 'corporate_hq',
    label: 'Corporate Headquarters',
    aspect: '16:9',
    url: '/src/assets/images/scene_corporate_hq_1797953738048.jpg',
    license: 'Zacma Original AI Visual',
  },
  {
    key: 'tech_abstract',
    label: 'Architectural Tech',
    aspect: '16:9',
    url: '/src/assets/images/scene_tech_abstract_1797953739530.jpg',
    license: 'Zacma Original AI Visual',
  },
  {
    key: 'documentary_lab',
    label: 'Documentary Daylight Set',
    aspect: '16:9',
    url: '/src/assets/images/scene_documentary_lab_1797953738676.jpg',
    license: 'Zacma Original AI Visual',
  },
  {
    key: 'product_stage',
    label: 'Product Showcase Stage',
    aspect: '9:16',
    url: '/src/assets/images/scene_product_stage_1797953739820.jpg',
    license: 'Zacma Original AI Visual',
  },
  {
    key: 'social_creator',
    label: 'Creator Desk Studio',
    aspect: '9:16',
    url: '/src/assets/images/scene_social_creator_1797953741710.jpg',
    license: 'Zacma Original AI Visual',
  },
] as const;

export const VIDEO_STYLES: VideoStyle[] = [
  'Cinematic',
  'Corporate',
  'Documentary',
  'Educational',
  'Promotional',
  'Social Media',
];

export const DURATION_OPTIONS = [15, 30, 60, 90, 120];

export const VOICE_OPTIONS = [
  { name: 'Kore', gender: 'female' as const, label: 'Kore — Clear Editorial Female' },
  { name: 'Zephyr', gender: 'female' as const, label: 'Zephyr — Warm Storyteller Female' },
  { name: 'Charon', gender: 'male' as const, label: 'Charon — Deep Broadcast Male' },
  { name: 'Puck', gender: 'male' as const, label: 'Puck — Energetic Creator Male' },
  { name: 'Fenrir', gender: 'male' as const, label: 'Fenrir — Executive Narrator Male' },
];

export const ACCENT_OPTIONS = [
  'Neutral International',
  'American Professional',
  'British Documentary',
  'Calm Warm Narrator',
  'Energetic Social Host',
];

export const MUSIC_TRACKS = [
  'Corporate Pulse',
  'Cinematic Horizon',
  'Minimal Documentary',
  'Upbeat Social',
  'Calm Acoustic Pad',
  'None',
];

export const SUBTITLE_STYLES = [
  'Clean Lower-Third',
  'Editorial Bold',
  'Minimal Caption',
  'Off',
];

export const LANGUAGE_OPTIONS = [
  { code: 'en-US', label: 'English' },
  { code: 'es-ES', label: 'Spanish' },
  { code: 'fr-FR', label: 'French' },
  { code: 'de-DE', label: 'German' },
  { code: 'pt-BR', label: 'Portuguese' },
  { code: 'ar-XA', label: 'Arabic' },
  { code: 'am-ET', label: 'Amharic' },
  { code: 'hi-IN', label: 'Hindi' },
];

export const ADMIN_EMAIL = 'zekimuluken@gmail.com';

export function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  const units = ['B', 'KB', 'MB', 'GB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

export function formatDuration(seconds?: number): string {
  if (!seconds || seconds <= 0) return '0:00';
  const s = Math.round(seconds);
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

export function formatTimestamp(value: unknown): string {
  if (!value) return 'Just now';
  if (typeof value === 'object' && value !== null && 'toDate' in value) {
    const d = (value as { toDate: () => Date }).toDate();
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }
  if (typeof value === 'string') {
    const d = new Date(value);
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    }
  }
  return 'Recent';
}
