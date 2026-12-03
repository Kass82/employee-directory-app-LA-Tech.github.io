const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');
const { JSDOM } = require('jsdom');
const csv = require('./workspace-csv.js');
const tick = () => new Promise(resolve => setImmediate(resolve));
const read = name => fs.readFileSync(name, 'utf8');
const row = { name: 'Demo Person', title: 'Engineer', department: 'Engineering', email: 'demo@example.com', location: '', bio: '', skills: ['QA', 'API Testing'] };
test('CSV handles BOM, escaped quotes, Unicode, commas and multiline bios', () => {
    const profile = { ...row, name: 'Demo, "Person"', bio: 'First line\nSecond line – سلام' };
    assert.deepEqual(csv.parse(csv.serialize([profile])), [profile]);
    assert.deepEqual(csv.parse('name,title,department,email\r\nDemo,Engineer,Engineering,demo@example.com\r\n')[0].skills, []);
});
test('CSV blocks duplicate emails, malformed headers, bad rows, huge files and oversized skills', () => {
    assert.match(csv.preview(csv.serialize([row, { ...row, email: 'DEMO@example.com' }]), [])[1].error, /already exists/);
    assert.match(csv.preview(csv.serialize([row]), [row])[0].error, /already exists/);
    assert.throws(() => csv.parse('name,name,title,email\nA,B,C,d@example.com'), /once/);
    assert.throws(() => csv.parse('name,title,department,email,user_id\nA,B,C,d@example.com,attack'), /extra/);
    assert.throws(() => csv.parse('name,title,department,email\n"Broken,Engineer,Engineering,a@example.com'), /not closed/);
    assert.throws(() => csv.parse('name,title,department,email\nA,B'), /column count/);
    assert.throws(() => csv.parse(csv.serialize(Array.from({ length: 251 }, (_, i) => ({ ...row, email: `demo${i}@example.com` })))), /250/);
    assert.throws(() => csv.parse('a'.repeat(1048577)), /1 MB/);
    assert.match(csv.validate({ ...row, skills: Array(21).fill('QA') }), /20 skills/);
});
test('CSV export neutralizes formulas including whitespace-prefixed formulas', () => {
    for (const formula of ['=HYPERLINK("evil")', '+SUM(1,2)', ' -1+1', '\t@IMPORT', '\n=1+1']) {
        const result = csv.parse(csv.serialize([{ ...row, name: formula }]));
        assert.equal(result[0].name[0], "'");
    }
});
async function ui({ role = 'owner', signedIn = true, query = '', photo = false, expired = false, joinExisting = false, wrongAccount = false } = {}) {
    const w = new JSDOM(read('workspace.html'), { runScripts: 'outside-only', url: 'https://example.com/workspace.html' + query }).window;
    w.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    w.HTMLDialogElement.prototype.close = function () { this.open = false; };
    let current = signedIn ? { id: 'user-one', email: wrongAccount ? 'other@example.com' : 'demo@example.com' } : null, authChanged, saves = [], calls = [], photoWrites = [], joins = [], urls = [], revoked = [];
    w.URL.createObjectURL = () => { const url = 'blob:fixture-' + urls.length; urls.push(url); return url; }; w.URL.revokeObjectURL = url => revoked.push(url);
    const first = { workspace_id: 'company-one', user_id: 'user-one', role, employee_id: 'person-one', active: true, workspace: { id: 'company-one', name: 'Company One' } };
    const second = { ...first, workspace_id: 'company-two', workspace: { id: 'company-two', name: 'Company Two' } };
    const person = { ...row, ...(photo ? { photo_path: 'company-one/person-one/photo.png' } : {}), id: 'person-one', workspace_id: 'company-one', updated_at: '2026-01-01', name: '<img src=x onerror=alert(1)>' };
    w.WorkspaceStore = { previewInvite: async () => { if (expired) throw Error('Invitation expired or replaced'); return { email: 'demo@example.com', company: 'Company One', role: 'employee', existing: joinExisting }; }, joinInvite: async token => { joins.push(token); current = { id:'user-one', email:'demo@example.com' }; return 'company-one'; }, signIn: async email => { current = { id:'user-one', email }; }, uploadPhoto: async () => 'company-one/person-one/new.png', setPhoto: async (ws, person, path) => { photoWrites.push({ws,person,path}); return {...person,photo_path:path,updated_at:'2026-02-01'}; }, removeUnusedPhoto: async () => {}, downloadPhoto: async () => new w.Blob(['fixture'],{type:'image/png'}), current: async () => current, memberships: async () => [first, second], isSiteOwner: async () => role === 'owner', people: async id => { calls.push(id); return [{ ...person, workspace_id: id }]; }, members: async () => [], invitations: async () => [], onAuthChange: fn => { authChanged = fn; }, save: async (ws, record, existing) => { saves.push({ ws, record, existing }); }, signOut: async () => { current = null; }, acceptInvite: async () => {}, setPassword: async () => {}, invite: async () => ({ inviteLink: 'https://example.com/private#invite=secret', existing: false }) };
    w.eval(read('workspace-csv.js')); w.eval(read('workspace.js')); await tick(); await tick();
    return { w, saves, calls, photoWrites, joins, urls, revoked, authChanged: () => authChanged(), person };
}
test('workspace UI hides private data before authentication and renders profile text safely', async () => {
    const anonymous = await ui({ signedIn: false });
    try { assert.equal(anonymous.w.document.getElementById('ws-app').hidden, true); assert.equal(anonymous.w.document.getElementById('ws-login').hidden, false); assert.equal(anonymous.calls.length, 0); } finally { anonymous.w.close(); }
    const s = await ui();
    try { const d = s.w.document; assert.equal(d.querySelector('#ws-people img'), null); assert.match(d.getElementById('ws-people').textContent, /<img/); assert.equal(d.getElementById('ws-app').hidden, false); s.authChanged(); assert.equal(d.getElementById('ws-app').hidden, true); assert.equal(d.getElementById('ws-people').children.length, 0); await tick(); } finally { s.w.close(); }
});
test('employees edit only their own allowed fields; changing workspace clears private dialogs', async () => {
    const s = await ui({ role: 'employee' });
    try {
        const d = s.w.document;
        assert.ok([...d.querySelectorAll('[data-manager]')].every(e => e.hidden));
        d.getElementById('ws-my-profile').querySelector('button').click();
        assert.equal(d.getElementById('ws-person-name').disabled, true);
        d.getElementById('ws-person-bio').value = 'I can help with QA';
        d.getElementById('ws-person-form').dispatchEvent(new s.w.Event('submit', { cancelable: true })); await tick(); await tick();
        assert.equal(s.saves.length, 1); assert.equal(s.saves[0].record.bio, 'I can help with QA');
        assert.equal('email' in s.saves[0].record, false); assert.equal('department' in s.saves[0].record, false);
        d.getElementById('ws-my-profile').querySelector('button').click();
        d.getElementById('ws-company').value = 'company-two'; d.getElementById('ws-company').dispatchEvent(new s.w.Event('change'));
        assert.equal(d.getElementById('ws-editor').open, false); assert.equal(d.getElementById('ws-person-bio').value, '');
        await tick(); await tick(); assert.equal(s.calls.at(-1), 'company-two');
    } finally { s.w.close(); }
});
test('invite credentials are removed from the address and password setup gates private screens', async () => {
    const s = await ui({ query: '#invite=test-only-token' });
    try { assert.equal(s.w.location.hash, ''); assert.equal(s.w.document.getElementById('ws-password-setup').hidden, false); assert.equal(s.w.document.getElementById('ws-app').hidden, true); } finally { s.w.close(); }
});
test('tracked invitation requires acceptance and new-account password confirmation before exposing a workspace', async () => {
    const s = await ui({signedIn:false,query:'#join='+'a'.repeat(64)});
    try {
        const d=s.w.document; assert.equal(s.w.location.hash,''); assert.equal(d.getElementById('ws-app').hidden,true); assert.equal(d.getElementById('ws-join-panel').hidden,false); assert.equal(s.calls.length,0);
        d.getElementById('ws-join-password').value='test-password-fixture'; d.getElementById('ws-join-confirm').value='different';
        d.getElementById('ws-join-form').dispatchEvent(new s.w.Event('submit',{cancelable:true})); await tick(); assert.equal(s.joins.length,0);
        d.getElementById('ws-join-confirm').value='test-password-fixture';d.getElementById('ws-join-form').dispatchEvent(new s.w.Event('submit',{cancelable:true}));await tick();await tick();
        assert.equal(s.joins.length,1);assert.equal(d.getElementById('ws-app').hidden,false);assert.equal(d.getElementById('ws-join-panel').hidden,true);
    } finally {s.w.close();}
});
test('wrong-account and expired invitations never load company data', async () => {
    const wrong=await ui({wrongAccount:true,query:'#join='+'a'.repeat(64)});
    try {const d=wrong.w.document;assert.equal(d.getElementById('ws-join-switch').hidden,false);assert.equal(d.getElementById('ws-join-form').hidden,true);assert.equal(wrong.calls.length,0);}finally{wrong.w.close();}
    const expired=await ui({expired:true,query:'#join='+'a'.repeat(64)});
    try {assert.match(expired.w.document.getElementById('ws-status').textContent,/expired/);assert.equal(expired.calls.length,0);}finally{expired.w.close();}
});
test('private photo changes preserve the profile version and clear cached image URLs on auth change',async()=>{
    const s=await ui({role:'employee',photo:true});
    try{
        const d=s.w.document;await tick();assert.ok(s.urls.length>0);d.getElementById('ws-my-profile').querySelector('button').click();
        Object.defineProperty(d.getElementById('ws-photo-file'),'files',{configurable:true,value:[new s.w.File(['fixture'],'photo.png',{type:'image/png'})]});
        d.getElementById('ws-upload-photo').click();await tick();await tick();assert.equal(s.photoWrites.length,1);assert.equal(s.photoWrites[0].ws,'company-one');
        d.getElementById('ws-person-form').dispatchEvent(new s.w.Event('submit',{cancelable:true}));await tick();await tick();assert.equal(s.saves[0].existing.updated_at,'2026-02-01');
        const before=s.revoked.length;s.authChanged();assert.ok(s.revoked.length>before);assert.equal(d.getElementById('ws-photo-preview').children.length,0);await tick();await tick();
    }finally{s.w.close();}
});
function edge({ role = 'owner', banned = false } = {}) {
    let handler, links = 0, issues = [];
    const owner = '10000000-0000-4000-8000-000000000001', person = '20000000-0000-4000-8000-000000000002', workspace = '30000000-0000-4000-8000-000000000003';
    const client = {
        auth: { getUser: async () => ({ data: { user: { id: owner, ...(banned ? { banned_until: '2099-01-01' } : {}) } } }), admin: { generateLink: async () => { links++; throw Error('Never mint Auth links'); } } },
        from: table => { const chain = { select() { return this; }, eq() { return this; }, async maybeSingle() { return { data: role ? { role, active: true } : null }; }, async single() { return { data: { id: person, email: 'demo@example.com' } }; } }; return chain; },
        rpc: async (name, args) => { assert.equal(name, 'workspace_issue_invite'); issues.push(args); return {}; }
    };
    const source = read('supabase/functions/invite-workspace-member/index.ts').replace(/^import .*\n/, '').replace(/: unknown/g, '').replace(/: Request/g, '').replace(/\)!/g, ')');
    vm.runInNewContext(source, { createClient: () => client, Deno: { serve: fn => { handler = fn; }, env: { get: () => '' } }, Response, URL, Date, crypto: webcrypto, TextEncoder, Uint8Array });
    return { call: (targetRole = 'employee', token = true) => handler(new Request('https://example.com', { method: 'POST', headers: token ? { Authorization: 'Bearer test-only' } : {}, body: JSON.stringify({ workspaceId: workspace, employeeId: person, role: targetRole }) })), get links() { return links; }, issues };
}
test('workspace invitation rejects unauthorized roles and banned callers before issuing links', async () => {
    for (const config of [{ role: null }, { role: 'employee' }, { banned: true }]) { const e = edge(config); assert.ok((await e.call()).status >= 400); assert.equal(e.links, 0); assert.equal(e.issues.length, 0); }
    const e = edge({ role: 'admin' }); assert.equal((await e.call('admin')).status, 403); assert.equal(e.links, 0);
    assert.equal((await edge().call('employee', false)).status, 401);
});
test('new workspace invitations store only a hash and never mint Auth credentials', async () => {
    const e = edge(); const response = await e.call(); assert.equal(response.status, 200); assert.equal(e.links, 0);
    const data = await response.json(), token = new URL(data.inviteLink).hash.slice('#join='.length);
    assert.match(token, /^[a-f0-9]{64}$/); assert.equal(e.issues.length, 1); assert.match(e.issues[0].p_hash, /^[a-f0-9]{64}$/); assert.notEqual(token,e.issues[0].p_hash);
    assert.ok(new Date(data.expiresAt)>new Date());
});
function acceptEdge({ existing = true, signedIn = true, wrongEmail = false, valid = true, consumed = false } = {}) {
    let handler, created = 0, passwordLogins = 0, accepted = 0;
    const account = { id:'user-fixture', email:'demo@example.com' };
    const admin = {
        auth:{getUser:async()=>({data:{user:signedIn?{...account,email:wrongEmail?'other@example.com':account.email}:null}}),admin:{listUsers:async()=>({data:{users:existing?[account]:[]}}),createUser:async data=>{created++;assert.equal(data.email,'demo@example.com');assert.equal(data.email_confirm,true);return {data:{user:account}};},generateLink:()=>{throw Error('Existing-account takeover');},updateUserById:()=>{throw Error('Password reset forbidden');}}},
        rpc:async(name,args)=>name==='workspace_invite_details'?{data:valid?[{workspace_id:'company',employee_id:'person',email:'demo@example.com',role:'employee',company_name:'Demo Company'}]:[]}:(accepted++, consumed?{error:{message:'Used'}}:{data:'company'})
    };
    const pub={auth:{signInWithPassword:async data=>{passwordLogins++;assert.equal(data.email,'demo@example.com');return {data:{session:{access_token:'user-session-only',refresh_token:'user-refresh-only'}}}}}};
    const source=read('supabase/functions/accept-workspace-invite/index.ts').replace(/^import .*\n/,'').replace(/: unknown/g,'').replace(/: Request/g,'').replace(/\)!/g,')').replace('user!.id','user.id');
    vm.runInNewContext(source,{createClient:(url,key)=>key==='SUPABASE_SERVICE_ROLE_KEY'?admin:pub,Deno:{serve:fn=>{handler=fn},env:{get:key=>key}},Response,Date,crypto:webcrypto,TextEncoder,Uint8Array});
    return {call:(action='accept',password)=>handler(new Request('https://example.com',{method:'POST',headers:signedIn?{Authorization:'Bearer test-only'}:{},body:JSON.stringify({token:'a'.repeat(64),action,password})})),get created(){return created},get passwordLogins(){return passwordLogins},get accepted(){return accepted}};
}
test('acceptance requires the existing account session and cannot change its password', async()=>{
    for(const options of [{signedIn:false},{wrongEmail:true}]){const e=acceptEdge(options);assert.ok((await e.call('accept','ignored-password')).status>=400);assert.equal(e.created,0);assert.equal(e.passwordLogins,0);assert.equal(e.accepted,0)}
    const e=acceptEdge();const response=await e.call();assert.equal(response.status,200);const data=await response.json();assert.equal(data.workspaceId,'company');assert.equal(data.session,undefined);assert.equal(e.created,0);assert.equal(e.passwordLogins,0);
});
test('new accounts require a valid private invitation and their own strong password',async()=>{
    const invalid=acceptEdge({existing:false,signedIn:false,valid:false});assert.equal((await invalid.call('accept','strong-password-fixture')).status,410);assert.equal(invalid.created,0);
    const weak=acceptEdge({existing:false,signedIn:false});assert.equal((await weak.call('accept','short')).status,400);assert.equal(weak.created,0);
    const fresh=acceptEdge({existing:false,signedIn:false});const response=await fresh.call('accept','strong-password-fixture');assert.equal(response.status,200);const data=await response.json();assert.equal(data.session.access_token,'user-session-only');assert.equal(fresh.created,1);assert.equal(fresh.passwordLogins,1);assert.equal(fresh.accepted,1);
    const preview=acceptEdge({existing:false,signedIn:false});assert.equal((await preview.call('preview')).status,200);assert.equal(preview.created,0);assert.equal(preview.accepted,0);
});
