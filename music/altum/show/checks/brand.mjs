// SPDX-License-Identifier: AGPL-3.0-only
import assert from 'node:assert/strict';
export default async function({call,run,dim,snap,delay,requests,errors}){
 const state=()=>run(`(()=>{
   const link=document.querySelector('header .label'),r=link.getBoundingClientRect();
   return {url:link.href,target:link.target,rel:link.rel,w:r.width,h:r.height,x:r.left+12,y:r.top+r.height/2,
    mark:getComputedStyle(link.querySelector('.wave-logo')).visibility,hub:getComputedStyle(link.querySelector('.github-logo')).visibility,
    d:link.querySelector('path.brand-bend').getAttribute('d'),focused:document.activeElement===link};
 })()`);
 const move=(x,y)=>call('Input.dispatchMouseEvent',{type:'mouseMoved',x,y});
 const init=await state();
 assert(init.url==='https://github.com/appautomaton/setloom'&&init.target==='_blank'&&init.rel.includes('noopener'));
 assert(init.mark==='visible'&&init.hub==='hidden'&&init.w<220);
 await snap('repo-home');
 await move(init.x,init.y);await delay(154);
 const step=await state();assert(step.d?.length>240&&!step.d.includes('NaN'));
 await delay(420);const after=await state();
 assert.equal(after.hub,'visible');assert.equal(after.mark,'hidden');assert.equal(after.w,init.w);
 await snap('repo-hover');
 await move(490,310);await delay(530);assert.equal((await state()).mark,'visible');
 await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});
 await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});
 await delay(520);assert((await state()).focused&&(await state()).hub==='visible');
 await run('document.activeElement.blur()');await delay(500);
 await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 await move(init.x,init.y);await delay(100);assert.equal((await state()).hub,'visible');
 await move(485,312);await delay(100);
 await dim(390,844,true);const touch=await state();assert(touch.h>=44&&touch.w>=44);
 assert(await run(`document.elementFromPoint(${touch.x},${touch.y}).closest('a')?.href===${JSON.stringify(init.url)}`));
 await snap('repo-phone');
 assert(![...requests].some(s=>s.includes('github')||s.endsWith('.png')));
 assert.equal(errors.length,0);console.log('Link, partial bend, hover, keyboard focus, reduced motion, 44px phone target, no external load: OK');
}
