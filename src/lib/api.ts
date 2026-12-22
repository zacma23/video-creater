import { auth } from './firebase';

async function getBearerHeaders(extra?: Record<string, string>): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in to continue.');
  }
  const token = await user.getIdToken();
  return {
    Authorization: `Bearer ${token}`,
    ...(extra || {}),
  };
}

export async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const isFormData = options.body instanceof FormData;
  const headers = await getBearerHeaders(
    isFormData ? undefined : { 'Content-Type': 'application/json' },
  );
  const res = await fetch(url, {
    ...options,
    headers: {
      ...headers,
      ...((options.headers as Record<string, string>) || {}),
    },
  });
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const data = (await res.json()) as { error?: string };
      if (data.error) msg = data.error;
    } catch {
      // ignore json parse failure
    }
    throw new Error(msg);
  }
  return (await res.json()) as T;
}

export async function apiFetchBlob(url: string, options: RequestInit = {}): Promise<Blob> {
  const headers = await getBearerHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch(url, {
    ...options,
    headers: {
      ...headers,
      ...((options.headers as Record<string, string>) || {}),
    },
  });
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const data = (await res.json()) as { error?: string };
      if (data.error) msg = data.error;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  return res.blob();
}

export interface UploadCompleteResponse {
  ok: boolean;
  metadata: {
    fileName: string;
    fileSize: number;
    duration: number;
    width: number;
    height: number;
    codec: string;
    hasAudio: boolean;
    mimeType: string;
  };
  links: {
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
  };
}

const CHUNK_SIZE = 4 * 1024 * 1024; // 4 MB resumable chunks

export async function uploadVideoInChunks(
  projectId: string,
  file: File,
  onProgress: (percent: number, detail: string) => void,
): Promise<UploadCompleteResponse> {
  const uploadId = `up_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const totalChunks = Math.max(1, Math.ceil(file.size / CHUNK_SIZE));

  for (let i = 0; i < totalChunks; i++) {
    const start = i * CHUNK_SIZE;
    const end = Math.min(file.size, start + CHUNK_SIZE);
    const chunkBlob = file.slice(start, end);

    const form = new FormData();
    form.append('uploadId', uploadId);
    form.append('projectId', projectId);
    form.append('fileName', file.name);
    form.append('chunkIndex', String(i));
    form.append('totalChunks', String(totalChunks));
    form.append('totalSize', String(file.size));
    form.append('chunk', chunkBlob, file.name);

    const headers = await getBearerHeaders();
    const res = await fetch('/api/uploads/chunk', {
      method: 'POST',
      headers,
      body: form,
    });
    if (!res.ok) {
      let msg = 'Upload interrupted.';
      try {
        const body = (await res.json()) as { error?: string };
        if (body.error) msg = body.error;
      } catch {
        // ignore
      }
      throw new Error(msg);
    }

    const pct = Math.min(90, Math.round(((i + 1) / totalChunks) * 90));
    onProgress(pct, `Uploading chunk ${i + 1} of ${totalChunks}`);
  }

  onProgress(93, 'Inspecting video metadata and generating preview frame');
  const complete = await apiFetch<UploadCompleteResponse>('/api/uploads/complete', {
    method: 'POST',
    body: JSON.stringify({
      uploadId,
      projectId,
      fileName: file.name,
      totalChunks,
    }),
  });
  onProgress(100, 'Upload complete');
  return complete;
}

export interface JobPollResult<T = Record<string, unknown>> {
  id: string;
  status: 'queued' | 'running' | 'completed' | 'failed';
  stage: string;
  progress: number;
  errorMessage?: string;
  result?: T;
}

export async function pollJobUntilDone<T = Record<string, unknown>>(
  jobId: string,
  onUpdate: (job: JobPollResult<T>) => void,
  intervalMs = 1500,
): Promise<JobPollResult<T>> {
  for (let i = 0; i < 180; i++) {
    const job = await apiFetch<JobPollResult<T>>(`/api/jobs/${jobId}`);
    onUpdate(job);
    if (job.status === 'completed' || job.status === 'failed') {
      return job;
    }
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new Error('Processing timed out. Please retry the task.');
}
