/* SPDX-License-Identifier: AGPL-3.0-only */
// STONES. A jeweller's tray of twelve real cuts. Every cut is a set of planes with the angles and meetpoints of the trade, light is followed
// through those planes as it is through a stone, and the notes say which cut is seen, how it lies and how the light runs over it.
globalThis.Stones = (() => {
  const {V, clamp} = Core, {sub, cross, norm, dot} = V, {sin, cos, tan, PI, sqrt, abs, min, max, hypot} = Math, DEG = PI / 180;

  // ---- Planes. [nx, ny, nz, d] keeps the points with n·p <= d. The girdle lies at y = 0, the table looks up, the longest side runs along x.
  const EDGE = .028;                                                       // Half the thickness of a girdle, measured in half widths of the stone.
  const through = (a, b, c, inside = [0, 0, 0]) => { let n = norm(cross(sub(b, a), sub(c, a))), d = dot(n, a); return dot(n, inside) > d ? [...n.map(x => -x), -d] : [...n, d]; };
  const lean = (az, deg, r, y, up) => { const s = sin(deg * DEG), n = [s * cos(az), up * cos(deg * DEG), s * sin(az)]; return [...n, dot(n, [r * cos(az), y, r * sin(az)])]; };
  const wall = (nx, nz, d) => [nx, 0, nz, d];
  const meet = (p, q, r) => { const a = cross(q, r), b = cross(r, p), c = cross(p, q), k = 1 / dot(a, p); return a.map((x, i) => (x * p[3] + b[i] * q[3] + c[i] * r[3]) * k); };   // `cross` only reads the first three.

  // A brilliant over any outline: mains, stars and halves that meet in points, as a cutter lays them out. `rim` has the points of the girdle in
  // turn, [x, z, nx, nz], a main at every even one and the joint of two halves at every odd one.
  const brilliant = (rim, {table, crown, depth, star, lower, culet = 0, at = [0, 0], fine}) => {
    const m = rim.length, R = i => rim[(i + m) % m], up = i => { const [x, z] = R(i); return [x, EDGE, z]; }, down = i => { const [x, z] = R(i); return [x, -EDGE, z]; }, top = EDGE + crown;
    const T = i => { const [x, z] = R(i); return [at[0] + (x - at[0]) * table, top, at[1] + (z - at[1]) * table]; }, C = [at[0], -EDGE - depth, at[1]], out = [[0, 1, 0, top]], along = (p, i) => { const [, , nx, nz] = R(i); return [p[0] - nz, p[1], p[2] + nx]; };
    const main = i => through(up(i), along(up(i), i), T(i)), keel = i => through(down(i), along(down(i), i), C), mains = [], stars = [], halves = [], under = [], lowers = [];
    for (let i = 0; i < m; i += 2) {
      const [gx, gz, nx, nz] = R(i + 1), girdle = nx * gx + nz * gz, a = T(i), b = T(i + 2), mid = nx * (a[0] + b[0]) / 2 + nz * (a[2] + b[2]) / 2, centre = nx * C[0] + nz * C[2];
      const S = meet(main(i), main(i + 2), wall(nx, nz, mid + star * (girdle - mid))), L = meet(keel(i), keel(i + 2), wall(nx, nz, girdle + lower * (centre - girdle)));
      mains.push(main(i)); under.push(keel(i)); stars.push(through(a, b, S)); halves.push(through(S, up(i), up(i + 1)), through(S, up(i + 1), up(i + 2))); lowers.push(through(L, down(i), down(i + 1)), through(L, down(i + 1), down(i + 2)));
    }
    const girdle = rim.map(([x, z], i) => { const [u, w] = R(i + 1), l = hypot(u - x, w - z), n = [(w - z) / l, -(u - x) / l], d = n[0] * x + n[1] * z; return d < 0 ? wall(-n[0], -n[1], -d) : wall(...n, d); });
    out.push(...under, ...mains, ...stars, ...halves, ...lowers); if (culet) out.push([0, -1, 0, EDGE + depth * (1 - culet)]);
    return {planes: [...out, ...girdle], own: out.length, fine: fine.map(([x, z, nx, nz]) => wall(nx, nz, nx * x + nz * z))};
  };
  const around = (n, f) => Array.from({length: n}, (_, i) => f(i / n * 2 * PI, i));
  // A step cut: rows of facets that run parallel to the girdle. `sides` are [azimuth, distance], a row is [angle, how far it runs inward].
  const steps = (sides, crown, pavilion, square = 0) => {
    const out = [], row = (list, up) => { let u = 0, y = 0; for (const [deg, run] of list) { for (const [az, d] of sides) out.push(lean(az, deg, square ? d * (1 - u) : d - u, up * (EDGE + y), up)); y += run * tan(deg * DEG); u += run; } return y; };
    out.push([0, 1, 0, EDGE + row(crown, 1)]); row(pavilion, -1); const girdle = sides.map(([az, d]) => wall(cos(az), sin(az), d)); return {planes: [...out, ...girdle], own: out.length};
  };
  const eight = (a, b, corner) => { const c = (a + b - corner) / sqrt(2), h = PI / 4; return around(8, (az, i) => [az, i % 2 ? c : i % 4 ? b : a]); };

  const ellipse = (a, b) => t => { const n = norm([cos(t) / a, 0, sin(t) / b]); return [a * cos(t), b * sin(t), n[0], n[2]]; };
  const cushion = (a, b, p) => t => { const c = cos(t), s = sin(t), k = (abs(c) ** p + abs(s) ** p) ** (-1 / p), x = c * k, z = s * k, n = norm([Math.sign(x) * abs(x) ** (p - 1) / a, 0, Math.sign(z) * abs(z) ** (p - 1) / b]); return [a * x, b * z, n[0], n[2]]; };
  // Outlines with points are made of arcs. An arc runs from angle a to b on a circle round (cx, cz), and a point looks straight ahead.
  const arc = (cx, cz, r, a, b, f) => { const t = a + (b - a) * f; return [cx + r * cos(t), cz + r * sin(t), cos(t), sin(t)]; };
  const marquise = len => { const R = (len * len + 1) / 2, h = Math.asin(len / R), side = (s, f) => arc(0, -s * (R - 1), R, s * (PI / 2 - h), s * (PI / 2 + h), f); return n => { const q = n / 2; return Array.from({length: n}, (_, i) => i === 0 ? [len, 0, 1, 0] : i === q ? [-len, 0, -1, 0] : i < q ? side(1, i / q) : side(-1, 1 - (i - q) / q)); }; };
  const pear = tip => { const R = (tip * tip + 1) / 2, h = Math.asin(tip / R), up = f => arc(0, 1 - R, R, PI / 2 - h, PI / 2, f); return n => { const q = n / 4, half = i => i === 0 ? [tip, 0, 1, 0] : i <= q ? up((i / q) ** .92) : arc(0, 0, 1, PI / 2, PI, (i - q) / q); return Array.from({length: n}, (_, i) => { if (i <= n / 2) return half(i); const [x, z, a, b] = half(n - i); return [x, -z, a, -b]; }); }; };
  const trillion = bulge => n => Array.from({length: n}, (_, i) => { const third = n / 3, k = Math.floor(i / third), f = (i - k * third) / third, turn = k * 2 * PI / 3, h = Math.asin(.5 * sqrt(3) / bulge), cx = .5 - sqrt(bulge * bulge - .75), p = f === 0 ? [1, 0, 1, 0] : arc(cx * .5, cx * .5 * sqrt(3), bulge, PI / 3 - h, PI / 3 + h, f), c = cos(turn), s = sin(turn); return [p[0] * c - p[1] * s, p[0] * s + p[1] * c, p[2] * c - p[3] * s, p[2] * s + p[3] * c]; });

  const CUTS = {
    // GIA excellent: table 56%, crown 34.5 degrees, pavilion 40.75, stars 50%, lower halves 77%. 57 facets.
    round: () => brilliant(around(16, ellipse(1, 1)), {table: .56, crown: .44 * tan(34.5 * DEG), depth: tan(40.75 * DEG), star: .5, lower: .77, fine: around(72, ellipse(1, 1))}),
    oval: () => brilliant(around(16, ellipse(1.42, 1)), {table: .57, crown: .29, depth: .87, star: .52, lower: .78, fine: around(72, ellipse(1.42, 1))}),
    // Before 1900: a high crown, a small table, short lower halves and an open culet that is seen through the table as a small window.
    mine: () => brilliant(around(16, cushion(1.06, 1, 3)), {table: .46, crown: .43, depth: .98, star: .42, lower: .55, culet: .13, fine: around(72, cushion(1.06, 1, 3))}),
    pear: () => brilliant(pear(1.75)(16), {table: .56, crown: .29, depth: .87, star: .5, lower: .78, at: [.12, 0], fine: pear(1.75)(72)}),
    marquise: () => brilliant(marquise(2)(16), {table: .57, crown: .28, depth: .86, star: .5, lower: .78, fine: marquise(2)(72)}),
    trillion: () => brilliant(trillion(2.1)(12), {table: .56, crown: .21, depth: .66, star: .5, lower: .74, fine: trillion(2.1)(72)}),
    // Three steps above and three below, a keel instead of a point. 57 facets with the girdle.
    emerald: () => steps(eight(1.42, 1, .34), [[47, .12], [38, .12], [28, .12]], [[54, .24], [45, .33], [38, .43]]),
    asscher: () => steps(eight(1, 1, .40), [[50, .13], [41, .15], [31, .15]], [[54, .24], [46, .34], [38, .42]], 1),
    baguette: () => steps(around(4, (az, i) => [az, i % 2 ? 1 : 2.5]), [[42, .17], [27, .17]], [[52, .42], [40, .58]]),
    // The pavilion of a princess is a fan of chevrons from every corner. The profile in the middle of a side has four slopes.
    princess: () => {
      const out = [[0, 1, 0, EDGE + .235]], runs = [[63, .16], [54, .20], [46, .28], [40, .36]], mid = [[1, -EDGE]], turn = (p, k) => { const c = [1, 0, -1, 0][k], s = [0, 1, 0, -1][k]; return [p[0] * c - p[2] * s, p[1], p[0] * s + p[2] * c]; };
      for (const [deg, run] of runs) { const [x, y] = mid.at(-1); mid.push([x - run, y - run * tan(deg * DEG)]); }
      for (let k = 0; k < 4; k++) {
        for (const s of [1, -1]) for (let j = 1; j < 4; j++) out.push(through(turn([1, -EDGE, s], k), turn([mid[j][0], mid[j][1], 0], k), turn([mid[j + 1][0], mid[j + 1][1], 0], k)));
        out.push(through(turn([1, -EDGE, 1], k), turn([1, -EDGE, -1], k), turn([mid[1][0], mid[1][1], 0], k)), lean(k * PI / 2, 40, 1, EDGE, 1), lean(k * PI / 2 + PI / 4, 27, sqrt(2), EDGE, 1));
        for (const s of [1, -1]) out.push(through(turn([.70, EDGE + .235, 0], k), turn([.70, EDGE + .235, s * .52], k), turn([.90, EDGE + .115, s * .30], k)), through(turn([.70, EDGE + .235, s * .60], k), turn([.885, EDGE + .128, 0], k), turn([.94, EDGE + .05, s * .94], k)));
      }
      return {planes: [...out, ...around(4, az => wall(cos(az), sin(az), 1))], own: out.length};
    },
    // The full Dutch rose: 24 triangles over a flat base, as high as half its width.
    rose: () => {
      const A = [0, .94, 0], r = around(6, a => [.60 * cos(a), .70, .60 * sin(a)]), g = around(12, a => [cos(a), 0, sin(a)]), out = [[0, -1, 0, .05]], c = [0, .2, 0];
      for (let k = 0; k < 6; k++) { const p = r[k], q = r[(k + 1) % 6], l = g[2 * k], m = g[2 * k + 1], n = g[(2 * k + 2) % 12]; out.push(through(A, p, q, c), through(p, q, m, c), through(p, l, m, c), through(q, m, n, c)); }
      return {planes: [...out, ...around(12, a => wall(cos(a + PI / 12), sin(a + PI / 12), cos(PI / 12)))], own: out.length};
    },
    // A drop with facets all round and no girdle. It lies on its side.
    briolette: () => {
      const out = [], at = u => u < 0 ? [u, sqrt(max(0, 1 - u * u))] : [u * 1.95, (1 - u) ** .82 * (1 + .82 * u)], rows = [[-.86, 6], [-.52, 9], [-.06, 9], [.26, 9], [.50, 9], [.72, 9], [.92, 6]];
      rows.forEach(([u, n], j) => { const [x, r] = at(u), [x1, r1] = at(u + .01), l = hypot(x1 - x, r1 - r), nx = (r - r1) / l, nr = (x1 - x) / l; for (let i = 0; i < n; i++) { const a = (i + j % 2 / 2) / n * 2 * PI, q = [nx, nr * cos(a), nr * sin(a)]; out.push([...q, nx * x + nr * r]); } });
      return {planes: out, own: out.length};
    },
  };

  // ---- A body from its planes: every plane starts as a large sheet and is cut by all the others.
  const faces = planes => planes.map((p, i) => {
    const n = p, u = norm(cross(abs(n[1]) < .9 ? [0, 1, 0] : [1, 0, 0], n)), v = cross(n, u), c = [n[0] * p[3], n[1] * p[3], n[2] * p[3]]; let poly = [[-9, -9], [9, -9], [9, 9], [-9, 9]].map(([a, b]) => c.map((x, k) => x + u[k] * a + v[k] * b));
    for (let j = 0; j < planes.length && poly.length; j++) {
      if (j === i) continue; const q = planes[j], next = [], far = poly.map(x => x[0] * q[0] + x[1] * q[1] + x[2] * q[2] - q[3]);
      if (far.every(f => f <= 1e-7)) continue;
      for (let k = 0; k < poly.length; k++) { const a = poly[k], b = poly[(k + 1) % poly.length], s = far[k], t = far[(k + 1) % poly.length]; if (s <= 0) next.push(a); if (s < 0 !== t < 0 && s !== t) { const f = s / (s - t); next.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]); } }
      poly = next;
    }
    return poly.length > 2 ? poly : [];
  });
  // ---- What the light passes. The studio is worked out once for a picture as a map of the upper half of the sky, the ground as a map from above.
  const COMMON = `
const float PI=3.14159265;
uniform sampler2D uSky,uLand;uniform vec4 uMap;uniform float uPale;
vec2 fold(vec3 d){vec2 p=d.xz/(abs(d.x)+abs(d.y)+abs(d.z));return vec2(p.x+p.y,p.x-p.y)*.5+.5;}
vec3 unfold(vec2 u){u=u*2.-1.;vec2 p=vec2(u.x+u.y,u.x-u.y)*.5;return normalize(vec3(p.x,1.-abs(p.x)-abs(p.y),p.y));}
// The ground as a stone sees it. Beyond the picture it fades.
vec3 land(vec2 g){vec2 u=(g-uMap.xy)*uMap.zw,far=max(abs(u-.5)-.49,0.);return texture(uLand,u).rgb/(1.+9.*dot(far,far));}`;

  // ---- The ground: a slab of pale quartzite and a slab of slate, both as they split. Their height is worked out once, and from it their slopes and the small
  // shadows of the raking lamp. A slab is SLAB units wide and deep and meets itself at its edges, wider than any picture.
  const SLAB = [18, 10.125], FINE = 3.1, TILT = .21, RAKE = [-.828, -.561];     // RAKE is where the big box stands, seen from above. TILT turns the layers of the rock against the picture.
  const NOISE = `
uint mixed(uvec2 q,uint s){q=q*uvec2(1597334673u,3812015801u)+s*uvec2(2654435769u,1640531527u);uint n=(q.x^q.y)*1597334673u;n^=n>>15;n*=2246822519u;return n^(n>>13);}
uint cell(vec2 i,ivec2 per,uint s){ivec2 k=ivec2(i);k=((k%per)+per)%per;return mixed(uvec2(k),s);}
float rnd(vec2 i,ivec2 per,uint s){return float(cell(i,per,s)&65535u)/65535.;}
vec2 dirn(vec2 i,ivec2 per,uint s){float a=float(cell(i,per,s)&65535u)/65536.*6.2831853;return vec2(cos(a),sin(a));}
float N(vec2 p,ivec2 per,uint s){vec2 q=p*vec2(per),i=floor(q),f=q-i,u=f*f*f*(f*(f*6.-15.)+10.);const vec2 e=vec2(1.,0.);
  return 1.5*mix(mix(dot(dirn(i,per,s),f),dot(dirn(i+e,per,s),f-e),u.x),mix(dot(dirn(i+e.yx,per,s),f-e.yx),dot(dirn(i+1.,per,s),f-1.),u.x),u.y);}
float F(vec2 p,ivec2 per,int n,uint s){float a=.55,r=0.;for(int i=0;i<n;i++){r+=a*N(p,per,s+uint(i)*7u);per*=2;a*=.5;}return r;}
// Distance to the nearest of scattered points, and a number of its own for each.
vec2 spots(vec2 p,ivec2 per,uint s){vec2 q=p*vec2(per),i=floor(q),f=q-i;vec2 best=vec2(9.,0.);for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){vec2 e=vec2(x,y),c=e+vec2(rnd(i+e,per,s),rnd(i+e,per,s+1u))-f;float d=length(c);if(d<best.x)best=vec2(d,rnd(i+e,per,s+2u));}return best;}
`;
  // x is height, y is tone, z how much it shines.
  const QUARTZITE = NOISE + `
// A leaf whose broken edge goes down in three small stairs. Where it is worn it fades into the leaf below.
float leaf(vec2 p,ivec2 per,float cut,uint s){float worn=smoothstep(-.02,.42,N(p,per+ivec2(1,2),s+99u)),f=F(p,per,3,s),k=mix(1.,.10,worn),w=mix(.0035,.16,worn),h=0.;
  float rag=.115*F(p,per*9,4,s+90u)+.030*F(p,per*50,2,s+95u);
  for(int j=0;j<3;j++){float own=.030*N(p,per*ivec2(13+5*j,11+4*j),s+70u+uint(j));h+=smoothstep(-w,w,f+k*(rag+own)-cut-.024*float(j))*(j==0?.5:.25);}return h;}
vec3 rock(vec2 p){
  vec2 q=p+vec2(F(p,ivec2(3,2),3,1u)*.025,F(p,ivec2(2,2),3,2u)*.035);
  float a=leaf(q,ivec2(2,3),.02,210u),b=leaf(q+.31,ivec2(3,3),.17,220u),c=leaf(q+.57,ivec2(4,5),.27,230u),d=leaf(q+.83,ivec2(7,8),.36,240u);
  float slow=F(p,ivec2(2,2),3,203u),wave=F(q,ivec2(5,11),4,250u),grain=F(q+.012*N(p,ivec2(30,24),261u),ivec2(44,170),4,260u)*smoothstep(-.35,.30,F(p,ivec2(7,6),2,262u)),vein=N(q,ivec2(9,58),266u),seam=1.-smoothstep(.0,.055,abs(F(q,ivec2(3,17),4,268u)+.06)),calm=smoothstep(-.25,.35,F(q+.19,ivec2(5,6),3,270u)+(b-.3)*.35);
  float flake=smoothstep(.34,.46,F(q,ivec2(34,38),3,271u))*calm;
  float h=slow*.09+a*.042+b*.034+c*.024+d*.010+wave*.024+grain*.0068+vein*.0040-flake*.006;
  float tone=.60+slow*.34+(a-.5)*.12-(b-.3)*.12+(c-.2)*.10+wave*.30+grain*.24+vein*.09-seam*.17*smoothstep(-.2,.3,slow+vein*.4)-flake*.04;return vec3(h,tone,calm);}`;
  const SLATE = NOISE + `
// One thin leaf of the rock that still sits on the leaf below. Its edge is ragged, steep on one side of the slab and worn away on the other.
float leaf(vec2 p,ivec2 per,float cut,uint s){float worn=smoothstep(-.08,.40,N(p,per+ivec2(2,1),s+99u)),f=F(p,per,3,s)+(.13*F(p,per*7,3,s+90u)+.022*F(p,per*40,2,s+95u))*mix(1.,.12,worn),w=mix(.005,.15,worn);return smoothstep(cut-w,cut+w,f);}
vec3 rock(vec2 p){
  vec2 q=p+vec2(F(p,ivec2(4,2),3,1u)*.03,F(p,ivec2(3,2),3,2u)*.03);
  float a=leaf(q,ivec2(3,3),.05,10u),b=leaf(q+.21,ivec2(4,3),.16,20u),c=leaf(q+.43,ivec2(5,4),.24,30u),d=leaf(q+.77,ivec2(8,7),.30,40u);
  float slow=F(p,ivec2(2,2),3,3u),wave=F(q,ivec2(9,14),4,50u),grain=F(q,ivec2(26,210),3,60u),vein=N(q,ivec2(7,60),66u);
  float h=slow*.10+a*.034+b*.027+c*.021+d*.010+wave*.026+grain*.0060+vein*.0045;
  float chip=smoothstep(.30,.60,F(q,ivec2(60,48),3,71u));h-=chip*.006;
  float tone=.5+slow*.45+(a-.5)*.16-(b-.3)*.14+(c-.2)*.12+wave*.30+grain*.30+vein*.14;return vec3(h,tone,.5+wave*.7-chip*.4);}`;
  const RAISE = rock => rock + `
uniform vec2 uRes;out vec4 o;void main(){o=vec4(rock(gl_FragCoord.xy/uRes),1.);}`;
  // Slope, tone, and how high the horizon stands towards the lamp. The small shadows and the dark in every hole come from that.
  const CARVE = `
uniform sampler2D uTex;uniform vec2 uRes,uSize,uLampAt;uniform float uSteep;out vec4 o;
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
void main(){vec2 u=gl_FragCoord.xy/uRes,e=1./uRes,t=uSize/uRes;vec3 c=texture(uTex,u).rgb;
  vec2 s=vec2(texture(uTex,u+vec2(e.x,0.)).r-texture(uTex,u-vec2(e.x,0.)).r,texture(uTex,u+vec2(0.,e.y)).r-texture(uTex,u-vec2(0.,e.y)).r)/(2.*t);
  float horizon=0.,j=hash(gl_FragCoord.xy);for(int i=0;i<40;i++){float r=.006*exp2((float(i)+j)*.150)-.003;horizon=max(horizon,(texture(uTex,u+uLampAt*r/uSize).r-c.r)/(r+.004));}
  float hole=0.;for(int k=0;k<10;k++){float a=(float(k)+j)*.6283185;for(int i=1;i<5;i++){float r=.012*exp2(float(i)*1.1);hole+=max(0.,texture(uTex,u+vec2(cos(a),sin(a))*r/uSize).r-c.r)/r;}}
  float dither=(j-.5)/255.;o=vec4(s/uSteep*.5+.5+dither,clamp(horizon/2.2,0.,1.),clamp(c.g*(1.-.22*smoothstep(.3,4.,hole)),0.,1.)+dither);}`;
  // The finest layer, for the eye from close by. x and y are slope, z is tone, w holds for each glint of mica the hour at which it lights up.
  const GRIT = pale => NOISE + `
uniform vec2 uRes;out vec4 o;
// Sugar grain: every grain is a small crystal that lies its own way. x is height, y a number of its own.
vec2 sugar(vec2 p,ivec2 per,float tilt,uint s){vec2 q=p*vec2(per),i=floor(q),f=q-i;float best=9.;vec2 r=vec2(0.);for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){vec2 e=vec2(x,y),c=e+vec2(rnd(i+e,per,s),rnd(i+e,per,s+1u))-f;float d=dot(c,c);if(d<best){best=d;float own=rnd(i+e,per,s+2u);r=vec2(dot(c,dirn(i+e,per,s+3u))*tilt*(.3+own),own);}}return vec2(r.x*${FINE}/float(per.x),r.y);}
float h(vec2 p){${pale
    ? 'return .0016*F(p,ivec2(26,44),2,1u)+sugar(p,ivec2(132),.105,310u).x+sugar(p,ivec2(250),.09,330u).x;'
    : 'return .0050*F(p,ivec2(22,64),4,1u)+.0034*F(p,ivec2(60,230),3,2u)+.0022*F(p,ivec2(240),1,3u);'}}
void main(){vec2 p=gl_FragCoord.xy/uRes,e=1./uRes;float t=${FINE}/uRes.x;vec2 s=vec2(h(p+vec2(e.x,0.))-h(p-vec2(e.x,0.)),h(p+vec2(0.,e.y))-h(p-vec2(0.,e.y)))/(2.*t);
  vec2 m=spots(p,ivec2(150),9u);float glint=(1.-smoothstep(.12,.34,m.x))*step(.945,m.y);
  o=vec4(s*.5+.5,${pale ? '.5+.50*(sugar(p,ivec2(132),.105,310u).y-.5)+.34*F(p,ivec2(40),3,7u)' : '.5+.5*F(p,ivec2(52),4,7u)+.25*N(p,ivec2(256),8u)'},glint>.5?.1+.9*fract(m.y*1730.):0.);}`;
  // The light on the ground: the raking lamp on its relief, less what the stones keep from it, and what they throw there.
  const GROUND = COMMON + `
uniform sampler2D uFall,uGlow,uRock,uGrit,uLow;uniform vec3 uPool,uSun,uCam;uniform vec4 uPlace;uniform vec2 uKey;uniform float uHaze,uSwing;
vec2 slab(vec2 g){return vec2(uPlace.z*g.x+uPlace.w*g.y,uPlace.z*g.y-uPlace.w*g.x)+uPlace.xy;}
vec3 deep(vec2 g){return texture(uLow,slab(g)/vec2(${SLAB.map(x => x.toFixed(3)).join()})).rgb;}
float high(vec2 g){return deep(g).r;}
vec3 ground(vec2 g,float haze){
  vec2 a=slab(g),fine=a/${FINE.toFixed(2)};vec4 R=texture(uRock,a/vec2(${SLAB.map(x => x.toFixed(3)).join()}),haze),G=texture(uGrit,fine,haze),H=texture(uGrit,fine*.387+.29,haze);vec3 D=deep(g);float h=D.r;
  vec2 s=(R.xy-.5)*2.*STEEP+((G.xy-.5)*2.+(H.xy-.5)*1.3)*GRAIN;s=vec2(uPlace.z*s.x-uPlace.w*s.y,uPlace.w*s.x+uPlace.z*s.y);vec3 n=normalize(vec3(-s.x,1.,-s.y));
  vec2 u=(g-uMap.xy)*uMap.zw;float r=length((g-uPool.xy)*vec2(.8,1.))/uPool.z,pool=mix(1./(1.+r*r*r*.6),1./(1.+r*r*.34),uPale);
  // The lamp stands low, so that every edge has a bright and a dark side.
  vec3 L=normalize(vec3(uKey.x,.56,uKey.y));float sunlit=1.-smoothstep(-SOFT,SOFT*1.25,R.z*2.2-L.y/length(L.xz)),key=max(dot(n,L),0.)/L.y*mix(DIM,1.,sunlit),sky=(.55+.45*n.y)/(1.+DEPTH*R.z);
  vec3 shade=clamp(texture(uFall,u-uKey*FOOT*h*uMap.zw).rgb,0.,1.)*mix(.97,.93,uPale);float core=max(shade.r,max(shade.g,shade.b));shade=mix(shade,vec3(core),.5*uPale*core*core);      // Close under a stone there is hardly light left to be coloured.
  float tone=R.w+(G.z-.5)*.16+(H.z-.5)*.14;vec3 rock=mix(DARK,LIGHT,clamp(tone,0.,1.))*mix(vec3(1.),WALL,smoothstep(.15,.8,R.z));
  vec3 c=rock*pool*(1.-shade)*(KEY*key+AMBIENT*sky);
  // Where it lies turned to the lamp it shines a little.
  vec3 v=normalize(uCam-vec3(g.x,0.,g.y)),half_=normalize(L+v);float gloss=pow(max(dot(n,half_),0.),SHARP);c+=SHINE*gloss*sunlit*pool*(1.-shade);
  MICA
  vec3 thrown=texture(uGlow,u-uSun.xz/uSun.y*h*uMap.zw).rgb;return c+thrown*mix(rock*GAIN,rock*1.25,uPale)*clamp(dot(n,uSun)/uSun.y,0.,2.);}
`;
  const MATTER = {
    pale: {rock: QUARTZITE, fill: {STEEP: '1.60', DARK: 'vec3(.70,.625,.53)', LIGHT: 'vec3(1.36,1.285,1.165)', KEY: '.70', AMBIENT: '.40', SHARP: '22.', SHINE: 'vec3(.09,.088,.082)', GAIN: '1.', DIM: '.20', DEPTH: '1.3', WALL: 'vec3(1.,.95,.87)', GRAIN: 'mix(.14,.95,D.b)', SOFT: '.07', FOOT: '.42',
      MICA: 'float m=textureLod(uGrit,fine,0.).w,lit=step(.09,m)*pow(max(cos(6.2832*((m-.1)/.9-uSwing*.35-g.x*.05)),0.),30.);c+=vec3(1.,.98,.94)*1.1*lit*pool*(1.-shade)*exp2(-haze*2.);'}},
    deep: {rock: SLATE, fill: {STEEP: '1.60', DARK: 'vec3(.0050,.0056,.0068)', LIGHT: 'vec3(.064,.071,.083)', KEY: '.86', AMBIENT: '.22', SHARP: '14.', SHINE: 'vec3(.022,.023,.026)', GAIN: '9.', DIM: '.24', DEPTH: '1.6', WALL: 'vec3(1.)', GRAIN: '1.', SOFT: '.16', FOOT: '1.282',
      MICA: 'float m=textureLod(uGrit,fine,0.).w,lit=step(.09,m)*pow(max(cos(6.2832*((m-.1)/.9-uSwing*.35-g.x*.05)),0.),40.);c+=vec3(1.,.97,.92)*.24*lit*pool*(1.-shade)*exp2(-haze*2.);'}},
  };
  const GROUNDS = Object.fromEntries(Object.entries(MATTER).map(([k, m]) => [k, Object.entries(m.fill).reduce((code, [name, value]) => code.replace(new RegExp(`\\b${name}\\b`, 'g'), value), GROUND)]));
  const LAND = code => code + `
uniform vec2 uRes;out vec4 o;void main(){o=vec4(ground(uMap.xy+gl_FragCoord.xy/uRes/uMap.zw,0.),1.);}`;
  const FLOOR = code => code + `
uniform vec2 uRes;uniform vec3 uRight,uUp,uAhead;uniform float uTan;out vec4 o;
void main(){vec2 q=(gl_FragCoord.xy*2.-uRes)/uRes.y;vec3 d=uAhead+(uRight*q.x+uUp*q.y)*uTan;d/=min(d.y,-.02);vec2 g=uCam.xz-d.xz*uCam.y;for(int i=0;i<2;i++)g=uCam.xz-d.xz*(uCam.y-high(g));   // What stands high is nearer to the camera.
  float out_=length(q*vec2(uRes.y/uRes.x*1.5,1.));vec3 c=ground(g,uHaze*smoothstep(.45,1.45,out_));o=vec4(c/(1.+max(c.r,max(c.g,c.b))),1.);}`;
  // A loop of fixed length runs twice as fast as one that ends early, so there is a program for each of these numbers of planes.
  const SIZES = [24, 40, 58, 74, 104], PLANES = n => `
uniform vec4 uP[${n}];
int leave(vec3 o,vec3 d,out float t){float best=1e-9;int hit=0;for(int i=0;i<${n};i++){vec4 p=uP[i];float r=dot(p.xyz,d)/max(p.w-dot(p.xyz,o),1e-6);if(r>best){best=r;hit=i;}}t=1./best;return hit;}`;
  const SKY = COMMON + `
uniform vec2 uRes;uniform vec3 uEye;uniform float uSwing,uSpark,uStrip;out vec4 o;
float lamp(vec3 d,vec3 c,vec2 size,float roll,float soft){c=normalize(c);vec3 r=normalize(cross(abs(c.y)>.98?vec3(0.,0.,1.):vec3(0.,1.,0.),c)),u=cross(c,r);float z=dot(d,c);if(z<=.05)return 0.;vec2 q=vec2(dot(d,r),dot(d,u))/z;float a=cos(roll),b=sin(roll);q=vec2(a*q.x+b*q.y,a*q.y-b*q.x);
  vec2 e=smoothstep(size+soft,size-soft,abs(q));vec2 f=q/size;return e.x*e.y*(.42+.85*exp(-1.1*dot(f-vec2(.25,.2),f-vec2(.25,.2))));}
vec3 turn(vec3 d,float a){float c=cos(a),s=sin(a);return vec3(c*d.x-s*d.z,d.y,s*d.x+c*d.z);}
void main(){
  vec3 d=unfold(gl_FragCoord.xy/uRes),w=turn(d,uSwing);vec3 c=vec3(mix(.015,.04,uPale))*(.4+.6*d.y);
  c+=2.6*lamp(d,vec3(-.62,.66,-.42),vec2(.40,.62),.30,.03);                      // The big soft box behind the left shoulder of the stone.
  c+=2.2*lamp(d,vec3(.60,.72,-.36),vec2(.26,.40),-.35,.03);
  c+=2.6*lamp(w,vec3(.95,.36,.12),vec2(.14,.52),.0,.02)*uStrip;                   // Three strips that swing.
  c+=2.4*lamp(w,vec3(-.86,.34,.40),vec2(.16,.40),.0,.02)*uStrip;
  c+=2.2*lamp(w,vec3(.22,.42,.90),vec2(.62,.11),.10,.02)*uStrip;
  c+=2.2*lamp(d,vec3(.05,.42,-.92),vec2(.50,.12),-.06,.02);
  c+=1.8*lamp(d,vec3(.30,.90,.34),vec2(.15,.20),.6,.02);
  for(int i=0;i<9;i++){float f=float(i),a=f*2.39996+.4,h=.34+.58*fract(f*.618+.2);vec3 p=vec3(cos(a)*sqrt(1.-h*h),h,sin(a)*sqrt(1.-h*h));float z=dot(w,p);c+=vec3(1.05,1.,.93)*uSpark*smoothstep(.99925,.99955,z);}   // Bare bulbs. Only small lights make fire.
  c*=1.18*smoothstep(.984,.962,dot(d,uEye));                                           // The camera is a black flag, and the stone sees it.
  o=vec4(c,1.);}`;
  // A stone is drawn as its bare silhouette. Its facets are found by the ray, because a hundred small triangles would shade most pixels several times.
  const STONE_V = `
layout(location=0) in vec2 aP;uniform float uDepth;void main(){gl_Position=vec4(aP,uDepth,1.);}`;
  // uX, uY and uZ are the axes of the stone in the room, as long as the stone is large.
  const STONE_F = n => COMMON + PLANES(n) + `
uniform vec3 uX,uY,uZ,uAt,uEye,uIor,uBody;uniform int uS,uRaw,uNew;uniform vec3 uGrain;uniform float uSize,uLight,uKeep,uSheen;uniform vec2 uRes;uniform vec3 uRayX,uRayY,uRay;out vec4 o;
vec3 room(vec3 d){return (uX*d.x+uY*d.y+uZ*d.z)/uSize;}
vec3 seen(vec3 d,vec3 p){if(d.y>0.)return textureLod(uSky,fold(d),0.).rgb;return land(p.xz-d.xz*(max(p.y,0.)/min(d.y,-.04)));}
float one(vec3 d,vec3 p,vec3 m){return dot(seen(d,p),m);}
vec3 mirror(float c,vec3 ior){vec3 g=sqrt(max(ior*ior-1.+c*c,0.)),a=(g-c)/(g+c),b=(c*(g+c)-1.)/(c*(g-c)+1.);return .5*a*a*(1.+b*b);}
// The skin of a crystal as it is found: dull, with soft steps where it grew. Every facet that is ground opens a window in it.
float line(float x){float i=floor(x),f=x-i;f=f*f*(3.-2.*f);return mix(fract(sin(i*91.7)*4375.5),fract(sin((i+1.)*91.7)*4375.5),f)-.5;}
vec3 skin(vec3 n,vec3 p){vec3 t=cross(n,uGrain);float l=length(t);t=l>.2?t/l:normalize(cross(n,vec3(.3,.2,1.)));vec3 along=cross(n,t);float s=dot(p,t),r=dot(p,along);
  s+=.05*sin(r*3.+s*5.);float ridge=line(s*7.)*.22+line(s*19.)*.20+line(s*53.)*.13;return normalize(n+t*ridge*(.55+.9*line(r*1.7+7.)+.45)+along*(line(r*4.+s*3.)*.07)+.05*cos(p.yzx*5.+2.*sin(p.zxy*4.)));}
float grit(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);float s=0.;for(int k=0;k<8;k++){vec3 e=vec3(k&1,(k>>1)&1,k>>2),h=fract((i+e)*.1031);h+=dot(h,h.zyx+31.32);vec3 m=mix(1.-f,f,e);s+=m.x*m.y*m.z*fract((h.x+h.y)*h.z);}return s;}
vec3 dull(vec3 n,vec3 p){vec3 g=room(n);float e=.08+1.05*max(dot(g,normalize(vec3(-.55,.70,-.40))),0.)+.45*max(dot(g,normalize(vec3(.85,.40,.25))),0.)+.18*max(-g.y,0.)*uPale;return e*(.80+.24*grit(p*9.)+.16*grit(p*41.))*mix(vec3(.55),exp(-uBody*.72),.90);}
vec3 through(vec3 v,vec3 ior){
  float near=-1e9;int face=0;for(int i=0;i<${n};i++){vec4 q=uP[i];float k=dot(q.xyz,v),s=(q.w-dot(q.xyz,uEye))/min(k,-1e-6);if(k<0.&&s>near){near=s;face=i;}}
  vec3 p=uEye+v*near,n=uP[face].xyz;bool raw=face>=uRaw;if(raw)n=skin(n,p);float c=-dot(v,n);if(c<=0.)return vec3(0.);
  vec3 F=mirror(c,ior),at=uAt+uX*p.x+uY*p.y+uZ*p.z,sum=seen(room(reflect(v,n)),at);sum*=F*mix(vec3(raw?.8:mix(.18,.26,uPale)),vec3(1.),smoothstep(4.,14.,sum));   // The big boxes are kept off the outside, so that the crown does not go grey.
  vec3 dr=refract(v,n,1./ior.r),d=refract(v,n,1./ior.g),db=refract(v,n,1./ior.b),w=(1.-F)*uLight*(raw?.62:1.);if(raw)sum+=(1.-F)*.34*dull(n,p);dr-=d;db-=d;float far=0.,t;if(face==uNew)sum+=uSheen*(1.-c*c*.6);           // One path, and how far red and blue lean away from it.
  for(int b=0;b<8;b++){
    int hit=leave(p,d,t);p+=d*t;far+=t;n=uP[hit].xyz;if(hit>=uRaw){sum+=w*.34*exp(-uBody*far)*dull(-n,p);w*=.55;n=skin(n,p);}vec3 cs=vec3(dot(d+dr,n),dot(d,n),dot(d+db,n)),k=1.-ior*ior*(1.-cs*cs),R=vec3(1.);
    if(max(k.r,max(k.g,k.b))>0.){
      vec3 ct=sqrt(max(k,0.)),a=(ior*cs-ct)/(ior*cs+ct),q=(cs-ior*ct)/(cs+ior*ct);R=mix(vec3(1.),.5*(a*a+q*q),step(0.,k));vec3 T=w*(1.-R)*exp(-uBody*far),e=ct-ior*cs;at=uAt+uX*p.x+uY*p.y+uZ*p.z;
      if(T.r>.002)sum.r+=T.r*one(room(ior.r*(d+dr)+e.r*n),at,vec3(1.,0.,0.));if(T.g>.002)sum.g+=T.g*one(room(ior.g*d+e.g*n),at,vec3(0.,1.,0.));if(T.b>.002)sum.b+=T.b*one(room(ior.b*(d+db)+e.b*n),at,vec3(0.,0.,1.));}
    w*=R*uKeep;if(max(w.r,max(w.g,w.b))<.04)break;d=reflect(d,n);dr=reflect(dr,n);db=reflect(db,n);}
  return sum;}
void main(){
  vec3 s=vec3(0.);float k=1./float(uS);
  for(int i=0;i<uS;i++){float f=(float(i)+.5)*k;vec2 j=vec2(f,fract(float(i)*.618034+.31))-.5,q=((gl_FragCoord.xy+j)*2.-uRes)/uRes.y;vec3 c=through(normalize(uRay+uRayX*q.x+uRayY*q.y),uIor+(uIor.z-uIor.x)*.5*(f-.5));s+=c/(1.+max(c.r,max(c.g,c.b)));}
  o=vec4(s*k,1.);}`;
  // The shadow is the stone itself, thrown on the ground from many places of the lamps, so it is soft where it should be.
  const FALL_V = `
layout(location=0) in vec3 aP;layout(location=1) in vec3 aN;uniform vec3 uX,uY,uZ,uAt;uniform vec4 uMap;uniform vec4 uL[48];uniform int uEach;flat out float vW;
void main(){vec4 L=uL[gl_InstanceID*uEach];vec3 p=uAt+uX*aP.x+uY*aP.y+uZ*aP.z,n=uX*aN.x+uY*aN.y+uZ*aN.z;vec2 g=p.xz-L.xz*(max(p.y,0.)/L.y),u=(g-uMap.xy)*uMap.zw;vW=L.w*float(uEach);gl_Position=dot(n,L.xyz)>0.?vec4(u*2.-1.,0.,1.):vec4(9.,9.,9.,1.);}`;
  const FALL_F = `uniform vec3 uVeil;flat in float vW;out vec4 o;void main(){o=vec4(uVeil*vW,1.);}`;
  // The light a stone throws. Every point is a ray of one colour from the bulb that leads, followed until it leaves the stone and meets the ground.
  const GLOW_V = n => PLANES(n) + `
uniform vec3 uX,uY,uZ,uAt,uSun,uIor,uBody;uniform float uSize,uSide,uReach,uDot,uBlur,uForce;uniform vec4 uMap;out vec3 vC;
void main(){
  int col=gl_InstanceID;float ior=col==0?uIor.r:col==1?uIor.g:uIor.b;vec3 L=vec3(dot(uSun,uX),dot(uSun,uY),dot(uSun,uZ))/uSize,r=normalize(cross(abs(L.y)>.9?vec3(1.,0.,0.):vec3(0.,1.,0.),L)),u=cross(L,r),d=-L;
  vec2 q=(vec2(float(gl_VertexID%int(uSide)),float(gl_VertexID/int(uSide)))+.5+.33*float(col))/uSide*2.-1.;vec3 p=(r*q.x+u*q.y)*uReach+L*9.;gl_Position=vec4(9.,9.,9.,1.);gl_PointSize=1.;vC=vec3(0.);
  float a=-1e9,b=1e9;int hit=0;for(int i=0;i<${n};i++){float k=dot(uP[i].xyz,d),m=uP[i].w-dot(uP[i].xyz,p);if(k<-1e-5){float s=m/k;if(s>a){a=s;hit=i;}}else if(k>1e-5)b=min(b,m/k);else if(m<0.)return;}
  if(a>b)return;p+=d*a;vec3 n=uP[hit].xyz;float c=-dot(d,n),w=1.-(.04+.96*pow(1.-c,5.)),far=0.,t;d=refract(d,n,1./ior);
  for(int i=0;i<7;i++){hit=leave(p,d,t);p+=d*t;far+=t;n=uP[hit].xyz;c=dot(d,n);float k=1.-ior*ior*(1.-c*c);
    if(k>0.){float ct=sqrt(k),e=(ior*c-ct)/(ior*c+ct),f=(c-ior*ct)/(c+ior*ct);w*=1.-.5*(e*e+f*f);vec3 g=ior*d+(ct-ior*c)*n,D=(uX*g.x+uY*g.y+uZ*g.z)/uSize,P=uAt+uX*p.x+uY*p.y+uZ*p.z;float down=smoothstep(-.12,-.55,D.y);if(down<=0.)return;
      float run=max(P.y,0.)/-D.y,wide=max(uDot/-D.y,uDot*.7+run*uBlur);vec2 h=P.xz+D.xz*run,v=(h-uMap.xy)*uMap.zw;gl_Position=vec4(v*2.-1.,0.,1.);gl_PointSize=wide;vC=uForce*down*w*exp(-uBody*far)/(wide*wide)*(col==0?vec3(1.,0.,0.):col==1?vec3(0.,1.,0.):vec3(0.,0.,1.));return;}
    d=reflect(d,n);}}`;
  const GLOW_F = `in vec3 vC;out vec4 o;void main(){vec2 q=gl_PointCoord*2.-1.;float r=dot(q,q);if(r>1.)discard;o=vec4(vC*(1.-r)*(1.-r)*3.,1.);}`;
  const SOFT = `uniform sampler2D uTex;uniform vec2 uRes,uStep;out vec4 o;void main(){vec2 u=gl_FragCoord.xy/uRes,e=uStep/uRes;vec3 s=vec3(0.);float w=0.;for(int i=-5;i<=5;i++){float f=float(i),k=exp(-f*f*.09);s+=k*texture(uTex,u+e*f).rgb;w+=k;}o=vec4(s/w,1.);}`;
  const HALF = `uniform sampler2D uTex;uniform vec2 uRes;uniform float uFirst;out vec4 o;void main(){vec2 u=gl_FragCoord.xy/uRes,e=.5/uRes;vec3 s=vec3(0.);for(int i=0;i<4;i++){vec3 c=texture(uTex,u+(vec2(i&1,i>>1)-.5)*2.*e).rgb;if(uFirst>.5){c=c/max(1.-c,vec3(.02));c=max(c-1.1,0.);c=min(c,vec3(12.));}s+=c;}o=vec4(s*.25,1.);}`;
  const LAST = `uniform sampler2D uTex,uA,uB,uC;uniform vec2 uRes;uniform float uT;out vec4 o;
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
void main(){vec2 u=gl_FragCoord.xy/uRes;vec3 c=texture(uTex,u).rgb;c=c/max(1.-max(c.r,max(c.g,c.b)),.01);c+=texture(uA,u).rgb*.05+texture(uB,u).rgb*.05+texture(uC,u).rgb*.05;
  c=c*(1.+c*.10)/(1.+c*.62);c=pow(clamp(c,0.,1.),vec3(1./2.2));c=mix(c,c*c*(3.-2.*c),.18);
  c+=(hash(gl_FragCoord.xy+fract(uT*7.13)*713.)+hash(gl_FragCoord.xy*1.7+fract(uT*3.7)*311.)-1.)*.012;o=vec4(c,1.);}`;

  // ---- The drawing of a scene. It knows nothing of the song.
  const make = canvas => {
    const E = Core.engine(canvas), {gl} = E, P = {sky: E.program(SKY), fall: E.program(FALL_F, FALL_V), soft: E.program(SOFT), half: E.program(HALF), last: E.program(LAST)}, sky = E.target(384, 384), fall = E.target(720, 405), fall2 = E.target(720, 405), glow = E.target(1024, 576), land = E.target(1024, 576), none = gl.createVertexArray(), inside = Object.fromEntries(SIZES.map(n => [n, {stone: E.program(STONE_F(n), STONE_V), glow: E.program(GLOW_F, GLOW_V(n))}]));
    // A slab, made when it is first needed and then kept. Only its height is worked out, all else is read off it.
    const shrink = tex => { gl.bindTexture(gl.TEXTURE_2D, tex); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.REPEAT); const x = gl.getExtension('EXT_texture_filter_anisotropic'); if (x) gl.texParameterf(gl.TEXTURE_2D, x.TEXTURE_MAX_ANISOTROPY_EXT, 4); };
    const bytes = (w, h) => { const tex = E.texture(w, h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, null), fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); return {w, h, tex, fbo}; };
    const slabs = {}, slab = name => slabs[name] ??= (() => {
      const m = MATTER[name], [w, h] = [3840, 2160], c = cos(TILT), s = sin(TILT), once = (code, values, out) => { const p = E.program(code); E.pass(p, values, out); return out; };
      const raised = once(RAISE(m.rock), {}, E.target(w, h)); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) { gl.bindTexture(gl.TEXTURE_2D, raised.tex); gl.texParameteri(gl.TEXTURE_2D, k, gl.REPEAT); }
      const rock = once(CARVE, {uTex: raised, uSize: SLAB, uSteep: +m.fill.STEEP, uLampAt: [c * RAKE[0] + s * RAKE[1], c * RAKE[1] - s * RAKE[0]]}, bytes(w, h)), grit = once(GRIT(name === 'pale'), {}, bytes(1024, 1024)), low = E.target(960, 540); shrink(raised.tex); E.pass(E.program(`uniform sampler2D uTex;uniform vec2 uRes;out vec4 o;void main(){o=textureLod(uTex,gl_FragCoord.xy/uRes,2.);}`), {uTex: raised}, low); shrink(low.tex); shrink(rock.tex); shrink(grit.tex); raised.free();
      return {rock, grit, low, land: E.program(LAND(GROUNDS[name])), floor: E.program(FLOOR(GROUNDS[name]))};
    })();
    let T = null; const targets = (w, h) => { if (T?.w === w && T?.h === h) return T; if (T) { gl.deleteRenderbuffer(T.colour); gl.deleteRenderbuffer(T.depth); gl.deleteFramebuffer(T.fbo); [T.flat, ...T.small].forEach(x => x.free()); }
      const fbo = gl.createFramebuffer(), colour = gl.createRenderbuffer(), depth = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, colour); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 4, gl.RGBA16F, w, h); gl.bindRenderbuffer(gl.RENDERBUFFER, depth); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 4, gl.DEPTH_COMPONENT24, w, h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, colour); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth); return T = {w, h, fbo, colour, depth, flat: E.target(w, h), small: [4, 8, 16].map(k => E.target(w / k, h / k))}; };
    // A body once it is on the graphics card: its triangles for the outside, its planes for the inside. `raw` planes come last and still have their skin.
    const upload = ({planes, own = planes.length, fine, raw = []}, old) => {
      const inner = [...planes, ...raw], F = faces(inner), kept = inner.map((_, i) => i).filter(i => F[i].length), room = SIZES.find(n => n >= kept.length), num = {}, out = []; kept.forEach((i, k) => { num[i] = k; });
      F.forEach((f, i) => { for (let k = 1; k + 1 < f.length; k++) for (const p of [f[0], f[k], f[k + 1]]) out.push(...p, inner[i][0], inner[i][1], inner[i][2]); });
      // The corners, each once. `round` has those of the smooth girdle, for stones that are seen large.
      const once = list => [...new Map(list.flat().map(p => [p.map(x => x.toFixed(4)).join(), p])).values()], pts = once(F), round = fine ? once(faces([...planes.slice(0, own), ...fine, ...raw])) : pts;
      const vao = old?.vao ?? gl.createVertexArray(), buf = old?.buf ?? gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(out), old ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW); for (const i of [0, 1]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 24, 12 * i); } gl.bindVertexArray(null);
      return {n: out.length / 6, vao, buf, pts, round, num, raw: kept.filter(i => i < planes.length).length, planes: new Float32Array([...kept.map(i => inner[i]), ...Array(room - kept.length).fill([0, 0, 0, 1])].flat()), room, reach: max(...pts.map(p => hypot(...p)))};
    };
    const hulls = gl.createVertexArray(), hullBuf = gl.createBuffer(); gl.bindVertexArray(hulls); gl.bindBuffer(gl.ARRAY_BUFFER, hullBuf); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);
    // The outline of points on the screen, as triangles that halve it again and again and so are never thin.
    const outlined = (list, into) => {
      list.sort((a, b) => a[0] - b[0] || a[1] - b[1]); const half = from => { const h = []; for (const p of from) { while (h.length > 1 && (h.at(-1)[0] - h.at(-2)[0]) * (p[1] - h.at(-2)[1]) - (h.at(-1)[1] - h.at(-2)[1]) * (p[0] - h.at(-2)[0]) <= 1e-7) h.pop(); h.push(p); } h.pop(); return h; }, hull = [...half(list), ...half([...list].reverse())];
      const cut = (a, b) => { if (b - a < 2) return; const m = a + b >> 1; into.push(...hull[a], ...hull[m], ...hull[b % hull.length]); cut(a, m); cut(m, b); }; const third = Math.floor(hull.length / 3), more = Math.floor(hull.length * 2 / 3); into.push(...hull[0], ...hull[third], ...hull[more]); cut(0, third); cut(third, more); cut(more, hull.length);
    };
    let shaped; const kept = {}, body = name => kept[name] ??= upload(CUTS[name]());
    // Places of the lamps for the shadow: most of it comes from the big box, the rest from all over the room.
    // On the pale slab, where one sees every shadow, that box stands steep, and a ring of sky darkens the ground close round a stone on all sides.
    const lamps = pale => { const out = []; for (let i = 0; i < 48; i++) {
      const f = (i + .5) / 48, a = i * 2.39996, key = i % 3, ring = pale && i % 9 < 6;
      if (key) { const r = i % 3 > 1 ? .34 * sqrt(f) : .13 * sqrt(f), d = norm(pale ? [-.36 + r * cos(a) * .8, .90, -.25 + r * sin(a) * .8] : [-.62 + r * cos(a), .78, -.42 + r * sin(a)]); out.push(...d, (pale ? .62 : .76) / 32); }
      else { const h = ring ? .74 + .16 * f : .35 + .63 * f, r = sqrt(1 - h * h); out.push(r * cos(a), h, r * sin(a), (pale ? .66 : .24) / 16); } } return new Float32Array(out); };
    const LAMPS = [lamps(0), lamps(1)];
    // The three axes of a stone: turned about its own height, then leaned.
    const pose = ({spin = 0, tip = 0, roll = 0, lie = 0, size = 1}) => { const turn = (v, i, j, a) => { const o = [...v], c = cos(a), s = sin(a); o[i] = v[i] * c - v[j] * s; o[j] = v[i] * s + v[j] * c; return o; }; return [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map(e => { let v = turn(e, 1, 2, lie); v = turn(v, 0, 2, spin); v = turn(v, 1, 2, tip); v = turn(v, 0, 1, roll); return v.map(x => x * size); }); };

    const draw = ({stones, eye: from, to: goal = [0, 0, 0], tan: half = .16, pale = 0, place = [0, 0], pool = [0, 0, 3], swing = 0, kick = 0, spark = 60, strip = 1, t = 0, samples = 4}, w, h) => {
      // How deep a stone sits in the cleft of the slab, as a part of its own depth. The camera goes down with it, so that the picture stays the same.
      const sunk = pale ? .50 : 0, eye = [from[0], from[1] - .9 * sunk, from[2]], to = [goal[0], goal[1] - .9 * sunk, goal[2]];
      const B = targets(w, h), asp = w / h, ahead = norm(sub(to, eye)), right = norm(cross(ahead, [0, 1, 0])), up = cross(right, ahead);
      const kx = 1 / (half * asp), ky = 1 / half;
      const ground = (x, y) => { const d = ahead.map((v, i) => v + right[i] * x * half * asp + up[i] * y * half), k = eye[1] / max(-d[1], .06); return [eye[0] + d[0] * k, eye[2] + d[2] * k]; }, corners = [ground(-1, -1), ground(1, -1), ground(-1, 1), ground(1, 1)], xs = corners.map(c => c[0]), zs = corners.map(c => c[1]), x0 = min(...xs) - .2, x1 = max(...xs) + .2, z0 = min(...zs) - .2, z1 = max(...zs) + .2, map = [x0, z0, 1 / (x1 - x0), 1 / (z1 - z0)];
      const sunA = swing + 2.35, sunH = pale ? 1.02 : .80, sun = [cos(sunA) * cos(sunH), sin(sunH), sin(sunA) * cos(sunH)];
      const common = {uSky: sky, uLand: land, uMap: map, uPale: pale}, rock = slab(pale ? 'pale' : 'deep'), keyA = Math.atan2(RAKE[1], RAKE[0]) + kick;
      const under = {...common, uFall: fall, uGlow: glow, uRock: rock.rock, uGrit: rock.grit, uLow: rock.low, uPool: pool, uSun: sun, uCam: eye, uPlace: [...place, cos(TILT), sin(TILT)], uKey: [cos(keyA), sin(keyA)], uHaze: 2.4, uSwing: swing};
      E.pass(P.sky, {...common, uEye: norm(sub(eye, to)), uSwing: swing, uSpark: spark, uStrip: strip}, sky);
      const list = stones.map(s => { const B = s.planes ? (shaped = upload(s.planes, shaped ?? {})) : body(s.cut), axes = pose(s), low = min(...B.pts.map(p => axes[0][1] * p[0] + axes[1][1] * p[1] + axes[2][1] * p[2])), at = [s.at[0], (s.up ?? 0) - low * (1 - sunk), s.at[1]], d = sub(eye, at), k = 1 / (s.size ?? 1) ** 2; return {...s, size: s.size ?? 1, B, axes, at, local: axes.map(x => dot(x, d) * k), set: {uX: axes[0], uY: axes[1], uZ: axes[2], uAt: at, uSize: s.size ?? 1, uIor: s.ior, uBody: s.body.map(x => x * (s.deep ?? 1)), uP: B.planes, uRaw: B.raw, uGrain: s.grain ?? [1, 0, 0], uNew: B.num[s.fresh?.[0]] ?? -9, uSheen: s.fresh?.[1] ?? 0, uLight: s.light ?? 1, uKeep: s.keep ?? 1, uVeil: s.body.map(x => 1 - .55 * Math.exp(-x * 1.6) * (s.veil ?? 1))}}; });
      // What the stones do to the light on the ground.
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.disable(gl.DEPTH_TEST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fall.fbo); gl.viewport(0, 0, fall.w, fall.h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      for (const s of list) { P.fall.set({...s.set, uMap: map, uL: LAMPS[pale ? 1 : 0], uEach: s.size < .5 ? 4 : 1}); gl.bindVertexArray(s.B.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, s.B.n, s.size < .5 ? 12 : 48); }
      E.pass(P.soft, {uTex: fall, uStep: [1, 0]}, fall2); E.pass(P.soft, {uTex: fall2, uStep: [0, 1]}, fall); gl.enable(gl.BLEND);
      gl.bindFramebuffer(gl.FRAMEBUFFER, glow.fbo); gl.viewport(0, 0, glow.w, glow.h); gl.clear(gl.COLOR_BUFFER_BIT); gl.bindVertexArray(none);
      const texel = (x1 - x0) * (z1 - z0) / (glow.w * glow.h), perUnit = 1 / sqrt(texel);
      for (const s of list) { const reach = s.B.reach * s.size, side = Math.round(clamp(reach * perUnit, 14, 170)), gap = 2 * reach / side * perUnit, wide = max(3.6, gap * 3.6); inside[s.B.room].glow.set({...s.set, uMap: map, uSun: sun, uSide: side, uReach: s.B.reach, uDot: wide, uBlur: perUnit * .07, uForce: (s.cast ?? 1) * (2 * reach / side) ** 2 * 4 / (texel * PI)}); gl.drawArraysInstanced(gl.POINTS, 0, side * side, 3); }
      gl.disable(gl.BLEND); E.pass(rock.land, under, land);
      gl.bindFramebuffer(gl.FRAMEBUFFER, B.fbo); gl.viewport(0, 0, w, h); gl.clear(gl.DEPTH_BUFFER_BIT); gl.bindVertexArray(none); rock.floor.set({...under, uRes: [w, h], uRight: right, uUp: up, uAhead: ahead, uTan: half}); gl.drawArrays(gl.TRIANGLES, 0, 3);
      const flat = [], seen = p => { const d = [p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]], z = dot(d, ahead); return [dot(d, right) * kx / z, dot(d, up) * ky / z, z]; };
      for (const s of list) { const [X, Y, Z] = s.axes, big = s.size * h / 2 / half / hypot(...sub(eye, s.at)) > 40; s.first = flat.length / 2; outlined((big ? s.B.round : s.B.pts).map(p => seen([0, 1, 2].map(i => s.at[i] + X[i] * p[0] + Y[i] * p[1] + Z[i] * p[2])).slice(0, 2)), flat); s.count = flat.length / 2 - s.first; s.away = seen(s.at)[2]; }
      gl.bindBuffer(gl.ARRAY_BUFFER, hullBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(flat), gl.DYNAMIC_DRAW); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.bindVertexArray(hulls);
      for (const s of list) { const own = v => s.axes.map(x => dot(x, v) / s.size ** 2); inside[s.B.room].stone.set({...common, ...s.set, uRes: [w, h], uDepth: clamp(s.away / hypot(...sub(to, eye)) * .5) * 2 - 1, uRay: own(ahead), uRayX: own(right).map(x => x * half), uRayY: own(up).map(x => x * half), uEye: s.local, uS: samples}); gl.drawArrays(gl.TRIANGLES, s.first, s.count); }
      gl.disable(gl.DEPTH_TEST); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, B.fbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, B.flat.fbo); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
      B.small.forEach((m, i) => E.pass(P.half, {uTex: i ? B.small[i - 1] : B.flat, uFirst: i ? 0 : 1}, m)); E.pass(P.last, {uTex: B.flat, uA: B.small[0], uB: B.small[1], uC: B.small[2], uT: t}, null);
    };
    return {draw, lay: ground => (ground === 'turn' ? ['pale', 'deep'] : [ground]).forEach(slab)};      // `lay` makes the slabs beforehand, so that no picture has to wait for one.
  };
  // ---- What the stones are made of: refractive index for red, green and blue, and how much of each colour is lost on one half width of the way.
  const KINDS = {
    diamond: {ior: [2.407, 2.427, 2.451], body: [.012, .010, .012], veil: .4, target: 'round', rough: 'octahedron'},
    emerald: {ior: [1.572, 1.580, 1.586], body: [3.3, .50, 1.22], target: 'emerald', rough: 'prism'},
    ruby: {ior: [1.764, 1.773, 1.782], body: [.15, 3.2, 1.75], target: 'oval', rough: 'barrel'},
    sapphire: {ior: [1.764, 1.773, 1.782], body: [2.6, 1.35, .22], target: 'mine', rough: 'barrel'},
    topaz: {ior: [1.614, 1.621, 1.628], body: [.04, .56, 1.35], target: 'pear', rough: 'prism'},
    morganite: {ior: [1.579, 1.586, 1.593], body: [.02, .34, .27], target: 'mine', rough: 'prism'},
    paraiba: {ior: [1.616, 1.625, 1.633], body: [1.7, .17, .20], target: 'oval', rough: 'prism'},
  };
  // Crystals as they grow, large enough to hold the stone that is cut from them.
  const ROUGH = {
    octahedron: () => { const out = [], q = 1 / sqrt(3), h = sqrt(.5); let i = 0; for (const x of [1, -1]) for (const y of [1, -1]) for (const z of [1, -1]) out.push([...norm([x + .05 * Math.sin(i * 7.1), y + .04 * Math.sin(i * 3.3), z + .05 * Math.sin(i++ * 5.7)]), 1.50 * q + .02 * Math.sin(i * 9.1)]); for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) out.push([a * h, b * h, 0, 1.42 * h], [a * h, 0, b * h, 1.46 * h], [0, a * h, b * h, 1.44 * h]); return out; },
    prism: () => [...around(6, (a, i) => { const n = [0, sin(a + .5236), cos(a + .5236)]; return [...n, 1.13 + .05 * Math.sin(i * 4.3) - .34 * n[1]]; }), [1, 0, 0, 1.86], [-1, 0, 0, 1.62], ...around(3, a => [...norm([.9, sin(a), cos(a)]), 1.72]), ...around(2, a => [...norm([-.8, cos(a), sin(a)]), 1.60])],
    barrel: () => [...around(6, (a, i) => lean(a + .2, 74 + 2 * Math.sin(i * 3), 1.46, 0, 1)), ...around(6, (a, i) => lean(a + .2, 71 + 2 * Math.sin(i * 5), 1.46, 0, -1)), [0, 1, 0, .62], [0, -1, 0, 1.16], ...around(3, a => lean(a, 38, .9, .52, 1))],
  };

  // ---- The direction. Twelve pitch classes, twelve cuts: a chord that comes back brings its stone back.
  const TONES = ['asscher', 'baguette', 'mine', 'princess', 'oval', 'round', 'trillion', 'emerald', 'rose', 'pear', 'marquise', 'briolette'];
  const WIDE = {round: 1, oval: .86, mine: .97, pear: .80, marquise: .74, trillion: 1.12, emerald: .84, asscher: .98, baguette: .60, princess: .96, rose: 1, briolette: .74};   // So that all look equally large.
  const direct = K => {
    const {by} = K, {BAR, BEAT} = Core, ease = Kit.ease, hash = Kit.hash, notes = role => by[role]?.notes ?? [], begun = (list, t) => { let a = 0, b = list.length; while (a < b) { const m = a + b >> 1; list[m][0] <= t + 1e-4 ? a = m + 1 : b = m; } return a; };
    // Several parts as one voice. Notes that sound together are one event.
    const voice = (roles, gap) => roles.flatMap(notes).sort((a, b) => a[0] - b[0]).filter((n, i, l) => !i || n[0] - l[i - 1][0] > gap), SONGFUL = voice(['line', 'answer', 'chord', 'hold'], .05), HANDS = voice(['line', 'run', 'chord', 'answer'], .03);
    const blow = (a, hold) => a < 0 ? 0 : (1 - Math.exp(-a / .022)) * Math.exp(-a / hold), latest = (list, t, n) => { const i = begun(list, t); return list.slice(max(0, i - n), i); };
    const played = (list, t, hold = .30) => min(1, latest(list, t, 4).reduce((s, n) => s + blow(t - n[0], hold), 0));
    // A note leans the stone towards its own hour of the circle of twelve.
    const rock = (list, t, far, hold = .30) => latest(list, t, 4).reduce(([x, y], n) => { const k = far * blow(t - n[0], hold), a = n[2] % 12 / 12 * 2 * PI; return [x + k * cos(a), y + k * sin(a)]; }, [0, 0]);
    const clicks = (list, from, t, glide) => { const n = begun(list, t), m = n - begun(list, from); return m <= 0 ? 0 : m - 1 + ease((t - list[n - 1][0]) / glide); };

    // The stones of the chords in a row, and the camera goes to the next one. The lowest tone of a chord is its stone.
    const row = []; K.chords.forEach(c => { const tone = c.set.reduce((a, b) => b.p < a.p ? b : a).pc, last = row.at(-1); c.place = last?.cut === TONES[tone] ? row.length - 1 : row.push({cut: TONES[tone]}) - 1; });
    // The programme of the whole song: what fills four bars, by how full the music is.
    const shots = [], bars = Math.ceil(Core.S.duration / BAR); K.cuts.forEach((b, i) => { const end = K.cuts[i + 1] ?? bars; for (let at = b; at < end; at += 4) { const t0 = at * BAR, t1 = min(end, at + 4) * BAR, s = K.shot(t0 + .01), f = [.5, 1.5, 2.5, 3.5].reduce((x, k) => x + K.full(min(t1 - .1, t0 + k * BAR)), 0) / 4, kind = f < .35 ? 'grind' : f < .7 ? 'solo' : 'full', last = shots.at(-1); if (kind === 'grind' && last?.kind === kind) last.t1 = t1; else shots.push({t0, t1, kind, drop: s.drop}); } });
    let turn = 0, solo = 0; shots.forEach(s => { if (s.kind === 'full') { s.kind = s.drop ? 'set' : ['halo', 'tray', 'set', 'line'][turn++ % 4]; s.nth = turn; } else if (s.kind === 'solo') s.view = solo++ % 2; if (s.drop) turn = 3; });

    const grinds = new Map(), grind = (shot, kind) => { const key = shot.t0 + kind; if (grinds.has(key)) return grinds.get(key);
      const cut = CUTS[KINDS[kind].target](), raw = ROUGH[KINDS[kind].rough](), corners = faces(raw).flat(), from = p => max(...corners.map(c => c[0] * p[0] + c[1] * p[1] + c[2] * p[2])), list = HANDS.filter(n => n[0] >= shot.t0 - .01 && n[0] < shot.t1 - BEAT * .9).map(n => n[0]); if (list.length < 8) for (let i = 0; i < 48; i++) list.push(shot.t0 + (i + 1) / 50 * (shot.t1 - shot.t0));
      list.sort((a, b) => a - b); const when = i => { const k = min(list.length - 1, Math.floor(i * list.length / cut.own)); return [list[k], clamp((list[k + 1] ?? 1e9) - list[k], .13, .55)]; }, girdle = [...cut.planes.slice(cut.own)].map(p => [p, from(p)]), fine = (cut.fine ?? cut.planes.slice(cut.own)).map(p => [p, from(p)]), round = [list[0], (list[min(4, list.length - 1)] - list[0]) || 1];
      const plan = {cut, raw, facets: cut.planes.slice(0, cut.own).map((p, i) => ({p, from: from(p), at: when(i)})), girdle, fine, round}; grinds.set(key, plan); return plan; };
    const shape = (plan, t) => { const g = ease((t - plan.round[0]) / plan.round[1]), slide = ([p, d]) => [p[0], p[1], p[2], d + (p[3] - d) * g], sides = plan.girdle.map(slide), planes = []; let fresh = -1, age = 9;
      plan.facets.forEach((f, i) => { const a = (t - f.at[0]) / f.at[1]; if (a <= 0) return; if (t - f.at[0] < age) { age = t - f.at[0]; fresh = planes.length; } planes.push([f.p[0], f.p[1], f.p[2], f.from + (f.p[3] - f.from) * ease(a)]); });
      const own = planes.length; return {planes: {planes: [...planes, ...sides], own, fine: plan.fine.map(slide), raw: plan.raw}, fresh: [fresh, 1.1 * Math.exp(-age * 7)]}; };

    return (t, {stones: kind = 'diamond', ground = 'turn'}, asp) => {
      const shot = shots.findLast(s => s.t0 <= t + 1e-4) ?? shots[0], {t0, t1} = shot, u = clamp((t - t0) / (t1 - t0)), late = t - t0 >= (t1 - t0) / 2 - 1e-3, half = late ? (u - .5) * 2 : u * 2, colour = KINDS[kind], white = KINDS.diamond, out = [];
      const pale = ground === 'turn' ? +(shot.kind !== 'grind') : +(ground === 'pale'), bass = K.slow('low', t, .22), keep = .84 + .16 * min(1, bass * 1.5), swell = 1 + .055 * bass;
      const kicks = latest(notes('beat'), t, 3), count = begun(notes('beat'), t), push = kicks.reduce((s, n, i) => { const a = (t - n[0]) * 8.5; return s + .30 * a * Math.exp(1 - a) * ((count - kicks.length + i) % 2 ? -1 : 1); }, 0), swing = .04 * (t - t0) + push;
      const put = (cut, x, z, size, of, more = {}) => out.push({cut, at: [x, z], size: size * WIDE[cut], ...of, keep, ...(cut === 'briolette' && {lie: .3}), ...more});
      const part = (role, far = .15, hold = .30) => { const l = notes(role), [tip, roll] = rock(l, t, far, hold); const k = played(l, t, hold); return {tip, roll, up: .34 * k, light: 1 + .9 * k}; }, mirrored = p => ({...p, roll: -p.roll});
      // The stone in the middle is the one of the chord, and may change where the camera cuts.
      const middle = (cut => cut === 'baguette' ? 'mine' : cut)(row[K.chord(late ? (t0 + t1) / 2 + .01 : t0 + .01).now.place].cut);
      let cam, slid = 0; const spot = [hash(shot.t0 + 3) * SLAB[0], hash(shot.t0 + 8) * SLAB[1]];      // Every layout lies on another place of the slab.

      if (shot.kind === 'grind') {
        const plan = grind(shot, kind), {planes, fresh} = shape(plan, t), [tip, roll] = rock(SONGFUL, t, .05, .5); out.push({planes, fresh, grain: {octahedron: [.58, .58, .58], prism: [1, 0, 0], barrel: [.71, 0, .71]}[colour.rough], at: [0, 0], size: .96, cast: mixed(.2, 1, u), ...colour, spin: .5 + .16 * (t - t0), tip, roll, keep, light: mixed(1, 1.35, ease(u * 1.4 - .4))});
        cam = {to: [0, mixed(1.05, .55, u), 0], el: mixed(48, 66, ease(u)), az: mixed(-.3, .1, u), high: mixed(4.5, 3.25, ease(u))};
      } else if (shot.kind === 'solo') {
        const c = K.chord(t), go = a => ease((a + .12) / .46), GAP = 5.8, place = i => K.chords[clamp(i, 0, K.chords.length - 1)].place, here = place(c.i), was = c.i ? place(c.i - 1) : here, next = c.next ? place(c.i + 1) : here, x = GAP * (was + (here - was) * go(c.age) + (next - here) * go(-c.left)); slid = x;
        for (let i = max(0, Math.floor(x / GAP)); i <= min(row.length - 1, Math.ceil(x / GAP)); i++) { const [tip, roll] = rock(notes('run'), t, .035, .16), [a, b] = rock(SONGFUL, t, .10, .4); put(row[i].cut, i * GAP - x, 0, 1.08 * swell, colour, {spin: .3 + hash(i) * .5 + .07 * (t - t0) - clicks(SONGFUL, t0, t, .32) * PI / 8, tip: tip + a + .03, roll: roll + b, light: 1 + .35 * played(SONGFUL, t)}); }
        cam = shot.view ? {to: [0, .45, 0], el: 58, az: mixed(.30, .12, u), high: mixed(3.9, 3.5, u)} : {to: [0, .5, 0], el: 68, az: mixed(-.12, .10, u), high: mixed(4.3, 3.8, u)};
      } else if (shot.kind === 'halo') {
        // The bar as a clock: sixteen baguettes round the stone of the chord, and the running part goes round them.
        const centre = middle, size = 1.12, petal = shot.nth > 3 ? 'marquise' : 'baguette', held = part('hold', .10, .6), step = BAR / 16, bar = Math.floor(t / BAR + 1e-3) * BAR, runs = latest(notes('run'), t, 6), ticks = [...latest(notes('tick'), t, 4), ...latest(notes('beat'), t, 2), ...latest(notes('snap'), t, 2)];
        put(centre, 0, 0, size * swell, colour, {spin: 0, tip: held.tip + rock(notes('line'), t, .10)[0], roll: held.roll + rock(notes('line'), t, .10)[1], light: 1 + .4 * played(SONGFUL, t)});
        for (let i = 0; i < 16; i++) {
          const a = -PI / 2 + i / 16 * 2 * PI, at = n => (Math.round((n[0] - bar) / step) % 16 + 16) % 16 === i, hit = runs.filter(at).reduce((s, n) => s + blow(t - n[0], .26), 0), tap = ticks.filter(at).reduce((s, n) => s + blow(t - n[0], .24), 0), far = outline(centre, a) * size * WIDE[centre] + (centre === 'princess' ? .14 : .03);
          put(petal, cos(a) * (far + .92), sin(a) * (far + .92), petal === 'baguette' ? .44 : .50, white, {spin: a, roll: -.02 + .30 * hit, up: .42 * hit, light: 1 + 1.3 * hit}); put('round', cos(a + PI / 16) * (far + 1.93), sin(a + PI / 16) * (far + 1.93), .20, white, {spin: a, tip: .3 * tap * sin(a), roll: .3 * tap * cos(a), up: .25 * tap, light: 1 + 1.5 * tap});
        }
        cam = late ? {to: [0, .4, -.05], el: 66, az: mixed(.30, .12, half), high: mixed(5.7, 5.3, half)} : {to: [0, .2, 0], el: 80, az: mixed(-.06, .06, half), high: mixed(8.0, 7.4, half)};
      } else if (shot.kind === 'tray') {
        // Every note of the song turns the stone of its pitch class.
        const all = ['line', 'answer', 'hold', 'chord', 'run', 'low'].map(r => [r, notes(r)]);
        TONES.forEach((cut, i) => { const tone = [9, 2, 5, 7, 10, 0, 3, 6, 4, 8, 1, 11][i], x = (i % 4 - 1.5) * 3.05, z = (Math.floor(i / 4) - 1) * 2.55; let tip = 0, roll = 0, light = 0; for (const [r, l] of all) for (const n of latest(l, t, 5)) if (n[2] % 12 === tone) { const k = blow(t - n[0], .30) * (r === 'run' ? .5 : 1); tip += .22 * k * (n[2] % 2 ? 1 : -1); roll += .17 * k * (i % 2 ? 1 : -1); light += k; }
          put(TONES[tone], x, z, .92, i % 2 === (i >> 2) % 2 ? colour : white, {spin: TONES[tone] === 'trillion' ? PI / 2 * 3 : TONES[tone] === 'round' ? .2 : 0, tip: tip + .02, roll, up: .55 * min(1, light), light: 1 + min(1.2, light)}); });
        cam = late ? {to: [mixed(-1.9, -1.2, half), .2, .9], el: 58, az: .28, high: 5.4} : {to: [0, .2, 0], el: 82, az: 0, high: mixed(9.0, 8.6, half)};
      } else if (shot.kind === 'line') {
        // One stone for each part in one long row, and the camera goes along it.
        const LINE = [['round', 'beat'], ['emerald', 'hold'], ['pear', 'line'], ['asscher', 'chord'], ['marquise', 'answer'], ['mine', 'low'], ['trillion', 'snap'], ['oval', 'run'], ['princess', 'tick']]; let x = 0;
        LINE.forEach(([cut, role], i) => { const p = part(role, role === 'run' ? .09 : .17, role === 'run' ? .2 : .34), wide = outline(cut, 0) * WIDE[cut]; x += i ? wide + .46 : 0; put(cut, x, i % 2 ? .22 : -.22, role === 'low' ? 1 + .10 * bass : 1, i % 2 ? colour : white, {...p, spin: cut === 'round' ? .2 : 0}); x += wide; });
        cam = {to: [mixed(2.2, x - 3.2, u * .6 + ease(u) * .4), .2, .1], el: 68, az: mixed(-.13, .13, u), high: 4.8};
      } else {
        // A stone, or a pair, for each part. The pairs rise to both sides like a necklace on its cushion.
        const centre = ['emerald', 'mine', 'oval', 'asscher', 'round'].includes(middle) ? middle : 'mine', side = outline(centre, 0) * 1.12 * WIDE[centre], low = part('low', .05, .4), line = part('line', .20), hold = part(by.hold?.notes.some(n => n[0] >= t0 && n[0] < t1) ? 'hold' : 'chord', .12, .6), runs = latest(notes('run'), t, 6), pair = (cut, x, z, size, of, p, spin) => { put(cut, x, z, size, of, {...p, spin}); put(cut, -x, z, size, of, {...mirrored(p), spin: PI - spin}); };
        put(centre, 0, -.80, 1.12, colour, {...hold}); put('pear', 0, 2.64, .92 * (1 + .10 * bass), colour, {...low, spin: PI / 2 * 3}); put('princess', 0, .72, .25, white, {...line, spin: PI / 4});
        pair('trillion', side + .62, -.86, .50, white, part('snap', .24), 0); pair('marquise', side + 2.16, -1.20, .62, colour, part('answer', .20), -.30); pair('oval', side + 3.76, -1.88, .56, white, part('chord', .20, .5), -.50); pair('round', side + 4.96, -2.74, .46, white, part('beat', .14, .2), .2);
        for (let i = 0; i < 8; i++) { const hit = runs.filter(n => ((n[2] % 8) + 8) % 8 === i).reduce((s, n) => s + blow(t - n[0], .28), 0), f = i / 7, x = .82 + 5.2 * f, z = 1.14 - .15 * f - 1.75 * f * f; pair('round', x, z, .27 - .07 * f, white, {tip: .28 * hit, roll: .2 * hit, up: .22 * hit, light: 1 + 1.4 * hit}, .2); }
        cam = late ? {to: [mixed(-.5, .3, half), .1, .38], el: 67, az: mixed(-.13, .04, half), high: 6.1} : {to: [0, .1, -.05], el: 79, az: 0, high: mixed(8.5, 8.05, half)};
      }
      const el = cam.el * DEG, deep = pale ? 1.15 : .72, fit = max(1, (shot.kind === 'solo' || shot.kind === 'grind' ? 1 : shot.kind === 'line' ? 1.2 : 1.6) / asp), high = cam.high * fit, far = high * 4.6, eye = [cam.to[0] + sin(cam.az) * cos(el) * far, cam.to[1] + sin(el) * far, cam.to[2] + cos(cam.az) * cos(el) * far];
      const inside = out.filter(s => abs(s.at[0] - cam.to[0]) < high * asp * .5 + 3.2 && abs(s.at[1] - cam.to[2]) < high * .75 + 2.5), share = inside.reduce((x, s) => x + 2.6 * s.size ** 2, 0) / (high * high * asp);
      for (const s of inside) { s.deep = deep; if (!pale && s.body !== white.body) s.light = (s.light ?? 1) * 1.45; }
      return {stones: inside, eye, to: cam.to, tan: high / 2 / far, pale, place: [spot[0] + slid * cos(TILT), spot[1] - slid * sin(TILT)], kick: push * .55, pool: [cam.to[0] - .3 * high, cam.to[2] - .15 * high, high * (pale ? .95 : .62)], swing, spark: 46 + 60 * played(notes('tick'), t, .12), strip: 1 + .5 * played(notes('snap'), t, .16), samples: clamp(Math.round(.52 / share), 2, shot.kind === 'grind' ? 3 : 4), t};
    };
  };
  const mixed = (a, b, k) => a + (b - a) * k;
  // How far a cut reaches in one direction, for stones that lie round it.
  const reaches = {}, outline = (cut, a) => { const pts = reaches[cut] ??= faces(CUTS[cut]().planes).flat(); let best = 9; const c = cos(a), s = sin(a); for (let r = .3; r < 3; r += .02) { const out = CUTPLANES(cut).some(p => p[0] * r * c + p[2] * r * s > p[3] + 1e-6); if (out) { best = r; break; } } return best; };
  const girdles = {}, CUTPLANES = cut => girdles[cut] ??= CUTS[cut]().planes.filter(p => abs(p[1]) < 1e-6);
  return {CUTS, KINDS, TONES, faces, make, direct};
})();
