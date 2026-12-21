fetch("/api/airports").then(function(r){ if(!r.ok) throw new Error("HTTP "+r.status); return r.json(); }).then(function(AIRPORTS){
  var widget = document.querySelector(".hero-booking-widget");
  if(!widget) return;
  var fieldsEl = widget.querySelector(".booking-widget__fields");
  var controls = widget.querySelector(".booking-widget__controls");
  var searchBtn = widget.querySelector(".booking-widget__search-button");
  var searchForm = controls && controls.querySelector("form");

  var panel=null, owner=null, items=[], activeIdx=-1;
  var state={pax:{a:1,c:0,i:0},cabin:"Economy",depart:null,ret:null};
  var openDates=null;
  var legs=[], row2=null, extraEl=null, addBtn=null, toastEl=null, uid=0;
  var TODAY=(function(){var d=new Date();return new Date(d.getFullYear(),d.getMonth(),d.getDate());})();

  function esc(s){return String(s).replace(/[&<>"]/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c];});}
  function norm(s){return String(s).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();}
  function fmt(d){return d.toLocaleDateString("en-GB",{weekday:"short",day:"numeric",month:"short",year:"numeric"});}
  function fmtShort(d){return d.toLocaleDateString("en-GB",{day:"numeric",month:"short"});}
  AIRPORTS.forEach(function(a){ a.k = norm([a.c,a.city,a.n,a.co].join(" ")); });

  /* ================= panel helpers ================= */
  function floatState(f,focused){
    var box=f.querySelector(".input-field"), inp=f.querySelector("input");
    if(!box) return;
    box.classList.toggle("isFloating", !!(f._val||focused));
    box.classList.toggle("hasFocus", !!focused);
    if(focused) inp.setAttribute("placeholder","City or airport"); else inp.removeAttribute("placeholder");
  }
  function closePanel(){
    if(owner && owner.type==="airport"){
      var f=owner.field, inp=f.querySelector("input");
      if(inp.value!==(f._val||"")) inp.value=f._val||"";
      floatState(f,false);
    }
    if(owner && owner.trigger) owner.trigger.setAttribute("aria-expanded","false");
    if(panel){panel.remove();}
    panel=null; owner=null; items=[]; activeIdx=-1;
  }
  function place(anchor, minW){
    var r=anchor.getBoundingClientRect();
    var w=Math.max(r.width, minW||0);
    var vw=document.documentElement.clientWidth;
    w=Math.min(w,vw-16);
    var left=r.left+window.pageXOffset;
    var maxLeft=vw-w-8+window.pageXOffset;
    panel.style.width=w+"px";
    panel.style.left=Math.max(8,Math.min(left,maxLeft))+"px";
    panel.style.top=(r.bottom+window.pageYOffset+6)+"px";
  }
  function setActive(i,scroll){
    if(!items.length) return;
    if(i<0) i=items.length-1; if(i>=items.length) i=0;
    items.forEach(function(b){b.classList.remove("kq-active");});
    activeIdx=i; items[i].classList.add("kq-active");
    if(scroll) items[i].scrollIntoView({block:"nearest"});
  }

  /* ================= trip type ================= */
  var tripTrigger = widget.querySelector(".itinerary-fields__trip-type .select__trigger");
  var tripLabel = tripTrigger && tripTrigger.querySelector(".label");
  var TRIPS=["Return","One way","Multi-city"];
  function trip(){ return (tripLabel&&tripLabel.textContent.trim())||"Return"; }

  function openTrip(){
    closePanel();
    var current=trip();
    panel=document.createElement("div"); panel.className="kq-dd";
    var html='<ul class="kq-trip" role="listbox">';
    TRIPS.forEach(function(t){
      html+='<li><button type="button" role="option" data-v="'+esc(t)+'" aria-selected="'+(t===current)+'"><span>'+esc(t)+'</span>'+(t===current?'<span class="kq-check">&#10003;</span>':'')+'</button></li>';
    });
    panel.innerHTML=html+'</ul>';
    document.body.appendChild(panel);
    place(tripTrigger,200);
    owner={type:"trip",trigger:tripTrigger,keep:[tripTrigger]};
    tripTrigger.setAttribute("aria-expanded","true");
    items=[].slice.call(panel.querySelectorAll("button"));
    items.forEach(function(b){
      b.addEventListener("click",function(e){
        e.preventDefault(); e.stopPropagation();
        tripLabel.textContent=b.getAttribute("data-v");
        closePanel(); refresh();
      });
    });
    setActive(TRIPS.indexOf(current),true);
  }
  if(tripTrigger && tripLabel){
    tripTrigger.addEventListener("click",function(e){
      e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
      if(owner && owner.type==="trip") closePanel(); else openTrip();
    },true);
  }

  /* ================= airports ================= */
  function renderAirports(query){
    var q=norm(query||"").trim();
    var excl = owner.field._partner && owner.field._partner._code;
    var list=AIRPORTS.filter(function(a){
      if(a.c===excl) return false;
      if(!q) return true;
      return q.split(/\s+/).every(function(t){return a.k.indexOf(t)!==-1;});
    });
    if(q){
      list.sort(function(a,b){
        function s(x){return (norm(x.c)===q?0:norm(x.c).indexOf(q)===0?1:norm(x.city).indexOf(q)===0?2:3);}
        return s(a)-s(b);
      });
    }
    var ul=panel.querySelector("ul");
    if(!list.length){ ul.innerHTML='<li class="kq-empty">No airports found</li>'; items=[]; activeIdx=-1; return; }
    var sel=owner.field._code, html="";
    list.forEach(function(a){
      html+='<li><button type="button" role="option" data-c="'+esc(a.c)+'" aria-selected="'+(a.c===sel)+'">'
        +'<span class="kq-code">'+esc(a.c)+'</span>'
        +'<span><span class="kq-main">'+esc(a.city)+', '+esc(a.co)+'</span><span class="kq-sub">'+esc(a.n)+'</span></span>'
        +(a.c===sel?'<span class="kq-check">&#10003;</span>':'')+'</button></li>';
    });
    ul.innerHTML=html;
    items=[].slice.call(ul.querySelectorAll("button"));
    items.forEach(function(b){
      b.addEventListener("mousedown",function(e){e.preventDefault();});
      b.addEventListener("click",function(e){
        e.preventDefault(); e.stopPropagation();
        choose(owner.field,b.getAttribute("data-c"));
      });
    });
    var si=-1; items.forEach(function(b,i){ if(b.getAttribute("data-c")===sel) si=i; });
    setActive(si>=0?si:0,true);
  }
  function setAirport(field,code){
    var a=AIRPORTS.filter(function(x){return x.c===code;})[0]; if(!a) return;
    var inp=field.querySelector("input");
    field._code=a.c; field._val=a.city+" ("+a.c+")"; inp.value=field._val;
    floatState(field,false);
  }
  function choose(field,code){
    setAirport(field,code);
    field.querySelector("input").blur();
    closePanel();
    var next=field._partner;
    if(field._isFrom && next && !next._code){ setTimeout(function(){openAirport(next);},50); }
    refresh();
  }
  function openAirport(field){
    closePanel();
    var inp=field.querySelector("input");
    var box=field.querySelector(".input-field")||field;
    panel=document.createElement("div"); panel.className="kq-dd";
    panel.innerHTML='<ul role="listbox"></ul>';
    document.body.appendChild(panel);
    place(box,360);
    owner={type:"airport",field:field,keep:[field]};
    floatState(field,true);
    renderAirports("");
    inp.focus();
    try{inp.select();}catch(_){}
  }
  function setupField(field){
    field._code=null; field._val="";
    var inp=field.querySelector("input");
    inp.removeAttribute("readonly"); inp.setAttribute("tabindex","0"); inp.setAttribute("autocomplete","off");
    field.addEventListener("click",function(e){
      e.stopPropagation(); e.stopImmediatePropagation();
      if(owner && owner.type==="airport" && owner.field===field) return;
      openAirport(field);
    },true);
    inp.addEventListener("focus",function(){
      if(!(owner && owner.type==="airport" && owner.field===field)) openAirport(field);
    });
    inp.addEventListener("input",function(){
      if(owner && owner.type==="airport" && owner.field===field) renderAirports(inp.value);
    });
    inp.addEventListener("keydown",function(e){
      if(!panel || !owner || owner.type!=="airport") return;
      if(e.key==="ArrowDown"){e.preventDefault();setActive(activeIdx+1,true);}
      else if(e.key==="ArrowUp"){e.preventDefault();setActive(activeIdx-1,true);}
      else if(e.key==="Enter"){e.preventDefault(); if(items[activeIdx]) choose(field,items[activeIdx].getAttribute("data-c"));}
      else if(e.key==="Escape"||e.key==="Tab"){closePanel();}
    });
  }
  var swaps=[];
  function bindSwap(lookup,a,b){
    var btn=lookup.querySelector(".aiport-lookup__swap"); if(!btn) return;
    swaps.push({btn:btn,a:a,b:b});
    btn.addEventListener("click",function(e){
      e.preventDefault(); e.stopPropagation();
      if(!(a._code&&b._code)) return;
      var tc=a._code; setAirport(a,b._code); setAirport(b,tc);
      refresh();
    },true);
  }
  function syncSwaps(){
    swaps.forEach(function(s){
      var ok=s.a._code&&s.b._code;
      if(ok){s.btn.removeAttribute("disabled");s.btn.setAttribute("aria-disabled","false");}
      else {s.btn.setAttribute("disabled","");s.btn.setAttribute("aria-disabled","true");}
    });
  }

  var lookup1=widget.querySelector(".itinerary-fields__airport-lookup");
  var fields=[].slice.call(widget.querySelectorAll(".airport-lookup__field"));
  fields.forEach(setupField);
  fields[0]._partner=fields[1]; fields[1]._partner=fields[0]; fields[0]._isFrom=true;
  bindSwap(lookup1,fields[0],fields[1]);

  /* ================= calendar ================= */
  function sameDay(a,b){return a&&b&&a.getTime()===b.getTime();}
  function openCal(anchor,cfg){
    closePanel();
    panel=document.createElement("div"); panel.className="kq-dd kq-cal";
    document.body.appendChild(panel);
    owner={type:"cal",keep:[anchor]};
    var st={s:cfg.start||null,e:cfg.end||null,focus:cfg.focus};
    var base=(st.focus==="end"&&st.s)?st.s:(st.s||cfg.min);
    var view=new Date(base.getFullYear(),base.getMonth(),1);
    var WD=["Mo","Tu","We","Th","Fr","Sa","Su"];
    place(anchor,700);

    function monthHTML(v){
      var y=v.getFullYear(), m=v.getMonth();
      var off=(new Date(y,m,1).getDay()+6)%7, dim=new Date(y,m+1,0).getDate();
      var h='<div class="kq-month"><div class="kq-mt">'+v.toLocaleDateString("en-GB",{month:"long",year:"numeric"})+'</div><div class="kq-grid">';
      WD.forEach(function(w){h+='<b>'+w+'</b>';});
      for(var i=0;i<off;i++) h+='<span></span>';
      for(var d=1;d<=dim;d++){
        var dt=new Date(y,m,d), t=dt.getTime(), cls=[];
        if(st.s&&t===st.s.getTime()) cls.push("kq-sel");
        if(st.e&&t===st.e.getTime()) cls.push("kq-sel");
        if(st.s&&st.e&&t>st.s.getTime()&&t<st.e.getTime()) cls.push("kq-in");
        if(t===TODAY.getTime()) cls.push("kq-today");
        h+='<button type="button" class="'+cls.join(" ")+'" data-t="'+t+'"'+(t<cfg.min.getTime()?' disabled':'')+'>'+d+'</button>';
      }
      return h+'</div></div>';
    }
    function render(){
      var v2=new Date(view.getFullYear(),view.getMonth()+1,1);
      var canPrev=view.getTime()>new Date(TODAY.getFullYear(),TODAY.getMonth(),1).getTime();
      panel.innerHTML='<div class="kq-calwrap"><button type="button" class="kq-nav kq-prev" data-n="-1"'+(canPrev?'':' disabled')+' aria-label="Previous month">&#8249;</button>'
        +'<button type="button" class="kq-nav kq-next" data-n="1" aria-label="Next month">&#8250;</button>'
        +'<div class="kq-months">'+monthHTML(view)+monthHTML(v2)+'</div>'
        +(cfg.range?'<div class="kq-hint">'+(st.focus==="end"?"Select your return date":"Select your departure date")+'</div>':'')+'</div>';
      [].forEach.call(panel.querySelectorAll(".kq-nav"),function(b){
        b.addEventListener("click",function(e){e.preventDefault();e.stopPropagation();
          view=new Date(view.getFullYear(),view.getMonth()+parseInt(b.getAttribute("data-n"),10),1); render();});
      });
      [].forEach.call(panel.querySelectorAll(".kq-grid button"),function(b){
        b.addEventListener("click",function(e){
          e.preventDefault(); e.stopPropagation();
          var t=new Date(parseInt(b.getAttribute("data-t"),10));
          if(!cfg.range){ st.s=t; cfg.onChange(t,null); closePanel(); return; }
          if(st.focus==="start"||!st.s){
            st.s=t; if(st.e&&st.e<t) st.e=null; st.focus="end";
            cfg.onChange(st.s,st.e); render();
          } else if(t<st.s){
            st.s=t; st.e=null; cfg.onChange(st.s,null); render();
          } else {
            st.e=t; cfg.onChange(st.s,st.e); closePanel();
          }
        });
      });
    }
    render();
  }

  /* ================= passengers / cabin ================= */
  var CABINS=["Economy","Premium Economy","Business"];
  function paxHTML(){
    var p=state.pax, parts=['<b>'+p.a+' Adult'+(p.a>1?'s':'')+'</b>'];
    if(p.c) parts.push(p.c+' Child'+(p.c>1?'ren':''));
    if(p.i) parts.push(p.i+' Infant'+(p.i>1?'s':''));
    return parts.join(", ")+' in '+esc(state.cabin);
  }
  function openPax(anchor){
    closePanel();
    panel=document.createElement("div"); panel.className="kq-dd kq-paxp";
    document.body.appendChild(panel);
    owner={type:"pax",keep:[anchor]};
    place(anchor,340);
    function row(key,title,sub){
      var p=state.pax, v=p[key];
      var min=key==="a"?1:0;
      var max=key==="i"?p.a:(key==="a"?9-p.c:9-p.a);
      if(key==="i") max=Math.min(p.a,9);
      return '<div class="kq-prow"><div><div class="kq-pt">'+title+'</div><div class="kq-ps">'+sub+'</div></div>'
        +'<div class="kq-step"><button type="button" data-k="'+key+'" data-d="-1"'+(v<=min?' disabled':'')+' aria-label="Fewer '+title+'">&minus;</button>'
        +'<span>'+v+'</span>'
        +'<button type="button" data-k="'+key+'" data-d="1"'+(v>=max?' disabled':'')+' aria-label="More '+title+'">+</button></div></div>';
    }
    function render(){
      var h=row("a","Adults","12 years and over")+row("c","Children","2 – 11 years")+row("i","Infants","Under 2 years, on lap");
      h+='<div class="kq-cab"><div class="kq-pt">Cabin class</div>';
      CABINS.forEach(function(c){ h+='<label><input type="radio" name="kqcab" value="'+esc(c)+'"'+(c===state.cabin?' checked':'')+'><span>'+esc(c)+'</span></label>'; });
      h+='</div>';
      panel.innerHTML=h;
      [].forEach.call(panel.querySelectorAll(".kq-step button"),function(b){
        b.addEventListener("click",function(e){
          e.preventDefault(); e.stopPropagation();
          var k=b.getAttribute("data-k"), d=parseInt(b.getAttribute("data-d"),10), p=state.pax;
          p[k]=p[k]+d;
          if(k==="a" && p.i>p.a) p.i=p.a;
          render(); refresh();
        });
      });
      [].forEach.call(panel.querySelectorAll('input[name="kqcab"]'),function(r){
        r.addEventListener("click",function(){
          /* cabin class is the last choice in the panel: save it and move on to the dates */
          state.cabin=r.value; refresh();
          if(openDates) openDates();
        });
      });
    }
    render();
  }

  /* ================= second row ================= */
  function slotHTML(label,val,icon){
    return (icon?'<div class="input-field__icon"><i class="icon icon-calendar icon-color--grey2" aria-hidden="true"></i></div>':'')
      +'<div class="kq-txt"><span class="kq-lbl">'+label+'</span>'+(val?'<span class="kq-val">'+esc(val)+'</span>':'')+'</div>';
  }
  function makeActivatable(el,fn){
    el.setAttribute("role","button"); el.setAttribute("tabindex","0");
    el.addEventListener("click",function(e){e.preventDefault();e.stopPropagation();fn();});
    el.addEventListener("keydown",function(e){ if(e.key==="Enter"||e.key===" "){e.preventDefault();fn();} });
  }

  function buildRow2(){
    row2=document.createElement("div"); row2.id="kq-row2"; row2.className="kq-row2";
    var pax=document.createElement("div"); pax.className="kq-box kq-pax";
    pax.innerHTML='<span class="kq-lbl kq-small">Passengers / Cabin class</span><span class="kq-val" id="kq-paxval"></span>';
    makeActivatable(pax,function(){ if(owner&&owner.type==="pax") closePanel(); else openPax(pax); });
    var dates=document.createElement("div"); dates.className="kq-box kq-dates";
    dates.innerHTML='<div class="kq-slot" data-k="dep"></div><div class="kq-slot kq-retslot" data-k="ret"></div>';
    row2.appendChild(pax); row2.appendChild(dates);
    row2.appendChild(controls);
    var itin=fieldsEl.querySelector(".itinerary-fields");
    itin.parentNode.insertBefore(row2,itin.nextSibling);
    fieldsEl.classList.add("kq-two-rows");

    extraEl=document.createElement("div"); extraEl.id="kq-extra"; extraEl.className="kq-extra";
    addBtn=document.createElement("button"); addBtn.type="button"; addBtn.className="kq-add"; addBtn.textContent="+ Add another flight";
    addBtn.addEventListener("click",function(e){e.preventDefault();addLeg();refresh();});
    extraEl.appendChild(addBtn);
    fieldsEl.appendChild(extraEl);

    toastEl=document.createElement("div"); toastEl.className="kq-toast"; toastEl.style.display="none";
    fieldsEl.appendChild(toastEl);

    var depSlot=dates.querySelector('[data-k="dep"]'), retSlot=dates.querySelector('[data-k="ret"]');
    function openMain(focus){
      var isRet=trip()==="Return";
      openCal(dates,{range:isRet,start:state.depart,end:isRet?state.ret:null,min:TODAY,
        focus:(isRet&&focus==="end"&&state.depart)?"end":"start",
        onChange:function(s,e){state.depart=s; if(isRet) state.ret=e; refresh();}});
    }
    openDates=function(){ openMain((trip()==="Return"&&state.depart&&!state.ret)?"end":"start"); };
    makeActivatable(depSlot,function(){openMain("start");});
    makeActivatable(retSlot,function(){openMain("end");});
  }

  function addLeg(){
    if(legs.length>=3) return;
    var leg={date:null}; uid++;
    var lk=lookup1.cloneNode(true);
    [].forEach.call(lk.querySelectorAll("input"),function(i,n){
      var nid="kqleg"+uid+"_"+n; var lab=lk.querySelectorAll("label")[n];
      i.id=nid; if(lab) lab.setAttribute("for",nid); i.value=""; i.removeAttribute("placeholder");
    });
    [].forEach.call(lk.querySelectorAll(".isFloating,.hasFocus"),function(x){x.classList.remove("isFloating","hasFocus");});
    var sw=lk.querySelector(".aiport-lookup__swap"); if(sw){sw.setAttribute("disabled","");sw.setAttribute("aria-disabled","true");}
    var fs=lk.querySelectorAll(".airport-lookup__field");
    leg.from=fs[0]; leg.to=fs[1];
    setupField(leg.from); setupField(leg.to);
    leg.from._partner=leg.to; leg.to._partner=leg.from; leg.from._isFrom=true;
    bindSwap(lk,leg.from,leg.to);

    var row=document.createElement("div"); row.className="kq-leg";
    row.appendChild(lk);
    var dbox=document.createElement("div"); dbox.className="kq-box kq-legdate";
    var slot=document.createElement("div"); slot.className="kq-slot"; dbox.appendChild(slot);
    row.appendChild(dbox);
    var x=document.createElement("button"); x.type="button"; x.className="kq-x"; x.setAttribute("aria-label","Remove flight"); x.innerHTML="&times;";
    row.appendChild(x);
    leg.el=row; leg.slot=slot; leg.x=x;

    var prev=legs.length?legs[legs.length-1].to:fields[1];
    if(prev && prev._code) setAirport(leg.from,prev._code);

    makeActivatable(slot,function(){
      var i=legs.indexOf(leg), pd=i===0?state.depart:legs[i-1].date;
      openCal(dbox,{range:false,start:leg.date,min:pd||TODAY,onChange:function(s){leg.date=s;refresh();}});
    });
    x.addEventListener("click",function(e){
      e.preventDefault(); closePanel();
      var i=legs.indexOf(leg); legs.splice(i,1);
      var si=swaps.findIndex(function(s){return s.a===leg.from;}); if(si>=0) swaps.splice(si,1);
      row.remove(); refresh();
    });
    extraEl.insertBefore(row,addBtn);
    legs.push(leg);
  }

  function chain(){
    var isRet=trip()==="Return";
    if(state.depart && state.ret && state.ret<state.depart) state.ret=null;
    if(trip()==="Multi-city"){
      var prev=state.depart;
      legs.forEach(function(l){
        if(l.date && (!prev || l.date<prev)) l.date=null;
        if(l.date) prev=l.date;
      });
    }
  }

  function summary(){
    var t=trip(), p=paxHTML().replace(/<[^>]+>/g,"");
    function nm(f){return f._val;}
    var s=[];
    if(t==="Multi-city"){
      s.push(nm(fields[0])+" \u2192 "+nm(fields[1])+" on "+fmtShort(state.depart));
      legs.forEach(function(l){s.push(nm(l.from)+" \u2192 "+nm(l.to)+" on "+fmtShort(l.date));});
      return t+": "+s.join("; ")+". "+p;
    }
    var r=nm(fields[0])+" \u2192 "+nm(fields[1])+", "+fmt(state.depart);
    if(t==="Return") r+=" \u2013 "+fmt(state.ret);
    return t+": "+r+". "+p;
  }
  function complete(){
    if(!(fields[0]._code&&fields[1]._code&&state.depart)) return false;
    var t=trip();
    if(t==="Return") return !!state.ret;
    if(t==="Multi-city") return legs.length>0 && legs.every(function(l){return l.from._code&&l.to._code&&l.date;});
    return true;
  }

  function refresh(){
    syncSwaps();
    var ready=fields[0]._code&&fields[1]._code;
    if(ready && !row2) buildRow2();
    if(!row2) return;
    var t=trip();
    if(t==="Multi-city" && legs.length===0) addLeg();
    chain();
    row2.querySelector("#kq-paxval").innerHTML=paxHTML();
    var dep=row2.querySelector('[data-k="dep"]'), ret=row2.querySelector('[data-k="ret"]');
    dep.className="kq-slot"+(state.depart?"":" kq-empty");
    dep.innerHTML=slotHTML(t==="Multi-city"?"Flight 1 date":"Depart",state.depart?fmt(state.depart):"",true);
    ret.style.display=(t==="Return")?"":"none";
    ret.className="kq-slot kq-retslot"+(state.ret?"":" kq-empty");
    ret.innerHTML=slotHTML("Return",state.ret?fmt(state.ret):"",false);
    legs.forEach(function(l,i){
      l.slot.className="kq-slot"+(l.date?"":" kq-empty");
      l.slot.innerHTML=slotHTML("Flight "+(i+2)+" date",l.date?fmt(l.date):"",true);
      l.x.style.visibility=legs.length>1?"visible":"hidden";
    });
    extraEl.style.display=(t==="Multi-city")?"flex":"none";
    addBtn.style.display=(legs.length<3)?"":"none";
    syncSwaps();
    var ok=complete();
    if(searchBtn){
      if(ok){searchBtn.removeAttribute("disabled");searchBtn.setAttribute("aria-disabled","false");}
      else {searchBtn.setAttribute("disabled","");searchBtn.setAttribute("aria-disabled","true");}
    }
    if(toastEl) toastEl.style.display="none";
  }

  if(searchForm){
    searchForm.addEventListener("submit",function(e){
      e.preventDefault(); e.stopPropagation();
      if(!complete()) return;
      submitSearch();
    },true);
  }

  /* ================= hand the search to the server ================= */
  function pad2(n){return (n<10?"0":"")+n;}
  function isoDate(d){return d.getFullYear()+"-"+pad2(d.getMonth()+1)+"-"+pad2(d.getDate());}
  function parseISO(s){var p=s.split("-");return new Date(+p[0],+p[1]-1,+p[2]);}
  function searchPayload(){
    var t=trip(), A=fields[0]._code, B=fields[1]._code, L=[{from:A,to:B,date:isoDate(state.depart)}];
    if(t==="Return") L.push({from:B,to:A,date:isoDate(state.ret)});
    if(t==="Multi-city") legs.forEach(function(l){L.push({from:l.from._code,to:l.to._code,date:isoDate(l.date)});});
    return {trip:t==="Return"?"return":t==="Multi-city"?"multi":"oneway",legs:L,pax:state.pax,cabin:state.cabin};
  }
  function showError(msg){ if(toastEl){ toastEl.innerHTML=esc(msg); toastEl.style.display="block"; } }
  var submitting=false;
  function submitSearch(){
    if(submitting) return;
    submitting=true; if(searchBtn) searchBtn.setAttribute("disabled","");
    fetch("/api/search",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(searchPayload())})
      .then(function(r){return r.json().then(function(j){return {ok:r.ok,j:j};});})
      .then(function(x){
        if(x.ok){ location.href=x.j.url; return; }
        submitting=false; refresh(); showError(x.j.error||"The search could not be started.");
      })
      .catch(function(){
        submitting=false; refresh();
        showError("Couldn\u2019t reach the server. Start it with \u201cnpm start\u201d and open http://localhost:3000.");
      });
  }
  /* coming back from the results page (Modify): ask the server for the search and put it back */
  (function prefill(){
    var id=new URLSearchParams(location.search).get("search");
    if(!id) return;
    fetch("/api/search/"+encodeURIComponent(id)).then(function(r){return r.ok?r.json():null;}).then(function(S){
      if(!S||!S.legs||!S.legs.length) return;
      var L=S.legs, tr=S.trip;
      tripLabel.textContent=tr==="return"?"Return":tr==="multi"?"Multi-city":"One way";
      setAirport(fields[0],L[0].from); setAirport(fields[1],L[0].to);
      state.depart=parseISO(L[0].date);
      if(tr==="return"&&L[1]) state.ret=parseISO(L[1].date);
      state.pax={a:S.pax.a,c:S.pax.c,i:S.pax.i};
      if(CABINS.indexOf(S.cabin)>=0) state.cabin=S.cabin;
      refresh();
      if(tr==="multi"){
        for(var i=1;i<L.length;i++){
          if(!legs[i-1]) addLeg();
          var lg=legs[i-1];
          setAirport(lg.from,L[i].from); setAirport(lg.to,L[i].to); lg.date=parseISO(L[i].date);
        }
        refresh();
      }
    }).catch(function(){});
  })();

  /* ================= global close handlers ================= */
  document.addEventListener("mousedown",function(e){
    if(!panel) return;
    if(panel.contains(e.target)) return;
    var keep=(owner&&owner.keep)||[];
    for(var i=0;i<keep.length;i++) if(keep[i]&&keep[i].contains(e.target)) return;
    closePanel();
  },true);
  document.addEventListener("keydown",function(e){ if(e.key==="Escape") closePanel(); });
  window.addEventListener("resize",closePanel);
  /* keep hero text clear of the (now taller) widget */
  var panelEl=widget.querySelector(".panel"), baseH=panelEl?panelEl.getBoundingClientRect().height:0;
  function adjustHero(){
    if(!panelEl) return;
    var extra=Math.max(0,Math.round(panelEl.getBoundingClientRect().height-baseH));
    document.documentElement.style.setProperty("--kq-extra",extra+"px");
  }
  var _refresh=refresh;
  refresh=function(){ _refresh(); adjustHero(); setTimeout(adjustHero,50); };
  window.addEventListener("resize",adjustHero);
  syncSwaps();
}).catch(function(e){ console.error("Could not load airports from the server:",e); });
