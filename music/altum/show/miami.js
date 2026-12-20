'use strict';
// Miami Beach. Original tube bends on a 300-unit circular jig. Paths use absolute
// M L Q C Z pairs so a hinge, suspension or current can move individual points.
const MIAMI=(()=>{
  const names=['palms','flamingo','angelfish','lookout','monstera','hibiscus','paradise','agave',
    'hotel','fan','fountain','spire','coupe','nightdrive','cocktail','sundown'];
  const titles=['South Beach','Flamingo','Angelfish','Lifeguard','Monstera','Hibiscus','Bird of Paradise','Agave',
    'Collins Avenue','Deco Fan','Fountain','The Spire','Wedge','Night Drive','After Hours','Sundown'];
  const scenes=[
    [0,'coupe','flamingo',1],[1,'sundown','flamingo',.81],[8.6,'palms','flamingo',.86],
    [16.6,'palms','paradise',.91],[24.6,'fan','hibiscus',1],[32.8,'fan','hotel',.93],
    [40.8,'coupe','hotel',1.15],[48.6,'sundown','cocktail',1.05],
    [56.34,'coupe','palms',.66],[64.6,'nightdrive','palms',.85],[72.7,'nightdrive','spire',.93],
    [81,'fountain','spire',1],[88.7,'lookout','flamingo',1],[96.5,'lookout','angelfish',1.3],
    [104.7,'monstera','angelfish',1.11],[110.7,'agave','paradise',1.15],
    [115.6,'hotel','flamingo',1.35],[124.8,'coupe','flamingo',.8],[128.7,'coupe','fan',1.2],
    [136.27,'nightdrive','hotel',.73],[144.3,'nightdrive','flamingo',1.1],
    [152.7,'fountain','flamingo',1.13],[160.7,'fan','hibiscus',1.24],[168.65,'sundown','palms',1.4]
  ];
  const palette={
    guava:['#fb365c','#ff819d','#ffe5dd'],sorbet:['#ff722e','#ffb16e','#fff3bd'],
    papaya:['#ffa739','#ffda70','#fff9d3'],hibiscus:['#fb2096','#ff8bd1','#ffe1f3'],
    lagoon:['#00b597','#56ebc4','#dafff0'],pool:['#00b7e3','#70e8fc','#dcfdff'],
    dusk:['#7651fa','#b797ff','#efdeff'],opal:['#6470ed','#a7c5ff','#ecf2ff'],
    salt:['#d8b48e','#ffdfba','#fffdf1']
  };
  const T=Math.PI*2,{cos,sin,PI}=Math,num=x=>Math.round(x*10)/10;
  const at=(x,y)=>num(x)+' '+num(y);
  const rotate=(x,y,a)=>{const c=cos(a),s=sin(a);return (X,Y)=>[x+c*(X-x)-s*(Y-y),y+s*(X-x)+c*(Y-y)]};
  // Exposure and velocity are analytic in song time. A seek and an uninterrupted
  // play-through arrive at the same pose. The final song has no free-running clock.
  function direct(s,left,name){
    const b=s.bar,clamp=n=>Math.min(1,Math.max(0,n));
    const smooth=(a,z)=>{const q=clamp((b-a)/(z-a));return q*q*(3-2*q)};
    const range=(a,m,n,z)=>smooth(a,m)*(1-smooth(n,z));
    const hold=range(119.89,120.38,120.98,121.36);
    const air=range(56.17,56.72,56.99,57.025)+range(136.68,136.98,136.99,137.05)*.76;
    const crest=range(136,138.5,144.4,147.5);
    const intro=1-smooth(6,9);
    const lift=smooth(1,5.2),landing=smooth(120.98,121.92);
    const pulse=(center,scale)=>Math.exp(-(((b-center)/scale)**2));
    const launch=pulse(57.11,.21)+.6*pulse(121.16,.34)+pulse(137.12,.28);
    // Integrate a linear deceleration and then accelerate away in perspective.
    const coast=clamp((b-113)/7.35);
    const still=b-1-7.35*coast*coast*.5-Math.max(0,b-120.35);
    const after=Math.max(0,b-121);
    const push=Math.max(0,Math.min(8,b-136)),release=Math.max(0,Math.min(4,b-144));
    const run=still+after+push*push/16+release-release*release/8;
    const off=left?0:.09;
    const phase=s.idle?(left?.09:.015):(run-off)/4+(left?.09:.015);
    const surface=87+(s.idle?0:7*sin((run-off)*.79)+3*s.register-25*air)*(1-hold);
    const channel=(s.clock*4-(left?0:.45));
    const wave=1-Math.min(1,Math.abs(channel%8-1)/1.5);
    const flares=left?s.v.skin:s.v.horn;
    const intensity=left?s.l:s.r;
    const end=1-smooth(169,176.97);
    const silhouette=Math.max(intensity*1.09,
      (intro*(left?.68:.65)+.22*end+.06*flares)*end,
      left?0.45*(1-smooth(172,176.5))*smooth(168,169):0);
    const lit=s.idle?.98:clamp((silhouette*(1-hold)+(left?.075:.39)*hold)*(1-.78*air));
    return {b,phase,coast,still:hold,air,crest,intro,lift,landing,launch,surface,
      flow:run-off,signal:wave,lit,left,idle:s.idle,shimmer:s.v.space,bell:s.v.bell,voice:s.v.horn,
      beat:channel,body:s.v.bass,ring:s.rings,bend:s.bend,end};
  }
  // A pulse passes between the inner edges of the two bezels.
  const crossings=[[56.65,57.36],[121.18,121.94],[136.66,137.46],[140.84,141.65]];
  function crossing(s){
    if(s.reduce||s.idle)return null;
    for(const [from,to] of crossings)if(s.bar>=from&&s.bar<=to){
      const q=(s.bar-from)/(to-from);
      return q*q*(3-2*q);
    }
    return null;
  }
  function frame(name,u,accent,open,bend,stage=null){
    u-=Math.floor(u);
    const a=T*u,s=sin(a),l=cos(a),h=accent??(.5+.5*cos(8*a))**5,k=open??.5-.36*l;
    const paths=[];
    const on=stage&&!stage.idle;
    const reveal=on?stage.landing:0;
    const crest=on?stage.crest:0;
    const p=(d,c,w=2.7,o=1,warp=null)=>{
      const f=d.replace(/(-?[0-9.]+) (-?[0-9.]+)/g,(_,x,y)=>{
        const [X,Y]=warp?warp(+x,+y):[+x,+y];
        return at(X-150,Y-150);
      });
      paths.push({d:f,c,w,l:Math.max(0,Math.min(1,o))});
    };
    const circ=(x,y,r,c,w=2.5,o=1)=>{const v=r*.55228;
      p('M'+at(x+r,y)+'C'+at(x+r,y+v)+' '+at(x+v,y+r)+' '+at(x,y+r)+
      'C'+at(x-v,y+r)+' '+at(x-r,y+v)+' '+at(x-r,y)+' '+ 'C'+at(x-r,y-v)+' '+at(x-v,y-r)+' '+at(x,y-r)+
      'C'+at(x+v,y-r)+' '+at(x+r,y-v)+' '+at(x+r,y)+'Z',c,w,o)};
    const glint=(x,y,r,c,t)=>{const q=r*(.67+.33*cos(t));
      p('M'+at(x,y-q)+'Q'+at(x,y)+' '+at(x+q*.72,y)+'Q'+at(x,y)+' '+at(x,y+q)+'Q'+at(x,y)+' '+at(x-q*.72,y)+'Q'+at(x,y)+' '+at(x,y-q),c,1.8,.65+.31*cos(t))};
    function surf(y,width,n,c='pool',center=150){
      for(let i=0;i<n;i++){
        const x=center+12*sin(a*2+i*.96),span=width*(1-i/(n+.75))*(.88+.12*cos(a*2+i));
        let d='';
        for(let j=0;j<=36;j++)d+=(j?'L':'M')+at(x+span*(j/18-1),y+11*i+3.25*sin(j*T/18+.84*i-3*a)+1.75*cos(j*T/12-2*a));
        p(d,i%2?'lagoon':c,2.3,.69+.22*cos(2*a-i));
      }
    }
    function sun(x,y,r){
      const Y=y+10*s+(on&&stage.intro?62*(1-stage.lift):0);
      p('M'+at(x-r,Y)+'C'+at(x-r,Y-1.32*r)+' '+at(x+r,Y-1.32*r)+' '+at(x+r,Y),'guava',3.1);
      for(let j=0;j<4;j++){
        const q=(j+1)*.16,W=Math.sqrt(1-q*q)*r;
        p('M'+at(x-W,Y+q*r)+'L'+at(x+W,Y+q*r),j<2?'guava':'sorbet',2.6,(.73+.23*cos(j-a*2))*(on&&stage.b<2?(.16+.84*Math.min(1,stage.ring.length/(j+1))):1));
      }
    }
    if(name==='flamingo'){
      // The back and raised wing share one silhouette, even at full extension.
      const dip=(.5+.5*cos(a-2.32))**2.4, wing=(.5+.5*cos(a-4.97))**2;
      const lift=Math.max(wing*(.77+.23*k),on?Math.sin(reveal*PI)*.92:0);
      const nod=(x,y)=>{
        const f=Math.max(0,Math.min(1,(130-y)/59));
        const tip=rotate(185,54,-.27*dip)(x,y);
        return [x+f*(tip[0]-x-32*dip+6*s),y+f*(tip[1]-y+34*dip+4.2*l)];
      };
      p('M141 129Q'+at(112,127-39*lift)+' '+at(83-16*lift,157-76*lift)+
        'Q'+at(90+18*lift,161-33*lift)+' 86 165L66 182L85 179C110 183 131 194 157 180C180 167 175 141 160 133','guava',3.5);
      p('M160 133C141 111 170 94 189 83C216 67 203 36 186 36C172 36 164 47 164 57Q170 70 187 61C189 76 149 87 139 109Q133 122 141 129','hibiscus',3.65,1,nod);
      p('M161 53L146 61Q139 68 147 81L150 72L168 63M147 62L154 67','sorbet',3,.94,nod);
      p('M177 48L178 48','salt',4,1,nod);
      // A single inset plume folds below the neck. Its tip lags the shoulder.
      const feather=lift*(.95+.05*cos(a-.32));
      p('M'+at(98-7*feather,154-51*feather)+'Q'+at(124,131-13*feather)+' 150 151'+
        'Q'+at(140,175-2*feather)+' '+at(99+5*feather,169-21*feather),'hibiscus',2.85,.93);
      const knee=rotate(149,186,-.32*s);
      p('M135 189L135 217L130 247L144 247','sorbet',2.9);
      p('M149 186L178 215L127 203L119 195','sorbet',2.9,.95,knee);
      if(!stage)surf(258,53,2,'opal',136);
      glint(223+9*s,118+15*l,14,'papaya',a);glint(88+5*l,75+9*s,9,'salt',2*a);
    }else if(name==='palms'){
      if(!stage){sun(196,138,59);surf(203,108,5)}
      else{
        const y=124+12*sin(a);
        p('M170 '+y+'Q206 '+(y-57)+' 248 '+y,'sorbet',2.85,.85);
        for(let i=0;i<3;i++)p('M'+at(171+i*4,y+9+9*i)+'L'+at(248-i*4,y+9+9*i),'guava',2.5,.72+.2*cos(a*3-i));
      }
      const wind=(x,y)=>{
        const q=Math.max(0,204-y)/170,tip=Math.abs(x-112)/96;
        return [x+q*(14*s+5*cos(2*a+q*4)),y+q*(4+12*tip)*sin(a+(x-110)/51)+5*tip*cos(2*a+tip)];
      };
      p('M75 197Q76 141 112 91Q91 149 92 197M63 197L105 197','sorbet',3.1,.95,wind);
      p('M112 85Q66 44 30 112Q65 88 80 96L90 87L100 91M113 82Q89 29 146 25Q121 46 126 62L117 65L119 77','lagoon',3.45,1,wind);
      p('M120 83Q152 30 198 83Q159 68 153 81L139 78L135 85L123 85M118 92Q162 85 150 143Q139 119 126 116L127 106L119 105','lagoon',3.2,.96,wind);
      p('M101 98Q59 87 46 152L65 127L69 131L83 113L90 114M101 76Q94 49 63 53','pool',2.45,.88,wind);
      if(!stage)glint(220,67,12,'salt',a+1);
      else{
        // Distant palms pass behind the foreground tree at two rates.
        for(let i=0;i<2;i++){
          const q=(u*(i+1)+.41*i)%1,X=340-380*q,H=i?119:79;
          const Y=197-H;
          const tree='M'+at(X,197)+'Q'+at(X-15,Y+45)+' '+at(X+3,Y)+
          'M'+at(X-43,Y+10)+'Q'+at(X-20,Y-26)+' '+at(X+3,Y)+'Q'+at(X+18,Y-28)+' '+at(X+46,Y+5)+
          'M'+at(X-23,Y+37)+'Q'+at(X-26,Y+8)+' '+at(X+3,Y)+'Q'+at(X+31,Y-4)+' '+at(X+30,Y+30);
          p(tree,i?'pool':'dusk',2.75,(.13+.13*h+.18*stage.launch)*Math.min(1,10*q,10*(1-q)));
        }
      }
    }else if(name==='angelfish'){
      const swim=(x,y)=>{
        const arch=sin(2*a-(x-150)*.014);
        return [x+17*s+6*arch,y+16*l+Math.max(0,x-155)*arch*.22];
      };
      p('M55 148Q99 88 174 107Q206 119 208 148Q201 184 144 194Q91 201 55 158L66 153L56 149','pool',3.25,1,swim);
      p('M120 111Q178 83 184 44Q137 66 94 113M114 197Q174 215 183 254Q174 211 187 184','dusk',2.9,.9,swim);
      p('M214 148Q235 109 263 103Q242 149 261 193Q233 185 214 156M226 149L245 132M227 158L245 171','hibiscus',3,.91,swim);
      p('M104 122Q126 152 104 181M141 116Q165 138 160 150M165 116Q194 144 172 176M129 161Q142 149 163 162Q139 170 133 180','lagoon',2.7,.93,swim);
      p('M86 144L88 144','salt',5,1,swim);
      for(let i=0;i<3;i++)circ(44+i*11+4*sin(2*a+i),126-26*i+5*cos(2*a+i),3+i*1.8,'opal',2.1,.8);
    }else if(name==='lookout'){
      p('M58 121L74 94L220 94L244 121L58 121M82 126L91 171L201 171L215 126M60 178L236 178','guava',3.45);
      p('M89 129L96 149L132 149L132 129ZM144 129L144 149L175 149L175 129ZM186 129L186 166','lagoon',2.8,.88);
      p('M101 184L86 233M180 184L191 233M104 188L176 231M175 188L107 231M202 185L155 237M221 185L175 237M195 194L212 194M185 205L201 205M175 217L191 217M165 228L181 228','sorbet',2.65,.9);
      p('M149 90L149 36','salt',2.7);p('M155 40C179 23 186 57 209 40L209 67C181 81 180 51 155 66Z','hibiscus',2.9,1,(x,y)=>[x,y+sin(2*a+(x-155)/15)*(x-155)*.135]);
      if(!stage)surf(242,79,3);
    }else if(name==='monstera'){
      const sway=rotate(99,256,.125*s);
      p('M107 225C59 238 38 195 52 154L88 176Q103 182 93 168L59 136Q60 104 89 88L109 130Q118 143 115 122L104 78Q137 49 164 52L155 90Q153 103 166 91L187 48Q216 39 248 48Q254 94 238 124L199 131Q182 138 204 140L233 141Q223 178 195 192L161 179Q146 176 159 190L182 209Q158 238 127 219','lagoon',3.7,1,sway);
      p('M74 253Q130 164 230 65M118 194Q150 158 186 150M131 179Q144 151 138 110','papaya',2.75,.9,sway);
      p('M80 192Q74 210 96 208M145 78Q134 85 136 97M215 100Q198 100 192 114M171 158Q194 156 199 170','pool',2.55,.83,sway);
    }else if(name==='hibiscus'){
      for(let j=0;j<5;j++){
        const turn=rotate(150,150,j*T/5+.31+.27*s);
        const warp=(x,y)=>turn(x,y+(150-y)*(.12*sin(2*a+j)+.05*h-.07));
        p('M142 145Q75 121 91 77Q87 50 114 51C136 18 165 45 177 49Q223 36 202 87Q208 119 159 143',j%2?'guava':'hibiscus',3.15,.9,warp);
        p('M142 133Q127 112 124 90M155 133Q172 116 175 99','sorbet',2.2,.6+.28*cos(2*a-j),warp);
      }
      const move=rotate(150,150,.072*s);
      p('M146 151Q183 156 217 92M156 154Q187 155 210 123','papaya',3.4,1,move);
      p('M206 88L207 87M221 83L222 82M228 97L229 96M200 99L202 101','salt',4,.9,move);
    }else if(name==='paradise'){
      const sway=rotate(146,263,.107*s);
      p('M129 255Q147 205 133 166Q169 181 146 262M126 228Q55 226 41 166Q89 171 126 228M155 235Q196 181 251 170Q220 233 155 235','lagoon',3.1,.93,sway);
      p('M51 137Q117 163 256 100Q190 182 133 166Q100 165 51 137','dusk',3.4,.97,sway);
      p('M107 140Q75 115 69 47Q110 74 130 127M136 126Q108 80 137 22Q161 86 144 124M154 122Q171 59 224 50L174 118','sorbet',3.4,1,sway);
      p('M127 141Q172 113 230 98M89 86L102 119M136 59L137 108','papaya',2.75,.92,sway);
    }else if(name==='agave'){
      for(let j=-3;j<=3;j++){
        const len=1-.083*Math.abs(j),dir=rotate(150,212,j*(.34+.072*s));
        const move=(x,y)=>dir(x,212+(y-212)*len);
        p('M143 207C133 161 126 104 150 33C171 126 167 176 157 207',j%2?'lagoon':'pool',2.9,.8+.18*cos(j+a),move);
      }
      p('M95 216L205 216L189 250L111 250ZM111 227L189 227','guava',3.2);
      p('M122 236L178 236','papaya',2.7);
    }
    else if(name==='hotel'){
      p('M48 230L48 98Q48 82 68 82L125 82M180 82L228 82Q251 82 251 105L251 230M44 233L254 233','pool',3.05);
      p('M129 216L129 55L143 55L143 26L159 26L159 55L174 55L174 216M101 231L101 210L203 210L203 231','guava',3.15);
      p('M144 194L144 74M158 194L158 74M120 231L120 220L184 220L184 231','papaya',2.55,.93);
      for(let i=0;i<4;i++){
        const y=98+i*29;
        const cue=on&&stage.b>=120&&stage.b<=122?Math.max(.09,Math.min(1,(reveal-.15*i)*5)):1;
        const lead=on?crest*(.5+.5*cos((stage.beat||0)*PI-i*1.28)):0;
        const chase=on?.5+.5*cos((stage.beat||0)*PI*.5+i*1.34):.5;
        p('M55 '+y+'L116 '+y+'M187 '+y+'L244 '+y,'lagoon',3,cue*(.58+.28*cos(a*2-i*.83)+.33*lead));
        p('M65 '+(y+10)+'L76 '+(y+10)+'M87 '+(y+10)+'L99 '+(y+10)+'M202 '+(y+10)+'L213 '+(y+10)+'M224 '+(y+10)+'L235 '+(y+10),'sorbet',2.8,cue*(.25+.48*(.5+.5*cos(a*4-i*1.1))**2+.4*chase));
      }
      glint(94,56,16,'salt',2*a);glint(199,54,8,'opal',2*a+1);
    }else if(name==='fan'){
      for(let j=-4;j<=4;j++){
        const r=.96-.059*Math.abs(j)+.055*cos(a*2-.48*Math.abs(j)),f=rotate(150,210,j*(.262+.061*sin(a)));
        const flap=(x,y)=>f(x,210+(y-210)*r);
        p('M140 168L127 65Q150 19 173 65L160 168',j%2?'sorbet':'papaya',2.65,.73+.24*cos(2*a-j*.6),flap);
        p('M150 153L150 79',j%2?'guava':'hibiscus',2.2,.49+.37*cos(a*2-j*.6),flap);
      }
      p('M110 219Q150 124 190 219L110 219M97 231L203 231M110 242L190 242','lagoon',3.25);
      p('M134 207L150 190L166 207','papaya',2.6);
    }else if(name==='fountain'){
      for(const dir of [1,-1]){
        const mirror=(x,y)=>[150+dir*(x-150),y];
        p('M151 245L204 245L204 225L224 225L224 207L240 207L240 191L151 191M175 234L175 214L195 214L195 201M166 202L166 231','guava',3.1,.98,mirror);
        for(let j=0;j<3;j++){
          const x=158+j*11,y=63+j*29,X=209+j*20;
          p('M'+x+' 180C'+x+' '+y+' '+X+' '+(y-24)+' '+X+' '+(101+j*26),
            j===1?'pool':'lagoon',2.7,.84+.15*cos(a*2-j),
            (xx,yy)=>mirror(xx,yy+(180-yy)*.089*sin(a*2+j)));
          const u=(2*u01(a)+j*.32)%1;
          p('M'+X+' '+num(116+22*j+(54-20*j)*u)+'L'+X+' '+num(123+22*j+(54-20*j)*u),'pool',3,.87*sin(PI*u),mirror);
        }
      }
      p('M150 35L150 177M150 199L150 231','papaya',3.45);
      glint(150,43,17,'salt',a);
    }else if(name==='spire'){
      for(const dir of [1,-1]){
        const m=(x,y)=>[150+dir*(x-150),y];
        p('M150 26L150 54L166 54L166 78L181 78L181 102L205 102L205 128L228 128L228 221L192 221L192 249L151 249','sorbet',3,.94,m);
        p('M160 224L160 93M173 228L173 117M187 211L187 137M201 202L201 152M214 201L214 167','papaya',2.15,.79+.16*cos(2*a),m);
        for(let j=0;j<3;j++){
          const y=146+19*j;
          p('M231 '+y+'L264 '+(y-14)+'L264 '+(y+2)+'L232 '+(y+14),'lagoon',2.6,.61+.32*cos(2*a-j*.93),m);
        }
      }
      p('M150 232L150 74','guava',3.3,.8+.17*sin(a));
      glint(150,30,13,'salt',a);
    }else if(name==='coupe'){
      // A low, single beltline. The wheels roll on a fixed road plane while
      // the chassis floats on its suspension and distant light slips past it.
      const lean=5.8*sin(a)+2.0*sin(2*a),jounce=-1.55*h+1.45*cos(2*a);
      const kick=on?stage.launch:0;
      const chassis=(x,y)=>[x+lean-8*kick,y+jounce+(x-150)*(.012*s+.048*kick)];
      for(let i=0;i<4;i++){
        const q=(u*(i%2?3:2)+.25*i)%1, y=72+i*10;
        const x=59+170*q;
        p('M'+at(x-24*q,y)+'L'+at(x+13,y),i%2?'dusk':'guava',1.9,.52*sin(PI*q)**2);
      }
      p('M41 179L22 176L24 163L43 151L141 116Q147 114 157 114L187 114L244 128L276 128L278 149L272 173L259 178M93 180L205 180','guava',3.6,.98,chassis);
      p('M103 138L147 121L163 121L157 136L103 138M166 136L172 121L186 121L206 133Z','pool',2.65,.92,chassis);
      p('M30 163L59 154M93 168L169 168L208 145L109 150M128 156L184 153M143 162L172 160','pool',2.35,.93,chassis);
      p('M41 149L104 136M218 137L261 137M242 122L270 122M269 145L273 145','guava',2.2,.89,chassis);
      for(const hub of [67,232]){
        const x=hub+lean-8*kick;
        circ(x,176,21.8,'guava',3.25);circ(x,176,14.8,'pool',2,.81);
        let spokes='';
        for(let j=0;j<3;j++){
          const q=j*T/3-6*a+.25*sin(a);
          spokes+='M'+at(x+11*cos(q),176+11*sin(q))+'Q'+at(x+10*cos(q-.45),176+10*sin(q-.45))+' '+at(x+6*cos(q-.89),176+6*sin(q-.89));
        }
        p(spokes,'salt',1.85,.86);
      }
      for(let j=0;j<4;j++){
        const y=203+j*9,x=150+(j%2?-18:18)*sin(2*a),w=104-j*13;
        const q=(u*4+j*.29)%1;
        p('M'+at(x-w,y)+'L'+at(x+w,y),j%2?'dusk':'pool',1.75,.34-j*.05);
        p('M'+at(x-w+1.55*q*w,y)+'L'+at(x-w+(.45+1.55*q)*w,y),j%2?'guava':'pool',2.5,.9*sin(q*PI));
      }
    }else if(name==='nightdrive'){
      // Perspective is nonlinear. A lane marker grows as it approaches the lens.
      const curve=sin(a)*.81+sin(2*a+.7)*.19+(bend||0)*.55;
      const pan=14*curve, zoom=.91+.057*cos(2*a)+.035*h+.055*crest;
      const car=(x,y)=>[150+(x-150)*zoom+pan,157+(y-157)*zoom+3.2*cos(2*a)+(x-150)*curve*(.018+.04*crest)];
      const vx=150+18*curve,vy=95+3*l;
      const horizon=98+2*s;
      const radius=67+3*k;
      p('M'+at(vx-radius,horizon)+'C'+at(vx-radius,horizon-84)+' '+at(vx+radius,horizon-84)+' '+at(vx+radius,horizon),'sorbet',2.9,.94);
      for(let j=0;j<5;j++){
        const q=(j+u*2)%5/5,dy=5+q*51,r=radius*Math.sqrt(1-dy*dy/(radius*radius));
        p('M'+at(vx-r,horizon-dy)+'L'+at(vx+r,horizon-dy),'guava',2.3,.84*sin(q*PI)**.64);
      }
      p('M32 108L108 108M192 108L268 108','dusk',1.65,.57);
      const point=(q,offset)=>at(vx+offset*(.14+.86*q)+curve*46*q*(1-q)-pan*q*q,vy+(270-vy)*q);
      for(const side of [-1,1]){
        p('M'+point(.59,side*75)+'Q'+point(.77,side*75)+' '+point(.96,side*75),'pool',2.1,.74);
        for(let j=0;j<3;j++){
          const q=(j/3+(on?stage.flow*2:4*u))%1;
          const r=.55+.41*q*q;
          p('M'+point(r,side*52)+'L'+point(r+.06*q,side*52),'opal',2.7,.96*sin(q*PI)**.64);
        }
      }
      for(let j=0;j<4;j++){
        const q=(j/4+(on?stage.flow*1.5:3*u))%1;
        const z=.59+.41*q*q;
        p('M'+point(z,-62*1.08)+'Q'+point(z-.01,0)+' '+point(z,62*1.08),'dusk',1.65,.57*sin(q*PI));
      }
      p('M49 181L40 148L50 141L76 138L95 116L205 116L224 138L250 141L260 148L251 181L218 193L82 193Z','guava',3.35,.98,car);
      p('M92 135L103 122L197 122L208 135ZM77 135L223 135M62 177L96 185L204 185L238 177','pool',2.35,.82,car);
      p('M52 150L248 150L243 164L57 164Z','guava',3.4,.82+.18*h,car);
      p('M62 157L126 157M174 157L238 157','sorbet',3.25,.5+.45*(.5+.5*cos(4*a)),car);
      p('M137 157L163 157M111 177L119 172L181 172L189 177','hibiscus',2.3,.71+.28*h,car);
      p('M59 189L59 198L85 198M241 189L241 198L215 198','pool',2.45,.72,car);
      if(stage){
        for(let i=0;i<2;i++){
          const drift=6+i*7+crest*7;
          p('M60 157L121 157M179 157L240 157','guava',3.1,(.13+.18*crest+.16*h)/(i+1),
            (x,y)=>{const [X,Y]=car(x,y);return [X-drift*curve,Y+drift]});
        }
      }
    }else if(name==='cocktail'){
      p('M48 92L251 92L150 195L48 92M150 200L150 246M100 255Q150 238 200 255Z','pool',3.3,.94);
      p('M80 111Q115 103 150 111Q185 119 220 111L150 182Z','hibiscus',3.15,.89,(x,y)=>[x,y+(190-y)*.068*Math.sin(2*a+x*.03)]);
      p('M140 135L93 50','salt',2.35);circ(123,104,11,'lagoon',2.7);
      p('M185 85Q177 44 210 41Q249 34 253 73Q256 99 231 105M218 73L236 56M218 73L241 76M218 73L204 51','sorbet',2.7);
      for(let j=0;j<3;j++){
        const q=(u*2+j/3)%1;
        circ(157+j*13+sin(a*2+j)*4,144-j*12-q*43,3+j*.45,'papaya',2,.88*sin(PI*q));
      }
      glint(62,65,14,'guava',a);glint(198,187,12,'salt',a*2);
    }else if(name==='sundown'){
      sun(150,129,85);
      if(!stage)surf(191,110,7);
      for(let j=0;j<2;j++){
        const x=58+j*29+sin(a)*8,y=54-j*25+l*4;
        p('M'+at(x-14,y-6-5*s)+'Q'+at(x-6,y-6)+' '+at(x,y+3)+'Q'+at(x+6,y-6)+' '+at(x+14,y-6-5*s),'salt',2.7,.9);
      }
      glint(246,98,10,'papaya',a);glint(228,67,7,'salt',a+PI);
    }else throw new Error('Unknown Miami study: '+name);
    return paths;
  }
  function u01(a){return ((a/T)%1+1)%1}
  const marquee=[[1,'sorbet','salt','lagoon'],[5,'guava','hibiscus','dusk'],[9,'papaya','sorbet','pool'],
    [17,'lagoon','pool','hibiscus'],[25,'guava','sorbet','papaya'],[33,'hibiscus','dusk','pool'],
    [41,'guava','salt','lagoon'],[49,'dusk','hibiscus','sorbet'],[57,'guava','papaya','pool'],
    [65,'hibiscus','dusk','opal'],[73,'sorbet','salt','lagoon'],[81,'papaya','guava','hibiscus'],
    [89,'lagoon','pool','dusk'],[97,'dusk','hibiscus','guava'],[105,'pool','salt','lagoon'],
    [113,'papaya','sorbet','guava'],[120.5,'salt','salt','salt'],[123,'guava','hibiscus','pool'],
    [129,'dusk','pool','lagoon'],[137,'guava','sorbet','papaya'],[145,'hibiscus','dusk','lagoon'],
    [153,'pool','opal','hibiscus'],[161,'sorbet','guava','dusk'],[169,'papaya','salt','pool'],[177,'sorbet','salt','lagoon']];
  // Line and subpath numbers identify the principal bends of each sign.
  const bindings={
    'sundown>palms':[['0.0','5.0'],['1.0','6.0'],['2.0','7.0'],['3.0','4.0'],['4.0','4.1']],
    'flamingo>paradise':[['0.0','1.0'],['1.0','2.1'],['4.0','2.0'],['5.0','0.0']],
    'flamingo>angelfish':[['0.0','0.0'],['1.0','1.0'],['4.0','3.0']],
    'coupe>nightdrive':[['4.0','19.0'],['5.0','20.0'],['6.1','21.0']],
    'fan>hotel':[['18.0','1.1'],['8.0','1.0'],['0.0','0.0'],['16.0','0.1']]
  };
  // Mid-poses keep the long tubes connected while a new silhouette emerges.
  // The upper duets use a single flight gesture. The road bends carry a roof
  // line from the side view through to the rear view.
  const flight=[
    'M-99 -26Q-55 -31 0 4Q55 -43 106 -43',
    'M-99 -26Q-51 -72 0 -11Q45 -80 106 -43',
    'M-74 -21Q-34 -11 0 17Q31 -15 78 -31',
    'M0 23Q-5 44 -17 57L0 48L16 57Q5 43 0 23'
  ];
  const boulevard=[
    'M-120 19Q-75 14 -33 -20Q-10 -36 42 -31L85 -4L119 3',
    'M-65 9Q-34 -14 -10 -17L37 -19L68 -2Z',
    'M-107 31Q-7 25 108 12',
    'M-79 45Q-8 41 74 28'
  ];
  const frond=[
    'M-23 -42Q-75 -117 -122 -38Q-74 -61 -23 -42',
    'M-19 -45Q-29 -100 33 -120Q7 -96 -19 -45',
    'M-15 -40Q53 -109 112 -45Q48 -66 -15 -40',
    'M-23 -33Q-50 17 -47 65L-34 65Q-35 14 -23 -33',
    'M-77 71Q-32 64 25 71'
  ];
  const marqueeArch=[
    'M-95 54L-95 11Q-95 -72 0 -72Q95 -72 95 11L95 54',
    'M-63 54L-63 10Q-63 -46 0 -46Q63 -46 63 10L63 54',
    'M-32 54L-32 11Q-32 -20 0 -20Q32 -20 32 11L32 54',
    'M-102 64L102 64'
  ];
  const guides={
    'sundown>palms':frond,'cocktail>palms':frond,'hibiscus>palms':frond,
    'flamingo>paradise':flight,'paradise>flamingo':flight,'flamingo>angelfish':flight,
    'fan>coupe':boulevard,'coupe>nightdrive':boulevard,'hotel>coupe':boulevard,
    'fan>hotel':marqueeArch,'agave>hotel':marqueeArch,'hibiscus>hotel':marqueeArch
  };
  return {names,titles,palette,frame,scenes,marquee,direct,crossing,bindings,guides};
})();
