/* SPDX-License-Identifier: AGPL-3.0-only */
// Surfaces: concrete, plaster, tiles, sheet metal, asphalt and what the rain leaves. Worked out once at the start into one array of small pictures that repeat, with all their smaller
// copies, so that a tile of five centimetres turns into an even colour far away instead of flickering.
// A layer holds: how light (half is neutral), a mask (the joints of tiles, rust, wet stains), and the slope in two directions.
Tokyo.stuff = (() => {
  const LAYERS = 16;
  const BAKE = SIZE => `precision highp float;precision highp int;in vec2 vUv;out vec4 o;uniform int uLayer;
float h1(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec2 h2(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
// Noise with n cells across the picture, so that it closes on itself.
float N(vec2 u,vec2 n,float s){vec2 p=u*n,i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
#define H(a) h1(mod(i+a,n)+s)
  return mix(mix(H(vec2(0,0)),H(vec2(1,0)),f.x),mix(H(vec2(0,1)),H(vec2(1,1)),f.x),f.y);}
float F(vec2 u,vec2 n,float s){return N(u,n,s)*.5+N(u,n*2.,s+7.)*.25+N(u,n*4.,s+13.)*.14+N(u,n*8.,s+29.)*.11;}
// Stones: distance to the nearest one, to the border, and its number.
vec3 S(vec2 u,vec2 n,float s){vec2 p=u*n,i=floor(p),f=fract(p);float a=9.,b=9.,id=0.;for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){vec2 g=vec2(x,y),c=mod(i+g,n)+s,r=g+h2(c)*.86+.07-f;float d=dot(r,r);if(d<a){b=a;a=d;id=h1(c+3.);}else b=min(b,d);}return vec3(sqrt(a),sqrt(b)-sqrt(a),id);}
// Bricks: x of them across and y rows. Gives the distance to the edge in parts of a row and the number.
vec3 B(vec2 u,vec2 n,float shift,vec2 gap){vec2 p=u*n;float row=floor(p.y);p.x+=mod(row,2.)*shift;vec2 i=floor(p),f=fract(p);i.x=mod(i.x,n.x);vec2 d=min(f,1.-f)-gap;return vec3(min(d.x*n.y/n.x*4.,d.y*2.),h1(i+.5),h1(i+91.));}
float line(float x,float a,float w){return smoothstep(w,0.,abs(x-a));}
// x: height, y: lightness, z: mask
vec3 what(vec2 u){vec3 r=vec3(.5,.5,0.);
  if(uLayer==0){float big=F(u,vec2(3.),1.),mid=F(u,vec2(9.),5.),fine=F(u,vec2(120.),9.),pour=F(u*vec2(1.,1.),vec2(2.,26.),17.);vec3 pit=S(u,vec2(46.),3.);float hole=smoothstep(.16*pit.z*pit.z+.02,.02,pit.x)*step(.55,pit.z);r.y=.5+(big-.5)*.20+(mid-.5)*.16+(pour-.5)*.12+(fine-.5)*.10-hole*.22;r.x=fine*.14+mid*.35-hole*.5;r.z=smoothstep(.52,.75,F(u,vec2(5.),41.));}
  else if(uLayer==1){vec3 c=S(u,vec2(130.),2.);float lump=smoothstep(.75,.1,c.x)*(.4+.6*c.z),big=F(u,vec2(3.),1.);r.x=lump*.55+F(u,vec2(40.),7.)*.2;r.y=.5+(big-.5)*.10+(lump-.4)*.06;r.z=smoothstep(.55,.8,F(u,vec2(4.),31.));}
  else if(uLayer==2){vec3 b=B(u,vec2(16.,32.),0.,vec2(.028,.055));float in_=smoothstep(.0,.10,b.x);r.x=in_*.75+in_*(b.z-.5)*.10;r.y=mix(.43,.5+(b.y-.5)*.20+(F(u,vec2(6.),3.)-.5)*.10,in_);r.z=1.-in_;}
  else if(uLayer==3){vec3 b=B(u,vec2(24.),0.,vec2(.05));float in_=smoothstep(0.,.10,b.x);r.x=in_*.7+in_*(b.z-.5)*.08;r.y=mix(.44,.5+(b.y-.5)*.16+(F(u,vec2(6.),3.)-.5)*.08,in_);r.z=1.-in_;}
  else if(uLayer==4){vec3 b=B(u,vec2(10.,34.),.5,vec2(.020,.075));float in_=smoothstep(0.,.10,b.x),g=F(u,vec2(150.,60.),11.);r.x=in_*(.62+.18*g)+in_*(b.z-.5)*.2;r.y=mix(.40,.5+(b.y-.5)*.42+(g-.5)*.16,in_);r.z=1.-in_;}
  else if(uLayer==5){float x=fract(u.x*12.),k=smoothstep(.10,.22,x)*smoothstep(.62,.50,x);r.x=k;r.y=.5+(k-.5)*.10+(F(u,vec2(30.,3.),3.)-.5)*.10;r.z=smoothstep(.6,.85,F(u,vec2(24.,2.),9.));}
  else if(uLayer==6){float t=F(u*vec2(1.,1.),vec2(5.,7.),2.),sw=F(u+vec2(t*.06),vec2(22.,9.),4.);vec3 c=S(u+vec2(F(u,vec2(12.),8.)-.5)*.10,vec2(4.),6.);float crack=smoothstep(.010,.0,c.y)*step(.45,F(u,vec2(3.),77.));r.x=sw*.45+t*.5-crack*.5;r.y=.5+(t-.5)*.30+(sw-.5)*.14-crack*.25;r.z=smoothstep(.45,.7,F(u,vec2(4.),51.));}
  else if(uLayer==7){vec3 a=S(u,vec2(110.),2.),b=S(u,vec2(190.),5.);float s=max(smoothstep(.55,.15,a.x)*a.z,smoothstep(.55,.1,b.x)*b.z*.7),big=F(u,vec2(4.),3.);r.x=s;r.y=.40+s*.30+(big-.5)*.22;r.z=smoothstep(.5,.75,F(u,vec2(7.),13.));}
  else if(uLayer==8){vec3 a=S(u,vec2(70.),2.);float big=F(u,vec2(3.),3.),st=smoothstep(.42,.60,F(u,vec2(5.),23.));r.x=smoothstep(.6,.1,a.x)*.6*a.z;r.y=.5+(big-.5)*.34+(a.z-.5)*.10-st*.12;r.z=st;}
  else if(uLayer==9){float y=fract(u.y*15.),c=sin(y*3.14159);r.x=sqrt(max(c,0.))*.9;r.y=.5+(F(u,vec2(3.,15.),3.)-.5)*.14-smoothstep(.10,.0,y)*.26;r.z=smoothstep(.55,.85,F(u,vec2(26.,3.),9.));}
  else if(uLayer==10){vec3 a=S(u,vec2(26.),2.),b=S(u,vec2(44.),8.);float A=smoothstep(.75,.0,a.x),C=smoothstep(.75,.0,b.x)*.6;r.x=max(A,C)*1.6;r.y=(A>C?.30+.48*a.z:.24+.40*b.z)*(.45+.55*smoothstep(.0,.22,A>C?a.y:b.y));r.z=smoothstep(.6,.9,F(u,vec2(5.),13.));}
  else if(uLayer==11){float b=floor(u.y*12.),f=fract(u.y*12.),g=F(vec2(u.x,u.y+h1(vec2(b,3.))),vec2(4.,90.),b);r.x=g*.4+smoothstep(0.,.06,f)*smoothstep(1.,.94,f)*.6;r.y=.32+g*.36+(h1(vec2(b,1.))-.5)*.14-.3*(1.-smoothstep(0.,.05,f)*smoothstep(1.,.95,f));r.z=0.;}
  else if(uLayer==12){float a=F(u,vec2(7.),3.),b=F(u,vec2(38.),5.),spot=smoothstep(.60,.72,a*.6+b*.4);r.x=b*.25+spot*F(u,vec2(120.),9.)*.7;r.y=.5+(a-.5)*.18+(b-.5)*.10-spot*.10;r.z=spot;}
  else if(uLayer==13){float a=N(u,vec2(3.,420.),3.)*.5+N(u,vec2(9.,900.),5.)*.5;r.x=a*.12;r.y=.5+(a-.5)*.20+(F(u,vec2(3.),9.)-.5)*.06;}
  // What the rain washes down: long threads, wide veils, and where they start.
  else if(uLayer==14){float a=N(u,vec2(90.,2.),3.)*.6+N(u,vec2(210.,3.),5.)*.4,b=F(u,vec2(14.,1.),8.),c=F(u,vec2(5.,3.),9.);r.y=smoothstep(.35,.85,a*.6+b*.5);r.z=smoothstep(.40,.72,c*.6+b*.4);r.x=.5;}
  else{vec3 b=B(u,vec2(10.,20.),.5,vec2(.012,.024));float in_=smoothstep(0.,.05,b.x),g=F(u,vec2(140.),11.);r.x=in_*.5+g*.2;r.y=mix(.38,.5+(b.y-.5)*.09+(g-.5)*.18,in_);r.z=1.-in_;}
  return r;}
void main(){float e=1./${SIZE}.;vec3 c=what(vUv);float x=what(vUv+vec2(e,0.)).x-what(vUv-vec2(e,0.)).x,y=what(vUv+vec2(0.,e)).x-what(vUv-vec2(0.,e)).x;o=vec4(c.y,c.z,clamp(vec2(-x,-y)*.9,-1.,1.)*.5+.5);}`;
  function bake(renderer, SIZE = 1024) {
    const target = new THREE.WebGLArrayRenderTarget(SIZE, SIZE, LAYERS, {depthBuffer: false}), t = target.texture; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8; t.generateMipmaps = false;
    const pass = Tokyo.pass(renderer), m = pass.material(BAKE(SIZE), {uLayer: {value: 0}});
    for (let i = 0; i < LAYERS; i++) { m.uniforms.uLayer.value = i; if (i === LAYERS - 1) t.generateMipmaps = true; pass.draw(m, target, i); }
    renderer.setRenderTarget(null); m.dispose(); return {texture: t, bytes: SIZE * SIZE * 4 * LAYERS * 4 / 3, free: () => target.dispose()};
  }
  // How each layer is to be used: how many metres one repeat has, so that a tile has its true size.
  const METRES = {cast: [0, 3.6], spray: [1, 2.0], mosaic: [2, 1.6], square: [3, 1.2], brick: [4, 2.3], rib: [5, 1.2], mortar: [6, 3.2], shutter: [9, 1.2], wood: [11, 1.8], metal: [12, 2.4], brushed: [13, 1.6]};
  return {bake, METRES};
})();
