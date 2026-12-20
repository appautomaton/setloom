'use strict';
function attachTracks({transport,track,show,stems,duration,format,reduce}){
  const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
  const rows=track.tracks.slice().sort((a,b)=>a.key-b.key);
  const lanes=[], families=['All',...new Set(rows.map(r=>r.group))];
  const panel=$('#tracks'),bottom=$('.now-bar'),meter=$('#lower-seek'),mode=$('#stage-solo'),skip=$('#next-sound');
  let state=transport.state(),active='',last='',view=false,visible='',lastAt=-1;
  const select=id=>{if(id!==state.option||state.error)return transport.select(id)};
  const full=()=>select('mix');
  const seek=t=>transport.seek(Math.min(duration,Math.max(0,t)));
  const scroll=target=>target.scrollIntoView({behavior:reduce.matches?'instant':'smooth',block:'start'});
  $('#jump-tracks').onclick=()=>scroll(panel);
  $$('.to-stage').forEach(el=>el.onclick=()=>scroll($('#stage')));
  $('.return-mix').onclick=mode.onclick=full;
  $('#lower-play').onclick=()=>transport.toggle();
  meter.max=duration;meter.oninput=()=>seek(+meter.value);
  skip.onclick=()=>seek(+skip.dataset.time);
  function draw(row){
    if(row.el.hidden)return;
    const canvas=row.plot,w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return;
    const dpr=Math.min(2,devicePixelRatio||1);
    canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
    const ctx=canvas.getContext('2d');ctx.scale(dpr,dpr);
    const env=stems[row.key],samples=Math.floor(w/(w<420?1.9:2.75)),dx=w/samples;
    ctx.lineCap='round';ctx.lineWidth=Math.max(1,dx*.61);
    ctx.strokeStyle=row.tint;
    ctx.beginPath();
    for(let i=0;i<samples;i++){
      const f=Math.floor(i*env.length/samples),end=Math.floor((i+1)*env.length/samples);
      let max=0,rms=0;
      for(let j=f;j<end;j++){max=Math.max(max,env[j]);rms+=env[j]*env[j]}
      if(max<5)continue;
      const v=(.54*max+.46*Math.sqrt(rms/Math.max(1,end-f)))/255;
      const y=Math.max(.75,Math.pow(v,.82)*(h*.48-1)),x=(i+.5)*dx;
      ctx.moveTo(x,h*.5-y);ctx.lineTo(x,h*.5+y);
    }
    ctx.stroke();
  }
  function redraw(){lanes.forEach(draw)}
  function icon(row){
    const path=show.signs[row.key];
    if(path)return '<svg class="glyph" viewBox="0 0 80 64" aria-hidden="true"><path d="'+path+'"/></svg>';
    const shapes=[
      'M8 30Q40 5 72 30M16 40Q40 19 64 40M27 50Q40 38 53 50',
      'M17 16L6 28L17 40M63 24L74 36L63 48M30 46L49 18',
      'M13 18H67V46H13ZM23 27H57V37H23Z',
      'M10 48V28L40 11L70 28V48M24 48V34H56V48',
      'M13 50V38A27 27 0 0 1 67 38V50M24 50V38A16 16 0 0 1 56 38V50',
      'M11 34Q20 7 40 30T69 34M11 45Q20 18 40 41T69 45'
    ];
    const fx=shapes[show.fx.indexOf(row.key)]||shapes[0];
    return '<svg class="glyph" viewBox="0 0 80 64" aria-hidden="true"><path d="'+fx+'"/></svg>';
  }
  for(const r of rows){
    const el=document.createElement('div'),activeTint=show.colors[r.key]||(r.key%2?'ice':'iris');
    const tint=show.palette[activeTint][1];el.style.setProperty('--tint',tint);
    el.className='stem';el.dataset.id=r.id;
    el.innerHTML='<button class="stem-label" aria-pressed="false"><span class="ordinal"></span>'+icon(r)+
      '<span class="stem-text"><strong></strong><small></small></span></button>'+
      '<div class="stem-sound"><canvas aria-hidden="true"></canvas><input type="range" min="0" step=".02" value="0"><output hidden></output></div>'+
      '<button class="stem-solo" aria-pressed="false"><svg><use href="#phones"/></svg></button>';
    el.querySelector('strong').textContent=r.name;el.querySelector('small').textContent=r.group;
    el.querySelector('.ordinal').textContent=String(r.key).padStart(2,'0');
    const label=el.querySelector('.stem-label'),button=el.querySelector('.stem-solo');
    const bar=el.querySelector('input'),preview=el.querySelector('output');
    label.title=r.role;bar.max=duration;bar.setAttribute('aria-label','Seek in '+r.name);
    label.onclick=button.onclick=()=>select(state.option===r.id?'mix':r.id);
    bar.oninput=()=>{
      const target=+bar.value;
      select(r.id);seek(target);
    };
    bar.onpointermove=e=>{
      const width=bar.clientWidth,x=Math.min(width,Math.max(0,e.clientX-bar.getBoundingClientRect().left));
      preview.style.left=Math.min(width-24,Math.max(24,x))+'px';preview.textContent=format(duration*x/width);preview.hidden=false;
    };
    bar.onpointerleave=bar.onpointerup=bar.onpointercancel=()=>preview.hidden=true;
    $('#lanes').append(el);lanes.push({...r,el,tint,plot:el.querySelector('canvas'),label,button,bar});
  }
  for(const name of families){
    const b=document.createElement('button');
    b.textContent=name;b.setAttribute('aria-pressed',name==='All');
    b.onclick=()=>{
      for(const btn of $$('.families button'))btn.setAttribute('aria-pressed',b===btn);
      for(const row of lanes)row.el.hidden=name!=='All'&&name!==row.group;
      redraw();
      if($('.track-intro').getBoundingClientRect().bottom<0)$('.track-tools').scrollIntoView({block:'start',behavior:'instant'});
    };
    $('.families').append(b);
  }
  const axis=$('.scale');
  for(let second=0;second<duration;second+=60){
    const tag=document.createElement('span');tag.textContent=format(second);tag.style.left=second/duration*100+'%';axis.append(tag);
  }
  const end=document.createElement('span');end.textContent=format(duration);end.style.right='0';axis.append(end);
  function highlight(){
    const row=lanes.find(l=>l.id===state.option),name=row?row.name:'Full mix';
    active=state.option;
    $('#track-name').textContent=name;
    $('.return-mix').hidden=!row;mode.hidden=!row;
    mode.textContent=row?'Solo · '+name+'   ×':'';
    $('#status').textContent=row?'Soloing '+name:name;
    for(const r of lanes){
      const solo=r===row;r.el.classList.toggle('solo',solo);
      for(const btn of [r.label,r.button]){
        btn.setAttribute('aria-label',solo?'Return to full mix from '+name:'Solo '+r.name);
        btn.setAttribute('aria-pressed',solo);
      }
      r.button.title=solo?'Full mix':'Solo '+r.name;
      r.button.querySelector('use').setAttribute('href',solo?'#wave':'#phones');
    }
    panel.classList.toggle('soloing',!!row);
    if(row)panel.style.setProperty('--selected',row.tint);
  }
  function jumpOverSilence(){
    const row=lanes.find(l=>l.id===state.option);
    skip.hidden=true;if(!row)return;
    const env=stems[row.key],start=Math.floor(state.position/track.interval);
    let next=start;
    while(next<env.length&&env[next]<10)next++;
    if(next-start<1.2/track.interval&&next<env.length)return;
    const first=next===env.length;if(first)next=env.findIndex(x=>x>=10);
    if(next<0)return;
    const at=Math.max(0,next*track.interval-.12);
    skip.hidden=false;skip.dataset.time=at;
    skip.textContent=(first?'First sound · ':'Next sound · ')+format(at);
  }
  function refresh(s,force=false){
    state=s;
    if(active!==state.option){highlight();force=true}
    const action=state.wanted?'Pause':'Play';
    if(last!==action){
      $('#lower-play use').setAttribute('href',state.wanted?'#pause':'#go');
      $('#lower-play').setAttribute('aria-label',action);last=action;
    }
    if(!view&&!force)return;
    if(!force&&s.playing&&performance.now()-lastAt<52)return;
    lastAt=performance.now();
    panel.style.setProperty('--at',s.position/duration*100+'%');
    meter.value=s.position;
    const timestamp=format(s.position);
    if(visible!==timestamp||force||!s.playing){
      $('#position').textContent=state.loading?'Loading…':timestamp+' / '+format(duration);
      visible=state.loading?'':timestamp;
      jumpOverSilence();
    }
    for(const lane of lanes)if(!lane.el.hidden){
      lane.bar.value=s.position;
      const energy=stems[lane.key][Math.floor(s.position/track.interval)]||0;
      lane.el.style.setProperty('--on',(energy/255).toFixed(2));
    }
  }
  function onScroll(){
    const y=panel.getBoundingClientRect().top;
    bottom.hidden=y>Math.max(132,innerHeight*.17);
    const viewing=y<innerHeight-2;
    if(viewing&&!view){view=true;redraw();refresh(state,true)}
    view=viewing;
  }
  addEventListener('scroll',onScroll,{passive:true});
  new ResizeObserver(()=>{redraw();onScroll()}).observe(panel);
  addEventListener('keydown',e=>{if(e.key==='Escape'&&!document.fullscreenElement&&state.option!=='mix')full()});
  onScroll();refresh(state,true);
  return refresh;
}
