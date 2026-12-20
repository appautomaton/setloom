(() => {
  const $=q=>document.querySelector(q),data=SetloomAudition.read(),track=data.presentation;
  const transport=makePlayer($('#audition-audio'),data.session,track.indices);
  const duration=data.session.options[0].duration,root=document.documentElement;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const previewTheme=new URLSearchParams(location.search).get('show');
  const theme=['miami','altum'].includes(previewTheme)?previewTheme:(track.defaultTheme||'altum');
  root.dataset.show=theme;
  if(theme==='miami'){
    Object.assign(SHOW.palette,MIAMI.palette);
    Object.assign(SHOW,{library:MIAMI,reels:MIAMI.scenes,marquee:MIAMI.marquee,left:['guava','sorbet','papaya'],right:['lagoon','pool','dusk'],center:'sorbet'});
  }
  const desk=lightTable($('#instrument'),SHOW);
  const decode=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
  const series=v=>Object.fromEntries(Object.entries(v).map(([k,d])=>[k,decode(d)]));
  const stems=series(track.energy), sweeps=series(track.sweeps), bend=decode(track.bend);
  const clamp=t=>Math.max(0,Math.min(1,t));
  const S=(x,a,b)=>{const k=clamp((x-a)/(b-a));return k*k*(3-2*k)};
  function interp(a,t){
    const k=Math.max(0,Math.min(a.length-1.001,t/track.interval)),j=Math.floor(k);
    return (a[j]+(a[j+1]-a[j])*(k-j))/255;
  }
  function curve(rows,x){
    const n=rows.findIndex(r=>r[0]>=x);
    if(n<=0)return rows[n===0?0:rows.length-1].slice(1);
    const l=rows[n-1],r=rows[n],k=S(x,l[0],r[0]);
    return l.slice(1).map((v,j)=>v+(r[j+1]-v)*k);
  }
  const tformat=t=>SetloomAudition.formatTime(t>=duration-.05?Math.round(duration):t);
  function score(t,idle){
    const clock=t*track.bpm/240,bar=clock+1,e=[],v={};
    for(const [id,a] of Object.entries(stems))e[id]=idle?.6:interp(a,t);
    for(const [k,ids] of Object.entries(SHOW.signals))v[k]=Math.max(...ids.map(id=>e[id]));
    const [power,left,right,bridge,register]=curve(SHOW.scenes,bar);
    const [a,b,c,d]=SHOW.held;
    const held=idle?0:S(bar,a,b)*(1-S(bar,c,d));
    const filter=SHOW.filters.map(id=>interp(sweeps[id],t));
    const rides=curve(SHOW.rides,bar);
    const value=(f,k)=>idle?1:Math.min(1,power*f*(.78+.66*k));
    const rings=(track.rings||[]).filter(x=>x<=t&&x>t-2.36).slice(-3).map(x=>t-x);
    return {t,clock,bar,e,v,held,idle,rides,filter,rings,gestures:track.gestures,reduce:reduced.matches,register:idle?.6:register,bend:idle?0:(interp(bend,t)*255-127)/126,
      l:value(left,Math.max(v.kick,v.bass,v.hats,v.skin)),
      r:value(right,Math.max(v.bow,v.current,v.horn,v.bell,v.hold,v.air)),
      m:value(bridge,Math.max(v.space,.47))};
  }
  for(const [k,v] of Object.entries({bg:SHOW.palette.paper,ink:SHOW.palette.type,light:SHOW.palette[SHOW.center][2]}))root.style.setProperty('--'+k,v);
  const lightPalette = {warm: SHOW.center, cool: SHOW.right[0], mist: SHOW.right[2]};
  for (const [role, key] of Object.entries(lightPalette)) {
    SHOW.palette[key].forEach((color,i)=>root.style.setProperty('--'+role+'-'+i,color));
  }
  // Only the lettering and timeline change colour. The playback controls
  // retain their fixed amber / mint status colours.
  const frameEls=[$('header'),$('.timeline')];
  const tones=(SHOW.marquee||[[1,SHOW.center,SHOW.neutral,SHOW.right[0]]]).map(([at,...colors])=>[
    at,...colors.flatMap(k=>SHOW.palette[k].flatMap(hex=>hex.match(/[0-9a-f]{2}/ig).map(n=>parseInt(n,16))))
  ]);
  const roles=['warm','middle','cool'];
  let hueStep=-1;
  function lightFrame(t){
    const sample=Math.round(t*12);
    if(sample===hueStep)return;
    hueStep=sample;
    const tone=curve(tones,sample*track.bpm/2880+1);
    for(let i=0;i<9;i++){
      const name='--'+roles[Math.floor(i/3)]+'-'+i%3;
      const color='rgb('+tone.slice(i*3,i*3+3).map(Math.round).join(' ')+')';
      for(const el of frameEls)if(el.style.getPropertyValue(name)!==color)el.style.setProperty(name,color);
    }
  }
  $('.credit p').textContent=SHOW.artist;
  const seek=$('#seek'),play=$('#play'),vol=$('#volume'),fs=$('#fullscreen'),speaker=$('#speaker');
  const setIcon=(el,name,label)=>{el.querySelector('use').setAttribute('href','#'+name);el.setAttribute('aria-label',label)};
  let state=transport.state(),last=-1,started=false,quiet=null,frameT=-100,prevVol=-1,prevTime='',nextMode='';
  const refreshTracks=attachTracks({transport,track,show:SHOW,stems,duration,format:tformat,reduce:reduced});
  let onStage=true;
  new IntersectionObserver(entries=>{
    onStage=entries[0].isIntersecting;
    if(onStage)paint(true);
  }).observe($('#performance'));
  const wake=()=>{
    clearTimeout(quiet);document.body.classList.remove('quiet');
    if(state.wanted)quiet=setTimeout(()=>document.body.classList.add('quiet'),2200);
  };
  function paint(force){
    if(document.hidden||!onStage)return;
    const now=performance.now(),t=state.position;
    if(!force&&now-frameT<(reduced.matches?420:12))return;
    frameT=now;
    if(!force&&Math.abs(last-t)<.005)return;
    last=t;lightFrame(t);
    desk.paint(score(t,!started&&t<.04));
  }
  function mount(){
    const mode=location.hash==='#pads'?'pads':'decks';
    if(mode===nextMode)return;
    nextMode=mode;
    for(const button of document.querySelectorAll('nav a')){
      if(button.hash==='#'+mode)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');
    }
    desk.mount(mode);paint(true);wake();
  }
  function show(s){
    const changed=s.wanted!==state.wanted;
    state=s;refreshTracks(s);if(s.wanted||s.position>.04)started=true;
    if(changed||prevTime===''){
      document.body.classList.toggle('playing',s.wanted);
      setIcon(play,s.wanted?'pause':'go',s.wanted?'Pause':'Play');wake();
    }
    const volume=s.muted?0:s.volume;
    if(volume!==prevVol){
      setIcon(speaker,volume>0?'sound':'mute',volume>0?'Mute':'Unmute');
      vol.value=volume;vol.style.setProperty('--v',volume*100+'%');prevVol=volume;
    }
    if(s.error){$('#error').textContent=s.error;$('#error').hidden=false}
    else $('#error').hidden=true;
    const tt=tformat(s.position);
    if(tt!==prevTime){$('#time').textContent=tt;seek.setAttribute('aria-valuetext',tt+' of '+tformat(duration));prevTime=tt}
    seek.value=s.position;
    $('.timeline').style.setProperty('--progress',clamp(s.position/duration)*100+'%');
    paint(changed||!s.playing);
  }
  play.onclick=()=>transport.toggle();
  seek.max=duration;seek.oninput=()=>transport.seek(+seek.value);
  $('.duration').textContent=tformat(duration);
  const hover=$('.timeline output');
  function preview(p){
    hover.hidden=false;
    hover.style.left='clamp(20px,'+p*100+'%,calc(100% - 20px))';
    hover.textContent=tformat(p*duration);
  }
  seek.addEventListener('input',()=>preview(+seek.value/duration));
  seek.addEventListener('blur',()=>hover.hidden=true);
  seek.addEventListener('pointercancel',()=>hover.hidden=true);
  $('.timeline').onpointermove=ev=>{
    const r=seek.getBoundingClientRect(),p=clamp((ev.clientX-r.left)/r.width);
    preview(p);
  };
  $('.timeline').onpointerleave=$('.timeline').onpointerup=()=>hover.hidden=true;
  speaker.onclick=()=>{
    if(!state.volume){transport.media.muted=false;transport.setVolume(.8)}
    else transport.media.muted=!transport.media.muted;
  };
  vol.oninput=()=>{transport.media.muted=false;transport.setVolume(+vol.value)};
  if(!document.fullscreenEnabled&&!document.webkitFullscreenEnabled)fs.hidden=true;
  fs.onclick=async()=>{
    try{
      if(document.fullscreenElement||document.webkitFullscreenElement)await (document.exitFullscreen||document.webkitExitFullscreen).call(document);
      else await (root.requestFullscreen||root.webkitRequestFullscreen).call(root);
    }catch{fs.hidden=true}
  };
  const onfs=()=>{const on=document.fullscreenElement||document.webkitFullscreenElement;
    setIcon(fs,on?'shrink':'expand',on?'Exit fullscreen':'Enter fullscreen')};
  document.addEventListener('fullscreenchange',onfs);document.addEventListener('webkitfullscreenchange',onfs);
  addEventListener('keydown',e=>{
    wake();if(e.ctrlKey||e.altKey||e.metaKey||e.target.matches('input'))return;
    if(e.code==='Space'&&!e.target.matches('button,a')){e.preventDefault();if(!e.repeat)transport.toggle()}
    if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();transport.seek(state.position+(e.key==='ArrowRight'?5:-5))}
  });
  for(const type of ['pointerdown','pointermove','focusin'])addEventListener(type,wake,{passive:true});
  addEventListener('hashchange',mount);
  addEventListener('resize',()=>{desk.resize();paint(true)});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)show(transport.state())});
  reduced.addEventListener('change',()=>paint(true));
  mount();transport.subscribe(show);$('#fallback').hidden=true;
})();
