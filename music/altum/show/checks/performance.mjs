// SPDX-License-Identifier: AGPL-3.0-only
import assert from 'node:assert/strict';
export default async function({call,run,dim,snap,delay,errors}){
 const seek=async t=>{
    await run("document.querySelector('#seek').value="+t+";document.querySelector('#seek').dispatchEvent(new Event('input'))");await delay(140);
 };
 const capture=async(name,t)=>{await seek(t);await snap('shore-'+name)};
 const stats=async t=>{
   await seek(t);await run("document.querySelector('#play').click()");await delay(440);
   const frames=await run(`new Promise(resolve=>{
     const a=document.querySelector('audio'),prev=a.currentTime;
     const probe=document.querySelector('.left [data-glass] > g');
     const frameStart=performance.now();
     let paints=0;
     const observer=new MutationObserver(changes=>{
       if(changes.some(c=>c.attributeName==='d'))paints++;
     });
     observer.observe(probe,{attributes:true,subtree:true,attributeFilter:['d']});
     setTimeout(()=>{observer.disconnect();resolve({paints,elapsed:(performance.now()-frameStart)/1000,audio:a.currentTime-prev})},1750);
   })`);
   console.log('sample at',t,frames,'scene updates/s',Math.round(frames.paints/frames.elapsed));
   assert(frames.paints>15 && frames.audio>1,JSON.stringify(frames));
   await run("document.querySelector('#play').click()");
 };
 await snap('shore-cover');
 for(const [name,t] of Object.entries({first:1.48,bird:6.85,coast:18.9,fold:20.2,wings:21,flight:21.6,car:109.83,midnight:128.3,water:175.1,hold:231.5,hotel:233.1,crown:273.2,last:333.29})){
   await capture(name,t);
   const bad=await run("[...document.querySelectorAll('#instrument *')].flatMap(n=>[...n.attributes].filter(a=>a.value.includes('NaN')).map(a=>n.tagName+' '+a.name+' '+a.value.slice(0,80))).slice(0,4)");
   assert.deepEqual(bad,[],name+" "+bad);
 }
 const atBar=bar=>seek((bar-1)*240/124);
 const stage=()=>run(`[...document.querySelectorAll('[data-reel]')].map(n=>[n.dataset.reel,n.dataset.morph,parseFloat(n.getAttribute('opacity'))])`);
 const horizontal=()=>run(`[...document.querySelectorAll('.mixer path[id]')].filter(n=>n.getBBox().width>280).length`);
 for(const t of [229.8,230.4,231.0,231.6,232.1,232.9]){
   await seek(t);assert.equal(await horizontal(),0);
 }
 for(const [bar,len,label] of [[8.6,.86,'palm'],[16.6,.91,'plume'],[40.8,1.15,'coupe'],[64.6,.85,'chase'],[136.27,.73,'crest']]){
   for(const k of [1,2,3]){
     await atBar(bar+len*k/4);
     const pair=await stage();
     assert(pair.length===2&&pair.some(([,m])=>!!m),JSON.stringify(pair));
     await snap('bend-'+label+k);
   }
 }
 await atBar(57.005);
 const live=()=>run(`[...document.querySelectorAll('[data-reel]')].filter(g=>+g.getAttribute('opacity')>.01).map(g=>g.dataset.reel)`);
 assert.deepEqual(await live(),['coupe','palms']);
 await snap('shore-launch');
 await atBar(137.015);assert.deepEqual(await live(),['nightdrive','hotel']);
 const pose=()=>run(`[...document.querySelectorAll('[data-reel]')].filter(g=>+g.getAttribute('opacity')>.1).map(g=>[g.dataset.reel,[...g.querySelectorAll('path')].map(p=>p.getAttribute('d'))])`);
 await seek(272.05); const first=await pose();await seek(18);await seek(272.05);assert.deepEqual(await pose(),first);
 await seek(272.82);const next=await pose();assert(first.every((arr,i)=>arr[0]===next[i][0]&&JSON.stringify(arr[1])!==JSON.stringify(next[i][1])));
 for(const t of [6,110,272])await stats(t);
 await dim(390,844,true);await capture('phone',110.02);await capture('small',274.3);
 await capture('phone-wing',21);
 await seek(231.45);await snap('shore-phone-hold');assert.equal(await horizontal(),0);
 await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 await atBar(136.6);assert((await stage()).every(([,m])=>!m));
 assert.equal(errors.length,0);
 console.log('Two illuminated apertures, seek repeatability, path interpolation, unobstructed mixer and reduced motion passed.');
}
