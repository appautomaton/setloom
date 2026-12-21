"""The actual local room should start paused and preserve the clock across solos."""

from parts import ROOT
from pathlib import Path
import tempfile, subprocess, json, html, re

check = """<script>
window.addEventListener('load',async()=>{
 const wait=ms=>new Promise(done=>setTimeout(done,ms));
 const {matrix,transport}=window.SetloomRoom;
 let report={};
 try{
   await wait(150);
   report.autoplay=!!window.attempted||transport.state().wanted;
   report.width=[innerWidth,document.documentElement.scrollWidth];
   const art=document.getElementById('artwork');
   await art.decode();
   report.cover=[art.naturalWidth, art.naturalHeight, art.getBoundingClientRect().width,art.closest('a').getAttribute('href')];
   report.parts=document.querySelectorAll('#stems-console .stem-select').length;
   report.cues=document.querySelectorAll('.passage-tab').length;
   transport.seek(199.68);await wait(200);
   report.start=transport.state().position;
   report.lanes=[];
   for(let id of ['Upright','Vowel','Clarinet','Fundamental','Friction','Answer','Slipstream','High sweep','Low sweep','Dark brass','Ninth','Early walls','Orbit echo','Upper air','Basilica']){
      const target=[...document.querySelectorAll('#stems-console .stem-select')].find(n=>n.querySelector('.stem-title').textContent===id);
      if(target){target.click();await wait(200);report.lanes.push([matrix.solo,transport.state().position]);}
   }
   document.getElementById('full-mix-btn').click();
   await wait(200);
   report.back=[matrix.solo,transport.state().position];
   report.media=document.querySelector('audio').error?.message;

 }catch(e){report.err=e.message}
 document.body.innerHTML='<pre id="result"></pre>';document.querySelector('#result').textContent=JSON.stringify(report);
});
</script>"""
for w, h in [(1440, 900), (390, 844)]:
    with (
        tempfile.TemporaryDirectory(dir=ROOT / "cache") as user,
        tempfile.NamedTemporaryFile(mode="w", suffix=".html", dir=ROOT) as f,
    ):
        f.write(
            (ROOT / "index.html")
            .read_text()
            .replace(
                "<head>",
                "<head><script>HTMLMediaElement.prototype.play=function(){window.attempted=true;return Promise.resolve()}</script>",
                1,
            )
            .replace("</body>", check + "</body>")
        )
        f.flush()
        q = subprocess.run(
            [
                "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
                "--headless=new",
                "--mute-audio",
                "--no-first-run",
                "--disable-extensions",
                "--disable-sync",
                "--disable-gpu",
                "--disable-background-networking",
                "--user-data-dir=" + user,
                f"--window-size={w},{h}",
                "--virtual-time-budget=9000",
                "--dump-dom",
                Path(f.name).as_uri(),
            ],
            capture_output=True,
            text=True,
            timeout=70,
        )
        obj = re.search(r'<pre id="result">(.*?)</pre>', q.stdout)
        assert obj, q.stderr[-200:]
        a = json.loads(html.unescape(obj[1]))
        print(a, flush=True)
        assert (
            not a.get("err")
            and not a["autoplay"]
            and a["width"][0] >= a["width"][1]
            and a["cover"][:2] == [512,512] and a["cover"][2] > 0
            and a["cover"][3] == "artwork/eurydice-cover.png"
            and (ROOT / a["cover"][3]).is_file()
            and a["parts"] == 46
            and a["cues"] == 15
            and abs(a["start"] - 199.68) < 0.04
        )
        assert len(a["lanes"]) == 15 and all(abs(v[1] - 199.68) < 0.05 for v in a["lanes"])

        assert not a.get("media") and not a["back"][0] and abs(a["back"][1] - 199.68) < 0.05
