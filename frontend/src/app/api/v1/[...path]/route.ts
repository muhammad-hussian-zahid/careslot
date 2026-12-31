import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";

const backend = process.env.BACKEND_API_URL ?? "http://localhost:8000";
const proxySecret = process.env.PROXY_SHARED_SECRET ?? "";
const secure = process.env.NODE_ENV === "production";
const cookieOptions = { httpOnly: true, secure, sameSite: "lax" as const, path: "/" };
// Keep in step with the API's ACCESS_TOKEN_MINUTES / REFRESH_TOKEN_DAYS.
const accessMaxAge = Number(process.env.ACCESS_TOKEN_MINUTES ?? 15) * 60;
const refreshMaxAge = Number(process.env.REFRESH_TOKEN_DAYS ?? 14) * 24 * 60 * 60;

/** Only these API areas are reachable through the browser-facing proxy. */
const ALLOWED_PREFIXES = ["auth/", "specialties", "doctors", "appointments", "doctor/", "admin/", "assistant/"];
const STATE_CHANGING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

type Context = { params: Promise<{ path: string[] }> };
type TokenPair = { access_token: string; refresh_token: string; user: unknown };

/** "rejected" means the API refused the token; "unavailable" is a hiccup that must not sign the user out. */
type RefreshResult = TokenPair | "rejected" | "unavailable";

/** Concurrent 401s that carry the same refresh token share one rotation instead of racing. */
const inflightRefresh = new Map<string, Promise<RefreshResult>>();

function refreshTokens(refresh: string, request: NextRequest): Promise<RefreshResult> {
  const existing = inflightRefresh.get(refresh);
  if (existing) return existing;
  const pending = fetch(`${backend}/api/v1/auth/refresh`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...proxyHeaders(request) },
    body: JSON.stringify({ refresh_token: refresh }),
    cache: "no-store",
  })
    .then(async (response): Promise<RefreshResult> => {
      if (response.ok) return (await response.json()) as TokenPair;
      return response.status === 401 ? "rejected" : "unavailable";
    })
    .catch((): RefreshResult => "unavailable")
    .finally(() => {
      // Keep the result briefly so requests that arrive just after rotation reuse it.
      setTimeout(() => inflightRefresh.delete(refresh), 5_000);
    });
  inflightRefresh.set(refresh, pending);
  return pending;
}

function clientIp(request: NextRequest): string | undefined {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || undefined;
}

function proxyHeaders(request: NextRequest): Record<string, string> {
  if (!proxySecret) return {};
  const ip = clientIp(request);
  return { "X-CareSlot-Proxy": proxySecret, ...(ip ? { "X-Forwarded-For": ip } : {}) };
}

function setSessionCookies(response: NextResponse, tokens: TokenPair) {
  response.cookies.set("care_access", tokens.access_token, { ...cookieOptions, maxAge: accessMaxAge });
  response.cookies.set("care_refresh", tokens.refresh_token, { ...cookieOptions, maxAge: refreshMaxAge });
}

function clearSessionCookies(response: NextResponse) {
  response.cookies.delete("care_access");
  response.cookies.delete("care_refresh");
}

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

/** Rejects cross-site state-changing requests: the Origin must match the host serving the app. */
function isCrossSite(request: NextRequest): boolean {
  if (!STATE_CHANGING.has(request.method)) return false;
  const origin = request.headers.get("origin");
  if (!origin) return request.headers.get("sec-fetch-site") === "cross-site";
  try {
    const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
    return new URL(origin).host !== host;
  } catch {
    return true;
  }
}

/** The API being down is reported as JSON the UI can explain, and signing out still works. */
async function handler(request: NextRequest, context: Context): Promise<NextResponse> {
  const pathName = (await context.params).path.join("/");
  try {
    return await proxy(request, pathName);
  } catch {
    if (pathName === "auth/logout" && request.method === "POST" && !isCrossSite(request)) {
      const response = new NextResponse(null, { status: 204 });
      clearSessionCookies(response);
      return response;
    }
    return errorResponse(502, "upstream_unavailable", "CareSlot is not responding right now. Please try again in a moment.");
  }
}

async function proxy(request: NextRequest, pathName: string): Promise<NextResponse> {
  if (!ALLOWED_PREFIXES.some((prefix) => pathName === prefix.replace(/\/$/, "") || pathName.startsWith(prefix))) {
    return errorResponse(404, "not_found", "Not found");
  }
  if (isCrossSite(request)) {
    return errorResponse(403, "forbidden_origin", "Cross-site requests are not allowed");
  }

  const jar = await cookies();
  const access = jar.get("care_access")?.value;
  const refresh = jar.get("care_refresh")?.value;

  // Session probe for the UI: answers 200 with `user: null` instead of a 401 when signed out.
  if (pathName === "auth/session" && request.method === "GET") {
    if (!access && !refresh) return NextResponse.json({ user: null });
    const me = await forward(request, "auth/me", access);
    if (me.ok) return NextResponse.json({ user: await me.json() });
    if (me.status === 401 && refresh) {
      const tokens = await refreshTokens(refresh, request);
      if (typeof tokens === "object") {
        const response = NextResponse.json({ user: tokens.user });
        setSessionCookies(response, tokens);
        return response;
      }
      if (tokens === "unavailable") return errorResponse(503, "session_unavailable", "Your session couldn't be checked. Please try again.");
    }
    if (me.status !== 401) return errorResponse(503, "session_unavailable", "Your session couldn't be checked. Please try again.");
    const response = NextResponse.json({ user: null });
    clearSessionCookies(response);
    return response;
  }

  // The assistant also answers visitors, so the API can't tell an expired session from no session by itself.
  // Renew it first, and carry on as a visitor when it can't be renewed.
  const worksSignedOut = pathName.startsWith("assistant/");
  const isAuth = ["auth/login", "auth/register", "auth/refresh"].includes(pathName);
  const body = request.method === "GET" || request.method === "HEAD" ? undefined : await request.text();

  const renewFirst = worksSignedOut && !access && Boolean(refresh);
  let upstream = renewFirst ? null : await forward(request, pathName, isAuth ? undefined : access, body);
  let rotated: TokenPair | null = null;
  let refreshRejected = false;
  if ((!upstream || upstream.status === 401) && refresh && !isAuth) {
    const result = await refreshTokens(refresh, request);
    if (result === "unavailable" && pathName !== "auth/logout") {
      return errorResponse(503, "session_unavailable", "Your session couldn't be checked. Please try again.");
    }
    refreshRejected = result === "rejected";
    if (typeof result === "object") rotated = result;
    if (rotated) upstream = await forward(request, pathName, rotated.access_token, body);
    else if (worksSignedOut && refreshRejected) upstream = await forward(request, pathName, undefined, body);
  }
  if (!upstream) return errorResponse(503, "session_unavailable", "Your session couldn't be checked. Please try again.");

  if (isAuth && upstream.ok) {
    const tokens = (await upstream.json()) as TokenPair;
    const response = NextResponse.json({ user: tokens.user }, { status: upstream.status });
    setSessionCookies(response, tokens);
    return response;
  }

  if (pathName === "auth/logout") {
    const response = new NextResponse(null, { status: upstream.ok ? upstream.status : 204 });
    clearSessionCookies(response);
    return response;
  }

  const responseBody = upstream.status === 204 ? null : await upstream.text();
  const response = new NextResponse(responseBody, {
    status: upstream.status,
    headers: { "Content-Type": upstream.headers.get("Content-Type") ?? "application/json" },
  });
  if (rotated) setSessionCookies(response, rotated);
  else if (refreshRejected) clearSessionCookies(response);
  return response;
}

function forward(request: NextRequest, pathName: string, token?: string, body?: string) {
  const idempotencyKey = request.headers.get("Idempotency-Key");
  const requestId = request.headers.get("X-Request-ID");
  return fetch(`${backend}/api/v1/${pathName}${request.nextUrl.search}`, {
    method: pathName === "auth/me" ? "GET" : request.method,
    headers: {
      "Content-Type": "application/json",
      ...proxyHeaders(request),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
      ...(requestId ? { "X-Request-ID": requestId } : {}),
    },
    body,
    cache: "no-store",
  });
}

export const GET = handler;
export const POST = handler;
export const PUT = handler;
export const PATCH = handler;
export const DELETE = handler;
