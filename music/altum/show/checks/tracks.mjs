// SPDX-License-Identifier: AGPL-3.0-only
import assert from 'node:assert/strict';
export default async function({call,run,dim,snap,delay,requests,errors}){
  const state=()=>run(`(()=>{const a=document.querySelector('audio');return {t:a.currentTime,d:a.duration,ready:a.readyState,pending:a.seeking||document.querySelector('#position').textContent.startsWith('Loading'),err:a.error?.message,paused:a.paused,name:document.querySelector('#track-name').textContent,selected:document.querySelector('.stem.solo')?.dataset.id,bottom:!document.querySelector('.now-bar').hidden,error:document.querySelector('#error').textContent}})()`);
  const click=async(selector,time=80)=>{await run("document.querySelector("+JSON.stringify(selector)+").click()");await delay(time)};
  async function ready(index){
    for(let i=0;i<100;i++){const s=await state();if(s.ready>=2&&!s.pending&&!s.err&&Math.abs(s.d-340.645)<.04&&s.selected===index)return s;
     await delay(30)}
    throw Error(JSON.stringify(await state()));
  }
  const seek=async t=>{await run("document.querySelector('#seek').value="+t+"; document.querySelector('#seek').dispatchEvent(new Event('input'))");await delay(130)};
  await run("document.documentElement.style.scrollBehavior='auto'");
  assert.equal(await run('document.title.startsWith("ALTUM")'),true);
  assert.equal(await run('document.querySelectorAll(".stem").length'),38);
  assert.equal(await run('document.querySelectorAll(".stem-text small").length'),38);
  assert.equal(await run('document.querySelectorAll(".stem-label .glyph").length'),38);
  assert.equal((await state()).paused,true);
  await click('#jump-tracks',750);
  console.log('Scroll to panel',await state());
  await snap('tracks');
  const sources=new Set();
  await seek(108.39);
  for(let n=1;n<=38;n++){
    const id='stem-'+String(n).padStart(2,'0');
    await click('.stem[data-id="'+id+'"] .stem-label',30);
    const s=await ready(id);assert(s.paused&&Math.abs(s.t-108.39)<.06,JSON.stringify(s));
    sources.add(await run('document.querySelector("audio").src'));
  }
  assert.equal(sources.size,38);console.log(sources.size,'distinct stems. Position and duration verified');
  await click('.return-mix');await ready(undefined);
  await click('#lower-play',360);
  const pre=await state();assert(!pre.paused);
  await click('.families button:nth-child(5)');
  await click('[data-id="stem-27"] .stem-label');
  const a=await ready('stem-27');console.log('Switch while playing',pre.t,a.t,a.name);
  assert(Math.abs(a.t-pre.t)<.48&&!a.paused);
  // MSE may be ready while the operating system is still starting audio output.
  let progressed=await state();
  for(let i=0;i<65&&progressed.t<=a.t+.35;i++){await delay(40);progressed=await state()}
  assert(progressed.t>a.t+.35&&!progressed.paused,JSON.stringify(progressed));
  await snap('tracks-active');
  await click('#lower-play');await click('.return-mix');
  await ready(undefined);
  await click('.families button:first-child');
  await run("document.querySelectorAll('.stem-label').forEach((b,i)=>{if(i<10)b.click()})");
  await ready('stem-10');
  await click('.return-mix');
  await dim(390,844,true);
  await run("document.querySelector('#tracks').scrollIntoView({behavior:'instant'})");
  await delay(240);await snap('tracks-phone');
  await seek(0);
  await click('.families button:nth-child(7)');
  await click('[data-id="stem-29"] .stem-label');await ready('stem-29');
  await snap('tracks-phone-solo');
  await click('#next-sound');const jump=(await state()).t;assert(jump>7.3&&jump<8,'skip '+jump);
  await click('.return-mix');await ready(undefined);
  await click('.families button:first-child');
  await run("scrollTo({top:document.body.scrollHeight,behavior:'instant'})");await delay(230);
  assert(await run("document.querySelector('.stem:last-child').getBoundingClientRect().bottom<=document.querySelector('.now-bar').getBoundingClientRect().top"));
  await snap('tracks-bottom');
  await click('.now-bar .to-stage');
  for(let i=0;i<50&&await run('scrollY>=2');i++)await delay(40);
  assert(await run('scrollY<2'));
  await snap('show-phone');
  for(const [w,h] of [[320,568],[375,667],[390,844],[768,1024],[1366,768]]){
    await dim(w,h,w<1024);
    assert(await run('document.body.scrollWidth<=innerWidth && document.querySelector("footer").getBoundingClientRect().bottom<=innerHeight+1'));
  }
  assert.equal(errors.length,0);console.log('Tracks OK');
}
