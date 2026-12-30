/* SPDX-License-Identifier: AGPL-3.0-only */
// Neon: glass tubes that are bent into words and simple figures and stand on glass feet before a dark cabinet or an open frame. layout.js says where each sign hangs. Only a night has them.
// A tube is a ribbon that follows its stroke and always turns its face to the camera. What it throws on the paint behind it, and the glow in the damp air before it, are worked out once from the
// true way of the glass, so they lie exactly along every stroke. Only the larger signs also light the street (`power`), because the city has numbers for 255 such lamps.
Tokyo.neon = (() => {
  const {HEAD, SHADE, V} = Tokyo;
  // What the gas looks like, in linear light: neon itself, and tubes with other gas and powder in them.
  const RED = [1, .045, .022], AMBER = [1, .30, .03], ICE = [.30, .80, 1], CYAN = [.05, .60, 1];

  // ================ Strokes. A character fills a square of 100 by 100, y upwards. Numbers are the points of a stroke, in the order in which one writes it.
  // "~" bends it through all of them, and "!" leaves a corner there. Whoever adds one: a tube can't cross itself in one plane, so strokes that cross are two tubes.
  const GLYPHS = {
    サ: ['5,70 95,70', '30,93 30,40', '~70,93 70,60 67,36 58,18 44,6'],
    ウ: ['50,98 50,82', '~13,58 13,80! 87,80! 83,54 70,30 52,14 32,4'],
    ナ: ['5,66 95,66', '~55,95 55,66 50,40 38,20 16,4'],
    白: ['54,98 42,80', '22,6 22,78 78,78 78,6', '22,43 78,43', '22,10 78,10'],
    夜: ['50,99 50,86', '5,83 95,83', '~30,77 20,58 5,41', '20,54 20,3', '~56,79 50,64 38,46', '~53,66 84,66! 77,42 60,20 34,3', '~56,50 63,45 69,37', '~45,43 58,26 74,12 96,3'],
    レ: ['~26,94 26,9! 54,24 76,42 92,60'],
    コ: ['12,84 87,84 87,8', '10,14 87,14'],
    '|': ['50,96 50,4'],   // The long sound stands upright when a word is written from above to below.
    ー: ['6,50 94,50'],
    ド: ['36,96 36,4', '~36,60 58,49 80,34', '60,100 73,76', '80,107 94,84'],
    バ: ['~33,66 26,42 7,10', '~58,70 76,42 93,10', '66,101 78,80', '84,107 97,86'],
    灯: ['~11,66 15,56 17,44', '~45,72 41,60 35,51', '~28,95 28,62 24,34 5,5', '~29,38 38,24 47,8', '52,82 97,82', '~76,82 76,16! 72,9 61,11'],
    ビ: ['~82,68 54,56 23,48', '~23,92 23,20! 26,11 40,9 82,9', '66,101 78,80', '84,107 97,86'],
    リ: ['25,90 25,38', '~75,94 75,52 68,26 42,4'],
    ヤ: ['~6,58 92,78! 84,60 66,42', '~33,95 42,52 53,4'],
    お: ['8,73 60,73', '~34,95 34,44 33,20 24,8 12,14 16,30 40,47 68,49 87,35 83,15 58,6', '~72,85 82,78 91,66'],
    で: ['~8,79 90,84! 62,66 47,42 54,18 84,6', '68,58 76,43', '84,64 92,50'],
    ん: ['~52,96 34,54 8,5! 26,36 42,46 53,38 55,16 66,6 82,14 95,40'],
    酒: ['~10,92 17,88 24,80', '~5,65 12,61 19,54', '~7,7 17,22 26,42', '36,88 97,88', '43,5 43,66 91,66 91,5', '~59,88 58,60 49,38', '~75,88 75,46! 78,42 91,42', '43,28 91,28', '43,9 91,9'],
    ジ: ['~12,85 24,80 33,72', '~6,59 18,54 27,46', '~10,8 40,18 66,38 86,64', '58,100 70,79', '77,107 90,86'],
    ャ: ['~20,43 84,58! 78,44 64,32', '~40,72 47,38 55,3'],
    ズ: ['~12,82 74,82! 60,50 38,24 7,5', '~51,40 68,24 88,6', '74,107 85,87', '91,112 103,93'],
    ラ: ['20,93 80,93', '~9,66 89,66! 82,40 64,16 32,2'],
    メ: ['~79,95 62,54 40,24 9,5', '~24,68 52,48 85,17'],
    // These four are also cut out of plastic, see frontage.js.
    イ: ['~86,94 62,66 38,48 8,34', '60,64 60,4'],
    立: ['50,99 50,84', '12,80 88,80', '~28,64 34,46 39,24', '~72,66 66,42 58,22', '5,12 95,12'],
    呑: ['20,96 80,96', '8,76 92,76', '~50,96 49,74 36,58 6,46', '~50,74 64,58 94,46', '26,5 26,36 74,36 74,5', '26,8 74,8'],
    B: ['24,6 24,94', '~24,94 58,94 76,86 76,64 58,54 24,54', '~24,54 62,54 84,44 84,16 62,6 24,6'], 1: ['28,74 52,94 52,6'],
    ン: ['~11,86 24,80 34,70', '~10,8 42,20 68,42 90,72'],
  };
  const circle = (x, y, r, from = 0, to = 360, n = Math.max(12, Math.ceil(Math.abs(to - from) / 9))) => Array.from({length: n + 1}, (_, i) => { const a = (from + (to - from) * i / n) * Math.PI / 180; return [x + Math.cos(a) * r, y + Math.sin(a) * r]; });
  // Simple figures in the same square. Each entry is a list of strokes.
  const FIGURES = {
    basin: () => [circle(50, 34, 1, 122, 418, 44).map(([x, y]) => [50 + (x - 50) * 46, 34 + (y - 34) * 31])],
    steam: n => [stroke(['~26,40 20,52 30,64 24,78', '~50,34 42,52 58,72 50,96', '~74,40 68,52 78,64 72,78'][n])],
    record: () => [circle(50, 50, 48), circle(50, 50, 16)],
    grooves: () => [circle(50, 50, 32, 28, 80), circle(50, 50, 32, 208, 260)],
    rack: () => [[50, 82], [33, 52], [67, 52], [16, 22], [50, 22], [84, 22]].map(([x, y]) => circle(x, y, 14.5)),
    // Three pieces on a stick.
    skewer: n => [[[50, 98], [27, 70], [73, 70], [50, 98]], circle(50, 49, 17), [[33, 26], [67, 26], [67, 4], [33, 4], [33, 26]]].map((s, i) => i ? s : bend(s, 5)).slice(n, n + 1),
    stick: () => [stroke('50,4 50,-14')],
  };

  // ---- From numbers to a line of points that lie close together.
  function stroke(text) {
    const soft = text[0] === '~', points = text.replace('~', '').split(' ').map(p => { const [x, y] = p.replace('!', '').split(',').map(Number); return {at: [x, y], hard: p.endsWith('!')}; });
    if (!soft) return bend(points.map(p => p.at), 7);
    // From corner to corner a curve through all points.
    const out = [], corners = [0, ...points.flatMap((p, i) => p.hard ? [i] : []), points.length - 1];
    for (let c = 1; c < corners.length; c++) {
      const run = points.slice(corners[c - 1], corners[c] + 1).map(p => p.at), at = i => run[Math.min(run.length - 1, Math.max(0, i))];
      for (let i = 0; i < run.length - 1; i++) for (let k = c > 1 && !i ? 1 : i ? 1 : 0, n = run.length > 2 ? 9 : 3; k <= n; k++) {
        const t = k / n, [a, b, d, e] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
        out.push([0, 1].map(j => .5 * (2 * b[j] + (d[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * d[j] - e[j]) * t * t + (3 * b[j] - a[j] - 3 * d[j] + e[j]) * t ** 3)));
      }
    }
    return bend(out, 5, Math.PI / 5);
  }
  // Glass can't be folded. Every sharp corner becomes a short bend.
  function bend(points, r, least = .01) {
    const out = [points[0]];
    for (let i = 1; i < points.length - 1; i++) {
      const [a, p, b] = points.slice(i - 1, i + 2), u = [a[0] - p[0], a[1] - p[1]], v = [b[0] - p[0], b[1] - p[1]], lu = Math.hypot(...u), lv = Math.hypot(...v);
      const turn = Math.PI - Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1]) / (lu * lv || 1))));
      if (turn < least) { out.push(p); continue; }
      const ka = Math.min(r, lu * .48) / lu, kb = Math.min(r, lv * .48) / lv, A = [p[0] + u[0] * ka, p[1] + u[1] * ka], B = [p[0] + v[0] * kb, p[1] + v[1] * kb];
      for (let k = 0; k <= 6; k++) { const t = k / 6; out.push([0, 1].map(j => A[j] * (1 - t) ** 2 + 2 * p[j] * t * (1 - t) + B[j] * t * t)); }
    }
    out.push(points.at(-1)); return out;
  }
  // The same line a little to the side: large strokes are made of two tubes that run beside each other.
  const beside = (points, d) => points.map((p, i) => {
    const a = points[Math.max(0, i - 1)], b = points[Math.min(points.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [p[0] - (b[1] - a[1]) / l * d, p[1] + (b[0] - a[0]) / l * d];
  });

  // ================ The signs. Metres from the lower left corner of the cabinet. Every part has a lamp of its own. Parts with a `step` light one after another.
  const place = (lines, x, y, w, h = w) => lines.map(line => line.map(([a, b]) => [x + a / 100 * w, y + b / 100 * h]));
  const word = (text, x, y, size, {down = false, gap = .16} = {}) => [...text].flatMap((c, i) => place(GLYPHS[c].map(stroke), x + (down ? 0 : i * size * (1 + gap)), y - (down ? i * size * (1 + gap) : 0), size));
  const figure = (name, x, y, size, n) => place(FIGURES[name](n), x, y, size);
  const frame = (w, h, inset) => [bend([[w / 2, inset], [w - inset, inset], [w - inset, h - inset], [inset, h - inset], [inset, inset], [w / 2 - .12, inset]], .16)];
  // body: `cabinet` is a box of sheet metal in a dark colour, `frame` is open steel. r: how thick the glass is. plate: how wide the painted metal behind each stroke is, for letters that stand before the sky.
  const DESIGNS = {
    // A bath that is open all night: サウナ 白夜, "Sauna White Night". The sign for hot springs steams, one line of steam after the other.
    byakuya: {
      w: 9.0, h: 6.5, body: 'frame', r: .034, plate: .36, power: 1.5, cycle: 5, parts: [
        {hue: RED, lines: [...figure('basin', .1, 1.15, 3.5), ...word('サウナ', 4.05, 4.35, 1.42, {gap: .20})], twin: .055},
        ...[0, 1, 2].map(step => ({hue: RED, step, lines: figure('steam', .1, 1.75, 3.5, step), twin: .055})),
        {hue: ICE, lines: word('白夜', 3.95, .45, 2.35, {gap: .10}), twin: .065},
      ],
    },
    // A shop for records on the corner of the street.
    record: {
      w: 1.7, h: 7.9, body: 'cabinet', tint: '#0f1218', r: .031, power: .9, parts: [
        {hue: AMBER, lines: word('レコ|ド', .33, 6.45, 1.04, {down: true, gap: .17})},
        {hue: CYAN, lines: [...figure('record', .27, .36, 1.16), ...figure('grooves', .27, .36, 1.16), ...frame(1.7, 7.9, .09)]},
      ],
    },
    // A bar on the roof of the lowest house: バー灯, "Bar Lamp".
    akari: {
      w: 1.12, h: 3.4, body: 'cabinet', tint: '#1a0b0b', r: .027, power: .8, parts: [
        {hue: RED, lines: [...word('バ|', .22, 2.44, .68, {down: true, gap: .10}), ...frame(1.12, 3.4, .07)]},
        {hue: AMBER, lines: word('灯', .16, .32, .80)},
      ],
    },
    // Billiards on the second floor, with the fifteen balls as a sign maker shortens them.
    billiard: {
      w: 8.4, h: 1.7, body: 'cabinet', tint: '#0b1413', r: .029, power: .7, parts: [
        {hue: ICE, lines: word('ビリヤード', 2.05, .37, .98, {gap: .20})},
        {hue: RED, lines: figure('rack', .38, .28, 1.24)},
      ],
    },
    // One character in a ring says enough: sake.
    sake: {
      w: 1.8, h: 1.8, body: 'round', tint: '#170a0a', r: .028, power: .6, parts: [
        {hue: RED, lines: [...word('酒', .43, .42, .94), circle(.9, .9, .80, -84, 264)]},
      ],
    },
    // Oden in winter. The three pieces on the stick light one after another.
    oden: {
      w: 1.25, h: 5.1, body: 'cabinet', tint: '#17110a', r: .026, power: .6, cycle: 5, parts: [
        {hue: AMBER, lines: [...word('おでん', .19, 4.08, .86, {down: true, gap: .13}), ...figure('stick', .19, .32, .86)]},
        ...[2, 1, 0].map((step, n) => ({hue: RED, step, lines: figure('skewer', .19, .32, .86, n)})),
      ],
    },
    jazz: {
      w: 1.15, h: 3.5, body: 'cabinet', tint: '#0b1016', r: .026, power: .5, parts: [
        {hue: ICE, lines: word('ジャズ', .16, 2.44, .80, {down: true, gap: .15})},
      ],
    },
    ramen: {
      w: 1.2, h: 4.7, body: 'cabinet', tint: '#170a0a', r: .028, power: .5, parts: [
        {hue: RED, lines: [...word('ラ|メン', .20, 3.58, .80, {down: true, gap: .17}), ...frame(1.2, 4.7, .075)]},
      ],
    },
  };

  // ================ Drawing.
  const GLASS_V = `${HEAD}uniform sampler2D uLamp;uniform vec2 uView;in vec3 position,aAlong,aHue;in vec4 aSide,aHow;out vec3 vW;out vec2 vP;flat out vec4 vLight;flat out vec3 vHue;flat out float vThin,vWide,vFlat;
void main(){
  // aSide: which way a flat piece is wide, nothing for a tube, and at which edge this corner is. aHow: half its width, its lamp, how far the next end of the glass is, when it is hung up.
  vec3 look=cameraPosition-position,side=normalize(cross(aAlong,look));float depth=max(-(viewMatrix*vec4(position,1.)).z,.1),pixel=2.*depth/(projectionMatrix[1][1]*uView.y),wide=aHow.x;
  vFlat=dot(aSide.xyz,aSide.xyz)>.1?1.:0.;if(vFlat>.5)side=aSide.xyz;else wide=max(wide,pixel*.8);
  vThin=aHow.x/wide;vWide=wide/pixel;vP=vec2(aSide.w,aHow.z);vW=position+side*aSide.w*wide;vHue=aHue;
  vec4 l=texelFetch(uLamp,ivec2(int(mod(aHow.y,256.)),int(aHow.y/256.)),0);vLight=vec4(l.rgb*l.rgb,l.a);
  gl_Position=uT<aHow.w?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(vW,1.);}`;
  const GLASS = `${HEAD}${SHADE}in vec3 vW;in vec2 vP;flat in vec4 vLight;flat in vec3 vHue;flat in float vThin,vWide,vFlat;out vec4 o;
void main(){
  float x=clamp(vP.x,-1.,1.),on=vLight.a;vec3 hue=given(vLight.rgb)?vLight.rgb:vHue,c;
  if(vFlat>.5){// The painted metal behind a letter drinks the light of its own tubes and gives it back in one deep colour.
    c=pow(hue,vec3(.8))*(.030*(uFill+uBounce)+on*.34*(.25+.75*exp(-x*x*2.2)));}
  else{
    // Where the glass ends it is painted black, because the electrode in it is not meant to be seen.
    float lit=smoothstep(.030,.055,vP.y),round_=sqrt(1.-x*x);
    c=vec3(.50,.52,.52)*(uFill+uBounce)*lit*(.4+.6*round_);
    // The gas burns white along the middle of the tube, and its colour stands at the edge. A tube finer than a pixel is all colour, or a far sign would turn white.
    float core=smoothstep(.45,1.,round_)*smoothstep(.8,3.5,vWide);
    c+=(pow(hue,vec3(1.25))*(uRaw>.5?17.:3.8)*mix(.7,1.,round_)+mix(hue,vec3(1.),.30)*core*4.2)*on*lit*pow(vThin,.25);}
  o=vec4(film(air(c,vW)),over(vW));}`;
  // The front of a cabinet, and the glow before it. Both read the same sheet: how much light of each of up to four parts reaches every place.
  const PAINT_V = `${HEAD}uniform sampler2D uLamp;in vec3 position;in vec2 uv;in vec4 aLamps;in vec3 aHue0,aHue1,aHue2,aHue3,aPaint;in float aBorn;out vec3 vW;out vec2 vUv;flat out vec3 vC[4],vPaint;
vec3 light_(float id,vec3 own){if(id<.5)return vec3(0.);vec4 l=texelFetch(uLamp,ivec2(int(mod(id,256.)),int(id/256.)),0);vec3 tone=l.rgb*l.rgb;return (min(tone.r,min(tone.g,tone.b))<.999?tone:own)*l.a;}
void main(){vW=position;vUv=uv;vPaint=aPaint;vC[0]=light_(aLamps.x,aHue0);vC[1]=light_(aLamps.y,aHue1);vC[2]=light_(aLamps.z,aHue2);vC[3]=light_(aLamps.w,aHue3);gl_Position=uT<aBorn?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(vW,1.);}`;
  const PAINT = `${HEAD}${SHADE}uniform sampler2D uGlowMap;in vec3 vW;in vec2 vUv;flat in vec3 vC[4],vPaint;out vec4 o;
void main(){
  vec4 e=texture(uGlowMap,vUv);e*=e;vec3 c=vC[0]*e.x+vC[1]*e.y+vC[2]*e.z+vC[3]*e.w;
#ifdef HALO
  // What the damp air and the lens add. It lies over the picture as light does, and the farther the sign is away the less of it is left.
  c*=HALO;o=vec4(film(max(air(c,vW)-air(vec3(0.),vW),0.)),1.);
#else
  float rain=.8+.4*noise(vW.xy*vec2(7.,.6)+vW.z);
  c=(vPaint+.018)*(c*1.0+(uFill+uBounce)*.9)*rain;o=vec4(film(air(c,vW)),over(vW));
#endif
}`;

  // Hangs up the signs of a layout. Every part becomes a lamp of the scene. `where(name, plan, design)` says where the lower left corner of a sign is and when it can hang there.
  function hang(city, table, where) {
    const lights = [], boxes = [], glass = {p: [], along: [], side: [], how: [], hue: [], i: []}, sheets = [];
    for (const [name, plan] of Object.entries(table)) {
      const design = DESIGNS[name]; if (!design) throw new Error(`There is no neon called ${name}`);
      const spot = where(name, plan, design); if (!spot) continue;
      const {at: [x, y, z], born} = spot, {w, h, r, twin = 0, plate = 0} = design, far = z < -90, stand = r + (design.body === 'frame' ? .16 : .085);
      const parts = design.parts.map(part => {
        const lamp = city.put('manhole', {at: [0, -9, 0], lamp: true}).lamp, lines = part.twin ? part.lines.flatMap(l => [beside(l, part.twin), beside(l, -part.twin)]) : part.lines;
        const middle = lines.flat().reduce((s, p) => [s[0] + p[0], s[1] + p[1]], [0, 0]).map(v => v / lines.flat().length);
        lights.push({ids: [lamp], level: 1, at: null, kind: 'neon', key: name, group: 15, x: x + middle[0], y: y + middle[1], z, step: part.step, cycle: design.cycle, built: born});
        for (const line of lines) ribbon(glass, line, [x, y, z + stand], r, lamp, part.hue, born);
        if (plate) for (const line of part.lines) ribbon(glass, line, [x, y, z + .05], plate / 2 * (part.twin ? 1 : .8), lamp, part.hue, born, true);
        return {...part, lamp, lines, middle};
      });
      body(city, design, [x, y, z], parts, stand, born, far, plan);
      // Parts of one colour light the street together. The first of them carries the lamp.
      const hues = [...new Set(parts.map(p => p.hue))];
      if (design.power) for (const hue of hues) {
        const mine = parts.filter(p => p.hue === hue), all = mine.flatMap(p => p.lines).flat(), [x0, x1] = [0, 1].map(k => Math[k ? 'max' : 'min'](...all.map(p => p[0]))), [y0, y1] = [0, 1].map(k => Math[k ? 'max' : 'min'](...all.map(p => p[1])));
        const share = mine.flatMap(p => p.lines).length / parts.flatMap(p => p.lines).length;
        city.spot({at: [x + (x0 + x1) / 2, y + (y0 + y1) / 2, z + .35], half: [(x1 - x0) / 2, (y1 - y0) / 2, .12], round: true, rgb: hue, lamp: mine[0].lamp, power: design.power * (.45 + .55 * share), area: Math.min(16, (x1 - x0) * (y1 - y0) * .8)});
      }
      for (let k = 0; k < parts.length; k += 4) sheets.push({design, parts: parts.slice(k, k + 4), at: [x, y, z], stand, born, first: !k});
      boxes.push([x, y, z - .3, x + w, y + h, z + .3, born]);
    }
    if (!sheets.length) return {lights, boxes};

    // ---- The sheet of glow. A cell is as large as a tube stands before the paint, which is as fine as its light can be.
    const areas = sheets.flatMap(s => [
      ...s.design.body !== 'frame' && s.first ? [{s, halo: false, x0: 0, y0: 0, x1: s.design.w, y1: s.design.h, cell: .075, soft: s.stand}] : [],
      {s, halo: true, x0: -2.4, y0: -2.4, x1: s.design.w + 2.4, y1: s.design.h + 2.4, cell: .30, soft: .42},
    ]);
    const WIDE = 512; let X = 1, Y = 1, row = 0;
    for (const a of areas) {
      a.nx = Math.ceil((a.x1 - a.x0) / a.cell) + 1; a.ny = Math.ceil((a.y1 - a.y0) / a.cell) + 1;
      if (X + a.nx + 1 > WIDE) { X = 1; Y += row + 1; row = 0; }
      a.X = X; a.Y = Y; X += a.nx + 1; row = Math.max(row, a.ny);
    }
    const TALL = Y + row + 1, map = new Uint8Array(WIDE * TALL * 4);
    for (const {s, halo, x0, y0, x1, y1, cell, soft, nx, ny, X, Y} of areas) s.parts.forEach((part, channel) => {
      const sum = new Float32Array(nx * ny), reach = halo ? 3 : soft * 9, s2 = soft * soft;
      for (const line of part.lines) for (let i = 1; i < line.length; i++) {
        const [ax, ay] = line[i - 1], [bx, by] = line[i], long = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.ceil(long / (cell * .8)));
        for (let k = 0; k < n; k++) {
          const px = ax + (bx - ax) * (k + .5) / n, py = ay + (by - ay) * (k + .5) / n, step = long / n;
          for (let v = Math.max(0, Math.ceil((py - reach - y0) / cell)); v <= Math.min(ny - 1, (py + reach - y0) / cell); v++) for (let u = Math.max(0, Math.ceil((px - reach - x0) / cell)); u <= Math.min(nx - 1, (px + reach - x0) / cell); u++) {
            const d2 = (x0 + u * cell - px) ** 2 + (y0 + v * cell - py) ** 2;
            // On paint: the light of a line at that height over it. In the air it fades to nothing at the edge of the sheet.
            sum[v * nx + u] += halo ? step * .5 * s2 / (d2 + s2) * Math.max(0, 1 - Math.sqrt(d2) / reach) ** 2 : step * s2 / 2 / (d2 + s2) ** 1.5;
          }
        }
      }
      for (let v = 0; v < ny; v++) for (let u = 0; u < nx; u++) map[((Y + v) * WIDE + X + u) * 4 + channel] = Math.round(Math.sqrt(Math.min(1, sum[v * nx + u] * (halo ? .8 : .45))) * 255);
    });
    const texture = city.keep(new THREE.DataTexture(map, WIDE, TALL, THREE.RGBAFormat)); texture.minFilter = texture.magFilter = THREE.LinearFilter; texture.needsUpdate = true;

    // ---- Three meshes: the painted fronts, the glass, and the glow that lies over the picture at the end.
    const buffer = (lists, index) => { const g = city.keep(new THREE.BufferGeometry()); for (const [name, [list, n]] of Object.entries(lists)) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(list), n)); g.setIndex(index); return g; };
    const material = (vertexShader, fragmentShader, more = {}) => city.keep(new THREE.RawShaderMaterial({glslVersion: THREE.GLSL3, vertexShader, fragmentShader, uniforms: {...city.U, uGlowMap: {value: texture}}, side: THREE.DoubleSide, ...more}));
    const quads = halo => {
      const b = {position: [[], 3], uv: [[], 2], aLamps: [[], 4], aHue0: [[], 3], aHue1: [[], 3], aHue2: [[], 3], aHue3: [[], 3], aPaint: [[], 3], aBorn: [[], 1]}, index = [];
      for (const a of areas) if (a.halo === halo) {
        const {s, x0, y0, X, Y, cell, nx, ny} = a, [x, y, z] = s.at, k = b.aBorn[0].length, round = !halo && s.design.body === 'round';
        // A round cabinet has a round front.
        const corners = round ? circle(.5, .5, .49, 0, 351, 39) : [[0, 0], [1, 0], [1, 1], [0, 1]];
        for (const [u, v] of corners) {
          b.position[0].push(x + x0 + u * (nx - 1) * cell, y + y0 + v * (ny - 1) * cell, z + (halo ? s.stand + .06 : .012)); b.uv[0].push((X + .5 + u * (nx - 1)) / WIDE, (Y + .5 + v * (ny - 1)) / TALL);
          b.aLamps[0].push(...[0, 1, 2, 3].map(i => s.parts[i]?.lamp ?? 0)); [0, 1, 2, 3].forEach(i => b[`aHue${i}`][0].push(...s.parts[i]?.hue ?? [0, 0, 0])); b.aPaint[0].push(...Tokyo.rgb(s.design.tint ?? '#101010')); b.aBorn[0].push(s.born);
        }
        for (let i = 2; i < corners.length; i++) index.push(k, k + i - 1, k + i);
      }
      return buffer(b, index);
    };
    const {p, along, side, how, hue, i} = glass;
    city.mover({name: 'neon', meshes: [
      {geometry: quads(false), material: material(PAINT_V, PAINT), order: 3},
      {geometry: buffer({position: [p, 3], aAlong: [along, 3], aSide: [side, 4], aHow: [how, 4], aHue: [hue, 3]}, i), material: material(GLASS_V, GLASS), order: 4},
    ]});
    // Light over light: 1 - (1 - a)(1 - b), the way the print lays the glare of all other lamps over the picture.
    city.mover({name: 'halo', meshes: [{geometry: quads(true), material: material(PAINT_V, PAINT, {
      defines: {HALO: '.38'}, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    }), order: 58}]});
    return {lights, boxes};
  }

  // The black ends of a tube need points of their own, close to both of its ends.
  const ends = line => {
    const near = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return l < .08 ? [] : [.03, .06].map(k => [a[0] + (b[0] - a[0]) * k / l, a[1] + (b[1] - a[1]) * k / l]); };
    return [line[0], ...near(line[0], line[1]), ...line.slice(1, -1), ...near(line.at(-1), line.at(-2)).reverse(), line.at(-1)];
  };
  // One stroke as a ribbon of two points for every point of its line.
  function ribbon(to, line, [x, y, z], r, lamp, hue, born, flat = false) {
    line = ends(line);
    const far = [0]; for (let i = 1; i < line.length; i++) far.push(far[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
    const long = far.at(-1), n = line.length, k = to.p.length / 3, closed = Math.hypot(line[0][0] - line[n - 1][0], line[0][1] - line[n - 1][1]) < 1e-3;
    // The painted ends of a short stroke are short too, or two small strokes beside a letter would be nothing but paint.
    const less = Math.max(1, Math.min(3.2, .55 / long));
    // A flat piece reaches a little beyond its stroke.
    const points = flat && !closed ? line.map((p, i) => { const q = i ? i === n - 1 ? line[n - 2] : null : line[1]; if (!q) return p; const l = Math.hypot(p[0] - q[0], p[1] - q[1]) || 1; return [p[0] + (p[0] - q[0]) / l * r * .8, p[1] + (p[1] - q[1]) / l * r * .8]; }) : line;
    points.forEach(([a, b], i) => {
      const q = points[i ? i - 1 : closed ? n - 2 : 0], s = points[i < n - 1 ? i + 1 : closed ? 1 : n - 1], t = V.norm([s[0] - q[0], s[1] - q[1], 0]), end = closed ? 1 : Math.min(far[i], long - far[i]) * less;
      for (const e of [-1, 1]) { to.p.push(x + a, y + b, z); to.along.push(...t); to.side.push(...flat ? [-t[1], t[0], 0] : [0, 0, 0], e); to.how.push(r, lamp, end, born); to.hue.push(...hue); }
      if (i) to.i.push(k + i * 2 - 2, k + i * 2 - 1, k + i * 2, k + i * 2 - 1, k + i * 2 + 1, k + i * 2);
    });
  }

  // What carries the glass: a cabinet or a frame, the glass feet, and the black caps at both ends of every tube.
  function body(city, {w, h, r, body: kind, tint}, at, parts, stand, born, far, {arm = 0}) {
    city.build({at, tint: tint ?? '#23272b', born}, m => {
      if (kind === 'cabinet') {
        m.of('gloss').box(w / 2, -.03, -.15, w + .06, h + .06, .30);
        for (const [x, y, a, b] of [[w / 2, -.06, w + .12, .06], [w / 2, h, w + .12, .06], [-.03, 0, .06, h], [w + .03, 0, .06, h]]) m.box(x, y, .03, a, b, .10);
      }
      if (kind === 'round') m.of('gloss').at([w / 2, h / 2, -.26], () => m.push(circle(0, 0, w / 2, 0, 351, 39), 0, .26, {round: true}));
      if (kind === 'frame') { m.of('dark'); for (let i = 0, n = Math.round(h / .55); i <= n; i++) m.bar([0, h * i / n, -.02], [w, h * i / n, -.02], .035, .05); for (let i = 0, n = Math.round(w / 1.5); i <= n; i++) m.bar([w * i / n, -.1, -.06], [w * i / n, h + .1, -.06], .06, .06); }
      // A sign that stands out from a wall hangs on two arms and a stay.
      if (arm) { m.of('dark'); const x = arm < 0 ? 0 : w; for (const k of [.12, .5, .88]) m.bar([x, h * k, -.15], [x + arm, h * k, -.15], .07, .07); }
      if (far) return;
      for (const {lines} of parts) for (const line of lines) {
        const closed = Math.hypot(line[0][0] - line.at(-1)[0], line[0][1] - line.at(-1)[1]) < 1e-3;
        const cap = r * (line.reduce((s, p, i) => i ? s + Math.hypot(p[0] - line[i - 1][0], p[1] - line[i - 1][1]) : 0, 0) < .36 ? 1.5 : 3);
        m.of('black'); if (!closed) for (const [x, y] of [line[0], line.at(-1)]) m.box(x, y - cap / 2, stand / 2 + (cap < r * 2 ? -r * .5 : r * .6), cap, cap, stand + (cap < r * 2 ? -r : r * 1.4), {open: 'b'});
        m.of('zinc'); let long = 0, next = .32;
        for (let i = 1; i < line.length; i++) { long += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]); if (long > next) { const [x, y] = line[i]; m.box(x, y - .009, stand / 2, .018, .018, stand, {open: 'b'}); next = long + .62; } }
      }
    });
  }
  return {hang, DESIGNS, GLYPHS, stroke};
})();
