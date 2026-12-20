/* SPDX-License-Identifier: AGPL-3.0-only */
// Setloom handles the musical playhead. Supply the active MP3 as indexed frames
// on browsers whose native VBR seek uses a byte-rate estimate.
function makePlayer(media,session,indices){
  if(!window.MediaSource?.isTypeSupported('audio/mpeg'))
    return new SetloomAudition.Transport(session,media);
  const files=new Map(session.options.map(option=>[option.id,option.path]));
  const cache=new Map();
  async function load(id,signal){
    if(cache.has(id))return cache.get(id);
    let bytes;
    if(location.protocol==='file:'){
      const payload=document.getElementById('file-'+id);
      if(!payload)throw Error('No file index');
      const binary=atob(payload.textContent.trim());
      bytes=new Uint8Array(binary.length);
      for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
    }else{
      const response=await fetch(files.get(id),{signal});
      if(!response.ok)throw Error('Track unavailable');
      bytes=new Uint8Array(await response.arrayBuffer());
    }
    if(signal.aborted)throw Error('Cancelled');
    cache.set(id,bytes);
    for(const key of cache.keys())if(key!=='mix'&&key!==id&&cache.size>3)cache.delete(key);
    return bytes;
  }
  class Player extends SetloomAudition.Transport{
    attach(option){
      if(location.protocol==='file:'&&!document.getElementById('file-'+option.id))return;
      const ms=new MediaSource(), url=URL.createObjectURL(ms), abort=new AbortController();
      const id=option.id,original=files.get(id);
      this.unlink?.();
      let completed;
      this.indexReady=new Promise(resolve=>{completed=resolve});
      this.unlink=()=>{completed(false);abort.abort();URL.revokeObjectURL(url);option.path=original};
      option.path=url;
      const fallback=()=>{
        if(abort.signal.aborted||this.option.id!==id)return;
        const t=this.now(),resume=this.wanted;
        completed(true);this.unlink();
        this.media.src=original;this.media.preload='metadata';
        this.position=t;this.media.currentTime=t;
        if(resume&&!this.loading)this.play();
      };
      ms.addEventListener('sourceopen',async()=>{
        if(ms.sourceBuffers.length||abort.signal.aborted)return;
        try{
          const buffer=ms.addSourceBuffer('audio/mpeg');
          const bytes=await load(id,abort.signal);
          if(abort.signal.aborted)return;
          if(ms.readyState!=='open')return fallback();
          buffer.addEventListener('error',fallback,{once:true});
          buffer.addEventListener('updateend',()=>{
            if(abort.signal.aborted||ms.readyState!=='open')return;
            try{ms.duration=option.duration;ms.endOfStream();completed(true)}catch{fallback()}
          },{once:true});
          const [offset,delay]=indices[id];
          // Metadata may arrive after only the first VBR frames. Declare the
          // known timeline before appending so any pending seek remains valid.
          ms.duration=option.duration;
          buffer.timestampOffset=-delay;
          buffer.appendBuffer(bytes.subarray(offset));
        }catch{fallback()}
      });
    }
    async ready(el){
      const indexed=this.indexReady;
      const ok=await super.ready(el);
      return ok && (!indexed || await indexed);
    }
    select(id){
      if(this.options.has(id)&&(id!==this.option.id||this.error))this.attach(this.options.get(id));
      return super.select(id);
    }
    destroy(){this.unlink?.();super.destroy()}
  }
  const player=new Player(session,media);
  player.attach(player.option);
  media.preload='auto';media.src=player.option.path;
  return player;
}
