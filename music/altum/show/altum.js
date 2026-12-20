// This file is the art direction and performance score. Every time is a bar, starting at 1.
// Each sign is a hand-bent tube on an 80 × 64 jig. The two halves share the light engine.
const SHOW={
  artist:'appautomaton',bendPad:19,dialNames:['BASS','CURRENT','RISE','VOICE'],
  palette:{
    paper:'#090B0D', glass:'#30363B', type:'#f1eee7', chrome:'#a7b0b6',
    amber:['#ff9149','#ffce94','#fff6ce'], coral:['#ff5d43','#ff9b82','#ffe3d3'],
    petal:['#ff5999','#ff9eb7','#ffe2e7'], lemon:['#ffcb50','#ffdf86','#ffface'],
    jade:['#21d6ac','#77f2ce','#defff0'], ice:['#36c9e6','#8fe3ee','#e2fffd'],
    iris:['#627bff','#a8b9ff','#e5e8ff'], lilac:['#a271fb','#cda9ff','#f5e5ff'],
    pearl:['#c4a786','#f7dfbd','#fff9e9']
  },
  left:['coral','amber','petal','lemon'],right:['jade','ice','iris','lilac'],
  center:'amber', neutral:'pearl',
  // Endpoints and the travelling middle light use the same glass as the stage.
  // Each key is a bar, so a seek lands on exactly the same tint.
  marquee:[
    [1,'amber','pearl','jade'],[5,'petal','lilac','ice'],[9,'coral','amber','iris'],
    [17,'lemon','jade','ice'],[25,'coral','petal','lilac'],[33,'amber','pearl','jade'],
    [41,'petal','lilac','ice'],[49,'iris','ice','jade'],[55,'amber','coral','lilac'],
    [57,'coral','amber','jade'],[65,'petal','lilac','ice'],[73,'iris','ice','jade'],
    [81,'amber','lemon','jade'],[89,'ice','iris','lilac'],[97,'lilac','petal','amber'],
    [105,'jade','ice','iris'],[113,'petal','lilac','ice'],[120.5,'pearl','pearl','pearl'],
    [123,'coral','amber','ice'],[129,'iris','lilac','petal'],[137,'amber','petal','lilac'],
    [141,'lemon','pearl','jade'],[145,'coral','amber','iris'],[153,'lilac','iris','ice'],
    [161,'ice','jade','pearl'],[169,'amber','pearl','ice'],[177,'pearl','pearl','pearl']
  ],
  // Visible pads on the two decks. The two expanded matrices use the whole set.
  banks:[[1,4,5,8,12,13,14,16],[19,21,23,27,28,29,30,32]],
  grids:[[1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16],
         [17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32]],
  colors:['','coral','coral','petal','petal','amber','amber','lemon','lemon','coral','coral','petal','petal','amber','amber','lemon','lemon',
          'lilac','lilac','iris','iris','jade','jade','ice','ice','lilac','lilac','iris','iris','jade','jade','ice','ice'],
  signals:{kick:[1,2],skin:[3,4,5,9,10],hats:[6,7,8,11],bass:[12,13,14],bow:[15,16,17,18,29,31],
    horn:[19,20,21,22,28],bell:[23,30],air:[24,25,26],current:[27],hold:[32],
    space:[33,34,35,36,37,38]},
  fx:[33,34,35,36,37,38],filters:[13,27,25,19],
  // Performance gestures. Intensity, rhythm, melodic light, console, register of the right figure.
  scenes:[
    [1,.52,.06,.9,.17,.22], [8,.60,.14,.78,.26,.27], [9,.67,.71,.68,.50,.36],
    [17,.77,.79,.75,.55,.49],[25,.78,.71,.86,.6,.34],[41,.85,.88,.86,.69,.57],
    [48,.64,.57,.78,.61,.46],[49,.55,.1,1,.32,.35],[54,.78,.22,.89,.94,.56],
    [56.52,.55,.08,.62,.92,.77],[56.96,.36,.02,.3,.44,.67],[57,.98,1,.99,.89,.87],
    [65,.84,.77,.96,.72,.7],[72.7,.82,.72,.85,.77,.63],[73,.88,.47,1,.49,.94],
    [77,.9,.8,.95,.69,.65],[87,.85,.84,.8,.72,.75],[88.72,.7,.48,.62,.41,.39],
    [89,.53,.08,.9,.33,.15],[97,.56,.12,.86,.4,.18],[105,.55,.26,.8,.34,.32],
    [113,.78,.3,.97,.68,.58],[119,.84,.28,.9,1,.8],[120.28,.59,.05,.8,.45,.7],
    [120.46,.14,.0,.35,.02,.18],[120.96,.1,0,.32,.02,.15],[121,.97,.99,1,.82,.82],
    [129,.93,.96,.94,.86,.92],[135,.86,.68,.93,.95,.75],[136.9,.77,.54,.92,1,.6],
    [137,.98,.76,1,1,.9],[141,1,1,1,1,1],[145,.94,.86,1,.8,.82],[153,.81,.92,.72,.66,.55],
    [161,.72,.67,.62,.5,.47],[168,.5,.32,.5,.3,.42],[169,.46,0,.9,.17,.2],
    [173.2,.52,0,.95,.23,.2],[174,.39,0,.9,.18,.18],[176,.09,0,.18,.09,.1],[176.95,0,0,0,0,0]
  ],
  // Left and right fader moves interpret the written entrances and the handover at bar 137.
  rides:[[1,.05,.5],[8.7,.12,.49],[9,.68,.54],[17,.75,.62],[32,.78,.71],[48,.78,.75],[49,.08,.67],
    [55,.13,.8],[56.85,.07,.59],[57,.90,.83],[72.9,.8,.79],[73.6,.76,.49],[76.8,.76,.51],
    [77.3,.81,.76],[88.6,.77,.75],[89,.09,.56],[104,.13,.67],[108,.4,.69],[119,.37,.82],
    [120.5,.03,.33],[120.92,.03,.31],[121,.88,.83],[135,.9,.83],[137,.60,.95],[141,.94,.94],
    [150,.83,.87],[153,.76,.6],[164,.65,.47],[168.5,.41,.33],[169,.02,.61],[174,.01,.45],[177,0,0]],
  // A sustained note bridges the two chords. Three articulations in the opening, two at the end.
  held:[120.04,120.32,121.35,122.0],
  // Bar, rhythm reel, melodic reel, dissolve length in bars. A new visual phrase
  // anticipates the drop when the outgoing music is already nearly dark.
  reels:[
    [0,'iris','knot',1],[1,'eclipse','atlas',.42],[8.8,'iris','atlas',.65],
    [16.5,'iris','current',1.5],[32.4,'undertow','knot',1.2],[47.9,'eclipse','bloom',1.45],
    [56.65,'corona','current',.36],[65,'iris','current',.95],[72.7,'undertow','knot',.85],
    [81,'corona','knot',.8],[88.65,'eclipse','atlas',1.35],[97,'eclipse','bloom',1.45],
    [105,'undertow','bloom',1.6],[112.6,'iris','current',1.15],[120.5,'corona','knot',.49],
    [128.6,'iris','atlas',1.2],[136.1,'eclipse','bloom',.9],[140.5,'corona','bloom',.6],
    [145,'corona','current',.8],[152.5,'iris','current',.9],[160.7,'undertow','knot',1.3],
    [168.45,'eclipse','atlas',1.7]
  ],
  motions:['','beater','bloom','rim','clap','sticks','tightHat','looseHat','shaker',
    'tom','hand','wash','sub','step','pressure','bow','loop',
    'chord','tide','reed','star','pluck','reply','bell','drops',
    'inhale','release','weave','horn','cello','mallets','bars','viola'],
  signs:[
    '',
    // 01–04   Impact / felt / rim / doubled clap
    'M54 17A21 21 0 1 0 61 35M42 30l18-16M44 33a5 5 0 1 1-10-2 5 5 0 0 1 8-3',
    'M15 35a25 25 0 0 1 50 0M24 35a16 16 0 0 1 32 0M33 35a7 7 0 0 1 14 0M25 45h30',
    'M14 42Q38 57 64 42M18 34Q40 45 62 34M40 31 64 9M28 26l-8-8M38 21V10',
    'M21 14Q35 32 21 50M32 14Q46 32 32 50M59 14Q45 32 59 50M48 14Q34 32 48 50',
    // 05–08   Snare / tight and loose hats / shaker
    'M15 29Q40 37 65 29M15 38V46Q40 56 65 46V38M26 35l7 9 7-7 7 7 7-9M19 9l23 14M60 10 45 20',
    'M13 30H67M13 38H67M30 22Q40 13 50 22M40 44V53',
    'M14 27L64 16M13 38H67M40 45V54M33 15l4-6',
    'M29 47a10 10 0 0 1-14-14l21-21a10 10 0 0 1 14 14ZM30 21l11 11M42 48l17-17M54 50l12-12',
    // 09–12   Toms / hand / wash / sub
    'M15 21Q39 10 65 21Q39 32 15 21M19 29l5 17q16 8 32 0l5-17M32 32v10M48 32v10',
    'M16 26Q40 37 64 26M20 33Q36 38 23 51H57Q44 38 60 33M32 22l-6-9M41 21V9M50 22l6-9',
    'M11 39Q26 38 36 18Q40 11 44 18Q54 38 69 39M21 46H59M40 39V29',
    'M8 29h8Q22 29 27 40Q40 62 53 40Q58 29 64 29H72M21 18Q40 37 59 18',
    // 13–16   Octave motor / pressure / bow / returning loop
    'M8 43h11V21H32V43H47V21H60V43H72',
    'M11 16Q10 49 40 51Q70 49 69 16M21 18Q22 41 40 41Q58 41 59 18M32 19Q34 31 40 31Q46 31 48 19',
    'M10 49Q24 10 69 14M14 54 70 20M26 24l17 27M39 18l15 26',
    'M41 12H51A20 20 0 0 1 51 52H30A20 20 0 0 1 30 12M33 23L22 33 33 43M47 23 58 33 47 43',
    // 17–20   Harmony / surface / twin reeds / lantern
    'M12 46V31A22 22 0 0 1 56 31V46M24 46V35A22 22 0 0 1 68 35V46M36 46V33A4 4 0 0 1 44 33V46',
    'M10 23Q25 9 40 23T70 23M10 34Q25 20 40 34T70 34M10 45Q25 31 40 45T70 45',
    'M9 40C18 40 22 13 33 13C44 13 42 40 52 40S62 18 71 18M9 51C18 51 22 24 33 24C44 24 42 51 52 51S62 29 71 29',
    'M40 7Q43 29 63 32Q43 35 40 57Q37 35 17 32Q37 29 40 7M59 10V20M54 15H64',
    // 21–24   Pluck / reply / D-A-B flat / droplets
    'M9 44H20L34 10 36 47 50 22 52 46 61 33H71',
    'M68 15H28C6 15 6 45 28 45H58M49 35l11 10-11 9M31 25H54',
    'M18 12V33M40 29V50M62 22V43M14 42H22M36 58H44M58 51H66',
    'M30 9C27 19 15 30 15 39a15 15 0 0 0 30 0C45 30 33 19 30 9M57 17C55 23 49 28 49 33a8 8 0 1 0 16 0Q65 28 57 17M23 39q0 5 6 6',
    // 25–28   Breath in and out / double current / horn
    'M9 51Q35 48 36 12M20 54Q40 49 40 25Q40 49 60 54M71 51Q45 48 44 12',
    'M9 13Q35 16 36 52M20 10Q40 15 40 39Q40 15 60 10M71 13Q45 16 44 52',
    'M8 32C16 8 29 8 40 32S64 56 72 32M8 32C16 56 29 56 40 32S64 8 72 32',
    'M61 11Q45 29 30 22C8 13 1 45 23 51C45 57 51 26 31 28Q20 28 22 38T35 39M47 31Q59 30 69 37L61 11',
    // 29–32   Cello waist / mallets / bars / held string
    'M36 11C20 5 21 21 28 27C32 34 12 37 21 50Q32 61 48 49C55 39 41 33 43 26Q56 9 41 11M37 6L33 46M50 36 66 13',
    'M14 26H66M18 35V44M29 35V51M40 35V55M51 35V51M62 35V44M26 8 42 19M54 8 48 13',
    'M13 18H19V49H13ZM29 14H35V44H29ZM45 11H51V39H45ZM61 8H67V34H61Z',
    'M9 32H71M17 23Q40 3 63 23M17 41Q40 61 63 41'
  ]
};
