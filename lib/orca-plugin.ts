/**
 * Builds the single-file Orca Slicer plugin (`pax_filament.py`) with this PAX
 * install's LAN address and access key filled in. Generated in the browser for
 * the first download; the installed plugin updates itself from
 * /api/orca/plugin, which only answers callers that already have the key.
 *
 * The plugin follows Orca's Python plugin API: a script capability that opens
 * a docked HTML panel, reads the selected printer + filament slots through the
 * read-only `orca.host` presets API, and talks to PAX over HTTP on a worker
 * thread. It never edits Orca presets.
 */

export const ORCA_PLUGIN_FILENAME = "pax_filament.py"
export const ORCA_PLUGIN_VERSION = "1.3.0"

export function buildOrcaPlugin(baseUrl: string, token: string): string {
  const url = baseUrl.trim().replace(/\/+$/, "")
  return PLUGIN_SOURCE.replace("__PAX_URL__", () => JSON.stringify(url))
    .replace("__PAX_TOKEN__", () => JSON.stringify(token))
    .replaceAll("__PAX_VERSION__", () => ORCA_PLUGIN_VERSION)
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
import os
import threading
import urllib.error
import urllib.parse
import urllib.request

import orca

PAX_URL = __PAX_URL__
PAX_TOKEN = __PAX_TOKEN__
PLUGIN_VERSION = "__PAX_VERSION__"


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


def _plugin_file():
    """Where this plugin is installed, so the Update button can replace it."""
    candidates = []
    try:
        candidates.append(os.path.abspath(__file__))
    except NameError:
        pass
    appdata = os.environ.get("APPDATA")
    if appdata:
        candidates.append(os.path.join(appdata, "OrcaSlicer", "orca_plugins", "pax_filament", "pax_filament.py"))
    home = os.path.expanduser("~")
    candidates.append(os.path.join(home, "Library", "Application Support", "OrcaSlicer", "orca_plugins", "pax_filament", "pax_filament.py"))
    candidates.append(os.path.join(home, ".config", "OrcaSlicer", "orca_plugins", "pax_filament", "pax_filament.py"))
    for path in candidates:
        if path.endswith(".py") and os.path.isfile(path):
            return path
    return None


def _self_update():
    """Download the newest plugin from PAX and replace this file with it."""
    res = _call("GET", "/api/orca/plugin?url=" + urllib.parse.quote(PAX_URL, safe=""))
    if not res.get("ok"):
        return res
    source = res.get("source") or ""
    version = res.get("version") or "?"
    if "PAX Filament" not in source or "PAX_TOKEN" not in source:
        return {"ok": False, "error": "PAX sent something that isn't the plugin. Nothing was changed."}
    path = _plugin_file()
    if not path:
        return {"ok": False, "error": "Couldn't find where the plugin is installed. Download it from PAX instead."}
    try:
        compile(source, path, "exec")
        tmp = path + ".new"
        with open(tmp, "w", encoding="utf-8", newline="\n") as fh:
            fh.write(source)
        try:
            if os.path.isfile(path + ".bak"):
                os.remove(path + ".bak")
            os.replace(path, path + ".bak")
        except OSError:
            pass
        os.replace(tmp, path)
    except Exception as err:
        return {"ok": False, "error": "Couldn't save the update: %s" % err}
    return {"ok": True, "version": version, "path": path}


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
.picked{display:flex;align-items:center;gap:8px;margin-top:6px;padding:6px;border:1px dashed var(--orca-accent);border-radius:6px}
.slotbtn{margin-top:6px;width:100%}
.x{padding:2px 8px}
.choose{cursor:pointer}
.choose:hover{background:var(--orca-border)}
.ordbar{position:sticky;bottom:0;background:var(--orca-bg);padding-top:8px}
.upd{display:none;align-items:center;gap:8px;margin:8px 0;padding:8px;border:1px solid var(--orca-accent);border-radius:8px}
</style></head><body>
<h2>PAX Filament</h2>
<div class="muted small" id="who">Connecting...</div>
<div class="upd" id="upd"><div class="grow small" id="updtext"></div><button class="primary" id="updbtn">Update</button></div>
<div class="tabs"><button id="t-loaded" class="on">Loaded</button><button id="t-match">Match colors</button><button id="t-all">All filament</button></div>
<div class="filters" id="filters"><input id="q" type="search" placeholder="Search color, brand, material, place..."><select id="mat"></select></div>
<div id="out" class="muted">Loading...</div>
<div id="actions" style="margin-top:8px;display:flex;gap:6px"></div>
<script>
var tab = "loaded", last = null, chosen = {};
var all = [], allowPickAll = false, selected = {};
var order = {}, picking = null, lastLoaded = null, updated = false;
function newer(a,b){a=String(a||"").split(".");b=String(b||"").split(".");for(var i=0;i<3;i++){var x=parseInt(a[i]||"0",10)||0,y=parseInt(b[i]||"0",10)||0;if(x!==y)return x>y;}return false;}
function checkUpdate(m){if(updated||!m.pax||!m.pax.pluginVersion||!newer(m.pax.pluginVersion,m.pluginVersion))return;
  document.getElementById("updtext").textContent="Plugin "+m.pax.pluginVersion+" is available (you have "+m.pluginVersion+").";
  var b=document.getElementById("updbtn"); b.style.display=""; b.disabled=false; b.textContent="Update";
  document.getElementById("upd").style.display="flex";}
function renderUpdate(m){var r=m.pax||{}, b=document.getElementById("updbtn"), t=document.getElementById("updtext");
  document.getElementById("upd").style.display="flex";
  if(!r.ok){t.innerHTML='<span class="err">'+esc(r.error||"Update failed.")+'</span>';b.disabled=false;b.textContent="Try again";return;}
  updated=true; b.style.display="none"; t.textContent="Updated to "+r.version+". Restart Orca to use the new version.";}
document.getElementById("updbtn").onclick=function(){var b=this;b.disabled=true;b.textContent="Updating...";orca.postMessage({type:"update"});};
function orderCount(){return Object.keys(order).length;}
function esc(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];});}
function hex(c){c=String(c||"");if(/^#[0-9a-f]{8}$/i.test(c))c=c.slice(0,7);return /^#[0-9a-f]{3,6}$/i.test(c)?c:"transparent";}
function sw(c){return '<span class="sw" style="background:'+hex(c)+'"></span>';}
function setTab(t){tab=t;picking=null;["loaded","match","all"].forEach(function(k){document.getElementById("t-"+k).className=t===k?"on":"";});document.getElementById("filters").style.display=t==="all"?"flex":"none";refresh();}
function refresh(){document.getElementById("out").innerHTML='<span class="muted">Loading...</span>';document.getElementById("actions").innerHTML="";orca.postMessage({type:tab});}
document.getElementById("t-loaded").onclick=function(){setTab("loaded");};
document.getElementById("t-match").onclick=function(){setTab("match");};
document.getElementById("t-all").onclick=function(){setTab("all");};
document.getElementById("q").oninput=function(){drawAll();};
document.getElementById("mat").onchange=function(){drawAll();};
function head(m){var w=document.getElementById("who");if(m.pax&&m.pax.printer){w.textContent="Orca: "+(m.orcaPrinter||"-")+"  ->  PAX: "+m.pax.printer.name;}else{w.textContent="Orca: "+(m.orcaPrinter||"-");}}
function renderError(m){document.getElementById("out").innerHTML='<div class="err">'+esc(m.pax&&m.pax.error||m.error||"Something went wrong.")+'</div>';var a=document.getElementById("actions");a.innerHTML='<button id="retry">Try again</button>';document.getElementById("retry").onclick=refresh;}
function renderLoaded(m){
  lastLoaded=m; if(picking!==null){drawChooser();return;}
  var p=m.pax; if(!p.printer){var names=(p.printers||[]).map(function(x){return esc(x.name);}).join(", ");document.getElementById("out").innerHTML='<div class="warn">'+esc(p.message)+'</div>'+(names?'<div class="muted small" style="margin-top:6px">PAX printers: '+names+'</div>':"");return;}
  var html="";
  p.slots.forEach(function(s){var o=(m.orca||[])[s.index];html+='<div class="slot"><div class="row"><b>'+esc(s.label)+'</b><span class="grow"></span>'+(o?'<span class="muted small">Orca: '+esc(o.material||o.preset)+'</span>':"")+'</div>';
    if(s.spool){html+='<div class="row" style="margin-top:6px">'+sw(s.spool.color)+'<div class="grow"><div>'+esc(s.spool.colorName||s.spool.color)+' &middot; '+esc(s.spool.material)+'</div><div class="muted small">'+esc(s.spool.brand)+'</div></div><div class="pct">'+s.spool.gramsRemaining+' g</div></div>';}
    else{html+='<div class="muted" style="margin-top:6px">Empty in PAX</div>';}
    var c=order[s.index];
    if(c){html+='<div class="picked">'+sw(c.color)+'<div class="grow"><div class="small"><b>Pick:</b> '+esc(c.name)+'</div><div class="muted small">'+esc(c.location)+'</div></div><button class="x" data-change="'+s.index+'" title="Choose another">Change</button><button class="x" data-drop="'+s.index+'" title="Remove from order">&times;</button></div>';}
    else if(p.allowPick){html+='<button class="slotbtn" data-pick="'+s.index+'">Pick from PAX</button>';}
    html+='</div>';});
  var out=document.getElementById("out"); out.innerHTML=html||'<div class="muted">No slots.</div>';
  out.querySelectorAll("[data-pick],[data-change]").forEach(function(b){b.onclick=function(){picking=Number(b.dataset.pick||b.dataset.change);drawChooser();};});
  out.querySelectorAll("[data-drop]").forEach(function(b){b.onclick=function(){delete order[b.dataset.drop];renderLoaded(lastLoaded);};});
  var a=document.getElementById("actions"), n=orderCount();
  a.innerHTML='<button id="re">Refresh</button>'+(p.allowPick?(n?'<button id="clr">Clear</button><button class="primary grow" id="send">Send order ('+n+')</button>':'<span class="muted small" style="align-self:center">Choose spools with Pick from PAX.</span>'):'<span class="muted small" style="align-self:center">Carousel picks are off in PAX.</span>');
  document.getElementById("re").onclick=refresh;
  var clr=document.getElementById("clr"); if(clr){clr.onclick=function(){order={};renderLoaded(lastLoaded);};}
  var send=document.getElementById("send"); if(send){send.onclick=function(){var items=Object.keys(order).map(function(k){return {spoolId:order[k].spoolId,slot:Number(k)};});send.disabled=true;send.textContent="Sending...";orca.postMessage({type:"order",items:items});};}
}
function drawChooser(){
  var m=lastLoaded, p=m.pax, s=(p.slots||[])[picking]; if(!s){picking=null;renderLoaded(m);return;}
  var o=(m.orca||[])[s.index]||{}, want=String(o.material||"").toUpperCase();
  var taken={}; Object.keys(order).forEach(function(k){if(Number(k)!==picking)taken[order[k].spoolId]=true;});
  var q=(document.getElementById("cq")||{}).value||"";
  var words=q.toLowerCase().split(" ").filter(function(w){return w;});
  var list=(p.spools||[]).filter(function(x){if(taken[x.spoolId])return false;var t=[x.colorName,x.color,x.material,x.brand,x.location].join(" ").toLowerCase();return words.every(function(w){return t.indexOf(w)>=0;});});
  list.sort(function(a,b){var am=String(a.material).toUpperCase()===want?0:1, bm=String(b.material).toUpperCase()===want?0:1; if(am!==bm)return am-bm; var c=String(a.material).localeCompare(String(b.material)); return c||String(a.colorName||"").localeCompare(String(b.colorName||""));});
  var html='<div class="row" style="margin-bottom:8px"><b class="grow">Spool for '+esc(s.label)+'</b>'+(want?'<span class="muted small">Orca: '+esc(o.material)+'</span>':"")+'</div>';
  html+='<input id="cq" type="search" placeholder="Search color, brand, material, place..." value="'+esc(q)+'" style="margin-bottom:6px">';
  var group=null;
  list.forEach(function(x){var g=String(x.material).toUpperCase()===want?"Same material as Orca ("+x.material+")":(x.material||"Other"); if(g!==group){group=g;html+='<div class="group">'+esc(g)+'</div>';}
    html+='<div class="item choose" data-id="'+esc(x.spoolId)+'">'+sw(x.color)+'<div class="grow"><div>'+esc(x.colorName||x.color)+(x.brand?' <span class="muted small">&middot; '+esc(x.brand)+'</span>':"")+'</div><div class="muted small">'+esc(x.location)+'</div></div><div class="pct">'+x.gramsRemaining+' g</div></div>';});
  if(!list.length)html+='<div class="muted" style="margin-top:8px">'+((p.spools||[]).length?"Nothing matches.":"No spools in storage.")+'</div>';
  var out=document.getElementById("out"); out.innerHTML=html;
  var box=document.getElementById("cq"); box.oninput=function(){var pos=box.selectionStart;drawChooser();var nb=document.getElementById("cq");nb.focus();try{nb.setSelectionRange(pos,pos);}catch(e){}};
  out.querySelectorAll(".choose").forEach(function(row){row.onclick=function(){var x=(p.spools||[]).filter(function(y){return y.spoolId===row.dataset.id;})[0]; if(!x)return; order[picking]={spoolId:x.spoolId,name:(x.colorName||x.color)+" \u00b7 "+x.material,color:x.color,location:x.location}; picking=null; renderLoaded(m);};});
  var a=document.getElementById("actions"); a.innerHTML='<button id="back">Back</button>'; document.getElementById("back").onclick=function(){picking=null;renderLoaded(m);};
}
function renderMatch(m){
  var p=m.pax; chosen={}; var html="";
  if(!p.printer){html+='<div class="warn small" style="margin-bottom:8px">This Orca printer isn\'t linked to a PAX printer, so loaded spools are not included.</div>';}
  p.slots.forEach(function(s){
    html+='<div class="slot"><div class="row">'+sw(s.wanted.color)+'<b class="grow">'+esc(s.label)+' &middot; '+esc(s.wanted.material||"Any material")+'</b>'+(s.wanted.grams?'<span class="muted small">'+s.wanted.grams+' g needed</span>':"")+'</div>';
    s.candidates.forEach(function(c,i){
      var id="c"+s.index+"_"+i; var pick=c.where==="storage"&&p.allowPick;
      html+='<label class="cand" for="'+id+'">'+(pick?'<input type="radio" name="s'+s.index+'" id="'+id+'" value="'+esc(c.spoolId)+'" data-slot="'+s.index+'" data-label="'+esc(s.label)+'"'+(i===0?" checked":"")+'>':"")+sw(c.color)+'<div class="grow"><div>'+esc(c.colorName||c.color)+' &middot; '+esc(c.material)+(c.materialMatch==="family"?' <span class="muted small">(similar material)</span>':"")+'</div><div class="muted small">'+esc(c.location)+' &middot; '+c.gramsRemaining+' g'+(c.enough===false?' &middot; not enough':"")+'</div></div><div class="pct" title="'+esc(c.closeness)+'">'+c.matchPct+'%</div></label>';
      if(pick&&i===0){chosen[s.index]={spoolId:c.spoolId,slot:s.index};}
    });
    if(s.warning){html+='<div class="warn small">'+esc(s.warning)+'</div>';}
    html+='</div>';});
  var out=document.getElementById("out"); out.innerHTML=html||'<div class="muted">No filament slots in Orca.</div>';
  out.querySelectorAll("input[type=radio]").forEach(function(r){r.onchange=function(){chosen[r.dataset.slot]={spoolId:r.value,slot:Number(r.dataset.slot)};};});
  var a=document.getElementById("actions"); a.innerHTML='<button id="re">Refresh</button>'+(p.allowPick?'<button class="primary" id="pick">Send order</button>':'<span class="muted small" style="align-self:center">Carousel picks are off in PAX.</span>');
  document.getElementById("re").onclick=refresh;
  var b=document.getElementById("pick"); if(b){b.disabled=Object.keys(chosen).length===0;b.onclick=function(){var items=Object.keys(chosen).map(function(k){return chosen[k];});if(!p.printer){items.forEach(function(x){x.slot=null;});}b.disabled=true;b.textContent="Sending...";orca.postMessage({type:"order",items:items});};}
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
  a.innerHTML='<button id="re">Refresh</button>'+(allowPickAll?'<button class="primary" id="pickall"'+(n?"":" disabled")+'>Send order'+(n?" ("+n+")":"")+'</button>':'<span class="muted small" style="align-self:center">Carousel picks are off in PAX.</span>');
  document.getElementById("re").onclick=refresh;
  var b=document.getElementById("pickall"); if(b){b.onclick=function(){var items=Object.keys(selected).slice(0,16).map(function(id){return {spoolId:id,slot:null};});b.disabled=true;b.textContent="Sending...";selected={};orca.postMessage({type:"order",items:items});};}
}
function renderPick(m){var a=document.getElementById("actions"); var r=m.pax; if(!r.ok){renderError(m);return;}
  if(r.queued&&tab==="loaded"&&lastLoaded){order={};renderLoaded(lastLoaded);}
  var msg=r.queued?"Order sent: "+r.queued+" spool"+(r.queued===1?"":"s")+". Open PAX on any screen and press Confirm order to start.":"Nothing was sent.";
  if(r.skipped&&r.skipped.length){msg+=" "+r.skipped.length+" skipped: "+r.skipped.map(function(s){return s.reason;}).join(" ");}
  a.innerHTML='<div class="muted grow">'+esc(msg)+'</div><button id="re">Refresh</button>';document.getElementById("re").onclick=refresh;}
orca.onMessage(function(m){
  if(!m)return;
  if(m.type==="update"){renderUpdate(m);return;}
  head(m); checkUpdate(m);
  if(m.error||(m.pax&&m.pax.ok===false)){renderError(m);return;}
  if(m.type==="loaded")renderLoaded(m); else if(m.type==="match")renderMatch(m); else if(m.type==="all")renderAll(m); else if(m.type==="pick"||m.type==="order")renderPick(m);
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
            elif kind == "order":
                res = _call("POST", "/api/orca/order", {"printer": printer_name, "items": msg.get("items") or []})
            elif kind == "update":
                self._post({"type": "update", "pax": _self_update()})
                return
            elif kind == "pick":
                res = _call("POST", "/api/orca/pick", {"printer": printer_name, "picks": msg.get("picks") or []})
            else:
                return
            self._post({"type": kind, "orcaPrinter": printer_name, "orca": slots, "pax": res, "pluginVersion": PLUGIN_VERSION})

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
