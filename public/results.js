(function(){
  "use strict";
  /* Renders the flight selection page from the data the server injected (window.__KQ__)
     and keeps talking to the server for dates, selections and the trip summary. */
  var S = window.__KQ__;
  function ready(){ document.documentElement.classList.add("kq-ready"); }
  setTimeout(ready,5000);                 /* never leave the page hidden if something goes wrong */
  if(!S){ ready(); return; }

  var id=S.id, trip=S.trip, legs=S.legs, pax=S.pax, AP=S.airports;
  var cur=S.cur, sel=S.selections.slice(), sortKey="cheap";
  var cache={}; cache[cur+"|"+legs[cur].date]=S.initial;

  /* ---------- helpers ---------- */
  var WDL=["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
  var MOL=["January","February","March","April","May","June","July","August","September","October","November","December"];
  function pad(n){return (n<10?"0":"")+n;}
  function pd(s){var p=s.split("-");return new Date(+p[0],+p[1]-1,+p[2]);}
  function iso(d){return d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate());}
  function addDays(d,n){return new Date(d.getFullYear(),d.getMonth(),d.getDate()+n);}
  function long(d){return WDL[d.getDay()]+", "+d.getDate()+" "+MOL[d.getMonth()]+" "+d.getFullYear();}
  function short(d){return WDL[d.getDay()].slice(0,3)+", "+d.getDate()+" "+MOL[d.getMonth()].slice(0,3);}
  function cellLbl(d){return WDL[d.getDay()].slice(0,3)+" "+d.getDate();}
  function hm(m){m=((m%1440)+1440)%1440;return pad(Math.floor(m/60))+":"+pad(m%60);}
  function money(n){return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g,",");}
  function esc(s){return String(s).replace(/[&<>"]/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c];});}
  function durTxt(m){var h=Math.floor(m/60),r=m%60;return h+"h"+(r?" "+r+"min":"");}
  function durLong(m){var h=Math.floor(m/60),r=m%60;return h+" hour"+(h!==1?"s":"")+(r?" and "+r+" minute"+(r!==1?"s":""):"");}
  function uuid(){function h(n){var s="";while(s.length<n)s+=Math.floor(Math.random()*16).toString(16);return s;}return h(8)+"-"+h(4)+"-4"+h(3)+"-a"+h(3)+"-"+h(12);}
  function cityOf(c){return AP[c]?AP[c].city:c;}
  function legTitle(l){return cityOf(l.from)+" to "+cityOf(l.to);}
  var TERM={NBO:"Terminal 1A",CDG:"Terminal 2E"};

  function api(path,opts){
    return fetch(path,opts).then(function(r){
      return r.json().then(function(j){ if(!r.ok) throw new Error(j.error||("HTTP "+r.status)); return j; });
    });
  }
  function post(path,body){return api(path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});}

  /* ---------- DOM handles + card templates (taken from the saved page) ---------- */
  var list=document.querySelector("ol.flights-ordered-list");
  var lis=list.querySelectorAll(":scope > li");
  var TPL0=lis[0].outerHTML, TPL1=lis[1].outerHTML;
  var UU=/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;
  var cellTpl=document.querySelector(".calendar-cell-wrapper").outerHTML;
  var radioGroup=document.querySelector(".radiogroup-container");
  var carousel=document.querySelector("ul.carousel");
  function $(root,sel){return root.querySelector(sel);}
  function setText(root,sel,t){var e=$(root,sel); if(e) e.textContent=t; return e;}

  /* ---------- flight card ---------- */
  function buildCard(f,legIdx){
    var host=document.createElement("div");
    host.innerHTML=(f.stops?TPL1:TPL0).replace(UU,uuid());
    var li=host.firstElementChild, day=pd(f.day), arrDate=addDays(day,f.dayDelta);
    var rib=$(li,".ribbon");
    if(f.seatsEco<=7){ if(rib) rib.textContent=f.seatsEco+" seats left"; } else if(rib) rib.remove();
    setText(li,".bound-departure-datetime",hm(f.depMin));
    setText(li,".bound-arrival-datetime",hm(f.arrMin));
    setText(li,".bound-departure-airport-code",f.from);
    setText(li,".bound-arrival-airport-code",f.to);
    var oldDay=$(li,".bound-arrival-day-indicator"); if(oldDay) oldDay.remove();
    if(f.dayDelta>0){
      var dd=document.createElement("div"); dd.className="refx-caption bound-arrival-day-indicator ng-star-inserted";
      dd.textContent="+"+f.dayDelta+" day"+(f.dayDelta>1?"s":"");
      $(li,".bound-timeline-container").appendChild(dd);
    }
    if(f.stops){
      setText(li,".bound-nb-stop span","1"); setText(li,".bound-stop-text","stop");
      var sc=$(li,".bound-nb-stop-container");
      if(sc) sc.title="Connection in "+cityOf(f.hub)+" ("+f.hub+"), "+durTxt(f.segs[1]);
    } else setText(li,".bound-stop-text","nonstop");
    var dT=TERM[f.from], aT=TERM[f.to], info=$(li,".bound-timeline-airport-info-container");
    if(!dT&&!aT){ if(info) info.remove(); }
    else {
      if(dT) setText(li,".bound-departure-terminal",dT); else { var x=$(li,".bound-departure-terminal-container"); if(x) x.remove(); }
      if(aT) setText(li,".bound-arrival-terminal",aT); else { var y=$(li,".bound-arrival-terminal-container"); if(y) y.remove(); }
    }
    var A=AP[f.from]||{n:f.from}, B=AP[f.to]||{n:f.to};
    setText(li,".sr-origin-destination-terminals","From "+A.n+(dT?" "+dT.toLowerCase():"")+" to "+B.n+(aT?" "+aT.toLowerCase():""));
    setText(li,".sr-departure-time","Departure date: "+long(day)+" at "+hm(f.depMin));
    setText(li,".sr-arrival-time","Arrival date: "+long(arrDate)+" at "+hm(f.arrMin));
    setText(li,".sr-nb-stops",f.stops?"This flight has one stop in "+cityOf(f.hub)+".":"This flight is direct.");
    setText(li,".duration-value",durTxt(f.dur));
    setText(li,".flight-duration",durLong(f.dur));
    var link=$(li,".link-button-label-section .cdk-visually-hidden");
    if(link) link.textContent="Departure Time "+WDL[day.getDay()]+", "+day.getDate()+" "+MOL[day.getMonth()]+" "+hm(f.depMin)+" and Arrival Time "+WDL[arrDate.getDay()]+", "+arrDate.getDate()+" "+MOL[arrDate.getMonth()]+" "+hm(f.arrMin);
    var vals=li.querySelectorAll(".operating-airlines-value");
    if(f.stops){
      var partner=f.ops[1];
      if(!partner){ if(vals[1]) vals[1].remove(); var sp=$(li,".operating-airline-separator"); if(sp) sp.remove(); }
      else if(vals[1]){
        setText(vals[1],".operating-airline-name",partner);
        if(partner!=="Air France"){ var lg=$(vals[1],".operating-airline-logo"); if(lg) lg.remove(); }
      }
    }
    ["eco","business"].forEach(function(k){
      var btn=$(li,".flight-card-button-desktop-view."+k); if(!btn) return;
      var amt=(k==="eco")?f.eco:f.biz;
      var p=$(btn,"[data-amount]"); if(p) p.setAttribute("data-amount",amt);
      setText(btn,".price-amount",money(amt));
      if(k==="business"){ var hid=$(btn,".cdk-visually-hidden"); if(hid) hid.textContent=f.seatsBiz+" seats left"; }
      btn.addEventListener("click",function(e){ e.preventDefault(); e.stopPropagation(); pick(legIdx,f,k,btn); },true);
    });
    return li;
  }

  /* ---------- recap / titles ---------- */
  function updateRecap(){
    var first=legs[0], lastL=legs[legs.length-1], toCode=trip==="return"?first.to:lastL.to;
    var lbl=trip==="return"?"Return":trip==="multi"?"Multi-city":"One way";
    setText(document,".flight-recap-flights-accessibility",lbl+" from "+cityOf(first.from)+" to "+cityOf(toCode));
    setText(document,".flight-recap-flights-partial",cityOf(first.from)+" - "+cityOf(toCode));
    setText(document,".departure-code",first.from);
    setText(document,".destination-code",toCode);
    setText(document,".departure-city",cityOf(first.from));
    setText(document,".destination-city",cityOf(toCode));
    var d0=pd(first.date), dN=pd(lastL.date), ds=short(d0);
    if(trip!=="oneway") ds=short(d0)+" - "+short(dN);
    document.querySelectorAll(".flight-recap-dates .date, .flight-recap-dates .date-small").forEach(function(e){e.textContent=ds;});
    var acc=document.querySelector(".flight-recap-dates-accessibility");
    if(acc) acc.innerHTML="<div>"+(trip==="oneway"?"Depart ":"Dates ")+esc(long(d0))+(trip!=="oneway"?" to "+esc(long(dN)):"")+"</div>";
    var n=pax.a+pax.c+pax.i;
    setText(document,".flight-recap-travelers-number",String(n));
    setText(document,".flight-recap-travelers-passengers",n>1?"Passengers":"Passenger");
    setText(document,".flight-recap-travelers-sr",n+" Passenger"+(n>1?"s":""));
  }
  function updateTitle(){
    var t;
    if(trip==="oneway") t="Please select your departure";
    else if(trip==="return") t=cur===0?"Please select your departure":"Please select your return";
    else t="Please select your flight "+(cur+1)+" of "+legs.length;
    setText(document,".title-container .title",t);
    setText(document,".title-container .subtitle",legTitle(legs[cur]));
  }

  /* ---------- data for the current leg (from the server) ---------- */
  function getLeg(i,cb){
    var key=i+"|"+legs[i].date;
    if(cache[key]) return cb(cache[key]);
    api("/api/search/"+id+"/legs/"+i).then(function(d){ cache[key]=d; cb(d); })
      .catch(function(e){ console.error(e); ready(); });
  }

  /* ---------- date strip ---------- */
  function renderStrip(d){
    var prices=d.strip.map(function(x){return x.price;}), lo=Math.min.apply(null,prices);
    radioGroup.innerHTML="";
    d.strip.forEach(function(x){
      var h=document.createElement("div"); h.innerHTML=cellTpl;
      var li=h.firstElementChild, btn=$(li,".calendar-btn"), dt=pd(x.date);
      setText(li,".calendar-aria-date",long(dt));
      var amt=$(li,"[data-amount]"); if(amt) amt.setAttribute("data-amount",x.price);
      setText(li,".price-amount",money(x.price));
      setText(li,".cell-content-bottom span",cellLbl(dt));
      var isSel=x.date===legs[cur].date;
      btn.classList.toggle("active",isSel); btn.classList.toggle("cheapest",x.price===lo);
      btn.setAttribute("aria-checked",isSel?"true":"false");
      btn.addEventListener("click",function(e){e.preventDefault();setDate(x.date);});
      radioGroup.appendChild(li);
    });
    var act=radioGroup.querySelector(".calendar-btn.active");
    if(act){ var w=act.closest(".calendar-cell-wrapper"); carousel.scrollLeft=w.offsetLeft-(carousel.clientWidth-w.offsetWidth)/2; }
  }
  document.querySelectorAll("refx-carousel .arrow").forEach(function(a){
    a.addEventListener("click",function(){
      carousel.scrollBy({left:(a.classList.contains("left-arrow")?-1:1)*carousel.clientWidth*0.8,behavior:"smooth"});
    });
  });
  function setDate(dISO){
    post("/api/search/"+id+"/date",{leg:cur,date:dISO}).then(function(r){
      legs=r.legs; r.cleared.forEach(function(i){sel[i]=null;}); render();
    }).catch(function(e){ barMsg(e.message); });
  }

  /* ---------- flight list ---------- */
  function sortFlights(arr){
    var a=arr.slice();
    if(sortKey==="fast") a.sort(function(x,y){return x.dur-y.dur||x.eco-y.eco;});
    else if(sortKey==="early") a.sort(function(x,y){return x.depMin-y.depMin;});
    else a.sort(function(x,y){return x.eco-y.eco||x.dur-y.dur;});
    return a;
  }
  function renderList(d){
    var fl=sortFlights(d.flights), l=legs[cur];
    list.innerHTML="";
    fl.forEach(function(f){
      var li=buildCard(f,cur); list.appendChild(li);
      var s=sel[cur];
      if(s && s.f.idx===f.idx){ var b=li.querySelector(".flight-card-button-desktop-view."+s.k); if(b) mark(b); }
    });
    var sr=document.querySelector(".sr-upsell-description");
    if(sr) sr.textContent="Below are "+fl.length+" flights from "+cityOf(l.from)+" to "+cityOf(l.to)+" departing on "+long(pd(l.date))+". Please first select the flight you want to book.";
  }
  function mark(btn){
    document.querySelectorAll(".flight-card-button-desktop-view.kq-picked").forEach(function(b){b.classList.remove("kq-picked");b.setAttribute("aria-selected","false");});
    btn.classList.add("kq-picked"); btn.setAttribute("aria-selected","true");
  }

  /* ---------- selection bar ---------- */
  var bar=document.createElement("div"); bar.className="kq-bar"; bar.innerHTML=
    '<div class="kq-bar-in"><div class="kq-bar-txt"></div><button type="button" class="kq-back">Back</button><button type="button" class="kq-next">Continue</button></div>';
  document.body.appendChild(bar);
  var barTxt=bar.querySelector(".kq-bar-txt"), btnBack=bar.querySelector(".kq-back"), btnNext=bar.querySelector(".kq-next");
  function barMsg(m){ bar.classList.add("on"); document.body.classList.add("kq-hasbar"); barTxt.textContent=m; }

  function pick(i,f,k,btn){
    post("/api/search/"+id+"/select",{leg:i,idx:f.idx,cabin:k}).then(function(r){
      sel[i]={f:f,k:k,price:r.price}; mark(btn); updateBar();
    }).catch(function(e){ barMsg(e.message); });
  }
  function updateBar(){
    var s=sel[cur], last=cur===legs.length-1;
    btnBack.style.display=cur>0?"":"none";
    if(!s && cur===0){ bar.classList.remove("on"); document.body.classList.remove("kq-hasbar"); return; }
    bar.classList.add("on"); document.body.classList.add("kq-hasbar");
    if(s){
      var f=s.f;
      barTxt.innerHTML='<b>'+esc(f.from)+' &rarr; '+esc(f.to)+'</b> &middot; '+esc(short(pd(f.day)))+' &middot; '+hm(f.depMin)+' &ndash; '+hm(f.arrMin)+(f.dayDelta?' (+'+f.dayDelta+')':'')
        +' &middot; '+(s.k==="eco"?"Economy":"Business")+' &middot; <b>KES '+money(s.price)+'</b> <span class="kq-pp">per adult</span>';
      btnNext.disabled=false;
    } else { barTxt.textContent="Select a flight to continue"; btnNext.disabled=true; }
    btnNext.textContent=last?"Review trip":(trip==="return"?"Select return flight":"Select next flight");
  }
  btnBack.addEventListener("click",function(){ if(cur>0){cur--;render();window.scrollTo({top:0,behavior:"smooth"});} });
  btnNext.addEventListener("click",function(){
    if(!sel[cur]) return;
    if(cur<legs.length-1){cur++;render();window.scrollTo({top:0,behavior:"smooth"});}
    else showSummary();
  });

  /* ---------- trip summary (priced by the server) ---------- */
  var ov=document.createElement("div"); ov.className="kq-ov"; ov.style.display="none"; document.body.appendChild(ov);
  function showSummary(){
    api("/api/search/"+id+"/summary").then(function(sum){
      var h='<div class="kq-sum" role="dialog" aria-label="Your trip"><h2>Your trip</h2>';
      sum.legs.forEach(function(x,i){
        var f=x.flight, day=pd(f.day);
        var tag=trip==="oneway"?"Flight":trip==="return"?(i===0?"Outbound":"Return"):"Flight "+(i+1);
        h+='<div class="kq-sleg"><div class="kq-stag">'+tag+'</div><div class="kq-srow"><div><b>'+esc(cityOf(f.from))+' ('+f.from+') &rarr; '+esc(cityOf(f.to))+' ('+f.to+')</b>'
          +'<div class="kq-ssub">'+esc(long(day))+' &middot; '+hm(f.depMin)+' &ndash; '+hm(f.arrMin)+(f.dayDelta?' (+'+f.dayDelta+')':'')+' &middot; '+(f.stops?'1 stop in '+esc(cityOf(f.hub)):'Nonstop')+' &middot; '+durTxt(f.dur)+'</div>'
          +'<div class="kq-ssub">'+esc(f.ops.join(", "))+' &middot; '+(x.cabin==="eco"?"Economy":"Business")+'</div></div><div class="kq-sprice">KES '+money(x.subtotal)+'</div></div></div>';
      });
      var p=sum.pax, parts=[p.a+" adult"+(p.a>1?"s":"")]; if(p.c) parts.push(p.c+" child"+(p.c>1?"ren":"")); if(p.i) parts.push(p.i+" infant"+(p.i>1?"s":""));
      h+='<div class="kq-stotal"><span>Total for '+parts.join(", ")+'</span><b>KES '+money(sum.total)+'</b></div>'
        +'<div class="kq-snote">Estimated fare; children are priced at 75% and infants at 10% of the adult fare. Passenger details and payment are not part of this demo.</div>'
        +'<div class="kq-sbtns"><button type="button" class="kq-sec" data-a="back">Back to results</button><button type="button" class="kq-sec" data-a="modify">Modify search</button><button type="button" class="kq-pri" data-a="go">Continue to passenger details</button></div></div>';
      ov.innerHTML=h; ov.style.display="flex";
      ov.querySelector('[data-a="back"]').onclick=function(){ov.style.display="none";};
      ov.querySelector('[data-a="modify"]').onclick=goModify;
      ov.querySelector('[data-a="go"]').onclick=function(){
        var n=ov.querySelector(".kq-snote"); n.textContent="Passenger details and payment aren\u2019t part of this demo \u2013 your selection stops here."; n.classList.add("kq-warn");
      };
    }).catch(function(e){ barMsg(e.message); });
  }
  ov.addEventListener("click",function(e){ if(e.target===ov) ov.style.display="none"; });
  document.addEventListener("keydown",function(e){ if(e.key==="Escape"){ov.style.display="none";closeMenu();} });

  /* ---------- navigation ---------- */
  function goModify(){ location.href="/?search="+encodeURIComponent(id); }
  document.querySelectorAll("mat-expansion-panel-header").forEach(function(h){
    if(/Modify/.test(h.textContent)){
      h.addEventListener("click",function(e){e.preventDefault();e.stopPropagation();e.stopImmediatePropagation();goModify();},true);
      h.style.cursor="pointer";
    }
  });
  var logo=document.querySelector("button.logo");
  if(logo) logo.addEventListener("click",function(e){e.preventDefault();location.href="/";},true);
  var basket=document.querySelector("button.text-icon-button");
  if(basket) basket.addEventListener("click",function(e){e.preventDefault();e.stopPropagation(); if(sel.length===legs.length&&sel.every(Boolean)) showSummary();},true);

  /* ---------- sort menu ---------- */
  var menuEl=null;
  function closeMenu(){ if(menuEl){menuEl.remove();menuEl=null;} }
  var sortBtn=document.querySelector("refx-upsell-premium-sorting-pres .menu-trigger");
  var SORTS=[["cheap","Cheapest"],["fast","Fastest"],["early","Earliest departure"]];
  if(sortBtn){
    sortBtn.addEventListener("click",function(e){
      e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
      if(menuEl){closeMenu();return;}
      menuEl=document.createElement("div"); menuEl.className="kq-menu";
      menuEl.innerHTML=SORTS.map(function(s){return '<button type="button" data-k="'+s[0]+'"'+(s[0]===sortKey?' class="on"':'')+'>'+s[1]+'</button>';}).join("");
      document.body.appendChild(menuEl);
      var r=sortBtn.getBoundingClientRect();
      menuEl.style.top=(r.bottom+window.pageYOffset+6)+"px";
      menuEl.style.left=Math.max(8,r.right+window.pageXOffset-menuEl.offsetWidth)+"px";
      [].forEach.call(menuEl.querySelectorAll("button"),function(b){
        b.addEventListener("click",function(){
          sortKey=b.getAttribute("data-k");
          var name=SORTS.filter(function(s){return s[0]===sortKey;})[0][1];
          setText(sortBtn,".menu-title-underline",name);
          var srm=sortBtn.parentElement.querySelector(".cdk-visually-hidden"); if(srm) srm.textContent="Sort by. Selected: "+name;
          sortBtn.setAttribute("aria-label","Sort by. Selected: "+name);
          closeMenu(); getLeg(cur,renderList);
        });
      });
    },true);
    document.addEventListener("mousedown",function(e){ if(menuEl && !menuEl.contains(e.target) && !sortBtn.contains(e.target)) closeMenu(); },true);
  }

  /* ---------- go ---------- */
  function render(){
    updateRecap(); updateTitle();
    getLeg(cur,function(d){ renderStrip(d); renderList(d); updateBar(); ready(); });
  }
  render();
})();
