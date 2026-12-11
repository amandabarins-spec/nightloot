const { getPool } = require('../lib/db');
const {
  createSessionId, makeSessionCookie, readSession, makeOfferwallSignature
} = require('../lib/security');

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  const publicKey = process.env.OFFERWALL_PLACEMENT_ID;
  const secret = process.env.OFFERWALL_SECRET;
  const sessionSecret = process.env.SESSION_SECRET;
  if (!publicKey || !secret || !sessionSecret) {
    return res.status(503).json({ error: 'Offerwall is not configured yet.' });
  }

  try {
    let userId = readSession(req, sessionSecret);
    if (!userId) {
      userId = createSessionId();
      res.setHeader('Set-Cookie', makeSessionCookie(userId, sessionSecret, process.env.NODE_ENV === 'production'));
    }

    // Ensure the anonymous visitor identity exists in persistent storage.
    await getPool().query(
      `INSERT INTO visitors (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING`, [userId]
    );

    // Signed identity is short-lived (1 hour), refreshed on each page load.
    const expiry = String(Math.floor(Date.now() / 1000) + 3600);
    const signature = makeOfferwallSignature(publicKey, userId, secret, expiry);
    const url = `https://offerwall.me/offerwall/${encodeURIComponent(publicKey)}/${encodeURIComponent(userId)}?identityExpires=${expiry}&identitySignature=${signature}`;
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ url });
  } catch (error) {
    console.error('Offerwall URL error:', error.message);
    return res.status(500).json({ error: 'Could not prepare the offerwall. Please refresh.' });
  }
};
