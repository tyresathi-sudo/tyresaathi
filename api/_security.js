/**
 * Shared Vercel Serverless API Security Middleware
 * Enforces CORS origin allowlist, HTTP method guards, security headers,
 * IP sliding-window rate limiting, and Firebase ID token verification.
 */

const ALLOWED_ORIGINS = new Set([
  "https://tyresathi-93306.web.app",
  "https://tyresathi-93306.firebaseapp.com",
  "https://tyresaathi.vercel.app",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
]);

// Best-effort per-instance sliding window rate limit store
const rateBuckets = new Map();

export function applySecurityHeaders(req, res) {
  const origin = req.headers?.origin || "";
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "no-store, max-age=0");
}

export function getClientIp(req) {
  const forwarded = req.headers?.["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.length > 0) {
    return forwarded.split(",")[0].trim();
  }
  return req.socket?.remoteAddress || "unknown";
}

export function checkRateLimit(req, { windowMs = 60_000, maxRequests = 20 } = {}) {
  const ip = getClientIp(req);
  const now = Date.now();
  const entry = rateBuckets.get(ip) || [];
  const recent = entry.filter((ts) => now - ts < windowMs);

  if (recent.length >= maxRequests) {
    rateBuckets.set(ip, recent);
    return { allowed: false, remaining: 0 };
  }

  recent.push(now);
  rateBuckets.set(ip, recent);

  // Prevent unbounded memory growth
  if (rateBuckets.size > 2000) {
    const oldestKey = rateBuckets.keys().next().value;
    rateBuckets.delete(oldestKey);
  }

  return { allowed: true, remaining: maxRequests - recent.length };
}

export function enforceApiGuard(req, res, { allowedMethods = ["POST"], rateLimit = { windowMs: 60_000, maxRequests: 20 } } = {}) {
  applySecurityHeaders(req, res);

  if (req.method === "OPTIONS") {
    res.status(204).end();
    return false;
  }

  const origin = req.headers?.origin;
  if (origin && !ALLOWED_ORIGINS.has(origin)) {
    res.status(403).json({ ok: false, error: "Origin not allowed" });
    return false;
  }

  if (!allowedMethods.includes(req.method)) {
    res.status(405).json({ ok: false, error: "Method not allowed" });
    return false;
  }

  const rl = checkRateLimit(req, rateLimit);
  if (!rl.allowed) {
    res.status(429).json({ ok: false, error: "Too many requests. Please slow down." });
    return false;
  }

  return true;
}

/**
 * Verify Firebase Auth ID Token via Google Identity Toolkit REST API.
 * Requires FIREBASE_WEB_API_KEY env var on Vercel.
 */
export async function verifyFirebaseIdToken(req) {
  const authHeader = req.headers?.authorization || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  const apiKey = process.env.FIREBASE_WEB_API_KEY || process.env.VITE_FIREBASE_API_KEY;

  if (!token || !apiKey) {
    return null;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken: token }),
        signal: controller.signal,
      }
    );
    if (!resp.ok) return null;
    const data = await resp.json();
    const user = data?.users?.[0];
    if (!user?.localId) return null;
    return {
      uid: user.localId,
      email: user.email || "",
      emailVerified: Boolean(user.emailVerified),
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
