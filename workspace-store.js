/* Private workspaces use the same free Supabase project, with separate tables and RLS. */
(function () {
    'use strict';
    const client = window.EmployeeStore?.getClient();
    if (!client) return;
    const check = r => { if (r.error) throw r.error; return r.data; };
    window.WorkspaceStore = Object.freeze({
        async current() { const r = await client.auth.getUser(); return r.error ? null : r.data.user; },
        async signIn(email, password) { return check(await client.auth.signInWithPassword({ email: email.trim().toLowerCase(), password })); },
        signOut() { return window.EmployeeStore.signOut(); },
        onAuthChange(callback) { return window.EmployeeStore.onAuthChange(callback); },
        isSiteOwner() { return window.EmployeeStore.isSiteOwner(); },
        async memberships(userId) { return check(await client.from('workspace_members').select('workspace_id,user_id,role,employee_id,active,workspace:workspaces(id,name)').eq('user_id', userId).eq('active', true)); },
        async people(workspaceId) { return check(await client.from('workspace_people').select('*').eq('workspace_id', workspaceId).order('name')); },
        async members(workspaceId) { return check(await client.from('workspace_members').select('user_id,role,employee_id,active,joined_at').eq('workspace_id', workspaceId)); },
        async markJoined(workspaceId) { return check(await client.rpc('workspace_mark_joined', { p_workspace: workspaceId })); },
        async invitations(workspaceId) { return check(await client.from('workspace_invitations').select('workspace_id,employee_id,email,role,created_at,expires_at,accepted_at,revoked_at').eq('workspace_id', workspaceId)); },
        async cancelInvite(workspaceId, personId) { return check(await client.rpc('workspace_cancel_invite', { p_workspace: workspaceId, p_person: personId })); },
        async previewInvite(token) {
            const r = await client.functions.invoke('accept-workspace-invite', { body: { action: 'preview', token } });
            if (r.error || r.data?.error) throw Error(r.data?.error || 'Invitation unavailable. Ask your company admin for a new link.');
            return r.data;
        },
        async joinInvite(token, password) {
            const r = await client.functions.invoke('accept-workspace-invite', { body: { action: 'accept', token, ...(password ? { password } : {}) } });
            if (r.error || r.data?.error) throw Error(r.data?.error || 'Invitation could not be accepted. Ask your company admin for a new link.');
            if (r.data.session) check(await client.auth.setSession(r.data.session));
            return r.data.workspaceId;
        },
        async downloadPhoto(path) {
            // The gateway checks current access and returns uncached image bytes.
            return check(await client.functions.invoke('workspace-photo', { body: { path } }));
        },
        async uploadPhoto(workspaceId, personId, file) {
            const types = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
            if (!types[file.type] || file.size > 2097152 || !file.size) throw Error('Choose a JPG, PNG, or WebP photo up to 2 MB.');
            const path = `${workspaceId}/${personId}/${crypto.randomUUID()}.${types[file.type]}`;
            check(await client.storage.from('workspace-photos').upload(path, file, { contentType: file.type, upsert: false, cacheControl: '0' }));
            return path;
        },
        async setPhoto(workspaceId, person, path) {
            return check(await client.rpc('workspace_set_photo', { p_workspace: workspaceId, p_person: person.id, p_path: path, p_expected: person.updated_at }));
        },
        async removeUnusedPhoto(path) { if (path) check(await client.storage.from('workspace-photos').remove([path])); },
        async create(name) { return check(await client.rpc('workspace_create', { p_name: name.trim() })); },
        async save(workspaceId, profile, existing) {
            return check(await client.rpc('workspace_save_person', { p_workspace: workspaceId, p_id: existing?.id || null, p_expected: existing?.updated_at || null, p_profile: profile }));
        },
        async import(workspaceId, records) { return check(await client.rpc('workspace_import_people', { p_workspace: workspaceId, p_rows: records })); },
        async revoke(workspaceId, member) { return check(await client.rpc('workspace_set_member', { p_workspace: workspaceId, p_user: member.user_id, p_role: member.role, p_active: false })); },
        async invite(workspaceId, employeeId, role) {
            const r = await client.functions.invoke('invite-workspace-member', { body: { workspaceId, employeeId, role } });
            if (r.error || r.data?.error) throw Error(r.data?.error || 'Invitation could not be created. Check your access and try again.');
            return r.data;
        },
        async acceptInvite(token) { return check(await client.auth.verifyOtp({ token_hash: token, type: 'invite' })); },
        async setPassword(password) {
            if (password.length < 12) throw Error('Use at least 12 characters.');
            return check(await client.auth.updateUser({ password }));
        }
    });
})();
