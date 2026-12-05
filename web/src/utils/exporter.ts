import { strToU8, zipSync } from 'fflate';
import type { MultiTrackAudioEngine } from '../services/audioEngine';
import type { StemMixState, TrackMetadata } from '../types';
import { encodeAudioBufferToWav } from './wavEncoder';

function sanitizeFileName(name: string): string {
  return name.replace(/[\\/:*?"<>|]/g, '_').replace(/\s+/g, '_').slice(0, 80) || 'track';
}

export function triggerBrowserDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function exportStemAsWav(
  engine: MultiTrackAudioEngine,
  trackTitle: string,
  stemName: string,
): string {
  const buffer = engine.getStemBuffer(stemName);
  if (!buffer) {
    throw new Error(`ステム音声が見つかりません: ${stemName}`);
  }
  const wavBytes = encodeAudioBufferToWav(buffer);
  const fileName = `${sanitizeFileName(trackTitle)}_${stemName}.wav`;
  triggerBrowserDownload(new Blob([wavBytes], { type: 'audio/wav' }), fileName);
  return fileName;
}

export function exportStemRawFlac(
  engine: MultiTrackAudioEngine,
  trackTitle: string,
  stemName: string,
  originalFileName: string,
): string {
  const raw = engine.getStemRawBytes(stemName);
  if (!raw) {
    throw new Error(`ステムの元データが見つかりません: ${stemName}`);
  }
  const ext = originalFileName.split('.').pop() || 'flac';
  const fileName = `${sanitizeFileName(trackTitle)}_${stemName}.${ext}`;
  triggerBrowserDownload(new Blob([raw], { type: 'audio/flac' }), fileName);
  return fileName;
}

export async function exportCustomMixWav(
  engine: MultiTrackAudioEngine,
  mixStates: Record<string, StemMixState>,
  trackTitle: string,
): Promise<string> {
  const mixedBuffer = await engine.renderCustomMix(mixStates);
  const wavBytes = encodeAudioBufferToWav(mixedBuffer);
  const fileName = `${sanitizeFileName(trackTitle)}_custom_mix.wav`;
  triggerBrowserDownload(new Blob([wavBytes], { type: 'audio/wav' }), fileName);
  return fileName;
}

export function exportAllStemsZip(
  engine: MultiTrackAudioEngine,
  track: TrackMetadata,
): string {
  const files: Record<string, Uint8Array> = {};
  files['metadata.json'] = strToU8(JSON.stringify(track, null, 2));

  for (const stem of track.stems) {
    const buffer = engine.getStemBuffer(stem.name);
    if (buffer) {
      const wavBytes = encodeAudioBufferToWav(buffer);
      files[`${stem.name}.wav`] = new Uint8Array(wavBytes);
    }
  }

  const zipped = zipSync(files, { level: 1 });
  const zipCopy = new Uint8Array(zipped.byteLength);
  zipCopy.set(zipped);
  const fileName = `${sanitizeFileName(track.title)}_stems.zip`;
  triggerBrowserDownload(new Blob([zipCopy.buffer], { type: 'application/zip' }), fileName);
  return fileName;
}
