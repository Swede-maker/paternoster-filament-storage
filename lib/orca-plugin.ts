/**
 * Builds the single-file Orca Slicer plugin (`pax_filament.py`) with this PAX
 * install's LAN address and access key filled in. Generated in the browser so
 * the key is never served from a URL another device could fetch.
 *
 * The plugin follows Orca's Python plugin API: a script capability that opens
 * a docked HTML panel, reads the selected printer + filament slots through the
 * read-only `orca.host` presets API, and talks to PAX over HTTP on a worker
 * thread. It never edits Orca presets.
 */

export const ORCA_PLUGIN_FILENAME = "pax_filament.py"
export const ORCA_PLUGIN_VERSION = "1.1.0"

export function buildOrcaPlugin(baseUrl: string, token: string): string {
  const url = baseUrl.trim().replace(/\/+$/, "")
  return PLUGIN_SOURCE.replace("__PAX_URL__", () => JSON.stringify(url))
    .replace("__PAX_TOKEN__", () => JSON.stringify(token))
    .replace("__PAX_VERSION__", () => ORCA_PLUGIN_VERSION)
}

const PLUGIN_SOURCE = String.raw`# /// script
# requires-python = ">=3.12"
# dependencies = []
#
# [tool.orcaslicer.plugin]
# name = "PAX Filament"
# description = "Shows what is loaded in PAX Storage System and matches slot colors to your filament inventory."
# author = "PAX Storage System"
# version = "__PAX_VERSION__"
# ///
import json
import threading
import urllib.error
import urllib.parse
import urllib.request

import orca

PAX_URL = __PAX_URL__
PAX_TOKEN = __PAX_TOKEN__


def _call(method, path, body=None):
    data = json.dumps(body).encode("utf-8") if body is not None else None
    req = urllib.request.Request(
        PAX_URL + path,
        data=data,
        method=method,
        headers={
            "x-pax-token": PAX_TOKEN,
            "Content-Type": "application/json",
            "Accept": "application/json",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=6) as res:
            return json.loads(res.read().decode("utf-8") or "{}")
    except urllib.error.HTTPError as err:
        message = None
        try:
            message = json.loads(err.read().decode("utf-8")).get("error")
        except Exception:
            pass
        return {"ok": False, "error": message or ("PAX answered with error %d." % err.code)}
    except Exception:
        return {
            "ok": False,
            "error": "Can't reach PAX at " + PAX_URL + ". PAX only answers on your home network.",
        }


def _first(value):
    if value is None:
        return ""
    if isinstance(value, (list, tuple)):
        return str(value[0]) if value else ""
    text = str(value)
    for sep in (";", ","):
        if sep in text:
            return text.split(sep)[0].strip()
    return text.strip()


def _as_list(value):
    if value is None:
        return []
    if isinstance(value, (list, tuple)):
        return [str(v) for v in value]
    text = str(value)
    for sep in (";", ","):
        if sep in text:
            return [p.strip() for p in text.split(sep) if p.strip()]
    return [text.strip()] if text.strip() else []


def _read_orca():
    """Snapshot of the selected printer and its filament slots (UI thread only)."""
    bundle = orca.host.preset_bundle()
    printer = bundle.current_printer_preset()
    printer_name = printer.label(True) if printer is not None else ""
    names = list(bundle.current_filament_preset_names())
    presets = list(bundle.current_filament_presets())
    colours = []
    try:
        colours = _as_list(bundle.full_config_value("filament_colour"))
    except Exception:
        colours = []
    slots = []
    for i, name in enumerate(names):
        preset = presets[i] if i < len(presets) else None
        material = brand = colour = ""
        if preset is not None:
            material = _first(preset.config_value("filament_type"))
            brand = _first(preset.config_value("filament_vendor"))
            colour = _first(preset.config_value("filament_colour"))
        if i < len(colours) and colours[i]:
            colour = colours[i]
        slots.append({"index": i, "preset": name, "material": material, "brand": brand, "color": colour})
    return printer_name, slots


PAGE = r"""<!doctype html>
<html><head><meta charset="utf-8"><style>
body{font-family:var(--orca-font);background:var(--orca-bg);color:var(--orca-fg);margin:0;padding:12px;font-size:13px}
h2{font-size:14px;margin:0 0 2px}
.muted{color:var(--orca-muted)}
.tabs{display:flex;gap:6px;margin:10px 0}
.tabs button{flex:1}
button{cursor:pointer;padding:6px 10px;border:1px solid var(--orca-border);border-radius:6px;background:transparent;color:var(--orca-fg)}
button.on,button.primary{background:var(--orca-accent);color:var(--orca-accent-fg);border-color:var(--orca-accent)}
button:disabled{opacity:.5;cursor:default}
.slot{border:1px solid var(--orca-border);border-radius:8px;padding:8px;margin-bottom:8px}
.row{display:flex;align-items:center;gap:8px}
.sw{width:18px;height:18px;border-radius:50%;border:1px solid var(--orca-border);flex:none}
.grow{flex:1;min-width:0}
.cand{display:flex;align-items:center;gap:8px;padding:6px 0;border-top:1px solid var(--orca-border)}
.cand:first-of-type{border-top:0}
.pct{font-weight:600;min-width:38px;text-align:right}
.warn{color:#d97706;margin-top:4px}
.err{color:#dc2626;margin:8px 0}
.small{font-size:11px}
input,select{width:100%;box-sizing:border-box;padding:6px 8px;border:1px solid var(--orca-border);border-radius:6px;background:transparent;color:var(--orca-fg);font:inherit}
select option{background:var(--orca-bg);color:var(--orca-fg)}
.filters{display:none;flex-direction:column;gap:6px;margin-bottom:8px}
.group{margin:10px 0 4px;font-weight:600}
.item{display:flex;align-items:center;gap:8px;padding:6px 0;border-top:1px solid var(--orca-border)}
.bar{height:4px;border-radius:2px;background:var(--orca-border);margin-top:3px}
.bar i{display:block;height:100%;border-radius:2px;background:var(--orca-accent)}
</style></head><body>
<h2>PAX Filament</h2>
<div class="muted small" id="who">Connecting...</div>
<div class="tabs"><button id="t-loaded" class="on">Loaded</button><button id="t-match">Match colors</button><button id="t-all">All filament</button></div>
<div class="filters" id="filters"><input id="q" type="search" placeholder="Search color, brand, material, place..."><select id="mat"></select></div>
<div id="out" class="muted">Loading...</div>
<div id="actions" style="margin-top:8px;display:flex;gap:6px"></div>
<script>
var tab = "loaded", last = null, chosen = {};
var all = [], allowPickAll = false, selected = {};
function esc(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];});}
function hex(c){c=String(c||"");if(/^#[0-9a-f]{8}$/i.test(c))c=c.slice(0,7);return /^#[0-9a-f]{3,6}$/i.test(c)?c:"transparent";}
function sw(c){return '<span class="sw" style="background:'+hex(c)+'"></span>';}
function setTab(t){tab=t;["loaded","match","all"].forEach(function(k){document.getElementById("t-"+k).className=t===k?"on":"";});document.getElementById("filters").style.display=t==="all"?"flex":"none";refresh();}
function refresh(){document.getElementById("out").innerHTML='<span class="muted">Loading...</span>';document.getElementById("actions").innerHTML="";orca.postMessage({type:tab});}
document.getElementById("t-loaded").onclick=function(){setTab("loaded");};
document.getElementById("t-match").onclick=function(){setTab("match");};
document.getElementById("t-all").onclick=function(){setTab("all");};
document.getElementById("q").oninput=function(){drawAll();};
document.getElementById("mat").onchange=function(){drawAll();};
function head(m){var w=document.getElementById("who");if(m.pax&&m.pax.printer){w.textContent="Orca: "+(m.orcaPrinter||"-")+"  ->  PAX: "+m.pax.printer.name;}else{w.textContent="Orca: "+(m.orcaPrinter||"-");}}
function renderError(m){document.getElementById("out").innerHTML='<div class="err">'+esc(m.pax&&m.pax.error||m.error||"Something went wrong.")+'</div>';var a=document.getElementById("actions");a.innerHTML='<button id="retry">Try again</button>';document.getElementById("retry").onclick=refresh;}
function renderLoaded(m){
  var p=m.pax; if(!p.printer){var names=(p.printers||[]).map(function(x){return esc(x.name);}).join(", ");document.getElementById("out").innerHTML='<div class="warn">'+esc(p.message)+'</div>'+(names?'<div class="muted small" style="margin-top:6px">PAX printers: '+names+'</div>':"");return;}
  var html="";
  p.slots.forEach(function(s){var o=(m.orca||[])[s.index];html+='<div class="slot"><div class="row"><b>'+esc(s.label)+'</b><span class="grow"></span>'+(o?'<span class="muted small">Orca: '+esc(o.material||o.preset)+'</span>':"")+'</div>';
    if(s.spool){html+='<div class="row" style="margin-top:6px">'+sw(s.spool.color)+'<div class="grow"><div>'+esc(s.spool.colorName||s.spool.color)+' &middot; '+esc(s.spool.material)+'</div><div class="muted small">'+esc(s.spool.brand)+'</div></div><div class="pct">'+s.spool.gramsRemaining+' g</div></div>';}
    else{html+='<div class="muted" style="margin-top:6px">Empty in PAX</div>';}
    html+='</div>';});
  document.getElementById("out").innerHTML=html||'<div class="muted">No slots.</div>';
  var a=document.getElementById("actions");a.innerHTML='<button id="re">Refresh</button>';document.getElementById("re").onclick=refresh;
}
function renderMatch(m){
  var p=m.pax; chosen={}; var html="";
  if(!p.printer){html+='<div class="warn small" style="margin-bottom:8px">This Orca printer isn\'t linked to a PAX printer, so loaded spools are not included.</div>';}
  p.slots.forEach(function(s){
    html+='<div class="slot"><div class="row">'+sw(s.wanted.color)+'<b class="grow">'+esc(s.label)+' &middot; '+esc(s.wanted.material||"Any material")+'</b>'+(s.wanted.grams?'<span class="muted small">'+s.wanted.grams+' g needed</span>':"")+'</div>';
    s.candidates.forEach(function(c,i){
      var id="c"+s.index+"_"+i; var pick=c.where==="storage"&&p.allowPick;
      html+='<label class="cand" for="'+id+'">'+(pick?'<input type="radio" name="s'+s.index+'" id="'+id+'" value="'+esc(c.spoolId)+'" data-slot="'+s.index+'" data-label="'+esc(s.label)+'"'+(i===0?" checked":"")+'>':"")+sw(c.color)+'<div class="grow"><div>'+esc(c.colorName||c.color)+' &middot; '+esc(c.material)+(c.materialMatch==="family"?' <span class="muted small">(similar material)</span>':"")+'</div><div class="muted small">'+esc(c.location)+' &middot; '+c.gramsRemaining+' g'+(c.enough===false?' &middot; not enough':"")+'</div></div><div class="pct" title="'+esc(c.closeness)+'">'+c.matchPct+'%</div></label>';
      if(pick&&i===0){chosen[s.index]={spoolId:c.spoolId,note:"Orca "+s.label};}
    });
    if(s.warning){html+='<div class="warn small">'+esc(s.warning)+'</div>';}
    html+='</div>';});
  var out=document.getElementById("out"); out.innerHTML=html||'<div class="muted">No filament slots in Orca.</div>';
  out.querySelectorAll("input[type=radio]").forEach(function(r){r.onchange=function(){chosen[r.dataset.slot]={spoolId:r.value,note:"Orca "+r.dataset.label};};});
  var a=document.getElementById("actions"); a.innerHTML='<button id="re">Refresh</button>'+(p.allowPick?'<button class="primary" id="pick">Pick these spools</button>':'<span class="muted small" style="align-self:center">Carousel picks are off in PAX.</span>');
  document.getElementById("re").onclick=refresh;
  var b=document.getElementById("pick"); if(b){b.disabled=Object.keys(chosen).length===0;b.onclick=function(){var picks=Object.keys(chosen).map(function(k){return chosen[k];});b.disabled=true;b.textContent="Sending...";orca.postMessage({type:"pick",picks:picks});};}
}
function renderAll(m){
  all=m.pax.spools||[]; allowPickAll=!!m.pax.allowPick;
  var keep={}; all.forEach(function(s){if(selected[s.spoolId])keep[s.spoolId]=true;}); selected=keep;
  var counts={}; all.forEach(function(s){var k=s.material||"Other";counts[k]=(counts[k]||0)+1;});
  var sel=document.getElementById("mat"), was=sel.value;
  var opts='<option value="">All materials ('+all.length+')</option>';
  Object.keys(counts).sort().forEach(function(k){opts+='<option value="'+esc(k)+'">'+esc(k)+' ('+counts[k]+')</option>';});
  sel.innerHTML=opts; if(was&&counts[was])sel.value=was;
  drawAll();
}
function drawAll(){
  var words=document.getElementById("q").value.toLowerCase().split(" ").filter(function(w){return w;});
  var mat=document.getElementById("mat").value;
  var list=all.filter(function(s){
    if(mat&&(s.material||"Other")!==mat)return false;
    var text=[s.colorName,s.color,s.material,s.brand,s.location].join(" ").toLowerCase();
    return words.every(function(w){return text.indexOf(w)>=0;});
  });
  var groups={}; list.forEach(function(s){var k=s.material||"Other";(groups[k]=groups[k]||[]).push(s);});
  var grams=list.reduce(function(t,s){return t+(s.gramsRemaining||0);},0);
  var html='<div class="muted small">'+list.length+' spool'+(list.length===1?"":"s")+' &middot; '+(grams>=1000?(grams/1000).toFixed(1)+" kg":grams+" g")+'</div>';
  Object.keys(groups).sort().forEach(function(k){
    var g=groups[k].sort(function(a,b){return String(a.colorName||"").localeCompare(String(b.colorName||""));});
    html+='<div class="group">'+esc(k)+' <span class="muted small">'+g.length+'</span></div>';
    g.forEach(function(s){
      var pick=allowPickAll&&s.where==="storage";
      var full=s.capacity&&s.capacity>0?Math.max(0,Math.min(100,Math.round(100*s.gramsRemaining/s.capacity))):null;
      html+='<label class="item">'+(pick?'<input type="checkbox" data-id="'+esc(s.spoolId)+'"'+(selected[s.spoolId]?" checked":"")+' style="width:auto">':"")+sw(s.color)+'<div class="grow"><div>'+esc(s.colorName||s.color)+(s.brand?' <span class="muted small">&middot; '+esc(s.brand)+'</span>':"")+'</div><div class="muted small">'+esc(s.location)+'</div>'+(full===null?"":'<div class="bar"><i style="width:'+full+'%"></i></div>')+'</div><div class="pct">'+s.gramsRemaining+' g</div></label>';
    });
  });
  if(!all.length)html='<div class="muted">No filament in PAX yet.</div>';
  else if(!list.length)html+='<div class="muted" style="margin-top:8px">Nothing matches.</div>';
  var out=document.getElementById("out"); out.innerHTML=html;
  out.querySelectorAll("input[type=checkbox]").forEach(function(c){c.onchange=function(){if(c.checked)selected[c.dataset.id]=true;else delete selected[c.dataset.id];drawActions();};});
  drawActions();
}
function drawActions(){
  var a=document.getElementById("actions"), n=Object.keys(selected).length;
  a.innerHTML='<button id="re">Refresh</button>'+(allowPickAll?'<button class="primary" id="pickall"'+(n?"":" disabled")+'>Pick '+(n?n+" ":"")+'selected</button>':'<span class="muted small" style="align-self:center">Carousel picks are off in PAX.</span>');
  document.getElementById("re").onclick=refresh;
  var b=document.getElementById("pickall"); if(b){b.onclick=function(){var picks=Object.keys(selected).slice(0,16).map(function(id){return {spoolId:id,note:"From Orca"};});b.disabled=true;b.textContent="Sending...";selected={};orca.postMessage({type:"pick",picks:picks});};}
}
function renderPick(m){var a=document.getElementById("actions"); var r=m.pax; if(!r.ok){renderError(m);return;}
  var msg=r.queued+" spool"+(r.queued===1?"":"s")+" sent to PAX. Confirm the moves on the PAX screen.";
  if(r.skipped&&r.skipped.length){msg+=" "+r.skipped.length+" skipped: "+r.skipped.map(function(s){return s.reason;}).join(" ");}
  a.innerHTML='<div class="muted grow">'+esc(msg)+'</div><button id="re">Refresh</button>';document.getElementById("re").onclick=refresh;}
orca.onMessage(function(m){
  if(!m)return; head(m);
  if(m.error||(m.pax&&m.pax.ok===false)){renderError(m);return;}
  if(m.type==="loaded")renderLoaded(m); else if(m.type==="match")renderMatch(m); else if(m.type==="all")renderAll(m); else if(m.type==="pick")renderPick(m);
});
refresh();
</script></body></html>"""


class PaxFilamentPanel(orca.script.ScriptPluginCapabilityBase):
    def get_name(self):
        return "PAX Filament"

    def execute(self):
        panel = getattr(self, "_panel", None)
        if panel is not None and panel.is_open():
            panel.show()
            return orca.ExecutionResult.success()
        self._panel = orca.host.ui.create_dock_panel(
            html=PAGE,
            title="PAX Filament",
            width=340,
            height=560,
            on_message=self.on_message,
            on_close=self.on_close,
            dock="right",
        )
        return orca.ExecutionResult.success()

    def on_close(self):
        self._panel = None

    def _post(self, payload):
        panel = getattr(self, "_panel", None)
        if panel is not None and panel.is_open():
            panel.post(payload)

    def on_message(self, msg):
        kind = (msg or {}).get("type")
        try:
            printer_name, slots = _read_orca()
        except Exception as err:
            self._post({"type": kind, "error": "Couldn't read Orca's presets: %s" % err})
            return

        def work():
            if kind == "loaded":
                res = _call("GET", "/api/orca/loaded?printer=" + urllib.parse.quote(printer_name))
            elif kind == "all":
                res = _call("GET", "/api/orca/inventory?printer=" + urllib.parse.quote(printer_name))
            elif kind == "match":
                res = _call("POST", "/api/orca/match", {"printer": printer_name, "slots": slots})
            elif kind == "pick":
                res = _call("POST", "/api/orca/pick", {"printer": printer_name, "picks": msg.get("picks") or []})
            else:
                return
            self._post({"type": kind, "orcaPrinter": printer_name, "orca": slots, "pax": res})

        threading.Thread(target=work, daemon=True).start()


@orca.plugin
class PaxFilamentPlugin(orca.base):
    def register_capabilities(self):
        try:
            orca.request_permissions(network_http=[PAX_URL])
        except Exception:
            pass  # Older builds ask on first use instead.
        orca.register_capability(PaxFilamentPanel)
`
