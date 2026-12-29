import type { NextRequest } from "next/server";

/**
 * Check the browser's Origin exactly. Next's Node server normalizes its
 * numeric loopback bind host to localhost in nextUrl, even when the actual
 * HTTP Host and browser origin are 127.0.0.1. Correct that narrow case only.
 * Never trust a caller-supplied forwarded-host header or accept the other
 * loopback origin when the browser requested the numeric host.
 */
export function isSameOriginMutation(request: Pick<NextRequest, "headers" | "nextUrl">): boolean {
  const origin = request.headers.get("origin");
  const url = request.nextUrl;
  if (!origin) return false;

  const numericLoopbackHost = `127.0.0.1${url.port ? `:${url.port}` : ""}`;
  if (url.hostname === "localhost" && request.headers.get("host") === numericLoopbackHost) {
    return origin === `${url.protocol}//${numericLoopbackHost}`;
  }

  return origin === url.origin;
}
