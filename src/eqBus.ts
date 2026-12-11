// Messages between the player tab and the EQ engine window (same origin).

import type { EqState } from './state';

export const EQ_CHANNEL = 'wa-eq';
export const EQ_FREQS = [60, 170, 310, 600, 1000, 3000, 6000, 12000, 14000, 16000];
export const SPECTRUM_BARS = 19;
/** Finer spectrum and waveform length sent for the big visualization window. */
export const SPEC_BINS = 64;
export const WAVE_LEN = 1024;

export type EngineStatus = 'idle' | 'live' | 'error';

/** player → engine */
export type ToEngine =
  | { type: 'state'; eq: EqState; playing: boolean }
  | { type: 'ping' };

/** engine → player */
export type FromEngine =
  | { type: 'hello' }
  | { type: 'status'; state: EngineStatus; message?: string }
  | { type: 'heartbeat'; state: EngineStatus }
  | {
      type: 'frame';
      /** 19 bars for the LCD visualizer, 0..1. */
      bars: number[];
      /** 64 log-spaced bins, 0..1. */
      spec: number[];
      /** Time-domain bytes (128 = silence), left/right. */
      waveL: Uint8Array;
      waveR: Uint8Array;
    };

export function openBus<In, Out>(onMessage: (m: In) => void) {
  const ch = new BroadcastChannel(EQ_CHANNEL);
  ch.onmessage = (e) => onMessage(e.data as In);
  return { post: (m: Out) => ch.postMessage(m), close: () => ch.close() };
}

/** True when the browser can capture a tab's audio and mute it locally (Chrome/Edge desktop). */
export function engineSupported(): boolean {
  const c = navigator.mediaDevices?.getSupportedConstraints?.() as Record<string, boolean> | undefined;
  return !!c?.suppressLocalAudioPlayback && typeof navigator.mediaDevices.getDisplayMedia === 'function';
}
