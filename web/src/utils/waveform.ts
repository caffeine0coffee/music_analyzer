/**
 * Compute normalized peak amplitudes (0..1) from an AudioBuffer for fast Canvas rendering.
 */
export function computeWaveformPeaks(audioBuffer: AudioBuffer, numBars = 240): Float32Array {
  const peaks = new Float32Array(numBars);
  const length = audioBuffer.length;
  if (length === 0 || numBars <= 0) return peaks;

  const numChannels = audioBuffer.numberOfChannels;
  const channels: Float32Array[] = [];
  for (let ch = 0; ch < numChannels; ch++) {
    channels.push(audioBuffer.getChannelData(ch));
  }

  const samplesPerBar = Math.max(1, Math.floor(length / numBars));
  const step = Math.max(1, Math.floor(samplesPerBar / 64));

  for (let bar = 0; bar < numBars; bar++) {
    const start = Math.floor((bar / numBars) * length);
    const end = Math.min(length, Math.floor(((bar + 1) / numBars) * length));
    let maxVal = 0;
    for (let i = start; i < end; i += step) {
      for (let ch = 0; ch < numChannels; ch++) {
        const v = Math.abs(channels[ch][i]);
        if (v > maxVal) maxVal = v;
      }
    }
    peaks[bar] = Math.min(1, maxVal);
  }

  return peaks;
}

/**
 * Combine peak arrays from multiple stems into a normalized master waveform peak array.
 */
export function computeMasterPeaks(
  stemPeaksList: Float32Array[],
  numBars = 360,
): Float32Array {
  const master = new Float32Array(numBars);
  if (stemPeaksList.length === 0) return master;

  let globalMax = 0.001;
  for (let i = 0; i < numBars; i++) {
    let sum = 0;
    for (const peaks of stemPeaksList) {
      if (peaks.length === 0) continue;
      const idx = Math.min(peaks.length - 1, Math.floor((i / numBars) * peaks.length));
      sum += peaks[idx];
    }
    master[i] = sum;
    if (sum > globalMax) globalMax = sum;
  }

  for (let i = 0; i < numBars; i++) {
    master[i] = Math.min(1, master[i] / globalMax);
  }
  return master;
}
