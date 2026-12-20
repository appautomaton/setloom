// Export native, script-free SVG loops. The HTML player runs this same geometry in real time.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
const here=path.dirname(fileURLToPath(import.meta.url)), miami=process.argv.includes('--miami'), out=path.resolve(here,'../../../tmp/altum',miami?'vj/miami':'vj');
const read=name=>fs.readFileSync(path.join(here,name),'utf8');
const bank=vm.runInNewContext(read('altum.js')+'\n'+read('reels.js')+'\n'+read('miami.js')+'\n;({SHOW,LIGHT_REELS,MIAMI})');
const SHOW=bank.SHOW,LIGHT_REELS=miami?bank.MIAMI:bank.LIGHT_REELS;
const bpm=Number(process.argv.slice(2).find(x=>!x.startsWith('--'))||124);
if(!Number.isFinite(bpm)||bpm<=0)throw Error('Set a positive BPM.');
const duration=16*60/bpm,frames=128;
const loops=path.join(out,'loops'),thumbs=path.join(out,'stills');
for(const dir of [loops,thumbs])fs.mkdirSync(dir,{recursive:true});
const nameOf=s=>s.charAt(0).toUpperCase()+s.slice(1);
const files=[],catalog=[];
for(const [index,name] of LIGHT_REELS.names.entries()){
  const samples=Array.from({length:frames+1},(_,i)=>LIGHT_REELS.frame(name,i/frames));
  const paths=samples[0],num=String(index+1).padStart(2,'0'),slug=num+'-'+name+'.svg';
  assert.deepEqual(paths,samples.at(-1));
  const colors=index<4?SHOW.left:SHOW.right;
  const palette=colors.slice(0,3).map(c=>SHOW.palette[c]);
  function svg(animated){
    let defs='',paint='',soft='';
    const animate=(attr,values)=>animated?'<animate attributeName="'+attr+'" calcMode="linear" dur="'+duration.toFixed(8)+'s" values="'+values.join(';')+'" repeatCount="indefinite"/>':'';
    for(let j=0;j<paths.length;j++){
      const c=miami?LIGHT_REELS.palette[paths[j].c]:palette[Math.floor(j*3/paths.length)],id='p'+j;
      const d=samples.map(frame=>frame[j].d),alpha=samples.map(frame=>frame[j].l.toFixed(3));
      const commands=d[0].replace(/[^A-Z]/g,'');
      assert(d.every(piece=>!piece.includes('NaN')&&piece.replace(/[^A-Z]/g,'')===commands));
      const start=animated?0:13;
      defs+='<path id="'+id+'" d="'+d[start]+'">'+animate('d',d)+'</path>';
      const use=(w,s)=>'<use xlink:href="#'+id+'" stroke="'+s+'" stroke-width="'+w+'"/>';
      const strength=miami?paths[j].w/2.12:paths.length<=7?1.13:1;
      paint+='<g opacity="'+alpha[start]+'">'+animate('opacity',alpha)+use(3.05*strength,c[0])+use(2.12*strength,c[1])+use(1.02*strength,c[2])+'</g>';
      soft+='<g opacity="'+alpha[start]+'">'+animate('opacity',alpha)+use(3.8*strength,c[0])+'</g>';
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1080" height="1080" viewBox="-170 -170 340 340" fill="none" stroke-linecap="round" stroke-linejoin="round">'+
      '<title>'+nameOf(name)+' · '+bpm+' BPM · 16 beats</title><defs>'+defs+
      '<filter id="bloom" filterUnits="userSpaceOnUse" x="-170" y="-170" width="340" height="340" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="3.1"/></filter></defs>'+
      '<g filter="url(#bloom)" opacity=".55">'+soft+'</g>'+paint+'</svg>';
  }
  fs.writeFileSync(path.join(loops,slug),svg(true));
  fs.writeFileSync(path.join(thumbs,slug),svg(false));
  files.push('loops/'+slug);
  catalog.push({name:miami?LIGHT_REELS.titles[index]:nameOf(name),slug,num,tint:miami?LIGHT_REELS.palette[paths[0].c][1]:palette[1][1]});
}
const zip=miami?'Miami-Beach-SVG-Loops.zip':'ALTUM-SVG-Loops.zip';
const temp=path.join(out,'.packing.zip');
if(fs.existsSync(temp))fs.unlinkSync(temp);
execFileSync('zip',['-q',temp,...files],{cwd:out});fs.renameSync(temp,path.join(out,zip));
const template=read('gallery.html.in').replaceAll('ALTUM · Light Studies',miami?'Miami Beach':'ALTUM · Light Studies')
  .replaceAll('08 loops',String(catalog.length).padStart(2,'0')+' loops').replaceAll(' / 08',' / '+String(catalog.length).padStart(2,'0'))
  .replace('{{OTHER}}',miami?'../index.html':'miami/index.html').replace('{{OTHER_NAME}}',miami?'ALTUM':'Miami Beach')
  .replace('{{DEMO}}',miami?'../../neon/index.html':'../neon/index.html?show=altum');
fs.writeFileSync(path.join(out,'index.html'),template.replace('/* CATALOG */',JSON.stringify(catalog)).replaceAll('{{BPM}}',String(bpm)).replaceAll('{{ZIP}}',zip));
console.log('Transparent loops',files.length,'sec',duration,'frames',frames,'archive',fs.statSync(path.join(out,zip)).size);
