import { NextRequest, NextResponse } from 'next/server';
import NextAuth from 'next-auth';
import { authConfig } from '@/auth.config';
import { resolveAccessPolicy } from '@/lib/auth/access-policy';

const { auth } = NextAuth(authConfig);

export const config = {
  matcher: ['/((?!api/auth|admin/login|_next/static|_next/image|favicon.ico|.*\\..*).*)'],
};

export async function middleware(request: NextRequest) {
  const session = await auth();

  const decision = resolveAccessPolicy({
    pathname: request.nextUrl.pathname,
    search: request.nextUrl.search,
    authenticated: Boolean(session?.user),
    method: request.method,
  });

  if (decision.action === 'redirect') {
    return NextResponse.redirect(new URL(decision.location, request.url));
  }

  return NextResponse.next();
}
