/**
 * Shared Vercel Serverless API Security Middleware
 * Enforces CORS origin allowlist, HTTP method guards, Content-Type & body size limits,
 * security headers, per-endpoint IP rate limiting, and Firebase ID token verification.
 */

const ALLOWED_ORIGINS = new Set([
  "https://tyresathi-93306.web.app",
  "https://tyresathi-93306.firebaseapp.com",
  "https://tyresaathi.vercel.app",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
]);

const ADMIN_EMAILS = new Set(["tyresathi@gmail.com"]);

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
  res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains; preload");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-store");
  res.setHeader("Cache-Control", "no-store, max-age=0");
}

export function getClientIp(req) {
  const forwarded = req.headers?.["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.length > 0) {
    return forwarded.split(",")[0].trim();
  }
  return req.socket?.remoteAddress || "unknown";
}

export function checkRateLimit(req, { keyPrefix = "api", windowMs = 60_000, maxRequests = 20 } = {}) {
  const ip = getClientIp(req);
  const bucketKey = `${keyPrefix}:${ip}`;
  const now = Date.now();
  const entry = rateBuckets.get(bucketKey) || [];
  const recent = entry.filter((ts) => now - ts < windowMs);

  if (recent.length >= maxRequests) {
    rateBuckets.set(bucketKey, recent);
    return { allowed: false, remaining: 0 };
  }

  recent.push(now);
  rateBuckets.set(bucketKey, recent);

  if (rateBuckets.size > 3000) {
    const oldestKey = rateBuckets.keys().next().value;
    rateBuckets.delete(oldestKey);
  }

  return { allowed: true, remaining: maxRequests - recent.length };
}

export function enforceApiGuard(
  req,
  res,
  {
    allowedMethods = ["POST"],
    requireJson = true,
    maxBodyBytes = 32_768,
    rateLimit = { keyPrefix: "api", windowMs: 60_000, maxRequests: 20 },
  } = {}
) {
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

  if (req.method !== "GET" && req.method !== "HEAD") {
    const contentLength = Number(req.headers?.["content-length"] || 0);
    if (contentLength > maxBodyBytes) {
      res.status(413).json({ ok: false, error: "Payload too large" });
      return false;
    }
    if (requireJson) {
      const contentType = String(req.headers?.["content-type"] || "").toLowerCase();
      if (!contentType.includes("application/json")) {
        res.status(415).json({ ok: false, error: "Content-Type must be application/json" });
        return false;
      }
    }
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
 * Requires FIREBASE_WEB_API_KEY (or VITE_FIREBASE_API_KEY) env var on Vercel.
 */
export async function verifyFirebaseIdToken(req) {
  const authHeader = req.headers?.authorization || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  const apiKey = process.env.FIREBASE_WEB_API_KEY || process.env.VITE_FIREBASE_API_KEY;

  if (!token || token.length > 4096 || !apiKey) {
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
    if (!user?.localId || user.disabled) return null;
    return {
      uid: user.localId,
      email: (user.email || "").toLowerCase(),
      emailVerified: Boolean(user.emailVerified),
      idToken: token,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function requireAuth(req, res) {
  const user = await verifyFirebaseIdToken(req);
  if (!user) {
    res.status(401).json({ ok: false, error: "Authentication required" });
    return null;
  }
  return user;
}

export async function requireAdmin(req, res) {
  const user = await requireAuth(req, res);
  if (!user) return null;
  if (!ADMIN_EMAILS.has(user.email) || !user.emailVerified) {
    res.status(403).json({ ok: false, error: "Admin privileges required" });
    return null;
  }
  return user;
}
