const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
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
async function ui({ role = 'owner', signedIn = true, query = '' } = {}) {
    const w = new JSDOM(read('workspace.html'), { runScripts: 'outside-only', url: 'https://example.com/workspace.html' + query }).window;
    w.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    w.HTMLDialogElement.prototype.close = function () { this.open = false; };
    let current = signedIn ? { id: 'user-one' } : null, authChanged, saves = [], calls = [];
    const first = { workspace_id: 'company-one', user_id: 'user-one', role, employee_id: 'person-one', active: true, workspace: { id: 'company-one', name: 'Company One' } };
    const second = { ...first, workspace_id: 'company-two', workspace: { id: 'company-two', name: 'Company Two' } };
    const person = { ...row, id: 'person-one', workspace_id: 'company-one', updated_at: '2026-01-01', name: '<img src=x onerror=alert(1)>' };
    w.WorkspaceStore = { current: async () => current, memberships: async () => [first, second], isSiteOwner: async () => role === 'owner', people: async id => { calls.push(id); return [{ ...person, workspace_id: id }]; }, members: async () => [], onAuthChange: fn => { authChanged = fn; }, save: async (ws, record, existing) => { saves.push({ ws, record, existing }); }, signOut: async () => { current = null; }, acceptInvite: async () => {}, setPassword: async () => {}, invite: async () => ({ inviteLink: 'https://example.com/private#invite=secret', existing: false }) };
    w.eval(read('workspace-csv.js')); w.eval(read('workspace.js')); await tick(); await tick();
    return { w, saves, calls, authChanged: () => authChanged(), person };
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
function edge({ role = 'owner', existing = false, banned = false } = {}) {
    let handler, links = 0, attaches = [];
    const owner = '10000000-0000-4000-8000-000000000001', person = '20000000-0000-4000-8000-000000000002', workspace = '30000000-0000-4000-8000-000000000003';
    const account = { id: person, email: 'demo@example.com', ...(banned ? { banned_until: '2099-01-01' } : {}) };
    const client = {
        auth: { getUser: async () => ({ data: { user: { id: owner } } }), admin: {
            listUsers: async () => ({ data: { users: existing ? [account] : [] } }),
            generateLink: async options => { links++; assert.equal(options.type, 'invite'); return { data: { user: account, properties: { hashed_token: 'single-use-test-only' } } }; }
        } },
        from: table => { const chain = { select() { return this; }, eq() { return this; }, async maybeSingle() { return { data: role ? { role, active: true } : null }; }, async single() { return { data: { id: person, email: 'demo@example.com' } }; } }; return chain; },
        rpc: async (name, args) => { assert.equal(name, 'workspace_attach_member'); attaches.push(args); return {}; }
    };
    const source = read('supabase/functions/invite-workspace-member/index.ts').replace(/^import .*\n/, '').replace(/: unknown/g, '').replace(/: Request/g, '').replace(/\)!/g, ')').replace('invitedUser!.id', 'invitedUser.id');
    vm.runInNewContext(source, { createClient: () => client, Deno: { serve: fn => { handler = fn; }, env: { get: () => '' } }, Response, URL, Date });
    return { call: (targetRole = 'employee', token = true) => handler(new Request('https://example.com', { method: 'POST', headers: token ? { Authorization: 'Bearer test-only' } : {}, body: JSON.stringify({ workspaceId: workspace, employeeId: person, role: targetRole }) })), get links() { return links; }, attaches };
}
test('workspace invitation rejects unauthorized roles and banned users before generating credentials', async () => {
    for (const config of [{ role: null }, { role: 'employee' }, { existing: true, banned: true }]) { const e = edge(config); assert.ok((await e.call()).status >= 400); assert.equal(e.links, 0); assert.equal(e.attaches.length, 0); }
    const e = edge({ role: 'admin' }); assert.equal((await e.call('admin')).status, 403); assert.equal(e.links, 0);
    assert.equal((await edge().call('employee', false)).status, 401);
});
test('existing accounts never get impersonation links; new users get only a private single-use invite', async () => {
    const existing = edge({ existing: true }); const response = await existing.call();
    assert.equal(response.status, 200); assert.equal(existing.links, 0); assert.equal(existing.attaches.length, 1);
    assert.equal(new URL((await response.json()).inviteLink).hash, '');
    const fresh = edge(); const invite = await fresh.call(); assert.equal(invite.status, 200); assert.equal(fresh.links, 1);
    const result = await invite.json(); assert.equal(result.existing, false); assert.match(result.inviteLink, /#invite=single-use-test-only$/);
});
