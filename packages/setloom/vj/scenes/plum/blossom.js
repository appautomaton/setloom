/* SPDX-License-Identifier: AGPL-3.0-only */
// The blossom of the plum, from the bud to the bare calyx, in one geometry whose shape is worked out from the second: five round petals without a notch
// (that is what tells a plum from a cherry), a dark red calyx, and some thirty stamens. A closed petal lies on a ball, an open one is a shallow bowl, and its length never changes.
globalThis.Blossom = (() => {
  const {HEAD, GLSL, SHADOW, CAST, INK, NONE} = PlumLight, LONG = .0118;
  // `rim` rows follow the round end of a petal in equal steps of its angle, so that its outline stays round from close by.
  const build = ({nu, nw, stamens, thread, sepal, rim = 0}) => {
    const row = (i, a) => { if (!rim) return 1 - (1 - i / a) ** 1.7; const foot = a - rim; return i <= foot ? .56 * i / foot : .56 + .44 * Math.sin((i - foot) / rim * Math.PI / 2) ** (2 / 2.2); };
    const v = [], f = [], grid = (kind, k, a, b) => { const at = v.length / 4; for (let i = 0; i <= a; i++) for (let j = 0; j <= b; j++) v.push(kind, k, kind < 1 ? row(i, a) : kind < 2 ? 1 - (1 - i / a) ** 1.7 : i / a, j / b * 2 - 1); for (let i = 0; i < a; i++) for (let j = 0; j < b; j++) { const q = at + i * (b + 1) + j; f.push(q, q + 1, q + b + 1, q + 1, q + b + 2, q + b + 1); } };
    for (let k = 0; k < 5; k++) grid(0, k, nu, nw); for (let k = 0; k < 5; k++) grid(1, k, sepal, sepal); grid(4, 0, 3, 8); for (let k = 0; k < stamens; k++) { grid(2, k, thread, 1); grid(3, k, 2, 4); }
    return {v: new Float32Array(v), f: new Uint16Array(f)};
  };
  const FINE = build({nu: 15, nw: 10, rim: 10, stamens: 30, thread: 4, sepal: 4}), PLAIN = build({nu: 5, nw: 4, stamens: 11, thread: 1, sepal: 2}), DEEP = build({nu: 6, nw: 5, stamens: 0, thread: 1, sepal: 2}), INKY = build({nu: 3, nw: 2, stamens: 0, thread: 1, sepal: 1});
  // The shape. A part is (kind, number, along, across). Everything is in the space of the blossom, with y along its axis.
  const FORM = `in vec4 aAt,aOut;uniform vec2 uKick[5];const float L=${LONG};struct Flower{float open,bud,seed;bool gone;};
// The wood does not move. A kick goes through the tree as a slow breath: every blossom bows a little on its own stalk and comes back, and the ones far from the trunk follow later.
float breath(){float late=length(aAt.xy-vec2(-.95,.30))*.14,s=0.;for(int i=0;i<5;i++){float a=(uKick[i].x-late)/.32;s+=a>0.?uKick[i].y*a*exp(1.-a):0.;}return s;}
float outline(float u){float a=u<.56?mix(.20,1.,sin(1.5708*u/.56)):sqrt(max(1.-pow((u-.56)/.44,2.2),0.));return a;}
vec3 petal(float k,float u,float w,Flower f){float r=hash(f.seed*57.+k*3.1),o=f.open,a=mix(0.,.80+.26*(r-.5),o),b=mix(3.02,-.86+.42*(hash(f.seed*13.+k)-.5),o);b=abs(b)<.02?.02:b;float x=a+b*u,rad=(sin(x)-sin(a))/b*L,up=(cos(a)-cos(x))/b*L,half_=.485*L*outline(u)*(.93+.14*r);
  float way=w*half_,turn=way/max(rad,half_*.9);vec3 closed=vec3(rad*cos(turn),up,rad*sin(turn)),open=vec3(rad,up+way*way/L*.95*(.35+u)+way*.13*(1.-u*.4),way);vec3 p=mix(closed,open,smoothstep(.12,.7,o));
  p.y+=o*L*.035*sin(w*4.+r*20.)*u*u+.0011+.00034*mod(k*2.,5.)*(1.-o*.35);float t=(k+.10*(r-.5))*1.256637;return vec3(p.x*cos(t)-p.z*sin(t),p.y,p.x*sin(t)+p.z*cos(t));}
mat3 stand(float lean){vec3 y=aOut.xyz;y=normalize(y+vec3(sin(aOut.w*51.),cos(aOut.w*77.)-.4,sin(aOut.w*93.)*.6)*lean+vec3(sin(aOut.w*40.)*.5,-1.,.3)*breath()*(.05+.07*hash(aOut.w*63.)));vec3 x=normalize(cross(y,vec3(.31,.17,.93))),z=cross(x,y);float a=aOut.w*6.2832;return mat3(x*cos(a)+z*sin(a),y,z*cos(a)-x*sin(a));}
`;
  const SHAPE = `${FORM}in vec4 aPart,aLife,aFall,aTouch;
Flower flower(){Flower f;f.seed=aOut.w;float x=(uT-aLife.x)/(1.5+1.7*hash(aOut.w*91.));f.open=x<=0.?0.:aLife.y*(1.-exp(-3.4*x)*(cos(4.6*x)+.74*sin(4.6*x)));f.bud=mix(aLife.z,1.,smoothstep(-60.,0.,uT-aLife.x));int k=int(aPart.y+.5);float at=k<4?aFall[k]:aLife.w;f.gone=aPart.x<.5&&uT>at;f.open*=1.+.16*aTouch.y;return f;}
vec3 sepal(float k,float u,float w,Flower f){float o=smoothstep(.05,.7,f.open),l=L*.36,a=mix(.15,-.05,o),b=mix(1.45,-1.1,o),x=a+b*u,rad=.0017+(sin(x)-sin(a))/b*l,up=(cos(a)-cos(x))/b*l,h=l*.46*sqrt(max(1.-pow(u,2.6),0.));float way=w*h,turn=way/max(rad,.001);vec3 p=mix(vec3(rad*cos(turn),up,rad*sin(turn)),vec3(rad,up-way*way*60.,way),o);p.x+=.0004*(1.-o);float t=(k+.5)*1.256637;return vec3(p.x*cos(t)-p.z*sin(t),p.y+.0004,p.x*sin(t)+p.z*cos(t));}
vec3 stamen(float k,float u,Flower f){float r=hash(f.seed*31.+k*1.7),q=hash(f.seed*17.+k*2.9),t=k*2.39996+r*.8,lean=mix(.08,.80,sqrt(q))*smoothstep(.15,1.,f.open),l=mix(.0052,.0088,r)*smoothstep(.05,.8,f.open)+.0015,x=u*l,bend=lean+u*(.22-.45*lean);return vec3(cos(t)*(sin(bend)*x+.0012),.0016+cos(bend)*x,sin(t)*(sin(bend)*x+.0012));}
vec3 shape(float kind,float k,float u,float w,Flower f){return kind<.5?petal(k,u,w,f):kind<1.5?sepal(k,u,w,f):stamen(k,u,f);}
`;
  const VERTEX = `${HEAD}uniform float uPixel;${GLSL}${SHAPE}out vec3 vP,vN;out vec4 vPart;out vec3 vLife;
void main(){vec4 seen=projectionMatrix*viewMatrix*vec4(aAt.xyz,1.);if(max(abs(seen.x)-.03*projectionMatrix[0][0],abs(seen.y)-.03*projectionMatrix[1][1])>seen.w){gl_Position=vec4(2.,2.,2.,1.);return;}
  Flower f=flower();float kind=aPart.x,k=aPart.y,u=aPart.z,w=aPart.w,size=aAt.w*mix(f.bud,1.,smoothstep(0.,.25,f.open));if(f.gone||(kind>1.5&&kind<3.5&&f.open<.12)){gl_Position=vec4(2.,2.,2.,1.);return;}mat3 M=stand(aTouch.y);vec3 p,n;
  if(kind<1.5){float e=.02,u0=min(u,.97),w0=clamp(w,-.96,.96);p=shape(kind,k,u,w,f);vec3 a=shape(kind,k,u0+e,w0,f)-shape(kind,k,u0-e,w0,f),b=shape(kind,k,max(u0,.06),w0+e,f)-shape(kind,k,max(u0,.06),w0-e,f);n=cross(b,a);n=length(n)>0.?normalize(n):vec3(0.,1.,0.);}
  else if(kind>3.5){float a=u*1.5708,t=w*3.14159;n=normalize(vec3(cos(t)*cos(a),-sin(a)*1.1,sin(t)*cos(a)));p=vec3(cos(t)*cos(a)*.0019,.0007-sin(a)*.0030,sin(t)*cos(a)*.0019);}
  else if(kind<2.5){p=stamen(k,u,f);n=vec3(0.,1.,0.);}
  else{vec3 c=stamen(k,1.,f);float a=(u-.5)*3.14159,t=w*3.14159;n=vec3(cos(a)*cos(t),sin(a),cos(a)*sin(t));p=c+n*vec3(.00040,.00058,.00040)*(.9+.4*hash(k+f.seed*9.));}
  p=aAt.xyz+M*p*size;n=M*n;float dist=distance(p,cameraPosition);
  if(kind>1.5&&kind<2.5){vec3 v=normalize(cameraPosition-p),t=M*(stamen(k,min(u+.1,1.),f)-stamen(k,max(u-.1,0.),f)),s=normalize(cross(t,v));p+=s*w*max(.000085*size,uPixel*dist*.42);n=normalize(v+s*w*.6);}
  vP=p;vN=n;vPart=aPart;vLife=vec3(f.open,f.seed,aTouch.x);gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`;
  const FRAGMENT = `${HEAD}${GLSL}${SHADOW}uniform vec3 uTint[4];in vec3 vP,vN;in vec4 vPart;in vec3 vLife;out vec4 o;
void main(){float kind=vPart.x,u=vPart.z,w=vPart.w,open=vLife.x;vec3 v=normalize(cameraPosition-vP),n=normalize(vN),f=dot(n,v)<0.?-n:n;float sun=dot(f,uSun),shade=lit(vP,uSun*.0004),age=hash(vLife.y*77.+vPart.y);vec3 c;
  if(kind<.5){float fan=w*outline_(u)*9.*(1.-.25*u)+sin(u*9.+age*7.)*.12,vein=smoothstep(.10,.0,abs(fract(fan)-.5)*max(.35,1.-fwidth(fan)*1.5)-.02)*smoothstep(.9,.2,fwidth(fan))*smoothstep(.98,.5,u);
    vec3 face=mix(uTint[0],uTint[1],smoothstep(.05,.95,u)*(.75+.5*age));face=mix(face,uTint[2],smoothstep(.30,.0,u)*.55);face=mix(face,mix(face,vec3(dot(face,vec3(.4,.3,.3)))*vec3(1.25,.82,.84),.55),.75*hash(vLife.y*41.));face*=mix(vec3(.60,.34,.44),vec3(1.),smoothstep(.02,.45,open));face*=(1.-vein*.10)*(1.+.22*smoothstep(.80,1.,max(abs(w),u)));vec3 through=mix(uTint[3],face*face*1.5+.05*face,.35)*(1.-.22*vein);
    float bowl=mix(1.,mix(.36,1.,smoothstep(0.,.60,u))*(1.-.42*smoothstep(.45,1.,abs(w))*(1.-.75*u)),smoothstep(.2,.6,open));c=uGlow*shade*(face*max(sun,0.)*.92+through*max(-sun,0.)*1.05+face*through*.18)*(1.+.85*vLife.z)+bowl*(dome(f)*face*1.05+dome(-f)*through*.55);float rim=pow(clamp(1.-dot(f,v),0.,1.),3.);c+=rim*bowl*face*(uSky*.35+uGlow*shade*.05);
    vec3 h=normalize(uSun+v);c+=uGlow*shade*pow(max(dot(f,h),0.),22.)*.035;}
  else if(kind<1.5||kind>3.5){vec3 skin=mix(vec3(.115,.018,.020),vec3(.075,.040,.022),kind>3.5?.55:.25*age);c=skin*(uGlow*shade*max(sun*.85+.15,0.)+dome(f));vec3 h=normalize(uSun+v);c+=uGlow*shade*pow(max(dot(f,h),0.),30.)*.05;}
  else if(kind<2.5){vec3 skin=mix(uTint[2],vec3(.86,.78,.72),.6);c=skin*(uGlow*shade*(.55+.35*max(sun,0.))+dome(f)*.9);}
  else{vec3 skin=mix(vec3(.80,.50,.11),vec3(.62,.30,.06),age);c=skin*(uGlow*shade*max(sun*.8+.25,0.)+dome(f));}
  o=vec4(c,sharp(distance(vP,cameraPosition)));}`.replace('void main()', 'float outline_(float u){return u<.56?mix(.20,1.,sin(1.5708*u/.56)):sqrt(max(1.-pow((u-.56)/.44,2.2),0.));}\nvoid main()');
  const CASTER = `${HEAD}uniform float uT;${GLSL.match(/float hash\(float n\).*\n/)[0]}`;
  const SHADE_BODY = `Flower f=flower();float size=aAt.w*mix(f.bud,1.,smoothstep(0.,.25,f.open));if(f.gone){gl_Position=vec4(2.,2.,2.,1.);return;}vec3 q=aPart.x<1.5?shape(aPart.x,aPart.y,aPart.z,aPart.w,f):vec3(cos(aPart.w*3.14)*.0019,-.002*aPart.z,sin(aPart.w*3.14)*.0019),p=aAt.xyz+stand(aTouch.y)*q*size;`;
  // A petal on its way down is the one that sat on the blossom, with the curve and at the angle that it had there. `aGo` is how far it has come and which petal it was, `aTurn` how it has turned since, about its
  // middle, and `aHow` how open the blossom is, how far it bows and how bright it is.
  const LOOSE = `${FORM}in vec2 aPetal;in vec4 aGo,aTurn;in vec3 aHow;vec3 turned(vec3 v){return v+2.*cross(aTurn.xyz,cross(aTurn.xyz,v)+aTurn.w*v);}
vec3 loose(vec2 q,out vec3 n){Flower f=Flower(aHow.x,1.,aOut.w,false);mat3 M=stand(aHow.y);float u=min(q.x,.97),w=clamp(q.y,-.96,.96),u1=max(u,.06);vec3 c=petal(aGo.w,.5,0.,f),p=petal(aGo.w,q.x,q.y,f),a=petal(aGo.w,u+.02,w,f)-petal(aGo.w,u-.02,w,f),b=petal(aGo.w,u1,w+.02,f)-petal(aGo.w,u1,w-.02,f);n=cross(b,a);n=turned(M*normalize(n+vec3(0.,1e-9,0.)));return aAt.xyz+M*c*aAt.w+turned(M*(p-c)*aAt.w)+aGo.xyz;}`;

  function make({buds, light, shared, tints}) {
    const trash = [], keep = x => (trash.push(x), x), plain = {glslVersion: THREE.GLSL3, side: THREE.DoubleSide}, many = buds.length, at = new Float32Array(many * 4), out = new Float32Array(many * 4), life = new Float32Array(many * 4), fall = new Float32Array(many * 4);
    buds.forEach((b, i) => { at.set([...b.p, b.size], i * 4); out.set([...b.out, b.seed], i * 4); life.set([b.opens, b.wide, b.small, b.falls[4]], i * 4); fall.set(b.falls.slice(0, 4), i * 4); });
    const attributes = {aAt: new THREE.InstancedBufferAttribute(at, 4), aOut: new THREE.InstancedBufferAttribute(out, 4), aLife: new THREE.InstancedBufferAttribute(life, 4), aFall: new THREE.InstancedBufferAttribute(fall, 4), aTouch: new THREE.InstancedBufferAttribute(new Float32Array(many * 4), 4).setUsage(THREE.DynamicDrawUsage)};
    const geometry = shape => { const g = keep(new THREE.InstancedBufferGeometry()); g.setAttribute('aPart', new THREE.BufferAttribute(shape.v, 4)); for (const [k, a] of Object.entries(attributes)) g.setAttribute(k, a); g.setIndex(new THREE.BufferAttribute(shape.f, 1)); g.instanceCount = many; return g; }, mesh = (g, m) => { const o = new THREE.Mesh(g, m); o.frustumCulled = o.matrixAutoUpdate = false; return o; };
    const uniforms = {...shared, uTint: tints}, look = keep(new THREE.RawShaderMaterial({...plain, vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms})), fine = geometry(FINE), rough = geometry(PLAIN), dark = geometry(DEEP), inky = geometry(INKY);
    const deep = keep(new THREE.RawShaderMaterial({...plain, vertexShader: `${CASTER}${SHAPE}void main(){${SHADE_BODY}gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`, fragmentShader: NONE, uniforms})), max = {blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, depthTest: false, depthWrite: false};
    const flat = keep(new THREE.RawShaderMaterial({...plain, ...max, vertexShader: `${CASTER}${CAST}${SHAPE}void main(){${SHADE_BODY}gl_Position=onWall(p);}`, fragmentShader: INK, uniforms: {...uniforms, uStrong: {value: .74}}}));
    // Petals in the air.
    const AIR = 140, g = keep(new THREE.InstancedBufferGeometry()), shape = []; const f = []; for (let i = 0; i <= 11; i++) for (let j = 0; j <= 6; j++) shape.push(i < 5 ? .56 * i / 4 : .56 + .44 * Math.sin((i - 4) / 7 * Math.PI / 2) ** (2 / 2.2), j / 3 - 1); for (let i = 0; i < 11; i++) for (let j = 0; j < 6; j++) { const q = i * 7 + j; f.push(q, q + 1, q + 7, q + 1, q + 8, q + 7); }
    const own = Object.fromEntries([['aAt', 4], ['aOut', 4], ['aGo', 4], ['aTurn', 4], ['aHow', 3]].map(([k, n]) => [k, new THREE.InstancedBufferAttribute(new Float32Array(AIR * n), n).setUsage(THREE.DynamicDrawUsage)])); g.setAttribute('aPetal', new THREE.BufferAttribute(new Float32Array(shape), 2)); for (const [k, a] of Object.entries(own)) g.setAttribute(k, a); g.setIndex(f);
    const airy = mesh(g, keep(new THREE.RawShaderMaterial({...plain, vertexShader: `${HEAD}uniform float uT;${GLSL.match(/float hash\(float n\).*\n/)[0]}${LOOSE}out vec3 vP,vN;out vec4 vPart;out vec3 vLife;void main(){vec3 n;vec3 p=loose(aPetal,n);vP=p;vN=n;vPart=vec4(0.,aGo.w,aPetal);vLife=vec3(aHow.x,aOut.w,aHow.z);gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`, fragmentShader: FRAGMENT, uniforms})));
    const airDeep = mesh(g, keep(new THREE.RawShaderMaterial({...plain, vertexShader: `${CASTER}${LOOSE}void main(){vec3 n;gl_Position=projectionMatrix*viewMatrix*vec4(loose(aPetal,n),1.);}`, fragmentShader: NONE, uniforms}))), airFlat = mesh(g, keep(new THREE.RawShaderMaterial({...plain, ...max, vertexShader: `${CASTER}${CAST}${LOOSE}void main(){vec3 n;gl_Position=onWall(loose(aPetal,n));}`, fragmentShader: INK, uniforms: {...uniforms, uStrong: {value: .74}}})));
    return {fine: [mesh(fine, look), airy], rough: [mesh(rough, look), airy], solid: [mesh(inky, deep), airDeep], solidFine: [mesh(dark, deep), airDeep], flat: [mesh(inky, flat), airFlat],
      // A note is answered twice: the light on the blossom comes at once, and the stalk bows after it and takes its time.
      touch(list) { const a = attributes.aTouch.array; a.fill(0); for (const {id, age, force} of list) { a[id * 4] = Math.max(a[id * 4], force * Math.exp(-age * 2.4) * Math.min(1, age * 11)); a[id * 4 + 1] += force * .17 * age / .30 * Math.exp(1 - age / .30); } for (let i = 1; i < a.length; i += 4) a[i] = .34 * Math.tanh(a[i] / .34); attributes.aTouch.needsUpdate = true; },
      loose(list) { list.length = Math.min(list.length, AIR); g.instanceCount = list.length; for (const o of [airy, airDeep, airFlat]) o.visible = !!list.length; list.forEach(({id, petal, go, turn, age}, i) => { const b = buds[id], touch = attributes.aTouch.array, stays = Math.exp(-age * 3); own.aAt.array.set([...b.p, b.size], i * 4); own.aOut.array.set([...b.out, b.seed], i * 4); own.aGo.array.set([...go, petal], i * 4); own.aTurn.array.set(turn, i * 4); own.aHow.array.set([b.wide * (1 + .16 * touch[id * 4 + 1] * stays), touch[id * 4 + 1] * stays, touch[id * 4] * stays], i * 3); }); for (const a of Object.values(own)) a.needsUpdate = true; },
      free: () => trash.forEach(x => x.dispose())};
  }
  return {make, LONG};
})();
