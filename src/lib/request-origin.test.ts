import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { isSameOriginMutation } from "./request-origin";

function request(url: string, origin: string | null, host: string, forwardedHost?: string) {
  const headers = new Headers({ host });
  if (origin) headers.set("origin", origin);
  if (forwardedHost) headers.set("x-forwarded-host", forwardedHost);
  return new NextRequest(url, { method: "POST", headers });
}

describe("same-origin lesson and tutor requests", () => {
  it("accepts the exact public origin", () => {
    expect(isSameOriginMutation(request("https://example.test/api", "https://example.test", "example.test"))).toBe(true);
  });
  it("accepts numeric loopback when Next normalizes its URL to localhost", () => {
    expect(isSameOriginMutation(request("http://localhost:3002/api", "http://127.0.0.1:3002", "127.0.0.1:3002"))).toBe(true);
  });
  it("does not make localhost and numeric loopback interchangeable", () => {
    expect(isSameOriginMutation(request("http://localhost:3002/api", "http://localhost:3002", "127.0.0.1:3002"))).toBe(false);
    expect(isSameOriginMutation(request("http://localhost:3002/api", "http://127.0.0.1:3003", "127.0.0.1:3002"))).toBe(false);
    expect(isSameOriginMutation(request("http://localhost:3002/api", "http://127.0.0.1:3002", "localhost:3002"))).toBe(false);
  });
  it("rejects missing, opaque, cross-origin, wrong-scheme and forwarded-host spoofing", () => {
    for (const origin of [null, "null", "https://evil.test", "http://example.test", "https://127.0.0.1"]) {
      expect(isSameOriginMutation(request("https://example.test/api", origin, "example.test", "evil.test"))).toBe(false);
    }
  });
});
