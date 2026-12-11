const { getPool } = require('../lib/db');
const { readSession, decryptCode } = require('../lib/security');

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  const sessionSecret = process.env.SESSION_SECRET;
  const encryptionSecret = process.env.OFFERWALL_SECRET;
  if (!sessionSecret || !encryptionSecret) return res.status(503).json({ error: 'Service is not configured.' });
  const userId = readSession(req, sessionSecret);
  if (!userId) return res.status(200).json({ codes: [] });

  try {
    const result = await getPool().query(
      `SELECT trans_id, offer_name, payout_usd, code_ciphertext, code_iv, code_tag,
              code_expires_at, created_at
       FROM offerwall_transactions
       WHERE user_id = $1 AND status = 'approved' AND code_ciphertext IS NOT NULL
         AND code_expires_at > NOW()
       ORDER BY created_at DESC LIMIT 20`, [userId]
    );
    const codes = result.rows.map((row) => ({
      transaction: row.trans_id,
      offer: row.offer_name || 'Completed offer',
      payout: Number(row.payout_usd),
      code: decryptCode(row, encryptionSecret),
      expiresAt: row.code_expires_at
    }));
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ codes });
  } catch (error) {
    console.error('Code retrieval error:', error.message);
    return res.status(500).json({ error: 'Could not load verification codes.' });
  }
};
