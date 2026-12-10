import { createServerClient, type SetAllCookies } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/** Built but not offered yet. Remove a line to bring a feature back. */
const HIDDEN = ["/portfolio", "/overlap/my-portfolio", "/api/portfolio-lab", "/api/cas"];

export async function middleware(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (HIDDEN.some((hidden) => path === hidden || path.startsWith(`${hidden}/`))) {
    return path.startsWith("/api/") ? NextResponse.json({ error: "Not available." }, { status: 404 }) : NextResponse.redirect(new URL("/", request.url));
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  let response = NextResponse.next({ request });
  if (!url || !key) return response;

  // Keeps the sign-in fresh, so server pages see who is asking.
  const db = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: ((items) => {
        items.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        items.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      }) as SetAllCookies,
    },
  });
  const { data } = await db.auth.getUser();
  if (!data.user && (path.startsWith("/dashboard") || path.startsWith("/admin") || path.startsWith("/watchlist"))) {
    const login = new URL("/login", request.url);
    login.searchParams.set("next", `${path}${request.nextUrl.search}`);
    return NextResponse.redirect(login);
  }
  return response;
}

export const config = { matcher: ["/((?!_next/|favicon.ico|.*\\.(?:svg|png|jpg|ico)$).*)"] };
