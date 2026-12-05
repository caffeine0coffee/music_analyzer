import type { LoopRange, StemMixState } from '../types';

/**
 * Inline AudioWorklet processor implementing lightweight dual-head granular pitch shifting
 * so playback tempo (0.5x-1.5x) preserves pitch and pitch shift (-6..+6 semitones) preserves tempo.
 */
const PITCH_SHIFTER_WORKLET_CODE = `
class GranularPitchShifterProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'pitchRatio', defaultValue: 1.0, minValue: 0.25, maxValue: 4.0, automationRate: 'k-rate' }
    ];
  }

  constructor() {
    super();
    this.bufSize = 8192;
    this.mask = this.bufSize - 1;
    this.windowSize = 2048;
    this.buffers = [new Float32Array(this.bufSize), new Float32Array(this.bufSize)];
    this.writeIndex = 0;
    this.phase = 0;
  }

  process(inputs, outputs, parameters) {
    const input = inputs[0];
    const output = outputs[0];
    if (!input || input.length === 0 || !output || output.length === 0) {
      return true;
    }

    const ratio = parameters.pitchRatio[0];
    const numChannels = Math.min(input.length, output.length, 2);
    const frameCount = output[0].length;

    // Bypass cleanly when ratio is ~1.0
    if (Math.abs(ratio - 1.0) < 0.002) {
      for (let ch = 0; ch < numChannels; ch++) {
        output[ch].set(input[ch]);
      }
      return true;
    }

    const phaseInc = (1.0 - ratio) / this.windowSize;

    for (let i = 0; i < frameCount; i++) {
      for (let ch = 0; ch < numChannels; ch++) {
        this.buffers[ch][this.writeIndex] = input[ch][i];
      }

      let p1 = this.phase;
      let p2 = p1 + 0.5;
      if (p2 >= 1.0) p2 -= 1.0;

      const d1 = p1 * this.windowSize;
      const d2 = p2 * this.windowSize;
      const w1 = 0.5 * (1.0 - Math.cos(2.0 * Math.PI * p1));
      const w2 = 0.5 * (1.0 - Math.cos(2.0 * Math.PI * p2));

      for (let ch = 0; ch < numChannels; ch++) {
        const buf = this.buffers[ch];
        const r1 = (this.writeIndex - d1 + this.bufSize) % this.bufSize;
        const r2 = (this.writeIndex - d2 + this.bufSize) % this.bufSize;

        const i1 = Math.floor(r1);
        const f1 = r1 - i1;
        const s1 = buf[i1 & this.mask] * (1 - f1) + buf[(i1 + 1) & this.mask] * f1;

        const i2 = Math.floor(r2);
        const f2 = r2 - i2;
        const s2 = buf[i2 & this.mask] * (1 - f2) + buf[(i2 + 1) & this.mask] * f2;

        output[ch][i] = s1 * w1 + s2 * w2;
      }

      this.writeIndex = (this.writeIndex + 1) & this.mask;
      this.phase += phaseInc;
      if (this.phase >= 1.0) this.phase -= 1.0;
      if (this.phase < 0.0) this.phase += 1.0;
    }

    return true;
  }
}
registerProcessor('granular-pitch-shifter', GranularPitchShifterProcessor);
`;

export interface EngineSnapshot {
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  tempo: number;
  pitchSemitones: number;
}

export class MultiTrackAudioEngine {
  private ctx: AudioContext | null = null;
  private workletReady = false;
  private pitchNode: AudioWorkletNode | null = null;
  private masterGain: GainNode | null = null;

  private buffers = new Map<string, AudioBuffer>();
  private rawBytes = new Map<string, ArrayBuffer>();
  private sources = new Map<string, AudioBufferSourceNode>();
  private stemGains = new Map<string, GainNode>();
  private mixStates = new Map<string, StemMixState>();

  private duration = 0;
  private isPlaying = false;
  private offsetSeconds = 0;
  private startedAtContextTime = 0;
  private tempo = 1.0;
  private pitchSemitones = 0;
  private loopRange: LoopRange = { start: null, end: null, enabled: false };

  private rafId: number | null = null;
  private listeners = new Set<(snap: EngineSnapshot) => void>();

  private async ensureContext(): Promise<AudioContext> {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 1.0;

      if (this.ctx.audioWorklet) {
        try {
          const blob = new Blob([PITCH_SHIFTER_WORKLET_CODE], {
            type: 'application/javascript',
          });
          const url = URL.createObjectURL(blob);
          await this.ctx.audioWorklet.addModule(url);
          URL.revokeObjectURL(url);
          this.pitchNode = new AudioWorkletNode(this.ctx, 'granular-pitch-shifter', {
            numberOfInputs: 1,
            numberOfOutputs: 1,
            outputChannelCount: [2],
          });
          this.masterGain.connect(this.pitchNode);
          this.pitchNode.connect(this.ctx.destination);
          this.workletReady = true;
        } catch {
          this.masterGain.connect(this.ctx.destination);
          this.workletReady = false;
        }
      } else {
        this.masterGain.connect(this.ctx.destination);
      }
      this.updatePitchNodeRatio();
    }

    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
    return this.ctx;
  }

  subscribe(listener: (snap: EngineSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  getSnapshot(): EngineSnapshot {
    return {
      isPlaying: this.isPlaying,
      currentTime: this.getCurrentTime(),
      duration: this.duration,
      tempo: this.tempo,
      pitchSemitones: this.pitchSemitones,
    };
  }

  private emit(): void {
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }

  async decodeAndLoadStems(
    entries: Array<{ name: string; bytes: ArrayBuffer }>,
  ): Promise<Map<string, AudioBuffer>> {
    this.stop();
    this.buffers.clear();
    this.rawBytes.clear();
    this.mixStates.clear();

    const ctx = await this.ensureContext();
    let maxDur = 0;

    for (const entry of entries) {
      this.rawBytes.set(entry.name, entry.bytes.slice(0));
      const decoded = await ctx.decodeAudioData(entry.bytes.slice(0));
      this.buffers.set(entry.name, decoded);
      this.mixStates.set(entry.name, { volume: 1.0, muted: false, solo: false });
      if (decoded.duration > maxDur) {
        maxDur = decoded.duration;
      }
    }

    this.duration = maxDur;
    this.offsetSeconds = 0;
    this.emit();
    return new Map(this.buffers);
  }

  getStemBuffer(name: string): AudioBuffer | undefined {
    return this.buffers.get(name);
  }

  getStemRawBytes(name: string): ArrayBuffer | undefined {
    return this.rawBytes.get(name);
  }

  getAllStemBuffers(): Map<string, AudioBuffer> {
    return new Map(this.buffers);
  }

  getCurrentTime(): number {
    if (!this.isPlaying || !this.ctx) {
      return Math.max(0, Math.min(this.duration, this.offsetSeconds));
    }
    const elapsed = (this.ctx.currentTime - this.startedAtContextTime) * this.tempo;
    return Math.max(0, Math.min(this.duration, this.offsetSeconds + elapsed));
  }

  setMixStates(states: Record<string, StemMixState>): void {
    for (const [name, state] of Object.entries(states)) {
      this.mixStates.set(name, { ...state });
    }
    this.applyAllGains();
  }

  private computeEffectiveGain(name: string): number {
    const state = this.mixStates.get(name);
    if (!state) return 1.0;
    let anySolo = false;
    for (const s of this.mixStates.values()) {
      if (s.solo) {
        anySolo = true;
        break;
      }
    }
    if (state.muted) return 0;
    if (anySolo && !state.solo) return 0;
    return Math.max(0, Math.min(1.5, state.volume));
  }

  private applyAllGains(): void {
    const now = this.ctx?.currentTime ?? 0;
    for (const [name, gainNode] of this.stemGains.entries()) {
      const target = this.computeEffectiveGain(name);
      if (this.ctx) {
        gainNode.gain.setTargetAtTime(target, now, 0.015);
      } else {
        gainNode.gain.value = target;
      }
    }
  }

  private updatePitchNodeRatio(): void {
    if (!this.workletReady || !this.pitchNode || !this.ctx) return;
    // Compensate for playbackRate pitch shift and apply user semitone shift
    const desiredPitchFactor = Math.pow(2, this.pitchSemitones / 12);
    const ratio = desiredPitchFactor / this.tempo;
    const param = this.pitchNode.parameters.get('pitchRatio');
    if (param) {
      param.setValueAtTime(Math.max(0.25, Math.min(4.0, ratio)), this.ctx.currentTime);
    }
  }

  setTempo(tempo: number): void {
    const clamped = Math.max(0.5, Math.min(1.5, Math.round(tempo * 100) / 100));
    if (clamped === this.tempo) return;

    if (this.isPlaying && this.ctx) {
      this.offsetSeconds = this.getCurrentTime();
      this.startedAtContextTime = this.ctx.currentTime;
      for (const source of this.sources.values()) {
        source.playbackRate.setValueAtTime(clamped, this.ctx.currentTime);
      }
    }
    this.tempo = clamped;
    this.updatePitchNodeRatio();
    this.emit();
  }

  setPitchSemitones(semitones: number): void {
    const clamped = Math.max(-6, Math.min(6, Math.round(semitones)));
    if (clamped === this.pitchSemitones) return;
    this.pitchSemitones = clamped;
    this.updatePitchNodeRatio();
    this.emit();
  }

  setLoopRange(range: LoopRange): void {
    this.loopRange = { ...range };
  }

  private stopSources(): void {
    for (const source of this.sources.values()) {
      try {
        source.onended = null;
        source.stop();
        source.disconnect();
      } catch {
        // ignore already stopped
      }
    }
    for (const gain of this.stemGains.values()) {
      try {
        gain.disconnect();
      } catch {
        // ignore
      }
    }
    this.sources.clear();
    this.stemGains.clear();
  }

  private startSourcesFrom(positionSec: number): void {
    if (!this.ctx || !this.masterGain) return;
    this.stopSources();

    const safePos = Math.max(0, Math.min(this.duration, positionSec));
    const startAt = this.ctx.currentTime + 0.02;
    this.offsetSeconds = safePos;
    this.startedAtContextTime = startAt;

    for (const [name, buffer] of this.buffers.entries()) {
      if (safePos >= buffer.duration) continue;
      const source = this.ctx.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.value = this.tempo;

      const gain = this.ctx.createGain();
      gain.gain.value = this.computeEffectiveGain(name);

      source.connect(gain);
      gain.connect(this.masterGain);
      source.start(startAt, safePos);

      this.sources.set(name, source);
      this.stemGains.set(name, gain);
    }
  }

  private startTick(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
    }
    const tick = () => {
      if (!this.isPlaying) return;
      const cur = this.getCurrentTime();

      if (
        this.loopRange.enabled &&
        this.loopRange.start !== null &&
        this.loopRange.end !== null &&
        this.loopRange.end > this.loopRange.start + 0.05 &&
        cur >= this.loopRange.end
      ) {
        this.startSourcesFrom(this.loopRange.start);
        this.emit();
        this.rafId = requestAnimationFrame(tick);
        return;
      }

      if (cur >= this.duration - 0.02 && this.duration > 0) {
        this.stop();
        this.offsetSeconds = 0;
        this.emit();
        return;
      }

      this.emit();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  async play(): Promise<void> {
    if (this.buffers.size === 0) return;
    await this.ensureContext();

    let startPos = this.offsetSeconds;
    if (startPos >= this.duration - 0.05) {
      startPos = 0;
    }
    if (
      this.loopRange.enabled &&
      this.loopRange.start !== null &&
      this.loopRange.end !== null &&
      (startPos < this.loopRange.start || startPos >= this.loopRange.end)
    ) {
      startPos = this.loopRange.start;
    }

    this.isPlaying = true;
    this.startSourcesFrom(startPos);
    this.startTick();
    this.emit();
  }

  pause(): void {
    if (!this.isPlaying) return;
    this.offsetSeconds = this.getCurrentTime();
    this.isPlaying = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.stopSources();
    this.emit();
  }

  stop(): void {
    this.isPlaying = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.stopSources();
    this.offsetSeconds = 0;
    this.emit();
  }

  seek(seconds: number): void {
    const clamped = Math.max(0, Math.min(this.duration, seconds));
    this.offsetSeconds = clamped;
    if (this.isPlaying && this.ctx) {
      this.startSourcesFrom(clamped);
    }
    this.emit();
  }

  /**
   * Render a custom mix (respecting current Mute / Solo / Volume settings) offline into an AudioBuffer.
   */
  async renderCustomMix(mixStates: Record<string, StemMixState>): Promise<AudioBuffer> {
    if (this.buffers.size === 0) {
      throw new Error('音源が読み込まれていません。');
    }
    this.setMixStates(mixStates);
    const firstBuffer = this.buffers.values().next().value!;
    const sampleRate = firstBuffer.sampleRate;
    const length = Math.ceil(this.duration * sampleRate);
    const offline = new OfflineAudioContext(2, length, sampleRate);

    for (const [name, buffer] of this.buffers.entries()) {
      const gainVal = this.computeEffectiveGain(name);
      if (gainVal <= 0) continue;
      const src = offline.createBufferSource();
      src.buffer = buffer;
      const gain = offline.createGain();
      gain.gain.value = gainVal;
      src.connect(gain);
      gain.connect(offline.destination);
      src.start(0);
    }

    return offline.startRendering();
  }

  dispose(): void {
    this.stop();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.buffers.clear();
    this.rawBytes.clear();
  }
}
