/* SPDX-License-Identifier: AGPL-3.0-only */
// The wood of the plum in the sun. The old limbs wear what `../../parts/bark.js` bakes for them: plates that have cracked apart and lift at their edges, flakes that have come off and show
// the warm wood below, crusts of lichen and cushions of moss. The twigs are thin and get a simple skin: grey-brown, and green where they grew last year.
globalThis.PlumWood = (() => {
  const {HEAD, GLSL, SHADOW, CAST, INK, NONE} = PlumLight;
  const BARK = `
Rough bark(vec2 at,int n,float plate_,float r,int who,vec3 p){int seed=who*17+3;float N=float(n),size=6.2832*r/N,small=min(size,plate_);vec2 c=vec2(at.x*N+at.y*3.,at.y/plate_);
  c+=.85*(vec2(ring(c,n,seed),ring(c+vec2(0.,40.),n,seed+1))-.5);c+=.34*(vec2(ring(c*3.,n*3,seed+2),ring(c*3.,n*3,seed+3))-.5);c+=.11*(vec2(ring(c*9.,n*9,seed+4),ring(c*9.,n*9,seed+5))-.5);
  float where=ring(c*vec2(1.,.6)+vec2(0.,9.),n,seed+6),age=fbm(p*13.),deep=min(.24*size,.0072)*(.35+.95*age),crumb=noise(p*330.)-.5,dust=noise(p*860.)-.5;
  // The great cracks, wide in some places and closed in others, with ragged lips.
  Plate a=plate(c,n,seed+7,.92);float gap=a.edge*small+crumb*.0022+dust*.0009,w=small*mix(.05,.30,where*where)+.0004,cut=1.-smoothstep(0.,w,gap);float h=-deep*pow(cut,.8);
  // Every plate has a height and a tilt of its own, and one side of it has let go and lifts.
  float side=dot(normalize(a.to+1e-4),vec2(cos(a.id.y*6.28),sin(a.id.y*6.28)));h+=deep*(.55*(a.id.x-.5)+.5*dot(a.to,vec2(cos(a.id.z*6.28),sin(a.id.z*6.28))));h+=deep*.42*exp(-max(gap-w*.6,0.)/(small*.13))*smoothstep(-.1,.8,side)*(1.-cut);
  // Bark comes off in thin leaves, so a plate has steps, and lower ones are fresher.
  float leaf=(.62*ring(c*vec2(2.,1.4),n*2,seed+8)+.26*ring(c*vec2(5.,3.6),n*5,seed+9)+.12*noise(p*420.))*6.5+a.id.x*3.,step_=floor(leaf)+smoothstep(.80,1.,fract(leaf));h+=deep*.17*(step_-4.5);float fresh=smoothstep(.45,.0,fract(leaf))*step(rnd(ivec3(floor(leaf),int(a.id.x*999.),seed)).x,.42);
  // Smaller cracks run across the plates here and there.
  Plate b=plate(c*vec2(2.,3.)+.5*(vec2(ring(c*4.,n*4,seed+10),ring(c*4.,n*4,seed+11))-.5),n*2,seed+12,.95);float gap2=b.edge*small*.42+crumb*.0010+dust*.0006,w2=small*.045+.0002;h-=deep*.40*(1.-smoothstep(0.,w2,gap2))*smoothstep(.42,.62,ring(c*1.+vec2(0.,70.),n,seed+13))*(1.-cut);h+=deep*.12*(b.id.x-.5);
  // Fibres along the limb, and grain.
  h+=(ring(vec2(c.x*8.,c.y*2.),n*8,seed+14)-.5)*.00070*(.4+.6*smoothstep(.0,.05,r))+crumb*.00075+dust*.00045+(noise(p*1700.)-.5)*.00022;return Rough(h*smoothstep(.0035,.0085,r),fresh*(1.-cut));}
// A crust that grows from many middles at its own pace: old and broken inside, pale and full at the rim. x is how much of it is there, y how near the rim is, z which one it is.
vec3 crust(vec3 p,float f,float how,float lace){vec3 q=p*f+.55*(vec3(noise(p*f*1.9),noise(p*f*1.9+5.),noise(p*f*1.9+9.))-.5),b=floor(q);float best=-9.,rim=0.,who=0.;for(int k=0;k<27;k++){ivec3 i=ivec3(b)+ivec3(k%3,(k/3)%3,k/9)-1;vec3 r=rnd(i),s=rnd(i+ivec3(91,7,33));float R=how*(.16+.62*s.x*s.x),v=R-distance(q,vec3(i)+r);if(v>best){best=v;rim=v/max(R,.01);who=s.y;}}
  best+=lace*(.20*(fbm(p*f*7.)-.5)+.16*(noise(p*f*26.)-.5));return vec3(smoothstep(0.,.045,best),1.-clamp(rim*2.2,0.,1.),who);}
Cover cover(vec3 p,vec3 n,float open,float r,float h){float patchy=.5*noise(p*14.)+.3*noise(p*31.+3.)+.2*noise(p*70.),old=smoothstep(.007,.022,r),plate_=smoothstep(-.0042,-.0008,h);
  // Lichen likes light and the tops of the plates, moss the places where water stays: upper sides, forks, cracks, and low down.
  float like=smoothstep(.40,.62,patchy)*old;vec3 a=crust(p,27.,1.05*like,1.),b=crust(p+4.,64.,.95*smoothstep(.46,.60,fbm(p*17.+20.))*old,1.),c=crust(p+9.,210.,.74*smoothstep(.62,.70,fbm(p*15.+50.))*old,.6);float grain=noise(p*1250.),knob=noise(p*520.);
  float la=a.x*plate_*(.55+.45*smoothstep(.25,.5,knob+a.y*.5)),lb=b.x*plate_,lc=c.x*plate_;float kind=lc>.5?2.+c.z:lb>la?1.+b.z*.99:a.z*.99;
  float wet=.42*n.y+.34*(1.-open)-.55*smoothstep(-.35,.75,p.y)+.62*(.55*fbm(p*8.+30.)+.45*fbm(p*34.))+.10*smoothstep(-.0005,-.0045,h),moss=smoothstep(.36,.50,wet+.10*(noise(p*240.)-.5))*old,tuft=.45*noise(p*260.)+.35*noise(p*620.)+.20*noise(p*1500.);
  float lichen=max(la,max(lb,lc))*(1.-moss);return Cover(moss,lichen,kind<1.?a.y:kind<2.?b.y:c.y,kind,lichen*(.0004+.0009*knob*(.5+.5*a.y)+.0005*grain)+moss*(.0012+.0062*tuft*tuft*1.6));}
vec3 paint(vec3 p,vec3 n,Rough b,Cover g,float low,float r){float tone=fbm(p*10.+3.),spot=fbm(p*47.),fine=noise(p*900.)*.55+noise(p*2100.)*.45,top=smoothstep(-.0028,.0014,low);
  vec3 grey=vec3(.192,.176,.160),violet=vec3(.098,.071,.068),warm=vec3(.205,.128,.082),c=mix(violet,grey,smoothstep(.30,.68,.55*tone+.30*spot+.22*top));c=mix(c,warm,b.fresh*(.35+.5*tone));c*=(.62+.76*fine)*(.80+.40*spot);c=mix(vec3(.026,.017,.015),c,smoothstep(-.0050,-.0006,low));c*=mix(.80,1.,smoothstep(-.35,.30,n.y+.5*(tone-.3)));
  // Three kinds of lichen: grey-green leaves, a chalky crust, and a few specks of ochre.
  float who=fract(g.kind),pits=smoothstep(.62,.80,noise(p*640.))*(1.-g.rim);vec3 l=g.kind<1.?mix(mix(vec3(.205,.232,.185),vec3(.265,.285,.215),who),vec3(.36,.385,.32),g.rim*.75)*(1.-.45*pits):g.kind<2.?mix(vec3(.34,.335,.30),vec3(.42,.42,.375),g.rim)*(1.-.35*pits):mix(vec3(.30,.19,.060),vec3(.37,.27,.10),g.rim);l*=.66+.62*fine*(.7+.6*spot);c=mix(c,l,smoothstep(.12,.62,g.lichen)*.94);
  float tuft=noise(p*620.)*.6+noise(p*1500.)*.4;vec3 m=mix(vec3(.030,.036,.010),mix(vec3(.105,.125,.026),vec3(.165,.160,.040),spot),smoothstep(.25,.78,tuft))*(.75+.6*noise(p*2600.));return mix(c,m,smoothstep(.15,.7,g.moss));}
`;
  const OLD = `vec3 old(vec3 p,float grain){return mix(vec3(.052,.040,.036),vec3(.112,.092,.080),fbm(p*60.))*(.7+.6*grain);}
`;
  const SKIN_V = `${HEAD}in vec3 position,normal;in vec2 uv;in float aMoss,aBare;out vec3 vP,vN;out vec2 vUv,vHow;void main(){vP=position;vN=normal;vUv=uv;vHow=vec2(aMoss,aBare);gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`;
  const SKIN = `${HEAD}${GLSL}${SHADOW}uniform sampler2D uSkin,uSlope;in vec3 vP,vN;in vec2 vUv,vHow;out vec4 o;
void main(){vec4 s=texture(uSkin,vUv),q=texture(uSlope,vUv);vec3 skin=s.rgb*s.rgb,n=normalize(vN),v=normalize(cameraPosition-vP),m=normalize(q.xyz*2.-1.);float ao=q.a,free=s.a,bare=smoothstep(.15,.75,vHow.y);
  // Where a limb was lost there is no bark. Dead wood is grey and torn along its grain, and it takes its pattern from where it is, because no chart reaches into a hollow.
  float px=max(length(dFdx(vP)),length(dFdy(vP)));if(bare>0.){vec3 g=vP*vec3(520.,95.,520.),k=vP*210.;float seen=smoothstep(.0016,.0005,px),torn=mix(.5,noise(g)*.45+noise(g*2.1+3.)*.35+noise(g*vec3(4.6,9.,4.6))*.2,seen),rot=noise(vP*60.);vec3 dead=mix(vec3(.050,.038,.031),vec3(.205,.178,.148),smoothstep(.25,.8,torn))*(.45+.9*rot);vec3 b=normalize(n+(vec3(noise(g+3.),noise(k),noise(g+9.))-.5)*1.3*seen);skin=mix(skin,dead,bare);m=normalize(mix(m,b,bare));free=mix(free,1.,bare);ao=mix(ao,mix(.10,1.,smoothstep(.35,.95,ao))*mix(.5,1.,torn),bare);}
  // From very close by the grain goes on below what a chart can hold.
  float close=smoothstep(.00042,.00020,px);if(close>0.){vec3 g=vP*1500.;float a=noise(g),b=noise(g*2.2+4.);m=normalize(m+(vec3(a,b,noise(g+8.))-.5)*.55*close);skin*=1.+(a*.6+b*.4-.5)*.75*close;}
  float shade=lit(vP,n)*free*smoothstep(-.10,.14,dot(n,uSun)),sun=max(dot(m,uSun),0.);
  // Dry bark is rough, so its edge towards the eye is as bright as its middle, and what falls into a crack comes out warmer.
  float flat_=mix(1.,.5+.5*max(dot(m,v),0.)/max(max(dot(m,v),dot(m,uSun)),.05),.35);vec3 deep=mix(skin*skin*2.6+skin*.35,skin,ao);vec3 c=skin*uGlow*shade*sun*flat_+deep*dome(m)*ao*1.05+deep*uGlow*.030*ao;
  // Moss has fur: its tips catch the light at the edge.
  float fur=vHow.x*pow(clamp(1.-dot(n,v),0.,1.),2.2);c+=skin*fur*(uGlow*lit(vP,n)*.55+uSky*.7);o=vec4(c,sharp(distance(vP,cameraPosition)));}`;
  const TWIG_V = `${HEAD}uniform float uPixel;in vec3 position,normal;in vec2 uv;in float aPart;out vec3 vP,vN;out vec3 vHow;void main(){vec3 p=position+normal*max(0.,uPixel*distance(position,cameraPosition)*.40-.0011);vP=p;vN=normal;vHow=vec3(uv,aPart);gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`;
  // What is finer than a pixel fades to its mean, so that it can not crawl.
  const TWIG = `${HEAD}${GLSL}${SHADOW}${OLD}in vec3 vP,vN,vHow;out vec4 o;
void main(){float px=max(length(dFdx(vP)),length(dFdy(vP)));vec3 n=normalize(vN),v=normalize(cameraPosition-vP),q=vP*vec3(620.);float young=smoothstep(.55,.9,vHow.z),seen=smoothstep(.00085,.00030,px);n=normalize(n+(vec3(noise(q),noise(q+7.),noise(q+13.))-.5)*mix(.95,.12,young)*seen);float sun=dot(n,uSun),grain=mix(.5,noise(vP*1400.),smoothstep(.00045,.00018,px)),spots=smoothstep(.70,.78,noise(vec2(vHow.x*14.,vHow.y*260.)))*.5*seen;
  vec3 wood=old(vP,grain)+spots*vec3(.09,.08,.06),green=mix(vec3(.088,.122,.034),vec3(.128,.078,.040),smoothstep(-.1,.7,sun+.35*(fbm(vP*18.)-.5)))*(.88+.24*grain)+spots*vec3(.07,.06,.04);
  vec3 skin=mix(wood,green,young),h=normalize(uSun+v);float shade=lit(vP,n);vec3 c=skin*(uGlow*shade*max(sun,0.)+dome(n)*.9)+uGlow*shade*pow(max(dot(n,h),0.),mix(14.,34.,young))*mix(.012,.07,young)*mix(.4,1.,seen);o=vec4(c,sharp(distance(vP,cameraPosition)));}`;
  // How many plates go round a limb, and how long they are: thick wood has large ones.
  const plates = l => { const size = .0095 + .150 * l.thick; return {...l, cells: Math.max(5, Math.round(6.2832 * l.thick / size)), plate: size * 1.55}; };
  async function make({renderer, skin, limbs, twigs, shared, pause}) {
    const bark = await Bark.bake(renderer, {skin, limbs: limbs.map(plates), glsl: BARK, sun: PlumLight.toSun(.5), pause}), trash = [bark.free && {dispose: bark.free}], keep = x => (trash.push(x), x), plain = {glslVersion: THREE.GLSL3, side: THREE.DoubleSide};
    const geometry = (parts, index) => { const g = keep(new THREE.BufferGeometry()); for (const [k, [a, n]] of Object.entries(parts)) g.setAttribute(k, new THREE.BufferAttribute(a, n)); g.setIndex(new THREE.BufferAttribute(index, 1)); return g; }, mesh = (g, m) => { const o = new THREE.Mesh(g, m); o.frustumCulled = o.matrixAutoUpdate = false; return o; };
    const material = (vertexShader, fragmentShader, uniforms, more) => keep(new THREE.RawShaderMaterial({...plain, vertexShader, fragmentShader, uniforms: {...shared, ...uniforms}, ...more})), max = {blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, depthTest: false, depthWrite: false};
    const limbs_ = bark.parts.filter(p => p.index.length).map(p => mesh(geometry({position: [p.pos, 3], normal: [p.nor, 3], uv: [p.uv, 2], aMoss: [p.moss, 1], aBare: [p.bare, 1]}, p.index), material(SKIN_V, SKIN, {uSkin: {value: p.skin}, uSlope: {value: p.slope}}))), whole = geometry({position: [bark.pos, 3]}, bark.index), thin = geometry({position: [twigs.pos, 3], normal: [twigs.nor, 3], uv: [twigs.uv, 2], aPart: [twigs.part, 1]}, twigs.index);
    const deep = material(`${HEAD}in vec3 position;void main(){gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`, NONE), flat = material(`${HEAD}${CAST}in vec3 position;void main(){gl_Position=onWall(position);}`, INK, {uStrong: {value: 1}}, max);
    return {seen: [...limbs_, mesh(thin, material(TWIG_V, TWIG))], solid: [mesh(whole, deep), mesh(thin, deep)], flat: [mesh(whole, flat), mesh(thin, flat)], bark, free: () => trash.forEach(x => x.dispose())};
  }
  return {make};
})();
