import { createClient } from 'npm:@supabase/supabase-js@2.118.0';

const headers = {
  'Access-Control-Allow-Origin': 'https://siromidahmadi.github.io',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store', 'Vary': 'Origin'
};
const respond = (data: unknown, status = 200) => Response.json(data, { status, headers });

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers });
  if (req.method !== 'POST') return respond({ error: 'Method not allowed' }, 405);
  try {
    const { token, action, password } = await req.json();
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token) || !['preview', 'accept'].includes(action)) return respond({ error: 'Invalid invitation.' }, 400);
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))), b => b.toString(16).padStart(2, '0')).join('');
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: invitations, error: inviteError } = await admin.rpc('workspace_invite_details', { p_hash: hash });
    const invite = invitations?.[0];
    if (inviteError || !invite) return respond({ error: 'This invitation expired, was replaced, was cancelled, or was already used. Ask your company admin for a new link.' }, 410);
    let existing = null;
    for (let page = 1; page <= 50; page++) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
      if (error) throw error;
      existing = data.users.find(u => u.email?.trim().toLowerCase() === invite.email) || null;
      if (existing || data.users.length < 200) break;
      if (page === 50) return respond({ error: 'Account lookup unavailable. Contact your company admin.' }, 503);
    }
    if (existing?.banned_until && new Date(existing.banned_until) > new Date()) return respond({ error: 'This account is disabled. Contact the site owner.' }, 403);
    if (action === 'preview') return respond({ email: invite.email, company: invite.company_name, role: invite.role, existing: Boolean(existing) });
    let user = null, session = null;
    const bearer = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
    if (bearer) {
      const { data, error } = await admin.auth.getUser(bearer);
      if (!error) user = data.user;
    }
    if (user && user.email?.trim().toLowerCase() !== invite.email) return respond({ error: 'Sign out and use the invited email address.' }, 403);
    if (existing) {
      if (!user || user.id !== existing.id) return respond({ error: 'Sign in with your existing account before accepting this invitation.' }, 401);
      // Never issue recovery/magic links, set passwords, or sign in existing accounts here.
    } else {
      if (typeof password !== 'string' || password.length < 12 || password.length > 128) return respond({ error: 'Choose a password between 12 and 128 characters.' }, 400);
      // Possession of the private, email-bound invitation is the account-creation grant.
      const { data, error } = await admin.auth.admin.createUser({ email: invite.email, password, email_confirm: true });
      if (error || !data.user) return respond({ error: 'Account could not be created. If you already have one, sign in and open this invitation again.' }, 409);
      user = data.user;
      const publicClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });
      const login = await publicClient.auth.signInWithPassword({ email: invite.email, password });
      if (login.error || !login.data.session) return respond({ error: 'Your account was created. Sign in with your chosen password and reopen this invitation.' }, 409);
      session = { access_token: login.data.session.access_token, refresh_token: login.data.session.refresh_token };
    }
    const { data: workspaceId, error: acceptError } = await admin.rpc('workspace_accept_invite', { p_hash: hash, p_user: user!.id });
    if (acceptError) return respond({ error: 'This invitation is no longer available. Ask your company admin for a replacement link.' }, 410);
    // User session only, never the privileged service credential. Do not log bodies or links.
    return respond({ workspaceId, ...(session ? { session } : {}) });
  } catch {
    return respond({ error: 'Invitation could not be opened. Try again or ask your company admin for a new link.' }, 400);
  }
});
