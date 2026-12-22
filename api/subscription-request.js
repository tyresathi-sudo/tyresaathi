import { enforceApiGuard, requireAuth } from "./_security.js";

const SERVER_PLANS = {
  pro_partner: { name: "Pro Partner Plan", monthly: 299, yearly: 2499 },
  elite_vip: { name: "Elite VIP Dealer", monthly: 699, yearly: 5999 },
};

const ALLOWED_METHODS = new Set(["upi", "bank", "card"]);
const PROJECT_ID = process.env.VITE_FIREBASE_PROJECT_ID || "tyresathi-93306";

function sanitizeStr(val, maxLen = 100) {
  return String(val || "")
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .trim()
    .slice(0, maxLen);
}

export default async function handler(req, res) {
  if (
    !enforceApiGuard(req, res, {
      allowedMethods: ["POST"],
      rateLimit: { keyPrefix: "sub_req", windowMs: 600_000, maxRequests: 5 },
    })
  ) {
    return;
  }

  const user = await requireAuth(req, res);
  if (!user) return;

  const planId = sanitizeStr(req.body?.planId, 40);
  const billingCycle = req.body?.billingCycle === "yearly" ? "yearly" : "monthly";
  const paymentMethod = ALLOWED_METHODS.has(req.body?.paymentMethod) ? req.body.paymentMethod : "upi";
  const shopName = sanitizeStr(req.body?.shopName || "TyreSaathi Partner", 80);

  const plan = SERVER_PLANS[planId];
  if (!plan) {
    return res.status(400).json({ ok: false, error: "Invalid subscription plan selected" });
  }

  // Server computes authoritative amount (never trust client-sent price)
  const authoritativeAmount = billingCycle === "yearly" ? plan.yearly : plan.monthly;
  const nowIso = new Date().toISOString();

  const firestoreDoc = {
    fields: {
      userId: { stringValue: user.uid },
      userEmail: { stringValue: user.email },
      shopName: { stringValue: shopName },
      planId: { stringValue: planId },
      planName: { stringValue: plan.name },
      billingCycle: { stringValue: billingCycle },
      amount: { integerValue: String(authoritativeAmount) },
      paymentMethod: { stringValue: paymentMethod },
      status: { stringValue: "pending_verification" },
      createdAt: { stringValue: nowIso },
      verifiedByServerApi: { booleanValue: true },
    },
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const fsResp = await fetch(
      `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(PROJECT_ID)}/databases/(default)/documents/subscription_requests`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${user.idToken}`,
        },
        body: JSON.stringify(firestoreDoc),
        signal: controller.signal,
      }
    );

    if (!fsResp.ok) {
      return res.status(502).json({ ok: false, error: "Could not record subscription request" });
    }

    const saved = await fsResp.json();
    return res.status(201).json({
      ok: true,
      requestId: saved?.name?.split("/").pop() || "",
      amount: authoritativeAmount,
      status: "pending_verification",
    });
  } catch {
    return res.status(504).json({ ok: false, error: "Request timed out" });
  } finally {
    clearTimeout(timer);
  }
}
