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

  if (pathname.startsWith("/preview")) {
    if (process.env.NODE_ENV === "production") {
      return new NextResponse(null, { status: 404 });
    }
    return response;
  }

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
  const restrictedCookie=request.cookies.get("kidzilla_learner_session")?.value;
  const isChildApiRoute=pathname.startsWith("/api/child");
  const isExitChildModeEndpoint=pathname==="/api/family/exit-child-mode";
  // The restricted entry route verifies Auth, exact origin and parent
  // permission itself. Avoid a parallel middleware Auth refresh whose
  // Set-Cookie response could reintroduce the old browser token.
  if(process.env.LEARNER_SESSION_V2_ENABLED==="true"&&pathname==="/api/family/enter-child-mode")return response;
  // A restricted learner is deliberately not an authenticated Supabase
  // parent. Child routes and the password exit endpoint validate the opaque
  // credential server-side; do not redirect them to parent login here.
  if(restrictedCookie){
    if(isChildProtectedRoute||isChildApiRoute||isExitChildModeEndpoint)return response;
    if(isParentApiRoute||isAdminApiRoute)return NextResponse.json({error:"Parent gate required."},{status:403});
    if(isParentProtectedRoute||isAdminPageRoute)return NextResponse.redirect(new URL("/child/home",request.url));
  }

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

  // Enforce Child Mode isolation on the server: while a child is active in Child Mode,
  // all parent pages (/dashboard, /family, /onboarding), /admin, and /api/family/*
  // (except the parent gate exit endpoint) are unreachable until the parent gate clears the cookie.
  const activeChildCookie = request.cookies.get(ACTIVE_CHILD_COOKIE)?.value;
  const isChildModeActive = Boolean(activeChildCookie && activeChildCookie.trim().length > 0);


  if (isChildModeActive && !isExitChildModeEndpoint) {
    if (isParentApiRoute || isAdminApiRoute) {
      return NextResponse.json(
        { error: "Parent gate required: leave Child Mode before accessing parent routes." },
        { status: 403 }
      );
    }
    if (isParentProtectedRoute || isAdminPageRoute) {
      return NextResponse.redirect(new URL("/child/home", request.url));
    }
  }

  if((isParentProtectedRoute||isParentApiRoute||isAdminPageRoute||isAdminApiRoute)&&!isExitChildModeEndpoint){
    const {data:permitted,error}=await supabase.rpc("parent_session_data_access_allowed");
    if(error||permitted!==true){
      if(isParentApiRoute||isAdminApiRoute)return NextResponse.json({error:"Parent session is locked."},{status:403});
      return NextResponse.redirect(new URL("/auth/login",request.url));
    }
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
      redirectResponse.cookies.set(ACTIVE_CHILD_COOKIE, "", {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: 0,
      });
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
    "/api/child/:path*",
    "/preview/:path*",
  ],
};
