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

  const isParentProtectedRoute =
    pathname.startsWith("/family") ||
    pathname.startsWith("/onboarding") ||
    pathname.startsWith("/dashboard");
  const isParentApiRoute = pathname.startsWith("/api/family");
  const isChildProtectedRoute = pathname.startsWith("/child");
  const isAdminPageRoute = pathname.startsWith("/admin");
  const isAdminApiRoute = pathname.startsWith("/api/admin");

  if (!supabaseUrl || !supabaseKey) {
    if (isAdminApiRoute || isParentApiRoute) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (isParentProtectedRoute || isChildProtectedRoute || isAdminPageRoute) {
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

  if (!user) {
    if (isAdminApiRoute || isParentApiRoute) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (isParentProtectedRoute || isChildProtectedRoute || isAdminPageRoute) {
      const loginUrl = new URL("/auth/login", request.url);
      loginUrl.searchParams.set("next", pathname);
      return NextResponse.redirect(loginUrl);
    }
    return response;
  }

  if (isAdminPageRoute || isAdminApiRoute) {
    const { data: parentRow } = await supabase
      .from("parents")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();

    if (parentRow?.role !== "admin") {
      if (isAdminApiRoute) {
        return NextResponse.json(
          { error: "Forbidden: admin role required" },
          { status: 403 }
        );
      }
      return NextResponse.redirect(new URL("/family", request.url));
    }
  }

  if (isChildProtectedRoute) {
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
  matcher: [
    "/family/:path*",
    "/dashboard/:path*",
    "/onboarding/:path*",
    "/child/:path*",
    "/admin/:path*",
    "/api/admin/:path*",
    "/api/family/:path*",
  ],
};
