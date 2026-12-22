import crypto from 'node:crypto';

export interface AsyncJobRecord {
  id: string;
  ownerId: string;
  projectId: string;
  jobType: 'analyze' | 'regenerate' | 'render' | 'voiceover';
  status: 'queued' | 'running' | 'completed' | 'failed';
  stage: string;
  progress: number;
  errorMessage?: string;
  result?: unknown;
  createdAt: number;
  updatedAt: number;
}

const jobs = new Map<string, AsyncJobRecord>();

export function createJob(
  ownerId: string,
  projectId: string,
  jobType: AsyncJobRecord['jobType'],
  initialStage: string,
): AsyncJobRecord {
  const id = `job_${crypto.randomBytes(8).toString('hex')}`;
  const now = Date.now();
  const record: AsyncJobRecord = {
    id,
    ownerId,
    projectId,
    jobType,
    status: 'queued',
    stage: initialStage,
    progress: 5,
    createdAt: now,
    updatedAt: now,
  };
  jobs.set(id, record);
  // Retain up to 500 recent jobs in memory
  if (jobs.size > 500) {
    const oldest = jobs.keys().next().value;
    if (oldest) jobs.delete(oldest);
  }
  return record;
}

export function updateJob(
  id: string,
  patch: Partial<Pick<AsyncJobRecord, 'status' | 'stage' | 'progress' | 'errorMessage' | 'result'>>,
): void {
  const existing = jobs.get(id);
  if (!existing) return;
  Object.assign(existing, patch, { updatedAt: Date.now() });
}

export function getJobForUser(id: string, ownerId: string): AsyncJobRecord | null {
  const job = jobs.get(id);
  if (!job || job.ownerId !== ownerId) return null;
  return job;
}
