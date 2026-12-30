/* SPDX-License-Identifier: AGPL-3.0-only */
// Wind and what hangs in it, as closed formulas of the second. A hanging shoot is a chain that is held at the top and free below. It swings in the modes
// J0(j sqrt(h)), with h the height above its free end, and each mode is a damped pendulum of its own. A gust pushes it with the force exp(-a t) - exp(-b t),
// and a touch is a blow. Both have an exact answer, so every second can be drawn without the one before it.
//   wind.set(t, {gusts, touches, beats, ticks})   the events around this second, as made by `song.js`
//   wind.sway     a texture with one column for each shoot, and wind.pose with a row for each: where its sixteen points are now. `HANG` reads both
//   wind.field    a texture of the ground from above, 64 metres wide: how far grass bows (xz), how strong the wind is, how much the ground trembles
globalThis.Wind = (() => {
  const GUSTS = 30, TOUCHES = 32, BEATS = 8, WIDE = 64, ZEROS = [2.404826, 5.520078, 8.653728];
  const J0 = x => { let s = 1, term = 1; for (let k = 1; k < 26; k++) { term *= -(x * x / 4) / (k * k); s += term; } return s; };
  const modes = n => Array.from({length: n}, (_, i) => new THREE.Vector3(...ZEROS.map(j => J0(j * Math.sqrt(1 - i / (n - 1))))));
  const EVENTS = `uniform float uT;uniform vec4 uGusts[${GUSTS}];uniform vec4 uBeats[${BEATS}];
const float SPEED=6.8;
// Seconds since the front of a gust passed this place. A gust is (second, power, direction x, direction z).
float since(vec4 g,vec2 at){return uT-g.x-(dot(at,g.zw)+9.5)/SPEED;}
float push(float t){return t<0.?0.:1.75*(exp(-t*1.05)-exp(-t*4.2));}
float answer(float t,float w,float z,float a){float d=z*w,q=w*sqrt(1.-z*z),c=w*w/(a*a-2.*d*a+w*w);return c*(exp(-a*t)-exp(-d*t)*(cos(q*t)+(d-a)/q*sin(q*t)));}
// Where a damped pendulum of the frequency w stands, t seconds after the front.
float give(float t,float w,float z){return t<0.?0.:1.75*(answer(t,w,z,1.05)-answer(t,w,z,4.2));}
`;
  const SWAY = `precision highp float;precision highp int;precision highp sampler2D;${EVENTS}
uniform sampler2D uNodes;uniform vec4 uTouches[${TOUCHES}];uniform vec4 uTick;out vec4 o;
float hash(float n){return fract(sin(n*127.1+11.7)*43758.5453);}
void main(){int id=int(gl_FragCoord.x),row=int(gl_FragCoord.y);vec4 top=texelFetch(uNodes,ivec2(0,id),0);float L=top.w,bend=texelFetch(uNodes,ivec2(1,id),0).w,r=hash(float(id));
  vec3 w=vec3(1.2024,2.7600,4.3269)*sqrt(9.81/L),z=vec3(.24,.17,.15);vec2 m1=vec2(0.),m2=m1,m3=m1,limb=m1;float blow=0.,touched=0.;
  for(int i=0;i<${GUSTS};i++){vec4 g=uGusts[i];if(g.y<=0.)continue;float t=since(g,top.xz)-r*.12;if(t<0.)continue;vec2 f=g.y*g.zw;vec2 turn=vec2(-f.y,f.x)*(r-.5)*.7;f+=turn;
    m1+=f*L*1.108*give(t,w.x,z.x);m2-=f*L*.140*give(t,w.y,z.y);m3+=f*L*.0455*give(t,w.z,z.z);limb+=f*give(t,2.3,.22);blow+=g.y*push(t);}
  // Eddies behind the front. They live from the wind alone, so nothing moves when it is gone.
  float e1=uT*w.y*1.13+r*40.,e2=uT*w.z*1.21+r*71.;m2+=blow*L*.034*vec2(sin(e1),cos(e1*.83));m3+=blow*L*.020*vec2(cos(e2),sin(e2*.91));
  for(int i=0;i<${TOUCHES};i++){vec4 h=uTouches[i];float t=uT-h.y;if(h.x<0.||t<0.)continue;vec4 at=texelFetch(uNodes,ivec2(0,int(h.x)),0);float near=int(h.x)==id?1.:.66*exp(-dot(at.xyz-top.xyz,at.xyz-top.xyz)*5.);if(near<.01)continue;
    vec2 f=h.z*near*vec2(cos(h.w),sin(h.w));vec3 a=exp(-z*w*t)*sin(w*t)*min(t*9.,1.);m1+=f*a.x*1.05;m2-=f*a.y*.46;m3+=f*a.z*.20;touched+=near*h.z*exp(-t*1.3)*min(t*12.,1.);}
  limb*=.30*bend*bend;
  // A hat turns the leaves of some shoots to their pale side, and they come back. Nothing here shakes.
  float late=max(uT-uTick.x,0.)/.13,tick=uTick.y*late*exp(1.-late);
  o=row==0?vec4(m1,m2):row==1?vec4(m3,limb):vec4(blow,touched,tick*step(.35,hash(float(id)+uTick.z)),texelFetch(uNodes,ivec2(2,id),0).w);}`;
  const FIELD = `precision highp float;${EVENTS}uniform vec3 uRoot;in vec2 vUv;out vec4 o;
void main(){vec2 p=(vUv-.5)*${WIDE}.;vec2 bow=vec2(0.);float blow=0.,shake=0.;for(int i=0;i<${GUSTS};i++){vec4 g=uGusts[i];if(g.y<=0.)continue;float t=since(g,p)+.35*sin(p.x*.9+p.y*1.7);if(t<0.)continue;bow+=g.y*g.zw*give(t,7.5,.3);blow+=g.y*push(t);}
  vec2 v=p-uRoot.xz;float r=length(v);for(int i=0;i<${BEATS};i++){vec4 b=uBeats[i];float t=uT-b.x;if(b.y<=0.||t<0.)continue;float x=(r-.6-t*8.5)/(.55+t*.9);bow+=v/max(r,.3)*b.y*1.5*exp(-x*x)*exp(-t*1.5)*(1.-exp(-t*18.));shake+=b.y*exp(-t*3.2)*(1.-exp(-t*14.))/(1.+r*.06);}
  o=vec4(bow,blow,shake);}`;
  // Where every point of every shoot is in this second. It is worked out once, and all the leaves on the shoot only look it up. `uNodes` has the points at rest.
  const POSE = `precision highp float;precision highp int;precision highp sampler2D;uniform sampler2D uNodes,uSway;uniform vec3 uModes[16];out vec4 o;
void main(){int i=int(gl_FragCoord.x),id=int(gl_FragCoord.y);vec3 k=uModes[i];vec4 a=texelFetch(uNodes,ivec2(i,id),0),u=texelFetch(uSway,ivec2(id,0),0),v=texelFetch(uSway,ivec2(id,1),0);float len=texelFetch(uNodes,ivec2(0,id),0).w;vec2 d=u.xy*k.x+u.zw*k.y+v.xy*k.z;a.xz+=d+v.zw;a.y+=dot(d,d)/(2.*float(i)/15.*len+.5);o=vec4(a.xyz,len);}`;
  // For a vertex shader: where a shoot is at the part s of its length, and which way it goes there.
  const HANG = `uniform sampler2D uPose,uSway;
struct Hang{vec3 p,t;float len,hue;vec3 blow;};
Hang hang(float shoot,float s){int id=int(shoot+.5);float x=clamp(s,0.,.9999)*15.;int i=int(x);float f=x-float(i);vec4 a=texelFetch(uPose,ivec2(i,id),0),b=texelFetch(uPose,ivec2(i+1,id),0),w=texelFetch(uSway,ivec2(id,2),0);vec3 c=texelFetch(uPose,ivec2(f<.5?max(i-1,0):min(i+2,15),id),0).xyz,d=b.xyz-a.xyz,e=f<.5?a.xyz-c:c-b.xyz;
  Hang h;h.p=mix(a.xyz,b.xyz,f);h.t=normalize(mix(d,e,dot(e,e)>1e-8?abs(f-.5):0.));h.len=a.w;h.hue=w.w;h.blow=w.xyz;return h;}
`;
  function make(pass, nodes, root) {
    const many = nodes.image.height, target = (w, h, filter) => new THREE.WebGLRenderTarget(w, h, {type: THREE.FloatType, format: THREE.RGBAFormat, minFilter: filter, magFilter: filter, depthBuffer: false, generateMipmaps: false});
    const four = n => Array.from({length: n}, () => new THREE.Vector4(-1, 0, 0, 0)), all = {uT: {value: 0}, uGusts: {value: four(GUSTS)}, uBeats: {value: four(BEATS)}, uTouches: {value: four(TOUCHES)}, uTick: {value: new THREE.Vector4()}, uNodes: {value: nodes}, uRoot: {value: root}};
    const sway = target(many, 3, THREE.NearestFilter), field = new THREE.WebGLRenderTarget(128, 128, {type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false}), a = pass.material(SWAY, all), b = pass.material(FIELD, all), pose = target(16, many, THREE.NearestFilter), c = pass.material(POSE, {uNodes: {value: nodes}, uSway: {value: sway.texture}, uModes: {value: modes(16)}}), bow = new THREE.Vector4();
    const fill = (list, to, put) => to.forEach((v, i) => { const e = list[i]; if (e) put(v, e); else v.set(-1, 0, 0, 0); });
    // How far the crown as a whole gives way, for the holes in it. The same answer as in the shader, for one place.
    const answer = (t, w, z, a) => { const d = z * w, q = w * Math.sqrt(1 - z * z), c = w * w / (a * a - 2 * d * a + w * w); return c * (Math.exp(-a * t) - Math.exp(-d * t) * (Math.cos(q * t) + (d - a) / q * Math.sin(q * t))); };
    return {sway: sway.texture, pose: pose.texture, field: field.texture, bow,
      set(t, {gusts, touches, beats, tick}) {
        all.uT.value = t; fill(gusts, all.uGusts.value, (v, g) => v.set(g.t, g.power, g.x, g.z)); fill(touches, all.uTouches.value, (v, n) => v.set(n.shoot, n.t, n.force, n.angle)); fill(beats, all.uBeats.value, (v, b) => v.set(b.t, b.force, 0, 0)); all.uTick.value.set(tick?.t ?? -99, tick?.force ?? 0, tick?.n ?? 0, 0);
        bow.set(0, 0, 0, 0); for (const g of gusts) { const age = t - g.t - (root.x * g.x + root.z * g.z + 9.5) / 6.8; if (age > 0) { const k = g.power * 1.75 * (answer(age, 1.9, .26, 1.05) - answer(age, 1.9, .26, 4.2)); bow.x += k * g.x; bow.y += k * g.z; } }
        pass.draw(a, sway); pass.draw(c, pose); pass.draw(b, field);
      },
      free() { sway.dispose(); pose.dispose(); field.dispose(); a.dispose(); b.dispose(); c.dispose(); }};
  }
  return {make, HANG, GUSTS, TOUCHES, BEATS, WIDE};
})();
