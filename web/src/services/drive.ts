import type { Job, TrackMetadata } from '../types';
import { AuthExpiredError, type CreateJobInput, type StorageService } from './storage';

const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';
const FOLDER_MIME = 'application/vnd.google-apps.folder';

interface DriveFile {
  id: string;
  name: string;
  mimeType?: string;
  modifiedTime?: string;
}

interface WorkspaceFolders {
  rootId: string;
  jobsId: string;
  tracksId: string;
  uploadsId: string;
  configId: string;
}

function generateId(prefix: string): string {
  const now = new Date();
  const ts = now
    .toISOString()
    .replace(/[-:T.Z]/g, '')
    .slice(0, 14);
  const rand = Math.random().toString(36).slice(2, 6);
  return `${prefix}_${ts}_${rand}`;
}

export class DriveStorageService implements StorageService {
  readonly isDemo = false;
  private readonly getAccessToken: () => string;
  private folders: WorkspaceFolders | null = null;
  private trackFolderCache = new Map<string, string>();
  private jobFileIdCache = new Map<string, string>();

  constructor(getAccessToken: () => string) {
    this.getAccessToken = getAccessToken;
  }

  private async request(url: string, init?: RequestInit): Promise<Response> {
    const token = this.getAccessToken();
    const headers = new Headers(init?.headers);
    headers.set('Authorization', `Bearer ${token}`);

    const res = await fetch(url, { ...init, headers });
    if (res.status === 401) {
      throw new AuthExpiredError();
    }
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`Google Drive API error (${res.status}): ${text.slice(0, 200)}`);
    }
    return res;
  }

  private async queryFiles(q: string, fields = 'files(id,name,mimeType,modifiedTime)'): Promise<DriveFile[]> {
    const params = new URLSearchParams({
      q: `${q} and trashed = false`,
      fields,
      pageSize: '200',
      orderBy: 'modifiedTime desc',
    });
    const res = await this.request(`${DRIVE_API}/files?${params.toString()}`);
    const data = (await res.json()) as { files?: DriveFile[] };
    return data.files ?? [];
  }

  private async findOrCreateFolder(name: string, parentId?: string): Promise<string> {
    const parentClause = parentId ? ` and '${parentId}' in parents` : ` and 'root' in parents`;
    const files = await this.queryFiles(
      `name = '${name.replace(/'/g, "\\'")}' and mimeType = '${FOLDER_MIME}'${parentClause}`,
      'files(id,name)',
    );
    if (files.length > 0) {
      return files[0].id;
    }
    const body: Record<string, unknown> = {
      name,
      mimeType: FOLDER_MIME,
    };
    if (parentId) {
      body.parents = [parentId];
    }
    const res = await this.request(`${DRIVE_API}/files?fields=id`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const created = (await res.json()) as { id: string };
    return created.id;
  }

  async initWorkspace(): Promise<void> {
    if (this.folders) return;
    const rootId = await this.findOrCreateFolder('MusicAnalyzer');
    const [jobsId, tracksId, uploadsId, configId] = await Promise.all([
      this.findOrCreateFolder('jobs', rootId),
      this.findOrCreateFolder('tracks', rootId),
      this.findOrCreateFolder('uploads', rootId),
      this.findOrCreateFolder('config', rootId),
    ]);
    this.folders = { rootId, jobsId, tracksId, uploadsId, configId };
  }

  private async ensureFolders(): Promise<WorkspaceFolders> {
    if (!this.folders) {
      await this.initWorkspace();
    }
    return this.folders!;
  }

  private async readJsonFile<T>(fileId: string): Promise<T> {
    const res = await this.request(`${DRIVE_API}/files/${fileId}?alt=media`);
    return (await res.json()) as T;
  }

  private async writeJsonFile(
    parentId: string,
    fileName: string,
    data: unknown,
    existingFileId?: string,
  ): Promise<string> {
    const content = JSON.stringify(data, null, 2);
    if (existingFileId) {
      await this.request(`${DRIVE_UPLOAD_API}/files/${existingFileId}?uploadType=media`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: content,
      });
      return existingFileId;
    }

    const boundary = `music_analyzer_${Date.now()}`;
    const metadata = JSON.stringify({
      name: fileName,
      mimeType: 'application/json',
      parents: [parentId],
    });
    const multipartBody =
      `--${boundary}\r\n` +
      `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
      `${metadata}\r\n` +
      `--${boundary}\r\n` +
      `Content-Type: application/json\r\n\r\n` +
      `${content}\r\n` +
      `--${boundary}--`;

    const res = await this.request(`${DRIVE_UPLOAD_API}/files?uploadType=multipart&fields=id`, {
      method: 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body: multipartBody,
    });
    const created = (await res.json()) as { id: string };
    return created.id;
  }

  private async uploadBinaryFile(
    parentId: string,
    fileName: string,
    file: File,
    onProgress?: (percent: number) => void,
  ): Promise<string> {
    onProgress?.(5);
    const initRes = await this.request(`${DRIVE_UPLOAD_API}/files?uploadType=resumable&fields=id`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': file.type || 'application/octet-stream',
        'X-Upload-Content-Length': String(file.size),
      },
      body: JSON.stringify({
        name: fileName,
        parents: [parentId],
      }),
    });

    const uploadUrl = initRes.headers.get('Location');
    if (!uploadUrl) {
      throw new Error('Drive resumable upload location was not returned.');
    }

    onProgress?.(35);
    const putRes = await fetch(uploadUrl, {
      method: 'PUT',
      headers: {
        'Content-Type': file.type || 'application/octet-stream',
      },
      body: file,
    });
    if (!putRes.ok) {
      throw new Error(`ファイルのアップロードに失敗しました (HTTP ${putRes.status})`);
    }
    onProgress?.(100);
    const uploaded = (await putRes.json()) as { id: string };
    return uploaded.id;
  }

  async listTracks(): Promise<TrackMetadata[]> {
    const folders = await this.ensureFolders();
    const trackFolders = await this.queryFiles(
      `'${folders.tracksId}' in parents and mimeType = '${FOLDER_MIME}'`,
      'files(id,name,modifiedTime)',
    );

    const results = await Promise.all(
      trackFolders.map(async (folder) => {
        this.trackFolderCache.set(folder.name, folder.id);
        try {
          const metaFiles = await this.queryFiles(
            `'${folder.id}' in parents and name = 'metadata.json'`,
            'files(id,name)',
          );
          if (metaFiles.length === 0) return null;
          return await this.readJsonFile<TrackMetadata>(metaFiles[0].id);
        } catch {
          return null;
        }
      }),
    );

    return results
      .filter((t): t is TrackMetadata => t !== null)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  private async resolveTrackFolderId(trackId: string): Promise<string> {
    const cached = this.trackFolderCache.get(trackId);
    if (cached) return cached;
    const folders = await this.ensureFolders();
    const matches = await this.queryFiles(
      `'${folders.tracksId}' in parents and name = '${trackId.replace(/'/g, "\\'")}' and mimeType = '${FOLDER_MIME}'`,
      'files(id,name)',
    );
    if (matches.length === 0) {
      throw new Error(`トラックフォルダが見つかりません: ${trackId}`);
    }
    this.trackFolderCache.set(trackId, matches[0].id);
    return matches[0].id;
  }

  async getTrackMetadata(trackId: string): Promise<TrackMetadata> {
    const folderId = await this.resolveTrackFolderId(trackId);
    const metaFiles = await this.queryFiles(
      `'${folderId}' in parents and name = 'metadata.json'`,
      'files(id,name)',
    );
    if (metaFiles.length === 0) {
      throw new Error(`metadata.json が見つかりません: ${trackId}`);
    }
    return this.readJsonFile<TrackMetadata>(metaFiles[0].id);
  }

  async saveTrackMetadata(metadata: TrackMetadata): Promise<TrackMetadata> {
    const folderId = await this.resolveTrackFolderId(metadata.id);
    const updated: TrackMetadata = {
      ...metadata,
      updatedAt: new Date().toISOString(),
    };
    const metaFiles = await this.queryFiles(
      `'${folderId}' in parents and name = 'metadata.json'`,
      'files(id,name)',
    );
    await this.writeJsonFile(folderId, 'metadata.json', updated, metaFiles[0]?.id);
    return updated;
  }

  async deleteTrack(trackId: string): Promise<void> {
    const folderId = await this.resolveTrackFolderId(trackId);
    await this.request(`${DRIVE_API}/files/${folderId}`, { method: 'DELETE' });
    this.trackFolderCache.delete(trackId);
  }

  async fetchStemAudio(
    trackId: string,
    fileName: string,
    onProgress?: (loaded: number, total: number) => void,
  ): Promise<ArrayBuffer> {
    const folderId = await this.resolveTrackFolderId(trackId);
    const files = await this.queryFiles(
      `'${folderId}' in parents and name = '${fileName.replace(/'/g, "\\'")}'`,
      'files(id,name)',
    );
    if (files.length === 0) {
      throw new Error(`ステム音声ファイルが見つかりません: ${fileName}`);
    }
    const res = await this.request(`${DRIVE_API}/files/${files[0].id}?alt=media`);
    const total = Number(res.headers.get('Content-Length') || 0);
    if (!res.body || !onProgress) {
      const buf = await res.arrayBuffer();
      onProgress?.(buf.byteLength, buf.byteLength);
      return buf;
    }

    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let loaded = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        loaded += value.byteLength;
        onProgress(loaded, total || loaded);
      }
    }
    const combined = new Uint8Array(loaded);
    let offset = 0;
    for (const chunk of chunks) {
      combined.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return combined.buffer;
  }

  async listJobs(): Promise<Job[]> {
    const folders = await this.ensureFolders();
    const files = await this.queryFiles(
      `'${folders.jobsId}' in parents and mimeType = 'application/json'`,
      'files(id,name,modifiedTime)',
    );
    const jobs = await Promise.all(
      files.map(async (f) => {
        try {
          const job = await this.readJsonFile<Job>(f.id);
          this.jobFileIdCache.set(job.id, f.id);
          return job;
        } catch {
          return null;
        }
      }),
    );
    return jobs
      .filter((j): j is Job => j !== null)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async createJob(input: CreateJobInput): Promise<Job> {
    const folders = await this.ensureFolders();
    const jobId = generateId('job');
    const now = new Date().toISOString();

    let uploadFileId: string | null = null;
    let uploadFileName: string | null = null;
    let title = input.title?.trim() || '';

    if (input.sourceType === 'upload') {
      const extMatch = input.file.name.match(/\.([a-zA-Z0-9]+)$/);
      const ext = extMatch ? extMatch[1].toLowerCase() : 'wav';
      uploadFileName = `${jobId}.${ext}`;
      uploadFileId = await this.uploadBinaryFile(
        folders.uploadsId,
        uploadFileName,
        input.file,
        input.onUploadProgress,
      );
      if (!title) {
        title = input.file.name.replace(/\.[^.]+$/, '');
      }
    }

    const job: Job = {
      id: jobId,
      sourceType: input.sourceType,
      youtubeUrl: input.sourceType === 'youtube' ? input.youtubeUrl.trim() : null,
      uploadFileId,
      uploadFileName,
      title: title || (input.sourceType === 'youtube' ? 'YouTube 楽曲（取得待ち）' : 'Untitled'),
      preset: input.preset,
      status: 'pending',
      progress: 0,
      progressMessage: '待機中（Colab ワーカー起動待ち）',
      trackId: null,
      error: null,
      createdAt: now,
      updatedAt: now,
    };

    const fileId = await this.writeJsonFile(folders.jobsId, `${jobId}.json`, job);
    this.jobFileIdCache.set(jobId, fileId);
    return job;
  }

  async retryJob(job: Job): Promise<Job> {
    const folders = await this.ensureFolders();
    const updated: Job = {
      ...job,
      status: 'pending',
      progress: 0,
      progressMessage: '再試行待機中',
      error: null,
      updatedAt: new Date().toISOString(),
    };
    let fileId = this.jobFileIdCache.get(job.id);
    if (!fileId) {
      const files = await this.queryFiles(
        `'${folders.jobsId}' in parents and name = '${job.id}.json'`,
        'files(id,name)',
      );
      fileId = files[0]?.id;
    }
    const savedId = await this.writeJsonFile(folders.jobsId, `${job.id}.json`, updated, fileId);
    this.jobFileIdCache.set(job.id, savedId);
    return updated;
  }

  async deleteJob(jobId: string): Promise<void> {
    const folders = await this.ensureFolders();
    let fileId = this.jobFileIdCache.get(jobId);
    if (!fileId) {
      const files = await this.queryFiles(
        `'${folders.jobsId}' in parents and name = '${jobId}.json'`,
        'files(id,name)',
      );
      fileId = files[0]?.id;
    }
    if (fileId) {
      await this.request(`${DRIVE_API}/files/${fileId}`, { method: 'DELETE' });
      this.jobFileIdCache.delete(jobId);
    }
  }
}
