/* SPDX-License-Identifier: AGPL-3.0-only */
// Facades. A wall is one rectangle, and its windows, reveals, frames, blinds and rooms are worked out for every pixel from a page of the style book. So five thousand windows cost no
// geometry, and every edge can be measured against the size of a pixel before it is drawn: that is why no grid flickers when the camera moves. What stands out of a wall (ledges, air
// conditioners, pipes, signs) is modelled in roof.js, street.js and signs.js.
Tokyo.facade = (() => {
  // A page of the book. Measures in metres. A bay is one step of the grid to the side and a floor one step up; `win` and `nook` are given inside that step.
  const PLAIN = {
    floor: 3.4, bay: 3, margin: .3,
    nook: null,                 // [left, bottom, right, top, depth, how far down it goes behind a parapet]: a deep opening between columns and slabs, or a balcony.
    win: [.6, .9, .6, .5, .13], // [from the left, from the floor, from the right, from the ceiling, depth]. null leaves the wall blank.
    kind: 'fixed', panes: 2, transom: 0, frame: .045, frameC: '#b4b8ba', shine: .13, glass: '#1a2224', chance: 1, vary: 0, spandrel: 0,
    wall: 'spray', relief: 1, wallB: null, band: null, joints: null, cones: 0, sill: 1,
    streak: .5, grime: .5, patch: 0, blind: .45, curtain: .1, room: [3, 6], still: 0, warm: [.1, .6], bright: 1, bars: 0, // warm: the colour of its lamps, 0 for a bulb and 1 for a white tube, somewhere between the two for every room.
    // bars: before a balcony, 1 for upright bars of steel, 2 for panels of glass
  };
  const KINDS = ['none', 'fixed', 'slide', 'wall', 'slats', 'shutter', 'shop', 'blocks', 'louvre'];
  const BOOK = {
    // Offices of the sixties: bands of painted plaster and one long window on every floor.
    ribbon: {floor: 3.3, bay: 1.25, margin: .12, win: [0, 1.02, 0, .62, .14], kind: 'fixed', panes: 1, frame: .05, wall: 'spray', blind: .55, curtain: .04, streak: .8, grime: .6, room: [5, 7], joints: [5, 0, .012]},
    // Beige or brown tile of the eighties, with sliding windows one by one.
    tile: {floor: 3.2, bay: 2.9, margin: .5, win: [.55, .95, .55, .55, .16], kind: 'slide', panes: 2, wall: 'mosaic', blind: .35, curtain: .35, streak: .65, grime: .35, joints: [0, 3.2, .022]},
    brick: {floor: 3.2, bay: 3.4, margin: .7, win: [.75, .9, .75, .6, .20], kind: 'slide', panes: 2, wall: 'brick', frameC: '#4a4642', blind: .3, curtain: .4, streak: .4, grime: .3},
    // A skin of glass with a panel before every slab.
    curtain: {floor: 3.9, bay: 1.35, margin: .06, win: [0, 0, 0, 0, .05], kind: 'wall', panes: 1, spandrel: 1.05, frame: .055, frameC: '#9aa0a4', shine: .27, glass: '#16252c', wall: 'brushed', wallB: '#2d3f48', blind: .30, curtain: 0, streak: .15, grime: .25, sill: 0, room: [6, 8]},
    curtainPale: {floor: 3.7, bay: 1.5, margin: .06, win: [0, 0, 0, 0, .06], kind: 'wall', panes: 1, spandrel: 1.35, frame: .06, frameC: '#c9cdce', shine: .19, glass: '#1c292c', wall: 'brushed', wallB: '#aab4b5', blind: .5, curtain: 0, streak: .3, grime: .3, sill: 0, room: [6, 8]},
    // Flats: a deep balcony on every floor, with the sliding doors behind the parapet.
    flats: {floor: 2.95, bay: 5.6, margin: .16, nook: [.09, 1.22, .09, .24, 1.35, .06], win: [.5, .12, .7, .78, .10], kind: 'slide', panes: 4, frame: .045, wall: 'mosaic', blind: 0, curtain: .85, streak: .8, grime: .4, sill: 0, room: [1, 5]},
    flatsBars: {floor: 2.95, bay: 4.4, margin: .16, nook: [.09, .30, .09, .24, 1.35, .06], win: [.4, .12, .5, .72, .10], kind: 'slide', panes: 2, frame: .045, frameC: '#6a5a4c', wall: 'spray', blind: 0, curtain: .85, streak: .8, grime: .4, sill: 0, room: [1, 5], bars: 1},
    flatsGlass: {floor: 3.0, bay: 5.2, margin: .16, nook: [.10, .22, .10, .22, 1.4, .06], win: [.4, .12, .5, .72, .10], kind: 'slide', panes: 4, frame: .045, frameC: '#3d3f41', wall: 'mosaic', blind: 0, curtain: .8, streak: .5, grime: .3, sill: 0, room: [1, 5], bars: 2},
    // One room to a floor and as narrow as a pencil. Cast concrete with the holes of its shuttering.
    pencil: {floor: 3.25, bay: 3.6, margin: .42, win: [.0, .82, .0, .5, .17], kind: 'fixed', panes: 3, transom: 0, wall: 'cast', wallB: null, joints: [1.8, .9, .014], cones: 1, frameC: '#5b5e60', blind: .45, curtain: .1, streak: .75, grime: .55, room: [1, 7]},
    // Columns and slabs form a deep grid, and the glass lies far behind it.
    grid: {floor: 3.6, bay: 3.0, margin: .1, nook: [.36, .78, .36, .30, .55, .78], win: [.36, .78, .36, .30, .08], kind: 'fixed', panes: 2, wall: 'cast', frameC: '#3c4042', blind: .5, curtain: 0, streak: .6, grime: .5, sill: 0, room: [2, 7]},
    // Aluminium panels with narrow upright windows.
    metal: {floor: 3.5, bay: 2.4, margin: .0, win: [.78, .55, .78, .45, .09], kind: 'fixed', panes: 1, transom: 1.9, wall: 'brushed', joints: [1.2, 1.75, .018], frameC: '#85898b', blind: .4, curtain: 0, streak: .5, grime: .4, sill: 0},
    // The landings of a stairwell, and a strip of glass blocks.
    stair: {floor: 3.2, bay: 2.6, margin: .3, win: [.7, 1.5, .7, .5, .14], kind: 'slats', panes: 1, wall: 'spray', streak: .9, grime: .6, blind: 0, curtain: 0, room: [1, 3], still: 1},
    blocks: {floor: 3.2, bay: 2.4, margin: .3, win: [.55, .12, .55, .12, .06], kind: 'blocks', panes: 1, wall: 'spray', streak: .6, grime: .4, blind: 0, curtain: 0, sill: 0, still: 1},
    // Side walls: nearly blind, in light concrete panels, with a few small windows where a bath or a stair is.
    side: {floor: 3.2, bay: 2.6, margin: .6, win: [.8, 1.25, .8, .85, .12], kind: 'slats', panes: 1, chance: .34, vary: .5, wall: 'spray', joints: [.6, 3.2, .012], streak: 1, grime: .9, patch: .5, blind: .1, curtain: .3, still: 1},
    sideCast: {floor: 3.25, bay: 3.2, margin: .5, win: [1.0, 1.2, 1.0, .8, .12], kind: 'slide', panes: 2, chance: .3, vary: .4, wall: 'cast', joints: [1.8, .9, .014], cones: 1, streak: 1, grime: .8, patch: .3, blind: .1, curtain: .4, still: 1},
    sideMortar: {floor: 2.9, bay: 2.4, margin: .4, win: [.6, 1.0, .6, .7, .10], kind: 'slide', panes: 2, chance: .4, vary: .4, wall: 'mortar', streak: 1, grime: 1, patch: .8, blind: .1, curtain: .5},
    // The old shop: plaster on a wooden frame, wooden windows upstairs.
    shop: {floor: 2.9, bay: 1.8, margin: .35, win: [.10, .95, .10, .55, .11], kind: 'slide', panes: 2, transom: 1.05, frame: .05, frameC: '#5c4a3a', wall: 'mortar', blind: .1, curtain: .6, streak: .9, grime: .8, patch: .5, sill: 1},
    // Ground floors.
    front: {floor: 3.4, bay: 2.6, margin: .25, win: [.05, .06, .05, .62, .18], kind: 'shop', panes: 3, transom: 2.25, frame: .05, frameC: '#4c4f51', wall: 'square', blind: 0, curtain: 0, streak: .3, grime: .8, sill: 0, room: [3, 5]},
    shutters: {floor: 3.2, bay: 3.2, margin: .2, win: [.12, .0, .12, .55, .16], kind: 'shutter', panes: 1, wall: 'mortar', streak: .5, grime: 1, sill: 0, still: 1},
    under: {floor: 4.6, bay: 5, margin: .1, win: [.2, .0, .2, .7, .5], kind: 'shutter', panes: 1, wall: 'cast', streak: 1, grime: 1, sill: 0, still: 1},
    // The rim of a roof, in the skin of the wall under it.
    ...Object.fromEntries(['cast', 'spray', 'mosaic', 'square', 'brick', 'rib', 'mortar', 'metal', 'brushed'].map(wall => [`rim-${wall}`, {floor: 1, win: null, bay: 4, margin: 0, wall, streak: 1, grime: .3, joints: wall === 'cast' ? [1.8, .9, .014] : null}])),
    blank: {floor: 3.3, win: null, bay: 3, wall: 'spray', joints: [.6, 3.3, .012], streak: 1, grime: .8, patch: .7},
    // Towers. Their rhythm is all one sees of them.
    towerGrid: {floor: 4.0, bay: 3.2, margin: .8, nook: [.42, .95, .42, .40, .9, .95], win: [.42, .95, .42, .40, .06], kind: 'fixed', panes: 1, frame: .06, frameC: '#2b2b2b', wall: 'cast', blind: .4, curtain: 0, streak: .15, grime: .2, sill: 0, room: [3, 9]},
    towerRibbon: {floor: 4.0, bay: 3.2, margin: 0, win: [0, 1.5, 0, .55, .25], kind: 'fixed', panes: 2, frame: .06, wall: 'metal', blind: .55, curtain: 0, streak: .12, grime: .2, sill: 0, room: [3, 9]},
    towerDark: {floor: 4.1, bay: 1.6, margin: .5, win: [0, 0, 0, 0, .1], kind: 'wall', panes: 1, spandrel: 1.5, frame: .10, frameC: '#30363a', shine: .26, glass: '#0b1216', wall: 'brushed', wallB: '#151b1f', blind: .22, curtain: 0, streak: .05, grime: .1, sill: 0, room: [6, 10]},
    towerRibs: {floor: 3.9, bay: 1.5, margin: .4, nook: [.30, 0, .30, 0, .55, 0], win: [.30, 1.1, .30, .1, .06], kind: 'fixed', panes: 1, frame: .05, frameC: '#3a3e41', wall: 'cast', wallB: '#54595c', blind: .4, curtain: 0, streak: .1, grime: .2, sill: 0, room: [6, 9]},
    towerFlats: {floor: 3.1, bay: 6.2, margin: .5, nook: [.55, 1.15, .55, .35, 1.7, .05], win: [.6, .1, .6, .6, .1], kind: 'slide', panes: 4, frame: .06, wall: 'spray', blind: 0, curtain: .8, streak: .3, grime: .2, sill: 0, room: [1, 6]},
  };
  // What lamps people have. Offices have tubes, flats have bulbs behind curtains, and a stairwell has the coldest light of all.
  const LAMPS = {ribbon: [[.34, .70], 1.0], tile: [[.05, .55], .95], brick: [[.0, .40], .9], curtain: [[.28, .62], 1.05], curtainPale: [[.45, .95], 1.05], flats: [[.0, .45], .9], flatsBars: [[.0, .45], .9], flatsGlass: [[.05, .55], .95], pencil: [[.15, .85], 1], grid: [[.20, .62], .9], metal: [[.30, .80], .95], stair: [[.62, .92], 1.15], blocks: [[.45, .75], 1.1], side: [[.1, .9], .8], sideCast: [[.1, .9], .8], sideMortar: [[.0, .5], .8], shop: [[.0, .28], .9], front: [[.10, .55], 1.25], towerGrid: [[.4, .8], 1], towerRibbon: [[.5, .95], 1], towerDark: [[.35, .75], 1], towerRibs: [[.4, .9], 1], towerFlats: [[.05, .45], .9]};
  for (const [name, [warm, bright]] of Object.entries(LAMPS)) Object.assign(BOOK[name], {warm, bright});
  const pages = Object.keys(BOOK), WIDE = 13;
  function book() {
    const data = new Float32Array(WIDE * 4 * pages.length);
    pages.forEach((name, row) => { const s = {...PLAIN, ...BOOK[name]}, M = Tokyo.stuff.METRES, w = s.win ?? [0, 0, 0, 0, .1], n = s.nook ?? [0, 0, 0, 0, 0, 0], [layer, metres] = M[s.wall], band = s.band ?? [0, 0];
      data.set([...n.slice(0, 4), ...w.slice(0, 4), n[4], w[4], n[5], s.win ? KINDS.indexOf(s.kind) : 0, ...Tokyo.rgb(s.frameC), s.frame, ...Tokyo.rgb(s.glass), s.shine, s.panes, s.transom, s.spandrel, s.sill, layer, metres, s.relief, s.cones, s.joints?.[0] ?? 0, s.joints?.[1] ?? 0, s.joints?.[2] ?? .01, s.patch, s.streak, s.grime, s.chance, s.vary, s.blind, s.curtain, s.still, s.wallB ? 1 : 0, s.room[0], s.room[1], band[0], band[1], ...(s.wallB ? Tokyo.rgb(s.wallB) : [1, 1, 1]), s.bars, ...s.warm, s.bright, 0], row * WIDE * 4); });
    const t = new THREE.DataTexture(data, WIDE, pages.length, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t;
  }

  const PLACE = `in vec2 position;in vec4 aO,aS,aB,aC,aT,aU;
// x, y: where on the wall. Floors come one after the other, each rises quickly out of the one below.
float risen(float H,float floor_,float born,float step_){float a=(uT-born)/max(step_,1e-3);if(a<=0.)return 0.;float n=floor(a);return min(H,floor_*(n+ease(a-n,1.)));}
// A wall with aU.w comes down from its lintel instead, as a shutter does.
vec3 place(out vec2 p,out float top){top=risen(aS.y,aC.y,aB.x,aB.y);vec3 T=vec3(cos(aO.w),0.,-sin(aO.w)),N=vec3(sin(aO.w),0.,cos(aO.w));if(aC.z>.5){p=position*vec2(aS.x,aC.w);return aO.xyz+T*p.x-N*p.y+vec3(0.,top,0.);}p=position*vec2(aS.x,top);if(aU.w>.5&&top>0.){float a=clamp((uT-aB.x)/aB.y,0.,1.),low=aS.y*(1.-a*a*(3.-2.*a));top=aS.y;p.y=mix(low,aS.y,position.y);}return aO.xyz+T*p.x+vec3(0.,p.y,0.);}
`;
  const VERTEX = `${Tokyo.HEAD}${PLACE}out vec2 vP;out vec3 vW;flat out vec4 vS,vB,vC;flat out vec3 vT,vU;flat out float vTurn;flat out float vYoung,vOpens;
#ifdef NIGHT
flat out float vRoom;
#endif
void main(){float top;
#ifdef NIGHT
vRoom=step(1.5,aU.w);
#endif
vOpens=aT.w;vYoung=aB.y>.001&&aS.y>aC.y*1.6&&uT<aB.x+aB.y*(aS.y/aC.y+4.2)?1.:0.;vW=place(vP,top);vS=aS;vB=aB;vC=aC;vT=aT.rgb;vU=aU.rgb;vTurn=aO.w;gl_Position=top<=0.?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(vW,1.);}`;
  const CAST = `${Tokyo.HEAD}${PLACE}void main(){float top;vec2 p;vec3 w=place(p,top);gl_Position=top<=0.?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(w,1.);}`;

  // ---- The window of a room that is modelled, see rooms.js. The room lies in a picture that was taken through the same camera, so a pixel of the glass finds what is behind it at its own place.
  const WINDOW = `#ifdef NIGHT
flat in float vRoom;uniform sampler2D uInside;uniform vec4 uWindow;uniform vec2 uView;
vec3 indoors(vec2 u){vec3 c=textureLod(uInside,clamp(u,.001,.999),0.).rgb;return c/max(1.-c,.004);}
#ifndef MIRROR
// The far side of the avenue, as the glass shows it: a row of shops with cold tubes under the ceiling. It moves against the room when somebody walks past, and that is what says that there is glass.
vec3 opposite(vec3 P,vec3 r,float px){
  // From far away, and in the dark panes over a ceiling, a tube in the glass would be a loose dash that belongs to nothing.
  float near=smoothstep(.0125,.0055,px)*smoothstep(3.6,3.1,P.y);
  vec3 h=P+r*(21./max(r.z,.05));vec2 s=vec2(h.x/3.1,h.y);float n=floor(s.x),x=(fract(s.x)-.5)*3.1,k=hash(n*1.7+5.),open_=step(.34,k);
  // Soft, and one to a shop: two sharp ones over each other look like a sign that somebody has stuck on the pane.
  float tube=smoothstep(1.15,.55,abs(x))*(smoothstep(.13,.0,abs(s.y-3.12))),front=smoothstep(1.5,.8,abs(x))*smoothstep(.3,1.6,s.y)*smoothstep(3.9,3.,s.y);
  float road=exp(-max(.35-s.y,0.)*3.)*smoothstep(.9,.1,s.y);return uWindow.rgb*open_*(tube*2.2*near+front*(.10+.16*k)+road*.05);}
// Rain has left drops on the pane. Each is a small lens that shows the room upside down. Low on the glass, where it is coldest, breath has settled, and what ran down has wiped it away again.
vec3 glazed(vec2 p,vec2 u,float px,vec3 cold){
  vec2 m=1./(px*uView);vec3 c;float near=smoothstep(.0095,.0050,px),column=floor(p.x/.21),q=hash(column*3.1+1.),way=(fract(p.x/.21)-.5)*.21-(q-.5)*.12-.010*sin(p.y*9.+q*40.)-.006*sin(p.y*23.+q*9.),run=smoothstep(.0085,.003,abs(way))*step(.66,q)*smoothstep(3.4*q,3.4*q-.5,p.y)*near;
  float fog=smoothstep(1.35,.15,p.y+.65*noise(p*vec2(1.7,2.3)))*.7+.22*smoothstep(.55,.9,noise(p*vec2(1.1,.7)+7.));fog*=1.-run;
  if(fog>.02){vec3 s=vec3(0.);for(int i=0;i<8;i++){float a=float(i)*2.39996,r=sqrt((float(i)+.5)/8.)*.030*fog;s+=indoors(u+vec2(cos(a),sin(a))*r*m);}c=mix(indoors(u),s*.125,min(fog*3.,1.));c=mix(c,vec3(dot(c,vec3(.33)))*.25+c*.70+cold*.22,fog*.40);}else c=indoors(u);
  if(run>0.)c=mix(c,indoors(u-vec2(way*9.,.05)*m)*1.05+cold*.4,run*.7);
  if(near>0.){const float size=.088;vec2 g=p/size,i=floor(g);vec4 h=hash4(i);float r=mix(.085,.17,h.y*h.y);vec2 d=(fract(g)-.5-(h.zw-.5)*.5)/r;d.y*=.86;float l=dot(d,d);if(h.x<.36&&l<1.){vec3 s=indoors(u-d*size*r*7.*m)*mix(1.05,.45,smoothstep(.4,1.,l))+cold*(.10+1.2*smoothstep(.35,.05,length(d-vec2(-.3,.5))));c=mix(c,s,near*smoothstep(1.,.45,l)*.8);}}
  return c;}
#endif
#endif
`;
  const FRAGMENT = `${Tokyo.HEAD}${Tokyo.SHADE}
in vec2 vP;in vec3 vW;flat in vec4 vS,vB,vC;flat in vec3 vT,vU;flat in float vTurn;flat in float vYoung,vOpens;out vec4 o;uniform sampler2D uBook;
${WINDOW}
#define ROOMS min(uRich,1.)
#ifdef NIGHT
// Into a room without a lamp nobody can see at night, so nobody has to look.
#ifdef MIRROR
#define LIVED on>.004&&kind>5.5
#else
#define LIVED on>.004
#endif
#else
#define LIVED true
#endif
// The colour of a lamp as a film for evening light sees it.
#ifdef NIGHT
// Those who are still awake have bulbs, or tubes that have grown old.
#define WARMTH(t) (t)*.62
#define ROOM_LIGHT (kind>5.5&&kind<6.5?1.:.42+.5*rr.w)
#else
#define WARMTH(t) t
#define ROOM_LIGHT 1.
#endif
vec3 heat(float t){return t<.5?mix(vec3(1.,.60,.27),vec3(1.,.80,.55),t*2.):mix(vec3(1.,.80,.55),vec3(.84,.95,1.08),t*2.-1.);}
// How much of a pixel w wide lies between a and b.
float cov(float x,float a,float b,float w){return clamp((min(b,x+w*.5)-max(a,x-w*.5))/w,0.,1.);}
float box(vec2 p,vec4 r,vec2 w){return cov(p.x,r.x,r.z,w.x)*cov(p.y,r.y,r.w,w.y);}
// How much of a pixel is covered by stripes that fill the first k of every step of 1.
float stripes(float x,float k,float w){float a=x-w*.5,b=x+w*.5;return clamp((k*floor(b)+min(fract(b),k)-k*floor(a)-min(fract(a),k))/w,0.,1.);}
// How much of the sky is left at the bottom of a hole d deep.
float nook(vec2 p,vec4 r,float d){vec4 a=max(vec4(p-r.xy,r.zw-p),0.);a=.5+.5*a/sqrt(a*a+d*d+1e-5);return clamp((a.x*a.z)*(.35*a.y+.65*a.w)*(1.+.35*d),0.,1.);}
struct Skin{vec3 c;vec3 n;};
Skin skin(vec2 p,vec3 tint,vec4 G){vec4 s=stuff(vec3(p/G.y+vS.w*vec2(7.31,3.77),G.x));float grout=G.x>1.5&&G.x<4.5?s.g:0.;vec3 c=tint*(s.r*2.);c=mix(c,vec3(dot(c,vec3(.33)))*.92+.02,grout*.75);return Skin(c,normalize(vec3((s.ba*2.-1.)*G.z*.55,1.)));}
void main(){
  int row=int(vS.z);
#define PAGE(i) texelFetch(uBook,ivec2(i,row),0)
  vec4 A=PAGE(0),B=PAGE(1),C=PAGE(2),D=PAGE(3),E=PAGE(4),F=PAGE(5),G=PAGE(6),I=PAGE(7),J=PAGE(8),K=PAGE(9),L=PAGE(10),M=PAGE(11),O=PAGE(12);
  vec3 N=vec3(sin(vTurn),0.,cos(vTurn)),T=vec3(cos(vTurn),0.,-sin(vTurn)),U=vec3(0.,1.,0.),V=normalize(cameraPosition-vW);
  vec2 p=vP,w=max(vec2(length(vec2(dFdx(p.x),dFdy(p.x))),length(vec2(dFdx(p.y),dFdy(p.y)))),vec2(2e-4));float wm=max(w.x,w.y);
  if(vC.z>.5){// The lid. What stands on it is modelled.
    vec4 s=stuff(vec3(p/3.1+vS.w*3.7,8.)),s2=stuff(vec3(p/11.+vS.w,8.));vec3 c=vU*(s.r*1.1+s2.r*.9);c=mix(c,c*vec3(.55,.53,.50),s2.g*.6+s.g*.2);vec3 n=normalize(vec3((s.b*2.-1.)*.5,1.,(s.a*2.-1.)*.5));o=vec4(film(air(light(vW,n,V,c,.9,0.,1.,sunAt(vW,U),openAt(vW,U)),vW)),over(vW));return;}
  // The look and the sun in the frame of the wall, and how far each of them moves to the side for every metre into it.
  vec3 e=vec3(dot(V,T),V.y,max(dot(V,N),.04)),l=vec3(dot(uSun,T),uSun.y,dot(uSun,N));vec2 k=e.xy/e.z,s=l.xy/max(l.z,.03);
  float seed=vS.w*61.7,hf=vC.y,nb=vB.w,bw=(vS.x-2.*vC.x)/nb,cx=clamp(floor((p.x-vC.x)/bw),0.,nb-1.),fy=floor(p.y/hf);vec2 id=vec2(cx,fy),q=vec2(p.x-vC.x-cx*bw,p.y-fy*hf);
  float d1=C.x,d2=C.y,kind=C.w;vec4 col=hash4(vec2(cx*3.1+seed,vTurn*5.+7.));if(col.x>J.z)kind=0.;bool deep=d1>.001;
  vec4 R1=vec4(A.x,A.y,bw-A.z,hf-A.w),R1v=vec4(A.x,C.z,bw-A.z,hf-A.w),R2=vec4(B.x,B.y,bw-B.z,hf-B.w);if(J.w>0.){float m=(R2.x+R2.z)*.5,h=(R2.z-R2.x)*.5*(1.-J.w*col.y);R2.xz=vec2(m-h,m+h);R2.y+=J.w*.6*col.z*step(.5,col.w);}
  // ---- What the pixel looks at: the wall in front, the cheek or the back of a deep opening, and there perhaps a window.
  float in1=deep?box(q,R1,w):1.;vec2 q1=q-k*d1;float see1=deep?box(q1,R1v,w):1.;bool back=deep&&in1*see1>.5;float in2=kind<.5?0.:box(q1,R2,w)*(deep?in1*see1:1.);vec2 g=q1-k*d2;float see2=box(g,R2,w);
  // How far this floor has come, bay by bay. Before its panels are there one looks through the frame, past the columns of the other side, into the mist.
  float glassy=1.;if(vYoung>.5){float age=(uT-vB.x)/vB.y-fy-hash(vec2(cx*1.7+seed,fy*3.1))*.9,shut=clamp((age-1.35)/.45,0.,1.);glassy=clamp((age-2.5)/.35,0.,1.);
    if(q.y>shut*hf||age<1.35){vec3 L=vec3(dot(uSun,T),uSun.y,dot(uSun,N));float every=max(1.,floor(3.4/bw+.5))*bw,x=p.x-vC.x,cw=.24,col=cov(mod(x+every*.5,every)-every*.5,-cw,cw,w.x),slab=max(cov(q.y,0.,.20,w.y),cov(q.y,hf-.18,hf,w.y)),front=max(col,slab);
      vec3 con=vec3(.46,.45,.43)*(.86+.28*noise(p*vec2(.9,1.7)+seed)),lit=light(vW,N,V,con,.9,0.,1.,L.z>0.?sunAt(vW,N):0.,openAt(vW,N));
      // Inside: the ceiling or the floor, or the far side with its own columns.
      vec2 dd=-k;float D=11.,ty=dd.y>0.?(hf-.2-q.y)/max(dd.y,1e-4):(q.y-.2)/max(-dd.y,1e-4),t=min(D,ty);vec2 h=vec2(x,q.y)+dd*t;vec3 amb=uFill*.62+uHor*.18+uBounce*.5,in_;
      if(t<D)in_=con*amb*(dd.y>0.?.34:.72)*mix(1.,.55,t/D);else{float c2=cov(mod(h.x+every*.5,every)-every*.5,-cw,cw,w.x*1.6),far=max(c2,max(step(h.y,.24),step(hf-.36,h.y)));in_=mix(mix(sky(normalize(vec3(-V.x,.035,-V.z)))*.82,con*amb*.42,far),con*amb*.5,step(.5,hash(vec2(floor(h.x/every),fy)+seed*2.))*.55);}
      float mid=0.;{vec2 h2=vec2(x,q.y)+dd*min(D*.5,ty);mid=cov(mod(h2.x+every*.5,every)-every*.5,-cw,cw,w.x*1.3)*step(D*.5,ty);}in_=mix(in_,con*amb*.6,mid);
      // Props under the slab that is still wet, and the rail along its edge.
      float prop=age<1.?stripes(x/1.15,.055,w.x/1.15):0.,rail_=cov(q.y,1.16,1.21,w.y)+cov(q.y,.72,.76,w.y);in_=mix(in_,vec3(.30,.24,.16)*amb*1.3,clamp(prop*.8+rail_*.8,0.,1.));o=vec4(film(air(mix(in_,lit,front),vW)),over(vW));return;}}
  // The sun reaches the bottom of a hole only through its opening, so it is asked for where its ray crosses the wall.
  float off=back?d1:0.;vec3 at=vW+T*((s.x-k.x)*off)+U*((s.y-k.y)*off);float sun=l.z>0.?sunAt(at,N):0.;vec4 see=openAt(vW,N);
  float s1=back?box(q1+s*d1,R1,w+.012+d1*.012):1.,ao1=back?nook(q1,R1,d1):1.;
  // ---- The wall.
  float big=noise(p*vec2(.21,.13)+seed)*.6+noise(p*vec2(.6,.33)+seed*1.7)*.4,mood=.90+.22*big;if(I.w>0.){vec2 m=floor(p/vec2(2.6,1.7)+hash(floor(p.y/1.7)+seed));float h=hash(m+seed);mood*=1.+(h>.86?.13:h<.10?-.10:0.)*I.w;}
  // Rain runs from the ends of a sill, from under a ledge and from the edge of the roof. The street makes the foot dark.
  vec4 rain=stuff(vec3(p.x/6.3+seed,p.y/8.+hash(cx+seed),14.)),rain2=stuff(vec3(p.x/2.7+seed*2.,p.y/21.,14.));float run=0.;
  if(kind>.5&&F.w>.5){float below=R2.y-q1.y;if(below>0.){float ends=max(smoothstep(.30,.0,abs(q1.x-R2.x-.03)),smoothstep(.30,.0,abs(q1.x-R2.z+.03))),over=step(R2.x-.12,q1.x)*step(q1.x,R2.z+.12);run=exp(-below*1.6)*(ends*.9+over*.28);}}
  run+=exp(-(vS.y-p.y)*.75)*.85+exp(-(hf-q.y)*2.4)*.20;run=J.x*(run*(.30+1.5*rain.g)+.42*rain2.g*rain.b+.10*rain.g);float foot=J.y*(exp(-p.y*.9)*.45*step(vW.y,6.)+.20*rain.b*rain2.b);
  #define WEATHER(c) c*=mood;c=mix(c,c*vec3(.36,.34,.31),clamp(run*.85,0.,.85));c=mix(c,c*vec3(.55,.53,.49),clamp(foot,0.,.7));
  // Joints between panels, and the round holes that the shuttering leaves in concrete.
  float joint=1.;if(I.x>0.||I.y>0.){float a=I.x>0.?stripes((p.x-vC.x)/I.x+I.z*.5/I.x,I.z/I.x,w.x/I.x):0.,b=I.y>0.?stripes(p.y/I.y+I.z*.5/I.y,I.z/I.y,w.y/I.y):0.,lip=I.y>0.?stripes((p.y+I.z)/I.y+I.z*.5/I.y,I.z/I.y,w.y/I.y):0.;joint=(1.-.50*max(a,b))*(1.+.10*lip);}
  if(G.w>.5&&wm<.05){vec2 h=mod(p-vec2(vC.x,0.),vec2(.6,.45))-vec2(.3,.225);joint*=1.-.45*smoothstep(.016+wm,.016-wm*.5,length(h))*smoothstep(.12,.02,wm);}
  float rough=G.x>1.5&&G.x<4.5?.30:G.x>11.5?.42:.78,metal=G.x>11.5?.35:0.;vec3 out_;
  {vec3 tint=back?(K.w>.5?M.rgb:vU):L.w>L.z&&q.y>L.z&&q.y<L.w?vU:vT;Skin W=skin(back?p-k*d1:p,tint,G);vec3 c=W.c;WEATHER(c)c*=back?1.:joint;vec3 n=W.n;
    if(F.w>.5&&kind>.5&&!(back&&d1>.8)){// The sill: a strip of metal that throws the rain off, bright on top and with its shadow under it.
      vec4 r=vec4(R2.x-.05,R2.y-.05,R2.z+.05,R2.y);float a=box(q1,r,w),u=box(q1,r-vec4(-.02,.07,-.02,.05),w);c=mix(c,D.rgb,a);n=normalize(mix(n,vec3(0.,.6,1.),a));c*=1.-.60*u*sun*step(.01,l.z);}
    out_=light(vW,normalize(T*n.x+U*n.y+N*n.z),V,c,rough,metal,ao1,sun*s1,see);}
  if(deep&&in1>0.){// Which of the four cheeks the look falls on, and how deep in.
    vec2 t=vec2((k.x>0.?q.x-R1v.x:R1v.z-q.x)/max(abs(k.x),1e-3),(k.y>0.?q.y-R1v.y:R1v.w-q.y)/max(abs(k.y),1e-3));bool side=t.x<t.y;float z=clamp(min(t.x,t.y),0.,d1);vec2 h=q-k*z;vec3 m=side?T*(k.x<0.?-1.:1.):U*(k.y<0.?-1.:1.);
    float ls=dot(m,uSun)>0.?box(h+s*z,R1,w+.015)*sun:0.;vec3 c=skin(side?vec2(z,p.y):vec2(p.x,z),vT,G).c*.96*mood;vec3 cheek=light(vW,m,V,c,.8,0.,nook(h,R1,z)*.85,ls,see);
    vec3 inside=back?out_:cheek;inside=mix(cheek,inside,see1);
    if(back&&in1<.999){Skin W=skin(p,vT,G);c=W.c*joint;WEATHER(c)out_=light(vW,normalize(T*W.n.x+U*W.n.y+N*W.n.z),V,c,rough,metal,1.,l.z>0.?sunAt(vW,N):0.,see);}
    out_=mix(out_,inside,in1);}
  // ---- The window.
  if(in2>0.){
    vec2 z=g-R2.xy,S=R2.zw-R2.xy;float s2=box(g+s*d2,R2,w+.008+d2*.012)*(deep?box(g+s*(d1+d2),R1,w+.012+d1*.012):1.)*sun,ao2=nook(g,R2,d2)*(deep?nook(g,R1,d1+d2):1.);
    vec3 win;
    // A shop is closed until its note comes, and closed again after vC.w, if it has such a second. Then its shutters roll up or come down, one bay after the other, and what was in front of the glass is wound up under the lintel.
    float up=S.y+1.,steel=0.;if((vOpens>0.||vC.w>0.)&&kind>5.5&&kind<6.5){float a=vOpens>0.?clamp((uT-vOpens-cx*.22)/2.1,0.,1.):1.;if(vC.w>0.)a=min(a,1.-clamp((uT-vC.w-cx*.22)/2.1,0.,1.));up=a*a*(3.-2.*a)*(S.y+.12);steel=cov(z.y,up,S.y+9.,w.y);}
    float number=vB.z+fy*nb+cx;vec4 mine=lampAt(number);float lamp=mine.a;vec3 tone=mine.rgb;vec4 r=hash4(id*vec2(1.7,3.3)+seed);
    vec2 roomId=vec2(floor(cx/max(L.x,1.)),fy);vec4 rr=hash4(roomId*vec2(2.3,7.7)+seed*1.3);
#ifdef NIGHT
    float on=lamp;
#else
    float on=ROOMS>.5?lamp:max(step(rr.x,kind>5.5&&kind<6.5?.55+uGlow.x*.7:uGlow.x*(1.-K.z*.7)),lamp);
#endif
    float kept=vS.w*3.;vec3 bulb=toned(ROOMS>0.?heat(kind>5.5&&kind<6.5?mix(O.x,O.y,fract(kept)):WARMTH(mix(O.x,O.y,rr.z)))*uGlow.y*O.z*ROOM_LIGHT:mix(vec3(1.,.86,.62),vec3(.90,.97,1.),step(.45,rr.z))*uGlow.y*(1.+lamp)*(kind>5.5&&kind<6.5?1.7:1.),tone);
    if(kind>4.5&&kind<5.5){// A closed shutter.
      vec4 q3=stuff(vec3(g/1.2+seed,9.));vec3 c=vU*(q3.r*2.);WEATHER(c)win=light(vW,normalize(N+U*(q3.a*2.-1.)*.8),V,c,.5,.1,ao2,s2,see);}
    else if(kind>6.5&&kind<7.5){// Glass blocks: each one is a small lens and has its own tone.
      vec2 b=z/.195,f=fract(b);float gap=1.-cov(f.x,.05,.95,w.x/.195)*cov(f.y,.05,.95,w.y/.195);float h=hash(floor(b)+seed),bulge=smoothstep(.0,.35,min(min(f.x,1.-f.x),min(f.y,1.-f.y)));vec3 r3=reflect(-V,normalize(N+T*(h-.5)*.5+U*(f.y-.3)*.7));
      win=mix(vec3(.10,.13,.125)*(.6+.6*h)*(dome(N,see,ao2)*1.6+uSunC*s2*l.z*.55)+across(vW,r3)*.16*bulge,light(vW,N,V,vec3(.42),.8,0.,ao2,s2,see),gap)+bulb*on*.35*(1.-gap)*mix(1.,(.45+.55*h)*(.55+.75*exp(-pow((z.y/S.y-.72)*2.4,2.))),ROOMS);}
    else if(kind>7.5){float f=stripes(z.y/.11,.5,w.y/.11);vec3 c=D.rgb*mix(.25,.95,f);win=light(vW,normalize(N+U*.4),V,c,.5,.2,ao2,s2,see);}
    else{
      // ---- The frame, one pane after the other.
      float many=max(F.x,1.),fw=D.w,wide=S.x/many,pane=clamp(floor(z.x/wide),0.,many-1.),x=z.x-pane*wide;bool sheet=kind>2.5&&kind<3.5,slide=kind>1.5&&kind<2.5;float a=pane<.5&&!sheet?fw:fw*.55,b=pane>many-1.5&&!sheet?fw:fw*.55,sash=slide?mod(pane,2.):0.;
      float gx=cov(x,a,wide-b,w.x),gy=sheet?cov(z.y,fw*.3,S.y-fw*.3,w.y):cov(z.y,fw,S.y-fw,w.y);if(F.y>0.)gy*=1.-cov(z.y,F.y-fw*.4,F.y+fw*.4,w.y);if(sheet)gy*=1.-cov(z.y,F.z-fw*.4,F.z+fw*.4,w.y);float glass=gx*gy;
      float seal=cov(x,a,a+.014,w.x)+cov(x,wide-b-.010,wide-b,w.x)+cov(z.y,S.y-fw-.016,S.y-fw,w.y)*.8;vec3 fc=light(vW,N,V,D.rgb*(1.-.22*sash),.38,.25,ao2,s2,see);
      // ---- Each pane hangs a little differently and none is quite flat, so each shows another piece of the street.
      vec4 h=hash4(id*vec2(5.1,2.3)+seed+pane*13.);vec2 wave=vec2(noise(g*vec2(1.3,.8)+h.xy*40.)-.5,noise(g*vec2(.9,1.5)+h.zw*40.)-.5);vec3 nt=normalize(N+T*((h.x-.5)*.016+wave.x*.0055)+U*((h.y-.5)*.014+wave.y*.0055)),r3=reflect(-V,nt);
      float fres=E.w+(1.-E.w)*pow(1.-clamp(dot(nt,V),0.,1.),5.);vec3 mirror=across(vW-U*0.,r3)*mix(.45,1.,see.x);
#ifdef NIGHT
      mirror+=(gC+kC)*.16*smoothstep(.20,-.30,r3.y);// the lit ground before it
#endif
     float shopDay=step(5.5,kind)*step(kind,6.5)*(1.-uEve)*(abs(N.x)>.5?.35:1.);if(shopDay>0.){// The panes of a shop lean back a little, so what they show is the far side of the avenue with the bright sky over it.
        vec3 r4=normalize(r3+vec3(0.,.17+.16*z.y/S.y+(h.y-.5)*.06,0.));mirror=mix(mirror,across(vW,r4),shopDay);fres=mix(fres,.06+.44*smoothstep(.05,.34,r4.y)+fres*.4,shopDay);}vec3 seen;
#ifdef NIGHT
      if(vRoom>.5&&uWindow.w>.5){
#ifdef MIRROR
        seen=indoors(gl_FragCoord.xy/uView);
#else
        mirror=mirror*.45+opposite(vW,r3,wm);seen=glazed(vP,gl_FragCoord.xy/uView,wm,uWindow.rgb*.05+uFill*.6);
#endif
      }else
#endif
      if(sheet&&z.y<F.z){// A panel of coloured glass in front of the slab.
        vec3 c=(K.w>.5?M.rgb:vU)*(.92+.16*h.z);float shade=cov(x,a,a+s.x*.05,w.x)*step(0.,s.x);seen=light(vW,N,V,c,.30,0.,ao2,s2*(1.-shade),see);fres*=.65;}
      else if(kind>3.5&&kind<4.5){// Slats of frosted glass, for a bath or a stair.
        float f=fract(z.y/.095),line=stripes(z.y/.095,.14,w.y/.095);vec3 c=mix(vec3(.40,.44,.43),vec3(.20,.23,.23),smoothstep(.2,1.,w.y>.09?.5:f))*(.8+.35*h.z);seen=light(vW,normalize(N+U*.35),V,c*(1.-.6*line),.25,0.,ao2,s2,see)*.62+bulb*on*.25;fres*=.7;}
      else{
        // ---- The room. The look goes on through the glass until it meets a wall, the floor or the ceiling.
        float RW=max(L.x,1.)*bw,RD=L.y,xr=cx*bw+g.x-roomId.x*RW,y=g.y,inn=kind>5.5?1.:0.;vec3 day=(uFill*.30+uHor*.20)*see.x*ao2;
        vec2 lamp_=vec2(xr-RW*(.3+.4*rr.z),hf-.75-y)/vec2(1.7,1.5);float pool=mix(1.,.52+1.05*exp(-dot(lamp_,lamp_)),ROOMS);
        if(wm<.30&&LIVED){vec2 d=-k;float tx=d.x>0.?(RW-xr)/max(d.x,1e-4):xr/max(-d.x,1e-4),hc=hf-.45,ty=d.y>0.?(hc-y)/max(d.y,1e-4):y/max(-d.y,1e-4),t=max(min(RD,min(tx,ty)),0.);vec3 hit=vec3(xr+d.x*t,y+d.y*t,t);vec3 c;float shine=0.;
          if(d.y>0.&&y>hc)c=vec3(.20);else if(ty<=t){if(d.y>0.){c=vec3(.62);shine=stripes(hit.z/1.9+.2,.17,w.y/max(d.y,.012)/1.9+.02)*stripes(hit.x/1.7+rr.y,.72,.02+w.x)*min(1.,d.y*9.);}else c=vec3(.16,.15,.14)*(.7+.6*rr.w);}
          else{// A plain wall with a door or a board, or shelves with what people keep on them.
            bool rear=t>=RD;vec2 m=vec2(rear?hit.x:hit.z,hit.y);c=mix(vec3(.46,.44,.40),vec3(.30,.31,.32),rr.y);float fine=smoothstep(.06,.02,wm);c*=1.+.55*ROOMS*on;if(rr.w>mix(.45,.76,ROOMS)){vec2 u=vec2(m.x/.11,m.y/.37),i=floor(u);float h2=hash(vec2(i.x+floor(hash(i.y+seed)*9.),i.y)+roomId*7.+seed),tall=.45+.45*hash(i+seed*3.),on2=step(fract(u.y),tall)*step(h2,.86)*step(m.y,1.95);vec3 goods=mix(vec3(.10,.09,.08),mix(vec3(.55,.52,.45),vec3(.30,.16,.11),step(.8,fract(h2*7.))),fract(h2*3.1)*fract(h2*3.1));c=mix(c,mix(vec3(.13,.12,.11),mix(vec3(.05),goods,on2),fine),step(m.y,1.95)*(rear?1.:.75));c*=1.-.45*fine*stripes(u.y,.07,w.y/.37)*step(m.y,2.);}
            else if(rr.w>.2){float d=abs(m.x-1.4-rr.z*1.5);c=mix(c,vec3(.22,.17,.12),step(d,.45)*step(m.y,2.05)*.8);c=mix(c,vec3(.72),step(abs(m.x-3.2-rr.y),.8)*step(abs(m.y-1.5),.45)*.6);}c*=.75+.25*smoothstep(.0,1.2,m.y);}
          vec3 own_=vec3(0.);
          if(ROOMS>0.&&inn<.5&&wm<.12){
            // A room is looked at in three depths: what stands close behind the glass is a dark shape against the light, what stands half way in still has a colour, and on the far wall are shelves, a board, a door.
            float work=step(.18,O.x);vec2 far=vec2(xr+d.x*RD,y+d.y*RD);
            if(t>=RD-.01){float u=far.x/1.9+rr.z*5.,h5=hash(vec2(floor(u),fy)+seed*2.3),fx=fract(u)*1.9;
              if(work>.5){if(h5<.46){vec2 b=vec2(fx/.062,(far.y-.12)/.36);float hb=hash(floor(b)+seed),hr=hash(vec2(floor(b.y),floor(u))+seed);vec3 file=mix(mix(vec3(.66,.66,.63),vec3(.23,.30,.40),step(.62,hb)),mix(vec3(.50,.20,.16),vec3(.60,.52,.30),step(.5,fract(hb*7.))),step(.80,hb));c=mix(vec3(.42,.41,.39),file*mix(.55,1.,fract(b.y)),step(fract(b.y),.80)*step(.10,fract(b.y))*step(fract(b.x),.9)*step(hr*.35,fract(b.x*.05+hr))*step(far.y,2.1));c=mix(c,vec3(.20,.20,.19),step(fract(b.y),.07)*step(far.y,2.12));}
                else if(h5<.64){float in2_=step(abs(fx-.95),.78)*step(abs(far.y-1.55),.52);c=mix(c,vec3(.86,.87,.86),in2_);c=mix(c,vec3(.25,.30,.42),in2_*step(.62,noise(far*vec2(5.,19.)+h5*40.))*step(abs(far.y-1.62),.36)*.55);}
                else if(h5<.76){c=mix(c,vec3(.33,.27,.21),step(abs(fx-.9),.43)*step(far.y,2.05));c=mix(c,vec3(.80,.84,.80)*1.2,step(abs(fx-1.05),.10)*step(abs(far.y-1.5),.34));}
                else c=mix(c,vec3(.52,.55,.57),step(abs(fx-.7),.36)*step(abs(far.y-1.6),.26));}
              else{// At home: a picture, a shelf, a curtain before the next room.
                float pic=step(abs(fx-.9),.30)*step(abs(far.y-1.55),.22);c=mix(c,mix(vec3(.20,.24,.28),vec3(.55,.42,.28),h5),pic*step(.4,h5));if(h5<.3){vec2 b=vec2(fx/.11,far.y/.40);float hb=hash(floor(b)+seed);c=mix(c,mix(vec3(.16,.11,.07),mix(vec3(.50,.42,.30),vec3(.36,.15,.10),step(.7,hb)),step(fract(b.y),.35+.45*hb)*step(.12,fract(b.x))),step(far.y,1.6));}else if(h5>.8)c=mix(c,vec3(.44,.36,.28)*(.7+.4*noise(vec2(fx*24.,1.))),step(abs(fx-.95),.6)*step(far.y,2.2));}
              c*=.70+.30*smoothstep(.0,.8,far.y);}
            {// Half way in: low cupboards, a partition covered with cloth, a pillar, a plant on the floor.
              float D1=RD*.46;vec2 m=vec2(xr+d.x*D1,y+d.y*D1);float u=m.x/1.25+rr.y*7.,h4=hash(vec2(floor(u),fy*3.)+seed),fx=(fract(u)-.5)*1.25,solid_=0.;vec3 k3=vec3(.3);
              if(work>.5){float tall=h4<.35?1.05:h4<.55?1.42:0.;solid_=cov(m.y,0.,tall,wm)*step(.01,tall);k3=h4<.35?mix(vec3(.62,.62,.60),vec3(.42,.42,.41),step(abs(fract(m.y/.35)-.5),.44)*step(.02,abs(fx))):vec3(.30,.35,.38)*(.9+.2*noise(m*60.));k3=mix(k3,vec3(.72),cov(m.y,tall-.035,tall,wm));
                float leaf=h4>.90?smoothstep(.02,-.02,length((m-vec2(m.x-fx,1.30))*vec2(1.25,.9))-.34-.16*sin(atan(m.y-1.30,fx)*9.+h4*30.)*.6)+cov(fx,-.14,.14,wm)*step(m.y,.55):0.;if(leaf>0.){solid_=min(1.,leaf);k3=m.y<.55?vec3(.60,.58,.54):vec3(.06,.11,.045)*(.7+.9*noise(m*17.));}}
              else if(h4<.42){float back_=smoothstep(.02,-.02,max(abs(fx)-.50,m.y-.92+.10*pow(abs(fx)*2.,4.)));solid_=back_;k3=mix(vec3(.34,.26,.20),vec3(.22,.28,.30),step(.2,h4));}
              float pil=cov(fract(m.x/5.6+rr.z),.0,.085,wm/5.6)*work;solid_=max(solid_,pil);k3=mix(k3,vec3(.60,.59,.56),pil);if(solid_>.01&&t>D1){c=mix(c,k3,solid_);t=mix(t,D1,solid_);}}
            if(work>.5){// By the window: desks, the backs of screens, chairs, here and there a lamp that somebody forgot.
              vec2 m=vec2(xr+d.x*.95,y+d.y*.95);float u=m.x/1.42+rr.w*3.,h6=hash(vec2(floor(u)*1.3,fy)+seed*5.),fx=(fract(u)-.5)*1.42;if(h6>.22&&t>.95){float desk=cov(m.y,.70,.745,wm)+step(m.y,.70)*step(.60,abs(fx))*step(abs(fx),.65),scr=smoothstep(.012+wm*.5,-wm*.5,max(abs(fx+.16)-.27,abs(m.y-1.09)-.165))+step(abs(fx+.16),.03)*step(m.y,.95)*step(.74,m.y),chair=smoothstep(.02,-.01,max(abs(fx-.34)-.22,abs(m.y-.84)-.24)-.06)*step(.55,h6);
                float dark=clamp(desk+scr*step(.30,h6)+chair,0.,1.);c=mix(c,mix(vec3(.055,.057,.062),vec3(.11,.10,.095),chair),dark);
                if(h6>.86){vec2 l=m-vec2(m.x-fx+.42,1.18);float shade=smoothstep(.01,-.01,max(abs(l.x)-.10-.10*(.05-l.y),abs(l.y)-.055));c=mix(c,vec3(.05),step(abs(l.x),.012)*step(l.y,0.)*step(-.44,l.y));own_+=toned(heat(.12),tone)*uGlow.y*on*(shade*1.5+.22*exp(-dot(l-vec2(0.,-.15),l-vec2(0.,-.15))*26.));}}}
            else{vec2 m=vec2(xr+d.x*RD*.4,y+d.y*RD*.4),l=m-vec2(RW*(.3+.4*rr.z),hf-1.05);float shade=smoothstep(.01,-.01,max(abs(l.x)-.16+l.y*.9,abs(l.y)-.075));own_+=bulb*on*(shade*1.7+.25*exp(-dot(l+vec2(0.,.12),l+vec2(0.,.12))*9.));c=mix(c,vec3(.05),step(abs(l.x),.010)*step(.07,l.y)*.7);}}
          if(inn>.5&&ROOMS>0.){// A shop that is open. Which kind it is stands in the seed of the wall: a bar with a counter and paper menus, a shop with goods on tables, or one with tubes and shelves.
            float what=floor(kept),yy=y,rear=step(RD-.01,t);vec2 m=vec2(xr+d.x*RD,y+d.y*RD);float px=wm;
            if(what<.5){vec3 wood=vec3(.40,.25,.13)*(.8+.4*noise(vec2(m.x*9.,m.y*.7)));vec2 u=vec2(m.x/.27,m.y);float h2=hash(floor(u.x)+roomId.x*7.+seed),strip=step(2.02+.10*h2,u.y)*step(u.y,2.62)*cov(fract(u.x),.14,.86,px/.27);wood=mix(wood,vec3(.80,.70,.50)*(.8+.3*h2)*(1.-.5*cov(fract(u.x),.40,.60,px/.27)*step(.3,fract(u.y*9.+h2))),strip);
              vec2 b=vec2(m.x/.12,(m.y-1.25)/.36);float h3=hash(floor(b)+seed);wood=mix(wood,mix(vec3(.05,.035,.02),mix(vec3(.10,.22,.10),vec3(.50,.26,.07),step(.5,h3)),cov(fract(b.x),.2,.8,px/.12)*step(fract(b.y),.45+.4*fract(h3*7.))),step(1.25,m.y)*step(m.y,1.97));c=mix(c*vec3(.95,.68,.42),wood,rear);
              vec2 k1=vec2(xr+d.x*RD*.5,y+d.y*RD*.5);if(k1.y<1.08){c=vec3(.34,.20,.10)*(.7+.5*noise(vec2(k1.x*3.,k1.y*20.)));c=mix(c,vec3(.75,.52,.28),cov(k1.y,1.0,1.08,px));float st=abs(fract(k1.x/.72)-.5)*.72;c=mix(c,vec3(.03),step(k1.y,.72)*step(.55,k1.y)*step(st,.17)+step(k1.y,.55)*step(abs(st-.12),.02));t=RD*.5;}
              if(uRich>1.5&&on>.01){// Behind the counter the keeper, before it the backs of those who came in from the rain. Each sways a little, at a pace of its own.
                vec2 kp=vec2(xr+d.x*RD*.66,y+d.y*RD*.66);kp.x-=RW*.5+1.1*sin(uT*.21+seed)+.25*sin(uT*.53);float ka=max(length(vec2(kp.x*(kp.y<1.36?1.:1.),max(abs(kp.y-1.13)-.24,0.)*1.1))-.215,1.08-kp.y),kh=length((kp-vec2(0.,1.585))*vec2(1.12,.94))-.098;float body_=smoothstep(px*.6,-px*.6,ka),head_=smoothstep(px*.6,-px*.6,kh);if(k1.y>1.08){c=mix(c,vec3(.50,.48,.44)*(.5+.5*smoothstep(1.0,1.4,kp.y)),body_);c=mix(c,mix(vec3(.34,.21,.14),vec3(.60,.60,.58),step(1.61,kp.y)),head_);}
                vec2 g1=vec2(xr+d.x*RD*.47,y+d.y*RD*.47);float seat=floor(g1.x/.72),hg=hash(seat*3.7+seed*1.9+2.),lx=(g1.x/.72-seat-.5)*.72;if(hg>.40){float sway=.012*sin(uT*(.35+hg*.5)+hg*40.)+.02*(hg-.7),tl=.94+.10*fract(hg*17.);vec2 b=vec2(lx-sway*(g1.y-.6)*1.6,(g1.y-.66)/tl);
                  float ar=fract(hg*23.),tilt=.05*(fract(hg*31.)-.5),up=clamp((b.y-.50)/.17,0.,1.),w0=mix(.165,.222,smoothstep(.0,.40,b.y))*sqrt(max(1.-.93*up*up,0.)),torso=max(abs(b.x)-w0,max(-b.y,b.y-.74)),arm=length(max(abs(vec2(abs(b.x)-.225,b.y-.42))-vec2(.012,.10),0.))-.048,hd=length((b-vec2(sway*1.4+tilt,.775))*vec2(1.04,.84))-.104;torso=min(torso,arm+step(b.x*(ar-.5),0.)*.03);float man=smoothstep(px*.7,-px*.7,min(torso,hd));
                  vec3 coat=ar<.36?vec3(.215,.225,.245):ar<.62?vec3(.036,.044,.066):ar<.82?vec3(.125,.092,.062):vec3(.082,.030,.026);coat*=.82+.30*noise(vec2(b.x*14.+hg*9.,b.y*4.));float top=smoothstep(.10,.0,w0-abs(b.x))*smoothstep(.40,.62,b.y)+smoothstep(.02,-.03,abs(hd+.01)-.02)*step(.80,b.y);c=mix(c,(hd<torso?vec3(.013,.010,.009):coat)*(1.+(ar<.36?.7:2.2)*top),man);t=mix(t,RD*.47,man);}}}
            else if(what<1.5){vec3 wall_=vec3(.70,.60,.46);vec2 u=vec2(m.x/.16,m.y/.34);float h2=hash(floor(u)+seed);vec3 thing=mix(vec3(.62,.36,.14),mix(vec3(.72,.55,.30),vec3(.50,.16,.12),step(.75,h2)),fract(h2*5.));if(fract(kept)>.7)thing=mix(vec3(.13,.24,.07)*(.7+.6*h2),mix(vec3(.74,.30,.36),vec3(.84,.78,.62),step(.5,fract(h2*13.))),step(.52,fract(h2*5.)));wall_=mix(wall_,mix(vec3(.30,.20,.12),thing,cov(fract(u.x),.12,.88,px/.16)*step(fract(u.y),.4+.4*fract(h2*9.))),step(m.y,1.9)*step(.5,m.y));c=mix(c*vec3(.98,.84,.66),wall_,rear);
              vec2 k1=vec2(xr+d.x*RD*.3,y+d.y*RD*.3);if(k1.y<.92){vec2 b=vec2(k1.x/.19,k1.y/.2);float h3=hash(floor(b)+seed+5.);c=k1.y>.70?mix(vec3(.76,.50,.22),vec3(.86,.72,.46),h3)*(.6+.6*cov(fract(b.x),.1,.9,px/.19)):vec3(.42,.30,.19);t=RD*.3;}}
            else{vec2 u=vec2(m.x/.085,m.y/.36);float h2=hash(floor(u)+seed);vec3 thing=mix(mix(vec3(.52,.20,.15),vec3(.24,.34,.46),step(.4,h2)),mix(vec3(.62,.52,.26),vec3(.62,.63,.60),step(.45,fract(h2*3.))),step(.35,fract(h2*7.)));vec3 wall_=mix(vec3(.74),mix(vec3(.34),thing,cov(fract(u.x),.06,.94,px/.085)*step(fract(u.y),.55+.25*fract(h2*11.))),step(m.y,1.75)*.85);c=mix(c*1.3,wall_,rear);}
            // Lamps hang in one row, a little behind the glass.
            if(what<1.5){vec2 k2=vec2(xr+d.x*1.1,y+d.y*1.1);float gap=what<.5?.92:1.25,lx=(fract(k2.x/gap)-.5)*gap,ly=k2.y-2.42,r2=length(vec2(lx,ly*1.15)),R0=.105;own_=bulb*on*(smoothstep(R0+px*.6,R0-px*.6,r2)*3.4+.55*exp(-r2*4.2));c=mix(c,vec3(.02),step(abs(lx),.012+px*.3)*step(ly,1.)*step(R0,ly)*.8);}}
          seen=c*(day*exp(-t*mix(.42,.30,inn))*mix(.62,8.5,inn*(1.-uEve))+bulb*on*(ROOMS>0.&&inn<.5?(.66-.032*t)*pool*1.55:(.50-.05*t)*mix(1.,1.35,ROOMS)))+bulb*on*shine*2.6+own_;}
        else seen=vec3(.30)*(day*.30+bulb*on*.42*mix(1.,1.7,ROOMS));
        // ---- What hangs in the window: blinds at the height somebody left them, curtains, and things on the sill.
        vec2 gb=g-k*.07;float sb=box(gb+s*(d2+.07),R2,w+.02)*(deep?box(gb+s*(d1+d2),R1,w+.03):1.)*sun;float cover=0.;vec3 cl=vec3(.7);
        if(r.x<K.x){float drop=r.y<.40?1.:r.y<.72?.22+.62*r.z:.10,edge=R2.w-S.y*drop,ply=stripes(gb.y/.032,.32,w.y/.032);cover=cov(gb.y,edge,R2.w+1.,w.y);cl=mix(vec3(.66,.65,.60),r.w<.3?vec3(.52,.55,.57):vec3(.72,.70,.64),r.w)*(1.-.30*ply);cl*=1.-.4*cov(gb.y,edge,edge+.02,w.y);}
        else if(r.x<K.x+K.y){float f=r.y<.35?0.:.15+.75*r.z,mid=S.x*(.5+.1*(r.w-.5)),far_=abs(z.x-mid)/(S.x*.5);cover=smoothstep(f-.02,f+.02,far_)*(r.w<.5?.78:.96);float fold=noise(vec2(gb.x*19.,3.)+r.zw*30.);cl=mix(vec3(.70,.68,.62),r.z<.25?vec3(.46,.40,.33):vec3(.74,.74,.72),r.y)*(.62+.55*fold);}
        else if(inn<.5&&r.y<.35)cover=cov(gb.y,R2.y,R2.y+.25+.4*hash(floor(gb.x/.23)+seed+fy),w.y)*step(.45,hash(floor(gb.x/.23)+seed*3.+fy)),cl=mix(vec3(.10,.09,.08),vec3(.34,.31,.27),hash(floor(gb.x/.23)+fy));
        seen=mix(seen,cl*(uSunC*sb*l.z*.62+dome(N,see,ao2)*.62+bulb*on*.55*mix(1.,pool*1.12,ROOMS)),cover);seen=seen*mix(clamp(1.12-E.w*2.7,.36,.9),.86,uEve)*mix(vec3(1.),vec3(.80,.90,.90),clamp(E.w*4.,0.,1.)*(1.-.8*uEve));seen+=E.rgb*dome(N,see,ao2)*.35;}
      seen*=1.-.55*clamp(seal,0.,1.);win=mix(fc,seen*(1.-fres)+mirror*fres,glass);if(glassy<1.)win=mix((uFill*.10+uBounce*.12)*mix(.5,1.2,z.y/S.y),win,smoothstep(1.-glassy-.04,1.-glassy+.04,z.y/S.y));}
    if(steel>0.){// Slats of pale steel in two rails, with the dents of thirty years, and a bar of aluminium along the lower edge.
      vec2 m=vec2(g.x,z.y-up);vec4 q3=stuff(vec3(m/1.2+seed,9.));vec2 e2=vec2(.06,0.);
      // Two or three shallow dents where somebody has backed into it, and the slight wave that every wide sheet has.
      #define DENT(v) (noise((v)*vec2(.55,1.9)+seed)*.30+exp(-dot((v)-vec2(R2.x+S.x*(.25+.5*r.x),.55+.7*r.y),((v)-vec2(R2.x+S.x*(.25+.5*r.x),.55+.7*r.y))*vec2(3.2,9.))*2.2)*.40*step(.35,r.z)+exp(-dot((v)-vec2(R2.x+S.x*r.w,1.5+r.z),((v)-vec2(R2.x+S.x*r.w,1.5+r.z))*vec2(7.,16.))*2.)*.22*step(.5,r.y))
      vec2 bent=(vec2(DENT(m+e2.xy),DENT(m+e2.yx))-DENT(m))/.06;float rub=smoothstep(.55,.85,noise(vec2(m.x*1.1+cx*3.+seed,m.y*.35))),low=exp(-max(m.y,0.)*1.5);
      vec3 c=vU*(q3.r*2.)*(.90+.16*noise(m*vec2(.7,2.1)+seed*2.));c=mix(c,c*vec3(.66,.62,.56),.45*rub*rain.g+.35*low*rain2.g);c*=1.-.35*(cov(z.x,-1.,.045,w.x)+cov(z.x,S.x-.045,S.x+1.,w.x));
      float bar_=cov(m.y,0.,.10,w.y),lock=cov(z.x,S.x*.5-.09,S.x*.5+.09,w.x)*cov(m.y,.16,.24,w.y);c=mix(c,vec3(.46,.47,.47),bar_);c=mix(c,vec3(.10),lock);
      vec3 n=normalize(N+U*((q3.a*2.-1.)*.75-bent.y*.16*(1.-bar_))-T*bent.x*.16*(1.-bar_));win=mix(win,light(vW,n,V,c,.46,.12,ao2*(1.-.25*cov(m.y,-1.,.02,w.y)),s2,see),steel);}
    if(see2<1.){// The narrow cheek between the wall and the frame.
      vec2 t=vec2((k.x>0.?q1.x-R2.x:R2.z-q1.x)/max(abs(k.x),1e-3),(k.y>0.?q1.y-R2.y:R2.w-q1.y)/max(abs(k.y),1e-3));bool side=t.x<t.y;float zz=clamp(min(t.x,t.y),0.,d2);vec2 h=q1-k*zz;vec3 m=side?T*(k.x<0.?-1.:1.):U*(k.y<0.?-1.:1.);float ls=dot(m,uSun)>0.?box(h+s*zz,R2,w+.01)*sun*s1:0.;
      vec3 cheek=light(vW,m,V,(kind>2.5&&kind<3.5?D.rgb:vT)*.9*mood,.8,0.,nook(h,R2,zz)*ao1*.9,ls,see);win=mix(cheek,win,see2);}
    out_=mix(out_,win,in2);}
  if(M.w>.5&&deep){// The rail in front of a balcony. It stands in the plane of the wall.
    float top=1.16,y0=R1.y+.05,on=cov(q.x,R1.x,R1.z,w.x);vec3 c;float a;float ov=l.z>0.?sunAt(vW,N):0.;
    if(M.w<1.5){a=max(cov(q.y,y0,top,w.y)*stripes(q.x/.115,.17,w.x/.115),max(cov(q.y,top,top+.05,w.y),cov(q.y,y0,y0+.035,w.y)));c=light(vW,N,V,D.rgb*1.05,.4,.2,1.,ov,see);}
    else{float post=max(stripes((q.x-R1.x)/((R1.z-R1.x)/4.)+.02,.04,w.x/((R1.z-R1.x)/4.)),max(cov(q.y,top,top+.05,w.y),cov(q.y,y0,y0+.03,w.y)));vec3 r=reflect(-V,N);a=max(cov(q.y,y0,top,w.y)*.86,post);c=mix(light(vW,N,V,vec3(.36,.43,.43),.3,0.,1.,ov,see)*.72+across(vW,r)*.12,light(vW,N,V,D.rgb*2.2,.35,.4,1.,ov,see),post);}
    out_=mix(out_,c,a*on*step(.5,in1+step(q.y,top+.05)));}
  o=vec4(film(air(out_,vW)),over(vW));}`;
  return {BOOK, PLAIN, KINDS, pages, book, VERTEX, FRAGMENT, CAST, WIDE};
})();
