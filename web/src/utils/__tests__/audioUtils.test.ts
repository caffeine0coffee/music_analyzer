import { describe, expect, it } from 'vitest';
import { encodeWavFromChannels } from '../wavEncoder';
import { generateDemoStemWav } from '../synthDemoAudio';
import { computeMasterPeaks } from '../waveform';

describe('wavEncoder', () => {
  it('encodes stereo PCM Float32 channels into a valid RIFF/WAVE header and payload', () => {
    const sampleRate = 44100;
    const left = new Float32Array([0, 0.5, -0.5, 1.0]);
    const right = new Float32Array([0, -0.25, 0.25, -1.0]);

    const wav = encodeWavFromChannels([left, right], sampleRate);
    expect(wav.byteLength).toBe(44 + 4 * 2 * 2);

    const view = new DataView(wav);
    const riff = String.fromCharCode(
      view.getUint8(0),
      view.getUint8(1),
      view.getUint8(2),
      view.getUint8(3),
    );
    const wave = String.fromCharCode(
      view.getUint8(8),
      view.getUint8(9),
      view.getUint8(10),
      view.getUint8(11),
    );
    expect(riff).toBe('RIFF');
    expect(wave).toBe('WAVE');
    expect(view.getUint16(22, true)).toBe(2); // stereo
    expect(view.getUint32(24, true)).toBe(sampleRate);
    expect(view.getUint16(34, true)).toBe(16); // 16-bit PCM
  });
});

describe('synthDemoAudio', () => {
  it('generates non-silent valid WAV bytes for each stem type', () => {
    for (const stem of ['vocals', 'drums', 'bass', 'brass', 'strings']) {
      const buf = generateDemoStemWav(stem, 1.0, 120, 8000);
      expect(buf.byteLength).toBe(44 + 8000 * 4);
      const view = new DataView(buf);
      let hasNonZero = false;
      for (let offset = 44; offset < buf.byteLength; offset += 200) {
        if (view.getInt16(offset, true) !== 0) {
          hasNonZero = true;
          break;
        }
      }
      expect(hasNonZero).toBe(true);
    }
  });
});

describe('waveform', () => {
  it('combines and normalizes master peaks', () => {
    const a = new Float32Array([0.2, 0.5, 0.1, 0.4]);
    const b = new Float32Array([0.3, 0.5, 0.2, 0.1]);
    const master = computeMasterPeaks([a, b], 4);
    expect(master.length).toBe(4);
    expect(master[1]).toBeCloseTo(1.0, 4);
    expect(master[0]).toBeCloseTo(0.5, 4);
  });
});
