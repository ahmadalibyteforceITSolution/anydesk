// Vercel Serverless Function: HTTPS signaling relay fallback (/api/signal)
// Used if public MQTT-WSS brokers are unreachable on a restricted network.
const mailboxes = globalThis.__desklinkMailboxes || (globalThis.__desklinkMailboxes = new Map());
const TTL_MS = 60000;

function sanitizeId(raw) {
  return String(raw || '').replace(/\D/g, '').slice(0, 10);
}

function pruneBox(id) {
  const now = Date.now();
  const list = mailboxes.get(id);
  if (!list) return [];
  const fresh = list.filter((item) => now - item.ts < TTL_MS);
  if (fresh.length) {
    mailboxes.set(id, fresh);
  } else {
    mailboxes.delete(id);
  }
  return fresh;
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  if (req.method === 'POST') {
    let body = req.body;
    if (typeof body === 'string') {
      try { body = JSON.parse(body); } catch { body = {}; }
    }
    const toId = sanitizeId(body && body.toId);
    const msg = body && body.msg;
    if (toId.length < 9 || toId.length > 10 || !msg || typeof msg !== 'object') {
      return res.status(400).json({ ok: false, error: 'Invalid toId or msg' });
    }
    const list = pruneBox(toId);
    list.push({ msg, ts: Date.now() });
    if (list.length > 100) list.shift();
    mailboxes.set(toId, list);
    return res.status(200).json({ ok: true });
  }

  if (req.method === 'GET') {
    const id = sanitizeId(req.query && req.query.id);
    if (id.length < 9 || id.length > 10) {
      return res.status(400).json({ ok: false, error: 'Invalid id' });
    }
    const items = pruneBox(id);
    mailboxes.delete(id);
    return res.status(200).json({
      ok: true,
      messages: items.map((item) => item.msg)
    });
  }

  return res.status(405).json({ ok: false, error: 'Method not allowed' });
};
