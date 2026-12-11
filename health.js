module.exports = async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ ok: false });
  const configured = Boolean(process.env.OFFERWALL_PLACEMENT_ID && process.env.OFFERWALL_SECRET && process.env.SESSION_SECRET && process.env.DATABASE_URL);
  return res.status(configured ? 200 : 503).json({ ok: configured, configured });
};
