const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {JSDOM}=require('jsdom');
const Search=require('./employee-search');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const people=[
 {id:'one',name:'Zoë Sample',title:'Engineer',department:'Engineering',email:'zoe@example.com',location:'London',skills:['SQL','Quality Assurance'],bio:'Builds reliable tools.'},
 {id:'two',name:'Alex Example',title:'Developer',department:'engineering',email:'alex@example.com',location:'Paris',skills:['JavaScript'],bio:'Works with engineers.'},
 {id:'three',name:'Taylor Demo',title:'Designer',department:'Design',email:'taylor@example.com',location:'London',skills:['Figma'],bio:'Previously worked on a JavaScript project.'}
];
test('shared search ranks skill and role matches above incidental biography text',()=>{
 assert.equal(Search.search(people,'JavaScript')[0].employee.id,'two');
 assert.equal(Search.search(people,'Engineer')[0].employee.id,'one');
 assert.equal(Search.search(people,'Alex Example')[0].employee.id,'two');
});
test('search trims, ignores case and accents, handles typos and supports exact phrases',()=>{
 assert.equal(Search.search(people,'  ZOE  ')[0].employee.id,'one');
 assert.equal(Search.search(people,'javscript')[0].employee.id,'two');
 assert.equal(Search.search(people,'Engnieer')[0].employee.id,'one');
 assert.deepEqual(Search.search(people,'"quality assurance" london').map(r=>r.employee.id),['one']);
 assert.equal(Search.search(people,'"quality london"').length,0);
 assert.equal(Search.search(people,'zzzzzznomatch').length,0);
 assert.equal(Search.search([], 'anything').length,0);
});
test('filters combine and facets deduplicate department casing without changing source records',()=>{
 const before=JSON.stringify(people);
 assert.deepEqual(Search.search(people,'',{department:'engineering',role:'engineer',location:'london',skill:'sql'}).map(r=>r.employee.id),['one']);
 assert.equal(Search.search(people,'',{location:'london',skill:'javascript'}).length,0);
 assert.equal(Search.facets(people,'department').length,2);
 assert.equal(JSON.stringify(people),before);
});
async function directory(url='https://example.com/directory.html#directory'){
 const w=new JSDOM(fs.readFileSync('directory.html','utf8'),{runScripts:'outside-only',url,pretendToBeVisual:true}).window;
 w.matchMedia=()=>({matches:true,addEventListener(){}});
 w.EmployeeStore={list:async()=>people};
 w.HTMLElement.prototype.scrollIntoView=function(){};
 w.eval(fs.readFileSync('employee-search.js','utf8'));
 w.eval(fs.readFileSync('directory.js','utf8'));
 await tick();return w;
}
const change=(w,id,value)=>{const el=w.document.getElementById(id);el.value=value;el.dispatchEvent(new w.Event(el.tagName==='SELECT'?'change':'input',{bubbles:true}));};
test('directory restores shareable filters and query, then removes individual chips and clears all',async()=>{
 const w=await directory('https://example.com/directory.html?q=javscript&department=engineering&skill=javascript#directory');
 try{
  const d=w.document;
  assert.equal(d.querySelectorAll('#employee-list .employee-card').length,1);
  assert.match(d.querySelector('#employee-list').textContent,/Alex Example/);
  assert.equal(d.querySelector('#skill-filter').value,'javascript');
  assert.equal(d.querySelector('#department-filter').options.length,3);
  const skillChip=d.querySelector('[aria-label="Remove skill filter: JavaScript"]');
  assert.ok(skillChip);skillChip.click();
  assert.equal(d.querySelector('#skill-filter').value,'all');
  assert.equal(new URL(w.location.href).searchParams.has('skill'),false);
  d.querySelector('#clearSearch').click();
  assert.equal(d.querySelectorAll('#employee-list .employee-card').length,3);
  assert.equal(d.querySelector('#search').value,'');
  assert.equal(d.querySelector('#active-search-filters').hidden,true);
  assert.equal(d.querySelector('#location-filter').value,'all');
 }finally{w.close();}
});
test('directory combines role/location/skill and keeps user text safe',async()=>{
 const w=await directory();
 try{
  change(w,'role-filter','engineer');change(w,'location-filter','london');change(w,'skill-filter','sql');
  assert.equal(w.document.querySelectorAll('#employee-list .employee-card').length,1);
  assert.match(w.document.querySelector('#employee-list').textContent,/Zoë Sample/);
  change(w,'search','<img src=x onerror=alert(1)>');
  assert.equal(w.document.querySelector('#active-search-filters img'),null);
  assert.equal(w.document.querySelectorAll('#employee-list .employee-card').length,0);
  assert.match(w.document.querySelector('#employee-list').textContent,/remove one of the active filters/);
 }finally{w.close();}
});
test('home uses the same typo ranking and links to the full matching directory',async()=>{
 const w=new JSDOM(fs.readFileSync('index.html','utf8'),{runScripts:'outside-only',url:'https://example.com/index.html'}).window;
 try{
  w.matchMedia=()=>({matches:true,addEventListener(){}});
  w.EmployeeStore={list:async()=>people};w.HTMLElement.prototype.scrollIntoView=function(){};
  w.eval(fs.readFileSync('employee-search.js','utf8'));w.eval(fs.readFileSync('apple-spotlight.js','utf8'));
  change(w,'spotlight-search','javscript');await tick();
  assert.match(w.document.querySelector('.spotlight-result').textContent,/Alex Example/);
  const all=w.document.querySelector('.spotlight-view-all');assert.ok(all);
  assert.equal(new URL(all.href).searchParams.get('q'),'javscript');
 }finally{w.close();}
});
