'use strict';
// A shared SVG light table. One bounded phosphor pass per bank keeps neighbouring filaments distinct.
function lightTable(container,show){
  const NS='http://www.w3.org/2000/svg', P=show.palette, tau=2*Math.PI;
  const elt=(tag,parent,attrs={})=>{
    const e=document.createElementNS(NS,tag);
    for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);
    parent.appendChild(e);return e;
  };
  const set=(n,k,v)=>n.setAttribute(k,v),clamp=(v,a=0,b=1)=>Math.min(b,Math.max(a,v));
  const fix=x=>Math.round(x*10)/10, point=(cx,cy,r,a)=>[fix(cx+r*Math.cos(a)),fix(cy+r*Math.sin(a))];
  const arc=(x,y,r,a,b)=>'M'+point(x,y,r,a)+'A'+r+' '+r+' 0 '+(b-a>Math.PI?1:0)+' 1 '+point(x,y,r,b);
  const line=(x,y,x1,y1)=>'M'+fix(x)+' '+fix(y)+'L'+fix(x1)+' '+fix(y1);
  const draw=(p,d,stroke,width=1,opacity=1)=>elt('path',p,{d,fill:'none',stroke,'stroke-width':width,'stroke-linejoin':'round','stroke-linecap':'round',opacity});
  const group=(p,x=0,y=0)=>elt('g',p,{transform:'translate('+x+' '+y+')'});
  const txt=(parent,x,y,s,align='middle')=>{const n=elt('text',parent,{x,y,'text-anchor':align,class:'etched'});n.textContent=s;return n};
  function pane(id,vw,vh){
    const svg=elt('svg',container,{class:id,viewBox:'0 0 '+vw+' '+vh});
    const defs=elt('defs',svg), glow=elt('filter',defs,{id:'bloom-'+id,x:'-15%',y:'-15%',width:'130%',height:'130%','color-interpolation-filters':'sRGB'});
    elt('feGaussianBlur',glow,{in:'SourceGraphic',stdDeviation:3.05,result:'soft'});
    elt('feGaussianBlur',glow,{in:'SourceGraphic',stdDeviation:1.05,result:'tight'});
    const merge=elt('feMerge',glow);
    for(const input of ['soft','soft','tight'])elt('feMergeNode',merge,{in:input});
    const unlit=group(svg),g=group(svg);
    g.id='tubes-'+id;g.setAttribute('data-glass','');
    const halo=elt('use',svg,{href:'#'+g.id,filter:'url(#bloom-'+id+')',opacity:'.41','pointer-events':'none'});
    svg.insertBefore(halo,g);
    return {svg,unlit,g,id};
  }
  const narrow=matchMedia('(max-width:720px) and (orientation:portrait), (max-aspect-ratio:4/5) and (min-height:700px)');
  let serial=0;
  const glass=(parent,d,c,w=4,strength=1)=>{
    const g=group(parent), palette=P[c],id='tube'+serial++;
    const base=draw(g,d,palette[0],w*1.5,.35);base.id=id;
    const tint=(stroke,width,opacity)=>elt('use',g,{href:'#'+id,'stroke-width':width,stroke,opacity});
    // Width and paint on the referenced glass path are inherited from its shells.
    base.removeAttribute('stroke');base.removeAttribute('stroke-width');base.removeAttribute('opacity');
    set(g,'stroke',palette[0]);set(g,'stroke-width',w*1.47);
    const tube=tint(palette[1],w,1),core=tint(palette[2],w*.52,1);
    let last=-1;
    const light=n=>{const v=Math.round(clamp(n)*80);if(v!==last){last=v;set(g,'opacity',v/80)}};
    light(strength);
    let ink=palette,gauge=w;
    function paint(p,width){
      if(ink!==p){
        set(g,'stroke',p[0]);set(tube,'stroke',p[1]);set(core,'stroke',p[2]);ink=p;
      }
      if(gauge!==width){
        set(g,'stroke-width',width*1.47);set(tube,'stroke-width',width);set(core,'stroke-width',width*.52);gauge=width;
      }
    }
    return {g,base,tube,core,light,paint,shape:s=>set(base,'d',s)};
  };
  const dial=(parent,r,a,b,count,step,minor,major)=>{
    let fine='',bold='';
    for(let i=0;i<count;i++){
      const th=a+(b-a)*i/(count-1),thick=i%step===0;
      const d='M'+point(0,0,r,th)+'L'+point(0,0,r+(thick?major:minor),th);
      if(thick)bold+=d;else fine+=d;
    }
    draw(parent,fine,'#88929a',1,.32);draw(parent,bold,'#bdc3c3',1.4,.52);
  };
  function lightPad(p,id,x,y,w,h){
    const c=show.colors[id], sw=P[c];
    const shell=group(p.unlit,x,y),lit=group(p.g,x,y);
    const wide=w/h>1.38;
    elt('rect',shell,{width:w,height:h,rx:wide?9:13,fill:'#111417',stroke:'#33373b','stroke-width':1.05});
    const wash=elt('rect',shell,{x:1,y:1,width:w-2,height:h-2,rx:wide?8:12,fill:sw[0],opacity:.06});
    const size=wide?Math.min(w/93,h/79):Math.min(w/96,h/98);
    const scale='translate('+w/2+' '+h/2+') scale('+size+') translate(-40 -32)';
    const a=group(shell),b=group(lit);a.setAttribute('transform',scale);b.setAttribute('transform',scale);
    const d=show.signs[id];
    draw(a,d,'#394047',4.3,.72);
    set(lit,'data-pad',id);set(lit,'data-motion',show.motions?.[id]||'');
    const motion=articulatePad({id,d,b,c,glass,group,set,fix,line,clamp,show,ghost:a});
    const edge=glass(lit,line(w*.41,h-3,w*.59,h-3),c,1.15,.4);
    return (s,side)=>{
      const value=s.e[id], bright=s.idle?(.52+.20*Math.cos(id*3.4)):(.057+1.12*value)*side;
      const hit=s.idle?0:Math.max(0,value-.52)*side;
      set(wash,'stroke',sw[1]);set(wash,'stroke-width',1.6);
      motion(s,bright,value);edge.light(s.idle?.16:Math.max(0,(value-.32)*.9)*side);
      set(wash,'opacity',s.idle?.029:fix(13*value*side+13*hit)/100);

    };
  }
  function wheel(p,side){
    const left=side===0, colors=left?show.left:show.right;
    const cx=250,cy=221;
    const casing=group(p.unlit,cx,cy), g=group(p.g,cx,cy);
    let compact=null;
    // The index is fixed to bar position. Its light advances in sixteenth-note steps.
    dial(casing,198,0,tau,193,12,3.6,10);
    for(const r of [192,173,164]){
      elt('circle',casing,{r,stroke:'#384147','stroke-width':.85,fill:'none',opacity:.82});
    }
    const gates=[],strokes=[];
    for(let j=0;j<16;j++){
      const a=tau*j/16-Math.PI/2;
      const d=arc(0,0,183,a+.029,a+tau/16-.029);
      draw(casing,d,'#282e31',5.5);
      gates.push(glass(g,d,colors[Math.floor(j/8)],3.5));
    }
    for(let j=0;j<4;j++){
      const a=tau*j/4-Math.PI/2,d=arc(0,0,161,a+.045,a+Math.PI*.5-.045);
      draw(casing,d,'#282e31',2.4);
      strokes.push(glass(g,d,colors[1],1.35));
    }
    const field=group(g);
    const reels=performReels({field,show,left,colors,glass,group,set,fix,elt});
    const index=glass(g,'M0 -193L0 -174',show.neutral,3.4);
    const echoes=left||show.library?[]:[0,1,2].map(()=>glass(field,'M0 0',show.neutral,1.8,0));
    return s=>{
      if(compact!==narrow.matches){
        compact=narrow.matches;
        const pose=compact?'translate(250 201) scale('+(250/220)+')':'translate(250 221)';
        set(casing,'transform',pose);set(g,'transform',pose);
      }
      const {t,v,clock,idle}=s,z=left?s.l:s.r;
      const phase=t*.49,step=clock*16,air=v.air,e=left?v.kick:v.current;
      // Three real glass attacks in the opening become only two at the shore.
      echoes.forEach((ring,i)=>{
        const elapsed=s.rings[i];
        if(elapsed==null||idle){ring.light(0);return}
        const q=clamp(elapsed/2.36);
        const radius=fix(19+143*(1-(1-q)**2));
        ring.shape(arc(0,0,radius,-1.52,4.661));
        ring.light(.88*((1-q)**1.84));
      });
      // Pass an arrival around the existing rims, leaving the mixer unobstructed.
      const relay=show.library?.crossing(s);
      const push=relay==null?0:Math.max(0,Math.sin(Math.PI*clamp(2*relay-side)));
      const force=left?v.bass:v.horn;
      for(let j=0;j<16;j++){
        const k=((left?step:step*1.0001)-j+16000)%16;
        const pulse=Math.exp(-k*.79);
        const on=left?(j%4===0?v.kick:j%2===0?v.hats:v.skin):j%2?v.current:v.bell;
        gates[j].light(idle?(j%4===0?.75:j%3===0?.19:.35):z*(.045+.37*on+.75*pulse)+push*.43*Math.exp(-(((j-(left?4:12))/2.2)**2)));
      }
      strokes.forEach((a,i)=>{
        const suspended=!left&&i===0?.39*s.held:0;
        a.light(idle?.62:Math.max(suspended,z*(.18+.41*force+.22*Math.sin(phase+i*1.57))));
      });
      set(index.g,'transform','rotate('+fix((clock%1)*360)+')');index.light(idle?.9:z*(.46+.54*e));
      reels(s);
    };
  }
  function wing(side,mode){
    const layer=pane(side?'right':'left',500,608);
    const deck=mode==='decks',anim=deck?wheel(layer,side):null;
    const pads=deck?show.banks[side]:show.grids[side];
    const signals=pads.map((id,j)=>lightPad(layer,id,16+(j%4)*119,(deck?454:19)+Math.floor(j/4)*(deck?74:145),109,deck?63:132));
    return s=>{
      if(anim)anim(s);
      const f=side?s.r:s.l;
      signals.forEach(update=>update(s,f));
    };
  }
  function bridge(){
    const center=pane('mixer',318,608);
    const {svg,unlit,g}=center;
    const panel=(x,y)=>({a:group(unlit,x,y),b:group(g,x,y)});
    const top=panel(159,90),bus=panel(159,308),base=panel(159,521);
    const amber=show.center,neutral=show.neutral;
    function orient(){
      const mobile=narrow.matches;
      set(svg,'viewBox',mobile?'0 0 690 346':'0 0 318 608');
      for(const p of [top,base]){
        for(const pair of [p.a,p.b]){
          [...pair.children].forEach((node,k)=>set(node,'transform',mobile?'translate(0 '+(k?74:-74)+')':'translate('+(k?68:-68)+' 0)'));
        }
        for(const text of p.a.querySelectorAll('text'))text.style.fontSize=mobile?'14px':'10px';
      }
      const poses=mobile?['translate(101 165) scale(1.14)','translate(345 173) scale(1.08)','translate(589 165) scale(1.14)']:
        ['translate(159 90)','translate(159 308)','translate(159 521)'];
      [top,bus,base].forEach((part,i)=>[part.a,part.b].forEach(n=>set(n,'transform',poses[i])));
    }
    const dials=[];
    for(let k=0;k<4;k++){
      const panel=k<2?top:base, x=k%2?68:-68;
      const shell=group(panel.a,x,0),p=group(panel.b,x,0);
      const start=.74*Math.PI,end=2.26*Math.PI;
      dial(shell,46,start,end,29,7,3,7);
      draw(shell,arc(0,0,38,start,end),'#373d40',4);
      elt('circle',shell,{r:28.5,fill:'#0f1215',stroke:'#45494b','stroke-width':.9});
      const track=glass(p,'M1 0H2',k<2?(k===0?show.left[1]:show.right[0]):neutral,3.1);
      const dot=glass(p,'M0 -25V-10',neutral,3.25);
      const labels=show.dialNames;
      txt(shell,0,57,labels[k]);
      dials.push(s=>{
        const amt=s.idle?[.65,.82,.35,.52][k]:s.filter[k];
        const a=start+(end-start)*(.03+amt*.94);
        track.shape(arc(0,0,38,start,a));
        set(dot.g,'transform','rotate('+fix(a*57.2958+90)+')');
        const strength=s.idle?.69:s.m*(.35+.64*[s.v.bass,s.v.current,s.v.air,s.v.horn][k]);
        track.light(strength);dot.light(strength);
      });
    }
    const faders=[];
    for(let j=0;j<2;j++){
      const x=j?98:-98,a=group(bus.a,x,0),b=group(bus.b,x,0);
      draw(a,'M0 -119V119','#292e33',6);draw(a,'M0 -119V119','#090b0e',2);
      let marks='';
      for(let k=0;k<=20;k++)marks+=line(j?9:-9,k*11.9-119,(j?1:-1)*(k%5===0?23:15),k*11.9-119);
      draw(a,marks,'#6f777b',1,.8);
      const trail=glass(b,'M0 111V-8',amber,2.35),knob=group(b);
      const cap=glass(knob,'M-17 -6H17Q20 -6 20 -3V3Q20 6 17 6H-17Q-20 6 -20 3V-3Q-20-6 -17 -6Z',neutral,2.05);
      const filament=glass(knob,'M-12 0H12',amber,2.4);
      faders.push(s=>{
        const y=fix(118-236*(s.idle?[.72,.59][j]:s.rides[j]));
        set(knob,'transform','translate(0 '+y+')');trail.shape(line(0,118,0,y+10));
        const intensity=s.idle?.81:s.m*(.51+.45*(j?s.v.horn:s.v.bass));
        trail.light(intensity*.65);cap.light(intensity);filament.light(intensity);
      });
    }
    // Six spatial buses, each with its own decay. The two banks mirror one another.
    const echoes=[];
    for(let j=0;j<6;j++){
      const x=(j-2.5)*17.5;
      const d=Array.from({length:31},(_,k)=>line(x-3.2,114-k*7.6,x+3.2,114-k*7.6));
      draw(bus.a,d.join(''),'#343638',2.25);
      const col=glass(bus.b,d.join(''),j===2||j===3?amber:neutral,2.15);
      echoes.push(s=>{
        const e=s.e[show.fx[j]],n=s.idle?[10,17,23,21,14,8][j]:Math.round((4+e*27)*s.m);
        col.shape(d.slice(0,n).join('')||'M0 0');
        col.light(s.idle?.60:s.m*(.21+e*.74));
      });
    }
    orient();
    return {orient,render(s){
      [...dials,...echoes,...faders].forEach(fn=>fn(s));
    }};
  }
  const animators=[];
  let mid=null;
  return {
    mount(mode){
      container.replaceChildren();animators.length=0;serial=0;
      animators.push(wing(0,mode));mid=bridge();animators.push(wing(1,mode));
    },
    resize(){mid?.orient()},
    paint(s){animators.forEach(fn=>fn(s));mid.render(s)}
  };
}
