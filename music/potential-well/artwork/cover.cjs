// SPDX-License-Identifier: AGPL-3.0-only
/* Potential Well. Edit the letter outlines on a 100 unit cap height.
   The image and the title remain independent groups in the exported SVG. */
const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const {pathToFileURL} = require('node:url');

const [input, output] = process.argv.slice(2);
if (!input || !output) throw new Error('Usage: node cover.cjs <plate.png> <new output folder>');
const plate = fs.readFileSync(input).toString('base64');
fs.mkdirSync(output);
const file = p => path.resolve(output, p);
const alphabet = {
  P:'M0 100V0H53C78 0 91 12 91 33C91 54 77 67 53 67H12V100ZM12 11V56H52C70 56 79 48 79 33C79 18 70 11 52 11Z',
  O:'M54 -2C87 -2 108 19 108 50S87 102 54 102S0 81 0 50S21 -2 54 -2ZM54 9C28 9 12 25 12 50S28 91 54 91S96 75 96 50S80 9 54 9Z',
  T:'M0 0H97V11H54.5V100H42.5V11H0Z',
  E:'M0 0H87V11H12V44H77V55H12V89H88V100H0Z',
  N:'M0 100V0H13L84 83V0H96V100H83L12 17V100Z',
  I:'M0 0H12V100H0Z',
  A:'M0 100L48 0H62L110 100H97L84 73H26L13 100ZM31 62H79L55 11Z',
  L:'M0 0H12V89H85V100H0Z',
  W:'M0 0H13L34 78Q36 86 38 86Q40 86 42 78L66 0H79L103 78Q105 86 107 86Q109 86 111 78L132 0H145L121 86Q117 101 107 101Q97 101 93 86L72.5 19L52 86Q48 101 38 101Q28 101 24 86Z'
};
const title = 'POTENTIAL WELL';
const letters = [...title.replace(' ','')];
const positions = [0,111,234,358,475,593,717,753,886,1042,1214,1332,1444];
if (letters.length !== positions.length) throw new Error('Letter spacing needs adjustment');
const glyphs = letters.map((c,i) =>
  '    <path id="'+c+(i+1)+'" transform="translate('+positions[i]+' 0)" d="'+alphabet[c]+'"/>'
).join('\n');
const scale=852/1529;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 1000 1000" width="3000" height="3000">
  <title>Potential Well</title>
  <image id="plate" width="1000" height="1000" xlink:href="data:image/png;base64,${plate}"/>
  <g id="title" aria-label="${title}" fill="#e7eee6" fill-rule="evenodd" transform="translate(74 86) scale(${scale})">
${glyphs}
  </g>
</svg>`;
const scratch = fs.mkdtempSync(file('lettering-'));
const run = (bin,args) => execFileSync(bin,args,{stdio:'pipe',timeout:45000});
try {
  const html=path.join(scratch,'art.html');
  fs.writeFileSync(html,'<!doctype html><meta charset="utf-8"><style>body{margin:0}svg{display:block}</style>'+svg);
  const raw=path.join(scratch,'art.png');
  run('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',[
    '--headless=new','--disable-extensions','--no-first-run','--disable-sync','--disable-background-networking',
    '--disable-component-update','--hide-scrollbars','--disable-gpu','--force-color-profile=srgb',
    '--user-data-dir='+path.join(scratch,'browser'),'--force-device-scale-factor=1',
    '--window-size=3000,3000','--virtual-time-budget=1500','--screenshot='+raw,pathToFileURL(html).href
  ]);
  const master=file('potential-well.png');
  run('/usr/bin/sips',['--embedProfile','/System/Library/ColorSync/Profiles/sRGB Profile.icc',raw,'--out',master]);
  const png=fs.readFileSync(master);
  if(png.readUInt32BE(16)!==3000 || png.readUInt32BE(20)!==3000 || png.length<1500000) throw new Error('Check exported cover');
  fs.writeFileSync(file('potential-well.svg'),svg);
  run('/usr/bin/sips',['-Z','512',master,'--out',file('cover-512.png')]);
} finally {
  fs.rmSync(scratch,{recursive:true,force:true,maxRetries:4});
}
