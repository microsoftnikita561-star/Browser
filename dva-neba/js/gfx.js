'use strict';
/* Рендер на WebGL2: мир одним шейдером, поверх — спрайты пачкой, затем свечение и финальный проход. */
const Gfx = {
  MAX: 2600, STR: 16, quality: 1, calm: false,

  init(canvas) {
    const gl = this.gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
    if (!gl) return false;
    this.canvas = canvas;
    this.hdr = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    const P = (v, f) => this.program(v, f);
    this.p = {
      world: P(SH.quad, SH.world), spr: P(SH.sprV, SH.sprF), rib: P(SH.ribV, SH.ribF),
      pre: P(SH.quad, SH.pre), down: P(SH.quad, SH.down), up: P(SH.quad, SH.up), post: P(SH.quad, SH.post)
    };
    /* полноэкранный прямоугольник */
    this.vaoQ = gl.createVertexArray(); gl.bindVertexArray(this.vaoQ);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    /* экземпляры спрайтов */
    this.vaoS = gl.createVertexArray(); gl.bindVertexArray(this.vaoS);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-.5, -.5, .5, -.5, -.5, .5, .5, .5]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.data = new Float32Array(this.MAX * this.STR); this.n = 0;
    this.buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 4; i++) {
      const l = this.p.spr.a['i' + i];
      gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 4, gl.FLOAT, false, this.STR * 4, i * 16); gl.vertexAttribDivisor(l, 1);
    }
    /* лента */
    this.vaoR = gl.createVertexArray(); gl.bindVertexArray(this.vaoR);
    this.ribBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.ribBuf);
    this.ribData = new Float32Array(160 * 2 * 4); gl.bufferData(gl.ARRAY_BUFFER, this.ribData.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    this.surfTex = this.tex(gl.CLAMP_TO_EDGE);
    this.heroTex = this.tex(gl.CLAMP_TO_EDGE);
    this.noiseTex = this.makeNoise();
    return true;
  },

  program(vs, fs) {
    const gl = this.gl, p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
      gl.attachShader(p, sh);
    }
    gl.bindAttribLocation(p, 0, 'a');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}, a = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
      const n = gl.getActiveUniform(p, i).name; u[n.replace('[0]', '')] = gl.getUniformLocation(p, n);
    }
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES); i++) {
      const n = gl.getActiveAttrib(p, i).name; a[n] = gl.getAttribLocation(p, n);
    }
    return { p, u, a };
  },

  tex(wrap, filter) {
    const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter || gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    return t;
  },

  /* Бесшовный шум: R и B — перлин, G — клубы облаков, A — сетка бликов на воде */
  makeNoise() {
    const S = 512, out = new Float32Array(S * S * 4), R = seeded(20261);
    const perlin = per => {
      const g = new Float32Array(per * per * 2);
      for (let i = 0; i < per * per; i++) { const a = R(TAU); g[i * 2] = Math.cos(a); g[i * 2 + 1] = Math.sin(a); }
      return (x, y) => {
        x *= per; y *= per; const xi = x | 0, yi = y | 0, fx = x - xi, fy = y - yi, x1 = (xi + 1) % per, y1 = (yi + 1) % per;
        const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
        const a = (yi * per + xi) * 2, b = (yi * per + x1) * 2, c = (y1 * per + xi) * 2, d = (y1 * per + x1) * 2;
        const p = g[a] * fx + g[a + 1] * fy, q = g[b] * (fx - 1) + g[b + 1] * fy, r = g[c] * fx + g[c + 1] * (fy - 1), s = g[d] * (fx - 1) + g[d + 1] * (fy - 1);
        return p + (q - p) * u + (r - p) * v + (p - q - r + s) * u * v;
      };
    };
    const worley = per => {
      const g = new Float32Array(per * per * 2); for (let i = 0; i < g.length; i++) g[i] = R();
      return (x, y) => {
        x *= per; y *= per; const xi = x | 0, yi = y | 0; let m = 9;
        for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) {
          const k = (((yi + j + per) % per) * per + (xi + i + per) % per) * 2, dx = xi + i + g[k] - x, dy = yi + j + g[k + 1] - y, d = dx * dx + dy * dy;
          if (d < m) m = d;
        }
        return Math.sqrt(m);
      };
    };
    const a = [4, 8, 16, 32, 64].map(perlin), b = [6, 12, 24, 48].map(perlin), w = [5, 11, 23].map(worley), k = worley(14);
    for (let y = 0, i = 0; y < S; y++) for (let x = 0; x < S; x++, i += 4) {
      const u = x / S, v = y / S;
      out[i] = clamp(.5 + (a[0](u, v) + a[1](u, v) * .5 + a[2](u, v) * .25 + a[3](u, v) * .125 + a[4](u, v) * .06) * .72);
      out[i + 1] = clamp(1 - (w[0](u, v) * .58 + w[1](u, v) * .29 + w[2](u, v) * .15));
      out[i + 2] = clamp(.5 + (b[0](u, v) + b[1](u, v) * .5 + b[2](u, v) * .25 + b[3](u, v) * .13) * .74);
      out[i + 3] = clamp(k(u, v));
    }
    const gl = this.gl, t = this.tex(gl.REPEAT);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, S, S, 0, gl.RGBA, gl.FLOAT, out);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    return t;
  },

  setAtlas(cv, rects) {
    const gl = this.gl; this.atlas = this.tex(gl.CLAMP_TO_EDGE, gl.LINEAR_MIPMAP_LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv); gl.generateMipmap(gl.TEXTURE_2D);
    this.rects = {};
    for (const n in rects) { const r = rects[n]; this.rects[n] = [(r[0] + 1) / cv.width, (r[1] + 1) / cv.height, (r[0] + r[2] - 1) / cv.width, (r[1] + r[3] - 1) / cv.height]; }
  },
  setHero(cv) {
    const gl = this.gl; gl.bindTexture(gl.TEXTURE_2D, this.heroTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
  },

  target(w, h) {
    const gl = this.gl, t = this.tex(gl.CLAMP_TO_EDGE);
    if (this.hdr) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    if (this.hdr && gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { this.hdr = false; return this.target(w, h); }
    return { t, f, w, h };
  },

  resize() {
    const r = this.canvas.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2) * this.quality;
    const cap = Math.min(1, Math.sqrt(3.4e6 / Math.max(1, r.width * r.height * dpr * dpr)));                  // не больше 3,4 млн точек
    const w = Math.max(2, Math.round(r.width * dpr * cap)), h = Math.max(2, Math.round(r.height * dpr * cap));
    this.cw = r.width; this.ch = r.height;
    if (this.scene && this.scene.w === w && this.scene.h === h) return;
    const gl = this.gl;
    for (const t of this.scene ? [this.scene, ...this.mips] : []) { gl.deleteTexture(t.t); gl.deleteFramebuffer(t.f); }
    this.canvas.width = w; this.canvas.height = h;
    this.scene = this.target(w, h); this.mips = [];
    let a = w, b = h;
    for (let i = 0; i < 6; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); this.mips.push(this.target(a, b)); }
  },

  /* ── кадр ── */
  bind(prog, tgt) {
    const gl = this.gl; gl.useProgram(prog.p);
    if (tgt !== undefined) { gl.bindFramebuffer(gl.FRAMEBUFFER, tgt ? tgt.f : null); gl.viewport(0, 0, tgt ? tgt.w : this.canvas.width, tgt ? tgt.h : this.canvas.height); }
  },
  at(unit, t, loc) { const gl = this.gl; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); if (loc) gl.uniform1i(loc, unit); },
  quad() { this.gl.bindVertexArray(this.vaoQ); this.gl.drawArrays(this.gl.TRIANGLE_STRIP, 0, 4); },

  world(v) {
    const gl = this.gl, P = this.p.world, u = P.u; this.v = v;
    this.bind(P, this.scene); gl.disable(gl.BLEND);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.surfTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, v.surf.length, 1, 0, gl.RED, gl.FLOAT, v.surf);
    this.at(0, this.surfTex, u.uSurf); this.at(1, this.noiseTex, u.uNoise);
    gl.uniform2f(u.uSurfR, v.surfX, 1 / v.surfW);
    gl.uniform2f(u.uCam, v.cx, v.cy); gl.uniform2f(u.uView, v.vw, v.vh);
    gl.uniform1f(u.uT, v.t); gl.uniform1f(u.uPx, v.vh / this.canvas.height); gl.uniform1f(u.uHy, v.hy);
    gl.uniform1f(u.uLine, v.line); gl.uniform1f(u.uLineK, v.lineK); gl.uniform1f(u.uFever, v.fever); gl.uniform1f(u.uFlash, v.flash);
    for (const k of COLS) if (u[k]) gl.uniform3fv(u[k], v.pal[k]);
    for (const k of NUMS) if (u[k]) gl.uniform1f(u[k], v.pal[k]);
    gl.uniform3f(u.uHero, v.hx, v.hy2, v.hg); gl.uniform3fv(u.uHeroC, v.hc);
    gl.uniform4fv(u.uPools, v.pools); gl.uniform3fv(u.uGey, v.gey);
    this.quad();
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  },

  /* спрайт: имя, x, y, ширина, высота, поворот, цвет, прозрачность, сложение (0…1), дымка воды (0…1) */
  spr(n, x, y, w, h, rot, r, g, b, a, add = 0, fog = 0, shear = 0) {
    if (this.n >= this.MAX) this.flush();
    const q = this.rects[n] || this.rects.glow, d = this.data; let i = this.n++ * 16;
    d[i++] = x; d[i++] = y; d[i++] = w; d[i++] = h; d[i++] = rot; d[i++] = add; d[i++] = fog; d[i++] = shear;
    d[i++] = q[0]; d[i++] = q[1]; d[i++] = q[2]; d[i++] = q[3]; d[i++] = r; d[i++] = g; d[i++] = b; d[i] = a;
  },
  /* вертикальный ломтик спрайта — из них складываются волнообразно плывущие тела */
  slice(n, u0, u1, x, y, w, h, shear, r, g, b, a, add, fog) {
    this.spr(n, x, y, w, h, 0, r, g, b, a, add, fog, shear);
    const q = this.rects[n], i = (this.n - 1) * 16 + 8; this.data[i] = lerp(q[0], q[2], u0); this.data[i + 2] = lerp(q[0], q[2], u1);
  },
  flush(tex) {
    if (!this.n) return;
    const gl = this.gl, P = this.p.spr, v = this.v; this.bind(P);
    gl.uniform2f(P.u.uCam, v.cx, v.cy); gl.uniform2f(P.u.uView, v.vw, v.vh);
    gl.uniform3fv(P.u.deep, v.pal.deep); gl.uniform3fv(P.u.shal, v.pal.shal);
    this.at(0, tex || this.atlas, P.u.uTex);
    gl.bindVertexArray(this.vaoS); gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, this.n * 16);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.n); this.n = 0;
  },
  hero(x, y, size, rot, k, a) {
    this.flush(); this.spr('glow', x, y, size, size, rot, k, k, k, a);
    this.data[8] = 0; this.data[9] = 0; this.data[10] = 1; this.data[11] = 1; this.flush(this.heroTex);
  },

  /* лента по точкам [x,y,…] от головы к хвосту */
  ribbon(pts, n, w0, w1, c1, c2, alpha) {
    if (n < 3) return; this.flush();
    n = Math.min(n, 160); const d = this.ribData; let k = 0;
    for (let i = 0; i < n; i++) {
      const p = Math.max(0, i - 1) * 2, q = Math.min(n - 1, i + 1) * 2;
      let dx = pts[q] - pts[p], dy = pts[q + 1] - pts[p + 1]; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
      const f = 1 - i / (n - 1), w = lerp(w1, w0, f), x = pts[i * 2], y = pts[i * 2 + 1];
      d[k++] = x - dy * w; d[k++] = y + dx * w; d[k++] = 1; d[k++] = Math.min(f, i / 7);
      d[k++] = x + dy * w; d[k++] = y - dx * w; d[k++] = -1; d[k++] = Math.min(f, i / 7);
    }
    const gl = this.gl, P = this.p.rib, v = this.v; this.bind(P);
    gl.uniform2f(P.u.uCam, v.cx, v.cy); gl.uniform2f(P.u.uView, v.vw, v.vh);
    gl.uniform3fv(P.u.c1, c1); gl.uniform3fv(P.u.c2, c2); gl.uniform1f(P.u.uA, alpha);
    gl.bindVertexArray(this.vaoR); gl.bindBuffer(gl.ARRAY_BUFFER, this.ribBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, d, 0, k);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, n * 2);
  },

  finish(q) {
    this.flush();
    const gl = this.gl, M = this.mips; gl.disable(gl.BLEND);
    let P = this.p.pre, src = this.scene;
    this.bind(P, M[0]); this.at(0, src.t, P.u.uTex); gl.uniform2f(P.u.uD, .5 / src.w * 1.5, .5 / src.h * 1.5); this.quad();
    P = this.p.down;
    for (let i = 1; i < M.length; i++) { src = M[i - 1]; this.bind(P, M[i]); this.at(0, src.t, P.u.uTex); gl.uniform2f(P.u.uD, 1 / src.w, 1 / src.h); this.quad(); }
    P = this.p.up; gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = M.length - 1; i > 0; i--) { src = M[i]; this.bind(P, M[i - 1]); this.at(0, src.t, P.u.uTex); gl.uniform2f(P.u.uD, .5 / src.w, .5 / src.h); gl.uniform1f(P.u.uK, .78); this.quad(); }
    gl.disable(gl.BLEND);
    P = this.p.post; const u = P.u; this.bind(P, null);
    this.at(0, this.scene.t, u.uTex); this.at(1, M[0].t, u.uBloom);
    gl.uniform1f(u.uT, this.v.t % 100); gl.uniform1f(u.uWet, q.wet); gl.uniform1f(u.uFast, q.fast); gl.uniform1f(u.uLow, q.low); gl.uniform1f(u.uGold, q.gold);
    gl.uniform1f(u.uFade, q.fade); gl.uniform3fv(u.uTint, q.tint); gl.uniform1f(u.uAsp, this.canvas.width / this.canvas.height);
    gl.uniform2f(u.uHeroUv, (this.v.hx - this.v.cx) / this.v.vw + .5, (this.v.hy2 - this.v.cy) / this.v.vh + .5);
    this.quad();
  },

  /* Подстройка разрешения под устройство: следим за временем кадра.
     Если меньшее разрешение не ускорило кадр, дело не в видеокарте (например, режим экономии на 30 кадрах) — возвращаем как было. */
  tune(ms) {
    if (ms > 120 || this.fixed) return;
    this.acc = (this.acc || 0) + ms; this.cnt = (this.cnt || 0) + 1;
    if (this.cnt < 45) return;
    const m = this.acc / this.cnt; this.acc = this.cnt = 0;
    if (this.was && m > this.was.m * .93) { this.quality = this.was.q; this.fixed = true; this.resize(); return; }
    this.was = null;
    if (m > 20.5 && this.quality > .4) { this.was = { m, q: this.quality }; this.quality = Math.max(.4, this.quality * (m > 30 ? .68 : .82)); this.resize(); }
  }
};
