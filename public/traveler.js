(function(){
  "use strict";
  /* Passenger details page: fills the header from the booking, builds one form per passenger,
     validates live (rules shared with the server) and saves the details through the API. */
  var S=window.__KQT__, R=window.KQRules;
  function ready(){ document.documentElement.classList.add("kq-ready"); }
  setTimeout(ready,5000);
  if(!S||!R){ ready(); return; }

  var id=S.id, trip=S.trip, legs=S.legs, pax=S.pax, AP=S.airports, countries=S.countries;
  var types=R.typesOf(pax), many=types.length>1;
  var ctx={legs:legs,pax:pax,today:S.today,countries:new Set(countries.map(function(c){return c.c;})),programs:new Set(R.PROGRAMS.map(function(p){return p.id;}))};
  var byIso={}; countries.forEach(function(c){byIso[c.c]=c;});
  var TYPE_LBL={adult:"Adult",child:"Child",infant:"Infant"};
  var TYPE_HINT={adult:"Adult \u00b7 12 years and over",child:"Child \u00b7 2 to 11 years",infant:"Infant \u00b7 under 2 years"};

  /* ---------- helpers ---------- */
  var WDL=["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
  var MOL=["January","February","March","April","May","June","July","August","September","October","November","December"];
  function pad(n){return (n<10?"0":"")+n;}
  function pd(s){var p=s.split("-");return new Date(+p[0],+p[1]-1,+p[2]);}
  function long(d){return WDL[d.getDay()]+", "+d.getDate()+" "+MOL[d.getMonth()]+" "+d.getFullYear();}
  function short(d){return WDL[d.getDay()].slice(0,3)+", "+d.getDate()+" "+MOL[d.getMonth()].slice(0,3);}
  function hm(m){m=((m%1440)+1440)%1440;return pad(Math.floor(m/60))+":"+pad(m%60);}
  function money(n){return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g,",");}
  function esc(s){return String(s).replace(/[&<>"]/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c];});}
  function norm(s){return String(s).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();}
  function cityOf(c){return AP[c]?AP[c].city:c;}
  function durTxt(m){var h=Math.floor(m/60),r=m%60;return h+"h"+(r?" "+r+"min":"");}
  function el(tag,cls,html){var e=document.createElement(tag); if(cls) e.className=cls; if(html!=null) e.innerHTML=html; return e;}
  function setText(root,sel,t){var e=root.querySelector(sel); if(e) e.textContent=t; return e;}
  function api(path,opts){
    return fetch(path,opts).then(function(r){
      return r.json().then(function(j){ if(!r.ok){ var e=new Error(j.error||("HTTP "+r.status)); e.data=j; throw e; } return j; });
    });
  }

  /* ---------- header (route / dates / passengers from the booking) ---------- */
  (function recap(){
    var first=legs[0], lastL=legs[legs.length-1], toCode=trip==="return"?first.to:lastL.to;
    var lbl=trip==="return"?"Return":trip==="multi"?"Multi-city":"One way";
    setText(document,".flight-recap-flights-accessibility",lbl+" from "+cityOf(first.from)+" to "+cityOf(toCode));
    setText(document,".flight-recap-flights-partial",cityOf(first.from)+" - "+cityOf(toCode));
    setText(document,".departure-code",first.from); setText(document,".destination-code",toCode);
    setText(document,".departure-city",cityOf(first.from)); setText(document,".destination-city",cityOf(toCode));
    var d0=pd(first.date), dN=pd(lastL.date), ds=trip==="oneway"?short(d0):short(d0)+" - "+short(dN);
    document.querySelectorAll(".flight-recap-dates .date, .flight-recap-dates .date-small").forEach(function(e){e.textContent=ds;});
    var acc=document.querySelector(".flight-recap-dates-accessibility");
    if(acc) acc.innerHTML="<div>"+(trip==="oneway"?"Depart ":"Dates ")+esc(long(d0))+(trip!=="oneway"?" to "+esc(long(dN)):"")+"</div>";
    var n=types.length;
    setText(document,".flight-recap-travelers-number",String(n));
    setText(document,".flight-recap-travelers-passengers",n>1?"Passengers":"Passenger");
    setText(document,".flight-recap-travelers-sr",n+" Passenger"+(n>1?"s":""));
  })();

  /* ---------- dropdown panel (one at a time) ---------- */
  var panel=null, panelOwner=null;
  function closePanel(){
    var o=panelOwner; if(panel) panel.remove(); panel=null; panelOwner=null;
    if(o&&o.onClose) o.onClose();
  }
  function openPanel(anchor,owner,minW){
    closePanel();
    panel=el("div","kq-dd"); document.body.appendChild(panel); panelOwner=owner; owner.keep=anchor;
    var r=anchor.getBoundingClientRect(), vw=document.documentElement.clientWidth;
    var w=Math.min(Math.max(r.width,minW||0),vw-16);
    panel.style.width=w+"px";
    panel.style.left=Math.max(8,Math.min(r.left+window.pageXOffset,vw-w-8+window.pageXOffset))+"px";
    panel.style.top=(r.bottom+window.pageYOffset+4)+"px";
    return panel;
  }
  document.addEventListener("mousedown",function(e){
    if(!panel) return;
    if(panel.contains(e.target)) return;
    if(panelOwner&&panelOwner.keep&&panelOwner.keep.contains(e.target)) return;
    closePanel();
  },true);
  window.addEventListener("resize",closePanel);

  /* ---------- field components ---------- */
  var reg={};                       /* path -> field, for errors */
  var submitted=false;
  function Field(label,req,path){
    var f={touched:false,hint:""};
    f.el=el("div","kq-f"); f.box=el("div","kq-box");
    f.lab=el("label",null,esc(label)+(req?'<span class="kq-req">*</span>':''));
    f.err=el("div","kq-err"); f.box.appendChild(f.lab); f.el.appendChild(f.box); f.el.appendChild(f.err);
    f.setError=function(m){
      f.el.classList.toggle("kq-bad",!!m);
      f.err.textContent=m||f.hint; f.err.classList.toggle("kq-hint",!m&&!!f.hint);
    };
    if(path) reg[path]=f;
    return f;
  }
  function touch(f){ f.touched=true; validate(); }

  function TextField(o){
    var f=Field(o.label,o.req,o.path), inp=el("input");
    inp.type="text"; inp.maxLength=o.max||80; inp.autocomplete=o.autocomplete||"off";
    if(o.mode) inp.setAttribute("inputmode",o.mode);
    f.box.appendChild(inp); f.input=inp;
    function sync(foc){ f.box.classList.toggle("kq-has",!!inp.value||!!foc); f.box.classList.toggle("kq-focus",!!foc); }
    inp.addEventListener("focus",function(){closePanel();sync(true);});
    inp.addEventListener("blur",function(){sync(false);touch(f);});
    inp.addEventListener("input",function(){ if(o.filter) inp.value=o.filter(inp.value); sync(true); validate(); save(); });
    f.box.addEventListener("click",function(){inp.focus();});
    f.get=function(){return inp.value;}; f.set=function(v){inp.value=v||"";sync(false);};
    f.focus=function(){inp.focus();};
    return f;
  }

  function Combo(o){
    var f=Field(o.label,o.req,o.path), inp=el("input"), arrow=el("span","kq-arrow");
    inp.type="text"; inp.autocomplete="off"; if(!o.typeable) inp.readOnly=true;
    f.box.appendChild(inp); f.box.appendChild(arrow); f.input=inp; f.value="";
    var shown=[], act=-1, isOpen=false;
    function label(v){var x=o.options().filter(function(y){return y.v===v;})[0]; return x?x.t:"";}
    function sync(foc){ f.box.classList.toggle("kq-has",!!inp.value||!!foc||isOpen); f.box.classList.toggle("kq-focus",!!foc||isOpen); }
    function setValue(v,silent){
      f.value=v||""; inp.value=f.value?label(f.value):""; sync(false);
      if(!silent&&o.onChange) o.onChange(f.value);
      if(!silent){ save(); }
    }
    function setActive(i,scroll){
      if(!shown.length) return;
      if(i<0) i=shown.length-1; if(i>=shown.length) i=0;
      [].forEach.call(panel.querySelectorAll("button"),function(b,k){b.classList.toggle("kq-active",k===i);});
      act=i; if(scroll){var b=panel.querySelectorAll("button")[i]; if(b) b.scrollIntoView({block:"nearest"});}
    }
    function render(q){
      var qq=norm(q||"").trim(), opts=o.options();
      shown=opts.filter(function(x){return !qq||qq.split(/\s+/).every(function(t){return (x.s||norm(x.t)).indexOf(t)!==-1;});});
      var ul=panel.querySelector("ul");
      if(!shown.length){ ul.innerHTML='<li class="kq-none">No results</li>'; act=-1; return; }
      ul.innerHTML=shown.map(function(x){return '<li><button type="button" data-v="'+esc(x.v)+'"'+(x.v===f.value?' class="kq-sel"':'')+'>'+esc(x.t)+(x.v===f.value?'<span class="kq-tick">&#10003;</span>':'')+'</button></li>';}).join("");
      [].forEach.call(ul.querySelectorAll("button"),function(b){
        b.addEventListener("mousedown",function(e){e.preventDefault();});
        b.addEventListener("click",function(){ setValue(b.getAttribute("data-v")); closePanel(); touch(f); });
      });
      var si=-1; shown.forEach(function(x,i){if(x.v===f.value) si=i;}); setActive(si>=0?si:0,true);
    }
    function open(){
      if(isOpen) return;
      var p=openPanel(f.box,{onClose:function(){ isOpen=false; inp.value=f.value?label(f.value):""; sync(document.activeElement===inp); f.touched=true; validate(); }},o.minW||0);
      isOpen=true; p.innerHTML='<ul role="listbox"></ul>'; render(""); sync(true);
      if(o.typeable){ try{inp.select();}catch(e){} }
    }
    f.box.addEventListener("click",function(e){ if(isOpen&&!o.typeable){closePanel();return;} if(!isOpen){ inp.focus(); open(); } });
    inp.addEventListener("focus",function(){ if(o.typeable) open(); else sync(true); });
    inp.addEventListener("blur",function(){ if(!isOpen){ sync(false); touch(f); } });
    inp.addEventListener("input",function(){ if(o.typeable&&isOpen) render(inp.value); });
    inp.addEventListener("keydown",function(e){
      if(e.key==="ArrowDown"||e.key==="ArrowUp"){ e.preventDefault(); if(!isOpen) open(); else setActive(act+(e.key==="ArrowDown"?1:-1),true); }
      else if(e.key==="Enter"){ if(isOpen){ e.preventDefault(); if(shown[act]){ setValue(shown[act].v); closePanel(); touch(f);} } else if(!o.typeable){ e.preventDefault(); open(); } }
      else if(e.key===" "&&!o.typeable){ e.preventDefault(); if(!isOpen) open(); }
      else if(e.key==="Escape"||e.key==="Tab"){ if(isOpen) closePanel(); }
    });
    f.get=function(){return f.value;}; f.set=function(v){setValue(v,true);};
    f.focus=function(){inp.focus();};
    return f;
  }

  function Gender(path){
    var f=Field("Gender",true,path); f.el.classList.add("kq-gender"); f.value="";
    f.box.remove(); f.lab.className="kq-glabel"; f.el.insertBefore(f.lab,f.err);
    var seg=el("div","kq-seg"); seg.setAttribute("role","radiogroup");
    var bM=el("button","", "Male"), bF=el("button","", "Female");
    bM.type=bF.type="button"; bM.setAttribute("role","radio"); bF.setAttribute("role","radio");
    seg.appendChild(bM); seg.appendChild(bF); f.el.insertBefore(seg,f.err);
    function paint(){ bM.classList.toggle("on",f.value==="M"); bF.classList.toggle("on",f.value==="F"); bM.setAttribute("aria-checked",f.value==="M"); bF.setAttribute("aria-checked",f.value==="F"); }
    function pick(v){ f.value=v; f.manual=true; paint(); touch(f); save(); }
    bM.addEventListener("click",function(){closePanel();pick("M");}); bF.addEventListener("click",function(){closePanel();pick("F");});
    f.set=function(v,auto){ f.value=v||""; f.manual=!auto&&!!v; paint(); };
    f.get=function(){return f.value;};
    f.focus=function(){bM.focus();};
    return f;
  }

  function Dob(path,type){
    var f=Field("Date of birth",true,path), inp=el("input"), btn=el("button","kq-cal"), hd=el("input","kq-hdate");
    f.hint=TYPE_HINT[type]; f.err.textContent=f.hint; f.err.classList.add("kq-hint");
    inp.type="text"; inp.maxLength=10; inp.setAttribute("inputmode","numeric"); inp.autocomplete="off";
    btn.type="button"; btn.setAttribute("aria-label","Open calendar"); btn.innerHTML='<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M7 2v2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2V2h-2v2H9V2H7zm-2 8h14v10H5V10zm2 2v2h2v-2H7z"/></svg>';
    hd.type="date"; hd.tabIndex=-1; hd.min="1900-01-01"; hd.max=S.today;
    f.box.appendChild(inp); f.box.appendChild(btn); f.box.appendChild(hd); f.input=inp;
    function sync(foc){ f.box.classList.toggle("kq-has",!!inp.value||!!foc); f.box.classList.toggle("kq-focus",!!foc); inp.placeholder=foc?"DD/MM/YYYY":""; }
    function fmt(raw){ var d=raw.replace(/\D/g,"").slice(0,8), o=d.slice(0,2); if(d.length>2) o+="/"+d.slice(2,4); if(d.length>4) o+="/"+d.slice(4); return o; }
    function value(){
      var t=inp.value; if(!t) return "";
      var m=/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(t); if(!m) return "invalid";
      var iso=m[3]+"-"+m[2]+"-"+m[1]; return R.pdate(iso)?iso:"invalid";
    }
    inp.addEventListener("focus",function(){closePanel();sync(true);});
    inp.addEventListener("blur",function(){sync(false);touch(f);});
    inp.addEventListener("input",function(){ inp.value=fmt(inp.value); sync(true); validate(); save(); });
    f.box.addEventListener("click",function(e){ if(e.target!==btn&&!btn.contains(e.target)) inp.focus(); });
    btn.addEventListener("click",function(e){
      e.preventDefault(); e.stopPropagation(); closePanel();
      var v=value(); if(v&&v!=="invalid") hd.value=v;
      try{ hd.showPicker(); }catch(x){ hd.focus(); hd.click(); }
    });
    hd.addEventListener("change",function(){
      if(!hd.value) return; var p=hd.value.split("-");
      inp.value=p[2]+"/"+p[1]+"/"+p[0]; sync(false); touch(f); save();
    });
    f.get=value;
    f.set=function(iso){ if(iso&&iso!=="invalid"){var p=iso.split("-"); inp.value=p[2]+"/"+p[1]+"/"+p[0];} else inp.value=""; sync(false); };
    f.focus=function(){inp.focus();};
    return f;
  }

  /* ---------- build the form ---------- */
  var root=el("div"); root.id="kq-t";
  var banner=el("div","kq-banner"); banner.style.display="none"; banner.setAttribute("role","alert"); root.appendChild(banner);
  var PA=[];   /* per passenger field sets */

  function card(title,intro){
    var c=el("div","kq-card"); c.appendChild(el("h2",null,esc(title)));
    if(intro){ var n=el("div","kq-note"); n.innerHTML=intro; c.appendChild(n); }
    return c;
  }
  var titleOpts=function(type){return R.TITLES[type].map(function(t){return {v:t,t:t};});};
  var progOpts=R.PROGRAMS.map(function(p){return {v:p.id,t:p.n};});
  var natOpts=countries.map(function(c){return {v:c.c,t:c.n,s:norm(c.n+" "+c.c)};});
  var dialOpts=countries.map(function(c){return {v:c.c,t:c.n+" (+"+c.d+")",s:norm(c.n+" +"+c.d+" "+c.d+" "+c.c)};});

  types.forEach(function(type,i){
    var k="p"+i+".", sec=el("section","kq-pass");
    if(many) sec.appendChild(el("div","kq-ptag","Passenger "+(i+1)+' <span>'+TYPE_LBL[type]+'</span>'));
    var c1=card("Passenger Information","* = mandatory fields<br>Please fill in your personal information as shown in your passport.<br>Select passenger type based on age at the time of travel.");
    var g=el("div","kq-grid");
    var F={type:type};
    F.title=Combo({label:"Title",req:true,path:k+"title",options:function(){return titleOpts(type);},
      onChange:function(v){ var m=R.TITLE_GENDER[v]; if(m&&(!F.gender.get()||!F.gender.manual)) F.gender.set(m,true); }});
    F.first=TextField({label:"First Name / Given Names",req:true,path:k+"first",max:28,autocomplete:"given-name"});
    F.last=TextField({label:"Last Name / Surname",req:true,path:k+"last",max:28,autocomplete:"family-name"});
    F.gender=Gender(k+"gender");
    F.dob=Dob(k+"dob",type);
    F.nat=Combo({label:"Nationality",req:true,path:k+"nationality",typeable:true,options:function(){return natOpts;}});
    [F.title,F.first,F.last,F.gender,F.dob,F.nat].forEach(function(x){g.appendChild(x.el);});
    c1.appendChild(g); sec.appendChild(c1);
    if(type!=="infant"){
      var c2=card("Frequent flyer cards"), g2=el("div","kq-grid kq-grid2");
      F.ffp=Combo({label:"Frequent flyer program",req:false,path:k+"ffProgram",minW:340,options:function(){return progOpts;}});
      F.ffn=TextField({label:"Frequent flyer number",req:false,path:k+"ffNumber",max:15});
      g2.appendChild(F.ffp.el); g2.appendChild(F.ffn.el); c2.appendChild(g2); sec.appendChild(c2);
    }
    PA.push(F); root.appendChild(sec);
  });

  /* contact */
  var C={};
  var cc=card("Contact information","Please provide the contact details of the traveler to enable us send timely updates and notifications, in case of disruptions.");
  var cg=el("div","kq-grid kq-grid-c");
  C.email=TextField({label:"Email",req:true,path:"contact.email",max:80,mode:"email",autocomplete:"email"});
  C.dial=Combo({label:"Country calling code",req:true,path:"contact.dial",typeable:true,minW:320,options:function(){return dialOpts;}});
  C.phone=TextField({label:"Phone number",req:true,path:"contact.phone",max:20,mode:"tel",autocomplete:"tel-national",filter:function(v){return v.replace(/[^\d\s\-()]/g,"");}});
  C.email.el.classList.add("kq-span2");
  cg.appendChild(C.email.el); cg.appendChild(C.dial.el); cg.appendChild(C.phone.el); cc.appendChild(cg);
  var sw=el("div","kq-switchrow"), swb=el("button","kq-switch"); swb.type="button"; swb.setAttribute("role","switch"); swb.setAttribute("aria-checked","false");
  swb.innerHTML='<span class="kq-knob"></span>'; sw.appendChild(swb); sw.appendChild(el("span",null,"Add your emergency contact")); cc.appendChild(sw);
  var eb=el("div","kq-emerg"); eb.style.display="none";
  var E={};
  E.name=TextField({label:"Emergency contact full name",req:true,path:"emergency.name",max:40});
  E.dial=Combo({label:"Country calling code",req:true,path:"emergency.dial",typeable:true,minW:320,options:function(){return dialOpts;}});
  E.phone=TextField({label:"Emergency contact phone",req:true,path:"emergency.phone",max:20,mode:"tel",filter:function(v){return v.replace(/[^\d\s\-()]/g,"");}});
  var eg=el("div","kq-grid kq-grid-c"); E.name.el.classList.add("kq-span2");
  eg.appendChild(E.name.el); eg.appendChild(E.dial.el); eg.appendChild(E.phone.el); eb.appendChild(eg); cc.appendChild(eb);
  var emergencyOn=false;
  function setEmergency(on){ emergencyOn=on; swb.setAttribute("aria-checked",on?"true":"false"); swb.classList.toggle("on",on); eb.style.display=on?"":"none"; if(!on){ ["name","dial","phone"].forEach(function(k){ if(E[k]) E[k].setError(""); }); } validate(); save(); }
  swb.addEventListener("click",function(){ closePanel(); setEmergency(!emergencyOn); });
  root.appendChild(cc);

  /* consent */
  var cs=el("div","kq-card kq-consent");
  function Check(html,path){
    var lab=el("label","kq-check"), box=el("input"); box.type="checkbox";
    lab.appendChild(box); lab.appendChild(el("span",null,html));
    var wrap=el("div","kq-f"); wrap.appendChild(lab); var err=el("div","kq-err"); wrap.appendChild(err);
    var f={el:wrap,box:box,touched:false,hint:"",
      setError:function(m){wrap.classList.toggle("kq-bad",!!m);err.textContent=m||"";},
      get:function(){return box.checked;}, set:function(v){box.checked=!!v;}, focus:function(){box.focus();}};
    box.addEventListener("change",function(){ f.touched=true; validate(); save(); });
    if(path) reg[path]=f; return f;
  }
  C.news=Check("I would like to receive the Newsletter and special offers via e-mail by using the address entered in the contact information.");
  C.priv=Check('I understand and accept that my personal data will be processed in accordance with the applicable carrier\u2019s <span class="kq-link">privacy policy</span>. <span class="kq-req">*</span>',"contact.privacy");
  cs.appendChild(C.news.el); cs.appendChild(C.priv.el); root.appendChild(cs);

  var host=document.querySelector(".traveler-form");
  host.appendChild(root);

  /* ---------- data in / out ---------- */
  function collect(){
    return {
      passengers:PA.map(function(F){return {title:F.title.get(),first:F.first.get(),last:F.last.get(),gender:F.gender.get(),dob:F.dob.get(),
        nationality:F.nat.get(),ffProgram:F.ffp?F.ffp.get():"",ffNumber:F.ffn?F.ffn.get():""};}),
      contact:{email:C.email.get(),dialIso:C.dial.get(),phone:C.phone.get(),newsletter:C.news.get(),privacy:C.priv.get(),
        emergency:emergencyOn?{name:E.name.get(),dialIso:E.dial.get(),phone:E.phone.get()}:null}
    };
  }
  function fill(d){
    if(!d) return;
    (d.passengers||[]).forEach(function(p,i){
      var F=PA[i]; if(!F) return;
      F.title.set(p.title); F.first.set(p.first); F.last.set(p.last); F.gender.set(p.gender,false);
      F.dob.set(p.dob); F.nat.set(p.nationality);
      if(F.ffp){ F.ffp.set(p.ffProgram); F.ffn.set(p.ffNumber); }
    });
    var c=d.contact||{};
    C.email.set(c.email); C.dial.set(c.dialIso); C.phone.set(c.phone); C.news.set(c.newsletter); C.priv.set(c.privacy);
    if(c.emergency){ E.name.set(c.emergency.name); E.dial.set(c.emergency.dialIso); E.phone.set(c.emergency.phone); setEmergency(true); }
  }

  /* draft kept only in this browser tab, so Back / reload doesn't lose typing */
  var DRAFT="kq-draft-"+id, saveT=null;
  function save(){
    clearTimeout(saveT);
    saveT=setTimeout(function(){ try{ sessionStorage.setItem(DRAFT,JSON.stringify(collect())); }catch(e){} },300);
  }
  var initial=S.saved;
  if(!initial){ try{ var raw=sessionStorage.getItem(DRAFT); if(raw) initial=JSON.parse(raw); }catch(e){} }
  fill(initial);

  /* ---------- validation display ---------- */
  var lastErrors=[];
  function validate(){
    var errs=R.validate(collect(),ctx), map={};
    errs.forEach(function(e){ if(!map[e.path]) map[e.path]=e.msg; });
    Object.keys(reg).forEach(function(p){
      var f=reg[p]; if(p.indexOf("emergency.")===0&&!emergencyOn) return;
      f.setError((submitted||f.touched)&&map[p]?map[p]:"");
    });
    if(submitted&&!errs.length) banner.style.display="none";
    lastErrors=errs; return errs;
  }
  validate();
  function firstBad(errs){
    var order=Object.keys(reg);
    for(var i=0;i<order.length;i++){ if(errs.some(function(e){return e.path===order[i];})) return reg[order[i]]; }
    return null;
  }

  /* ---------- confirm / back ---------- */
  var ov=el("div","kq-ov"); ov.style.display="none"; document.body.appendChild(ov);
  var btnConfirm=document.querySelector(".nextBtn"), btnBack=document.querySelector(".back-button");
  function showBanner(msg){ banner.textContent=msg; banner.style.display="block"; }

  function submit(){
    closePanel(); submitted=true; banner.style.display="none";
    var errs=validate();
    if(errs.length){
      showBanner("Please check the fields marked in red before you continue.");
      var f=firstBad(errs); if(f){ f.el.scrollIntoView({behavior:"smooth",block:"center"}); setTimeout(function(){f.focus&&f.focus();},350); }
      return;
    }
    btnConfirm.disabled=true;
    api("/api/search/"+id+"/travelers",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(collect())})
      .then(function(r){ try{sessionStorage.removeItem(DRAFT);}catch(e){} showDone(r.reference); })
      .catch(function(e){
        btnConfirm.disabled=false;
        if(e.data&&e.data.errors){
          var map={}; e.data.errors.forEach(function(x){ if(!map[x.path]) map[x.path]=x.msg; });
          Object.keys(map).forEach(function(p){ if(reg[p]) reg[p].setError(map[p]); });
        }
        showBanner(e.message||"Something went wrong. Please try again.");
        window.scrollTo({top:0,behavior:"smooth"});
      });
  }
  btnConfirm.addEventListener("click",function(e){e.preventDefault();e.stopPropagation();e.stopImmediatePropagation();submit();},true);
  btnBack.addEventListener("click",function(e){e.preventDefault();e.stopPropagation();e.stopImmediatePropagation();location.href="/flight-selection?id="+encodeURIComponent(id);},true);

  function showDone(ref){
    var d=collect();
    api("/api/search/"+id+"/summary").then(function(sum){
      var h='<div class="kq-sum" role="dialog" aria-label="Details saved"><div class="kq-done"><div class="kq-okmark">&#10003;</div><h2>Your details are saved</h2></div>'
        +'<div class="kq-ref"><span>Booking reference</span><b>'+esc(ref)+'</b></div>';
      sum.legs.forEach(function(x,i){
        var f=x.flight, day=pd(f.day);
        h+='<div class="kq-sleg"><div class="kq-srow"><div><b>'+esc(cityOf(f.from))+' ('+f.from+') &rarr; '+esc(cityOf(f.to))+' ('+f.to+')</b>'
          +'<div class="kq-ssub">'+esc(long(day))+' &middot; '+hm(f.depMin)+' &ndash; '+hm(f.arrMin)+(f.dayDelta?' (+'+f.dayDelta+')':'')+' &middot; '+esc(f.ops.join(", "))+' &middot; '+(x.cabin==="eco"?"Economy":"Business")+'</div></div>'
          +'<div class="kq-sprice">KES '+money(x.subtotal)+'</div></div></div>';
      });
      h+='<div class="kq-stotal"><span>Total</span><b>KES '+money(sum.total)+'</b></div><div class="kq-plist"><b>Passengers</b>';
      d.passengers.forEach(function(p,i){ h+='<div>'+(i+1)+'. '+esc(p.title)+' '+esc(p.first.toUpperCase())+' '+esc(p.last.toUpperCase())+' <span class="kq-ssub">('+TYPE_LBL[types[i]]+')</span></div>'; });
      h+='</div><div class="kq-snote">A confirmation would be sent to <b>'+esc(d.contact.email)+'</b>. Payment isn\u2019t part of this demo, so the booking stops here.</div>'
        +'<div class="kq-sbtns"><button type="button" class="kq-sec" data-a="edit">Edit details</button><button type="button" class="kq-pri" data-a="home">New search</button></div></div>';
      ov.innerHTML=h; ov.style.display="flex";
      ov.querySelector('[data-a="edit"]').onclick=function(){ov.style.display="none";btnConfirm.disabled=false;};
      ov.querySelector('[data-a="home"]').onclick=function(){location.href="/";};
    }).catch(function(e){ btnConfirm.disabled=false; showBanner(e.message); });
  }
  if(S.booking&&S.saved){ btnConfirm.disabled=false; }

  /* ---------- Modify / logo / basket ---------- */
  document.querySelectorAll("mat-expansion-panel-header").forEach(function(h){
    if(/Modify/.test(h.textContent)){
      h.addEventListener("click",function(e){e.preventDefault();e.stopPropagation();e.stopImmediatePropagation();location.href="/?search="+encodeURIComponent(id);},true);
      h.style.cursor="pointer";
    }
  });
  var logo=document.querySelector("button.logo");
  if(logo) logo.addEventListener("click",function(e){e.preventDefault();location.href="/";},true);
  var basket=document.querySelector("button.text-icon-button");
  if(basket) basket.addEventListener("click",function(e){
    e.preventDefault(); e.stopPropagation();
    api("/api/search/"+id+"/summary").then(function(sum){
      var h='<div class="kq-sum" role="dialog" aria-label="Your booking"><h2>Your booking</h2>';
      sum.legs.forEach(function(x,i){
        var f=x.flight, day=pd(f.day), tag=trip==="oneway"?"Flight":trip==="return"?(i===0?"Outbound":"Return"):"Flight "+(i+1);
        h+='<div class="kq-sleg"><div class="kq-stag">'+tag+'</div><div class="kq-srow"><div><b>'+esc(cityOf(f.from))+' ('+f.from+') &rarr; '+esc(cityOf(f.to))+' ('+f.to+')</b>'
          +'<div class="kq-ssub">'+esc(long(day))+' &middot; '+hm(f.depMin)+' &ndash; '+hm(f.arrMin)+(f.dayDelta?' (+'+f.dayDelta+')':'')+' &middot; '+(f.stops?'1 stop in '+esc(cityOf(f.hub)):'Nonstop')+' &middot; '+durTxt(f.dur)+'</div>'
          +'<div class="kq-ssub">'+esc(f.ops.join(", "))+' &middot; '+(x.cabin==="eco"?"Economy":"Business")+'</div></div><div class="kq-sprice">KES '+money(x.subtotal)+'</div></div></div>';
      });
      var p=sum.pax, parts=[p.a+" adult"+(p.a>1?"s":"")]; if(p.c) parts.push(p.c+" child"+(p.c>1?"ren":"")); if(p.i) parts.push(p.i+" infant"+(p.i>1?"s":""));
      h+='<div class="kq-stotal"><span>Total for '+parts.join(", ")+'</span><b>KES '+money(sum.total)+'</b></div><div class="kq-sbtns"><button type="button" class="kq-pri" data-a="close">Close</button></div></div>';
      ov.innerHTML=h; ov.style.display="flex"; ov.querySelector('[data-a="close"]').onclick=function(){ov.style.display="none";};
    });
  },true);
  ov.addEventListener("click",function(e){ if(e.target===ov&&!ov.querySelector(".kq-done")) ov.style.display="none"; });
  document.addEventListener("keydown",function(e){ if(e.key==="Escape"&&!ov.querySelector(".kq-done")){ ov.style.display="none"; closePanel(); } });

  ready();
})();
