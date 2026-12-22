/**
 * Shared client-side input sanitization & anti-spam rate-limit helpers.
 */

const cooldownMap = new Map();

/**
 * Strip ASCII control characters and enforce max character length.
 */
export function sanitizeText(value, maxLength = 300) {
  if (value === null || value === undefined) return "";
  return String(value)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim()
    .slice(0, maxLength);
}

/**
 * Validate 10-digit Indian mobile number (starts with 6-9).
 */
export function normalizeIndianPhone(rawPhone) {
  return String(rawPhone || "").replace(/\D/g, "").slice(-10);
}

export function isValidIndianPhone(rawPhone) {
  const clean = normalizeIndianPhone(rawPhone);
  return /^[6-9]\d{9}$/.test(clean);
}

/**
 * Validate safe HTTPS URLs.
 */
export function isValidHttpsUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return false;
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Prevent rapid double-submissions / spam floods on public forms.
 * Returns { allowed: boolean, waitSeconds: number }.
 */
export function checkClientCooldown(actionKey, cooldownMs = 10000) {
  const now = Date.now();
  const last = cooldownMap.get(actionKey) || 0;
  const elapsed = now - last;
  if (elapsed < cooldownMs) {
    return {
      allowed: false,
      waitSeconds: Math.ceil((cooldownMs - elapsed) / 1000),
    };
  }
  cooldownMap.set(actionKey, now);
  return { allowed: true, waitSeconds: 0 };
}
