"""Package the shared notebook for the Vercel browser runtime."""
from pathlib import Path
import json
import shutil
import tomllib

root = Path(__file__).resolve().parents[1]
output = root / "dist"
sources = output / "notebook"
sources.mkdir(parents=True, exist_ok=True)
modules = sorted(root.glob("*.py"))
for module in modules:
    shutil.copy2(module, sources)
shutil.copytree(root / "static", output / "app/static", dirs_exist_ok=True)
shutil.copy2(root / "web/index.html", output)
config = tomllib.loads((root / ".streamlit/config.toml").read_text())
settings = {f"{section}.{name}": value for section, group in config.items() for name, value in group.items()}
(output / "notebook.json").write_text(json.dumps({
    "modules": [module.name for module in modules],
    "config": settings,
}))
