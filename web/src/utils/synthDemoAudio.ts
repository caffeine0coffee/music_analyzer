import { encodeWavFromChannels } from './wavEncoder';

/**
 * Generates distinct musical stereo WAV audio for each stem in Demo Mode
 * so multi-track sync playback, Mute/Solo, A-B loop, pitch/speed, and export
 * can be verified interactively without external audio files.
 */
export function generateDemoStemWav(
  stemName: string,
  durationSeconds = 12,
  bpm = 120,
  sampleRate = 22050,
): ArrayBuffer {
  const totalSamples = Math.floor(durationSeconds * sampleRate);
  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);
  const beatDur = 60 / bpm;

  // Deterministic pseudo-random for drums/noise
  let seed = 1337;
  const nextRand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Chord progression frequencies (Am - F - C - G) every 2 beats
  const chords = [
    [220.0, 261.63, 329.63], // Am
    [174.61, 220.0, 261.63], // F
    [261.63, 329.63, 392.0], // C
    [196.0, 246.94, 293.66], // G
  ];
  const bassNotes = [110.0, 87.31, 130.81, 98.0];
  const vocalMelody = [440, 523.25, 493.88, 392, 440, 587.33, 523.25, 440];

  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const beatIndex = Math.floor(t / beatDur);
    const beatPhase = (t % beatDur) / beatDur;
    const chordIdx = Math.floor(beatIndex / 2) % chords.length;
    const chord = chords[chordIdx];

    let l = 0;
    let r = 0;

    switch (stemName) {
      case 'vocals': {
        const note = vocalMelody[beatIndex % vocalMelody.length];
        const env = Math.sin(Math.PI * Math.min(1, beatPhase * 1.15));
        const vibrato = 1 + 0.008 * Math.sin(2 * Math.PI * 5.5 * t);
        const val =
          (0.6 * Math.sin(2 * Math.PI * note * vibrato * t) +
            0.25 * Math.sin(2 * Math.PI * note * 2 * vibrato * t)) *
          env *
          0.32;
        l = val;
        r = val;
        break;
      }
      case 'drums': {
        // Kick on beats 0, 2; snare on beats 1, 3; hi-hat on 8ths
        const subBeat = beatIndex % 4;
        let kick = 0;
        if (subBeat === 0 || subBeat === 2) {
          const kickFreq = 130 * Math.exp(-beatPhase * 18) + 42;
          kick = Math.sin(2 * Math.PI * kickFreq * t) * Math.exp(-beatPhase * 9) * 0.55;
        }
        let snare = 0;
        if (subBeat === 1 || subBeat === 3) {
          snare = (nextRand() * 2 - 1) * Math.exp(-beatPhase * 14) * 0.35;
        }
        const eighthPhase = ((t * 2) % beatDur) / beatDur;
        const hat = (nextRand() * 2 - 1) * Math.exp(-eighthPhase * 28) * 0.14;
        l = kick + snare * 0.9 + hat * 0.7;
        r = kick + snare * 1.1 + hat * 1.2;
        break;
      }
      case 'bass': {
        const freq = bassNotes[chordIdx];
        const env = Math.exp(-beatPhase * 3.5);
        const val =
          (0.7 * Math.sin(2 * Math.PI * freq * t) +
            0.3 * Math.sin(2 * Math.PI * freq * 2 * t)) *
          env *
          0.42;
        l = val;
        r = val;
        break;
      }
      case 'guitar': {
        const strumEnv = Math.exp(-beatPhase * 5.5);
        let sum = 0;
        for (const f of chord) {
          sum += Math.sin(2 * Math.PI * f * t) + 0.35 * Math.sin(2 * Math.PI * f * 3 * t);
        }
        const val = (sum / chord.length) * strumEnv * 0.25;
        l = val * 1.15;
        r = val * 0.85;
        break;
      }
      case 'piano': {
        const pianoEnv = Math.exp(-beatPhase * 4.2);
        let sum = 0;
        for (const f of chord) {
          sum += Math.sin(2 * Math.PI * f * 2 * t) * 0.7 + Math.sin(2 * Math.PI * f * 4 * t) * 0.2;
        }
        const val = (sum / chord.length) * pianoEnv * 0.24;
        l = val * 0.85;
        r = val * 1.15;
        break;
      }
      case 'brass': {
        // Punchy brass stab on beat 0 of every bar
        const barPhase = (t % (beatDur * 4)) / (beatDur * 4);
        const env = barPhase < 0.25 ? Math.sin((barPhase / 0.25) * Math.PI) : 0;
        let sum = 0;
        for (const f of chord) {
          sum +=
            Math.sin(2 * Math.PI * f * t) +
            0.5 * Math.sin(2 * Math.PI * f * 2 * t) +
            0.25 * Math.sin(2 * Math.PI * f * 3 * t);
        }
        const val = (sum / chord.length) * env * 0.26;
        l = val * 1.1;
        r = val * 0.9;
        break;
      }
      case 'strings': {
        const swell = 0.5 + 0.5 * Math.sin(2 * Math.PI * (t / (beatDur * 4)));
        const val =
          (Math.sin(2 * Math.PI * chord[2] * 2 * t) * 0.6 +
            Math.sin(2 * Math.PI * chord[0] * 2 * t) * 0.4) *
          swell *
          0.2;
        l = val * 0.9;
        r = val * 1.1;
        break;
      }
      default: {
        // other / ambient synth pad
        const val = Math.sin(2 * Math.PI * chord[1] * t) * 0.12;
        l = val;
        r = val;
        break;
      }
    }

    // Gentle fade-in / fade-out at track edges
    const edgeFade = Math.min(1, t / 0.05, (durationSeconds - t) / 0.05);
    left[i] = l * Math.max(0, edgeFade);
    right[i] = r * Math.max(0, edgeFade);
  }

  return encodeWavFromChannels([left, right], sampleRate);
}
