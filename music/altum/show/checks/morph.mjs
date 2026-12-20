// SPDX-License-Identifier: AGPL-3.0-only
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const code=['../altum.js','../miami.js','../tide.js','../../../../src/setloom/audition/tube_morph.js','../reels.js']
 .map(x=>fs.readFileSync(new URL(x,import.meta.url),'utf8')).join('\n');
const {SHOW,MIAMI,LIGHT_REELS,tubeMorph}=vm.runInNewContext(code+';({SHOW,MIAMI,LIGHT_REELS,tubeMorph})');
for(const lib of [MIAMI,LIGHT_REELS]){
 const cues=lib.scenes||SHOW.reels;
 let pairs=0,poses=0;
 for(const side of [1,2]){
  const palette=lib.palette||SHOW.palette,colors=side===1?SHOW.left:SHOW.right;
  function make(name,t){
   const lines=lib.frame(name,t,.35,.6,0,{idle:true,launch:0});
   return lines.map((g,i)=>({...g,c:g.c||colors[Math.floor(i*3/lines.length)],w:g.w||2.05}));
  }
  const morph=tubeMorph(palette,lib.bindings,lib.guides);
  for(let j=1;j<cues.length;j++){
   const A=cues[j-1][side],B=cues[j][side];
   if(A===B)continue;
   pairs++;
   for(let i=0;i<=32;i++){
    const f=i/32,t=(cues[j][0]+cues[j][3]*f)/4;
    const paths=morph(A,B,make(A,t),make(B,t),f,n=>make(n,.14));
    assert(paths.every(p=>!p.d.includes('NaN')&&p.ink.length===3&&p.w>0&&Number.isFinite(p.l)),[A,B,i]);
    assert(paths.some(p=>p.d.length>65&&p.l>.1),[A,B,i]);
    poses++;
   }
  }
 }
 console.log(lib===MIAMI?'Miami':'Geometry',{pairs,poses});
}
