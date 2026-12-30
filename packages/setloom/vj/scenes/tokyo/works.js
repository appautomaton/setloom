/* SPDX-License-Identifier: AGPL-3.0-only */
// What is only there for a while: scaffolds before the houses that are being built, cranes, the rain, and a few people under umbrellas.
Tokyo.works = (() => {
  const {HEAD, SHADE, V} = Tokyo, TAU = Math.PI * 2;
  // ---- A scaffold is one rectangle before a wall. Its tubes, boards and nets are worked out for every pixel, once for the row of posts in front and once for the row behind. It climbs one lift ahead of
  // the house, waits until the glass is in, and comes down again from the top.
  const NET_V = `${HEAD}in vec2 position;in vec4 aO,aS,aB;out vec2 vP;out vec3 vW;flat out vec4 vS;flat out float vTurn,vTop;
void main(){float a=(uT-aB.x)/aB.y,n=aB.z,all=aS.y+1.5,h=min((a+1.3)*aS.z,all)*step(0.,a)*(1.-clamp((a-n-4.)/3.,0.,1.)),l=h/1.7;h=1.7*(floor(l)+ease(fract(l),.6));vTop=h;vec3 T=vec3(cos(aO.w),0.,-sin(aO.w)),N=vec3(sin(aO.w),0.,cos(aO.w));vP=vec2(position.x*aS.x,position.y*(h+1.));vW=aO.xyz+T*vP.x+vec3(0.,vP.y,0.)+N*.95;vS=aS;vTurn=aO.w;gl_Position=h<=.05?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(vW,1.);}`;
  const NET = `${HEAD}${SHADE}in vec2 vP;in vec3 vW;flat in vec4 vS;flat in float vTurn,vTop;out vec4 o;
float bar(float x,float step_,float k,float w){float d=abs(mod(x+step_*.5,step_)-step_*.5);return clamp((k*.5-d)/w+.5,0.,1.)*min(1.,k/w*1.2+.0);}
vec2 frame(vec2 p,vec2 w,float W){float in_=step(0.,p.x)*step(p.x,W),post=bar(p.x,W/max(floor(W/1.8+.5),1.),.055,w.x)*step(p.y,vTop+.9),up=step(p.y,vTop+.03);float deck=clamp((.05-abs(mod(p.y+.85,1.7)-.85+.02))/w.y+.5,0.,1.)*min(1.,.1/w.y*1.2),rail_=bar(p.y-.95,1.7,.04,w.y)*step(p.y,vTop+1.);
  vec2 c=vec2(mod(p.x,3.6),mod(p.y,1.7));float cross_=clamp((.022-abs(c.x*1.7-c.y*1.8)/2.476)/max(w.x,w.y)+.5,0.,1.)*step(c.x,1.8)*min(1.,.045/max(w.x,w.y))*up;return vec2(max(max(post,rail_),cross_),deck*up)*in_;}
void main(){vec3 N=vec3(sin(vTurn),0.,cos(vTurn)),T=vec3(cos(vTurn),0.,-sin(vTurn)),V=normalize(cameraPosition-vW);vec2 w=max(vec2(length(vec2(dFdx(vP.x),dFdy(vP.x))),length(vec2(dFdx(vP.y),dFdy(vP.y)))),vec2(1e-3)),k=vec2(dot(V,T),V.y)/max(dot(V,N),.08);
  vec2 f=frame(vP,w,vS.x),b=frame(vP-k*.75,w,vS.x),i=floor(vP/vec2(3.6,3.4));float h=hash(i+vS.w*17.),net=step(vP.y,vTop-1.75)*step(0.,vP.x)*step(vP.x,vS.x)*step(h,.62)*(.44+.10*noise(vP*vec2(1.3,2.7)+vS.w*9.));
  vec4 see=openAt(vW,N);float l=max(dot(N,uSun),0.),sun=uSunC.x>0.?sunAt(vW,N):0.;vec3 day=dome(N,see,1.)+uSunC*sun*l*.9,back=dome(N,see,.7)*.8+uSunC*sun*max(-dot(N,uSun),0.)*.5;vec3 tube=vec3(.40,.41,.42)*day,plank=vec3(.36,.31,.24)*(dome(vec3(0.,1.,0.),see,.8)*.6+uSunC*sun*.35),cloth=vec3(.50,.58,.56)*(day*.8+back*.5)*(.86+.2*h);
  vec3 c=vec3(0.);float a=0.;
#define LAY(col,al) c=mix(c,col,al);a=1.-(1.-a)*(1.-al);
  {float q=max(b.x,b.y);vec3 k1=mix(tube,plank,b.y)*.62;c=k1*q;a=q;}c=c*(1.-net)+cloth*net;a=1.-(1.-a)*(1.-net);{float q=max(f.x,f.y);vec3 k1=mix(tube,plank,f.y);c=c*(1.-q)+k1*q;a=1.-(1.-a)*(1.-q);}
  if(a<.004)discard;o=vec4(film(air(c/a,vW))*a,a);}`;

  // ---- A crane that stands on what it builds, with a boom that can be raised. It looks along x.
  Tokyo.part('crane', m => { const lattice = (a, b, w0, w1, n, up = [0, 1, 0]) => { const t = V.norm(V.sub(b, a)), s = V.norm(V.cross(t, Math.abs(t[1]) > .9 ? [0, 0, 1] : up)), u = V.cross(s, t), at = (k, i, j) => { const w = (w0 + (w1 - w0) * k) / 2; return V.add(V.add(a, V.mul(V.sub(b, a), k)), V.add(V.mul(s, i * w), V.mul(u, j * w))); }; for (let i = 0; i < n; i++) { m.of(Math.floor(i / 2) % 2 ? 'white' : 'red'); const p = i / n, q = (i + 1) / n; for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) m.bar(at(p, x, y), at(q, x, y), .16); m.bar(at(p, -1, -1), at(q, 1, -1), .09).bar(at(p, 1, 1), at(q, -1, 1), .09).bar(at(p, 1, -1), at(q, 1, 1), .09).bar(at(p, -1, 1), at(q, -1, -1), .09); } };
    lattice([0, -6, 0], [0, 11, 0], 1.7, 1.7, 9); m.of('ivory').box(0, 11, 0, 3.0, .5, 2.6).box(1.2, 11.5, 1.0, 1.5, 1.9, 1.3, {soft: .1}); m.of('glass').box(1.97, 12.1, 1.0, .02, 1.0, 1.1); m.of('grey').box(-5.2, 10.6, 0, 3.2, 1.7, 2.2); m.of('steelpaint'); for (const z of [-.9, .9]) m.bar([-6.6, 11.2, z], [1.4, 11.2, z], .30, .34); lattice([1.2, 11.6, 0], [20.5, 30, 0], 1.3, .8, 15); lattice([-1.2, 11.5, 0], [-3.0, 19, 0], .9, .5, 4);
    m.of('dark'); for (const z of [-.3, .3]) m.pipe([[-3.0, 19, z], [20.2, 30, z]], .05, 4).pipe([[-3.0, 19, z], [-6.2, 11.6, z]], .05, 4); m.pipe([[20.6, 30, 0], [20.6, 8, 0]], .045, 4); m.of('amber').box(20.6, 7.0, 0, .5, 1.0, .4); }, 'y');

  // ---- Rain. Each drop is a short line that falls through a box before the camera, always the same ones, so the picture depends on the second only.
  const RAIN_V = `${HEAD}in vec2 position;in vec4 aAt;uniform vec2 uView;uniform float uRain;out float vA;out vec3 vW;
void main(){float v=8.6+1.2*aAt.w,y=mod(aAt.y*40.-uT*v,40.)-1.;vec3 a=vec3(aAt.x,y,aAt.z),b=a+vec3(.036,.58,0.);vec4 A=projectionMatrix*viewMatrix*vec4(a,1.),B=projectionMatrix*viewMatrix*vec4(b,1.);vec4 c=mix(A,B,position.x);vec2 d=normalize((B.xy/B.w-A.xy/A.w)*uView+1e-5);c.xy+=vec2(-d.y,d.x)*position.y*1.1/uView*c.w;vW=mix(a,b,position.x);// Under the railway it is dry.
  float dry=step(-9.2,a.z)*step(a.z,-.1)*step(a.y,6.8);vA=uRain*step(aAt.w,uRain*1.02)*smoothstep(-1.,.4,y)*(1.-dry);gl_Position=c;}`;
  const RAIN = `${HEAD}${SHADE}uniform float uRainlight;in float vA;in vec3 vW;out vec4 o;void main(){gather(vW,vec3(0.,0.,1.));vec3 c=uFill*.55+uHor*.25+gC*1.6;float L=dot(c,GREY);float a=vA*clamp(.085+L*.26,0.,.55);
#ifdef NIGHT
  // In the dark nobody sees rain. It is there where it falls through the light of a lamp.
  c=uFill*.5+(gC+kC)*3.4*uRainlight;a=vA*clamp(dot(c,GREY)*1.9-.02,0.,.85);
#endif
  o=vec4(film(air(c,vW))*a,a);}`;

  // ---- People. Coat, legs that walk, a head, and an umbrella over it. They are small in the picture, so everything that counts is the outline and the gait. Which limb a corner belongs to stands in uv.
  const FOLK_V = `${HEAD}in vec3 position;in vec4 normal;in vec4 aMat;in vec2 uv;in vec4 aWay,aTime,aLook;out vec3 vW,vN;out vec4 vK;flat out vec3 vCoat;
float bend(float z){float k=max((-70.-z)/166.,0.);return 27.*k*k;}
void main(){float t=uT-aTime.x,T=aTime.y-aTime.x,v=aWay.w,s=v*(t<0.?0.:t<T-1.2?t:T-1.2+.6*(1.-pow(1.-clamp((t-T+1.2)/1.2,0.,1.),2.))),go=smoothstep(0.,.4,t)*smoothstep(T,T-.9,t),ph=s/.70*3.14159+aTime.w*6.;float z=aWay.y+aWay.z*s,x=aWay.x+bend(z)*step(z,-9.);
  vec3 p=position,n=normal.xyz;float id=uv.x;
  if(id>.5&&id<2.5){float a=ph+(id>1.5?3.14159:0.),th=go*.44*sin(a),kn=go*.95*max(0.,sin(a+1.75))+.03;if(p.y<.47){vec2 q=vec2(p.y-.47,p.z);float c=cos(kn),k=-sin(kn);q=vec2(q.x*c+q.y*k,-q.x*k+q.y*c);p.y=.47+q.x;p.z=q.y;}{vec2 q=vec2(p.y-.90,p.z);float c=cos(th),k=sin(th);q=vec2(q.x*c+q.y*k,-q.x*k+q.y*c);p.y=.90+q.x;p.z=q.y;}}
  else if(id>2.5&&id<3.5){float th=-go*.34*sin(ph);vec2 q=vec2(p.y-1.40,p.z);float c=cos(th),k=sin(th);q=vec2(q.x*c+q.y*k,-q.x*k+q.y*c);p.y=1.40+q.x;p.z=q.y;}
  float bob=.020*go*cos(ph*2.);p.y+=bob;p.x+=.014*go*sin(ph)*step(.9,p.y);p*=aTime.z;float turn=aWay.z>0.?0.:3.14159;turn+=aLook.w;float c=cos(turn),k=sin(turn);vec3 w=vec3(p.x*c+p.z*k,p.y,-p.x*k+p.z*c);vW=w+vec3(x,max(0.,-25.-z)*.08+.13,z);vN=vec3(n.x*c+n.z*k,n.y,-n.x*k+n.z*c);vK=vec4(uv.y,normal.w,id,0.);vCoat=aLook.rgb;gl_Position=t<0.?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(vW,1.);}`;
  const FOLK = `${HEAD}${SHADE}in vec3 vW,vN;in vec4 vK;flat in vec3 vCoat;out vec4 o;void main(){vec3 N=normalize(vN),V=normalize(cameraPosition-vW);if(!gl_FrontFacing)N=-N;vec3 k=vK.x<.5?vCoat:vK.x<1.5?vec3(.022,.023,.028):vK.x<2.5?vec3(.045,.032,.025):vK.x<3.5?vCoat.bgr*.9+.018:vec3(.30,.32,.33);vec4 see=openAt(vW,N);vec3 c=light(vW,N,V,k,vK.x>2.5?.35:.85,0.,vK.y,0.,see);if(vK.x>2.5)c+=k*bulbs(-N)*.55;o=vec4(film(air(c,vW)),over(vW));}`;
  // One figure of about 1.7 m, looking towards +z. uv: [limb, what it is made of]: limb 0 body, 1 and 2 legs, 3 the free arm. Made of 0 coat, 1 trousers and shoes, 2 hair and skin, 3 umbrella, 4 its stick.
  const figure = m => { const put = (limb, what, f) => { const a = m.p.length / 3; f(); for (let i = a; i < m.p.length / 3; i++) { m.u[i * 2] = limb; m.u[i * 2 + 1] = what; } };
    const loft = (rings, n = 10) => m.sheet((u, v) => { const k = v * (rings.length - 1), i = Math.min(rings.length - 2, Math.floor(k)), f = k - i, e = f * f * (3 - 2 * f), r = rings[i].map((q, j) => q + (rings[i + 1][j] - q) * (j ? e : f)), a = u * TAU; return [r[3] + Math.sin(a) * r[1], r[0], (r[4] ?? 0) + Math.cos(a) * r[2]]; }, n, (rings.length - 1) * 2, {});
    put(0, 0, () => loft([[.52, .215, .175, 0, 0], [.80, .200, .155, 0, 0], [1.02, .180, .132, 0, 0], [1.22, .205, .138, 0, .005], [1.37, .205, .115, 0, .01], [1.45, .110, .080, 0, .015], [1.49, .058, .058, 0, .02]], 12)); put(0, 2, () => loft([[1.46, .045, .050, 0, .02], [1.53, .070, .085, 0, .03], [1.62, .080, .098, 0, .025], [1.70, .058, .070, 0, .015], [1.725, .005, .005, 0, .01]], 10));
    for (const [id, x] of [[1, -.082], [2, .082]]) { put(id, 1, () => loft([[.90, .092, .105, x, 0], [.70, .088, .098, x, 0], [.47, .072, .078, x, .008], [.30, .068, .072, x, -.006], [.07, .052, .058, x, -.004]].reverse(), 8)); put(id, 1, () => m.box(x, 0, .045, .085, .075, .25)); }
    put(3, 0, () => m.pipe([[.215, 1.40, .01], [.245, 1.16, -.01], [.235, .93, .05]], k => .052 - .016 * k, 7, true)); put(0, 0, () => m.pipe([[-.205, 1.38, .01], [-.225, 1.13, .04], [-.12, 1.20, .19]], k => .052 - .016 * k, 7, true));
    put(0, 4, () => m.pipe([[-.12, 1.10, .20], [-.07, 1.88, .08]], .009, 5)); put(0, 3, () => m.at([-.06, 1.745, .07], () => { m.sheet((u, v) => { const a = u * TAU, r = v * .56, e = 1 - .055 * v * (.5 + .5 * Math.cos(a * 8)); return [Math.sin(a) * r * e, .155 * (1 - v * v) - .045 * v * v, Math.cos(a) * r * e]; }, 24, 5, {}); }, -.10, 'x')); };

  function make(city, {scaffolds = [], people = [], rain = 0, seed = 5}) {
    const {keep, U, Model, instanced} = city, R = Tokyo.dice(seed), meshes = [], blend = {transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation}, material = (vertexShader, fragmentShader, more) => keep(new THREE.RawShaderMaterial({glslVersion: THREE.GLSL3, vertexShader, fragmentShader, uniforms: U, ...more}));
    const quad = () => { const g = keep(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };
    if (scaffolds.length) { const flat = k => new Float32Array(scaffolds.flatMap(s => s[k])); meshes.push({geometry: instanced(quad(), {aO: [flat(0), 4], aS: [flat(1), 4], aB: [flat(2), 4]}, scaffolds.length), material: material(NET_V, NET, blend), order: 55, until: Math.max(...scaffolds.map(s => s[2][0] + s[2][1] * (s[2][2] + 7.5)))}); }
    if (people.length) { const m = new Model(); figure(m); const flat = k => new Float32Array(people.flatMap(s => s[k])); meshes.push({geometry: instanced(city.pack(m), {aWay: [flat(0), 4], aTime: [flat(1), 4], aLook: [flat(2), 4]}, people.length), material: material(FOLK_V, FOLK, {side: THREE.DoubleSide}), order: 5, day: true, from: Math.min(...people.map(p => p[1][0]))}); }
    if (rain) { const g = quad(); g.attributes.position.array.set([0, -1, 1, -1, 1, 1, 0, 1]); meshes.push({geometry: instanced(g, {aAt: [new Float32Array(Array.from({length: rain}, () => [R.in(-46, 58), R(), R.in(-120, 62), R()]).flat()), 4]}, rain), material: material(RAIN_V, RAIN, blend), order: 70, wet: true}); }
    // What is not needed at a second is not drawn at all.
    return city.mover({name: 'works', meshes, update(t) { for (const m of meshes) if (m.object) m.object.visible = m.wet ? U.uRain.value > 0 : t >= (m.from ?? -1e9) && t <= (m.until ?? 1e9); },
      // At night other people walk here, see walkers.js.
      lit(t, dark) { if (dark && Tokyo.walkers) for (const m of meshes) if (m.day && m.object) m.object.visible = false; }});
  }
  // A scaffold for one wall of a house: at, turn, w, h, floor, born, step, floors.
  const scaffold = ({at: [x, y, z], turn = 0, w, h, floor, born, step, floors, seed = 0}) => [[x - Math.cos(turn) * .7, y, z + Math.sin(turn) * .7, turn], [w + 1.4, h, floor, seed], [born, step, floors, 0]];
  return {make, scaffold};
})();
