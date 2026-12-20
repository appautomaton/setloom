'use strict';
// Three bands pick up the hue and footprint of the subject above the water.
// A common wave moves through both panes with a slight delay on the right.
function coastalStage({field,show,left,glass,group,set,fix,elt}){
  const defs=field.ownerSVGElement.querySelector('defs'),key=left?'west':'east';
  const windowId='window-'+key;
  const clip=elt('clipPath',defs,{id:windowId,clipPathUnits:'userSpaceOnUse'});
  elt('circle',clip,{r:155});
  set(field,'clip-path','url(#'+windowId+')');
  const {sin,cos,PI}=Math,T=2*PI, clamp=x=>Math.max(0,Math.min(x,1));
  const xy=(x,y)=>fix(x)+' '+fix(y), tr=(x,y)=>'translate('+xy(x,y)+')';
  function layer(bank,which){
    const id=key+'-'+which;
    const backdrop=group(bank.root),shapes=group(bank.root),water=group(bank.root);
    shapes.id='scene-'+id;
    const rim=glass(water,'M0 0',left?'sorbet':'pool',1.65,0);
    const tide=Array.from({length:3},(_,i)=>glass(water,'M0 0','pool',2.05-i*.18,0));
    set(water,'data-surface','');
    // The sunrise begins below the horizon.
    const frame=elt('clipPath',defs,{id:'sky-'+id});
    const sky=elt('rect',frame,{x:-170,y:-170,width:340,height:340});
    const runway=Array.from({length:7},(_,j)=>glass(backdrop,'M0 0',j%2?'pool':'guava',j>3?2.7:2,0));
    const projection=Array.from({length:7},(_,j)=>glass(backdrop,'M0 0',j%2?'pool':'sorbet',1.65,0));
    function pose(name,q,s){
      const {surface:y,crest}=q,a=T*q.phase;
      let size=.96+.025*sin(a)+.018*s.register,dx=0,dy=0,tilt=0;
      const atWater={flamingo:99,palms:48,sundown:46,hotel:83,lookout:85,fountain:95,spire:100,fan:92};
      const shoreline=atWater[name];
      if(shoreline!==undefined){
        if(name==='palms')size=.96+.14*(.5+.5*sin(a*.5));
        if(name==='hotel')size=.91+.086*crest+.03*sin(a);
        if(name==='sundown')size=.99+.08*sin(a*.5);
        dy=y-shoreline*size;
      }
      if(name==='sundown')dy-=20;
      if(name==='angelfish'){dy=-8+9*sin(a);size=.87+.13*cos(a);tilt=-7*cos(a)}
      if(name==='coupe'){
        size=.95+.052*sin(a*.5)+.063*q.launch;
        dx=-9*cos(a)-10*q.launch;dy=2+4*sin(a*.5);
      }
      if(name==='nightdrive'){
        size=1+.08*crest;dy=1.4*sin(2*a);tilt=(1+crest*3)*sin(a)+s.bend*5;
      }
      if(q.idle){size=.99;dx=0;tilt=0;if(name==='coupe')dy=0}
      const anchor=name==='palms'?-66*size:name==='flamingo'?-14*size:0;
      return {size,dx,dy,tilt,anchor,sea:shoreline===undefined?0:1};
    }
    function apply(name,q,s,from=name,mix=1){
      const {phase,flow,surface:y,signal,crest,still}=q;
      const a=T*phase,accent=left?s.v.kick:s.v.horn;
      const entrance=q.b<3?clamp((q.b-.93)/1.8):1;
      const at=pose(name,q,s);
      if(from!==name){
        const was=pose(from,q,s);
        for(const key of Object.keys(at))at[key]=was[key]+(at[key]-was[key])*mix;
      }
      const {size,dx,dy,tilt,anchor,sea}=at;
      set(shapes,'transform',tr(dx,dy)+' rotate('+fix(tilt)+') scale('+size.toFixed(4)+')');
      const sun=(name==='sundown'?mix:0)+(from==='sundown'?1-mix:0);
      if(sun>0){
        set(sky,'height',fix(170+(y-dy)/size+180*(1-sun)));
        set(shapes,'clip-path','url(#sky-'+id+')');
      }else shapes.removeAttribute('clip-path');
      set(water,'display',sea>0?'inline':'none');
      if(sea<=0){
        for(const tube of [rim,...tide]){tube.shape('M0 0');tube.light(0)}
      }else{
        const span=sea*(1-still), primary=left?'sorbet':'hibiscus',secondary=left?'lagoon':'pool';
        const glint=.5+.5*cos(2*a);
        const extent=Math.min(107,Math.sqrt(151**2-y**2)-6)*span;
        rim.shape('M'+xy(-extent,y)+'Q'+xy(0,y+1.2*sin(a))+' '+xy(extent,y));
        rim.light(span*(.30+.10*signal+.085*glint));
        tide.forEach((tube,j)=>{
          // The bell travels down the existing strokes without drawing extra rings.
          let chime=0;
          if(!left)for(const t of q.ring)chime=Math.max(chime,Math.exp(-(((t-.14*j-.08)/.13)**2)));
          const angle=2*a-j*.78,yy=y+11+11.7*j+1.3*sin(angle);
          const dx=anchor*(.79-j*.09)+8*sin(angle)+5*cos(1.5*a+j);
          const width=(name==='palms'?42:54)*(1-.28*j)+5*cos(angle)+8*chime;
          const r=span*Math.max(0,Math.min(width,Math.sqrt(151**2-yy**2)-Math.abs(dx)-4));
          const swell=(3+1.05*crest+.85*chime)*sin(angle+.8);
          tube.shape('M'+xy(dx-r,yy)+'C'+xy(dx-r*.34,yy-swell)+' '+xy(dx+r*.34,yy+swell)+' '+xy(dx+r,yy));
          tube.paint(show.palette[j===1?secondary:primary],2.05-.18*j);
          tube.light(span*(.56-.125*j)*(.80+.19*glint+.25*q.shimmer+.6*chime));
        });
      }
      const car=name==='coupe',chase=name==='nightdrive';
      const arrive=from===name?1:clamp(2*mix-1);
      if(car||chase){
        runway.forEach((streak,i)=>{
          const f=((flow*(i<4?1:.5)+i*.276+3)%1+1)%1;
          let d;
          if(car){
            const x=f*420-220;
            const yy=i<4?60+13*i:-65-12*(i-4);
            d='M'+xy(x-51,yy)+'h'+fix(48+34*f);
          }else{
            const z=f*f,side=i%2?1:-1,X=side*(72+z*136),Y=-38+z*125;
            d='M'+xy(X,Y)+'l'+xy((8+z*25)*side,7+25*z);
          }
          streak.shape(d);streak.light(arrive*sin(f*PI)**1.7*(i<4?.74:.34)*(.74+.24*accent));
        });
      }else runway.forEach(t=>{t.shape('M0 0');t.light(0)});
      const sweep=(name==='hotel'||name==='spire')&&(crest>0||q.b>116&&q.b<125);
      projection.forEach((ray,i)=>{
        if(!sweep){ray.shape('M0 0');ray.light(0);return}
        const angle=(i-3)*(.139+.104*(.5+.5*sin(a)))+.24*sin(a*.5);
        const ox=3*(i-3),oy=-43;
        ray.shape('M'+xy(ox,oy)+'L'+xy(ox+166*sin(angle),oy-166*cos(angle)));
        ray.light(arrive*(.23+.5*crest)*(1-still)*(.62+.36*cos(a*3-i*.76)));
      });
      // Let the first three chimes switch on the two independent light fields.
      if(q.b<3&&!q.idle&&mix===1){
        const advance=clamp(.14+.74*entrance+.15*s.rings.length);
        bank.lines.forEach((line,i)=>{
          const v=left&&i<5?clamp(.05+(s.t-i*.18)*4):clamp(advance*1.6-i*.033);
          const len=100*v;
          set(line.base,'pathLength',100);
          set(line.g,'stroke-dasharray',len.toFixed(2)+' 105');
        });
        bank.drawing=true;
      }else if(bank.drawing){
        bank.lines.forEach(line=>line.g.removeAttribute('stroke-dasharray'));
        bank.drawing=false;
      }
    }
    return {shapes,apply};
  }
  return {layer};
}
