// SPDX-License-Identifier: AGPL-3.0-only
import assert from 'node:assert/strict';
export default async function({call,run,dim,snap,delay,requests,errors}){
  const state=()=>run(`(()=>{const a=document.querySelector('audio');return {t:a.currentTime,duration:a.duration,seek:a.seeking,ended:a.ended,paused:a.paused,mute:a.muted,src:a.currentSrc.split('/').pop(),n:document.querySelectorAll('audio').length,err:a.error?.message||'',chips:document.querySelectorAll('[data-glass]').length}})()`);
  const seek=async t=>{await run("document.querySelector('#seek').value="+t+"; document.querySelector('#seek').dispatchEvent(new Event('input'))");await delay(100)};
  const click=async el=>{await run(`document.querySelector('${el}').click()`);await delay(160)};
  const modes=async name=>{await run(`location.hash='${name}'`);await delay(160)};
  const start=await state();
  if(process.argv[2]==='abstract')assert(await run("document.documentElement.dataset.show==='altum'"));
  else assert(await run("location.protocol==='file:'&&!location.search&&document.documentElement.dataset.show==='miami'&&!!document.querySelector('#file-mix')&&!!document.querySelector('[data-reel=coupe]')&&!!document.querySelector('[data-reel=flamingo]')"));
  assert(start.paused&&start.t===0&&start.n===1&&start.chips===3);
  assert([...requests].filter(n=>n.endsWith('.mp3')).every(path=>path==='mix.mp3'));
  assert(!(await run('/[\\u3400-\\u9fff]/.test(document.body.innerText)')));
  await seek(108.39);await click('#play');
  let a=await state();
  for(let i=0;i<55&&a.t<=108.5;i++){await delay(35);a=await state()}
  assert(!a.paused&&a.t>108.5&&a.t<110,JSON.stringify(a));
  await modes('pads');const b=await state();assert(b.t>a.t&&b.t<a.t+1&&!b.paused);
  await click('#speaker');assert((await state()).mute);await click('#speaker');
  await modes('decks');await click('#play');assert((await state()).paused);
  console.log('One master, same playhead, layout changed during playback',a.t,b.t);
  await seek(263.8);await click('#play');
  console.log('Headless animation sample',await run(`new Promise(resolve=>{const dt=[];let t0=performance.now(),prev=t0;
   const tick=t=>{dt.push(t-prev);prev=t;if(t-t0<1800)requestAnimationFrame(tick);else resolve([dt.length,Math.round(dt.sort((a,b)=>a-b)[Math.floor(dt.length*.5)])])};requestAnimationFrame(tick)})`));
  await delay(510);await snap('mid-show');await click('#play');
  let stayed=(await state()).t;await delay(220);assert.equal((await state()).t,stayed);
  const poses=[];
  for(const t of [0,1.3,18,31,65.2,92.91,105.3,108.4,139.5,170.3,218,231.3,232.56,252.8,264.3,273.12,286,317.3,325.3,332.96,333.33,340.61]){
    await seek(t);
    const measure=await run(`[...document.querySelectorAll('g[data-glass] g[opacity]')].reduce((s,e)=>s+(+e.getAttribute('opacity'))**2,0)`);
    poses.push([t,Math.round(measure*10)/10]);
  }
  console.log('Relative light at section boundaries',JSON.stringify(poses));
  await seek(339.22);console.log('Near end',await state());await click('#play');await delay(1900);for(let n=0;n<12&&!(await state()).paused;n++)await delay(500);console.log('End',await state());assert((await state()).paused);assert(Math.abs((await state()).t-340.645167)<.05);
  await click('#play');assert((await state()).t<1);await click('#play');
  await seek(145);
  for(const [w,h] of [[320,568],[375,667],[390,844],[414,896],[768,1024],[844,390],[932,430],[1024,768],[1280,720],[1440,900],[1920,1080]]){
    await dim(w,h,w<1024);
    const m=await run(`[innerWidth,innerHeight,document.documentElement.scrollWidth,Math.ceil(document.querySelector('#stage').getBoundingClientRect().height),...['header','#instrument','footer'].map(s=>{let a=document.querySelector(s).getBoundingClientRect();return [a.x,a.y,a.right,a.bottom].map(Math.round)})]`);
    console.log(w,h,JSON.stringify(m));assert(m[0]>=m[2]-1&&m[1]>=m[3]-1);
  }
  assert.equal(errors.length,0);console.log('OK');
}
