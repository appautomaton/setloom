/* SPDX-License-Identifier: AGPL-3.0-only */
// People who walk through the rain at night, as one sees them from across the street: a wet coat, short steps, and an umbrella of clear plastic that catches the light of every lamp.
// They take the place of the figures in works.js when the night with its own programs is on. When and where they walk comes from the same list, so nothing about the time changes.
// A figure looks towards +z and stands on y = 0. Metres and seconds.
Tokyo.walkers = (() => {
  const {HEAD, SHADE, V, Model} = Tokyo, {sin, cos, PI, min, max, floor} = Math, TAU = PI * 2;
  // What a corner is made of, and which limb it belongs to: 0 the body, 1 and 2 the legs, 3 the arm that swings, 4 what is held up.
  const [COAT, LEGS, SKIN, HAIR, METAL, FILM, SHOE, BAG] = [0, 1, 2, 3, 4, 5, 6, 7], RIM = [-.06, 1.70, .085], WIDE = .53, HIGH = .27;
  class Figure extends Model {
    vertex(p, n, uv, ao) { const i = super.vertex(p, n, uv, ao); this.e.splice(-3, 3, this.limb, 0, 0); return i; }
    of(what, limb = 0) { this.now = what; this.limb = limb; return this; }
    // A body of rings [height, half its width, half its depth, x, z], smooth from one to the next. `fold` draws the hem of a coat in and out.
    loft(rings, n = 14, fold = 0) {
      return this.sheet((u, v) => {
        const k = v * (rings.length - 1), i = min(rings.length - 2, floor(k)), f = k - i, at = j => { const [p, q, r, s] = [rings[max(0, i - 1)], rings[i], rings[i + 1], rings[min(rings.length - 1, i + 2)]].map(o => o[j] ?? 0); return q + .5 * f * (r - p + f * (2 * p - 5 * q + 4 * r - s + f * (3 * (q - r) + s - p))); };
        const a = u * TAU, w = 1 + fold * max(0, 1 - v * 2.4) * (cos(a * 5 + .7) * .6 + cos(a * 8 + 2) * .4); return [at(3) + sin(a) * at(1) * w, at(0), at(4) + cos(a) * at(2) * w];
      }, this.plain ? Math.round(n * .62) : n, (rings.length - 1) * (this.plain ? 1 : 3));
    }
  }
  const sleeve = k => k < .12 ? .030 : k < .24 ? .057 : .058 - .020 * k;
  function figure(m, woman, bare = false) {
    const w = woman ? .92 : 1, hem = woman ? .56 : .50;
    m.of(COAT).loft([[hem, .222 * (woman ? 1.02 : .94), .178, 0, 0], [hem + .16, .200, .160, 0, 0], [.92, .176, .140, 0, 0], [1.06, .160 * w, .122, 0, .002], [1.22, .182 * w, .128, 0, .006], [1.34, .200 * w, .118, 0, .008], [1.405, .172 * w, .100, 0, .010], [1.45, .092, .082, 0, .012], [1.475, .072, .074, 0, .012], [1.505, .078, .080, 0, .010]], 20, .10);
    for (const [limb, x] of [[1, -.080], [2, .080]]) {
      m.of(LEGS, limb).loft([[.05, .044, .052, x, -.006], [.10, .046, .054, x, -.006], [.28, .054, .062, x, -.012], [.47, .056, .062, x, .006], [.70, .074, .084, x, .002], [.92, .086, .098, x, 0]], 10);
      m.of(SHOE, limb).loft([[0, .042, .130, x, .045], [.03, .046, .132, x, .045], [.055, .042, .110, x, .035], [.085, .040, .062, x, .002], [woman ? .26 : .11, .050, .056, x, -.008]], 10);
    }
    // One arm swings, the other holds the umbrella before the shoulder.
    m.of(COAT, 3).pipe([[.130 * w, 1.392, .008], [.190 * w, 1.368, .005], [.232 * w, 1.24, -.004], [.244 * w, 1.10, -.010], [.243 * w, .97, .022], [.238 * w, .87, .052]], sleeve, 10, true).of(SKIN, 3).pipe([[.238 * w, .872, .052], [.236 * w, .82, .066], [.232 * w, .785, .070]], .027, 7, true);
    m.of(COAT).pipe([[-.130 * w, 1.392, .008], [-.190 * w, 1.368, .005], [-.236 * w, 1.23, .010], [-.238 * w, 1.115, .040], [-.196, 1.120, .130], [-.150, 1.165, .200]], sleeve, 10, true).of(SKIN).pipe([[-.150, 1.165, .200], [-.128, 1.19, .232]], .032, 7, true);
    m.of(SKIN).loft([[1.44, .050, .054, 0, .012], [1.50, .048, .054, 0, .018], [1.535, .056, .074, 0, .034], [1.585, .068, .088, 0, .030], [1.645, .070, .090, 0, .022], [1.70, .050, .066, 0, .010], [1.722, .004, .004, 0, .006]], 12);
    m.of(HAIR).loft(woman ? [[1.34, .066, .030, 0, -.092], [1.44, .078, .044, 0, -.072], [1.54, .080, .062, 0, -.040], [1.62, .080, .086, 0, -.012], [1.69, .070, .084, 0, .002], [1.735, .040, .050, 0, .004], [1.75, .003, .003, 0, .002]] : [[1.55, .060, .040, 0, -.052], [1.60, .075, .066, 0, -.026], [1.655, .078, .088, 0, -.002], [1.705, .064, .080, 0, .006], [1.738, .036, .046, 0, .006], [1.75, .003, .003, 0, .004]], 12);
    if (bare) return;
    if (woman) m.of(BAG).pipe([[.10, 1.42, .10], [.02, 1.20, .150], [-.12, 1.0, .150], [-.20, .92, .06]], .010, 5).loft([[.72, .010, .020, -.232, .02], [.725, .036, .110, -.232, .02], [.80, .042, .128, -.232, .02], [.90, .034, .118, -.232, .02], [.925, .008, .100, -.232, .02]], 12);
    else m.of(BAG).loft([[1.00, .06, .02, 0, -.180], [1.005, .125, .058, 0, -.180], [1.10, .142, .078, 0, -.186], [1.26, .136, .072, 0, -.180], [1.36, .110, .050, 0, -.166], [1.385, .05, .02, 0, -.160]], 14);
    // The umbrella: a stick with a bent handle, eight ribs, and a sheet that is drawn tight between them.
    const top = [RIM[0], RIM[1] + HIGH, RIM[2]], hand = [-.130, 1.10, .215], down = V.norm(V.sub(hand, top)); m.of(METAL, 4).pipe([V.add(top, V.mul(down, -.055)), top, hand], .0065, 6, true).of(BAG, 4).pipe([hand, V.add(hand, V.mul(down, .06)), V.add(hand, [-.012, -.115, .018]), V.add(hand, [-.010, -.125, .055]), V.add(hand, [-.006, -.095, .075])], .011, 6, true);
    for (let i = 0; i < 8; i++) m.of(METAL, 4).pipe(Array.from({length: 7}, (_, k) => dome((i + .0) / 8, .04 + k / 6 * .96, -.004)), .0036, 4).pipe([V.mix(top, hand, .34), dome(i / 8, .52, -.006)], .0026, 3);
  }
  // A place on the sheet: once round it, and from the top to the rim. Between two ribs the rim is drawn in.
  const dome = (u, v, lift = 0) => { const a = u * TAU, d = Math.abs(sin(a * 4)), r = WIDE * sin(v * 1.18) / sin(1.18) * (1 - .05 * d * v * v), h = HIGH * (1 - (1 - cos(v * 1.18)) / (1 - cos(1.18))) - .010 * d * v; return [RIM[0] + sin(a) * r, RIM[1] + h + lift, RIM[2] + cos(a) * r]; };

  const VERTEX = `${HEAD}in vec3 position;in vec4 normal,aMat;in vec4 aWay,aTime,aLook;out vec3 vW,vN,vL;out float vAo;flat out int vWhat;flat out vec4 vCoat;
float lean(float z){float k=max((-70.-z)/166.,0.);return 27.*k*k;}
void bow(inout vec3 p,inout vec3 n,float y,float a){float c=cos(a),k=sin(a);vec2 q=vec2(p.y-y,p.z),m=n.yz;p.yz=vec2(y+q.x*c+q.y*k,-q.x*k+q.y*c);n.yz=vec2(m.x*c+m.y*k,-m.x*k+m.y*c);}
void main(){
  // The way is the one of works.js: even steps, and a slower last one before somebody stands.
  float t=uT-aTime.x,T=aTime.y-aTime.x,v=aWay.w,s=v*(t<0.?0.:t<T-1.2?t:T-1.2+.6*(1.-pow(1.-clamp((t-T+1.2)/1.2,0.,1.),2.))),go=smoothstep(0.,.4,t)*smoothstep(T,T-.9,t),ph=s/.66*3.14159+aTime.w*6.,z=aWay.y+aWay.z*s,x=aWay.x+lean(z)*step(z,-9.),limb=aMat.y,rest=1.-go;
  vec3 p=position,n=normal.xyz;
  // In the rain one takes short steps and sets the foot down flat. A knee bends while its foot is in the air.
  float A=ph,B=ph+3.14159,a1=go*.36*sin(A),a2=go*.36*sin(B),idle=rest*sin(uT*.7+aTime.w*9.);
  if(limb>.5&&limb<2.5){float a=limb>1.5?B:A,th=limb>1.5?a2:a1,kn=go*.80*max(0.,sin(a+1.75))+.03;if(p.y<.10)bow(p,n,.08,go*.30*max(0.,-sin(a+.5))*-1.);if(p.y<.47)bow(p,n,.47,-kn);bow(p,n,.92,th);}
  else if(limb>2.5&&limb<3.5){bow(p,n,1.375,-go*.26*sin(ph)+.04*idle);}
  else if(limb<.5&&p.y<.95){// The coat follows the leg that is in front and the one that stays behind.
    float k=pow(clamp((.95-p.y)/.45,0.,1.),1.3),f=smoothstep(-.12,.12,p.z),side=smoothstep(-.12,.12,p.x),lead=mix(a1,a2,side);p.z+=k*(mix(min(lead,0.),max(lead,0.),f)*.34+.030*go*sin(ph*2.+p.x*9.)-.02*go);p.x+=k*.010*go*sin(ph+2.);}
  // The upper body leans a little into the rain. The hand that holds the umbrella evens out half of every step.
  float up=smoothstep(.85,1.5,p.y);if(limb<.5||limb>2.5){p.z+=up*.035*go*p.y;}
  float bob=go*(.014*cos(ph*2.)-.008);p.y+=bob*(limb>3.5?.4:1.);p.x+=go*.012*sin(ph)*step(.9,p.y)+.010*idle*smoothstep(.2,1.4,p.y);if(limb>3.5){p.x+=.012*sin(uT*1.1+aTime.w*5.)*(p.y-1.2);p.z+=.010*sin(uT*.83+aTime.w*8.)*(p.y-1.2);}
  p*=.80+.20*aTime.z;float turn=(aWay.z>0.?0.:3.14159)+aLook.w,c=cos(turn),k=sin(turn);vL=position;vW=vec3(p.x*c+p.z*k,p.y,-p.x*k+p.z*c)+vec3(x,max(0.,-25.-z)*.08+.13,z);vN=vec3(n.x*c+n.z*k,n.y,-n.x*k+n.z*c);vAo=normal.w;vWhat=int(aMat.x+.5);vCoat=vec4(aLook.rgb,fract(aTime.w*7.3));
  gl_Position=t<0.?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(vW,1.);}`;
  const INTO = `${HEAD}${SHADE}in vec3 vW,vN,vL;in float vAo;flat in int vWhat;flat in vec4 vCoat;out vec4 o;
${Tokyo.traffic.FIELD}`;
  const SOLID = `${INTO}
void main(){vec3 N=normalize(vN),V=normalize(cameraPosition-vW);if(!gl_FrontFacing)N=-N;vec3 k=vWhat==${COAT}?vCoat.rgb:vWhat==${LEGS}?vec3(.018,.019,.024):vWhat==${SKIN}?vec3(.36,.22,.15):vWhat==${HAIR}?vec3(.010,.009,.009):vWhat==${METAL}?vec3(.34):vWhat==${SHOE}?vec3(.012):vec3(.030,.026,.024);
  vec4 see=openAt(vW,N);
  // Wet cloth is dark, and shiny on the shoulders. Under the umbrella it stays dry.
  float wet=vWhat==${LEGS}||vWhat==${SHOE}?1.:vWhat==${COAT}?.35+.4*smoothstep(1.0,.6,vL.y):.5;k*=1.-.35*wet;vec3 c=light(vW,N,V,k,mix(.72,.34,wet),0.,vAo*mix(.55,1.,smoothstep(.0,.9,vL.y)),0.,see);
  // The lamps behind somebody draw a line of light round them.
  vec3 behind=field(vW-V*5.)+field(vW-V*14.);float edge=pow(1.-clamp(dot(N,V),0.,1.),2.6),from=gC==vec3(0.)?0.:clamp(.35-.65*dot(normalize(gD+1e-5),V),0.,1.);vec3 rim=gC*from+behind*.30+kC*clamp(.3-.7*dot(kD,V),0.,1.);rim/=1.+.35*max(rim.r,max(rim.g,rim.b));c+=rim*edge*(.10+1.1*k)*(vWhat==${HAIR}?1.6:vWhat==${BAG}?.35:1.);if(vWhat==${METAL})c+=(gC+kC)*.10;
  o=vec4(film(air(c,vW)),over(vW));}`;
  // The sheet of an umbrella. It is clear, a little milky, and full of drops; where one looks along it, at the rim and in the folds beside the ribs, it is as bright as the lamps over it.
  const SHEET = `${INTO}
void main(){vec3 N=normalize(vN),V=normalize(cameraPosition-vW);float f=abs(dot(N,V));vec2 q=vL.xz-vec2(${RIM[0].toFixed(3)},${RIM[2].toFixed(3)});float r=length(q)/${WIDE.toFixed(3)},a=atan(q.x,q.y)*4./3.14159265,rib=abs(fract(a+.5)-.5),px=max(length(dFdx(vL)),length(dFdy(vL)));
  bool cloth=vCoat.a<.3;vec4 see=openAt(vW,N);vec3 L=gC+kC*1.1+(field(vW-V*5.)+field(vW-V*14.))*.45+uFill*.5;
  // Close to the window of a shop it would turn white.
  L/=1.+.10*max(L.r,max(L.g,L.b));vec3 sum=dome(vec3(0.,1.,0.),see,1.);
  float fold=smoothstep(.10,.0,rib)*.6+smoothstep(.93,.99,r)*1.1,edge=pow(1.-f,3.),drop=mix(.30,smoothstep(.72,.9,noise(vL.xz*95.+vL.y*40.)),smoothstep(.010,.004,px))*smoothstep(.02,.2,r);
  if(cloth){vec3 c=light(vW,gl_FrontFacing?N:-N,V,vec3(.012,.014,.022),.36,0.,gl_FrontFacing?1.:.4,0.,see)+L*(edge*.07+fold*.010);o=vec4(film(air(c,vW)),0.);return;}
  vec3 c=L*(.007+.060*edge+.018*fold+.032*drop*(.3+edge))+sum*.010+glint(N,V,.30)*.02;float left=1.-clamp(.13+.45*edge+.18*fold+.10*drop,0.,.8);
  c=film(air(c,vW));if(uRaw<.5){c=max(c-film(air(vec3(0.),vW)),0.);left=pow(left,.45);}o=vec4(c,left);}`;

  // `people`: the lines that scene.js makes for works.js: [x, z, which way, metres a second], [from, to, size, where in the step], [red, green, blue, how far they look aside].
  function make(city, people) {
    const {U, keep} = city; if (!people.length) return null; const began = Math.min(...people.map(p => p[1][0])), own = {glslVersion: THREE.GLSL3, uniforms: U, side: THREE.DoubleSide}, meshes = [];
    const solid = keep(new THREE.RawShaderMaterial({...own, vertexShader: VERTEX, fragmentShader: SOLID})), sheet = keep(new THREE.RawShaderMaterial({...own, vertexShader: VERTEX, fragmentShader: SHEET, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor}));
    // Every second of them is a woman. The last one carries an umbrella of black cloth; the step in the list says which, so the picture stays the same whoever else is there.
    const sheets = new Figure(); sheets.of(FILM, 4).sheet((u, v) => dome(u, .03 + v * .97), 48, 8, {wrap: true}); const film = city.pack(sheets);
    for (const woman of [false, true]) {
      const some = people.filter((_, i) => i % 2 === (woman ? 1 : 0)); if (!some.length) continue; const m = new Figure(); figure(m, woman);
      const look = {aWay: [new Float32Array(some.flatMap(p => p[0])), 4], aTime: [new Float32Array(some.flatMap(p => p[1])), 4], aLook: [new Float32Array(some.flatMap(p => [...COATS[people.indexOf(p) % COATS.length], p[2][3]])), 4]};
      meshes.push({geometry: city.instanced(city.pack(m), look, some.length), material: solid, order: 5}, {geometry: city.instanced(film, look, some.length), material: sheet, order: 57});
    }
    let compiled = false; return city.mover({name: 'walkers', meshes, lit(t, dark) { for (const m of meshes) if (m.object) m.object.visible = dark && (t >= began || !compiled); if (dark) compiled = true; }});
  }
  // Coats: ink, camel, wine, stone. Few colours, and none that is brighter than what a lamp makes of it.
  const COATS = [[.030, .034, .048], [.21, .145, .085], [.115, .030, .032], [.090, .092, .088]];
  // The same two without a bag and an umbrella and with a quarter of the corners, for a room that one looks into, see frontage.js.
  const bodies = {}, body = woman => { if (!bodies[woman]) { bodies[woman] = Object.assign(new Figure(), {plain: true}); figure(bodies[woman], woman, true); } return bodies[woman]; };
  return {make, body};
})();
