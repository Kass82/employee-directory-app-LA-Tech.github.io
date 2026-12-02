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
        async members(workspaceId) { return check(await client.from('workspace_members').select('user_id,role,employee_id,active').eq('workspace_id', workspaceId)); },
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
