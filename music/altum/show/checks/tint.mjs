// SPDX-License-Identifier: AGPL-3.0-only
import assert from 'node:assert/strict';
export default async function({run,call,dim,snap,delay}){
  const point=async t=>run(`(()=>{const el=document.querySelector('#seek'),r=el.getBoundingClientRect();return {x:r.left+${t}/el.max*r.width,y:r.top+r.height/2}})()`);
  const mouse=(type,pos,down)=>call('Input.dispatchMouseEvent',{type,...pos,button:'left',buttons:down?1:0,clickCount:1});
  const tint=()=>run("getComputedStyle(document.querySelector('#gas stop')).stopColor");
  const initial=await tint();
  await snap('default-web');
  const begin=await point(120),at=await point(190.25);
  await mouse('mousePressed',begin,true);await mouse('mouseMoved',at,true);
  await delay(230);
  const probe=()=>run(`(()=>{const out=document.querySelector('.timeline output'),rail=document.querySelector('.rail'),r=out.getBoundingClientRect(),s=document.querySelector('.timeline');return [out.textContent,getComputedStyle(s).outlineStyle,getComputedStyle(document.querySelector('#seek')).outlineStyle,rail.getBoundingClientRect().top-r.bottom,r.left,r.right,innerWidth,getComputedStyle(rail.firstElementChild).backgroundImage]})()`);
  const v=await probe();
  console.log('Preview', v);
  assert(v[0]==='3:10'&&v[1]==='none'&&v[2]==='none'&&v[3]>7&&v[7].includes('linear-gradient'));
  await snap('seek-310');
  await mouse('mouseReleased',at,false);await delay(100);
  const next=await tint();console.log('Colour',initial,next);assert.notEqual(initial,next);
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowRight',code:'ArrowRight',windowsVirtualKeyCode:39});
  await call('Input.dispatchKeyEvent',{type:'keyUp',key:'ArrowRight',code:'ArrowRight',windowsVirtualKeyCode:39});await delay(80);
  assert.equal(await run("getComputedStyle(document.querySelector('.rail i'),'::after').outlineStyle"),'solid');
  await snap('seek-keys');
  await dim(375,667,true);
  for (const t of [0,190.25,340.1]) {
    const pos=await point(t);await mouse('mouseMoved',pos,false);await delay(140);
    const p=await probe();console.log(t,p);assert(p[4]>=0&&p[5]<p[6]&&p[1]==='none'&&p[2]==='none');
    if(t===190.25)await snap('seek-mobile');
  }
  console.log('Preview and keyboard OK');
}
