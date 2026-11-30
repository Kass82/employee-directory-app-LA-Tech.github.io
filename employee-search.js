/* Shared, dependency-free employee search for the home and directory views. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.EmployeeSearch=api;})(typeof window!=='undefined'?window:null,function(){
 'use strict';
 const normalize=value=>String(value??'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').trim();
 function tokens(query){return [...String(query??'').slice(0,240).matchAll(/"([^"]+)"|([^\s"]+)/g)].slice(0,16).map(m=>({text:normalize(m[1]||m[2]),phrase:Boolean(m[1])})).filter(t=>t.text);}
 function oneEdit(a,b){
  if(a===b)return true;
  if(Math.abs(a.length-b.length)>1)return false;
  if(a.length===b.length){const different=[];for(let i=0;i<a.length;i++)if(a[i]!==b[i])different.push(i);return different.length===1||(different.length===2&&different[1]===different[0]+1&&a[different[0]]===b[different[1]]&&a[different[1]]===b[different[0]]);}
  if(a.length>b.length)[a,b]=[b,a];
  let i=0;while(i<a.length&&a[i]===b[i])i++;
  return a.slice(i)===b.slice(i+1);
 }
 function fields(e){
  return [[e.name,100],[e.title,80],[e.department,70],[e.email,65],[(Array.isArray(e.skills)?e.skills:[]).filter(s=>typeof s==='string').join(' '),85],[e.location,55],[e.region,50],[e.country,55],[e.team,55],[e.division,50],[e.bio,15],[e.timeZone,35]]
   .map(([value,weight])=>({text:normalize(value),weight})).filter(f=>f.text);
 }
 function matchesFilters(e,filters){
  return Object.entries(filters||{}).every(([key,value])=>{
   if(!value||value==='all')return true;
   const want=normalize(value);
   if(key==='skill')return Array.isArray(e.skills)&&e.skills.some(s=>normalize(s)===want);
   const field=key==='role'?'title':key;
   return normalize(e[field])===want;
  });
 }
 function search(employees,query='',filters={}){
  const terms=tokens(query);
  return (Array.isArray(employees)?employees:[]).filter(e=>e&&matchesFilters(e,filters)).map(employee=>{
   const data=fields(employee);let score=0;
   for(const term of terms){
    let best=0;
    for(const field of data){
     if(field.text===term.text)best=Math.max(best,field.weight+50);
     else if(field.text.startsWith(term.text))best=Math.max(best,field.weight+25);
     else if(field.text.includes(term.text))best=Math.max(best,field.weight);
     else if(!term.phrase&&/^[\p{L}\p{N}]{5,}$/u.test(term.text)){
      if(field.text.split(/[^\p{L}\p{N}]+/u).some(word=>word.length>=4&&oneEdit(word,term.text)))best=Math.max(best,field.weight*.35);
     }
    }
    if(!best)return null;
    score+=best;
   }
   if(terms.length&&normalize(employee.name)===normalize(query))score+=150;
   return {employee,score};
  }).filter(Boolean).sort((a,b)=>b.score-a.score||String(a.employee.name||'').localeCompare(String(b.employee.name||''),undefined,{sensitivity:'base'})||String(a.employee.id).localeCompare(String(b.employee.id)));
 }
 function facets(employees,field){
  const values=new Map();
  for(const e of Array.isArray(employees)?employees:[]){
   const items=field==='skill'?(Array.isArray(e.skills)?e.skills:[]):[e[field==='role'?'title':field]];
   for(const raw of items){if(typeof raw!=='string')continue;const label=raw.trim().replace(/\s+/g,' '),key=normalize(label);if(key&&key!=='tbd'&&!values.has(key))values.set(key,label);}
  }
  return [...values].map(([value,label])=>({value,label})).sort((a,b)=>a.label.localeCompare(b.label,undefined,{sensitivity:'base'}));
 }
 return {normalize,tokens,oneEdit,search,facets};
});
