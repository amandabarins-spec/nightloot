const crypto = require('node:crypto');
const { getPool } = require('../lib/db');
const { makeVerificationCode, encryptCode, hashCode, safeEqual } = require('../lib/security');

function readParams(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === 'string') return Object.fromEntries(new URLSearchParams(req.body));
  if (Buffer.isBuffer(req.body)) return Object.fromEntries(new URLSearchParams(req.body.toString('utf8')));
  return {};
}

function validNumber(value, { positive = false } = {}) {
  if (typeof value !== 'string' && typeof value !== 'number') return false;
  const text = String(value);
  if (!/^(?:\d+)(?:\.\d{1,8})?$/.test(text)) return false;
  const number = Number(text);
  return Number.isFinite(number) && (positive ? number > 0 : number >= 0);
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).send('Method not allowed');
  const secret = process.env.OFFERWALL_SECRET;
  if (!secret || !process.env.DATABASE_URL) return res.status(503).send('Service not configured');

  const p = readParams(req);
  const subId = typeof p.subId === 'string' ? p.subId : '';
  const transId = typeof p.transId === 'string' ? p.transId : '';
  const reward = p.reward === undefined ? '' : String(p.reward);
  const payout = p.payout === undefined ? '' : String(p.payout);
  const signature = typeof p.signature === 'string' ? p.signature.toLowerCase() : '';
  const status = p.status === undefined ? '' : String(p.status);
  const offerName = typeof p.offer_name === 'string' ? p.offer_name.slice(0, 250) : null;

  if (!/^[a-f0-9]{48}$/.test(subId) || !/^[A-Za-z0-9_.:-]{1,160}$/.test(transId) ||
      !validNumber(reward) || !validNumber(payout) || !/^[a-f0-9]{32}$/.test(signature) ||
      !['1', '2'].includes(status)) {
    return res.status(400).send('Invalid parameters');
  }

  // Official Offerwall.me formula: md5(subId + transId + reward + secretKey).
  const expected = crypto.createHash('md5').update(subId + transId + reward + secret, 'utf8').digest('hex');
  if (!safeEqual(signature, expected)) return res.status(403).send('Invalid signature');

  const payoutUsd = Number(payout);
  const minimum = Number(process.env.MINIMUM_PAYOUT_USD || '0.28');
  const ttlHours = Number(process.env.CODE_TTL_HOURS || '48');
  if (!Number.isFinite(minimum) || minimum < 0 || !Number.isFinite(ttlHours) || ttlHours < 1 || ttlHours > 720) {
    console.error('Invalid MINIMUM_PAYOUT_USD or CODE_TTL_HOURS configuration');
    return res.status(503).send('Invalid server configuration');
  }

  const pool = getPool();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Serialize callbacks for the same transaction ID, including the first insert.
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [transId]);
    const existing = await client.query(
      `SELECT trans_id, status FROM offerwall_transactions WHERE trans_id = $1 FOR UPDATE`, [transId]
    );

    if (existing.rowCount > 0) {
      const current = existing.rows[0];
      // A reversal is terminal: duplicate approvals cannot reactivate a reversed lead.
      if (status === '2' && current.status !== 'reversed') {
        await client.query(
          `UPDATE offerwall_transactions
           SET status = 'reversed', reversed_at = NOW(), code_hash = NULL,
               code_ciphertext = NULL, code_iv = NULL, code_tag = NULL, code_expires_at = NULL,
               updated_at = NOW()
           WHERE trans_id = $1`, [transId]
        );
      }
      await client.query('COMMIT');
      return res.status(200).send('ok');
    }

    let codeFields = { code_hash: null, code_ciphertext: null, code_iv: null, code_tag: null, code_expires_at: null };
    if (status === '1' && payoutUsd >= minimum) {
      let code;
      let encrypted;
      let inserted = false;
      // Unique hash collision is exceptionally unlikely; retry safely if it happens.
      for (let attempt = 0; attempt < 4 && !inserted; attempt += 1) {
        code = makeVerificationCode();
        encrypted = encryptCode(code, secret);
        const hash = hashCode(code);
        try {
          const codeCheck = await client.query('SELECT 1 FROM offerwall_transactions WHERE code_hash = $1', [hash]);
          if (codeCheck.rowCount === 0) {
            codeFields = {
              code_hash: hash,
              code_ciphertext: encrypted.ciphertext,
              code_iv: encrypted.iv,
              code_tag: encrypted.tag,
              code_expires_at: new Date(Date.now() + ttlHours * 60 * 60 * 1000)
            };
            inserted = true;
          }
        } catch (e) { throw e; }
      }
      if (!inserted) throw new Error('Could not allocate a unique verification code');
    }

    await client.query(
      `INSERT INTO offerwall_transactions
       (trans_id, user_id, reward, payout_usd, offer_name, offer_type, status,
        code_hash, code_ciphertext, code_iv, code_tag, code_expires_at, created_at, updated_at, reversed_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,NOW(),NOW(),$13)
       ON CONFLICT (trans_id) DO NOTHING`,
      [transId, subId, Number(reward), payoutUsd, offerName,
       typeof p.offer_type === 'string' ? p.offer_type.slice(0, 40) : null,
       status === '1' ? 'approved' : 'reversed', codeFields.code_hash, codeFields.code_ciphertext,
       codeFields.code_iv, codeFields.code_tag, codeFields.code_expires_at,
       status === '2' ? new Date() : null]
    );
    await client.query('COMMIT');
    return res.status(200).send('ok');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('Offerwall postback processing failed:', error.message);
    return res.status(500).send('Temporary processing error');
  } finally {
    client.release();
  }
};
