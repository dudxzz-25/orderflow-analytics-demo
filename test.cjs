'use strict';
const assert=require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm');
const elements=new Map();
function element(id){
 if(!elements.has(id))elements.set(id,{id,value:'',innerHTML:'',textContent:'',hidden:false,events:{},insertAdjacentHTML(_,s){this.innerHTML+=s},addEventListener(n,f){this.events[n]=f},checkValidity(){if(id==='horizon')return +this.value>=1&&+this.value<=60;if(['inbound','capacity'].includes(id))return +this.value>=0&&+this.value<=500;return true},get options(){return [...this.innerHTML.matchAll(/<option(?: value="([^"]*)")?>([^<]*)<\/option>/g)].map(m=>({value:m[1]??m[2]}))}});
 return elements.get(id);
}
const document={getElementById:element,querySelectorAll:()=>[]};
const c=vm.createContext({document,console,Intl,Date,Math,Number,String,Array,Set,Map});
for(const [id,v] of Object.entries({inbound:'18',capacity:'32',horizon:'14'}))element(id).value=v;
const evalIn=s=>vm.runInContext(s,c);
if(fs.existsSync('demo-data.js'))evalIn(fs.readFileSync('demo-data.js','utf8'));
evalIn(fs.readFileSync('app.js','utf8'));
if(fs.existsSync('demo-data.js')){
 assert.equal(evalIn('rows.length'),240);
 assert(evalIn('rows.every(r=>r.received===r.accepted+r.rejected && r.received>=0)'));
 assert.equal(evalIn('filtered().length'),120);
 element('domain').value='Finance';evalIn('sourceOptions();render()');
 assert.equal(evalIn('filtered().length'),30);
 element('source').value='FI01';evalIn('render()');
 assert.equal(evalIn('filtered().length'),15);
 evalIn('reset()'); element('search').value='OP02';evalIn('renderExplorer()');
 assert.equal(evalIn('explorer().length'),15);
 element('quality').value='alert';evalIn('renderExplorer()');
 assert(evalIn('explorer().length>0 && explorer().length<15'));
 assert(!element('compare').innerHTML.includes('Unavailable'));
 element('from').value='2026-06-01';evalIn('render()');
 assert(element('compare').innerHTML.includes('Unavailable'));
 assert(evalIn('table([]).includes("No matching")'));
} else {
 assert(evalIn('orders.length>200'));
 assert(evalIn('new Set(orders.map(o=>o.id)).size===orders.length'));
 assert(evalIn('filtered().filter(open).length+filtered().filter(o=>!open(o)).length===filtered().length'));
 element('region').value='North';evalIn('render()');
 assert(evalIn('filtered().length>0 && filtered().length<orders.length && filtered().every(o=>o.region==="North")'));
 element('from').value='2026-07-01';evalIn('render()');
 assert.equal(evalIn('filtered().length'),0);
 evalIn('reset()');element('search').value='ORD-0001';evalIn('renderOrders()');
 assert.equal(evalIn('explore().length'),1);
 assert(evalIn('csv(explore()).split("\\n").length===2'));
 const base=evalIn('filtered().filter(open).length');
 element('inbound').value='8';element('capacity').value='10';element('horizon').value='2';evalIn('simulate()');
 assert(element('sim-metrics').innerHTML.includes('Final backlog</small><strong>'+Math.max(0,base-4).toLocaleString('en-US')+'</strong>'));
 element('capacity').value='-1';evalIn('simulate()');
 assert(element('sim-error').textContent.includes('whole numbers'));
 assert(evalIn('table([]).includes("No matching")'));
}
console.log('PASS: deterministic fixture, reconciliation, filters, generated UI state, empty results and applicable simulation/quality checks.');
