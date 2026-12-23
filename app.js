"use strict";
const $=id=>document.getElementById(id), stages=["Received","Picking","Packed","Dispatched","Completed"], regions=["North","Central","South"], categories=["Ambient","Chilled","Household"], snapshot="2026-06-30";
const days=Array.from({length:21},(_,i)=>"2026-06-"+String(i+10).padStart(2,"0"));
function rng(seed){return()=>{seed=(1664525*seed+1013904223)>>>0;return seed/4294967296}}
const random=rng(82417),pick=a=>a[Math.floor(random()*a.length)],age=d=>Math.round((Date.parse(snapshot)-Date.parse(d))/86400000),usd=n=>new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",maximumFractionDigits:0}).format(n),fmt=n=>n.toLocaleString("en-US");
let orders=[],next=1;
for(const date of days){const n=12+Math.floor(random()*20);for(let i=0;i<n;i++){
 const a=age(date),r=random(),completed=r<Math.min(.91,.18+a*.042);
 const stage=completed?"Completed":stages[Math.floor(random()*4)];
 orders.push({id:"ORD-"+String(next++).padStart(4,"0"),date,customer:"Customer "+String(1+Math.floor(random()*85)).padStart(3,"0"),region:pick(regions),category:pick(categories),stage,amount:Math.round(45+random()*4200),units:1+Math.floor(random()*180),age:a});
}}
const titles={overview:["Fulfillment overview","Order backlog, throughput and aging at a glance."],orders:["Order explorer","Search individual synthetic orders and export filtered records."],simulation:["What-if simulator","Test operational capacity against future incoming demand."],method:["Metric dictionary","Understand the definitions behind every indicator."]};
const open=o=>o.stage!=="Completed",sum=(a,f)=>a.reduce((s,x)=>s+f(x),0);
function filtered(){return orders.filter(o=>(!$("from").value||o.date>=$("from").value)&&(! $("to").value||o.date<=$("to").value)&&(!$("region").value||o.region===$("region").value)&&(!$("category").value||o.category===$("category").value))}
const metric=(name,value,detail)=>'<div class="metric"><small>'+name+'</small><strong>'+value+'</strong><span>'+detail+'</span></div>';
function table(rows){return '<table><thead><tr>'+["Order","Issued","Customer","Region","Category","Stage","Age (days)","Order value"].map(x=>"<th>"+x+"</th>").join("")+'</tr></thead><tbody>'+rows.map(o=>'<tr><td><b>'+o.id+'</b></td><td>'+o.date+'</td><td>'+o.customer+'</td><td>'+o.region+'</td><td>'+o.category+'</td><td><span class="tag '+(o.stage==="Completed"?"":o.age>7?"warn":"neutral")+'">'+o.stage+'</span></td><td class="num">'+o.age+'</td><td class="num">'+usd(o.amount)+'</td></tr>').join("")+'</tbody></table>'+(rows.length?"":'<div class="empty">No matching orders.</div>')}
function explore(){const q=$("search").value.toLowerCase().trim(),s=$("state").value;return filtered().filter(o=>(!s||s===o.stage)&&(!q||(o.id+" "+o.customer).toLowerCase().includes(q))).sort((a,b)=>b.age-a.age||a.id.localeCompare(b.id))}
function renderOrders(){let rows=explore();$("count").textContent=fmt(rows.length)+" matching orders";$("order-table").innerHTML=table(rows)}
function render(){const a=filtered(),pending=a.filter(open),completed=a.length-pending.length,aged=pending.filter(o=>o.age>7).length;
 $("scope").textContent="Fixed synthetic snapshot · June 30, 2026 | "+fmt(a.length)+" matching orders";
 $("metrics").innerHTML=metric("Orders issued",fmt(a.length),"Matching issue-date cohort")+metric("Open orders",fmt(pending.length),aged+" aged over 7 days")+metric("Completion rate",a.length?(completed/a.length*100).toFixed(1)+"%":"—",completed+" completed orders")+metric("Open order value",usd(sum(pending,o=>o.amount)),"Outstanding order amounts");
 const by=days.filter(d=>(!$("from").value||d>=$("from").value)&&(!$("to").value||d<=$("to").value)).map(d=>{const f=a.filter(o=>o.date===d),p=f.filter(open).length;return {d,n:f.length,c:f.length-p,p}}),max=Math.max(1,...by.map(x=>x.n));
 $("trend").innerHTML=by.map((x,i)=>'<div class="day" title="'+x.d+': '+x.n+' issued, '+x.c+' completed, '+x.p+' open">'+[x.n,x.c,x.p].map(v=>'<i style="height:'+v/max*100+'%"></i>').join("")+(i%4===0?'<span>'+x.d.slice(8)+'</span>':"")+'</div>').join("")||'<div class="empty">No dates selected.</div>';
 $("pipeline").innerHTML=stages.map(s=>{const n=a.filter(o=>o.stage===s).length;return '<div class="barrow"><span>'+s+'</span><div class="track"><i style="width:'+(a.length?n/a.length*100:0)+'%"></i></div><b>'+n+'</b></div>'}).join("");
 $("oldest").innerHTML=table(pending.sort((a,b)=>b.age-a.age||b.amount-a.amount).slice(0,10));renderOrders();simulate();
}
function simulate(){const entries=["inbound","capacity","horizon"].map(id=>$(id)),values=entries.map(e=>Number(e.value));
 if(entries.some((e,i)=>!e.value||!e.checkValidity()||!Number.isInteger(values[i]))){$("sim-error").textContent="Enter whole numbers within the specified limits.";$("sim-metrics").innerHTML="";$("sim-bars").innerHTML="";$("sim-table").innerHTML="";return}
 $("sim-error").textContent="";const [incoming,capacity,horizon]=values,initial=filtered().filter(open).length;let backlog=initial,processed=0,out=[];
 for(let d=1;d<=horizon;d++){let n=Math.min(backlog+incoming,capacity);processed+=n;backlog=backlog+incoming-n;out.push({d,n,backlog})}
 $("sim-metrics").innerHTML=metric("Initial backlog",fmt(initial),"Filtered baseline")+metric("Final backlog",fmt(backlog),"After "+horizon+" days")+metric("Processed",fmt(processed),"Simulated total output")+metric("Net change",(backlog-initial>0?"+":"")+fmt(backlog-initial),"Final minus initial");
 const max=Math.max(1,initial,...out.map(x=>x.backlog));$("sim-bars").innerHTML=out.filter((_,i)=>i===0||i===out.length-1||i%Math.max(1,Math.ceil(horizon/7))===0).map(x=>'<div class="barrow"><span>Day '+x.d+'</span><div class="track"><i style="width:'+x.backlog/max*100+'%"></i></div><b>'+x.backlog+'</b></div>').join("");
 $("sim-table").innerHTML='<table><thead><tr><th>Day</th><th>Processed</th><th>Remaining</th></tr></thead><tbody>'+out.map(x=>'<tr><td>'+x.d+'</td><td>'+x.n+'</td><td>'+x.backlog+'</td></tr>').join("")+'</tbody></table>';
}
function view(name){document.querySelectorAll(".view").forEach(el=>el.hidden=el.id!==name);document.querySelectorAll("nav button").forEach(el=>el.classList.toggle("active",el.dataset.view===name));[$("title").textContent,$("subtitle").textContent]=titles[name]}
function csv(rows){const cols=["id","date","customer","region","category","stage","amount","units","age"];return [cols.join(","),...rows.map(o=>cols.map(c=>'"'+String(o[c]).replaceAll('"','""')+'"').join(","))].join("\n")}
function download(content,name){const url=URL.createObjectURL(new Blob([content],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function reset(){ $("from").value=days[0];$("to").value=snapshot;$("region").value="";$("category").value="";$("search").value="";$("state").value="";render()}
document.querySelectorAll("nav button").forEach(b=>b.addEventListener("click",()=>view(b.dataset.view)));["from","to","region","category"].forEach(id=>$(id).addEventListener("change",render));$("reset").addEventListener("click",reset);$("search").addEventListener("input",renderOrders);$("state").addEventListener("change",renderOrders);$("go-orders").addEventListener("click",()=>view("orders"));$("export").addEventListener("click",()=>download(csv(explore()),"synthetic-orders.csv"));$("run").addEventListener("click",simulate);reset();
