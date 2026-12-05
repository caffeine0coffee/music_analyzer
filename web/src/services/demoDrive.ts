import type { Job, TrackMetadata } from '../types';
import { generateDemoStemWav } from '../utils/synthDemoAudio';
import type { CreateJobInput, StorageService } from './storage';

const DEMO_TRACKS: TrackMetadata[] = [
  {
    id: 'trk_demo_midnight_groove',
    jobId: 'job_demo_midnight_groove',
    title: 'Midnight City Groove (Demo)',
    artist: 'Studio Session Band',
    sourceType: 'youtube',
    sourceUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    thumbnailUrl: null,
    duration: 12.0,
    sampleRate: 22050,
    preset: 'detailed',
    bpm: 120,
    stems: [
      { name: 'vocals', label: 'Vocals', fileName: 'vocals.flac', color: '#f43f5e' },
      { name: 'drums', label: 'Drums', fileName: 'drums.flac', color: '#f59e0b' },
      { name: 'bass', label: 'Bass', fileName: 'bass.flac', color: '#10b981' },
      { name: 'guitar', label: 'Guitar', fileName: 'guitar.flac', color: '#3b82f6' },
      { name: 'piano', label: 'Piano', fileName: 'piano.flac', color: '#8b5cf6' },
      { name: 'brass', label: 'Brass', fileName: 'brass.flac', color: '#eab308' },
      { name: 'strings', label: 'Strings', fileName: 'strings.flac', color: '#ec4899' },
      { name: 'other', label: 'Other', fileName: 'other.flac', color: '#64748b' },
    ],
    sections: [
      { id: 'sec_1', label: 'intro', start: 0.0, end: 3.0 },
      { id: 'sec_2', label: 'verse', start: 3.0, end: 6.0 },
      { id: 'sec_3', label: 'chorus', start: 6.0, end: 10.0 },
      { id: 'sec_4', label: 'outro', start: 10.0, end: 12.0 },
    ],
    createdAt: '2026-12-06T00:10:00Z',
    updatedAt: '2026-12-06T00:10:00Z',
  },
  {
    id: 'trk_demo_acoustic_morning',
    jobId: 'job_demo_acoustic_morning',
    title: 'Acoustic Morning (Demo)',
    artist: 'Unplugged Trio',
    sourceType: 'upload',
    sourceUrl: null,
    thumbnailUrl: null,
    duration: 10.0,
    sampleRate: 22050,
    preset: 'standard',
    bpm: 96,
    stems: [
      { name: 'vocals', label: 'Vocals', fileName: 'vocals.flac', color: '#f43f5e' },
      { name: 'drums', label: 'Drums', fileName: 'drums.flac', color: '#f59e0b' },
      { name: 'bass', label: 'Bass', fileName: 'bass.flac', color: '#10b981' },
      { name: 'guitar', label: 'Guitar', fileName: 'guitar.flac', color: '#3b82f6' },
      { name: 'piano', label: 'Piano', fileName: 'piano.flac', color: '#8b5cf6' },
      { name: 'other', label: 'Other', fileName: 'other.flac', color: '#64748b' },
    ],
    sections: [
      { id: 'sec_a1', label: 'intro', start: 0.0, end: 2.5 },
      { id: 'sec_a2', label: 'verse', start: 2.5, end: 6.0 },
      { id: 'sec_a3', label: 'chorus', start: 6.0, end: 10.0 },
    ],
    createdAt: '2026-12-05T22:00:00Z',
    updatedAt: '2026-12-05T22:00:00Z',
  },
];

const DEMO_JOBS: Job[] = [
  {
    id: 'job_demo_pending_01',
    sourceType: 'youtube',
    youtubeUrl: 'https://www.youtube.com/watch?v=example123',
    uploadFileId: null,
    title: 'Funky Brass Jam (Sample Pending)',
    preset: 'detailed',
    status: 'pending',
    progress: 0,
    progressMessage: '待機中（Colab ワーカー起動待ち）',
    trackId: null,
    error: null,
    createdAt: '2026-12-06T00:30:00Z',
    updatedAt: '2026-12-06T00:30:00Z',
  },
  {
    id: 'job_demo_failed_01',
    sourceType: 'youtube',
    youtubeUrl: 'https://www.youtube.com/watch?v=blocked456',
    uploadFileId: null,
    title: 'Age-Restricted Track (Sample Failed)',
    preset: 'standard',
    status: 'failed',
    progress: 15,
    progressMessage: 'エラー発生',
    trackId: null,
    error: 'yt-dlp: Sign in to confirm you are not a bot (cookies.txt を配置してください)',
    createdAt: '2026-12-05T21:00:00Z',
    updatedAt: '2026-12-05T21:02:00Z',
  },
];

export class DemoStorageService implements StorageService {
  readonly isDemo = true;
  private tracks: TrackMetadata[];
  private jobs: Job[];
  private audioCache = new Map<string, ArrayBuffer>();

  constructor() {
    this.tracks = structuredClone(DEMO_TRACKS);
    this.jobs = structuredClone(DEMO_JOBS);
  }

  async initWorkspace(): Promise<void> {
    // No-op in demo mode
  }

  async listTracks(): Promise<TrackMetadata[]> {
    return structuredClone(this.tracks).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async getTrackMetadata(trackId: string): Promise<TrackMetadata> {
    const found = this.tracks.find((t) => t.id === trackId);
    if (!found) {
      throw new Error(`Demo track not found: ${trackId}`);
    }
    return structuredClone(found);
  }

  async saveTrackMetadata(metadata: TrackMetadata): Promise<TrackMetadata> {
    const updated: TrackMetadata = {
      ...structuredClone(metadata),
      updatedAt: new Date().toISOString(),
    };
    const idx = this.tracks.findIndex((t) => t.id === metadata.id);
    if (idx >= 0) {
      this.tracks[idx] = updated;
    } else {
      this.tracks.unshift(updated);
    }
    return structuredClone(updated);
  }

  async deleteTrack(trackId: string): Promise<void> {
    this.tracks = this.tracks.filter((t) => t.id !== trackId);
  }

  async fetchStemAudio(
    trackId: string,
    fileName: string,
    onProgress?: (loaded: number, total: number) => void,
  ): Promise<ArrayBuffer> {
    const key = `${trackId}:${fileName}`;
    let wav = this.audioCache.get(key);
    if (!wav) {
      const track = this.tracks.find((t) => t.id === trackId);
      const stemName = fileName.replace(/\.[^.]+$/, '');
      wav = generateDemoStemWav(
        stemName,
        track?.duration ?? 10,
        track?.bpm ?? 120,
        track?.sampleRate ?? 22050,
      );
      this.audioCache.set(key, wav);
    }
    onProgress?.(wav.byteLength, wav.byteLength);
    // Return a copy so decodeAudioData detaching the buffer does not invalidate cache
    return wav.slice(0);
  }

  async listJobs(): Promise<Job[]> {
    return structuredClone(this.jobs).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async createJob(input: CreateJobInput): Promise<Job> {
    const now = new Date().toISOString();
    const id = `job_demo_${Date.now()}`;
    if (input.sourceType === 'upload') {
      input.onUploadProgress?.(100);
    }
    const job: Job = {
      id,
      sourceType: input.sourceType,
      youtubeUrl: input.sourceType === 'youtube' ? input.youtubeUrl.trim() : null,
      uploadFileId: input.sourceType === 'upload' ? `upload_${id}` : null,
      uploadFileName: input.sourceType === 'upload' ? input.file.name : null,
      title:
        input.title?.trim() ||
        (input.sourceType === 'upload'
          ? input.file.name.replace(/\.[^.]+$/, '')
          : 'New YouTube Track'),
      preset: input.preset,
      status: 'pending',
      progress: 0,
      progressMessage: '待機中（デモモード）',
      trackId: null,
      error: null,
      createdAt: now,
      updatedAt: now,
    };
    this.jobs.unshift(job);
    return structuredClone(job);
  }

  async retryJob(job: Job): Promise<Job> {
    const updated: Job = {
      ...job,
      status: 'pending',
      progress: 0,
      progressMessage: '再試行待機中（デモモード）',
      error: null,
      updatedAt: new Date().toISOString(),
    };
    this.jobs = this.jobs.map((j) => (j.id === job.id ? updated : j));
    return structuredClone(updated);
  }

  async deleteJob(jobId: string): Promise<void> {
    this.jobs = this.jobs.filter((j) => j.id !== jobId);
  }
}
