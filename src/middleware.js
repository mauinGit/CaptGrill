import { NextResponse } from 'next/server';
import { jwtVerify, SignJWT } from 'jose';

const SESSION_SECONDS = 30 * 86400; // sama dengan SESSION_DAYS di lib/auth
const RENEW_AFTER_SECONDS = 12 * 3600; // perpanjang sesi kalau token sudah lebih dari 12 jam

// Sesi bergeser: selama aplikasi dipakai, token diperbarui supaya pengguna tidak
// tiba-tiba diminta login lagi saat pindah halaman.
async function renewIfOld(response, payload, secret) {
  const now = Math.floor(Date.now() / 1000);
  if (!payload.iat || now - payload.iat < RENEW_AFTER_SECONDS) return response;
  const { id, username, name, role, isDemo } = payload;
  const token = await new SignJWT({ id, username, name, role, isDemo })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setIssuedAt(now)
    .setExpirationTime(now + SESSION_SECONDS)
    .sign(secret);
  response.cookies.set('token', token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: SESSION_SECONDS,
    path: '/',
  });
  return response;
}

export async function middleware(request) {
  const { pathname } = request.nextUrl;

  // Public routes
  if (
    pathname === '/login' ||
    pathname.startsWith('/api/auth/login') ||
    pathname.startsWith('/api/auth/password') ||
    pathname.startsWith('/_next') ||
    pathname.startsWith('/favicon')
  ) {
    return NextResponse.next();
  }

  const token = request.cookies.get('token')?.value;

  if (!token) {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return NextResponse.redirect(new URL('/login', request.url));
  }

  try {
    const secret = new TextEncoder().encode(process.env.JWT_SECRET || 'captgrill-secret');
    const { payload } = await jwtVerify(token, secret);

    // Block write operations for demo users
    if (payload.isDemo) {
      const method = request.method;
      const isWriteMethod = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method);
      const isApiRoute = pathname.startsWith('/api/');
      const isAuthRoute = pathname.startsWith('/api/auth/');

      if (isWriteMethod && isApiRoute && !isAuthRoute) {
        return NextResponse.json(
          { error: '🔒 Akun demo hanya bisa melihat (view-only). Tidak bisa melakukan perubahan data.' },
          { status: 403 }
        );
      }
    }

    // Role-based access
    if (pathname.startsWith('/admin') && payload.role !== 'ADMIN') {
      return NextResponse.redirect(new URL('/kasir/transaksi', request.url));
    }
    if (pathname.startsWith('/kasir') && payload.role !== 'KASIR') {
      return NextResponse.redirect(new URL('/admin/dashboard', request.url));
    }
    // Halaman log lama dipindah ke Aktivitas
    if (pathname === '/admin/log') {
      return NextResponse.redirect(new URL('/admin/aktivitas', request.url));
    }

    // Add user info to headers for API routes
    const requestHeaders = new Headers(request.headers);
    requestHeaders.set('x-user-id', payload.id.toString());
    requestHeaders.set('x-user-role', payload.role);
    requestHeaders.set('x-user-name', payload.name);
    requestHeaders.set('x-user-demo', payload.isDemo ? 'true' : 'false');

    const response = NextResponse.next({
      request: { headers: requestHeaders },
    });
    return await renewIfOld(response, payload, secret);
  } catch {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ error: 'Invalid token' }, { status: 401 });
    }
    const response = NextResponse.redirect(new URL('/login', request.url));
    response.cookies.delete('token');
    return response;
  }
}

export const config = {
  // Lewati file statis dari /public (logo, gambar, font) supaya tetap bisa
  // dimuat di halaman login sebelum user punya token.
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpe?g|gif|webp|svg|ico|woff2?|webmanifest)$).*)',
  ],
};
