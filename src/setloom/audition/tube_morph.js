/* SPDX-License-Identifier: AGPL-3.0-only */
'use strict';
// A sign can contain disconnected lengths of tubing. Keep each pen lift separate
// so no straight connector can appear between the wing, beak and legs, for example.
function tubeMorph(palette,bindings={},guides={}){
  const mix=(a,b,t)=>a+(b-a)*t, eased=x=>x<=0?0:x>=1?1:x*x*(3-2*x);
  const round=x=>Math.round(x*10)/10;
  const dist=(a,b)=>(a[0]-b[0])**2+(a[1]-b[1])**2;
  const plans=new Map(),pigments=new Map();
  function rgb(s){
    if(!pigments.has(s))pigments.set(s,s.match(/[0-9a-f]{2}/ig).map(x=>parseInt(x,16)));
    return pigments.get(s);
  }
  function dye(a,b,t){
    if(a===b||t===0)return palette[a];
    if(t===1)return palette[b];
    return palette[a].map((s,i)=>{
      const p=rgb(s),q=rgb(palette[b][i]);
      return 'rgb('+p.map((v,j)=>Math.round(Math.sqrt(mix(v*v,q[j]*q[j],t)))).join(' ')+')';
    });
  }
  // The in-house signs use absolute SVG commands. Flatten Beziers with a fixed
  // subdivision, then walk by length so incompatible commands can trade shapes.
  function trace(d,id,line){
    const v=d.match(/[MLCQAZ]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi);
    let n=0,len=0,x=0,y=0;
    const pts=[],at=[];
    function add(X,Y){
      if(pts.length)len+=Math.hypot(X-x,Y-y);
      x=X;y=Y;pts.push([x,y]);at.push(len);
    }
    while(n<v.length){
      const command=v[n++],X=x,Y=y;
      if(command==='M'||command==='L')add(+v[n++],+v[n++]);
      else if(command==='Z')add(...pts[0]);
      else if(command==='Q'||command==='C'){
        const ax=+v[n++],ay=+v[n++],bx=+v[n++],by=+v[n++],c=command==='C';
        const cx=c?+v[n++]:bx,cy=c?+v[n++]:by;
        for(let k=1;k<=12;k++){
          const f=k/12,g=1-f;
          if(c)add(g**3*X+3*g*g*f*ax+3*g*f*f*bx+f**3*cx,g**3*Y+3*g*g*f*ay+3*g*f*f*by+f**3*cy);
          else add(g*g*X+2*g*f*ax+f*f*bx,g*g*Y+2*g*f*ay+f*f*by);
        }
      }else if(command==='A'){
        // The geometric reels draw their halos as two horizontal semicircles.
        const r=+v[n];n+=5;
        const ex=+v[n++],ey=+v[n++],cx=(X+ex)/2,cy=(Y+ey)/2;
        for(let j=1;j<=24;j++){
          const a=(X>ex?0:Math.PI)-j*Math.PI/24;
          add(cx+r*Math.cos(a),cy+r*Math.sin(a));
        }
      }else throw Error('Unrecognised sign command '+command+' in '+d);
    }
    const sample=t=>{
      let lo=0,hi=pts.length-1;
      const pos=len*t;
      while(lo+1<hi){const mid=(lo+hi)>>1;if(at[mid]<pos)lo=mid;else hi=mid}
      const f=(pos-at[lo])/(at[hi]-at[lo]||1);
      return [mix(pts[lo][0],pts[hi][0],f),mix(pts[lo][1],pts[hi][1],f)];
    };
    return {id,d,len,pts,sample,c:line.c,l:line.l,w:line.w,closed:dist(pts[0],pts.at(-1))<1};
  }
  function split(geom){
    return geom.flatMap((g,i)=>g.d.split(/(?=M)/).map((d,k)=>trace(d,i+'.'+k,g)));
  }
  const compare=(a,b,reverse,offset)=>{
    let sum=0;
    for(let k=0;k<=8;k++){
      const f=k/8,r=reverse?1-f:f;
      sum+=dist(a.sample(f),b.sample(offset?(r+offset)%1:r));
    }
    return sum/9;
  };
  function match(a,b){
    let score=Infinity,flip=false,start=0;
    for(const rev of [false,true]){
      const count=a.closed&&b.closed?12:1;
      for(let j=0;j<count;j++){
        const cost=compare(a,b,rev,j/count);
        if(cost<score){score=cost;flip=rev;start=j/count}
      }
    }
    return {a:a.id,b:b.id,flip,start,cost:score+.056*(a.len-b.len)**2};
  }
  function prepare(key,from,to,make){
    // Match a neutral pose once. Re-seeking cannot change stroke partners.
    const A=split(make(from)),B=split(make(to));
    const usedA=new Set(),usedB=new Set(),pairs=[];
    const guide=guides[key],limit=guide?.length??8;
    function accept(pair){
      if(usedA.has(pair.a)||usedB.has(pair.b))return;
      usedA.add(pair.a);usedB.add(pair.b);pairs.push(pair);
    }
    for(const [a,b] of bindings[key]||[])accept(match(A.find(t=>t.id===a),B.find(t=>t.id===b)));
    const anchor=xs=>xs.filter(x=>x.len>33&&x.l>.38).sort((a,b)=>b.len-a.len).slice(0,9);
    const pool=anchor(A).flatMap(a=>anchor(B).map(b=>match(a,b))).sort((a,b)=>a.cost-b.cost);
    for(const p of pool)if(pairs.length<limit)accept(p);
    if(!pairs.length)accept(match(A[0],B[0]));
    if(guide){
      pairs.forEach((p,i)=>{
        p.guide=trace(guide[i],i,{});
        const a=A.find(x=>x.id===p.a),b=B.find(x=>x.id===p.b);
        const reverse=compare(p.guide,a,true,0)<compare(p.guide,a,false,0);
        p.reverse=reverse;
        p.flip=reverse!==(compare(p.guide,b,true,0)<compare(p.guide,b,false,0));
        p.start=0;
      });
    }
    return {pairs,usedA,usedB};
  }
  function unwind(line,f){
    if(f>=1)return line.d;
    if(f<=.005||line.len*f<1)return 'M0 0';
    const n=Math.max(2,Math.ceil(Math.min(96,line.len/3)*f));
    let d='';
    for(let k=0;k<=n;k++){
      const [x,y]=line.sample(k/n*f);
      d+=(k?'L':'M')+round(x)+' '+round(y);
    }
    return d;
  }
  return function bend(from,to,before,after,u,make){
    const key=from+'>'+to;
    if(!plans.has(key))plans.set(key,prepare(key,from,to,make));
    const {pairs,usedA,usedB}=plans.get(key),A=split(before),B=split(after);
    const index=points=>new Map(points.map(p=>[p.id,p]));
    const old=index(A),next=index(B);
    const out=pairs.map(({a,b,flip,start,guide,reverse},i)=>{
      const p=old.get(a),q=next.get(b);
      const lag=i/Math.max(1,pairs.length-1),t=eased((u-.085*lag)/.915);
      const n=Math.min(192,Math.max(32,Math.ceil(Math.max(p.len,q.len)/2.6)));
      let d='';
      const swell=Math.sin(Math.PI*t);
      const influence=guide?1-Math.abs(2*eased(u)-1)**3:0;
      for(let k=0;k<=n;k++){
        const f=k/n,r=flip?1-f:f;
        const P=p.sample(f),Q=q.sample(start?(r+start)%1:r);
        const dx=Q[0]-P[0],dy=Q[1]-P[1];
        // A small lateral bow keeps the glass in motion through the midpoint.
        const curve=.095*swell*(.78+.22*Math.sin(f*Math.PI*2+lag));
        let x=P[0]+dx*t-dy*curve,y=P[1]+dy*t+dx*curve;
        if(guide){
          const G=guide.sample(reverse?1-f:f);
          x=mix(x,G[0]+8*(u-.5),influence);
          y=mix(y,G[1]+(u-.5)*G[0]*.09,influence);
        }
        d+=(k?'L':'M')+round(x)+' '+round(y);
      }
      return {d,ink:dye(p.c,q.c,t),w:mix(p.w,q.w,t),l:mix(p.l,q.l,t)};
    });
    // Secondary lengths wind back into their electrodes, then draw out again.
    // Their light stays on throughout the motion.
    for(const [list,taken,time] of [[A,usedA,1-u],[B,usedB,u]]){
      list.forEach((p,i)=>{
        if(taken.has(p.id))return;
        const f=eased((time-.51-.09*(i%5)/4)/.39);
        out.push({d:unwind(p,f),ink:palette[p.c],w:p.w*(.3+.7*Math.min(1,f*5)),l:p.l});
      });
    }
    return out;
  };
}
