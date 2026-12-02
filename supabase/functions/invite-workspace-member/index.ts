import { createClient } from 'npm:@supabase/supabase-js@2.118.0';

const app = 'https://siromidahmadi.github.io/employee-directory-app/workspace.html';
const headers = {
  'Access-Control-Allow-Origin': 'https://siromidahmadi.github.io',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store', 'Vary': 'Origin'
};
const respond = (data: unknown, status = 200) => Response.json(data, { status, headers });
const uuid = (value: unknown) => typeof value === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers });
  if (req.method !== 'POST') return respond({ error: 'Method not allowed' }, 405);
  try {
    const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
    if (!token) return respond({ error: 'Sign in to your workspace.' }, 401);
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: { user }, error: authError } = await admin.auth.getUser(token);
    if (authError || !user || (user.banned_until && new Date(user.banned_until) > new Date())) return respond({ error: 'Sign in to your workspace.' }, 401);
    const { workspaceId, employeeId, role } = await req.json();
    if (!uuid(workspaceId) || !uuid(employeeId) || !['employee', 'admin'].includes(role)) return respond({ error: 'Choose a company profile and role.' }, 400);
    const { data: membership, error: membershipError } = await admin.from('workspace_members').select('role,active').eq('workspace_id', workspaceId).eq('user_id', user.id).maybeSingle();
    if (membershipError || !membership?.active || !['owner', 'admin'].includes(membership.role) || (role === 'admin' && membership.role !== 'owner')) return respond({ error: 'Only your company owner can invite admins; company admins can invite employees.' }, 403);
    const { data: employee, error: employeeError } = await admin.from('workspace_people').select('id,email').eq('workspace_id', workspaceId).eq('id', employeeId).single();
    if (employeeError || !employee) return respond({ error: 'Company profile unavailable.' }, 404);
    const email = employee.email.trim().toLowerCase();
    let existing = null;
    for (let page = 1; page <= 50; page++) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
      if (error) throw error;
      existing = data.users.find(u => u.email?.trim().toLowerCase() === email) || null;
      if (existing || data.users.length < 200) break;
      if (page === 50) return respond({ error: 'Account lookup limit reached. Contact the site owner.' }, 503);
    }
    if (existing?.banned_until && new Date(existing.banned_until) > new Date()) return respond({ error: 'This account is disabled. Contact the site owner.' }, 409);
    let invitedUser = existing, inviteHash = null;
    if (!existing) {
      const { data, error } = await admin.auth.admin.generateLink({ type: 'invite', email });
      if (error || !data.user || !data.properties?.hashed_token) throw Error('Invitation unavailable.');
      invitedUser = data.user; inviteHash = data.properties.hashed_token;
    }
    // Existing users always sign in with their own credentials. Never mint a magic/recovery
    // link that would let a company admin take over an existing account in another workspace.
    const { error: attachError } = await admin.rpc('workspace_attach_member', { p_inviter: user.id, p_workspace: workspaceId, p_person: employeeId, p_user: invitedUser!.id, p_role: role });
    if (attachError) return respond({ error: 'Access could not be granted. Check this profile and your workspace role.' }, 403);
    const url = new URL(app); url.searchParams.set('workspace', workspaceId);
    if (inviteHash) url.hash = 'invite=' + encodeURIComponent(inviteHash);
    // Never log or persist this single-use credential. It is shared privately by the inviter.
    return respond({ inviteLink: url.href, existing: Boolean(existing) });
  } catch {
    return respond({ error: 'Invitation could not be created. Check your workspace access and try again.' }, 400);
  }
});
