import jwt from 'jsonwebtoken';

const JWT_SECRET = process.env.JWT_SECRET || 'captgrill-secret';

// Lama sesi login. Selama aplikasi dipakai, middleware memperpanjangnya otomatis,
// jadi pengguna baru diminta login lagi setelah 30 hari tidak membuka aplikasi.
export const SESSION_DAYS = 30;

export function signToken(payload) {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: `${SESSION_DAYS}d` });
}

export function verifyToken(token) {
  try {
    return jwt.verify(token, JWT_SECRET);
  } catch {
    return null;
  }
}

export function getTokenFromRequest(request) {
  const cookie = request.cookies.get('token');
  return cookie?.value || null;
}

export function getUserFromRequest(request) {
  const token = getTokenFromRequest(request);
  if (!token) return null;
  return verifyToken(token);
}
