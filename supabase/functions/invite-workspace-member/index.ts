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
    // Workspace invitation tokens never sign in or reset an existing Auth account.
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    const rawToken = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(rawToken))), b => b.toString(16).padStart(2, '0')).join('');
    const { error: issueError } = await admin.rpc('workspace_issue_invite', { p_inviter: user.id, p_workspace: workspaceId, p_person: employeeId, p_role: role, p_hash: hash });
    if (issueError) return respond({ error: 'Invitation could not be created. Check your company role and this profile.' }, 403);
    const url = new URL(app); url.searchParams.set('workspace', workspaceId); url.hash = 'join=' + rawToken;
    return respond({ inviteLink: url.href, expiresAt: new Date(Date.now() + 7 * 86400000).toISOString() });
  } catch {
    return respond({ error: 'Invitation could not be created. Check your workspace access and try again.' }, 400);
  }
});
