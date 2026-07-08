import { NextResponse, type NextRequest } from "next/server";
import { auth0 } from "./lib/auth0";

const AUTH_ROUTES = /^\/auth\//;

export async function proxy(req: NextRequest) {
  // The Auth0 SDK owns /auth/login, /auth/callback, /auth/logout, /auth/credentials.
  if (AUTH_ROUTES.test(req.nextUrl.pathname)) {
    return await auth0.middleware(req);
  }

  // Every other route requires a session.
  const session = await auth0.getSession(req);
  if (!session) {
    const loginUrl = new URL("/auth/login", req.nextUrl.origin);
    loginUrl.searchParams.set("returnTo", req.nextUrl.pathname + req.nextUrl.search);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon\\.ico).*)"],
};
