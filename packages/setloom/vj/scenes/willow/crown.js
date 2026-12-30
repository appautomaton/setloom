/* SPDX-License-Identifier: AGPL-3.0-only */
// The willow as it is drawn: wood with the deep furrows that `bark.js` bakes, and leaves that let light through. Leaves are solid geometry with their own outline. Nothing is
// blended and nothing is cut out of a card, so the GPU throws hidden leaves away before it shades them, and multisampling gives clean edges.
// One instance is a piece of a shoot, about a metre size with 24 leaves. How fine they are is decided once for each shot, from how near the camera comes.
globalThis.Crown = (() => {
  const LEAVES = 24, {HEAD, GLSL} = Air;
  // Outlines of a leaf as [along, across, fold] with triangles. The last ones are for far away: fewer and wider leaves instead of ones thinner than a pixel. The
  // very last is for what stands behind the others, and for the reflection of a far crown.
  const outline = steps => { const v = [[0, 0, 0]], f = []; steps.forEach(([u, w], i) => { v.push([u, -w, 1], [u, 0, 0], [u, w, 1]); const a = i * 3 + 1; if (!i) f.push([0, a, a + 1], [0, a + 1, a + 2]); else f.push([a - 3, a, a - 2], [a - 2, a, a + 1], [a - 2, a + 1, a - 1], [a - 1, a + 1, a + 2]); }); const e = (steps.length - 1) * 3 + 1; v.push([1, 0, 0]); f.push([e, v.length - 1, e + 1], [e + 1, v.length - 1, e + 2]); return {v, f}; };
  const kite = {v: [[0, 0, 0], [.34, -1, 0], [.34, 1, 0], [1, 0, 0]], f: [[0, 1, 2], [1, 3, 2]]}, SHAPES = [outline([[.09, .5], [.24, .93], [.42, 1], [.62, .8], [.82, .42]]), {v: [[0, 0, 0], [.2, -.9, 0], [.2, .9, 0], [.55, -.86, 0], [.55, .86, 0], [1, 0, 0]], f: [[0, 1, 2], [1, 3, 2], [2, 3, 4], [3, 5, 4]]}, kite, kite, kite];
  const LEVELS = [{near: 7, leaves: LEAVES, wide: 1, stem: 6}, {near: 14, leaves: LEAVES, wide: 1.08, stem: 6}, {near: 26, leaves: LEAVES, wide: 1.25, stem: 3}, {near: 1e9, leaves: 15, wide: 1.75, stem: 0}, {near: Infinity, leaves: 8, wide: 2.7, stem: 0}];

  // Light on and through a leaf. n faces the upper side, v goes to the eye. The upper side is dark and glossy, the underside pale and dull. Where the sun is behind a leaf it glows, and most
  // of all when one looks towards the sun. `light` is how much sun and how much sky get to it.
  const LEAF = `
vec3 leaf(vec3 n,vec3 v,vec2 light,float hue,float fresh,float tone){float up=sign(dot(n,v));vec3 f=n*up;float sun=dot(f,SUN),into=clamp(dot(-v,SUN),0.,1.);
  vec3 top=mix(vec3(.030,.062,.018),vec3(.082,.108,.020),hue),under=mix(vec3(.118,.158,.098),vec3(.178,.192,.108),hue),through=mix(vec3(.098,.160,.032),vec3(.232,.252,.058),clamp(hue*.75+fresh*.5,0.,1.));
  // One leaf in thirty has turned already.
  float old=smoothstep(.978,.992,tone);top=mix(top,vec3(.175,.150,.040),old);under=mix(under,vec3(.24,.21,.10),old);through=mix(through,vec3(.335,.290,.060),old);vec3 face=(up>0.?top:under)*(.72+.56*fract(tone*7.3));
  vec3 c=SUNLIGHT*light.x*(face*max(sun,0.)+through*(max(-sun,0.)*.85+.15)*(.80+1.0*into*into*into));
  c+=light.y*(dome(f)*face*1.1+dome(-f)*through*.62);
  vec3 r=reflect(-v,f);float gloss=pow(clamp(1.-dot(f,v),0.,1.),4.);c+=(up>0.?1.:.35)*light.y*(sky(r)*(.026+.26*gloss));
  float s=max(dot(r,SUN),0.);return c+(up>0.?1.:.2)*light.x*vec3(1.,.90,.70)*(pow(s,24.)*.34);}
`;
  const SHOOT = `${HEAD}
in vec3 position;in float aLeaf;in vec4 aPiece;uniform float uT,uCount,uWide,uPixel,uFine;out vec3 vColour,vN,vP;out vec4 vLeaf;out float vTone;
${GLSL}${Wind.HANG}${LEAF}
void main(){float id=aPiece.x,seed=aPiece.w*917.+aLeaf*3.17,r1=hash(seed),r2=hash(seed+1.7),r3=hash(seed+4.1),s=mix(aPiece.y,aPiece.z,(aLeaf+.25+.5*r1)/uCount);
  Hang h=hang(id,s);vec3 T=h.t,X=normalize(cross(T,vec3(.31,.12,.94))),Y=cross(T,X);float shiver=h.blow.x+h.blow.y*.55,turn=(aLeaf+floor(aPiece.w*97.)*24.)*2.62+r2*1.5;
  turn+=shiver*sin(uT*(5.+4.*r1)+r2*40.)*.8+h.blow.z*(r1-.5)*1.5;
  float tip=s*h.len>h.len-.5?1.-.55*smoothstep(h.len-.5,h.len,s*h.len):1.,young=smoothstep(.16,.0,s*h.len);tip*=1.-.7*young;
  float open=mix(.55,1.05,r3*r3)*(1.-.25*shiver),size=mix(.062,.146,r2*r2*.6+r3*.4)*tip,wide=size*mix(.060,.078,r1)*uWide;vec3 side=X*cos(turn)+Y*sin(turn),D=normalize(T*cos(open)+side*sin(open)+vec3(0.,-.42,0.)),W=normalize(cross(D,side)),N=cross(W,D);
  // Leaves hang by a soft stalk, so each has a turn of its own, and a gust shows their pale side.
  float roll=(r1-.5)*2.3+shiver*(1.1+.6*sin(uT*(6.+5.*r3)+r1*60.))+h.blow.z*(r3>.5?1.3:-1.3);vec3 A=W*cos(roll)+N*sin(roll);N=N*cos(roll)-W*sin(roll);
  float dist=distance(h.p,cameraPosition);wide=max(wide,uPixel*dist*.42);float u=position.x;vec3 p=h.p+side*.002+D*size*(u+.05)+A*position.y*wide-N*size*u*u*.20+N*position.z*wide*.30;
  float hue=clamp(h.hue*.75+r3*.45-.10+young*.3+(1.-tip)*.55,0.,1.);vec3 v=normalize(cameraPosition-p);vP=p;vTone=fract(r1*13.7+r2*5.1);vec4 through=reach(h.p);vec2 light=vec2(sunny(through.x,h.p),(.07+pow(through.y,1.2)*1.12)*(.85+.4*r1));
  vLeaf=vec4(position.y,u,hue,1.-tip);if(uFine>.5){vN=normalize(N+D*u*.40-A*position.y*.55);vColour=vec3(light,0.);}else{vN=N;vColour=mist(leaf(N,v,light,hue,1.-tip,vTone),cameraPosition,p);}
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`;
  const FAR = `${HEAD}${GLSL}in vec3 vColour,vP;out vec4 o;void main(){o=vec4(vColour,sharp(distance(vP,cameraPosition)));}`;
  const FINE = `${HEAD}${GLSL}${LEAF}in vec3 vColour,vN,vP;in vec4 vLeaf;in float vTone;out vec4 o;
// The midrib is a groove on the upper side and a pale ridge on the lower one, and from it the veins run forward to the edge.
void main(){vec3 n=normalize(vN),v=normalize(cameraPosition-vP);float rib=smoothstep(.20,.05,abs(vLeaf.x))*smoothstep(1.,.75,vLeaf.y)*smoothstep(1.2,.5,fwidth(vLeaf.x)*2.),up=sign(dot(n,v)),x=vLeaf.y*24.-abs(vLeaf.x)*2.6,vein=smoothstep(.36,.5,abs(fract(x)-.5))*(1.-rib)*smoothstep(1.6,.4,fwidth(x)*2.);
  vec3 c=leaf(n,v,vColour.xy,vLeaf.z,vLeaf.w,vTone);c*=1.-vein*.16;c*=1.-.22*smoothstep(.10,.30,abs(vLeaf.x))*smoothstep(.50,.30,abs(vLeaf.x))*(up>0.?1.:.3);c=mix(c,c*vec3(1.5,1.36,1.5)+vec3(.030,.032,.018)*(vColour.y+vColour.x),rib*(up>0.?.70:.85));o=vec4(mist(c,cameraPosition,vP),sharp(distance(vP,cameraPosition)));}`;

  // The bare thread of the shoot itself.
  const STEM = `${HEAD}
in vec2 position;in vec4 aPiece;uniform float uT,uPixel,uCount,uStem;out vec3 vColour,vP;${GLSL}${Wind.HANG}
void main(){float s=mix(aPiece.y,aPiece.z,position.x);Hang h=hang(aPiece.x,s);vec3 v=normalize(cameraPosition-h.p),a=normalize(cross(h.t,v));float thick=mix(.0026,.0009,s),dist=distance(h.p,cameraPosition),shown=max(thick,uPixel*dist*uStem);vec3 p=h.p+a*position.y*shown,n=normalize(a*position.y*.8+v*.6);
  vec3 bark=mix(vec3(.12,.10,.045),vec3(.27,.26,.075),smoothstep(.05,.8,s));vec4 through=reach(h.p);vec3 c=bark*(dome(n)*through.y+SUNLIGHT*sunny(through.x,h.p)*(max(dot(n,SUN),0.)*.7+.12));vColour=mist(c,cameraPosition,p);vP=p;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`;

  // The bark of an old willow: long corky ridges that part and join again in a net of lozenges, with furrows between them as deep as a finger, and on the ridges cracks and layers of cork.
  const BARK = `
Rough bark(vec2 at,int n,float plate_,float r,int who,vec3 p){int seed=who*17+3;float N=float(n),size=6.2832*r/N,small=min(size,plate_);vec2 c=vec2(at.x*N+at.y*.35,at.y/plate_);
  c.x+=1.10*(ring(c*vec2(1.,2.),n,seed)-.5)+.42*(ring(c*vec2(3.,7.),n*3,seed+2)-.5)+.14*(ring(c*vec2(9.,30.),n*9,seed+4)-.5);c.y+=.5*(ring(c+vec2(0.,40.),n,seed+1)-.5);
  float where=ring(c*vec2(1.,.8)+vec2(0.,9.),n,seed+6),age=fbm(p*2.1),deep=min(.52*size,.034)*(.40+.95*age),crumb=noise(p*62.)-.5,dust=noise(p*170.)-.5;
  Plate a=plate(c,n,seed+7,.95);float gap=a.edge*small+crumb*.007+dust*.003,w=small*mix(.24,.50,where),cut=1.-smoothstep(0.,w,gap);float h=-deep*pow(cut,1.25);
  h+=deep*(.32*(a.id.x-.5)+.16*smoothstep(w*.7,w*1.5,gap));
  // Cork splits along the ridge, breaks across it, and comes off in layers.
  Plate b=plate(c*vec2(3.,2.2),n*3,seed+12,.95);h-=deep*.24*(1.-smoothstep(0.,small*.055+.0008,b.edge*small*.36+crumb*.004+dust*.002))*(1.-cut);h+=deep*.13*(b.id.x-.5);
  Plate d=plate(c*vec2(2.,11.)+.6*(ring(c*vec2(4.,9.),n*4,seed+10)-.5),n*2,seed+13,.9);h-=deep*.30*(1.-smoothstep(0.,.0032,d.edge*min(small*.5,plate_/11.)+dust*.002))*smoothstep(.45,.60,ring(c*vec2(1.,2.5)+vec2(0.,70.),n,seed+14))*(1.-cut);
  float leaf=(.6*ring(c*vec2(3.,5.),n*3,seed+8)+.4*noise(p*75.))*5.+a.id.x*3.,layer=floor(leaf)+smoothstep(.78,1.,fract(leaf));h+=deep*.085*(layer-4.);float fresh=smoothstep(.5,.0,fract(leaf))*step(rnd(ivec3(floor(leaf),int(a.id.x*999.),seed)).x,.35);
  h+=(ring(vec2(c.x*7.,c.y*9.),n*7,seed+15)-.5)*.0034+crumb*.0042+dust*.0024+(noise(p*420.)-.5)*.0011;return Rough(h*smoothstep(.020,.075,r),fresh*(1.-cut));}
Cover cover(vec3 p,vec3 n,float open,float r,float h){float old=smoothstep(.06,.16,r),top=smoothstep(-.014,-.002,h),grain=noise(p*260.),knob=noise(p*110.);
  // Moss keeps to the foot and to the side away from the sun, lichen lies in patches on the ridges.
  float patchy=.55*noise(p*3.1)+.30*noise(p*7.3+3.)+.15*noise(p*19.),like=smoothstep(.50,.62,patchy+.10*(noise(p*44.)-.5)+.06*(grain-.5))*top*old;
  float wet=.30*n.y+.22*(1.-open)-.42*smoothstep(.5,2.6,p.y)+.16*n.z+.75*(.55*fbm(p*2.3+30.)+.45*fbm(p*11.)),moss=smoothstep(.34,.47,wet+.10*(noise(p*60.)-.5))*old,tuft=.45*noise(p*70.)+.35*noise(p*160.)+.20*noise(p*330.);like*=1.-moss;
  return Cover(moss,like,0.,0.,like*(.0010+.0035*knob*grain)+moss*(.004+.030*tuft*tuft));}
vec3 paint(vec3 p,vec3 n,Rough b,Cover g,float low,float r){float tone=fbm(p*2.2+3.),spot=fbm(p*9.),fine=noise(p*210.)*.55+noise(p*480.)*.45,top=smoothstep(-.013,.006,low);
  vec3 grey=vec3(.232,.212,.180),brown=vec3(.112,.086,.064),warm=vec3(.215,.140,.088),c=mix(brown,grey,smoothstep(.28,.70,.5*tone+.28*spot+.30*top));c=mix(c,warm,b.fresh*(.3+.5*tone));c*=(.60+.80*fine)*(.80+.40*spot);c=mix(vec3(.028,.021,.015),c,smoothstep(-.024,-.002,low));
  vec3 l=mix(vec3(.235,.255,.200),vec3(.335,.345,.285),noise(p*31.))*(.62+.76*fine);c=mix(c,l,g.lichen*.85);float tuft=noise(p*160.)*.6+noise(p*330.)*.4;vec3 m=mix(vec3(.022,.030,.008),mix(vec3(.080,.105,.022),vec3(.135,.140,.034),spot),smoothstep(.25,.78,tuft))*(.75+.6*noise(p*620.));return mix(c,m,smoothstep(.15,.7,g.moss));}
`;
  const WOOD_V = `${HEAD}in vec3 position,normal;in vec2 uv;in float aMoss;out vec3 vP,vN;out vec2 vUv;out float vMoss;void main(){vP=position;vN=normal;vUv=uv;vMoss=aMoss;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`;
  const WOOD = `${HEAD}${GLSL}uniform sampler2D uSkin,uSlope;in vec3 vP,vN;in vec2 vUv;in float vMoss;out vec4 o;
void main(){vec4 s=texture(uSkin,vUv),q=texture(uSlope,vUv);vec3 skin=s.rgb*s.rgb,n=normalize(vN),v=normalize(cameraPosition-vP),m=normalize(q.xyz*2.-1.);vec4 through=reach(vP+n*.45);float ao=q.a,sun=sunny(through.z,vP)*s.a*smoothstep(-.10,.16,dot(n,SUN));
  // The wood stands on the ground, and the ground takes the light from its foot.
  float foot=mix(.38,1.,smoothstep(.45,1.5,vP.y)),wide=.18+.95*through.w;vec3 deep=mix(skin*skin*2.4+skin*.35,skin,ao),c=skin*SUNLIGHT*sun*max(dot(m,SUN),0.)+deep*dome(m)*wide*ao*foot*1.35;
  float edge=pow(clamp(1.-dot(n,v),0.,1.),2.4);c+=skin*vMoss*edge*(SUNLIGHT*through.z*.5+wide*.5)+sky(reflect(-v,m))*edge*ao*wide*foot*.022;o=vec4(mist(c,cameraPosition,vP),sharp(distance(vP,cameraPosition)));}`;
  // Boughs and branchlets are too thin for furrows.
  const THIN_V = `${HEAD}in vec3 position,normal;in float aPart;out vec3 vP,vN;out float vThick;void main(){vP=position;vN=normal;vThick=aPart;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`;
  const THIN = `${HEAD}${GLSL}in vec3 vP,vN;in float vThick;out vec4 o;
void main(){float px=max(length(dFdx(vP)),length(dFdy(vP))),seen=smoothstep(.012,.003,px);vec3 n=normalize(vN),v=normalize(cameraPosition-vP);vec2 q=vec2(atan(n.x,n.z)*4.,dot(vP,vec3(.6,1.,.5))*9.);float a=mix(.5,noise(q*vec2(2.,1.))*.6+noise(q*vec2(5.,3.7))*.4,seen);n=normalize(n+(vec3(noise(q*3.1),noise(q*3.1+7.),noise(q*3.1+13.))-.5)*.7*seen*vThick);
  vec3 skin=mix(vec3(.082,.070,.038),vec3(.150,.132,.105),vThick)*(.45+1.1*a);vec4 through=reach(vP);vec3 c=skin*(dome(n)*(.15+.95*through.w)*1.1+SUNLIGHT*sunny(through.z,vP)*max(dot(n,SUN),0.));o=vec4(mist(c,cameraPosition,vP),sharp(distance(vP,cameraPosition)));}`;

  // Leaves that came loose. Where each is and how it lies is worked out on the processor, since there are never more than a hundred.
  const LOOSE = `${HEAD}
in vec3 position;in vec4 aAt,aLie;uniform float uPixel;out vec3 vColour,vP;${GLSL}${LEAF}
void main(){float a=aLie.x,b=aLie.y,size=.10*aAt.w;vec3 D=vec3(cos(a)*cos(b),sin(b),sin(a)*cos(b)),S=normalize(cross(D,vec3(0.,1.,0.))),W=S*cos(aLie.z)+cross(S,D)*sin(aLie.z),N=normalize(cross(W,D));float dist=distance(aAt.xyz,cameraPosition),wide=max(size*.085,uPixel*dist*.55);
  vec3 p=aAt.xyz+D*size*(position.x-.45)+W*position.y*wide-N*size*(position.x-.45)*(position.x-.45)*.5;vec3 v=normalize(cameraPosition-p);vP=p;vec4 through=reach(p);vColour=mist(leaf(N,v,vec2(sunny(through.x,p),through.y),.95,.6,.5),cameraPosition,p);gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`;
  const DROP = `${HEAD}
in vec3 position;in vec4 aAt;in vec2 aLong;out vec3 vN,vP;void main(){vec3 p=position*aAt.w;p.y*=aLong.x;p.y+=max(position.y,0.)*max(position.y,0.)*aAt.w*aLong.y;p+=aAt.xyz;vN=normalize(position*vec3(1.,1./aLong.x,1.));vP=p;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`;
  // Water in a drop turns the world upside down, so its top is dark and its foot is bright.
  const WATER = `${HEAD}${GLSL}in vec3 vN,vP;out vec4 o;void main(){vec3 n=normalize(vN),v=normalize(cameraPosition-vP),r=refract(-v,n,.75),out_=normalize(r*vec3(-1.,-1.,1.)+vec3(0.,.1,0.));float f=.03+.97*pow(clamp(1.-dot(n,v),0.,1.),5.);vec3 dark=vec3(.055,.075,.035);
  vec3 c=mix(dark,sky(vec3(out_.x,abs(out_.y),out_.z)),smoothstep(-.35,.25,-n.y+.15));c=mix(c,sky(reflect(-v,n)),f);c+=vec3(1.,.93,.8)*(pow(max(dot(reflect(-v,n),SUN),0.),260.)*5.+pow(max(dot(-n,SUN)*.5+.5,0.),18.)*.8);o=vec4(mist(c,cameraPosition,vP),sharp(distance(vP,cameraPosition)));}`;

  const pieces = shoots => { const out = []; shoots.forEach((s, id) => { const n = Math.max(1, Math.round(s.len / 1.08)); for (let i = 0; i < n; i++) { const at = (i + .5) / n * (Salix.NODES - 1), k = Math.min(Salix.NODES - 2, Math.floor(at)); out.push({id, a: i / n, b: (i + 1) / n, seed: ((id * 7919 + i * 104729) % 9973) / 9973, p: s.nodes[k], r: .55 * s.len / n + .35, s: (i + .5) / n}); } }); return out; };
  const leaves = shape => { const {v, f} = shape, build = many => { const p = [], k = [], index = []; for (let i = 0; i < many; i++) { const at = i * v.length; v.forEach(x => { p.push(...x); k.push(i); }); f.forEach(t => index.push(...t.map(j => j + at))); } return {p: new Float32Array(p), k: new Float32Array(k), index: new Uint16Array(index)}; }; return build; };

  // Whatever a chart needs: thick wood has many ridges, five or six centimetres wide and six times as long.
  const plates = l => { const size = .026 + .062 * l.thick; return {...l, cells: Math.max(6, Math.round(6.2832 * l.thick / size)), plate: size * 5.2, texel: l.thick > .4 ? .0026 : .0034}; };
  const dress = (renderer, wood, pause) => Bark.bake(renderer, {skin: wood.skin, limbs: wood.limbs.map(plates), glsl: BARK, sun: Air.SUN, scale: 6, pause});

  // `shots` says for each shot what the camera sees: near(p, r) gives the smallest distance to it during the shot, or Infinity when it is never in the picture. What stands behind so many other shoots that hardly anything of it shows is drawn with fewer leaves, or not at all: `seen(eye, p)` says how much comes through.
  function make({tree, bark, thin, nodes, wind, shots, shared, seen}) {
    const all = pieces(tree.shoots), trash = [], keep = x => (trash.push(x), x), plain = {glslVersion: THREE.GLSL3, side: THREE.DoubleSide};
    const uniforms = {...shared, uPose: {value: wind.pose}, uSway: {value: wind.sway}};
    const levels = LEVELS.map((l, i) => {
      const g = leaves(SHAPES[i])(l.leaves), look = keep(new THREE.RawShaderMaterial({...plain, vertexShader: SHOOT, fragmentShader: i ? FAR : FINE, uniforms: {...uniforms, uCount: {value: l.leaves}, uWide: {value: l.wide}, uFine: {value: i ? 0 : 1}}}));
      const position = new THREE.BufferAttribute(g.p, 3), leaf = new THREE.BufferAttribute(g.k, 1), index = new THREE.BufferAttribute(g.index, 1);
      const strip = []; for (let k = 0; k <= l.stem; k++) strip.push(k / l.stem, -1, k / l.stem, 1); const faces = []; for (let k = 0; k < l.stem; k++) faces.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 1, k * 2 + 3, k * 2 + 2);
      return {...l, look, parts: {position, aLeaf: leaf}, index, stem: l.stem && {position: new THREE.BufferAttribute(new Float32Array(strip), 2), index: new THREE.BufferAttribute(new Uint16Array(faces), 1)}};
    }), thread = keep(new THREE.RawShaderMaterial({...plain, vertexShader: STEM, fragmentShader: FAR, uniforms: {...uniforms, uCount: {value: 1}, uStem: {value: .36}}})), sharpThread = keep(new THREE.RawShaderMaterial({...plain, vertexShader: STEM, fragmentShader: FAR, uniforms: {...uniforms, uCount: {value: 1}, uStem: {value: .6}}}));
    const mesh = (g, m) => { const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.matrixAutoUpdate = false; return o; };
    const lay = (list, level, group) => {
      if (!list.length) return; list.sort((a, b) => a.d - b.d); const data = new Float32Array(list.length * 4); list.forEach((x, i) => data.set([x.id, x.a, x.b, x.seed], i * 4)); const piece = new THREE.InstancedBufferAttribute(data, 4);
      const g = keep(new THREE.InstancedBufferGeometry()); for (const [k, a] of Object.entries(level.parts)) g.setAttribute(k, a); g.setAttribute('aPiece', piece); g.setIndex(level.index); g.instanceCount = list.length; group.add(mesh(g, level.look));
      if (level.stem) { const s = keep(new THREE.InstancedBufferGeometry()); s.setAttribute('position', level.stem.position); s.setAttribute('aPiece', piece); s.setIndex(level.stem.index); s.instanceCount = list.length; group.add(mesh(s, level === levels[0] ? sharpThread : thread)); }
    };
    let count = 0; const groups = shots.map(shot => {
      const see = (near, coarse) => { const group = new THREE.Group(), lists = LEVELS.map(() => []); for (const x of all) { const d = near(x.p, x.r + 1.2 * x.s); if (d === Infinity || Math.min(...shot.eye.map(e => Math.hypot(e[0] - x.p[0], e[1] - x.p[1], e[2] - x.p[2]))) < 1.5) continue; let i = LEVELS.findIndex(l => d * shot.zoom < l.near); const shows = Math.max(...shot.eye.map(e => seen(coarse ? [e[0], -e[1], e[2]] : e, x.p))); if (shows < .30 && x.seed > .22 + shows * 2.6) continue; i = Math.min(4, i + coarse + (shows < .22 ? 1 : 0)); lists[i].push({...x, d}); count += LEVELS[i].leaves; } lists.forEach((l, i) => lay(l, levels[i], group)); return group; };
      return {real: see(shot.near, 0), mirror: shot.mirror ? see(shot.mirror, 1) : new THREE.Group()};
    });
    const solid = (parts, index, material) => { const g = keep(new THREE.BufferGeometry()); for (const [k, [a, n]] of Object.entries(parts)) g.setAttribute(k, new THREE.BufferAttribute(a, n)); g.setIndex(new THREE.BufferAttribute(index, 1)); return mesh(g, keep(new THREE.RawShaderMaterial({...plain, ...material}))); };
    const wood = [...bark.parts.filter(p => p.index.length).map(p => solid({position: [p.pos, 3], normal: [p.nor, 3], uv: [p.uv, 2], aMoss: [p.moss, 1]}, p.index, {vertexShader: WOOD_V, fragmentShader: WOOD, uniforms: {...uniforms, uSkin: {value: p.skin}, uSlope: {value: p.slope}}})), solid({position: [thin.pos, 3], normal: [thin.nor, 3], aPart: [thin.part, 1]}, thin.index, {vertexShader: THIN_V, fragmentShader: THIN, uniforms})];

    const MANY = 96, DROPS = 24, at = new THREE.InstancedBufferAttribute(new Float32Array(MANY * 4), 4).setUsage(THREE.DynamicDrawUsage), lie = new THREE.InstancedBufferAttribute(new Float32Array(MANY * 4), 4).setUsage(THREE.DynamicDrawUsage), one = SHAPES[1], loose = keep(new THREE.InstancedBufferGeometry());
    loose.setAttribute('position', new THREE.BufferAttribute(new Float32Array(one.v.flat()), 3)); loose.setAttribute('aAt', at); loose.setAttribute('aLie', lie); loose.setIndex(one.f.flat()); const falling = mesh(loose, keep(new THREE.RawShaderMaterial({...plain, vertexShader: LOOSE, fragmentShader: FAR, uniforms})));
    const ball = keep(new THREE.IcosahedronGeometry(1, 3)), drop = keep(new THREE.InstancedBufferGeometry()), dAt = new THREE.InstancedBufferAttribute(new Float32Array(DROPS * 4), 4).setUsage(THREE.DynamicDrawUsage), dLong = new THREE.InstancedBufferAttribute(new Float32Array(DROPS * 2), 2).setUsage(THREE.DynamicDrawUsage);
    drop.setAttribute('position', ball.getAttribute('position')); drop.setAttribute('aAt', dAt); drop.setAttribute('aLong', dLong); const drops = mesh(drop, keep(new THREE.RawShaderMaterial({...plain, vertexShader: DROP, fragmentShader: WATER, uniforms})));
    const put = (g, mesh, list, a, b) => { g.instanceCount = Math.min(list.length, a.count); mesh.visible = !!g.instanceCount; list.slice(0, a.count).forEach((x, i) => { a.array.set(x.at, i * 4); b.array.set(x.lie, i * b.itemSize); }); a.needsUpdate = b.needsUpdate = true; };
    return {wood, falling, drops, groups, count, loose: list => put(loose, falling, list, at, lie), drip: list => put(drop, drops, list, dAt, dLong), free: () => trash.forEach(x => x.dispose())};
  }
  return {make, dress, LEAF, pieces, mostLoose: 96};
})();
