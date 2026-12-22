import { enforceApiGuard, getClientIp } from "./_security.js";

export default async function handler(req, res) {
  if (!enforceApiGuard(req, res, { allowedMethods: ["POST"], rateLimit: { windowMs: 60_000, maxRequests: 15 } })) {
    return;
  }

  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) {
    return res.status(503).json({ ok: false, error: "Turnstile verification not configured on server" });
  }

  const token = typeof req.body?.token === "string" ? req.body.token.trim() : "";
  if (!token || token.length > 4096) {
    return res.status(400).json({ ok: false, error: "Missing or invalid challenge token" });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const body = new URLSearchParams();
    body.set("secret", secret);
    body.set("response", token);
    body.set("remoteip", getClientIp(req));

    const verifyResp = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
      signal: controller.signal,
    });

    if (!verifyResp.ok) {
      return res.status(502).json({ ok: false, error: "Challenge provider unreachable" });
    }

    const result = await verifyResp.json();
    if (!result?.success) {
      return res.status(403).json({ ok: false, error: "Bot challenge failed" });
    }

    return res.status(200).json({ ok: true });
  } catch {
    return res.status(504).json({ ok: false, error: "Challenge verification timed out" });
  } finally {
    clearTimeout(timer);
  }
}
