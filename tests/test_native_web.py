import importlib.util
import json
from pathlib import Path
import re
import subprocess
import numpy as np
import pandas as pd
import pytest
from risk import analyze
from research_workspace import load_workspace
from reporting import native

ROOT = Path(__file__).resolve().parents[1]


def node(code, payload=None):
    process = subprocess.run(["node","--input-type=module","-e",code],input=json.dumps(payload) if payload is not None else "",
                             text=True,cwd=ROOT,capture_output=True,timeout=60)
    assert process.returncode == 0, process.stderr
    return json.loads(process.stdout)


@pytest.mark.parametrize("policy",["Buy and hold","Daily","Monthly"])
@pytest.mark.parametrize("fee",[0,100])
@pytest.mark.parametrize("ppy",[252,365])
def test_native_engine_matches_independent_python_reference(policy,fee,ppy):
    dates = pd.bdate_range("2024-01-23",periods=65) if ppy==252 else pd.date_range("2024-01-23",periods=65)
    rng = np.random.default_rng(123)
    values = 100*np.vstack([np.ones(3),np.cumprod(1+rng.normal(0,.02,(64,3)),axis=0)])
    prices = pd.DataFrame(values,index=dates,columns=["A","B","C"])
    expected = analyze(prices,[.6,.3,.1],risk_free=.1,confidence=.9,rebalance=policy,fee_bps=fee,periods_per_year=ppy)
    payload = {"data":{"columns":list(prices),"dates":[str(d.date()) for d in dates],"values":values.tolist()},
               "weights":[.6,.3,.1],"settings":{"policy":policy,"fee":fee,"ppy":ppy,"rf":.1,"confidence":.9}}
    actual = node("""import {analyze} from './web/engine.mjs';
let text='';for await(const chunk of process.stdin)text+=chunk;
const obj=JSON.parse(text);console.log(JSON.stringify(analyze(obj.data,obj.weights,obj.settings)));""",payload)
    for key,value in expected.metrics.items():
        assert actual["metrics"][key] == pytest.approx(value,abs=1e-10)
    np.testing.assert_allclose(actual["path"]["wealth"],np.r_[1,expected.path.wealth],rtol=1e-10,atol=1e-12)
    np.testing.assert_allclose(actual["path"]["weights"],expected.path.weights,rtol=1e-10,atol=1e-12)
    # Nominal daily impacts include trading cost and reconcile exactly to wealth differences.
    np.testing.assert_allclose(np.sum(actual["path"]["impacts"],axis=1),np.r_[0,np.diff(actual["path"]["wealth"])],atol=1e-12)


def test_native_workspace_round_trips_through_strict_python_loader():
    from data import demo_prices
    prices = demo_prices().iloc[:70]
    payload={"data":{"columns":list(prices),"dates":[str(d.date()) for d in prices.index],"values":prices.to_numpy().tolist()},
             "weights":[.4,.2,.3,.1],"settings":{"policy":"Monthly","fee":10,"ppy":252,"rf":.04,"confidence":.95},
             "capital":12345,"currency":"USD","source":"Synthetic demo","name":"A saved native study","start":str(prices.index[0].date()),"end":str(prices.index[-1].date())}
    saved = node("""import {workspace,restoreWorkspace} from './web/workspaces.mjs';
let text='';for await(const chunk of process.stdin)text+=chunk;const s=JSON.parse(text);
const w=workspace(s,'Notes with <script>literal text</script>');restoreWorkspace(JSON.stringify(w));console.log(JSON.stringify(w));""",payload)
    restored = load_workspace(json.dumps(saved).encode())
    assert restored["value"] == 12345
    assert restored["settings"]["cost_bps_per_dollar_traded"] == 10
    assert restored["notes"] == "Notes with <script>literal text</script>"


def test_native_javascript_modules_compile():
    for source in [*ROOT.joinpath("web").glob("*.mjs"),*ROOT.joinpath("api").glob("*.mjs")]:
        result = subprocess.run(["node","--check",str(source)],capture_output=True,text=True,timeout=30)
        assert result.returncode == 0, result.stderr


def test_native_zip_is_readable_and_crc_valid():
    import base64
    import io
    import zipfile
    payload = node("""import {zip} from './web/archive.mjs';
const b=zip({'notes.txt':'A note with unicode: café','settings.json':'{"value":123}'});
console.log(JSON.stringify(Buffer.from(await b.arrayBuffer()).toString('base64')));""")
    with zipfile.ZipFile(io.BytesIO(base64.b64decode(payload))) as archive:
        assert archive.testzip() is None
        assert archive.read("notes.txt").decode() == "A note with unicode: café"
        assert json.loads(archive.read("settings.json")) == {"value":123}


def test_wording_matches_whether_accounts_are_on(tmp_path,monkeypatch):
    spec = importlib.util.spec_from_file_location("web_build",ROOT / "web/build.py")
    build = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(build)
    monkeypatch.setattr(build,"OUT",tmp_path / "dist")
    monkeypatch.delenv("VERCEL_ENV",raising=False)
    pages = {}
    # Only the exact word counts, as on the server.
    for value in ("TRUE","true"):
        monkeypatch.setenv("ACCOUNTS_ON",value)
        build.build()
        pages[value] = (tmp_path / "dist/index.html").read_text()
        assert not re.search(r"<!--/?(open|accounts)-->",pages[value])
        assert pages[value].count('name="description"') == 1
        assert (tmp_path / "dist/privacy/index.html").exists() == (value == "true")
    for phrase in ("no account","stays in","/classic/","Refreshing clears"):
        assert phrase in pages["TRUE"] and phrase not in pages["true"], phrase
    assert "/privacy/" in pages["true"] and "/privacy/" not in pages["TRUE"]
    assert 'href="#/sign-in"' in pages["true"] and 'href="#/sign-in"' not in pages["TRUE"]
    # A real launch refuses to publish an unfinished privacy policy.
    if re.search(r"TO FILL|<!--draft-->",(ROOT / "web/privacy.html").read_text()):
        monkeypatch.setenv("VERCEL_ENV","production")
        with pytest.raises(SystemExit,match="still a draft"):
            build.build()
