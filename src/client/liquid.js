import { byHand } from './chip.js';

/* Makes a photograph behave like liquid. The photo itself is the texture, so at rest it is pixel-identical.
   "touch": slow movement inside given circles, plus ripples where the pointer goes.
   "flow": a slow swell across the whole frame. */
export function Liquid(img, opts) {
  const cv = document.createElement('canvas');
  cv.className = 'liquid';
  cv.setAttribute('aria-hidden', 'true');
  const gl = cv.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'low-power', failIfMajorPerformanceCaveat: true });
  // Without a graphics chip the browser would compute every pixel by hand and the page would stutter. There the photograph stays a photograph.
  if (!gl) return null;
  if (byHand(gl)) { gl.getExtension('WEBGL_lose_context')?.loseContext(); return null; }

  const vert = 'attribute vec2 p;varying vec2 v;void main(){v=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}';
  const frag = `#ifdef GL_FRAGMENT_PRECISION_HIGH
  precision highp float;
  #else
  precision mediump float;
  #endif
  varying vec2 v;uniform sampler2D uTex;uniform vec2 uBox,uOff,uDraw,uSize;uniform float uTime,uFlow,uK;uniform vec3 uDisc[2];uniform vec4 uDrop[8];uniform vec4 uLens;uniform vec2 uVel;
  float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
  float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
  void main(){
    vec2 pos=v*uBox;float gloss=0.,shade=0.;
    if(uLens.w>0.){
      float R=uLens.z*(.55+.45*uLens.w);vec2 rel=pos-uLens.xy;
      float sp=length(uVel);
      if(sp>.001){vec2 a=uVel/sp,b=vec2(-a.y,a.x);rel=a*dot(rel,a)/(1.+sp)+b*dot(rel,b)*(1.+sp*.7);}
      float r=length(rel)/R;
      float cs=length(rel-vec2(.17,.26)*R)/R;
      shade+=(1.-smoothstep(.72,1.34,cs))*smoothstep(.97,1.03,r)*.13*uLens.w;
      float inside=1.-smoothstep(1.-1.8/R,1.,r);
      if(inside>0.){
        vec3 N=vec3(rel/R,sqrt(max(0.,1.-r*r)));
        float far=max(0.,dot(rel/max(length(rel),.001),vec2(.6,.8)));
        gloss+=pow(max(0.,dot(N,normalize(vec3(-.5,-.64,.58)))),70.)*.9;
        gloss+=pow(max(0.,dot(N,normalize(vec3(-.3,-.4,.86)))),7.)*.055;
        gloss+=smoothstep(.42,.86,r)*(1.-smoothstep(.86,.99,r))*far*far*far*.3;
        shade+=smoothstep(.66,1.,r)*(1.-.85*far)*.17;
        pos+=(-rel*.36*(1.-r*r*r)+rel*.3*pow(r,9.))*uLens.w*inside;
        gloss*=inside*uLens.w;shade*=mix(1.,uLens.w,inside);
      }
    }
    vec2 uv=(pos-uOff)/uDraw;
    if(uv.x<0.||uv.x>1.||uv.y<0.||uv.y>1.){gl_FragColor=vec4(0.);return;}
    vec2 q=uv*uSize;vec2 p=q/uK;vec2 d=vec2(0.);float light=0.;
    if(uFlow>0.){
      float t=uTime*.075;
      vec2 a=vec2(n(p/330.+vec2(t,t*.6)),n(p/330.+vec2(7.-t*.8,3.+t)));
      d=(vec2(n(p/240.+a*1.8+t),n(p/240.+a*1.8-t+9.))-.5)*uFlow;
      light=(n(p/190.+a*2.6+vec2(t*2.4,0.))-.5)*.085;
    }else{
      float m=0.;
      for(int i=0;i<2;i++){m=max(m,1.-smoothstep(uDisc[i].z*.83,uDisc[i].z*.935,length(q-uDisc[i].xy)));}
      if(m>0.){
        float t=uTime*.21;
        d=(vec2(n(p/130.+vec2(t,0.)),n(p/130.+vec2(5.,-t)))-.5)*13.;
        for(int i=0;i<8;i++){
          vec4 r=uDrop[i];float age=uTime-r.z;
          if(r.w>0.&&age>0.&&age<4.2){
            vec2 to=(q-r.xy)/uK;float len=length(to)+.001;float x=len-age*210.;
            float env=exp(-x*x/4200.)*exp(-age*.95)*r.w*smoothstep(0.,.14,age);
            d+=to/len*sin(x*.072)*env*19.;light+=cos(x*.072)*env*.1;
          }
        }
        d*=m;light*=m;
        light+=m*.045*pow(max(0.,sin((p.x*.55+p.y)*.0055-uTime*.62)),14.);
      }
    }
    vec4 c=texture2D(uTex,(q+d*uK)/uSize);
    gl_FragColor=vec4(mix(c.rgb+light,vec3(.40,.14,.17),shade)+gloss,1.);
  }`;

  const make = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null; };
  const a = make(gl.VERTEX_SHADER, vert), b = make(gl.FRAGMENT_SHADER, frag);
  if (!a || !b) return null;
  const prog = gl.createProgram();
  gl.attachShader(prog, a); gl.attachShader(prog, b); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const U = {};
  ['uBox', 'uOff', 'uDraw', 'uSize', 'uTime', 'uFlow', 'uK', 'uDisc', 'uDrop', 'uLens', 'uVel'].forEach(n => (U[n] = gl.getUniformLocation(prog, n)));
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  for (const [p, val] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, p, val);

  const drops = new Float32Array(32), discs = new Float32Array(6);
  let slot = 0, ready = false, box = null, src = '', raf = 0, on = false, playing = true, time = 0, last = 0, idle = 0, scale = 1;

  /* the loose drop: a spring that follows the pointer and settles back where it rests */
  const lens = { x: 0, y: 0, vx: 0, vy: 0, a: 0, held: false, tx: 0, ty: 0, born: 0, placed: false };
  function rest() {
    const l = api.spec?.lens;
    return l ? [box.ox + (l[0] / box.iw) * box.dw, box.oy + (l[1] / box.ih) * box.dh, (l[2] / box.iw) * box.dw] : null;
  }
  /* The drop and its shadow stay whole: it may come up to an edge of the photograph, or to what lies over its foot, and never past it. */
  const keep = (v, low, high) => (high < low ? (low + high) / 2 : Math.min(high, Math.max(low, v)));
  const insideX = (x, r) => keep(x, r * 1.2, box.w - r * 1.55), insideY = (y, r) => keep(y, r * 1.2, box.foot - r * 1.68);
  function float(dt) {
    const home = box && rest();
    if (!home) return;
    const R = home[2];
    if (!lens.placed) { lens.x = insideX(home[0], R); lens.y = insideY(home[1], R); lens.placed = true; }
    const tx = insideX(lens.held ? lens.tx : home[0] + Math.sin(time * 0.42) * R * 0.14, R);
    const ty = insideY(lens.held ? lens.ty : home[1] + Math.cos(time * 0.31) * R * 0.11, R);
    const k = lens.held ? 110 : 26, c = lens.held ? 17 : 8.5;
    lens.vx += ((tx - lens.x) * k - lens.vx * c) * dt;
    lens.vy += ((ty - lens.y) * k - lens.vy * c) * dt;
    const x = lens.x + lens.vx * dt, y = lens.y + lens.vy * dt;
    lens.x = insideX(x, R); lens.y = insideY(y, R);
    if (lens.x !== x) lens.vx = 0;
    if (lens.y !== y) lens.vy = 0;
    lens.a += ((time > 0.9 ? 1 : 0) - lens.a) * Math.min(1, dt * 4);
  }

  function upload() {
    if (!img.complete || !img.naturalWidth) return;
    try {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
    } catch (e) { cv.remove(); return; }
    src = img.currentSrc || img.src;
    const spec = opts.spec(src);
    discs.fill(0);
    (spec.discs || []).forEach((d, i) => discs.set(d, i * 3));
    scale = spec.k || 1;
    api.spec = spec;
    ready = true;
    layout();
  }
  function layout() {
    const w = img.offsetWidth, h = img.offsetHeight;
    if (!ready || !w || !h) return;
    Object.assign(cv.style, { left: img.offsetLeft + 'px', top: img.offsetTop + 'px', width: w + 'px', height: h + 'px' });
    const dpr = Math.min(window.devicePixelRatio || 1, opts.flow ? 1 : 1.6);
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    gl.viewport(0, 0, cv.width, cv.height);
    const st = getComputedStyle(img), iw = img.naturalWidth, ih = img.naturalHeight;
    const s = st.objectFit === 'contain' ? Math.min(w / iw, h / ih) : Math.max(w / iw, h / ih);
    const [px, py] = st.objectPosition.split(' ').map(v => (v.endsWith('%') ? parseFloat(v) / 100 : 0.5));
    box = { w, h, dw: iw * s, dh: ih * s, ox: (w - iw * s) * px, oy: (h - ih * s) * py, iw, ih, foot: h - Math.max(0, opts.over?.(img) ?? 0) };
    lens.placed = false;
    paint();
    cv.classList.add('on');
  }
  function paint() {
    if (!ready || !box) return;
    gl.uniform2f(U.uBox, box.w, box.h); gl.uniform2f(U.uOff, box.ox, box.oy); gl.uniform2f(U.uDraw, box.dw, box.dh); gl.uniform2f(U.uSize, box.iw, box.ih);
    gl.uniform1f(U.uTime, time); gl.uniform1f(U.uFlow, opts.flow || 0); gl.uniform1f(U.uK, scale);
    gl.uniform3fv(U.uDisc, discs); gl.uniform4fv(U.uDrop, drops);
    const home = playing && lens.placed ? rest() : null;
    const speed = Math.hypot(lens.vx, lens.vy), stretch = speed > 1 ? Math.min(0.2, speed / 4200) / speed : 0;
    gl.uniform4f(U.uLens, lens.x, lens.y, home ? home[2] : 1, home ? lens.a : 0);
    gl.uniform2f(U.uVel, lens.vx * stretch, lens.vy * stretch);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function ripple(x, y, strength) {
    drops.set([x, y, time, strength], slot * 4);
    slot = (slot + 1) % 8;
  }
  let slow = 0;
  function step(now) {
    raf = 0;
    const gap = now - last, dt = Math.min(0.05, gap / 1000 || 0.016);
    last = now; time += dt;
    // A phone that cannot keep up for two seconds on end gets the photograph as it is, and its battery back.
    slow = time > 3 && gap > 45 && gap < 400 ? slow + 1 : Math.max(0, slow - 2);
    if (slow > 40) { ready = false; cv.classList.remove('on'); setTimeout(() => api.destroy(), 600); return; }
    const spec = api.spec;
    if (spec?.drops && (idle -= dt) < 0) {
      const d = spec.drops[Math.floor(Math.random() * spec.drops.length)];
      ripple(d[0], d[1], 0.75);
      idle = 2.6 + Math.random() * 1.8;
    }
    float(dt);
    paint();
    run();
  }
  function run() { if (!raf && on && playing && ready && !document.hidden) raf = requestAnimationFrame(step); }

  /* pointer → photo pixels */
  const across = (e, r) => (opts.mirrored ? r.right - e.clientX : e.clientX - r.left);
  let px = -1e4, py = -1e4, when = 0;
  function point(e, strength, spacing) {
    if (!ready || !box || !playing || opts.flow) return;
    const r = cv.getBoundingClientRect();
    if (!r.width) return;
    const x = ((across(e, r) / r.width) * box.w - box.ox) / box.dw * box.iw;
    const y = (((e.clientY - r.top) / r.height) * box.h - box.oy) / box.dh * box.ih;
    const now = performance.now();
    if (spacing && (Math.hypot(x - px, y - py) < 70 * scale || now - when < 130)) return;
    let inside = false;
    for (let i = 0; i < 2; i++) if (Math.hypot(x - discs[i * 3], y - discs[i * 3 + 1]) < discs[i * 3 + 2]) inside = true;
    if (!inside) return;
    px = x; py = y; when = now; idle = 3.2;
    ripple(x, y, strength);
  }
  const ac = new AbortController(), signal = ac.signal;
  if (opts.host) {
    opts.host.addEventListener('pointermove', e => point(e, 0.55, true), { passive: true, signal });
    opts.host.addEventListener('pointerdown', e => point(e, 1.25, false), { passive: true, signal });
    const hold = e => {
      const r = cv.getBoundingClientRect();
      if (!r.width || (e.pointerType === 'touch' && !e.pressure)) return;
      lens.tx = across(e, r); lens.ty = e.clientY - r.top; lens.held = true;
    };
    const free = () => { lens.held = false; };
    opts.host.addEventListener('pointermove', hold, { passive: true, signal });
    opts.host.addEventListener('pointerdown', hold, { passive: true, signal });
    opts.host.addEventListener('pointerleave', free, { passive: true, signal });
    opts.host.addEventListener('pointercancel', free, { passive: true, signal });
    opts.host.addEventListener('pointerup', e => { if (e.pointerType === 'touch') free(); }, { passive: true, signal });
  }

  const api = {
    spec: null,
    see(v) { if (v === on) return; on = v; if (v) { last = performance.now(); run(); } else if (raf) { cancelAnimationFrame(raf); raf = 0; } },
    play(v) { playing = v; if (v) { last = performance.now(); run(); } },
    destroy() {
      on = false; ready = false;
      if (raf) cancelAnimationFrame(raf);
      raf = 0; ac.abort(); observer.disconnect(); cv.remove();
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  };
  (img.closest('picture') || img).after(cv);
  img.addEventListener('load', upload, { signal });
  const observer = new ResizeObserver(layout);
  observer.observe(img);
  document.addEventListener('visibilitychange', () => { last = performance.now(); run(); }, { signal });
  cv.addEventListener('webglcontextlost', e => { e.preventDefault(); ready = false; cv.remove(); }, { signal });
  upload();
  return api;
};
