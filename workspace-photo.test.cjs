const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const user = '10000000-0000-4000-8000-000000000001';
const session = '20000000-0000-4000-8000-000000000002';
const path = `${user}/${session}/30000000-0000-4000-8000-000000000003.png`;
const jwt = `header.${Buffer.from(JSON.stringify({ session_id: session })).toString('base64url')}.signature`;
function gateway({ allowed = true, authError = false } = {}) {
    let handler, downloads = 0, accessArgs;
    const client = {
        auth: { getUser: async () => ({ data: { user: authError ? null : { id: user } }, error: authError }) },
        rpc: async (name, args) => { assert.equal(name, 'workspace_photo_access'); accessArgs = args; return { data: allowed }; },
        storage: { from: bucket => { assert.equal(bucket, 'workspace-photos'); return { download: async requested => {
            downloads++; assert.equal(requested, path); return { data: new Blob(['fixture'], { type: 'image/png' }) };
        } }; } }
    };
    const source = fs.readFileSync('supabase/functions/workspace-photo/index.ts', 'utf8')
        .replace(/^import .*\n/, '').replace(/: (?:string|number|unknown|Request)/g, '').replace(/\)!/g, ')');
    vm.runInNewContext(source, { createClient: () => client, Deno: { serve: fn => { handler = fn; }, env: { get: () => '' } }, Response, atob, JSON, Date });
    return { call: (body = { path }, token = jwt) => handler(new Request('https://example.com', {
        method: 'POST', headers: token ? { Authorization: `Bearer ${token}` } : {}, body: JSON.stringify(body)
    })), get downloads() { return downloads; }, get args() { return accessArgs; } };
}
test('private photo gateway rejects revoked access before fetching bytes', async () => {
    const g = gateway({ allowed: false });
    assert.equal((await g.call()).status, 403); assert.equal(g.downloads, 0);
    assert.deepEqual(JSON.parse(JSON.stringify(g.args)), { p_user: user, p_session: session, p_path: path });
    assert.equal((await gateway({ authError: true }).call()).status, 401);
    assert.equal((await gateway().call({ path }, '')).status, 401);
});
test('photo gateway returns uncached bytes and rejects arbitrary paths', async () => {
    const g = gateway(); const response = await g.call();
    assert.equal(response.status, 200); assert.equal(await response.text(), 'fixture');
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    assert.equal(response.headers.get('content-type'), 'image/png');
    const bad = gateway(); assert.equal((await bad.call({ path: '../../other-bucket/secret' })).status, 400);
    assert.equal(bad.downloads, 0); assert.equal(bad.args, undefined);
});
