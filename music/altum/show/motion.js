'use strict';
// Local articulation is evaluated against song time. Scrubbing and switching
// layouts restore the same pose, including the direction of a held bow stroke.
function articulatePad({id,d,b,c,glass,group,set,fix,line,clamp,show,ghost}){
  const kind=show.motions?.[id];
  const parts=d.match(/M[^M]*/g)||[d];
  const body=group(b),tube=glass(body,d,c,3.25);
  const sin=Math.sin,cos=Math.cos,TAU=2*Math.PI;
  const tr=(x,y)=>'translate('+fix(x)+' '+fix(y)+')';
  const rotate=(n,x=40,y=32)=>'rotate('+fix(n)+' '+x+' '+y+')';
  const scale=(x,y=x)=>'translate(40 32) scale('+x.toFixed(3)+' '+y.toFixed(3)+') translate(-40 -32)';
  const extra=[],spark=(path,w=2.25,col=c)=>{
    const g=glass(body,path,col,w,0);extra.push(g);return g;
  };
  function travel(path,len=16,width=2.45,col=show.neutral){
    const g=spark(path,width,col);
    set(g.base,'pathLength',100);set(g.g,'stroke-dasharray',len+' '+(100-len));
    return (distance,light)=>{
      set(g.g,'stroke-dashoffset',(-100*distance+len*.5).toFixed(2));g.light(light);
    };
  }
  function move(g,pose,level){set(g.g,'transform',pose);g.light(level)}
  let perform,split=false;
  function retain(...which){
    tube.shape(which.map(n=>parts[n]).join(''));split=true;
  }
  // A directional flow inside the coil and a short, expanding pressure wave at the bell.
  if(kind==='horn'&&parts.length>=2){
    const chase=travel(parts[0],19,2.8);
    const breath=[spark('M0 0',2.15),spark('M0 0',1.65)];
    perform=({age,life,amt,bright})=>{
      const q=age/1.12, swell=amt*(.52+.48*sin(TAU*q-1.24));
      set(body,'transform',tr(-1.7*swell,0)+rotate(-4*swell,31,33));
      // The path starts at the flared end, so the hot filament travels backwards.
      chase(1.01-.99*(q%1),.97*amt);
      breath.forEach((curve,i)=>{
        const u=((age+.58)/.87-i*.27+2)%1;
        const x=67+u*12,y=21-u*3,h=6+12*u;
        curve.shape('M'+fix(x-h*.32)+' '+fix(y-h)+'Q'+fix(x+5+u*5)+' '+fix(y-2)+' '+fix(x+h*.32)+' '+fix(y+h));
        curve.light(Math.min(1,age*6)*Math.sin(Math.PI*u)*amt*(i?.59:.89));
      });
    };
  }else if(kind==='cello'&&parts.length>=3){
    retain(0);
    const string=spark(parts[1],2.45),bow=spark(parts[2],2.65),contact=spark('M34 34h1',3.4,show.neutral);
    perform=({age,dur,amt,bright,dir})=>{
      const cycles=Math.max(1,Math.round(dur/1.55)),phase=Math.min(1,age/dur)*cycles;
      const along=dir*cos(Math.PI*phase), swing=7.5*along;
      const x=35+amt*(3.5+swing),y=31-amt*(1+swing*.64);
      const wobble=amt*2.9*sin(age*TAU*4.35);
      string.shape('M37 6Q'+fix(35+wobble)+' 17 35 29Q'+fix(34-wobble)+' 37 33 46');
      string.light(bright);
      const rest=[50,36,66,13],playing=[x-20,y+13,x+20,y-13];
      bow.shape(line(...rest.map((n,i)=>n+(playing[i]-n)*amt)));bow.light(Math.min(1,bright*1.47));
      contact.shape(line(33.8,31.8,36.6,30.1));contact.light(amt*.92);
      set(body,'transform',rotate(2.3*amt*along,33,48));
    };
  }else if(kind==='sticks'||kind==='mallets'||kind==='beater'||kind==='rim'||kind==='hand'){
    const sticks=kind==='sticks'||kind==='mallets';
    const indices=sticks?[parts.length-2,parts.length-1]:kind==='beater'?[1,2]:kind==='rim'?[2]:[2,3,4];
    const valid=indices.filter(i=>parts[i]);
    retain(...parts.map((_,i)=>i).filter(i=>!valid.includes(i)));
    const bars=valid.map(i=>spark(parts[i],3.25));
    const impact=spark('M0 0',1.9);
    perform=({age,dir,hit,bright,amt})=>{
      bars.forEach((stick,k)=>{
        const phase=sticks&&((dir<0)!==Boolean(k))?.15:1;
        const a=kind==='beater'?rotate(-21*hit,60,14):kind==='rim'?rotate(-19*hit,64,9):
          kind==='hand'?tr(0,hit*(k===1?7:4)):rotate((k?-1:1)*hit*27*phase,k?60:19,10);
        move(stick,a,bright);
      });
      const r=2+clamp(age/.31)*14,x=kind==='hand'?40:kind==='beater'?39:dir<0?35:46,y=kind==='beater'?33:27;
      impact.shape('M'+fix(x-r)+' '+y+'a'+fix(r)+' '+fix(r*.66)+' 0 1 0 '+fix(2*r)+' 0');
      impact.light(amt*.74*(1-clamp(age/.31)));
    };
  }else if(kind==='clap'||kind==='tightHat'||kind==='looseHat'||kind==='shaker'){
    const a=kind==='clap'?2:1;
    retain(...parts.map((_,i)=>i).slice(a));
    const top=spark(parts.slice(0,a).join(''),3.25);
    perform=({hit,bright,age,dir,amt})=>{
      let t='',lower='';
      if(kind==='clap'){t=tr(5.4*hit,0);lower=tr(-5.4*hit,0)}
      if(kind==='tightHat'||kind==='looseHat'){
        t=tr(0,(kind==='looseHat'?-5:3.5)*hit)+rotate((kind==='looseHat'?11:4)*hit,13,28);
        lower=tr(0,-1.35*hit);
      }
      if(kind==='shaker')t=tr(4*hit*dir,-4*hit*dir)+rotate(dir*11*hit);
      move(top,t,bright);set(tube.g,'transform',lower);
    };
  }else if(kind==='bell'||kind==='bars'||kind==='drops'){
    const n=kind==='bell'?3:parts.length;
    const notes=Array.from({length:n},(_,i)=>spark(parts[i]+(kind==='bell'?parts[i+3]||'':''),3.25));
    retain();
    perform=({i,age,bright,amt,hit})=>{
      const chosen=i%n;
      notes.forEach((note,j)=>{
        const a=kind==='drops'?Math.max(0,sin(age*11-j*1.5))*amt:hit*(chosen===j?1:.12);
        move(note,tr(0,(kind==='drops'?6:kind==='bell'?-7:6)*a),Math.min(1,bright*(1-.24*amt)+a*.6));
      });
    };
  }else if(kind==='viola'||kind==='bow'){
    const shine=travel(parts[0],22,1.9);
    perform=({age,amt,life,dir})=>{
      shine(.5+.41*cos(life*Math.PI)*dir,.79*amt);
      if(kind==='viola'){
        const q=fix(32+amt*sin(age*25)*3.2);
        tube.shape('M9 32Q40 '+q+' 71 32'+parts.slice(1).join(''));
      }else set(body,'transform',rotate(amt*5.3*sin(age*4)));
    };
  }else if(kind==='weave'||kind==='reed'||kind==='tide'){
    const strand=parts.map((item,i)=>travel(item,kind==='weave'?24:18,2.4,i===0?show.neutral:c));
    perform=({amt,clock,age,bend})=>{
      const flow=clock*(kind==='weave'?8:3);
      strand.forEach((draw,i)=>draw((i%2?1:-1)*flow+i*.22,amt*(i?.72:.94)));
      set(body,'transform',kind==='reed'?rotate(-12*bend*amt):scale(1,1+.12*amt*sin(flow*Math.PI)));
    };
  }else if(['star','bloom','wash','tom','sub','pressure','chord','inhale','release','loop','step','pluck','reply'].includes(kind)){
    const shine=travel(parts[0],kind==='sub'?25:18,2.45);
    perform=({amt,hit,age,life,clock,dir})=>{
      const long=['pressure','bloom','inhale','release','chord','sub'].includes(kind);
      const q=long?life:age/.42;
      shine(kind==='reply'||kind==='release'?1-q:kind==='step'?clock*4:q,amt*.89);
      const swell=.5-.5*cos(TAU*life);
      let pose='';
      switch(kind){
        case 'star':pose=rotate(16*amt*sin(age*6))+scale(1+.13*hit);break;
        case 'tom':case 'bloom':pose=scale(1+.09*hit,1-.10*hit);break;
        case 'wash':pose=rotate(8*hit*sin(age*19),40,12);break;
        case 'pressure':case 'sub':pose=scale(1+.05*amt,1+.17*amt*cos(age*8));break;
        case 'inhale':case 'release':pose=scale(1-.24*amt*swell,1+.1*amt*swell);break;
        case 'chord':pose=scale(1+.07*amt*swell,1+.11*amt*swell);break;
        case 'pluck':pose=scale(1,1-.21*hit);break;
        case 'reply':pose=tr(-6*hit,0);break;
        case 'loop':pose=rotate(dir*7*hit);break;
        case 'step':pose=tr(0,3*dir*hit);break;
      }
      set(body,'transform',pose);
    };
  }
  const original=tube.base.getAttribute('d');
  let awake=false,lastRest=-1;
  return (s,bright,energy)=>{
    const strikes=s.gestures?.[id];
    if(!perform||s.reduce||s.idle||!strikes?.length){
      tube.light(bright);
      if(awake||split)reset(bright);
      return;
    }
    let a=0,z=strikes.length;
    const ms=s.t*1000;
    while(a<z){const m=(a+z)>>1;if(strikes[m][0]<=ms)a=m+1;else z=m}
    const i=a-1,n=strikes[i],age=n?(ms-n[0])/1000:Infinity,dur=n?Math.max(.08,(n[1]-n[0])/1000):0;
    const phase=clamp(age/dur),tail=clamp(1-(age-dur)/.29);
    const force=clamp((bright-.085)*3.2)*tail;
    if(force<.008){if(awake||split)reset(bright);tube.light(bright);return}
    awake=true;
    const amt=force*clamp(age/.095+.04),dir=i%2?1:-1;
    const hit=force*Math.exp(-age*9.5)*cos(age*15);
    set(ghost,'opacity',split?.11:Math.max(.14,1-amt*.88));
    tube.light(bright);
    perform({i,dir,age,dur,hit,life:phase,bright,amt,clock:s.clock,bend:s.bend});
  };
  function reset(bright){
    if(!awake && lastRest===bright)return;
    lastRest=bright;awake=false;set(body,'transform','');set(tube.g,'transform','');tube.shape(original);
    set(ghost,'opacity',1);
    for(const g of extra)g.light(0);
    // A split sign has a complete static form even when the player is stopped.
    if(split)perform({i:0,dir:1,age:0,dur:1,hit:0,life:0,bright,amt:0,clock:0,bend:0});
  }
}
