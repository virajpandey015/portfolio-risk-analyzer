"""Build native static pages and a separately requested Python compatibility view."""
from pathlib import Path
import csv
import gzip
import hashlib
import json
import shutil
import tomllib
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "dist"
WEB = ROOT / "web"


def build():
    if OUT.exists():
        shutil.rmtree(OUT)
    assets = OUT / "assets"
    assets.mkdir(parents=True)
    files = sorted([*WEB.glob("*.mjs"), *WEB.glob("*.css")])
    # One content-derived revision for related modules prevents mixed-version imports.
    revision = hashlib.sha256(b"".join(p.read_bytes() for p in files) + (ROOT / "examples/synthetic_prices.csv").read_bytes()).hexdigest()[:12]
    names = {p.name:p.stem+"."+revision+p.suffix for p in files}
    with (ROOT / "examples/synthetic_prices.csv").open(newline="") as stream:
        rows = list(csv.reader(stream))
    demo = {"columns":rows[0][1:], "dates":[r[0] for r in rows[1:]], "values":[[float(v) for v in r[1:]] for r in rows[1:]]}
    names["demo.json"] = "demo."+revision+".json"
    (assets / names["demo.json"]).write_text(json.dumps(demo,separators=(",",":")))
    image = Image.open(ROOT / "static/art/after-hours-study.png").convert("RGB")
    for name,width,quality in [("room",1600,72),("room-small",800,67)]:
        resized = image.copy()
        resized.thumbnail((width,10000),Image.Resampling.LANCZOS)
        temporary = assets / (name+".webp")
        resized.save(temporary,"WEBP",quality=quality,method=6)
        digest = hashlib.sha256(temporary.read_bytes()).hexdigest()[:12]
        names[name+".webp"] = name+"."+digest+".webp"
        temporary.rename(assets/names[name+".webp"])
    def rewrite(text):
        for old,new in names.items():
            text = text.replace(old,new)
        return text
    for source in files:
        (assets/names[source.name]).write_text(rewrite(source.read_text()))
    (OUT / "index.html").write_text(rewrite((WEB / "index.html").read_text()))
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
        len(gzip.compress((OUT/"index.html").read_bytes())),"desktop_art_bytes":manifest["assets"]["room.webp"]["bytes"],
        "mobile_art_bytes":manifest["assets"]["room-small.webp"]["bytes"]}))

if __name__ == "__main__":
    build()
