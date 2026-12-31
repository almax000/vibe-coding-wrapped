// Finishing pass over the drawn frame. Everything is a number you can turn to 0: bloom, grain, vignette, colour plates
// out of register, paper fibre, lens warp, scanlines, colour flash, shake. Defaults come from the film's `post`; a
// scene's draw() may return overrides for that frame.
import { W, H } from './core.js';

const VS = `#version 300 es
in vec2 p; out vec2 uv;
void main(){ uv = p*.5+.5; uv.y = 1.-uv.y; gl_Position = vec4(p,0.,1.); }`;

const FS = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D tex;
uniform float frame, grain, misreg, bloom, vig, flash, fiber, warp, scan;
uniform vec2 res, shake;
uniform vec3 flashC;
float h21(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
vec3 samp(vec2 u){ return texture(tex, clamp(u,0.,1.)).rgb; }
void main(){
  vec2 u = uv + shake/res;
  vec2 d = u-.5;
  float r2 = dot(d,d);
  u += d*r2*warp;
  // plate misregistration: each ink plate lands a hair off, drifting slowly
  float a = frame*.013;
  vec2 offR = vec2(cos(a), sin(a*1.3))*misreg/res;
  vec2 offB = vec2(cos(a*.7+2.), sin(a+4.))*misreg/res;
  vec3 c = vec3(samp(u+offR + d*r2*.006).r, samp(u).g, samp(u+offB - d*r2*.006).b);
  // bloom from mip chain
  vec3 near = textureLod(tex,u,3.).rgb, b = near*.5 + textureLod(tex,u,5.).rgb*.35 + textureLod(tex,u,7.).rgb*.25;
  b = max(b-.08,0.);
  // light spills out of a bright thing on to what is around it. The thing itself gets brighter as a whole, dark parts and light parts by
  // the same share; adding the light there as well would wash out its own drawing
  float inside = smoothstep(.3, .8, max(near.r, max(near.g, near.b)));
  c = c * (1. + .55*bloom*inside) + (b*b*bloom*2.2 + b*bloom*.35) * (1. - .78*inside);
  // paper fibre (static) and grain (per frame)
  vec2 px = uv*res;
  float fib = vnoise(px*vec2(.9,.06))*.5 + vnoise(px*vec2(.05,.8))*.5;
  c *= 1. + (fib-.5)*fiber;
  float fr = mod(frame, 61.);
  float g = h21(px + fr*17.13) + h21(px*.5 + fr*3.7)*.5 - .75;
  float lum = dot(c, vec3(.299,.587,.114));
  c += g*grain*(.55 + .9*(1.-lum));
  c *= 1. - scan*.5*(.5+.5*sin(px.y*3.14159));
  c *= 1. - r2*vig;
  c = mix(c, flashC, flash);
  // too bright: scale all three channels together, so an orange stays orange and does not burn out to yellow
  c = max(c, 0.); float top = max(c.r, max(c.g, c.b)); c /= max(top, 1.); c += max(top-1.,0.)*.06;
  o = vec4(c,1.);
}`;

export class Post {
  constructor(canvas) {
    const gl = this.gl = canvas.getContext('webgl2', { preserveDrawingBuffer: true, antialias: false, alpha: false });
    if (!gl) throw new Error('WebGL2 unavailable');
    const sh = (t, s) => { const k = gl.createShader(t); gl.shaderSource(k, s); gl.compileShader(k); if (!gl.getShaderParameter(k, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(k)); return k; };
    const pr = this.pr = gl.createProgram();
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
    gl.useProgram(pr);
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    this.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.u = {};
    for (const n of ['frame', 'grain', 'misreg', 'bloom', 'vig', 'flash', 'fiber', 'warp', 'scan', 'res', 'shake', 'flashC']) this.u[n] = gl.getUniformLocation(pr, n);
    gl.viewport(0, 0, W, H);
  }
  render(src, frame, fx = {}) {
    const gl = this.gl, u = this.u;
    const f = { grain: .022, misreg: 0, bloom: .5, vig: .7, flash: 0, flashColor: '#ffffff', fiber: 0, warp: 0, scan: 0, shake: [0, 0], ...fx };
    const fc = parseInt(f.flashColor.slice(1), 16); gl.uniform3f(u.flashC, (fc >> 16) / 255, (fc >> 8 & 255) / 255, (fc & 255) / 255);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.uniform1f(u.frame, Math.floor(frame / 2)); gl.uniform2f(u.res, W, H); // grain holds for two frames so re-encoding keeps it
    for (const n of ['grain', 'misreg', 'bloom', 'vig', 'flash', 'fiber', 'warp', 'scan']) gl.uniform1f(u[n], f[n]);
    const sh = typeof f.shake === 'number' ? [Math.sin(frame * 2.3) * f.shake, Math.cos(frame * 3.1) * f.shake] : f.shake;
    gl.uniform2f(u.shake, sh[0], sh[1]);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}
