"""Build native static pages and a separately requested Python compatibility view."""
from pathlib import Path
import csv
import gzip
import hashlib
import json
import os
import re
import shutil
import tomllib
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "dist"
WEB = ROOT / "web"


def candles(prices,width=18):
    """Decorative candlestick tile from the demo's first series: ~3-day candles, mirrored so the strip loops seamlessly."""
    count = 80
    groups = [prices[i*len(prices)//count:(i+1)*len(prices)//count+1] for i in range(count)]
    groups += [g[::-1] for g in reversed(groups)]
    low,high = min(prices),max(prices)
    y = lambda v: 880-(v-low)/(high-low)*480
    out = []
    for i,g in enumerate(groups):
        x,o,c = i*width+width/2,g[0],g[-1]
        colour = "#3FB68B" if c >= o else "#F07A5A"
        top,bottom = sorted([y(o),y(c)])
        out.append(f'<line x1="{x:.0f}" y1="{y(max(g)):.1f}" x2="{x:.0f}" y2="{y(min(g)):.1f}" stroke="{colour}"/>'
                   f'<rect x="{x-4:.0f}" y="{top:.1f}" width="8" height="{max(bottom-top,1):.1f}" fill="{colour}"/>'
                   f'<rect x="{x-4:.0f}" y="{1000-abs(c/o-1)*2400:.1f}" width="8" height="{abs(c/o-1)*2400:.1f}" fill="{colour}" opacity=".35"/>')
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {len(groups)*width} 1000" preserveAspectRatio="none">'
            + "".join(out) + '</svg>')


def edition(html,accounts):
    """index.html holds both wordings: <!--accounts-->…<!--/accounts--> and <!--open-->…<!--/open-->. Keep one."""
    dropped = "open" if accounts else "accounts"
    html = re.sub(rf"<!--{dropped}-->.*?<!--/{dropped}-->","",html,flags=re.S)
    return re.sub(r"<!--/?(?:open|accounts)-->","",html)


def build():
    # The same exact word that turns accounts on for the server (api/_session.mjs), so the wording always matches.
    accounts = os.environ.get("ACCOUNTS_ON") == "true"
    privacy = (WEB / "privacy.html").read_text()
    # A launch must never go out with an unreviewed policy.
    if accounts and os.environ.get("VERCEL_ENV") == "production" and re.search(r"TO FILL|<!--draft-->",privacy):
        raise SystemExit("Accounts are on, but web/privacy.html is still a draft. Finish it, or unset ACCOUNTS_ON.")
    if OUT.exists():
        shutil.rmtree(OUT)
    assets = OUT / "assets"
    assets.mkdir(parents=True)
    files = sorted([*WEB.glob("*.mjs"), *WEB.glob("*.css")])
    # One content-derived revision for related modules prevents mixed-version imports.
    revision_inputs = [*files, WEB / "index.html", Path(__file__), *sorted((WEB / "fonts").glob("*.woff2")), ROOT / "examples/synthetic_prices.csv"]
    revision = hashlib.sha256(b"".join(p.read_bytes() for p in revision_inputs)).hexdigest()[:12]
    names = {p.name:p.stem+"."+revision+p.suffix for p in files}
    with (ROOT / "examples/synthetic_prices.csv").open(newline="") as stream:
        rows = list(csv.reader(stream))
    demo = {"columns":rows[0][1:], "dates":[r[0] for r in rows[1:]], "values":[[float(v) for v in r[1:]] for r in rows[1:]]}
    names["demo.json"] = "demo."+revision+".json"
    (assets / names["demo.json"]).write_text(json.dumps(demo,separators=(",",":")))
    image = Image.open(ROOT / "static/art/after-hours-study.png").convert("RGB")
    for name,width,quality in [("room",1600,72)]:
        resized = image.copy()
        resized.thumbnail((width,10000),Image.Resampling.LANCZOS)
        temporary = assets / (name+".webp")
        resized.save(temporary,"WEBP",quality=quality,method=6)
        digest = hashlib.sha256(temporary.read_bytes()).hexdigest()[:12]
        names[name+".webp"] = name+"."+digest+".webp"
        temporary.rename(assets/names[name+".webp"])
    # Self-hosted homepage fonts and the backdrop candles, content-hashed like the images.
    binaries = {p.name:p.read_bytes() for p in sorted((WEB/"fonts").glob("*.woff2"))}
    binaries["candles.svg"] = candles([row[0] for row in demo["values"]]).encode()
    for name,body in binaries.items():
        stem,suffix = name.rsplit(".",1)
        names[name] = stem+"."+hashlib.sha256(body).hexdigest()[:12]+"."+suffix
        (assets/names[name]).write_bytes(body)
    def rewrite(text):
        for old,new in names.items():
            text = text.replace(old,new)
        return text
    for source in files:
        (assets/names[source.name]).write_text(rewrite(source.read_text()))
    (OUT / "index.html").write_text(rewrite(edition((WEB / "index.html").read_text(),accounts)))
    if accounts:
        (OUT / "privacy").mkdir()
        (OUT / "privacy/index.html").write_text(rewrite(privacy))
    # The full original notebook remains opt-in, off the native loading path.
    (OUT / "classic").mkdir()
    (OUT / "classic/index.html").write_text((WEB / "classic.html").read_text())
    notebooks = OUT / "notebook"
    notebooks.mkdir()
    modules = sorted(ROOT.glob("*.py"))
    for module in modules:
        shutil.copy2(module,notebooks/module.name)
    shutil.copy2(WEB / "classic-data.py",notebooks/"data.py")
    shutil.copytree(ROOT/"static",OUT/"app/static")
    config = tomllib.loads((ROOT/".streamlit/config.toml").read_text())
    (OUT/"notebook.json").write_text(json.dumps({"modules":[p.name for p in modules],
        "config":{f"{section}.{key}":value for section,group in config.items() for key,value in group.items()}}))
    manifest = {"revision":revision,"assets":{name:{"file":filename,"bytes":(assets/filename).stat().st_size,
        "gzip_bytes":len(gzip.compress((assets/filename).read_bytes()))} for name,filename in names.items()}}
    (OUT/"performance-manifest.json").write_text(json.dumps(manifest,indent=2))
    print(json.dumps({"revision":revision,"native_home_gzip_bytes":sum(manifest["assets"][n]["gzip_bytes"] for n in ("site.css","shell.mjs"))+
        len(gzip.compress((OUT/"index.html").read_bytes())),"desktop_art_bytes":manifest["assets"]["room.webp"]["bytes"]}))

if __name__ == "__main__":
    build()
