import { NextResponse, type NextRequest } from "next/server";
import { auth0 } from "./lib/auth0";

const AUTH_ROUTES = /^\/auth\//;
const THAIS_STATIC_ROUTES = /^\/(?:exames-thais(?:\/|$)|exams\.json$|manifest\.webmanifest$|sw\.js$)/;
const PUBLIC_ROUTES = /^\/(?:auth\/|landing(?:\/|$)|exames-thais(?:\/|$)|exams\.json$|manifest\.webmanifest$|sw\.js$)/;

export async function proxy(req: NextRequest) {
  if (process.env.NEXT_PUBLIC_THAIS_ONLY === "true") {
    if (THAIS_STATIC_ROUTES.test(req.nextUrl.pathname)) {
      return NextResponse.next();
    }

    return NextResponse.redirect(new URL("/exames-thais", req.nextUrl.origin));
  }

  // The Auth0 SDK owns /auth/login, /auth/callback, /auth/logout, /auth/credentials.
  if (AUTH_ROUTES.test(req.nextUrl.pathname)) {
    return await auth0.middleware(req);
  }

  // /landing is publicly accessible so unauthenticated users can reach it.
  if (PUBLIC_ROUTES.test(req.nextUrl.pathname)) {
    return NextResponse.next();
  }

  // Every other route requires a session — send to landing so the user can choose.
  const session = await auth0.getSession(req);
  if (!session) {
    const landingUrl = new URL("/landing", req.nextUrl.origin);
    landingUrl.searchParams.set("returnTo", req.nextUrl.pathname + req.nextUrl.search);
    return NextResponse.redirect(landingUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon\\.ico).*)"],
};
