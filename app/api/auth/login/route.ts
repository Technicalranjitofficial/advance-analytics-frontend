import { NextRequest, NextResponse } from 'next/server';

const BACKEND = process.env.BACKEND_URL || 'http://localhost:4100';

export async function POST(req: NextRequest) {
  const body = await req.json();

  const backendRes = await fetch(`${BACKEND}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!backendRes.ok) {
    return NextResponse.json({ error: 'Invalid password' }, { status: 401 });
  }

  const data = await backendRes.json();
  const token = data?.token as string | undefined;

  if (!token) {
    return NextResponse.json({ error: 'No token in backend response' }, { status: 500 });
  }

  const res = NextResponse.json({ ok: true });
  res.cookies.set('analytics_token', token, {
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 7 * 24 * 60 * 60,
    path: '/',
    secure: process.env.NODE_ENV === 'production',
  });
  return res;
}
