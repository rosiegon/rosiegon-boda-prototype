/* BODA 말랑이 soft-body (WebGL)
   원본 말랑이 이미지를 격자 메시에 입혀 스프링 물리로 변형한다.
   - 누르기: 누른 자리가 쏙 들어가고(어두워짐) 눈이 >< 로, 오래 누르면 납작
   - 끌기: 잡은 쪽으로 늘어남
   - 놓기: 말랑함(soft 0~1)에 따라 출렁이며 복귀
   - soft 값이 클수록 퍼지고 처지는 모양 + 더 오래 찰랑거림 */
(function () {
  const N = 28;                       // grid nodes per side

  const VS = `
attribute vec2 aPos; attribute vec2 aUv;
uniform vec2 uScale; uniform vec2 uOff;
varying vec2 vUv;
void main(){ vUv=aUv; vec2 p=(aPos-0.5)*uScale+uOff; gl_Position=vec4(p.x,-p.y,0.,1.); }`;
  const FS = `
precision mediump float;
varying vec2 vUv;
uniform sampler2D uBody, uEyes, uSquint;
uniform float uBlend, uBlink, uSq, uEyePass, uHue;
uniform vec2 uEyeC; uniform vec3 uPress;
vec3 hueRot(vec3 c, float a){ float s=sin(a), k=cos(a); return vec3(
  dot(c,vec3(.213+k*.787-s*.213,.715-k*.715-s*.715,.072-k*.072+s*.928)),
  dot(c,vec3(.213-k*.213+s*.143,.715+k*.285+s*.140,.072-k*.072-s*.283)),
  dot(c,vec3(.213-k*.213-s*.787,.715-k*.715+s*.715,.072+k*.928+s*.072))); }
vec4 tex(sampler2D s, vec2 uv){ vec4 t=texture2D(s,uv); vec2 m=step(vec2(.02),uv)*step(uv,vec2(.98)); return t*(m.x*m.y); } // sample first, mask after: a branch before texture2D breaks mipmap derivatives on GPUs and draws thin lines
void main(){
  vec4 c;
  if(uEyePass<.5){ c=tex(uBody,vUv); }
  else{
    vec2 e=uEyeC+(vUv-uEyeC)*vec2(1.,1./max(uBlink,.04));
    vec4 o=tex(uEyes,e); vec4 q=tex(uSquint,vUv);
    vec4 po=vec4(o.rgb*o.a,o.a)*(1.-uSq), pq=vec4(q.rgb*q.a,q.a)*uSq;
    vec4 pc=pq+po*(1.-pq.a);
    c=vec4(pc.rgb/max(pc.a,1e-4),pc.a);
  }
  vec3 rgb=c.rgb+uBlend*(c.rgb-c.rgb*c.rgb);          // original's screen layer
  rgb=clamp(hueRot(rgb,uHue),0.,1.);                 // 감정 색 (CSS hue-rotate와 같은 행렬)
  float d=distance(vUv,uPress.xy);
  rgb*=1.-.34*uPress.z*exp(-d*d/(2.*.13*.13));         // dent darkening (video)
  gl_FragColor=vec4(rgb*c.a,c.a);
}`;

  function img(src) { return new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; }); }

  function squintCanvas(eyes) { // "> <" drawn where the original eyes sit
    const c = document.createElement('canvas'); c.width = c.height = 500;
    const g = c.getContext('2d'); g.strokeStyle = '#150c26'; g.lineWidth = 4.2; g.lineCap = g.lineJoin = 'round';
    const [L, R] = eyes, w = 6.5, h = 7.5;
    g.beginPath(); g.moveTo(L[0] - w, L[1] - h); g.lineTo(L[0] + w, L[1]); g.lineTo(L[0] - w, L[1] + h); g.stroke();
    g.beginPath(); g.moveTo(R[0] + w, R[1] - h); g.lineTo(R[0] - w, R[1]); g.lineTo(R[0] + w, R[1] + h); g.stroke();
    return c;
  }

  class Jelly {
    constructor(canvas, o) {
      this.cv = canvas; this.o = o; this.geo(o); this.soft = o.soft ?? .5; this.ready = false;
      this.press = null; this.st = 0; this.stT = 0; this.nextStretch = 4 + Math.random() * 3; this.dent = 0; this.sq = 0; this.squash = 0; this.blink = 1; this.t = 0;
      this.nextBlink = 1.5 + Math.random() * 2;
      const n = N * N;
      this.rest = new Float32Array(n * 2); this.p = new Float32Array(n * 2); this.v = new Float32Array(n * 2);
      this.tgt = new Float32Array(n * 2); this.uv = new Float32Array(n * 2);
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = (j * N + i) * 2; this.uv[k] = i / (N - 1); this.uv[k + 1] = j / (N - 1); }
      this.shapeRest(); this.p.set(this.rest);
      this.init().catch(e => console.warn('jelly', e));
      this.bind();
    }
    geo(o) { this.B = o.B ?? .922; this.CX = o.CX ?? .508; this.H = o.H ?? .78; } // base line, center x, height (uv, from asset bbox)
    // 2의 거듭제곱 텍스처(1024 토끼 렌더)는 밉맵을 만들어 작게 그려도 거칠지 않게
    async load(o) {
      const gl = this.gl, [b, e] = await Promise.all([img(o.body), img(o.eyes)]);
      const hc = document.createElement('canvas'); hc.width = hc.height = 100; const hg = hc.getContext('2d'); hg.drawImage(b, 0, 0, 100, 100); this.alpha = hg.getImageData(0, 0, 100, 100).data;
      const mk = (im, unit) => { const t = this.tex[unit] || (this.tex[unit] = gl.createTexture()); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im); const pot = x => x > 0 && (x & (x - 1)) === 0, mip = pot(im.width) && pot(im.height); if (mip) gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); };
      mk(b, 0); mk(e, 1); mk(squintCanvas(o.eyePts), 2);
      gl.uniform1f(this.u.uBlend, o.blend); gl.uniform2f(this.u.uEyeC, o.eyeC[0], o.eyeC[1]);
    }
    /* 다른 캐릭터 모양으로 교체: 텍스처와 기준선을 바꾸고 출렁이며 자리잡는다 */
    async setShape(o) {
      const id = (this.shapeId = (this.shapeId || 0) + 1);
      Object.assign(this.o, o); if (!this.ready) return;
      await this.load(this.o); if (id !== this.shapeId) return;
      this.geo(this.o); this.press = null; this.shapeRest(); this.p.set(this.rest); this.v.fill(0);
      this.squash = .3; this.kick(1.6);
    }
    async init() {
      const gl = this.gl = this.cv.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: true });
      if (!gl) throw new Error('no webgl');
      const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw gl.getShaderInfoLog(x); return x; };
      const pr = this.pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr); gl.useProgram(pr);
      this.u = {}; ['uScale', 'uOff', 'uBody', 'uEyes', 'uSquint', 'uBlend', 'uBlink', 'uSq', 'uEyePass', 'uEyeC', 'uPress', 'uHue'].forEach(k => this.u[k] = gl.getUniformLocation(pr, k));
      this.pb = gl.createBuffer(); const ub = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, ub); gl.bufferData(gl.ARRAY_BUFFER, this.uv, gl.STATIC_DRAW);
      const aUv = gl.getAttribLocation(pr, 'aUv'); gl.enableVertexAttribArray(aUv); gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 0, 0);
      const idx = []; for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) { const a = j * N + i; idx.push(a, a + 1, a + N, a + 1, a + N + 1, a + N); }
      this.ni = idx.length; const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
      this.tex = []; await this.load(this.o); this.geo(this.o); this.shapeRest(); this.p.set(this.rest);
      gl.uniform1i(this.u.uBody, 0); gl.uniform1i(this.u.uEyes, 1); gl.uniform1i(this.u.uSquint, 2);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      this.ready = true; this.resize();
    }
    resize() {
      const r = this.cv.getBoundingClientRect(), d = Math.min(3, (window.devicePixelRatio || 1) * Math.max(1, r.width / this.cv.offsetWidth || 1));
      this.cv.width = Math.round(this.cv.offsetWidth * d); this.cv.height = Math.round(this.cv.offsetHeight * d);
    }
    setSoft(s) { this.soft = s; }
    play(m) { this.anim = m ? { m, t0: this.t } : null; } // 레퍼런스 모션 재생 (Jelly.MOTION[i])
    setHue(deg, now) { this.hueT = deg; if (now) this.hue = deg; }
    kick(a) { // 찰랑: 위쪽이 더 크게 출렁이도록 속도를 준다
      const { B, CX, H } = this;
      for (let k = 0; k < N * N * 2; k += 2) { const t = Math.max(0, (B - this.rest[k + 1]) / H); this.v[k + 1] -= a * t; this.v[k] += a * .35 * (this.rest[k] - CX); }
    }
    /* rest shape for current softness (0 = original asset) */
    shapeRest(breath = 0) {
      const { B, CX, H } = this, s = this.soft, hs = (1 - .24 * s) * (1 + breath), r = this.rest;
      for (let k = 0; k < N * N * 2; k += 2) {
        const u = this.uv[k], v = this.uv[k + 1], t = Math.min(1, Math.max(0, (B - v) / H)), dx = (u - CX);
        const ws = (1 + .2 * s * Math.pow(1 - t, 1.4) - .12 * s * t) * (1 - breath * .6);
        let vv = B - (B - v) * hs;
        vv += .1 * s * s * t * Math.min(1, (dx / .42) ** 2);          // shoulders droop → tent (높음)
        r[k] = CX + dx * ws; r[k + 1] = vv;
      }
    }
    toUv(e) { const r = this.cv.getBoundingClientRect(), S = this.o.S / this.o.W; return [((e.clientX - r.left) / r.width - (this.o.cx ?? .5)) / S + .5, ((e.clientY - r.top) / r.height - this.o.cy) / (this.o.S / this.o.Hh) + .5]; }
    nearest(u, v) { let b = 0, bd = 1e9; for (let k = 0; k < N * N * 2; k += 2) { const d = (this.p[k] - u) ** 2 + (this.p[k + 1] - v) ** 2; if (d < bd) { bd = d; b = k; } } return b; }
    bind() {
      const cv = this.cv;
      cv.addEventListener('pointerdown', e => {
        if (!this.ready) return; const [u, v] = this.toUv(e), k = this.nearest(u, v), ru = this.uv[k], rv = this.uv[k + 1];
        const a = this.alpha[(Math.min(99, Math.max(0, Math.round(rv * 99))) * 100 + Math.min(99, Math.max(0, Math.round(ru * 99)))) * 4 + 3];
        if (a < 60) return;
        e.preventDefault(); cv.setPointerCapture(e.pointerId);
        this.press = { u0: u, v0: v, u, v, ru, rv, t0: this.t, drag: false };
      });
      cv.addEventListener('pointermove', e => {
        const P = this.press; if (!P) return; const [u, v] = this.toUv(e); P.u = u; P.v = v;
        if (!P.drag && Math.hypot(u - P.u0, v - P.v0) > .045) P.drag = true;
      });
      const up = () => {
        const P = this.press; if (!P) return; this.press = null; const { B, CX, H } = this;
        // pop back out: impulse away from the dent so it springs (찰랑)
        const amp = (1.2 + 1.6 * this.soft) * (P.drag ? .4 : 1) * Math.max(.4, this.dent);
        for (let k = 0; k < N * N * 2; k += 2) {
          const dx = this.uv[k] - P.ru, dy = this.uv[k + 1] - P.rv, g = Math.exp(-(dx * dx + dy * dy) / (2 * .2 * .2));
          const ox = this.rest[k] - CX, oy = this.rest[k + 1] - B, l = Math.hypot(ox, oy) || 1, w = Math.min(1, Math.max(0, -oy / H) * 4);
          this.v[k] += ox / l * g * amp * .6 * w; this.v[k + 1] += oy / l * g * amp * w;
        }
        this.sqHold = this.t + .28;
      };
      cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    }
    step(dt) {
      this.t += dt; const { B, CX, H } = this, s = this.soft, P = this.press;
      this.shapeRest(.012 * Math.sin(this.t * 2.3));
      // interaction amounts
      const pressing = P && !P.drag;
      this.dent += ((pressing ? 1 : 0) - this.dent) * Math.min(1, dt * (pressing ? 14 : 20));
      const hold = pressing ? Math.min(1, Math.max(0, (this.t - P.t0 - .25) / .9)) : 0;
      this.squash += (hold * .44 - this.squash) * Math.min(1, dt * 8);
      const wantSq = P || (this.sqHold && this.t < this.sqHold) ? 1 : 0;
      this.sq += (wantSq - this.sq) * Math.min(1, dt * 18);
      // blink
      if (this.t > this.nextBlink) { this.blinkT = this.t; this.nextBlink = this.t + 2.2 + Math.random() * 3; if (Math.random() < .25) this.dbl = this.t + .28; }
      if (this.dbl && this.t > this.dbl) { this.blinkT = this.t; this.dbl = 0; }
      const bt = this.blinkT ? (this.t - this.blinkT) / .16 : 9; this.blink = bt < 1 ? Math.max(.08, Math.abs(1 - 2 * bt)) : 1;
      // targets
      // 가끔 위로 쭉 늘어났다가 출렁이며 돌아옴
      if (!P && this.t > this.nextStretch) { this.stT = this.t; this.nextStretch = this.t + 6 + Math.random() * 4; }
      const se = this.t - this.stT, stTarget = this.stT && se < 1.05 ? Math.min(1, se / .35) : 0;
      if (this.stT && se > 1.05 && !this.stDone) { this.stDone = true; this.blinkT = this.t + .05; }
      if (se < .1) this.stDone = false;
      this.st += (stTarget - this.st) * Math.min(1, dt * (stTarget ? 7 : 16));
      const T = this.tgt, R = this.rest, sqz = this.squash, dent = this.dent, st = this.st;
      let du = 0, dv = 0; if (P && P.drag) { du = P.u - P.u0; dv = P.v - P.v0; const l = Math.hypot(du, dv), m = .32; if (l > m) { du *= m / l; dv *= m / l; } }
      for (let k = 0; k < N * N * 2; k += 2) {
        let x = R[k], y = R[k + 1]; const t = Math.min(1, Math.max(0, (B - y) / H));
        // long-press squash: flatten + spread (pancake in the video)
        if (y < B) y = B - (B - y) * (1 - sqz); x = CX + (x - CX) * (1 + sqz * .5);
        // 늘어짐: 위로 쭉 늘어나며 홀쭉해짐 (참고 영상)
        if (y < B) y = B - (B - y) * (1 + .36 * st); x = CX + (x - CX) * (1 - .2 * st);
        // 가장자리 꿀렁임: 몸 중심 기준으로 천천히 물결
        { const ox = x - CX, oy = y - (B - H * .5), th = Math.atan2(oy, ox), w = Math.min(1, t * 2.2);
          const r = (.022 * Math.sin(2 * th + 1.3 * this.t) + .016 * Math.sin(3 * th - 1.9 * this.t + 1) + .01 * Math.sin(5 * th + 2.6 * this.t)) * (.6 + .8 * s) * w;
          x += ox * r; y += oy * r; }
        if (P) {
          const dx = this.uv[k] - P.ru, dy = this.uv[k + 1] - P.rv, d2 = dx * dx + dy * dy;
          if (!P.drag) {
            const g = Math.exp(-d2 / (2 * .15 * .15)), ox = CX - x, oy = B - y, l = Math.hypot(ox, oy) || 1;
            x += ox / l * g * dent * .16; y += oy / l * g * dent * .2;
          } else {
            const g = Math.exp(-d2 / (2 * .28 * .28)), anc = Math.min(1, t * 3);
            x += (du * g * .9 + du * .1) * anc; y += (dv * g * .9 + dv * .1) * anc;
          }
        }
        T[k] = x; T[k + 1] = R[k + 1] >= B ? y : Math.min(y, B + .006);
      }
      // springs
      const K = 260 - 190 * s, C = 15 - 11 * s, KN = 120, p = this.p, v = this.v;
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const k = (j * N + i) * 2; let lx = 0, ly = 0, c = 0;
        if (i > 0) { lx += (p[k - 2] - p[k]) - (T[k - 2] - T[k]); ly += (p[k - 1] - p[k + 1]) - (T[k - 1] - T[k + 1]); c++; }
        if (i < N - 1) { lx += (p[k + 2] - p[k]) - (T[k + 2] - T[k]); ly += (p[k + 3] - p[k + 1]) - (T[k + 3] - T[k + 1]); c++; }
        if (j > 0) { const q = k - N * 2; lx += (p[q] - p[k]) - (T[q] - T[k]); ly += (p[q + 1] - p[k + 1]) - (T[q + 1] - T[k + 1]); c++; }
        if (j < N - 1) { const q = k + N * 2; lx += (p[q] - p[k]) - (T[q] - T[k]); ly += (p[q + 1] - p[k + 1]) - (T[q + 1] - T[k + 1]); c++; }
        v[k] += (K * (T[k] - p[k]) + KN * lx / c - C * v[k]) * dt;
        v[k + 1] += (K * (T[k + 1] - p[k + 1]) + KN * ly / c - C * v[k + 1]) * dt;
      }
      for (let k = 0; k < N * N * 2; k++) p[k] += v[k] * dt;
    }
    frame(dt) {
      if (!this.ready) return;
      if (this.cv.offsetWidth && Math.abs(this.cv.width - this.cv.offsetWidth * Math.min(3, (devicePixelRatio || 1) * Math.max(1, this.cv.getBoundingClientRect().width / this.cv.offsetWidth))) > 2) this.resize();
      const steps = 3; for (let i = 0; i < steps; i++) this.step(Math.min(dt, 1 / 30) / steps);
      const gl = this.gl, o = this.o; gl.viewport(0, 0, this.cv.width, this.cv.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      let PP = this.p, A = this.anim;
      if (A) { // 레퍼런스 모션: 바닥 기준으로 높이·너비를 바꾸고 살짝 떠오른다
        const m = A.m, f = (this.t - A.t0) / .04, n = m.h.length - 1;
        if (f >= n) this.anim = null;
        else {
          const i = Math.floor(f), a = f - i, at = x => x[i] + (x[Math.min(n, i + 1)] - x[i]) * a, e = Math.max(0, (f - (n - 6)) / 6);
          const h = at(m.h) + (1 - at(m.h)) * e, w = at(m.w) + (1 - at(m.w)) * e, l = at(m.l) * (1 - e), { B, CX, H } = this;
          const q = this.q || (this.q = new Float32Array(this.p.length));
          for (let k = 0; k < q.length; k += 2) { q[k] = CX + (PP[k] - CX) * w; q[k + 1] = B - (B - PP[k + 1]) * h - l * H; }
          PP = q;
        }
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, this.pb); gl.bufferData(gl.ARRAY_BUFFER, PP, gl.DYNAMIC_DRAW);
      const aPos = gl.getAttribLocation(this.pr, 'aPos'); gl.enableVertexAttribArray(aPos); gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
      gl.uniform2f(this.u.uScale, o.S / o.W * 2, o.S / o.Hh * 2); gl.uniform2f(this.u.uOff, ((o.cx ?? .5) - .5) * 2, (o.cy - .5) * 2);
      this.hue = (this.hue || 0) + ((this.hueT || 0) - (this.hue || 0)) * Math.min(1, dt * 1.1); gl.uniform1f(this.u.uHue, this.hue * Math.PI / 180);
      const P = this.press; gl.uniform3f(this.u.uPress, P ? P.ru : 0, P ? P.rv : 0, this.dent);
      gl.uniform1f(this.u.uBlink, this.blink); gl.uniform1f(this.u.uSq, this.sq);
      gl.uniform1f(this.u.uEyePass, 0); gl.drawElements(gl.TRIANGLES, this.ni, gl.UNSIGNED_SHORT, 0);
      gl.uniform1f(this.u.uEyePass, 1); gl.drawElements(gl.TRIANGLES, this.ni, gl.UNSIGNED_SHORT, 0);
    }
  }
  // 점성도별 모션 (팀원 레퍼런스 GIF 3종, 40ms 프레임마다 높이·너비·떠오름 비율. 마지막 자세 = 1)
  Jelly.MOTION=[{h:[1,0.827,0.801,0.777,0.76,0.765,0.794,0.83,0.872,0.92,0.956,0.984,1.018,1.055,1.08,1.092,1.1,1.099,1.089,1.074,1.055,1.032,1.004,0.972,0.948,0.931,0.921,0.917,0.916,0.917,0.924,0.933,0.948,0.968,0.984,0.995,1.006,1.016,1.024,1.027,1.027,1.027,1.021,1.012,1.004,0.997,0.991],w:[1,1.076,1.098,1.101,1.082,1.063,1.061,1.058,1.026,0.995,0.993,1.003,1.004,1.003,1.0,0.995,0.997,1.001,1.0,0.999,0.998,0.998,1.0,1.001,1.003,1.005,1.005,1.005,1.008,1.008,1.003,1.001,1.001,1.001,0.999,0.999,0.999,0.999,0.999,1.0,1.001,1.0,0.999,1.0,1.001,1.0,0.999],l:[0,0.0,0.004,0.017,0.029,0.024,0.008,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0]},{h:[1,0.76,0.765,0.81,0.857,0.86,0.843,0.852,0.892,0.936,0.968,0.996,1.011,1.01,1.011,1.022,1.032,1.027,1.011,0.997,0.988,0.981,0.98,0.985,0.986,0.982,0.98,0.983,0.991,1.0,1.006,1.007,1.003,0.997,0.994,0.994,0.992,0.989,0.988,0.992,0.996,0.997,0.998,1.0,1.001,1.0,0.998],w:[1,1.15,1.132,1.097,1.076,1.078,1.077,1.053,1.013,0.997,1.011,1.019,1.003,0.985,0.983,0.985,0.983,0.987,0.995,0.997,0.999,1.006,1.011,1.013,1.013,1.01,1.008,1.005,1.0,0.997,0.995,0.992,0.994,0.999,1.002,1.005,1.008,1.008,1.007,1.005,1.003,1.001,0.999,0.999,1.0,1.001,1.001],l:[0,0.0,0.0,0.006,0.026,0.053,0.065,0.057,0.032,0.008,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0]},{h:[1,0.951,0.88,0.814,0.802,0.829,0.879,0.918,0.905,0.876,0.867,0.871,0.883,0.897,0.905,0.92,0.941,0.946,0.94,0.936,0.938,0.948,0.964,0.99,1.013,1.024,1.034,1.047,1.056,1.058,1.061,1.067,1.072,1.076,1.081,1.085,1.078,1.064,1.049,1.025,1.006,0.997,0.992,0.996,1.005,1.011],w:[1,1.114,1.117,1.117,1.114,1.096,1.066,1.049,1.055,1.067,1.068,1.059,1.052,1.054,1.056,1.054,1.045,1.031,1.023,1.022,1.024,1.026,1.02,1.01,1.001,0.995,0.992,0.991,0.989,0.989,0.989,0.991,0.99,0.987,0.986,0.987,0.992,0.997,1.001,1.006,1.007,1.007,1.006,1.003,0.997,0.993],l:[0,0.0,0.0,0.0,0.0,0.0,0.0,0.005,0.016,0.023,0.018,0.006,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0]}]; // 0 낮음 · 1 보통 · 2 높음
  window.Jelly = Jelly;
})();
