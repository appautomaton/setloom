// SPDX-License-Identifier: AGPL-3.0-only
import {spawn} from 'node:child_process';
import {readFileSync,mkdirSync,mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../../../../tmp/altum/',import.meta.url));
const mode=process.argv[2]||'verify';
const tests={verify:'verify',abstract:'verify',tracks:'tracks',web:'web',brand:'brand',tint:'tint',performance:'performance'};
if(!Object.hasOwn(tests,mode))throw Error('Choose a check: '+Object.keys(tests).join(', '));
mkdirSync(join(root,'checks'),{recursive:true});
const profile=mkdtempSync(join(tmpdir(),'altum-neon-'));
const chrome=spawn(process.env.CHROME_BIN||(process.platform==='darwin'?'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome':'google-chrome'),[
 '--headless=new','--mute-audio','--disable-gpu','--no-first-run','--disable-background-networking',
 '--disable-sync','--disable-default-apps','--disable-extensions','--disable-component-update','--no-default-browser-check',
 '--user-data-dir='+profile,'--remote-debugging-pipe','about:blank'],{stdio:['ignore','ignore','ignore','pipe','pipe']});
let carry='',count=0,sessionId;const replies=new Map();
const errors=[]; const requests=new Set();
chrome.stdio[4].setEncoding('utf8');chrome.stdio[4].on('data',chunk=>{
  const frames=(carry+chunk).split('\0');carry=frames.pop();
  for(const data of frames){
    if(!data)continue;const r=JSON.parse(data);
    if(r.id)replies.get(r.id)?.(r);
    if(r.method==='Fetch.requestPaused'){
      const url=new URL(r.params.request.url);
      const path=url.pathname==='/'?'index.html':url.pathname.slice(1);
      if(url.hostname!=='preview.test'||!(/^(index[.]html|audio\/(stems\/)?[a-z0-9_]+[.]mp3)$/).test(path)){
        void call('Fetch.fulfillRequest',{requestId:r.params.requestId,responseCode:404});continue;
      }
      const body=readFileSync(resolve(root,'neon-web',path)).toString('base64');
      void call('Fetch.fulfillRequest',{requestId:r.params.requestId,responseCode:200,body,
        responseHeaders:[{name:'Content-Type',value:path.endsWith('html')?'text/html; charset=utf-8':'audio/mpeg'}]});
    }
    if(r.method==='Runtime.exceptionThrown')errors.push(r.params.exceptionDetails.exception?.description||r.params.exceptionDetails.text);
    if(r.method==='Network.requestWillBeSent')requests.add(r.params.request.url.split('/').pop());
  }
});
const call=(method,params={})=>new Promise((ok,bad)=>{
  const id=++count;
  replies.set(id,r=>{replies.delete(id);r.error?bad(new Error(JSON.stringify(r.error))):ok(r.result)});
  chrome.stdio[3].write(JSON.stringify({id,method,params,sessionId})+'\0');
});
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const run=async expression=>{
  const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true,userGesture:true});
  if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception.description);
  return r.result.value;
};
const dim=async(width,height,mobile=false)=>{
  await call('Emulation.setDeviceMetricsOverride',{width,height,screenWidth:width,screenHeight:height,mobile,deviceScaleFactor:1});
  await delay(220);
};
const snap=async name=>{const r=await call('Page.captureScreenshot',{format:'png'});writeFileSync(join(root,'checks',name+'.png'),Buffer.from(r.data,'base64'))};
const timeout=setTimeout(()=>chrome.kill(),110000);
chrome.on('error',error=>{ throw error; });
chrome.on('exit',()=>{for(const reject of replies.values())reject({error:'Chrome closed'});replies.clear()});
try{
 const {targetInfos}=await call('Target.getTargets');const targetId=targetInfos.find(t=>t.type==='page').targetId;
 sessionId=(await call('Target.attachToTarget',{targetId,flatten:true})).sessionId;
 for(const k of ['Runtime','Page','Network'])await call(k+'.enable');
 await dim(1440,900);
 const online=['web','tint','performance','brand'].includes(process.argv[2]);
 if(online)await call('Fetch.enable',{patterns:[{urlPattern:'*'}]});
 const file=pathToFileURL(join(root,'neon/index.html'));
 if(mode==='abstract')file.searchParams.set('show','altum');
 await call('Page.navigate',{url:online?'https://preview.test/':file.href});
 await delay(650);
 for(let k=0;k<50;k++){if(await run('document.querySelectorAll(".stem").length===38'))break;await delay(100)}

 console.log('exceptions',errors,'initial requests',[...requests].filter(r=>r.length<80));
 const check=await import('./'+tests[mode]+'.mjs');
 await check.default({call,run,dim,snap,delay,requests,errors});
 if(errors.length)throw new Error(errors.join('\n'));
}finally{
 clearTimeout(timeout);chrome.kill();await new Promise(r=>chrome.exitCode===null&&!chrome.signalCode?chrome.once('exit',r):r());
 rmSync(profile,{recursive:true,force:true,maxRetries:4});
}
