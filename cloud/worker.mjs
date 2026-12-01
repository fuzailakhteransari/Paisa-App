import { handleRpc } from './storage-rpc.mjs';

const encoder = new TextEncoder();

async function authorized(header, secret) {
  if (typeof secret !== 'string' || secret.length < 32 || !header?.startsWith('Bearer ')) return false;
  const [expected, supplied] = await Promise.all([secret, header.slice(7)].map(value =>
    crypto.subtle.digest('SHA-256', encoder.encode(value))));
  const a = new Uint8Array(expected), b = new Uint8Array(supplied);
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a[i] ^ b[i];
  return difference === 0;
}

export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname !== '/api/rpc') return new Response(null, { status: 404 });
    if (!await authorized(request.headers.get('Authorization'), env.PAISA_STORAGE_TOKEN)) {
      return Response.json({ error: 'Private storage endpoint' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
    }
    return handleRpc(request, env.DB);
  }
};
