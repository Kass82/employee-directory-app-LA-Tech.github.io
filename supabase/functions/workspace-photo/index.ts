import { createClient } from 'npm:@supabase/supabase-js@2.118.0';

const headers = {
  'Access-Control-Allow-Origin': 'https://siromidahmadi.github.io',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'private, no-store', 'Vary': 'Origin, Authorization',
  'X-Content-Type-Options': 'nosniff'
};
const respond = (error: string, status: number) => Response.json({ error }, { status, headers });
const uuid = (value: unknown) => typeof value === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);
const pathPattern = /^(?:[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}\/){2}[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}\.(jpg|png|webp)$/;

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers });
  if (req.method !== 'POST') return respond('Method not allowed', 405);
  try {
    const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
    if (!token) return respond('Sign in to your workspace.', 401);
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: { user }, error: authError } = await admin.auth.getUser(token);
    if (authError || !user) return respond('Sign in to your workspace.', 401);
    // Decode only after Auth verifies this exact JWT. Never trust a client user ID.
    const encoded = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const sessionId = JSON.parse(atob(encoded.padEnd(Math.ceil(encoded.length / 4) * 4, '='))).session_id;
    if (!uuid(sessionId)) return respond('Sign in to your workspace.', 401);
    const { path } = await req.json();
    if (typeof path !== 'string' || !pathPattern.test(path)) return respond('Photo unavailable.', 400);
    const { data: allowed, error: accessError } = await admin.rpc('workspace_photo_access', { p_user: user.id, p_session: sessionId, p_path: path });
    if (accessError || allowed !== true) return respond('Photo unavailable.', 403);
    const { data: photo, error: photoError } = await admin.storage.from('workspace-photos').download(path);
    if (photoError || !photo || photo.size > 2097152) return respond('Photo unavailable.', 404);
    const type = path.endsWith('.jpg') ? 'image/jpeg' : path.endsWith('.png') ? 'image/png' : 'image/webp';
    return new Response(photo, { headers: { ...headers, 'Content-Type': type } });
  } catch {
    return respond('Photo unavailable.', 400);
  }
});
