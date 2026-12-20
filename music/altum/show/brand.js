// Join the four loose wave strokes into the single outline of GitHub's mark.
(()=>{
  const link=document.querySelector('header .label');
  if(!link)return;
  const mark=link.querySelector('.wave-logo'),hub=link.querySelector('.github-logo');
  const pen=link.querySelector('.brand-bend'),reduce=matchMedia('(prefers-reduced-motion: reduce)');
  const waves=document.getElementById('mark').querySelector('path').getAttribute('d').split(/(?=M)/);
  const points=36,outline=hub.getTotalLength(),paths=[];
  for(const [i,d] of waves.entries()){
    const part=document.createElementNS('http://www.w3.org/2000/svg','path');
    part.setAttribute('d',d);
    const len=part.getTotalLength(),row=[];
    for(let j=0;j<=points;j++){
      const u=j/points,f=(u+i)/waves.length;
      const a=part.getPointAtLength(len*u),b=hub.getPointAtLength(outline*f);
      const angle=2*Math.PI*(.32-f);
      row.push([a.x,a.y+6,25+19*Math.cos(angle),25+19*Math.sin(angle),1+2*b.x,1+2*b.y]);
    }
    paths.push(row);
  }
  let amount=0,wanted=0,raf=0,previous=0,hover=false;
  const ease=t=>t*t*(3-2*t);
  function draw(t){
    mark.setAttribute('visibility',t===0?'visible':'hidden');
    hub.setAttribute('visibility',t===1?'visible':'hidden');
    if(t===0||t===1){pen.removeAttribute('d');return}
    const a=ease(Math.min(1,t/.53)),b=ease(Math.max(0,(t-.43)/.57));
    let d='';
    for(const row of paths){
      row.forEach(([x,y,u,v,m,n],i)=>{
        const X=(x+(u-x)*a)*(1-b)+b*m,Y=(y+(v-y)*a)*(1-b)+b*n;
        d+=(!i&&(!d||a<1)?'M':'L')+X.toFixed(2)+' '+Y.toFixed(2);
      });
    }
    pen.setAttribute('d',d);
    pen.setAttribute('stroke-width',3.6-2.8*b);
    pen.setAttribute('fill',a===1?'currentColor':'none');
    pen.setAttribute('fill-opacity',Math.max(0,(b-.58)/.42));
  }
  function tick(now){
    const step=Math.min(50,now-previous)/340;previous=now;
    amount=reduce.matches?wanted:amount+Math.sign(wanted-amount)*Math.min(step,Math.abs(wanted-amount));
    draw(amount);
    raf=amount===wanted?0:requestAnimationFrame(tick);
  }
  function update(){
    wanted=Number(hover||link.matches(':focus-visible'));
    if(!raf){previous=performance.now();raf=requestAnimationFrame(tick)}
  }
  link.addEventListener('pointerenter',e=>{if(e.pointerType!=='touch'){hover=true;update()}});
  link.addEventListener('pointerleave',()=>{hover=false;update()});
  link.addEventListener('focus',update);link.addEventListener('blur',update);
  reduce.addEventListener('change',update);
})();
