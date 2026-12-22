import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  ADMIN_EMAIL,
  DEFAULT_PLANS,
  type AuditLog,
  type ComplianceReport,
  type DownloadLog,
  type PaymentRecord,
  type PlanConfig,
  type PlanTier,
  type ProcessingJob,
  type ProjectAsset,
  type ProviderConfig,
  type UserProfile,
  type VideoProject,
} from '../types/studio';
import { db, handleFirestoreError, OperationType } from './firebase';

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
}

function cleanStr(val: string | undefined, maxLen: number): string {
  return (val || '').trim().slice(0, maxLen);
}

export async function ensureUserProfile(user: {
  uid: string;
  displayName: string | null;
  email: string | null;
  photoURL: string | null;
  emailVerified: boolean;
}): Promise<UserProfile> {
  const path = `users/${user.uid}`;
  try {
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
    const isAdminEmail = user.emailVerified && user.email === ADMIN_EMAIL;
    if (snap.exists()) {
      const existing = snap.data() as UserProfile;
      if (isAdminEmail && ((existing.credits || 0) < 250000 || existing.plan !== 'business' || existing.role !== 'admin')) {
        const nextCredits = Math.max(existing.credits || 0, 250000);
        await updateDoc(ref, {
          role: 'admin',
          plan: 'business',
          credits: nextCredits,
          updatedAt: serverTimestamp(),
        });
        return {
          ...existing,
          role: 'admin',
          plan: 'business',
          credits: nextCredits,
        };
      }
      return existing;
    }
    const profile: UserProfile = {
      uid: user.uid,
      displayName: cleanStr(user.displayName || user.email?.split('@')[0] || 'Creator', 120),
      email: cleanStr(user.email || '', 254),
      ...(user.photoURL ? { photoURL: cleanStr(user.photoURL, 1000) } : {}),
      role: isAdminEmail ? 'admin' : 'user',
      plan: isAdminEmail ? 'business' : 'free',
      credits: isAdminEmail ? 250000 : 20,
      storageUsedBytes: 0,
      videosUploaded: 0,
      videosGenerated: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, profile);
    return profile;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateUserCounters(
  uid: string,
  patch: Partial<Pick<UserProfile, 'credits' | 'storageUsedBytes' | 'videosUploaded' | 'videosGenerated' | 'displayName'>>,
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      ...patch,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function listUserProjects(uid: string): Promise<VideoProject[]> {
  const path = 'projects';
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as VideoProject);
  } catch {
    // Fallback without orderBy if composite index is still warming up
    try {
      const q = query(collection(db, path), where('ownerId', '==', uid), limit(50));
      const snap = await getDocs(q);
      return snap.docs.map((d) => d.data() as VideoProject);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, path);
    }
  }
}

export async function createVideoProject(
  uid: string,
  input: Partial<VideoProject> & { title: string },
): Promise<VideoProject> {
  const id = makeId('prj');
  const path = `projects/${id}`;
  const trimmedPrompt = cleanStr(input.creativePrompt, 1200);
  const docData: VideoProject = {
    id,
    ownerId: uid,
    title: cleanStr(input.title || 'Untitled Video Project', 160),
    status: 'draft',
    rightsConfirmed: Boolean(input.rightsConfirmed),
    complianceStatus: 'pending',
    style: input.style || 'Social Media',
    aspectRatio: input.aspectRatio || '9:16',
    targetDuration: Math.max(5, Math.min(300, Number(input.targetDuration) || 30)),
    language: cleanStr(input.language || 'English', 40),
    ...(trimmedPrompt ? { creativePrompt: trimmedPrompt } : {}),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'projects', id), docData);
    return docData;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

const ALLOWED_PROJECT_UPDATE_KEYS = new Set([
  'title', 'status', 'rightsConfirmed', 'complianceStatus',
  'style', 'aspectRatio', 'targetDuration', 'language',
  'voiceGender', 'voiceAccent', 'voiceName', 'speakingSpeed',
  'musicTrack', 'subtitleStyle', 'animationIntensity', 'transitionStyle',
  'creativePrompt', 'brandPrimaryColor', 'brandAccentColor', 'brandLogoPath',
  'sourceFileName', 'sourceFileSize', 'sourceDuration', 'sourceWidth', 'sourceHeight',
  'sourceMimeType', 'sourceAssetId', 'thumbnailUrl', 'outputUrl', 'outputSrtUrl',
  'outputFileSize', 'outputWidth', 'outputHeight', 'outputDuration',
  'errorMessage', 'topic', 'summary', 'transcript', 'rewrittenScript',
  'creativeConcept', 'socialTitle', 'socialCaption',
  'hashtags', 'detectedObjects', 'copyrightFlags', 'storyboard',
]);

const PROJECT_STRING_LIMITS: Record<string, number> = {
  title: 160,
  language: 40,
  voiceAccent: 60,
  voiceName: 40,
  musicTrack: 80,
  subtitleStyle: 60,
  creativePrompt: 1200,
  brandPrimaryColor: 20,
  brandAccentColor: 20,
  brandLogoPath: 300,
  sourceFileName: 255,
  sourceMimeType: 80,
  sourceAssetId: 128,
  thumbnailUrl: 1000,
  outputUrl: 1000,
  outputSrtUrl: 1000,
  errorMessage: 1000,
  topic: 200,
  summary: 2000,
  transcript: 8000,
  rewrittenScript: 6000,
  creativeConcept: 2000,
  socialTitle: 200,
  socialCaption: 2000,
};

const PROJECT_NUMBER_LIMITS: Record<string, [number, number]> = {
  targetDuration: [5, 300],
  speakingSpeed: [0.5, 2.0],
  sourceFileSize: [0, 10737418240],
  sourceDuration: [0, 14400],
  sourceWidth: [0, 16384],
  sourceHeight: [0, 16384],
  outputFileSize: [0, 10737418240],
  outputWidth: [0, 16384],
  outputHeight: [0, 16384],
  outputDuration: [0, 14400],
};

const PROJECT_ARRAY_LIMITS: Record<string, number> = {
  hashtags: 30,
  detectedObjects: 40,
  copyrightFlags: 30,
  storyboard: 24,
};

export async function updateVideoProject(
  projectId: string,
  patch: Partial<VideoProject>,
): Promise<void> {
  const path = `projects/${projectId}`;
  // Strip immutable/unknown/undefined keys and clamp values to match Firestore security rules
  const safePatch: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined || !ALLOWED_PROJECT_UPDATE_KEYS.has(key)) continue;
    if (key in PROJECT_STRING_LIMITS) {
      const cleaned = cleanStr(String(value ?? ''), PROJECT_STRING_LIMITS[key]);
      if ((key === 'title' || key === 'language') && cleaned.length === 0) continue;
      safePatch[key] = cleaned;
    } else if (key in PROJECT_NUMBER_LIMITS) {
      const [minVal, maxVal] = PROJECT_NUMBER_LIMITS[key];
      const num = Number(value);
      safePatch[key] = Number.isFinite(num) ? Math.min(maxVal, Math.max(minVal, num)) : minVal;
    } else if (key in PROJECT_ARRAY_LIMITS) {
      if (Array.isArray(value)) {
        safePatch[key] = value.slice(0, PROJECT_ARRAY_LIMITS[key]);
      }
    } else {
      safePatch[key] = value;
    }
  }
  safePatch.updatedAt = serverTimestamp();

  try {
    await updateDoc(doc(db, 'projects', projectId), safePatch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteVideoProject(projectId: string): Promise<void> {
  const path = `projects/${projectId}`;
  try {
    await deleteDoc(doc(db, 'projects', projectId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function addProjectAsset(
  ownerId: string,
  projectId: string,
  asset: Omit<ProjectAsset, 'id' | 'ownerId' | 'projectId' | 'createdAt'>,
): Promise<ProjectAsset> {
  const id = makeId('ast');
  const path = `projects/${projectId}/assets/${id}`;
  const docData: ProjectAsset = {
    id,
    projectId,
    ownerId,
    assetType: asset.assetType,
    label: cleanStr(asset.label, 160),
    source: cleanStr(asset.source, 240),
    licenseType: cleanStr(asset.licenseType, 120),
    verified: Boolean(asset.verified),
    ...(asset.attribution ? { attribution: cleanStr(asset.attribution, 300) } : {}),
    createdAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'projects', projectId, 'assets', id), docData);
    return docData;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function listProjectAssets(ownerId: string, projectId: string): Promise<ProjectAsset[]> {
  const path = `projects/${projectId}/assets`;
  try {
    const q = query(
      collection(db, 'projects', projectId, 'assets'),
      where('ownerId', '==', ownerId),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as ProjectAsset);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createComplianceReport(
  ownerId: string,
  input: Omit<ComplianceReport, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
): Promise<void> {
  const id = makeId('cmp');
  const path = `complianceReports/${id}`;
  try {
    await setDoc(doc(db, 'complianceReports', id), {
      id,
      ownerId,
      projectId: input.projectId,
      category: input.category,
      severity: input.severity,
      status: input.status,
      notes: cleanStr(input.notes, 1000),
      ...(input.resolution ? { resolution: cleanStr(input.resolution, 600) } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function listComplianceReports(uid: string, isAdmin: boolean): Promise<ComplianceReport[]> {
  const path = 'complianceReports';
  try {
    const q = isAdmin
      ? query(collection(db, path), limit(100))
      : query(collection(db, path), where('ownerId', '==', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as ComplianceReport);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function resolveComplianceReport(
  reportId: string,
  status: 'reviewed' | 'resolved',
  resolution: string,
): Promise<void> {
  const path = `complianceReports/${reportId}`;
  try {
    await updateDoc(doc(db, 'complianceReports', reportId), {
      status,
      resolution: cleanStr(resolution, 600),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function recordProcessingJob(
  ownerId: string,
  projectId: string,
  jobType: ProcessingJob['jobType'],
  status: ProcessingJob['status'],
  stage: string,
  progress: number,
  errorMessage?: string,
  jobId?: string,
): Promise<string> {
  const id = jobId || makeId('job');
  const path = `processingJobs/${id}`;
  try {
    const ref = doc(db, 'processingJobs', id);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        status,
        stage: cleanStr(stage, 120),
        progress: Math.max(0, Math.min(100, Math.round(progress))),
        ...(errorMessage ? { errorMessage: cleanStr(errorMessage, 500) } : {}),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        id,
        ownerId,
        projectId,
        jobType,
        status,
        stage: cleanStr(stage, 120),
        progress: Math.max(0, Math.min(100, Math.round(progress))),
        ...(errorMessage ? { errorMessage: cleanStr(errorMessage, 500) } : {}),
        attempts: 1,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch {
    return id;
  }
}

export async function listProcessingJobs(uid: string, isAdmin: boolean): Promise<ProcessingJob[]> {
  const path = 'processingJobs';
  try {
    const q = isAdmin
      ? query(collection(db, path), limit(100))
      : query(collection(db, path), where('ownerId', '==', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as ProcessingJob);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function logDownload(
  ownerId: string,
  projectId: string,
  projectTitle: string,
  assetFormat: DownloadLog['assetFormat'],
  fileName: string,
): Promise<void> {
  const id = makeId('dl');
  const path = `downloadLogs/${id}`;
  try {
    await setDoc(doc(db, 'downloadLogs', id), {
      id,
      ownerId,
      projectId,
      projectTitle: cleanStr(projectTitle, 160),
      assetFormat,
      fileName: cleanStr(fileName, 200),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function listDownloadLogs(uid: string, isAdmin: boolean): Promise<DownloadLog[]> {
  const path = 'downloadLogs';
  try {
    const q = isAdmin
      ? query(collection(db, path), limit(100))
      : query(collection(db, path), where('ownerId', '==', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as DownloadLog);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function listPlanConfigs(): Promise<PlanConfig[]> {
  const path = 'planConfigs';
  try {
    const snap = await getDocs(query(collection(db, path), limit(10)));
    if (snap.empty) return DEFAULT_PLANS;
    const map = new Map<string, PlanConfig>();
    DEFAULT_PLANS.forEach((p) => map.set(p.id, p));
    snap.docs.forEach((d) => {
      const cfg = d.data() as PlanConfig;
      map.set(cfg.id, cfg);
    });
    return ['free', 'starter', 'pro', 'business'].map((id) => map.get(id)!);
  } catch {
    return DEFAULT_PLANS;
  }
}

export async function savePlanConfig(plan: PlanConfig): Promise<void> {
  const path = `planConfigs/${plan.id}`;
  try {
    await setDoc(doc(db, 'planConfigs', plan.id), {
      ...plan,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function writeAuditLog(
  actorId: string,
  actorEmail: string,
  action: string,
  target: string,
  level: AuditLog['level'] = 'info',
): Promise<void> {
  const id = makeId('log');
  try {
    await setDoc(doc(db, 'auditLogs', id), {
      id,
      actorId,
      actorEmail: cleanStr(actorEmail, 254),
      action: cleanStr(action, 120),
      target: cleanStr(target, 160),
      level,
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking audit log write
  }
}

// Admin queries
export async function adminListUsers(): Promise<UserProfile[]> {
  const path = 'users';
  try {
    const snap = await getDocs(query(collection(db, path), limit(100)));
    return snap.docs.map((d) => d.data() as UserProfile);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function adminListAllProjects(): Promise<VideoProject[]> {
  const path = 'projects';
  try {
    const snap = await getDocs(query(collection(db, path), limit(100)));
    return snap.docs.map((d) => d.data() as VideoProject);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function adminUpdateUserPlanCredits(
  targetUid: string,
  plan: PlanTier,
  credits: number,
  role: UserProfile['role'],
): Promise<void> {
  const path = `users/${targetUid}`;
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      plan,
      credits: Math.max(0, Math.min(1000000, Math.round(credits))),
      role,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function adminListProviderConfigs(): Promise<ProviderConfig[]> {
  const path = 'providerConfigs';
  try {
    const snap = await getDocs(query(collection(db, path), limit(40)));
    return snap.docs.map((d) => d.data() as ProviderConfig);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function adminSaveProviderConfig(cfg: Omit<ProviderConfig, 'updatedAt'>): Promise<void> {
  const path = `providerConfigs/${cfg.id}`;
  try {
    await setDoc(doc(db, 'providerConfigs', cfg.id), {
      ...cfg,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function adminListAuditLogs(): Promise<AuditLog[]> {
  const path = 'auditLogs';
  try {
    const snap = await getDocs(query(collection(db, path), limit(100)));
    return snap.docs.map((d) => d.data() as AuditLog);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function listPayments(uid: string, isAdmin: boolean): Promise<PaymentRecord[]> {
  const path = 'payments';
  try {
    const q = isAdmin
      ? query(collection(db, path), limit(100))
      : query(collection(db, path), where('ownerId', '==', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as PaymentRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function adminCreatePayment(
  ownerId: string,
  plan: PlanTier,
  amountUsd: number,
  creditsGranted: number,
  reference: string,
): Promise<void> {
  const id = makeId('pay');
  const path = `payments/${id}`;
  try {
    await setDoc(doc(db, 'payments', id), {
      id,
      ownerId,
      plan,
      amountUsd,
      creditsGranted,
      status: 'paid',
      reference: cleanStr(reference, 120),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}
