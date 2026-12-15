import { NextResponse } from "next/server";
import { auth } from "@/auth";

export default auth((request) => {
  const { pathname } = request.nextUrl;
  const publicAuthPaths = ["/login", "/signup"];
  // Public marketing/legal surface — reachable anonymously; authenticated
  // users may also view these (no redirect needed for "/").
  const publicPaths = [
    "/",
    "/terms",
    "/privacy",
    "/refund",
    "/contact",
    "/pricing",
  ];
  // "Authenticated" must mean the same thing here as in the pages:
  // a session carrying a persisted user id (session.user.id). A bare
  // session without user.id would otherwise ping-pong between "/" and
  // "/login" forever — proxy sends auth pages to "/", the page bounces
  // back to "/login", and the proxy sends it to "/" again.
  const userId = request.auth?.user?.id;

  if (!userId && !publicAuthPaths.includes(pathname) && !publicPaths.includes(pathname)) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  // Staff-imposed account restrictions are enforced server-side here —
  // refreshing or minting a new session cannot bypass them because the
  // session callback re-reads User.status on every resolution.
  const accountStatus = request.auth?.user?.status;
  const restricted =
    accountStatus === "SUSPENDED" ||
    accountStatus === "BLOCKED" ||
    accountStatus === "REMOVED";
  if (userId && restricted && pathname !== "/account/suspended") {
    return NextResponse.redirect(new URL("/account/suspended", request.url));
  }

  if (userId && publicAuthPaths.includes(pathname)) {
    return NextResponse.redirect(new URL("/", request.url));
  }

  return NextResponse.next();
});

export const config = {
  matcher: [
    "/((?!api/auth(?:/|$)|api/health(?:/|$)|api/integrations(?:/|$)|api/cron(?:/|$)|api/notifications(?:/|$)|api/webhooks(?:/|$)|_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml).*)",
  ],
};
