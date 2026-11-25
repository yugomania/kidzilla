import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export const ACTIVE_CHILD_COOKIE = "kidhubby_active_child_id";

interface CookieToSet {
  name: string;
  value: string;
  options: CookieOptions;
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  let response = NextResponse.next({ request });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseKey) {
    if (
      pathname.startsWith("/family") ||
      pathname.startsWith("/onboarding") ||
      pathname.startsWith("/child")
    ) {
      return NextResponse.redirect(new URL("/auth/login", request.url));
    }
    return response;
  }

  const supabase = createServerClient(supabaseUrl, supabaseKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet: CookieToSet[]) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options)
        );
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const isParentProtectedRoute =
    pathname.startsWith("/family") || pathname.startsWith("/onboarding");
  const isChildProtectedRoute = pathname.startsWith("/child");

  if (!user && (isParentProtectedRoute || isChildProtectedRoute)) {
    const loginUrl = new URL("/auth/login", request.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (user && isChildProtectedRoute) {
    const activeChildId = request.cookies.get(ACTIVE_CHILD_COOKIE)?.value;
    if (!activeChildId) {
      return NextResponse.redirect(new URL("/family", request.url));
    }

    const { data: ownedChild } = await supabase
      .from("children")
      .select("id")
      .eq("id", activeChildId)
      .eq("parent_id", user.id)
      .maybeSingle();

    if (!ownedChild) {
      const redirectResponse = NextResponse.redirect(new URL("/family", request.url));
      redirectResponse.cookies.delete(ACTIVE_CHILD_COOKIE);
      return redirectResponse;
    }
  }

  return response;
}

export const config = {
  matcher: ["/family/:path*", "/onboarding/:path*", "/child/:path*"],
};
