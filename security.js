const crypto = require('node:crypto');

const COOKIE_NAME = 'nightloot_sid';
const SESSION_MAX_AGE = 60 * 60 * 24 * 365;

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const left = Buffer.from(a, 'utf8');
  const right = Buffer.from(b, 'utf8');
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

function sign(value, secret) {
  return crypto.createHmac('sha256', secret).update(value).digest('base64url');
}

function createSessionId() {
  return crypto.randomBytes(24).toString('hex');
}

function makeSessionCookie(sessionId, secret, secure = true) {
  const signature = sign(sessionId, secret);
  const flags = `Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_MAX_AGE}${secure ? '; Secure' : ''}`;
  return `${COOKIE_NAME}=${sessionId}.${signature}; ${flags}`;
}

function getCookie(req, name) {
  const header = req.headers?.cookie || '';
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    if (part.slice(0, index).trim() === name) return part.slice(index + 1).trim();
  }
  return null;
}

function readSession(req, secret) {
  const raw = getCookie(req, COOKIE_NAME);
  if (!raw) return null;
  const dot = raw.lastIndexOf('.');
  if (dot < 1) return null;
  const id = raw.slice(0, dot);
  const signature = raw.slice(dot + 1);
  if (!/^[a-f0-9]{48}$/.test(id)) return null;
  return safeEqual(signature, sign(id, secret)) ? id : null;
}

function makeOfferwallSignature(publicKey, userId, secret, expiry) {
  const message = `offerwall-user-v1\n${publicKey}\n${userId}\n${expiry}`;
  return crypto.createHmac('sha256', secret).update(message, 'utf8').digest('hex');
}

function makeVerificationCode() {
  // Excludes visually ambiguous characters; rejection sampling avoids modulo bias.
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let result = '';
  while (result.length < 14) {
    const byte = crypto.randomBytes(1)[0];
    if (byte < 256 - (256 % alphabet.length)) result += alphabet[byte % alphabet.length];
  }
  return result;
}

function encryptCode(code, secret) {
  const key = crypto.createHash('sha256').update(secret, 'utf8').digest();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(code, 'utf8'), cipher.final()]);
  return {
    ciphertext: ciphertext.toString('base64'),
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64')
  };
}

function decryptCode(record, secret) {
  const key = crypto.createHash('sha256').update(secret, 'utf8').digest();
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(record.code_iv, 'base64'));
  decipher.setAuthTag(Buffer.from(record.code_tag, 'base64'));
  return Buffer.concat([
    decipher.update(Buffer.from(record.code_ciphertext, 'base64')),
    decipher.final()
  ]).toString('utf8');
}

function hashCode(code) {
  return crypto.createHash('sha256').update(code, 'utf8').digest('hex');
}

module.exports = {
  COOKIE_NAME, safeEqual, createSessionId, makeSessionCookie, readSession,
  makeOfferwallSignature, makeVerificationCode, encryptCode, decryptCode, hashCode
};
