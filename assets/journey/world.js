/* The journey, drawn in WebGL2.
   Every key frame comes with a depth map and the motion to the next key (see 3d/scene/package_motion.py).
   The shader uses them to place the camera anywhere between two keys and to look around inside the scene,
   so movement is continuous at the screen's own refresh rate, however few frames have arrived. */

const VERT = `#version 300 es
out vec2 v;
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);v=vec2(p.x,1.-p.y);gl_Position=vec4(p*2.-1.,0.,1.);}`

const MOTION = `
precision highp sampler2DArray;
uniform sampler2DArray grid,back;     // towards the next key + depth + water; towards the previous key + depth + busy
uniform vec4 view;                    // screen to frame
uniform vec2 keys,look,scale;
uniform float t,pivot;
// How far a point of a key moves on screen: towards the other key by f, plus looking around by its depth.
// Depth is stored as a square root, so far layers keep their steps.
vec3 ahead(vec2 p){vec4 g=texture(grid,vec3(p,keys.x));float d=g.b*g.b;return vec3((g.rg*255.-128.)/127.*scale.x*t-look*(d-pivot),d);}
vec3 behind(vec2 p){vec4 g=texture(back,vec3(p,keys.y));float d=g.b*g.b;return vec3((g.rg*255.-128.)/127.*scale.y*(1.-t)-look*(d-pivot),d);}
`

/* First pass, half size: which point of each key frame is seen at every place on screen? Several starting guesses;
   the nearest surface that really lands there wins, so near things pass cleanly in front of far ones. */
const TRACE = `#version 300 es
precision highp float;`+MOTION+`
in vec2 v;
layout(location=0) out vec4 at;
layout(location=1) out vec4 sure;
vec3 first(vec2 s){
 vec2 size=vec2(textureSize(grid,0).xy),e=clamp(s,0.,1.),m0=ahead(e).xy;
 vec2 a=e-m0;
 bool busy=texture(back,vec3(e,keys.x)).a>.02;
 if(!busy){for(int j=0;j<3;j++)a=s-ahead(clamp(a,0.,1.)).xy;return vec3(clamp(a,0.,1.),1.);}
 vec3 best=vec3(clamp(a,0.,1.),0.);float top=-1.,reach=clamp(scale.x*t,.004,.16);
 for(int i=0;i<6;i++){
  vec2 g=i==1?vec2(reach*.5,0.):i==2?vec2(-reach*.5,0.):i==3?vec2(0.,reach):i==4?vec2(0.,-reach):vec2(0.);
  a=i==5?s:s-ahead(clamp(i==0||i>2?s-m0*float(i==0)+g:s-m0+g,0.,1.)).xy;
  for(int j=0;j<3;j++)a=s-ahead(clamp(a,0.,1.)).xy;
  vec2 c=clamp(a,0.,1.);vec3 m=ahead(c);
  float miss=length((c+m.xy-s)*vec2(1.78,1.));
  // Cells that straddle an edge would stretch like rubber: trust them less.
  float tear=length(ahead((floor(c*size)+.5)/size).xy-m.xy);
  float ok=smoothstep(.006,.0008,miss)*smoothstep(.02,.006,tear),score=ok*(.15+m.z);
  if(score>top){top=score;best=vec3(c,ok);}
 }
 return best;
}
vec3 second(vec2 s){
 vec2 size=vec2(textureSize(grid,0).xy),e=clamp(s,0.,1.),m0=behind(e).xy;
 vec2 a=e-m0;
 bool busy=texture(back,vec3(e,keys.y)).a>.02;
 if(!busy){for(int j=0;j<3;j++)a=s-behind(clamp(a,0.,1.)).xy;return vec3(clamp(a,0.,1.),1.);}
 vec3 best=vec3(clamp(a,0.,1.),0.);float top=-1.,reach=clamp(scale.y*(1.-t),.004,.16);
 for(int i=0;i<6;i++){
  vec2 g=i==1?vec2(reach*.5,0.):i==2?vec2(-reach*.5,0.):i==3?vec2(0.,reach):i==4?vec2(0.,-reach):vec2(0.);
  a=i==5?s:s-behind(clamp(i==0||i>2?s-m0*float(i==0)+g:s-m0+g,0.,1.)).xy;
  for(int j=0;j<3;j++)a=s-behind(clamp(a,0.,1.)).xy;
  vec2 c=clamp(a,0.,1.);vec3 m=behind(c);
  float miss=length((c+m.xy-s)*vec2(1.78,1.));
  // Cells that straddle an edge would stretch like rubber: trust them less.
  float tear=length(behind((floor(c*size)+.5)/size).xy-m.xy);
  float ok=smoothstep(.006,.0008,miss)*smoothstep(.02,.006,tear),score=ok*(.15+m.z);
  if(score>top){top=score;best=vec3(c,ok);}
 }
 return best;
}
void main(){
 vec2 s=v*view.xy+view.zw;
 vec3 A=first(s),B=second(s);
 at=vec4(A.xy-s,B.xy-s);sure=vec4(A.z,B.z,0.,1.);
}`

const FRAG = `#version 300 es
precision highp float;`+MOTION+`
in vec2 v;
out vec4 o;
uniform sampler2D atlas,fullA,fullB,app;
uniform highp sampler2D spots,sures;
uniform sampler2D grain;
uniform vec4 cellA,cellB;
uniform vec2 winA,winB,has,lamp,needle,fall;
uniform vec2 ink;uniform float shape,time,reveal,bloom,lantern,spin,mist,phone,dust,aspect,cloud,lift,rush;
uniform vec3 haze;
uniform mat3 toPhone;

float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=p-i;return texture(grain,(i+f*f*(3.-2.*f)+.5)/128.).r;}
float fbm(vec2 p){return noise(p)*.55+noise(p*2.1+7.)*.28+noise(p*4.3+19.)*.17;}
vec2 mirror(vec2 p){p=abs(p);return 1.-abs(1.-p);}

vec3 pick(vec2 p,vec4 c,sampler2D full,vec2 win,float ready){
 p=mirror(p);
 vec3 a=texture(atlas,c.xy+clamp(p,vec2(.004,.006),vec2(.996,.994))*c.zw).rgb;
 vec2 q=vec2((p.x-win.x)/win.y,p.y);
 ready*=smoothstep(0.,.012,q.x)*smoothstep(1.,.988,q.x);
 if(ready>0.)a=mix(a,texture(full,q).rgb,ready);
 return a;
}
float share;
vec3 both(vec2 a,vec2 b){return mix(pick(a,cellA,fullA,winA,has.x),pick(b,cellB,fullB,winB,has.y),share);}
void main(){
 vec2 s=v*view.xy+view.zw;
 ivec2 spot=ivec2(v*vec2(textureSize(spots,0)));spot.y=textureSize(spots,0).y-1-spot.y;
 vec4 at=texelFetch(spots,spot,0);vec2 ok=texelFetch(sures,spot,0).rg;
 vec2 a=s+at.xy,b=s+at.zw,r;
 for(int i=0;i<2;i++){
  r=clamp(s-ahead(a).xy,0.,1.);if(length(r-a)<.006)a=r;
  r=clamp(s-behind(b).xy,0.,1.);if(length(r-b)<.006)b=r;
 }
 float da=ahead(a).z,db=behind(b).z,n=max(da,db);
 float wa=(1.-t)*(ok.x+.002)*exp((da-n)*18.*ok.y),wb=t*(ok.y+.002)*exp((db-n)*18.*ok.x);
 share=wb/max(wa+wb,1e-6);
 vec2 p=s;
 float d=mix(da,db,share),m=mix(texture(grid,vec3(a,keys.x)).a,texture(grid,vec3(b,keys.y)).a,share);
 float water=1.-smoothstep(.1,.36,abs(m-.43)),drop=smoothstep(.45,.95,m);
 if(water>.01){
  // Ripples travel even when the page is still. They shrink with distance.
  float r=.25+d;
  vec2 w=vec2(noise(p*vec2(38.,90.)/r+time*vec2(.5,1.1)),noise(p*vec2(46.,110.)/r-time*vec2(.4,.9)+31.))-.5;
  a+=w*.0042*r*water;b+=w*.0042*r*water;
 }
 vec3 c=both(a,b);
 if(drop>.01){
  // The fall keeps falling: two copies of the water slide down and cross-fade.
  float h=fract(time*.42),k=fract(h+.5);
  vec2 q=vec2((noise(vec2(p.x*60.,p.y*9.-time*1.6))-.5)*.004,0.);
  vec3 w1=both(a+q-vec2(0.,(h-.5)*.075),b+q-vec2(0.,(h-.5)*.075)),w2=both(a-q-vec2(0.,(k-.5)*.075),b-q-vec2(0.,(k-.5)*.075));
  vec3 w=mix(w1,w2,abs(h*2.-1.));
  float streak=fbm(vec2(a.x*95.,p.y*5.-time*1.15))*.6+fbm(vec2(a.x*230.+4.,p.y*9.-time*1.9))*.4;
  float l=dot(w,vec3(.333));
  w=mix(w,vec3(.97,.99,1.02)*max(l,.46),.82)*(.70+.72*streak);
  c=mix(c,w,drop);
 }
 if(fall.x>0.){
  // Spray hangs along the sides and the lip of the fall.
  float near=0.;
  for(int i=-2;i<=2;i++)near+=texture(grid,vec3(a+vec2(float(i)*.009,.012),keys.x)).a+texture(grid,vec3(a+vec2(float(i)*.009,-.006),keys.x)).a;
  near=smoothstep(.44,.95,near/10.);
  float puff=fbm(vec2(p.x*38.,p.y*13.-time*.55))*.65+fbm(vec2(p.x*90.,p.y*30.-time*1.1))*.35;
  float rim=near*(1.-near)*4.;
  c=mix(c,vec3(.80,.84,.87)*(.62+.5*puff),clamp(rim*smoothstep(.2,.62,puff)*1.15,0.,.94));
 }
 if(mist>0.){
  float far=pow(1.-d,2.);
  float f=fbm(vec2(p.x*3.2-time*.035,p.y*4.5+time*.02));
  c=mix(c,vec3(.80,.85,.88),far*smoothstep(.42,.85,f)*.26*mist);
  if(fall.x>0.){
   vec2 q=(p-fall)*vec2(aspect,1.);
   float puff=fbm(vec2(p.x*7.+time*.05,p.y*7.+time*.2));
   c=mix(c,vec3(.90,.93,.95),exp(-dot(q*vec2(1.35,2.6),q*vec2(1.35,2.6))*7.)*smoothstep(.18,.72,puff)*.92*mist);
  }
 }
 if(phone>0.){
  vec3 q=toPhone*vec3(a,1.);q.xy/=q.z;
  vec2 e=smoothstep(vec2(0.),vec2(.02,.01),q.xy)*smoothstep(vec2(0.),vec2(.02,.01),1.-q.xy);
  float lit=smoothstep(.12,.75,dot(c,vec3(.333)));
  if(e.x*e.y>0.&&q.z>0.)c=mix(c,texture(app,q.xy).rgb*(.1+.9*lit),e.x*e.y*phone);
 }
 c=1.-pow(1.-clamp(c,0.,1.),vec3(lift));
 if(lantern>0.){
  vec2 q=(p-lamp)*vec2(aspect,1.);
  c+=vec3(1.,.57,.19)*exp(-dot(q,q)*26.)*(.03+.02*sin(time*4.5)+.014*cos(time*7.1)+.012*noise(vec2(time*9.)))*lantern;
  c*=1.+lantern*.035*(noise(vec2(time*3.1,4.))-.5);
 }
 if(spin<9.){
  vec2 q=(a-needle)*vec2(aspect,1.024*aspect);q=mat2(cos(spin),sin(spin),-sin(spin),cos(spin))*q;
  float l=1.-smoothstep(.0007,.0022,abs(q.x)+.077*abs(q.y));
  c=mix(c,q.y<0.?vec3(.88,.26,.12):vec3(.98,.85,.59),l*(1.-smoothstep(.029,.031,abs(q.y))));
 }
 if(dust>0.){
  for(int i=0;i<2;i++){
   float z=1.+float(i)*.8;
   vec2 g=(s+look*(1.5+float(i)))*vec2(17.,9.5)*z+vec2(sin(time*.21+float(i))*.4,time*(.07+.04*float(i)));
   vec2 n=floor(g);float r=hash(n+float(i)*17.);
   vec2 q=fract(g)-vec2(.25+.5*r,.3+.4*fract(r*7.3));
   vec2 l=(p-lamp)*vec2(aspect,1.);
   c+=vec3(1.,.82,.5)*smoothstep(.05,0.,length(q))*step(.62,r)*(.5+.5*sin(time*(.6+r)+r*40.))*exp(-dot(l,l)*5.)*.5*dust;
  }
 }
 c=mix(c,vec3(1.,.93,.81),bloom*.72);
 if(cloud>0.){
  // Flying through cloud: billows rush outwards past the camera, thickest at the middle of the change.
  vec2 q=(v-vec2(.5+.06*step(1.,shape),.5))*vec2(shape,1.)*mix(1.25,1.,step(1.,shape));
  float sum=0.;
  for(int i=0;i<3;i++){
   float z=fract(float(i)/3.+rush);
   float w=sin(z*3.1416);
   sum+=w*fbm(q*mix(5.5,1.1,z)+float(i)*13.7+time*.03);
  }
  sum/=2.;
  float thick=smoothstep(1.02-cloud*1.25,1.30-cloud*1.02,sum+.16*(1.-d));
  vec3 tint=mix(haze*.74,haze*1.12,smoothstep(.3,.75,fbm(q*2.3+sum*1.6+time*.02)-.16*q.y));
  c=mix(c,tint,max(thick,smoothstep(.82,1.,cloud)));
 }
 vec2 e=v-.5;c*=1.-.30*dot(e,e);
 // Shade behind the words: to the left on wide screens, along the bottom on tall ones.
 float u=1.-v.y,g;
 if(ink.y<.5){
  float r=length((v-vec2(.13,.52))/vec2(.62,.78));
  g=r<.45?mix(.74,.5,r/.45):mix(.5,0.,min(1.,(r-.45)/.55));
  c=mix(c,vec3(.035,.027,.02),g*(.12+.88*ink.x));
  g=max(.6*(1.-v.y/.16),.66*(1.-u/.2));
 }else{
  g=u<.27?1.:u<.35?mix(1.,.94,(u-.27)/.08):u<.46?mix(.94,.6,(u-.35)/.11):mix(.6,0.,min(1.,(u-.46)/.16));
  c=mix(c,vec3(.043,.035,.027),g*smoothstep(0.,1.,ink.x*2.));
  g=max(.68*(1.-v.y/.17),.8*(1.-u/.16));
 }
 c=mix(c,vec3(.035,.027,.02),max(g,0.));
 c+=(hash(v*917.+fract(time))-.5)*.014;
 o=vec4(c,reveal);
}`

const load = url => fetch(url).then(r => { if (!r.ok) throw Error(url); return r })

export async function createWorld(host, base, { portrait = false } = {}) {
  const canvas = document.createElement('canvas')
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance', desynchronized: false })
  if (!gl) throw Error('No WebGL2')
  const root = base + 'w/'
  const world = await load(root + 'world.json').then(r => r.json())

  const shader = (type, src) => {
    const s = gl.createShader(type)
    gl.shaderSource(s, src); gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s))
    return s
  }
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw Error('No float targets')
  const vert = shader(gl.VERTEX_SHADER, VERT)
  const program = src => {
    const prog = gl.createProgram(), loc = {}
    gl.attachShader(prog, vert); gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, src)); gl.linkProgram(prog)
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(prog))
    gl.useProgram(prog)
    for (let i = 0, n = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS); i < n; i++) {
      const { name } = gl.getActiveUniform(prog, i)
      loc[name] = gl.getUniformLocation(prog, name)
    }
    ;['atlas', 'fullA', 'fullB', 'app', 'grid', 'back', 'spots', 'sures', 'grain'].forEach((n, i) => loc[n] && gl.uniform1i(loc[n], i))
    return { prog, loc }
  }
  const tracing = program(TRACE), painting = program(FRAG), loc = painting.loc
  gl.bindVertexArray(gl.createVertexArray())
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
  gl.enable(gl.BLEND)
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)

  const texture = (target = gl.TEXTURE_2D) => {
    gl.activeTexture(gl.TEXTURE9)
    const t = gl.createTexture()
    gl.bindTexture(target, t)
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(target, k, gl.LINEAR)
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(target, k, gl.CLAMP_TO_EDGE)
    return t
  }
  const WORK = gl.TEXTURE9
  gl.activeTexture(WORK)
  const grain = texture()
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 128, 128, 0, gl.RED, gl.UNSIGNED_BYTE, Uint8Array.from({ length: 128 * 128 }, () => Math.random() * 256))
  for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.REPEAT)
  const target = gl.createFramebuffer()
  let half = [0, 0], spots, sures
  function size() {
    const w = Math.ceil(canvas.width / 2), h = Math.ceil(canvas.height / 2)
    if (w === half[0] && h === half[1]) return
    half = [w, h]
    gl.deleteTexture(spots); gl.deleteTexture(sures)
    gl.activeTexture(WORK)
    const plain = f => {
      const t = texture()
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST)
      gl.texStorage2D(gl.TEXTURE_2D, 1, f, w, h)
      return t
    }
    spots = plain(gl.RGBA16F); sures = plain(gl.RGBA8)
    gl.bindFramebuffer(gl.FRAMEBUFFER, target)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, spots, 0)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, sures, 0)
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1])
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  }

  /* Shots: a small atlas of every key plus its depth and motion. Loaded once, kept for good. */
  const shots = {}, waiting = {}
  const worker = new Worker(base + 'worker.js')
  const calm = () => new Promise(r => (window.requestIdleCallback || (f => setTimeout(f, 30)))(r, { timeout: 250 }))
  async function prepare(id) {
    const meta = world.shots[id], n = meta.keys.length, [GW, GH] = meta.grid
    const { front: data, rear, atlas: image, failed } = await new Promise(done => { waiting[id] = done; worker.postMessage({ url: root + id, id, n, grid: meta.grid }) })
    if (failed) throw Error(id)
    await calm()
    // Upload in slices between frames, so loading never shows as a stutter.
    const stack = async pixels => {
      const tex = texture(gl.TEXTURE_2D_ARRAY), step = Math.ceil(400000 / (GW * GH * 4)), one = GW * GH * 4
      gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, GW, GH, n)
      for (let k = 0; k < n; k += step) {
        await calm()
        const c = Math.min(step, n - k)
        gl.activeTexture(WORK); gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex)
        gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, k, GW, GH, c, gl.RGBA, gl.UNSIGNED_BYTE, pixels.subarray(k * one, (k + c) * one))
      }
      return tex
    }
    const grid = await stack(data), back = await stack(rear)
    const atlas = texture()
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, image.width, image.height)
    for (let y = 0; y < image.height; y += 180) {
      await calm()
      gl.activeTexture(WORK); gl.bindTexture(gl.TEXTURE_2D, atlas)
      gl.pixelStorei(gl.UNPACK_SKIP_ROWS, y)
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y, image.width, 180, gl.RGBA, gl.UNSIGNED_BYTE, image)
      gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0)
    }
    image.close()
    shots[id] = { id, keys: meta.keys, rows: meta.rows, grid, back, atlas }
  }

  /* Full-quality keys: a fixed pool of textures, refilled around the camera. */
  let tier = portrait ? 'p' : 'd'
  const SIZE = { d: [1600, 900], p: [720, 900] }
  let pool = []
  const slots = new Map(), inflight = new Set(), arrived = []
  const kept = new Set()
  const name = (id, k) => `${root}${tier}/${id}-${k}.avif`
  worker.onmessage = ({ data }) => {
    if (data.id) return waiting[data.id](data)
    if (data.keep) { keeping--; return }
    inflight.delete(data.url)
    if (data.image) arrived.push(data)
  }
  function fillPool() {
    pool.forEach(p => gl.deleteTexture(p.tex))
    slots.clear()
    const small = (navigator.deviceMemory || 8) <= 4
    pool = Array.from({ length: tier === 'p' ? (small ? 10 : 14) : (small ? 8 : 14) }, () => {
      const tex = texture()
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, ...SIZE[tier])
      return { tex, url: '', used: -1, at: 0 }
    })
  }
  fillPool()
  function upload(now) {
    const item = arrived.shift()
    if (!item) return
    if (item.url.startsWith(root + tier) && !slots.has(item.url)) {
      const p = pool.reduce((a, b) => b.used < a.used ? b : a)
      slots.delete(p.url)
      gl.activeTexture(WORK)
      gl.bindTexture(gl.TEXTURE_2D, p.tex)
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, item.image)
      Object.assign(p, { url: item.url, used: frame, at: now })
      slots.set(item.url, p)
    }
    item.image.close()
  }
  const bracket = (shot, i) => {
    const k = shot.keys
    let n = 0
    while (n < k.length - 2 && k[n + 1].i <= i) n++
    return n
  }
  function want(list) {
    for (const [id, k] of list) {
      if (inflight.size > 1) return
      if (!world.shots[id]?.keys[k]) continue
      const url = name(id, k)
      const p = slots.get(url)
      if (p) { p.used = frame; continue }
      if (inflight.has(url) || arrived.some(a => a.url === url)) continue
      inflight.add(url)
      worker.postMessage({ url })
    }
  }
  let keeping = 0
  /* Quietly fetch compressed files ahead of the visitor, without decoding them. */
  function ahead(id) {
    world.shots[id].keys.forEach((_, k) => {
      const url = name(id, k)
      if (kept.has(url)) return
      kept.add(url); keeping++
      worker.postMessage({ url, keep: true })
    })
  }

  const app = texture()
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([252, 247, 241, 255]))
  function screen(url) {
    load(url).then(r => r.blob()).then(createImageBitmap).then(im => {
      gl.activeTexture(WORK)
      gl.bindTexture(gl.TEXTURE_2D, app)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, im)
      gl.generateMipmap(gl.TEXTURE_2D)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
      im.close()
    }).catch(() => {})
  }

  let frame = 0
  const bind = (unit, tex, target = gl.TEXTURE_2D) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(target, tex) }
  const lerp = (a, b, t) => a + (b - a) * t
  function layer(now, L, box, look, opt) {
    const shot = shots[L.shot]
    if (!shot) return false
    const n = bracket(shot, L.i), A = shot.keys[n], B = shot.keys[n + 1]
    const t = Math.min(1, Math.max(0, (L.i - A.i) / (B.i - A.i)))
    const pa = slots.get(name(L.shot, n)), pb = slots.get(name(L.shot, n + 1))
    const age = p => p ? Math.min(1, (now - p.at) / 180) : 0
    for (const p of [pa, pb]) if (p) p.used = frame
    bind(0, shot.atlas); bind(1, (pa || pool[0]).tex); bind(2, (pb || pool[0]).tex); bind(3, app)
    bind(6, null); bind(7, null)
    bind(4, shot.grid, gl.TEXTURE_2D_ARRAY); bind(5, shot.back, gl.TEXTURE_2D_ARRAY)
    const u = loc, cell = k => [k % 6 / 6, Math.floor(k / 6) / shot.rows, 1 / 6, 1 / shot.rows]
    const win = K => tier === 'p' ? [K.cx - world.portrait / 2, world.portrait] : [0, 1]
    // Place the frame on the canvas, then push in slightly with L.zoom.
    const cx = lerp(A.cx, B.cx, t), z = L.zoom || 1
    const w = box.w / z, h = box.h / z
    let x0 = box.follow ? cx - w / 2 : box.x + (box.w - w) / 2, y0 = box.follow ? box.y : box.y + (box.h - h) / 2
    if (L.aim) {           // glide so that a point of the frame ends up at a chosen place on screen
      x0 = lerp(x0, L.aim[0] - w * L.aim[2], L.aim[4]); y0 = lerp(y0, box.follow ? L.aim[1] - h * L.aim[3] : Math.min(L.aim[1] - h * L.aim[3], 1 - h), L.aim[4])
    }
    const place = u => {
      gl.uniform4f(u.view, w, h, x0, y0); gl.uniform2f(u.keys, n, n + 1); gl.uniform2f(u.look, look[0], look[1])
      gl.uniform2f(u.scale, A.s, B.r); gl.uniform1f(u.t, t); gl.uniform1f(u.pivot, lerp(A.z, B.z, t))
    }
    gl.useProgram(tracing.prog); place(tracing.loc)
    gl.bindFramebuffer(gl.FRAMEBUFFER, target); gl.viewport(0, 0, ...half); gl.disable(gl.BLEND)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height); gl.enable(gl.BLEND)
    gl.useProgram(painting.prog); place(u)
    bind(6, spots); bind(7, sures); bind(8, grain)
    gl.uniform4f(u.cellA, ...cell(n)); gl.uniform4f(u.cellB, ...cell(n + 1))
    gl.uniform2f(u.winA, ...win(A)); gl.uniform2f(u.winB, ...win(B))
    gl.uniform2f(u.has, age(pa), age(pb))
    gl.uniform1f(u.time, now / 1000 % 3600); gl.uniform1f(u.reveal, L.reveal ?? 1); gl.uniform1f(u.bloom, opt.bloom || 0)
    gl.uniform2f(u.ink, opt.ink ?? 1, opt.narrow ? 1 : 0); gl.uniform1f(u.cloud, opt.cloud || 0); gl.uniform1f(u.rush, opt.rush || 0); gl.uniform3f(u.haze, ...(opt.haze || [.8, .85, .88])); gl.uniform1f(u.lift, L.lift || 1)
    gl.uniform1f(u.aspect, 16 / 9); gl.uniform1f(u.shape, canvas.width / canvas.height)
    const lamp = A.lamp
    gl.uniform2f(u.lamp, ...(lamp ? [lerp(lamp[0], B.lamp[0], t), 1 - lerp(lamp[1], B.lamp[1], t)] : [-9, -9]))
    gl.uniform1f(u.lantern, lamp ? 1 : 0); gl.uniform1f(u.dust, lamp ? 1 : 0)
    gl.uniform2f(u.needle, ...(L.needle || [-9, -9])); gl.uniform1f(u.spin, L.needle ? L.spin : 10)
    gl.uniform1f(u.mist, L.mist || 0); gl.uniform2f(u.fall, ...(L.fall || [0, 0]))
    gl.uniform1f(u.phone, L.phone || 0)
    if (L.phone) gl.uniformMatrix3fv(u.toPhone, false, L.toPhone)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    return true
  }
  let lost = false
  canvas.addEventListener('webglcontextlost', () => { lost = true; host.dispatchEvent(new Event('worldlost')) })
  return {
    canvas, world, prepare, ahead, screen, shots, want,
    bracket: (id, i) => shots[id] ? bracket(shots[id], i) : bracket(world.shots[id], i),
    idle: () => !keeping,
    sharp: (id, k) => slots.has(name(id, k)),
    setPortrait(p) { if ((p ? 'p' : 'd') !== tier) { tier = p ? 'p' : 'd'; fillPool() } },
    draw(now, layers, box, look, opt = {}) {
      if (lost) return false
      frame++
      upload(now)
      size()
      bind(6, null); bind(7, null)
      let ok = false
      layers.forEach((L, n) => { ok = layer(now, ok ? L : { ...L, reveal: 1 }, box, look, opt) || ok })
      return ok
    }
  }
}
