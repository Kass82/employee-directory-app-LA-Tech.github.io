(function () {
    'use strict';
    const store = window.WorkspaceStore, csv = window.WorkspaceCSV;
    const $ = id => document.getElementById(id);
    const status = message => { $('ws-status').textContent = message; };
    const editor = $('ws-editor'), inviteDialog = $('ws-invite-dialog');
    let user = null, memberships = [], active = null, people = [], members = [], generation = 0;
    let editing = null, inviting = null, preview = [], previewWorkspace = null, invitePending = false, saving = false;
    let setupPassword = false, inviteBusy = false, currentTab = 'people', fileRequest = 0;
    const manager = () => ['owner', 'admin'].includes(active?.role);
    function node(tag, text, className) { const e = document.createElement(tag); if (text != null) e.textContent = text; if (className) e.className = className; return e; }
    function action(label, handler) { const button = node('button', label); button.type = 'button'; button.addEventListener('click', handler); return button; }
    function message(error) {
        if (error?.code === '23505') return 'This email is already in the workspace. Existing profiles were not overwritten.';
        return error?.message || 'This action could not be completed. Try again.';
    }
    function clearPreview() {
        ++fileRequest;
        preview = []; previewWorkspace = null; $('ws-csv').value = '';
        $('ws-import-preview').hidden = true; $('ws-import-rows').replaceChildren(); $('ws-confirm-import').disabled = true;
    }
    function clearInvite() { $('ws-invite-link').value = ''; $('ws-invite-result').hidden = true; }
    function clearPrivate() {
        active = null; people = []; members = []; editing = null; inviting = null;
        $('ws-app').hidden = true; $('ws-create-panel').hidden = true; $('ws-empty').hidden = true;
        $('ws-people').replaceChildren(); $('ws-members').replaceChildren(); $('ws-my-profile').replaceChildren();
        $('ws-company').replaceChildren(); $('ws-person-form').reset(); clearPreview(); clearInvite();
        if (editor.open) editor.close(); if (inviteDialog.open) inviteDialog.close();
    }
    function tab(name) {
        if (!active || (!manager() && ['import', 'members'].includes(name))) return;
        currentTab = name;
        document.querySelectorAll('[data-panel]').forEach(p => { p.hidden = p.dataset.panel !== name; });
        document.querySelectorAll('[data-tab]').forEach(b => { if (b.dataset.tab === name) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    }
    function renderPeople() {
        const query = $('ws-search').value.trim().toLowerCase(), department = $('ws-department').value;
        const matches = people.filter(p => (!department || p.department === department) && query.split(/\s+/).filter(Boolean).every(word => [p.name, p.title, p.department, p.email, p.location, p.bio, ...(p.skills || [])].join(' ').toLowerCase().includes(word)));
        $('ws-count').textContent = `${people.length} ${people.length === 1 ? 'PERSON' : 'PEOPLE'} · MEMBERS ONLY`;
        $('ws-result-count').textContent = `Showing ${matches.length} of ${people.length} people`;
        const cards = matches.map(person => {
            const card = node('article', null, 'ws-card');
            card.append(node('div', person.name.trim().split(/\s+/).slice(0, 2).map(s => s[0]).join('').toUpperCase(), 'ws-avatar'), node('h3', person.name), node('p', `${person.title} · ${person.department}`));
            if (person.location) card.append(node('p', person.location));
            if (person.bio) card.append(node('p', person.bio));
            const tags = node('div', null, 'ws-tags'); (person.skills || []).forEach(skill => tags.append(node('span', skill))); card.append(tags);
            const email = node('a', person.email); email.href = 'mailto:' + encodeURIComponent(person.email); card.append(email);
            const buttons = node('div', null, 'ws-actions');
            if (manager() || active.employee_id === person.id) buttons.append(action('Edit profile', () => edit(person)));
            if (manager()) buttons.append(action('Invite / manage access', () => invite(person)));
            if (buttons.childElementCount) card.append(buttons);
            return card;
        });
        $('ws-people').replaceChildren(...cards);
        if (!cards.length) $('ws-people').append(node('p', people.length ? 'No matches. Try another search or department.' : 'Your directory is ready. Add a teammate or import your employee CSV to get started.', 'ws-blank'));
    }
    function renderMembers() {
        $('ws-members').replaceChildren(...members.map(member => {
            const person = people.find(p => p.id === member.employee_id);
            const row = node('div', null, 'ws-member'), info = node('div');
            info.append(node('strong', person?.name || (member.role === 'owner' ? 'Workspace owner' : 'Team member')), node('p', `${member.role} · ${member.active ? 'Active' : 'Access revoked'}`));
            row.append(info);
            if (member.active && member.user_id !== user.id && member.role !== 'owner' && (active.role === 'owner' || member.role === 'employee')) {
                row.append(action('Revoke access', async event => {
                    const button = event.currentTarget; button.disabled = true;
                    try { await store.revoke(active.workspace_id, member); await refresh(); status('Workspace access revoked.'); }
                    catch (error) { status(message(error)); button.disabled = false; }
                }));
            }
            return row;
        }));
    }
    async function refresh(preferred) {
        const ticket = ++generation, previous = preferred || active?.workspace_id || new URLSearchParams(location.search).get('workspace');
        clearPrivate(); $('ws-login').hidden = true; $('ws-password-setup').hidden = true;
        try {
            user = await store.current(); if (ticket !== generation) return;
            $('ws-sign-out').hidden = !user;
            if (!user) { $('ws-login').hidden = false; status('Sign in to open your company workspace.'); return; }
            if (setupPassword) { $('ws-password-setup').hidden = false; status('Invitation accepted. Set your password to continue.'); return; }
            const [list, siteOwner] = await Promise.all([store.memberships(user.id), store.isSiteOwner()]);
            if (ticket !== generation) return;
            memberships = list.filter(m => m.workspace);
            $('ws-create-panel').open = !memberships.length;
            $('ws-create-panel').hidden = !siteOwner;
            if (!memberships.length) { $('ws-empty').hidden = siteOwner; status(siteOwner ? 'Create your first private company workspace.' : 'No company workspace is linked to this account.'); return; }
            active = memberships.find(m => m.workspace_id === previous) || memberships[0];
            const selected = active.workspace_id;
            const [profiles, access] = await Promise.all([store.people(selected), store.members(selected)]);
            if (ticket !== generation) return;
            people = profiles; members = access;
            $('ws-company').replaceChildren(...memberships.map(m => { const option = node('option', m.workspace.name); option.value = m.workspace_id; return option; }));
            $('ws-company').value = selected; $('ws-role').textContent = `Signed in as ${active.role}`;
            document.querySelectorAll('[data-manager]').forEach(e => { e.hidden = !manager(); });
            const departments = [...new Set(people.map(p => p.department))].sort((a, b) => a.localeCompare(b));
            $('ws-department').replaceChildren(new Option('All departments', ''), ...departments.map(d => new Option(d, d)));
            $('ws-search').value = ''; renderPeople(); renderMembers();
            const mine = people.find(p => p.id === active.employee_id);
            $('ws-my-profile').replaceChildren(mine ? action('Edit my profile', () => edit(mine)) : node('p', manager() ? 'Your account manages this workspace. Add a separate employee profile if you want to appear in the directory.' : 'Your employee profile is unavailable. Ask your company admin to check your access.'));
            $('ws-app').hidden = false;
            if (!manager() && ['import', 'members'].includes(currentTab)) currentTab = 'people';
            tab(currentTab); status(`${active.workspace.name} · private company workspace`);
        } catch (error) {
            if (ticket !== generation) return;
            clearPrivate(); status('Workspace could not be loaded. ' + message(error));
        }
    }
    function edit(person) {
        if (!active || (!manager() && (!person || person.id !== active.employee_id))) return;
        editing = person;
        $('ws-editor-title').textContent = person ? `Edit ${person.name}` : 'Add teammate';
        $('ws-editor-error').textContent = ''; $('ws-person-form').reset();
        for (const field of csv.fields) {
            const input = $('ws-person-' + field);
            input.value = field === 'skills' ? (person?.skills || []).join('; ') : person?.[field] || '';
            input.disabled = !manager() && ['name', 'title', 'department', 'email'].includes(field);
        }
        $('ws-edit-help').textContent = manager() ? 'Linked account emails require revoking that person’s access before a change.' : 'You can change your location, bio, and skills. Ask your admin to update your job details.';
        editor.showModal();
    }
    function invite(person) {
        if (!manager()) return;
        inviting = person; clearInvite(); $('ws-invite-error').textContent = '';
        $('ws-invite-person').textContent = `${person.name} · ${person.email}`;
        const membership = members.find(m => m.employee_id === person.id);
        $('ws-invite-role').value = membership?.role === 'admin' ? 'admin' : 'employee';
        $('ws-invite-role').querySelector('option[value="admin"]').disabled = active.role !== 'owner';
        $('ws-invite-form').querySelector('button[type="submit"]').disabled = membership?.role === 'owner' || (active.role !== 'owner' && membership?.role === 'admin');
        inviteDialog.showModal();
    }
    function download(name, text) {
        const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
        const link = document.createElement('a'); link.href = url; link.download = name; document.body.append(link); link.click(); link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    document.querySelectorAll('[data-tab]').forEach(button => button.addEventListener('click', () => tab(button.dataset.tab)));
    $('ws-company').addEventListener('change', () => refresh($('ws-company').value));
    $('ws-search').addEventListener('input', renderPeople); $('ws-department').addEventListener('change', renderPeople);
    $('ws-add-person').addEventListener('click', () => edit(null));
    $('ws-close-editor').addEventListener('click', () => { if (!saving) editor.close(); });
    editor.addEventListener('cancel', event => { if (saving) event.preventDefault(); });
    $('ws-close-invite').addEventListener('click', () => { if (!invitePending) { inviteDialog.close(); clearInvite(); } });
    inviteDialog.addEventListener('cancel', event => { if (invitePending) event.preventDefault(); else clearInvite(); });
    $('ws-copy-invite').addEventListener('click', async () => { try { await navigator.clipboard.writeText($('ws-invite-link').value); $('ws-invite-note').textContent = 'Copied. Share this link privately with the invited person.'; } catch { $('ws-invite-link').select(); $('ws-invite-note').textContent = 'Select and copy the link manually.'; } });
    $('ws-sign-out').addEventListener('click', async event => {
        event.currentTarget.disabled = true; ++generation; clearPrivate();
        try { await store.signOut(); setupPassword = false; await refresh(); }
        catch (error) { status(message(error)); }
        finally { $('ws-sign-out').disabled = false; }
    });
    $('ws-login-form').addEventListener('submit', async event => {
        event.preventDefault(); const button = event.target.querySelector('button'); if (button.disabled) return; button.disabled = true;
        try { await store.signIn($('ws-email').value, $('ws-password').value); $('ws-password').value = ''; await refresh(); }
        catch { status('Sign-in failed. Check your email, password, and workspace invitation.'); }
        finally { button.disabled = false; }
    });
    $('ws-create-form').addEventListener('submit', async event => {
        event.preventDefault(); const button = event.target.querySelector('button'); if (button.disabled) return; button.disabled = true;
        try { const id = await store.create($('ws-company-name').value); event.target.reset(); await refresh(id); status('Workspace created. Add or import your team.'); }
        catch (error) { status(message(error)); } finally { button.disabled = false; }
    });
    $('ws-person-form').addEventListener('submit', async event => {
        event.preventDefault(); if (saving || !active) return;
        const workspaceId = active.workspace_id, ticket = generation, record = {};
        csv.fields.forEach(f => { record[f] = f === 'skills' ? $('ws-person-skills').value.split(';').map(s => s.trim()).filter(Boolean) : $('ws-person-' + f).value.trim(); });
        record.email = record.email.toLowerCase();
        const error = csv.validate(record); if (error) { $('ws-editor-error').textContent = error; return; }
        if (!manager()) ['name', 'title', 'department', 'email'].forEach(f => delete record[f]);
        saving = true; $('ws-save-person').disabled = true;
        try { await store.save(workspaceId, record, editing); if (ticket !== generation) return; editor.close(); await refresh(workspaceId); status('Employee profile saved.'); }
        catch (error) { if (ticket === generation) $('ws-editor-error').textContent = message(error); }
        finally { saving = false; $('ws-save-person').disabled = false; }
    });
    $('ws-invite-form').addEventListener('submit', async event => {
        event.preventDefault(); if (invitePending || !manager() || !inviting) return;
        const workspaceId = active.workspace_id, ticket = generation, button = event.target.querySelector('button[type="submit"]');
        invitePending = true; button.disabled = true; clearInvite(); $('ws-invite-error').textContent = '';
        try {
            const result = await store.invite(workspaceId, inviting.id, $('ws-invite-role').value);
            if (ticket !== generation) return;
            $('ws-invite-link').value = result.inviteLink; $('ws-invite-result').hidden = false;
            $('ws-invite-note').textContent = result.existing ? 'This person already has an account. Share this workspace link and ask them to sign in with their existing password.' : 'Single-use sign-in link. Share privately with this person only. They will choose their own password.';
            members = await store.members(workspaceId); if (ticket === generation) renderMembers();
        } catch (error) { if (ticket === generation) $('ws-invite-error').textContent = message(error); }
        finally { invitePending = false; button.disabled = false; }
    });
    $('ws-template').addEventListener('click', () => download('pictionary-team-template.csv', csv.serialize([])));
    $('ws-export').addEventListener('click', () => { if (manager()) download('pictionary-company-profiles.csv', csv.serialize(people)); });
    $('ws-clear-import').addEventListener('click', clearPreview);
    $('ws-csv').addEventListener('change', async () => {
        const file = $('ws-csv').files[0], workspaceId = active?.workspace_id, ticket = generation, fileTicket = ++fileRequest;
        preview = []; previewWorkspace = null; $('ws-import-preview').hidden = true; $('ws-confirm-import').disabled = true;
        if (!file || !manager()) return;
        try {
            if (file.size > 1048576) throw Error('Choose a CSV smaller than 1 MB.');
            const text = await file.text(); if (ticket !== generation || fileTicket !== fileRequest || active?.workspace_id !== workspaceId) return;
            preview = csv.preview(text, people); previewWorkspace = workspaceId;
            const errors = preview.filter(p => p.error).length;
            $('ws-import-summary').textContent = `${preview.length} profiles · ${errors} errors. ${errors ? 'Fix the CSV and upload it again.' : 'Ready to add. No invitations will be sent.'}`;
            $('ws-import-rows').replaceChildren(...preview.map(p => { const row = node('tr'); [p.row, p.record.name, p.record.email, p.error || 'Ready'].forEach(text => row.append(node('td', text))); if (p.error) row.className = 'ws-error'; return row; }));
            $('ws-import-preview').hidden = false; $('ws-confirm-import').disabled = Boolean(errors);
        } catch (error) { status(message(error)); }
    });
    $('ws-confirm-import').addEventListener('click', async event => {
        if (!manager() || previewWorkspace !== active.workspace_id || !preview.length || preview.some(p => p.error) || event.currentTarget.disabled) return;
        const button = event.currentTarget, workspaceId = active.workspace_id, ticket = generation, records = preview.map(p => p.record); button.disabled = true;
        try { const count = await store.import(workspaceId, records); if (ticket !== generation) return; await refresh(workspaceId); status(`${count} employee profiles added. Invite people when you are ready.`); }
        catch (error) { if (ticket === generation) { status(message(error)); button.disabled = false; } }
    });
    $('ws-password-form').addEventListener('submit', async event => {
        event.preventDefault(); const button = event.target.querySelector('button');
        if ($('ws-new-password').value !== $('ws-confirm-password').value) { status('The passwords do not match.'); return; }
        if (button.disabled) return; button.disabled = true;
        try { await store.setPassword($('ws-new-password').value); event.target.reset(); setupPassword = false; await refresh(); }
        catch (error) { status(message(error)); } finally { button.disabled = false; }
    });
    if (!store || !csv) { status('Workspace is unavailable. Reload the page and try again.'); return; }
    const fragment = new URLSearchParams(location.hash.slice(1)), token = fragment.get('invite');
    // Consume credentials from the fragment, never query parameters, before other requests.
    if (token) history.replaceState(null, '', location.pathname + location.search);
    store.onAuthChange(() => { if (!inviteBusy && !setupPassword) refresh(); });
    window.addEventListener('pageshow', event => { if (event.persisted && !inviteBusy) refresh(); });
    (async () => {
        if (token) {
            inviteBusy = true;
            try { setupPassword = true; await store.acceptInvite(token); }
            catch { setupPassword = false; status('This invitation expired or was already used. Sign in if you already set a password; otherwise ask your company admin for help.'); $('ws-login').hidden = false; return; }
            finally { inviteBusy = false; }
        }
        await refresh();
    })();
})();
