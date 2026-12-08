import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function middleware(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new Error("Supabase middleware configuration is missing.");
  }

  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
      },
    },
  });

  const { data, error } = await supabase.auth.getUser();
  if (error) {
    console.error("Could not validate the current session.", error.message);
  }

  const pathname = request.nextUrl.pathname;
  const authScreen = pathname === "/login" || pathname === "/signup" || pathname === "/forgot-password";
  const publicFile = /\.[a-z0-9]+$/i.test(pathname);
  const browsingEvent = pathname.startsWith("/event/") && !pathname.endsWith("/edit");
  const browsingHost = pathname.startsWith("/host/") && pathname !== "/host/new";
  const publicRoute =
    authScreen ||
    publicFile ||
    pathname === "/" ||
    browsingEvent ||
    browsingHost ||
    pathname.startsWith("/go/") ||
    pathname === "/api/locations" ||
    pathname === "/auth/callback" ||
    pathname === "/privacy" ||
    pathname === "/api/cron/scrape-events";

  if (!data.user && !publicRoute) {
    const login = new URL("/login", request.url);
    login.searchParams.set("next", `${pathname}${request.nextUrl.search}`);
    return NextResponse.redirect(login);
  }

  if (data.user && authScreen) {
    return NextResponse.redirect(new URL(pathname === "/forgot-password" ? "/account/password" : "/", request.url));
  }

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest).*)"],
};
