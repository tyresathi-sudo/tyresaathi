import { enforceApiGuard } from "./_security.js";

export default function handler(req, res) {
  if (!enforceApiGuard(req, res, { allowedMethods: ["GET"], rateLimit: { windowMs: 60_000, maxRequests: 30 } })) {
    return;
  }
  return res.status(200).json({ ok: true, service: "tyresaathi-api" });
}
