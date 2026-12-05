import type { Job, SeparationPreset, TrackMetadata } from '../types';

export class AuthExpiredError extends Error {
  constructor(message = 'Google の認証トークンが期限切れです。再ログインしてください。') {
    super(message);
    this.name = 'AuthExpiredError';
  }
}

export interface CreateYouTubeJobInput {
  sourceType: 'youtube';
  youtubeUrl: string;
  title?: string;
  preset: SeparationPreset;
}

export interface CreateUploadJobInput {
  sourceType: 'upload';
  file: File;
  title?: string;
  preset: SeparationPreset;
  onUploadProgress?: (percent: number) => void;
}

export type CreateJobInput = CreateYouTubeJobInput | CreateUploadJobInput;

export interface StorageService {
  readonly isDemo: boolean;
  initWorkspace(): Promise<void>;
  listTracks(): Promise<TrackMetadata[]>;
  getTrackMetadata(trackId: string): Promise<TrackMetadata>;
  saveTrackMetadata(metadata: TrackMetadata): Promise<TrackMetadata>;
  deleteTrack(trackId: string): Promise<void>;
  fetchStemAudio(
    trackId: string,
    fileName: string,
    onProgress?: (loaded: number, total: number) => void,
  ): Promise<ArrayBuffer>;
  listJobs(): Promise<Job[]>;
  createJob(input: CreateJobInput): Promise<Job>;
  retryJob(job: Job): Promise<Job>;
  deleteJob(jobId: string): Promise<void>;
}
