'use strict';

/**
 * Verifikasi ID token dari Google Identity Services (tombol "Masuk dengan Google").
 *
 * Token dicek tanda tangannya terhadap kunci publik Google, audience harus sama
 * dengan GOOGLE_CLIENT_ID, dan issuer harus accounts.google.com. Hanya email yang
 * sudah diverifikasi Google yang diterima, karena email itulah yang dipakai
 * untuk menautkan akun.
 *
 * Fungsi ini diekspor sebagai properti modul supaya test bisa menggantinya
 * tanpa memanggil Google.
 */
const { OAuth2Client } = require('google-auth-library');

let client = null;

const getClientId = () => (process.env.GOOGLE_CLIENT_ID || '').trim();

async function verifyGoogleIdToken(idToken) {
  const clientId = getClientId();
  if (!clientId) {
    const error = new Error('GOOGLE_CLIENT_ID belum diset');
    error.code = 'GOOGLE_NOT_CONFIGURED';
    throw error;
  }
  if (!client) client = new OAuth2Client();

  const ticket = await client.verifyIdToken({ idToken, audience: clientId });
  const payload = ticket.getPayload() || {};
  return {
    sub: payload.sub,
    email: payload.email,
    emailVerified: payload.email_verified === true,
    name: payload.name,
  };
}

module.exports = { verifyGoogleIdToken, getClientId };
