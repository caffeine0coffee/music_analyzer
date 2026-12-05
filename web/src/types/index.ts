export type SourceType = 'youtube' | 'upload';

export type SeparationPreset = 'standard' | 'detailed';

export type JobStatus = 'pending' | 'processing' | 'completed' | 'failed';

export interface Job {
  id: string;
  sourceType: SourceType;
  youtubeUrl: string | null;
  uploadFileId: string | null;
  uploadFileName?: string | null;
  title: string;
  preset: SeparationPreset;
  status: JobStatus;
  progress: number;
  progressMessage: string;
  trackId: string | null;
  error: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StemInfo {
  name: string;
  label: string;
  fileName: string;
  color: string;
}

export interface Section {
  id: string;
  label: string;
  start: number;
  end: number;
}

export interface TrackMetadata {
  id: string;
  jobId: string;
  title: string;
  artist: string;
  sourceType: SourceType;
  sourceUrl: string | null;
  thumbnailUrl: string | null;
  duration: number;
  sampleRate: number;
  preset: SeparationPreset;
  bpm: number;
  stems: StemInfo[];
  sections: Section[];
  createdAt: string;
  updatedAt: string;
}

export interface AuthUser {
  email: string;
  name: string;
  picture?: string;
}

export interface AuthSession {
  accessToken: string;
  expiresAt: number;
  user: AuthUser;
  isDemo?: boolean;
}

export interface StemMixState {
  volume: number; // 0.0 - 1.5
  muted: boolean;
  solo: boolean;
}

export interface LoopRange {
  start: number | null;
  end: number | null;
  enabled: boolean;
}
