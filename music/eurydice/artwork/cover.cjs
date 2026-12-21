// Run with Node on the studio Mac. All positions are in the 1000-unit sleeve.
const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const {pathToFileURL} = require('node:url');
const file = name => path.join(__dirname, name);
const plate = fs.readFileSync(file('eurydice-plate.png')).toString('base64');

// Cut capitals for this sleeve. A flared stem, a short chisel on the E,
// and the downstroke of R, drawn out like the last loose thread.
const E = 'M0 0H72L73 10Q66 5 48 5H17V46H58L54 51H17V95H48Q67 95 76 89L73 100H0Q3 96 3 85V15Q3 4 0 0Z';
const glyphs = [
  ['E',0,E],
  ['U',128,`M0 0H20Q17 4 17 15V61
    C17 84 28 96 49 96C70 96 82 83 82 61V17Q82 5 79 0H91Q88 5 88 17V61
    C88 88 72 102 46 102C20 102 3 89 3 62V15Q3 4 0 0Z`],
  ['R',280,`M0 0H36C62 0 78 9 78 27C78 42 66 51 48 54
    C60 59 68 76 81 89Q90 98 103 100Q82 104 70 95C58 86 48 66 40 59
    Q36 55 30 55H17V85Q17 96 20 100H0Q3 96 3 85V15Q3 4 0 0Z
    M17 5V50H34C52 50 63 44 63 27C63 12 53 5 35 5Z`],
  ['Y',402,`M0 0H23Q22 4 28 13L53 51L78 13Q84 4 82 0H96Q89 6 83 16L55 58V85
    Q55 96 58 100H38Q41 96 41 85V59L11 13Q5 4 0 0Z`],
  ['D',550,`M0 0H40C78 0 99 19 99 49C99 80 77 100 39 100H0Q3 96 3 85V15Q3 4 0 0Z
    M17 5V95H37C67 95 83 79 83 49C83 20 68 5 38 5Z`],
  ['I',709,'M0 0H20Q17 4 17 15V85Q17 96 20 100H0Q3 96 3 85V15Q3 4 0 0Z'],
  ['C',789,`M87 6L89 22C81 9 70 3 55 3C31 3 16 21 16 50C16 78 32 97 56 97
    C72 97 83 90 92 76L89 92C80 98 69 102 54 102C21 102 0 81 0 51
    C0 20 23 -2 55 -2Q73 -2 87 6Z`],
  ['E',941,E],
];
if (glyphs.map(g => g[0]).join('') !== 'EURYDICE') throw Error('Incorrect title');
const lettering = glyphs.map(([letter,x,d],index) =>
  '    <path id="'+letter+(index+1)+'" transform="translate('+x+' 0)" d="'+d+'"/>'
).join('\n');
const scale = .699;
const left = (1000 - scale * 1017) / 2;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="3000" height="3000" viewBox="0 0 1000 1000">
  <title>EURYDICE — appautomaton</title>
  <image id="threads" width="1000" height="1000" xlink:href="data:image/png;base64,${plate}"/>
  <g id="EURYDICE" transform="translate(${left} 806) scale(${scale})" fill="#f8e3cd" fill-rule="evenodd">
${lettering}
  </g>
  <text id="artist" x="501.5" y="930" text-anchor="middle" font-family="Helvetica Neue,Helvetica,Arial,sans-serif" font-weight="400" font-size="21" letter-spacing="3.6" fill="#e5b5a4">appautomaton</text>
</svg>`;
const tmp = fs.mkdtempSync(file('../cache/sleeve-'));
try {
  const html = path.join(tmp,'print.html');
  fs.writeFileSync(html, '<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#100b16}svg{display:block}</style>'+svg);
  const raw = path.join(tmp,'print.png');
  execFileSync('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
    '--headless=new','--no-first-run','--disable-sync','--disable-component-update',
    '--disable-background-networking','--disable-extensions','--hide-scrollbars','--disable-gpu',
    '--force-color-profile=srgb','--force-device-scale-factor=1','--window-size=3000,3000',
    '--user-data-dir='+path.join(tmp,'chrome'),'--virtual-time-budget=2500',
    '--screenshot='+raw, pathToFileURL(html).href
  ], {timeout:45000, stdio:'pipe'});
  const tagged = path.join(tmp, 'tagged.png');
  const sips = (...args) => execFileSync('/usr/bin/sips',args,{stdio:'pipe'});
  sips('--embedProfile','/System/Library/ColorSync/Profiles/sRGB Profile.icc', raw,'--out',tagged);
  const png = fs.readFileSync(tagged);
  if (png.readUInt32BE(16)!==3000 || png.readUInt32BE(20)!==3000 || png.length < 1500000) throw Error('Check the rendered sleeve');
  fs.writeFileSync(file('eurydice-cover.svg'),svg);
  fs.writeFileSync(file('eurydice-cover.png'),png);
  sips('-Z','512',tagged,'--out',file('cover-512.png'));
  sips('-Z','1080',tagged,'--out',file('../cache/sleeve-preview.png'));
} finally {
  fs.rmSync(tmp,{recursive:true,force:true,maxRetries:4});
}
