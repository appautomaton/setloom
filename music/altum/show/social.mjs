// Assemble the share print from the same tube paths as ALTUM's live stage.
import {readFileSync,writeFileSync,renameSync,mkdtempSync,rmSync,mkdirSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {runInNewContext} from 'node:vm';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
const base=dirname(fileURLToPath(import.meta.url));
const args=process.argv.slice(2);
const youtube=args.includes('--youtube');
const out=args.find(a=>!a.startsWith('--'))||join(base,'../../../tmp/altum-artwork');
mkdirSync(out,{recursive:true});
const read=file=>readFileSync(join(base,file),'utf8');
const miami=runInNewContext(read('miami.js')+';MIAMI');
const ink=miami.palette;
const bends=read('altum-sign.svg.in');
const variables=['pool','dusk','hibiscus'].map((c,i)=>ink[c].map((hex,k)=>'--'+['warm','middle','cool'][i]+'-'+k+':'+hex).join(';')).join(';');
function tube(d,c,w,o=1){
  const [gas,tint,core]=ink[c];
  return '<g opacity="'+o+'">'+[[gas,2.4,.48,'soft'],[gas,1.7,.88,'edge'],[gas,1.34,1],[tint,1,1],[core,.52,1]].map(([color,width,a,filter])=>
    '<path d="'+d+'" stroke="'+color+'" stroke-width="'+w*width+'" opacity="'+a+'"'+(filter?' filter="url(#'+filter+')"':'')+'/>').join('')+'</g>';
}
function relief(name,phase,start,end,tx,ty,scale){
  return '<g transform="translate('+tx+' '+ty+') scale('+scale+')">'+
    miami.frame(name,phase,.55,.7,0,{idle:true,launch:0}).slice(start,end).map(p=>tube(p.d,p.c,p.w,p.l)).join('')+'</g>';
}
const glint=(x,y,r,c)=>tube('M'+x+' '+(y-r)+'q0 '+r+' '+r*.8+' '+r+'q-'+r*.8+' 0 -'+r*.8+' '+r+'q0 -'+r+' -'+r*.8+' -'+r+'q'+r*.8+' 0 '+r*.8+' -'+r,c,2,.86);
const round=x=>Math.round(x*10)/10;
const arc=(cx,cy,r,start,end)=>{
  const at=a=>round(cx+r*Math.cos(a))+' '+round(cy+r*Math.sin(a));
  return 'M'+at(start)+'A'+r+' '+r+' 0 0 1 '+at(end);
};
const W=youtube?1920:1200, H=youtube?1080:630, S=youtube?1.6:1;
const sky=[];
for(const [cx,cy,tone] of (youtube?[[355,580,'pool'],[1565,580,'hibiscus']]:[[223,321,'pool'],[977,321,'hibiscus']])){
  for(let i=0;i<3;i++)sky.push('<path stroke="'+ink[tone][0]+'" opacity="'+(.24-.064*i)+'" stroke-width="'+(1.25*S)+'" d="'+arc(cx,cy,(youtube?304:204)+i*(youtube?18:11),2.71,4.71)+' '+arc(cx,cy,(youtube?304:204)+i*(youtube?18:11),4.79,6.76)+'"/>');
}
const sun=[];
if(youtube){
  sun.push(tube('M672 806A288 288 0 0 1 1248 806','sorbet',8.4));
  for(let i=0;i<6;i++){
    const y=586+i*41,w=round(Math.sqrt(288**2-(806-y)**2)-20);
    sun.push(tube('M'+(960-w)+' '+y+'H'+(960+w),['papaya','sorbet','sorbet','guava','guava','hibiscus'][i],7.0,.96));
  }
}else{
  sun.push(tube('M438 455A162 162 0 0 1 762 455','sorbet',5.3));
  for(let i=0;i<6;i++){
    const y=334+i*24,w=round(Math.sqrt(162**2-(455-y)**2)-12);
    sun.push(tube('M'+(600-w)+' '+y+'H'+(600+w),['papaya','sorbet','sorbet','guava','guava','hibiscus'][i],4.4,.96));
  }
}
function ripple(cx,y,span,c){
  return [0,1,2].map(i=>{
    const a=cx+[0,7,-8][i]*S,r=span*(1-.29*i),h=y+(youtube?28:17)*i;
    return tube('M'+(a-r)+' '+h+'C'+(a-r*.3)+' '+(h-5*S)+' '+(a+r*.33)+' '+(h+5*S)+' '+(a+r)+' '+h,c,(3.1-i*.32)*S,.78-i*.16);
  }).join('');
}
const svg=youtube?`<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" viewBox="0 0 1920 1080" style="${variables}">
<title>ALTUM — appautomaton</title>
<defs>
<radialGradient id="ink"><stop stop-color="#15142a"/><stop offset="1" stop-color="#06090f"/></radialGradient>
<radialGradient id="sunset"><stop stop-color="#822746" stop-opacity=".53"/><stop offset="1" stop-color="#9a2541" stop-opacity="0"/></radialGradient>
<radialGradient id="mint"><stop stop-color="#085650" stop-opacity=".35"/><stop offset="1" stop-color="#005b50" stop-opacity="0"/></radialGradient>
<linearGradient id="ring-fade" x1="0" y1="0" x2="0" y2="1">
  <stop offset="0%" stop-color="#fff" stop-opacity="0"/>
  <stop offset="28%" stop-color="#fff" stop-opacity=".85"/>
  <stop offset="72%" stop-color="#fff" stop-opacity=".75"/>
  <stop offset="100%" stop-color="#fff" stop-opacity="0"/>
</linearGradient>
<mask id="ring-mask"><rect x="0" y="250" width="1920" height="530" fill="url(#ring-fade)"/></mask>
<filter id="edge" filterUnits="userSpaceOnUse" x="-600" y="-600" width="3200" height="2400" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="4.2"/></filter>
<filter id="soft" filterUnits="userSpaceOnUse" x="-600" y="-600" width="3200" height="2400" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="12"/></filter>
<filter id="text-glow" x="-20%" y="-40%" width="140%" height="180%" color-interpolation-filters="sRGB">
  <feGaussianBlur stdDeviation="3.2" result="blur"/>
  <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
</filter>
</defs>
<rect fill="url(#ink)" width="1920" height="1080"/>
<ellipse cx="355" cy="560" rx="550" ry="520" fill="url(#mint)"/>
<ellipse cx="1565" cy="560" rx="490" ry="500" opacity=".53" fill="url(#sunset)"/>
<ellipse cx="960" cy="744" rx="510" ry="420" fill="url(#sunset)"/>
<g fill="none" stroke-linecap="round" stroke-linejoin="round">
<g mask="url(#ring-mask)">${sky.join('')}</g>
${sun.join('')}
${relief('palms',.98,4,8,452,666,2.62)}
${relief('flamingo',.888,0,7,1562,576,2.24)}
${glint(628,484,15,'pool')}${glint(1284,442,19,'salt')}${glint(1322,494,10,'dusk')}${glint(1748,512,17,'guava')}
${tube('M140 820H520M590 820H1330M1400 820H1780','opal',3.7,.56)}
${ripple(330,854,142,'lagoon')}${ripple(960,856,236,'guava')}${ripple(1572,854,132,'hibiscus')}
</g>
<g transform="translate(524 142) scale(1.15)">${bends}</g>
<text x="963" y="338" text-anchor="middle" fill="#cdd9e6" font-family="Helvetica Neue,Helvetica,sans-serif" font-size="38" font-weight="400" letter-spacing="6" opacity=".92" filter="url(#text-glow)">appautomaton</text>
</svg>`:`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" style="${variables}">
<title>ALTUM — appautomaton</title>
<defs>
<radialGradient id="ink"><stop stop-color="#15142a"/><stop offset="1" stop-color="#06090f"/></radialGradient>
<radialGradient id="sunset"><stop stop-color="#822746" stop-opacity=".53"/><stop offset="1" stop-color="#9a2541" stop-opacity="0"/></radialGradient>
<radialGradient id="mint"><stop stop-color="#085650" stop-opacity=".35"/><stop offset="1" stop-color="#005b50" stop-opacity="0"/></radialGradient>
<filter id="edge" filterUnits="userSpaceOnUse" x="-500" y="-500" width="2000" height="1500" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="2.6"/></filter>
<filter id="soft" filterUnits="userSpaceOnUse" x="-500" y="-500" width="2000" height="1500" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="7.5"/></filter>
</defs>
<rect fill="url(#ink)" width="1200" height="630"/>
<ellipse cx="216" cy="315" rx="350" ry="325" fill="url(#mint)"/>
<ellipse cx="997" cy="327" rx="300" ry="307" opacity=".53" fill="url(#sunset)"/>
<ellipse cx="600" cy="436" rx="295" ry="244" fill="url(#sunset)"/>
<g fill="none" stroke-linecap="round" stroke-linejoin="round">
${sky.join('')}
${sun.join('')}
${relief('palms',.98,4,8,280,392,1.85)}
${relief('flamingo',.888,0,7,984,309,1.75)}
${glint(406,279,10,'pool')}${glint(790,248,13,'salt')}${glint(815,279,6,'dusk')}${glint(1100,300,12,'guava')}
${tube('M92 483H319M376 483H824M866 483H1108','opal',2.3,.56)}
${ripple(163,501,76,'lagoon')}${ripple(600,504,139,'guava')}${ripple(954,501,88,'hibiscus')}
</g>
<g transform="translate(325 86) scale(.725)">${bends}</g>
<text x="600" y="221" text-anchor="middle" fill="#e1e7ec" font-family="Helvetica Neue,Helvetica,sans-serif" font-size="30" font-weight="500" letter-spacing="3.2">appautomaton</text>
</svg>`;
const baseName=youtube?'altum-youtube-thumb':'altum-social';
const file=join(out,baseName+'.svg');
writeFileSync(file,svg);
const temp=mkdtempSync(join(tmpdir(),'altum-card-'));
try{
 const png=join(temp,baseName+'.png'),page=join(temp,'print.html');
 writeFileSync(page,'<!doctype html><meta charset=utf-8><style>body{margin:0}svg{display:block}</style>'+svg);
 execFileSync(process.env.CHROME_BIN||(process.platform==='darwin'?'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome':'google-chrome'),[
   '--headless=new','--no-first-run','--disable-sync','--disable-gpu','--disable-extensions','--disable-component-update','--disable-background-networking',
   '--no-default-browser-check','--force-color-profile=srgb','--hide-scrollbars','--force-device-scale-factor=1','--window-size='+W+','+H,
   '--user-data-dir='+join(temp,'profile'),'--screenshot='+png,pathToFileURL(page).href],{timeout:45000,stdio:'pipe'});
 const data=readFileSync(png);
 if(data.readUInt32BE(16)!==W||data.readUInt32BE(20)!==H||data.length<20000)throw Error('Invalid print');
 writeFileSync(join(out,'.print.png'),data);renameSync(join(out,'.print.png'),join(out,baseName+'.png'));
 console.log('ALTUM · '+W+' × '+H+' PNG · '+data.length+' bytes');
}finally{rmSync(temp,{recursive:true,force:true,maxRetries:4});}
