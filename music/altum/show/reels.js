'use strict';
/*
 * Each study lives in a 320-unit square. A turn is four musical bars.
 * Each path keeps its command topology across phases for SMIL interpolation.
 * The same curves run inside the player and the standalone transparent loops.
 */
const LIGHT_REELS = (()=>{
  const PI=Math.PI,T=PI*2,{cos,sin,pow,exp}=Math;
  const round=x=>Math.round(x*10)/10;
  const xy=(x,y)=>round(x)+' '+round(y);
  const polar=(r,a)=>xy(r*cos(a),r*sin(a));
  function stroke(n,f,closed=true){
    let d='';
    for(let i=0;i<=n;i++)d+=(i?'L':'M')+f(i/n);
    return d+(closed?'Z':'');
  }
  const turn=(x,y,a)=>xy(x*cos(a)-y*sin(a),y*cos(a)+x*sin(a));
  const cycle=x=>x-Math.floor(x);
  // Phase, accent (drum or arpeggio), timbral opening, phrasing.
  function frame(name,u,accent,open,bend){
    u=cycle(u);
    const t=u*T,h=accent??pow(.5+.5*cos(16*t),5),k=open??(.5-.42*cos(t)),b=bend??sin(2*t)*.42;
    const lines=[];
    const put=(d,l=1)=>lines.push({d,l:Math.min(1,Math.max(0,l))});
    const halo=(r,a=0)=>'M'+xy(r,0)+'A'+r+' '+r+' 0 1 0 '+xy(-r,0)+'A'+r+' '+r+' 0 1 0 '+xy(r,0)+'Z';
    if(name==='iris'){
      // An array of folding apertures. Every blade pivots around the same pressure cavity.
      const eye=29+12*k+7*h;
      for(let j=0;j<12;j++){
        const a=T*j/12+.43*sin(t)+.10*sin(2*t),alpha=.77+.16*k+.1*sin(t),z=a+alpha;
        const r=132+7*cos(j*PI+2*t)+6*h;
        put('M'+polar(eye,a)+'C'+polar(76,a-.21)+' '+polar(r-10,z-.46)+' '+polar(r,z)+
          'C'+polar(r-5,z+.27)+' '+polar(86,a+.71)+' '+polar(eye+12,a+.17),
          .69+.24*cos(j*T/6-t*2)+.08*h);
      }
      put(halo(round(eye-8)),.68+.31*h);
      put(halo(round(eye-15)),.35+.55*h);
    }else if(name==='undertow'){
      // A pair of counter-passing standing waves, pulled into focus at the downbeat.
      for(let j=0;j<13;j++){
        const q=(j-6)/6;
        put(stroke(74,x=>{
          const a=T*x,win=Math.pow(sin(PI*x),.72),r=(x-.5)*284;
          const y=win*(q*66+sin(a*1.4+t+q*(1.5+k*1.4))*(25+18*k+10*h)+11*sin(3*a-2*t+q)*k);
          return turn(r,y,-.29+.17*sin(t));
        },false),.61+.32*cos(q*4+2*t));
      }
    }else if(name==='eclipse'){
      // Off-centre perspective rings, travelling as a single tilted acoustic tunnel.
      for(let j=0;j<12;j++){
        const q=j/11, a=t+.92*q;
        const x0=66*(1-q)*cos(a),y0=62*(1-q)*sin(a);
        const r=13+q*123+5*h;
        put(stroke(68,x=>{
          const p=T*x;
          return turn(x0+r*cos(p),y0+r*(.48+.31*q+.09*k)*sin(p)+7*sin(2*p+t)*q,-.28+.16*cos(t));
        }),.49+.44*pow(.5+.5*cos(7*q-2*t),2)+.07*h);
      }
    }else if(name==='corona'){
      // A folded radial crown. Impulses open only the tips of its facets.
      for(let j=0;j<8;j++){
        const q=j/7;
        put(stroke(192,x=>{
          const a=T*x+.22*sin(t);
          const petal=pow(.5+.5*cos(8*a-t*2+q*2.2),1.45);
          const r=29+q*62+petal*(27+14*k+11*h)+5*cos(a*4-t*2+q);
          return polar(r,a+.08*sin(8*a-t*2+q));
        }),.55+.34*cos(t*2-q*5)+.1*h);
      }
      for(let j=0;j<4;j++){
        let d='';
        for(let i=0;i<12;i++){
          const a=(j+4*i)*T/48+.22*sin(t), g=.5+.5*cos(a*8-2*t);
          d+='M'+polar(128+9*g,a)+'L'+polar(138+9*g+h*6,a);
        }
        put(d,.19+.33*h+.15*k);
      }
    }else if(name==='knot'){
      // A torus knot projected from three dimensions. Parallel cables trade the front plane.
      for(let j=0;j<6;j++){
        const q=(j-2.5)/2.5;
        put(stroke(165,x=>{
          const a=T*x,warp=3*a+.32*sin(t)+q*.32;
          const r=82+q*13+(35+7*k+5*h)*cos(warp);
          const x0=r*cos(2*a),y0=r*sin(2*a),z=37*sin(warp);
          const tilt=.48*sin(t+.6)+.18*b;
          return turn(x0,y0*cos(tilt)-z*sin(tilt),-.35+.32*cos(t)+.10*b);
        }),.66+.27*cos(q*2.1+t));
      }
    }else if(name==='current'){
      // Two interlaced voices moving through the same narrow crossing.
      for(let j=0;j<9;j++){
        const q=(j-4)/4;
        put(stroke(112,x=>{
          const a=T*x,r=120+q*16+5*h;
          const y=(52+13*k+q*18)*sin(a*2)+cos(a)*(18*sin(t+q*.5)+q*28)+8*b;
          return turn(r*sin(a),y,-.38+.23*sin(t)+q*.045);
        }),.54+.39*pow(.5+.5*cos(t*3+q*5),2));
      }
    }else if(name==='atlas'){
      // A globe made of oblique meridians. The polar axis precesses with the phrase.
      for(let j=0;j<11;j++){
        const a=PI*j/11+t,tilt=.47+.28*sin(t)+.14*b;
        const r=118+9*k+4*h;
        put(stroke(85,x=>{
          const p=x*T,X=r*sin(p)*cos(a),Y=r*cos(p),Z=r*sin(p)*sin(a);
          return turn(X,Y*cos(tilt)-Z*sin(tilt),.57+.18*cos(t));
        }),.35+.6*pow(.5+.5*sin(2*a+t),1.3));
      }
      put(stroke(95,x=>turn(142*cos(T*x),(.34+.13*k)*142*sin(T*x),.58+.18*cos(t))),.86);
    }else if(name==='bloom'){
      // Six light petals in two alternating depths. They open around the reed line.
      for(let j=0;j<12;j++){
        const a=j*PI/6+.24*sin(t)+.08*b, layer=j%2, q=.5+.5*sin(2*a-t);
        const r=(layer?96:124)+(layer?19:12)*q+7*k+5*h;
        const spread=.40+.13*k+.04*cos(t+2*a), twist=.13+.15*cos(t);
        put('M'+polar(18+layer*5,a-.15)+'C'+polar(r*.62,a-spread)+' '+polar(r,a-.25+twist)+' '+polar(r,a+twist)+
          'C'+polar(r,a+.25+twist)+' '+polar(r*.61,a+spread)+' '+polar(18+layer*5,a+.15),.45+.48*q+.07*h);
      }
      put(halo(round(10+4*h)),.7+h*.25);
    }else throw Error('Unknown light study: '+name);
    return lines;
  }
  const names=['iris','undertow','eclipse','corona','knot','current','atlas','bloom'];
  return {names,frame};
})();
function performReels({field,show,left,colors,glass,group,set,fix,elt}){
  const bank={root:group(field),lines:[]},side=left?1:2;
  const library=show.library||LIGHT_REELS,timeline=show.reels;
  const morph=tubeMorph(show.palette,library.bindings,library.guides);
  const coast=library.direct?coastalStage({field,show,left,glass,group,set,fix,elt}).layer(bank,0):null;
  const shapes=coast?.shapes||bank.root;
  const dash=glass(shapes,'M0 0',show.neutral,2.35,0);
  set(dash.base,'pathLength',100);set(dash.g,'stroke-dasharray','6 94');
  function design(name,phase,level,filter,bend,shot){
    const drawing=library.frame(name,phase,level,filter,bend,shot);
    return drawing.map((path,i)=>({
      ...path,c:path.c||colors[Math.min(2,Math.floor(i*3/drawing.length))],
      w:path.w??(drawing.length<=7?2.4:2.05)
    }));
  }
  const neutral=name=>design(name,.14,.5,.6,0,{idle:true,launch:0});
  return s=>{
    const j=s.idle?0:Math.max(0,timeline.findLastIndex(r=>s.bar>=r[0]));
    const [bar,,,duration]=timeline[j];
    const name=timeline[j][side],prev=timeline[Math.max(0,j-1)][side];
    const u=prev===name||!duration||s.idle||s.reduce?1:Math.min(1,Math.max(0,(s.bar-bar)/duration));
    const shot=library.direct?.(s,left,name);
    const phase=shot?.phase??s.clock/4+(left?.09:.015),level=left?s.v.kick:s.v.current;
    const frame=id=>design(id,phase,level,s.filter[left?0:1],s.bend,shot);
    const target=frame(name);
    const moving=u<1,amount=u*u*(3-2*u);
    const geom=moving?morph(prev,name,frame(prev),target,u,neutral):target;
    set(bank.root,'data-reel',name);
    if(moving)set(bank.root,'data-morph',prev+'>'+name);
    else bank.root.removeAttribute('data-morph');
    const intensity=shot?.lit??(left?s.l:s.r)*(s.idle?.96:1.09);
    set(bank.root,'opacity',Math.min(1,intensity).toFixed(3));
    // One set of glass paths per aperture. Tube geometry carries the transition.
    const lines=bank.lines;
    while(lines.length<geom.length)lines.push(glass(shapes,'M0 0',show.neutral,2));
    while(lines.length>geom.length)lines.pop().g.remove();
    geom.forEach(({d,l,c,w,ink},i)=>{
      lines[i].shape(d);lines[i].paint(ink||show.palette[c],w);lines[i].light(l);
    });
    const loc=coast?({flamingo:1,coupe:4,palms:5,hotel:1,nightdrive:19}[name]??0):
      name==='bloom'||name==='iris'?1:Math.max(0,geom.length-2);
    if(!moving){
      dash.shape(geom[loc].d);
      set(dash.g,'stroke-dashoffset',fix(-100*phase*(left?2:3)));
      dash.light(s.idle?.52:level*.9);
    }else{dash.shape('M0 0');dash.light(0)}
    coast?.apply(name,shot,s,prev,amount);
  };
}
