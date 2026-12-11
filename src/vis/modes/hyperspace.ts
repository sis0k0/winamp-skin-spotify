// Hyperspace: a GPU feedback kaleidoscope. Every frame re-samples the previous frame
// zoomed, rotated, swirled and folded into mirrored segments, then injects a glowing
// waveform ring and spectrum flares — so shapes smear into endless tunnels and
// mandalas, the way MilkDrop 2 shader presets do.

import { SPEC_BINS, WAVE_LEN } from '../../eqBus';
import type { AudioFrame } from '../audioFrame';
import { compile, DataTexture, FULLSCREEN_VS, fullscreenTriangle, PingPong, rgbf } from '../gl';
import type { VisMode, VisPalette } from '../palette';

const FEEDBACK_FS = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 color;
uniform sampler2D prev;
uniform sampler2D wave;
uniform sampler2D spec;
uniform vec2 res;
uniform float time, bass, mid, treb, beat, segments, spin, zoom;
uniform vec3 c0, c1, c2, c3;

vec3 pal(float t) {
  t = fract(t);
  return t < 0.25 ? mix(c0, c1, t * 4.0) : t < 0.5 ? mix(c1, c2, t * 4.0 - 1.0)
       : t < 0.75 ? mix(c2, c3, t * 4.0 - 2.0) : mix(c3, c0, t * 4.0 - 3.0);
}

void main() {
  float aspect = res.x / res.y;
  vec2 p = (uv - 0.5) * vec2(aspect, 1.0);

  // Feedback: sample the previous frame slightly zoomed in, rotated and swirled.
  float r = length(p);
  float a = atan(p.y, p.x);
  float swirl = 0.06 * sin(time * 0.37) + 0.12 * mid * sin(r * 6.0 - time);
  a += spin + swirl * (1.0 - r);
  // Kaleidoscope fold.
  float seg = 6.2831853 / segments;
  a = mod(a, seg);
  a = abs(a - seg * 0.5);
  vec2 q = vec2(cos(a), sin(a)) * r * zoom;
  vec2 suv = q / vec2(aspect, 1.0) + 0.5;
  vec3 col = texture(prev, suv).rgb;
  // Fade so trails decay; a slight hue rotation makes old trails shift colour.
  col = col * (0.9 - treb * 0.03);
  col = mix(col, col.gbr, 0.04);

  // Everything injected is drawn in the *folded* wedge, so it mirrors into a mandala.
  float fa = mod(atan(p.y, p.x) + time * 0.15, seg);
  fa = abs(fa - seg * 0.5);
  vec2 k = vec2(cos(fa), sin(fa)) * r;   // k.x = distance along the wedge, k.y = across it

  // Inject: the waveform as a spiky line running out along the wedge.
  float w = texture(wave, vec2(clamp(k.x * 1.6, 0.0, 1.0), 0.5)).r - 0.5;
  float d = abs(k.y - w * (0.12 + bass * 0.25) - 0.04);
  // Tight glow: bright core, short tails, so the feedback loop doesn't saturate.
  float glow = 0.00004 / (d * d + 0.00005) * smoothstep(0.62, 0.05, k.x);
  col += pal(k.x * 1.5 + time * 0.12) * glow * (0.5 + bass * 1.2);

  // Inject: spectrum dots strung along the wedge edge, sized by level.
  float s = texture(spec, vec2(clamp(k.x * 1.4, 0.0, 1.0), 0.5)).r;
  float dot = 0.0008 * s / (pow(k.y - seg * 0.5 * k.x * 0.9, 2.0) + 0.0004);
  col += pal(s + time * 0.07 + 0.5) * dot * 0.5;

  // Beat: a sharp expanding shock ring.
  float shock = abs(r - (1.0 - beat) * 0.6);
  col += pal(time * 0.2) * beat * 0.0006 / (shock * shock + 0.0004);
  color = vec4(min(col, vec3(1.6)), 1.0);
}`;

const OUTPUT_FS = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 color;
uniform sampler2D img;
uniform float beat;
void main() {
  // Chromatic aberration kicks on beats.
  vec2 off = (uv - 0.5) * (0.004 + beat * 0.018);
  vec3 c = vec3(texture(img, uv + off).r, texture(img, uv).g, texture(img, uv - off).b);
  // Soft tone-map so stacked glows don't clip flat.
  c = c / (1.0 + c * 0.35);
  color = vec4(pow(c, vec3(0.9)), 1.0);
}`;

export class HyperspaceMode implements VisMode {
  readonly id = 'hyperspace' as const;
  readonly context = 'webgl2' as const;
  private gl!: WebGL2RenderingContext;
  private feedback!: WebGLProgram;
  private output!: WebGLProgram;
  private vao!: WebGLVertexArrayObject;
  private pp!: PingPong;
  private wave!: DataTexture;
  private spec!: DataTexture;
  private specBytes = new Uint8Array(SPEC_BINS);
  private waveBytes = new Uint8Array(256);
  private segments = 6;
  private w = 1;
  private h = 1;

  start(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: false });
    if (!gl) throw new Error('WebGL2 unavailable');
    this.gl = gl;
    this.feedback = compile(gl, FULLSCREEN_VS, FEEDBACK_FS);
    this.output = compile(gl, FULLSCREEN_VS, OUTPUT_FS);
    this.vao = fullscreenTriangle(gl);
    this.pp = new PingPong(gl);
    this.wave = new DataTexture(gl, this.waveBytes.length);
    this.spec = new DataTexture(gl, SPEC_BINS);
  }

  resize(w: number, h: number) {
    this.w = w;
    this.h = h;
    // Feedback buffer at most ~1M pixels; it's upscaled smoothly anyway.
    const k = Math.min(1, Math.sqrt(1_000_000 / (w * h)));
    this.pp.resize(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)));
  }

  render(f: AudioFrame, t: number, dt: number, pal: VisPalette) {
    const gl = this.gl;
    for (let i = 0; i < this.waveBytes.length; i++) this.waveBytes[i] = f.waveL[Math.floor((i / this.waveBytes.length) * WAVE_LEN)];
    for (let i = 0; i < SPEC_BINS; i++) this.specBytes[i] = Math.min(255, f.spec[i] * 255);
    this.wave.upload(this.waveBytes);
    this.spec.upload(this.specBytes);

    // Per-frame rotation of the feedback (it compounds, so keep it small); direction drifts.
    const spin = dt * (0.25 + f.mid * 1.2) * Math.sin(t * 0.11);
    // Big beats sometimes change the number of mirror segments — a "hard cut".
    if (f.beat > 0.99 && f.bass > 0.55 && Math.random() < 0.25) this.segments = [4, 5, 6, 8, 10, 12][Math.floor(Math.random() * 6)];

    gl.bindVertexArray(this.vao);
    // Pass 1: feedback into the write buffer.
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.pp.write);
    gl.viewport(0, 0, this.pp.w, this.pp.h);
    gl.useProgram(this.feedback);
    const u = (n: string) => gl.getUniformLocation(this.feedback, n);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.pp.read);
    gl.uniform1i(u('prev'), 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.wave.tex);
    gl.uniform1i(u('wave'), 1);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.spec.tex);
    gl.uniform1i(u('spec'), 2);
    gl.uniform2f(u('res'), this.pp.w, this.pp.h);
    gl.uniform1f(u('time'), t);
    gl.uniform1f(u('bass'), f.bass);
    gl.uniform1f(u('mid'), f.mid);
    gl.uniform1f(u('treb'), f.treb);
    gl.uniform1f(u('beat'), f.beat);
    gl.uniform1f(u('segments'), this.segments);
    gl.uniform1f(u('spin'), spin);
    gl.uniform1f(u('zoom'), 0.965 - f.bass * 0.035);
    const [c0, c1, c2, c3] = [pal.rgb[0], pal.rgb[1], pal.rgb[2], pal.rgb[3]].map(rgbf);
    gl.uniform3fv(u('c0'), c0);
    gl.uniform3fv(u('c1'), c1);
    gl.uniform3fv(u('c2'), c2);
    gl.uniform3fv(u('c3'), c3);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // Pass 2: to screen.
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.w, this.h);
    gl.useProgram(this.output);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.pp.written);
    gl.uniform1i(gl.getUniformLocation(this.output, 'img'), 0);
    gl.uniform1f(gl.getUniformLocation(this.output, 'beat'), f.beat);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.pp.swap();
  }

  stop() {
    this.pp?.dispose();
    this.gl?.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
