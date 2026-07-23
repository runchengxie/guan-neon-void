// Wish-pool (许愿池) endpoint, served as a Cloudflare Pages Function at
// /api/feedback. The game posts feedback from the same origin (POST), and the
// owner browses stored feedback through a passphrase-gated GET. Each record is
// appended to the FEEDBACK_KV namespace bound to the neonvoid Pages project.
//
// Deploy-time requirements:
//   - Bind a KV namespace named FEEDBACK_KV to the project, or both handlers
//     answer 503.
//   - Set a FEEDBACK_VIEW_TOKEN secret/environment variable, or GET answers
//     401 (so an unconfigured deploy never exposes feedback).
//
// The token gate is a light barrier (obscurity, not cryptographic auth): the
// token travels in the request, so anyone who can read the network sees it.
// It keeps casual visitors out; do not treat it as real access control.

const GAME_MAX_LENGTH = 32;
const TEXT_MAX_LENGTH = 280;
const LIST_LIMIT = 200;

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function readToken(request) {
  const fromQuery = new URL(request.url).searchParams.get('token');
  if (fromQuery) return fromQuery;
  return request.headers.get('x-feedback-token') || '';
}

export async function onRequestPost({ request, env }) {
  const kv = env.FEEDBACK_KV;
  if (!kv) return json(503, { ok: false, error: 'feedback storage not bound' });

  let payload;
  try {
    payload = await request.json();
  } catch {
    return json(400, { ok: false, error: 'bad-json' });
  }

  const game = typeof payload?.game === 'string' ? payload.game.trim().slice(0, GAME_MAX_LENGTH) : '';
  const text = typeof payload?.text === 'string' ? payload.text.trim().slice(0, TEXT_MAX_LENGTH) : '';
  if (!game || !text) {
    return json(400, { ok: false, error: 'invalid-payload' });
  }

  const id = `${Date.now()}-${crypto.randomUUID()}`;
  const record = {
    id,
    game,
    text,
    at: new Date().toISOString(),
    ip: request.headers.get('cf-connecting-ip') || '',
  };
  await kv.put(`fb:${id}`, JSON.stringify(record));
  return json(200, { ok: true });
}

export async function onRequestGet({ request, env }) {
  const kv = env.FEEDBACK_KV;
  if (!kv) return json(503, { ok: false, error: 'feedback storage not bound' });

  const expected = env.FEEDBACK_VIEW_TOKEN;
  if (!expected || readToken(request) !== expected) {
    return json(401, { ok: false, error: 'unauthorized' });
  }

  const listed = await kv.list({ prefix: 'fb:', limit: LIST_LIMIT });
  const records = [];
  for (const key of listed.keys) {
    const raw = await kv.get(key.name);
    if (!raw) continue;
    try {
      records.push(JSON.parse(raw));
    } catch {
      // skip a malformed record rather than breaking the whole listing
    }
  }
  records.sort((a, b) => (b.at || '').localeCompare(a.at || ''));
  return json(200, { ok: true, count: records.length, records });
}
