// Fractal: an endlessly morphing Julia set. The bass pumps the zoom, the mids steer
// the Julia constant around the Mandelbrot boundary (where the shapes are wildest),
// treble adds shimmer, and the colouring runs through the skin palette.

import type { AudioFrame } from '../audioFrame';
import { compile, FULLSCREEN_VS, fullscreenTriangle, rgbf } from '../gl';
import type { VisMode, VisPalette } from '../palette';

const FS = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 color;
uniform vec2 res;
uniform vec2 cJulia;
uniform float time, zoom, rot, treb, beat, fold;
uniform vec3 c0, c1, c2, c3;

vec3 pal(float t) {
  t = fract(t);
  return t < 0.25 ? mix(c0, c1, t * 4.0) : t < 0.5 ? mix(c1, c2, t * 4.0 - 1.0)
       : t < 0.75 ? mix(c2, c3, t * 4.0 - 2.0) : mix(c3, c0, t * 4.0 - 3.0);
}

void main() {
  vec2 p = (uv - 0.5) * vec2(res.x / res.y, 1.0) * 2.6 / zoom;
  float cr = cos(rot), sr = sin(rot);
  p = mat2(cr, -sr, sr, cr) * p;
  // Optional mirror symmetry for a kaleidoscopic look.
  if (fold > 0.5) p = abs(p);

  vec2 z = p;
  float n = 0.0;
  const int MAX = 96;
  for (int i = 0; i < MAX; i++) {
    z = vec2(z.x * z.x - z.y * z.y, 2.0 * z.x * z.y) + cJulia;
    if (dot(z, z) > 64.0) break;
    n += 1.0;
  }
  if (n >= float(MAX)) {
    // Inside: a dark pulse so the set's body breathes on the beat.
    color = vec4(pal(time * 0.1) * (0.06 + beat * 0.25), 1.0);
    return;
  }
  // Smooth iteration count.
  float sn = n - log2(log2(dot(z, z))) + 4.0;
  float t = sn * 0.035 + time * 0.06;
  vec3 col = pal(t);
  col *= 0.6 + 0.4 * sin(sn * 0.6 + time * (2.0 + treb * 10.0));
  col += pal(t + 0.5) * beat * 0.35;
  // Fade the far outside to black so the set's edge glows against darkness.
  col *= pow(clamp(sn / 22.0, 0.0, 1.0), 1.4);
  color = vec4(col, 1.0);
}`;

export class FractalMode implements VisMode {
  readonly id = 'fractal' as const;
  readonly context = 'webgl2' as const;
  private gl!: WebGL2RenderingContext;
  private prog!: WebGLProgram;
  private vao!: WebGLVertexArrayObject;
  private w = 1;
  private h = 1;
  private angle = 0;
  private rot = 0;
  private zoom = 1;
  private fold = 0;

  start(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { antialias: false });
    if (!gl) throw new Error('WebGL2 unavailable');
    this.gl = gl;
    this.prog = compile(gl, FULLSCREEN_VS, FS);
    this.vao = fullscreenTriangle(gl);
  }

  resize(w: number, h: number) {
    this.w = w;
    this.h = h;
  }

  render(f: AudioFrame, t: number, dt: number, pal: VisPalette) {
    const gl = this.gl;
    // Walk c around the main cardioid's edge; mids speed it up.
    this.angle += dt * (0.08 + f.mid * 0.5);
    const a = this.angle;
    const cx = 0.5 * Math.cos(a) - 0.25 * Math.cos(2 * a);
    const cy = 0.5 * Math.sin(a) - 0.25 * Math.sin(2 * a);
    const inward = 0.985 - f.treb * 0.02;
    this.rot += dt * (0.1 + f.bass * 0.4);
    const targetZoom = 1 + f.bass * 0.8 + f.beat * 0.4;
    this.zoom += (targetZoom - this.zoom) * Math.min(1, dt * 6);
    if (f.beat > 0.99 && f.bass > 0.6 && Math.random() < 0.15) this.fold = 1 - this.fold;

    gl.viewport(0, 0, this.w, this.h);
    gl.useProgram(this.prog);
    gl.bindVertexArray(this.vao);
    const u = (n: string) => gl.getUniformLocation(this.prog, n);
    gl.uniform2f(u('res'), this.w, this.h);
    gl.uniform2f(u('cJulia'), cx * inward, cy * inward);
    gl.uniform1f(u('time'), t);
    gl.uniform1f(u('zoom'), this.zoom);
    gl.uniform1f(u('rot'), this.rot);
    gl.uniform1f(u('treb'), f.treb);
    gl.uniform1f(u('beat'), f.beat);
    gl.uniform1f(u('fold'), this.fold);
    const [c0, c1, c2, c3] = [pal.rgb[0], pal.rgb[1], pal.rgb[2], pal.rgb[3]].map(rgbf);
    gl.uniform3fv(u('c0'), c0);
    gl.uniform3fv(u('c1'), c1);
    gl.uniform3fv(u('c2'), c2);
    gl.uniform3fv(u('c3'), c3);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  stop() {
    this.gl?.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
