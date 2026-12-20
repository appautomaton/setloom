// SPDX-License-Identifier: AGPL-3.0-only
import assert from 'node:assert/strict';
export default async function({run,delay,requests,errors}){
  const audio=()=>[...requests].filter(p=>p.endsWith('.mp3')).sort();
  const click=s=>run("document.querySelector("+JSON.stringify(s)+").click()");
  const state=()=>run(`(()=>{const a=document.querySelector('audio');return [a.currentTime,a.duration,a.readyState,a.paused,document.querySelector('#track-name').textContent,a.seeking,document.querySelector('#position').textContent]})()`);
  const ready=async id=>{
    for(let n=0;n<160;n++){
      let [t,d,r,p,name,seeking,status]=await state();
      if(name===id&&r>=2&&Math.abs(d-340.645)<.04){
        if(!seeking&&!status.startsWith('Loading'))return t;
        console.log('Seek pending',id,t,seeking,status);
      }
      await delay(30);
    }
    throw Error("Media failed: "+JSON.stringify(await state()));
  };
  const advancing=async start=>{
    for(let n=0;n<60;n++){
      const sample=await state();
      if(!sample[3]&&sample[0]>start+.16)return sample;
      await delay(35);
    }
    throw Error("Playback stalled at "+JSON.stringify(await state()));
  };
  await ready('Full mix');assert.deepEqual(audio(),['mix.mp3']);
  assert(await run('!location.search&&document.documentElement.dataset.show==="miami"&&document.querySelector("audio").paused'));
  assert(await run("!!document.querySelector('[data-reel=coupe]')&&!!document.querySelector('[data-reel=flamingo]')"));
  console.log('Default Pages scene: Miami, paused');
  await click('#jump-tracks');await delay(850);await click('.families button:nth-child(5)');await delay(120);
  assert.deepEqual(audio(),['mix.mp3']);
  assert(await run('!document.querySelector(".now-bar").hidden'));
  console.log('Before solo: ',audio());
  await run("const q=document.querySelector('#seek'); q.value=273.1;q.dispatchEvent(new Event('input'))");await delay(100);
  await click('[data-id="stem-27"] .stem-label');
  let pos=await ready('Surface Current');console.log('Paused after switch',await state());assert(Math.abs(pos-273.1)<.05,JSON.stringify([pos,await state()]));
  assert.deepEqual(audio(),['27_current.mp3','mix.mp3']);console.log('One selected stem',pos,audio());
  await click('#lower-play');const start=(await advancing(pos))[0];
  await click('[data-id="stem-19"] .stem-label');const mid=await ready('Copper Line');
  assert(Math.abs(mid-start)<.5);
  const end=await advancing(mid);assert(end[0]>mid+.1&&!end[3],JSON.stringify(end));
  await click('.return-mix');const back=await ready('Full mix');assert(Math.abs(back-end[0])<.5);
  const returned=await advancing(back);assert(!returned[3]&&returned[0]>end[0]);
  await click('#lower-play');
  assert.deepEqual(audio(),['19_copper_line.mp3','27_current.mp3','mix.mp3']);
  assert.equal(errors.length,0);console.log('Full mix restored',returned,'only requested',audio());
}
