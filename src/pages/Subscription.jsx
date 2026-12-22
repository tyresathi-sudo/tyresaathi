import React, { useState, useEffect } from "react";
import { useAuth } from "../context/AuthContext";
import {
  Crown,
  CheckCircle2,
  Sparkles,
  Zap,
  ShieldCheck,
  Flame,
  Star,
  ChevronDown,
  ChevronUp,
  CreditCard,
  QrCode,
  X,
  Phone,
  MessageSquare,
  Gift,
  Tag,
  Building2,
  Copy,
  Check
} from "lucide-react";
import { getActiveSubscriptionConfig, SUBSCRIPTION_FAQS } from "../config/subscriptionPlans";
import { getAdminBankConfig, getUpiQrCodeUrl } from "../config/paymentConfig";
import { db } from "../firebase";
import { doc, addDoc, collection, serverTimestamp } from "firebase/firestore";

export default function Subscription() {
  const { user, profile, updateUserProfile } = useAuth();
  const [config, setConfig] = useState(getActiveSubscriptionConfig);
  const [bankConfig, setBankConfig] = useState(getAdminBankConfig);
  const [copiedKey, setCopiedKey] = useState("");
  const [billingCycle, setBillingCycle] = useState("monthly"); // 'monthly' or 'yearly'
  const [selectedPlan, setSelectedPlan] = useState(null);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState("upi"); // 'upi', 'bank', 'card'
  const [processing, setProcessing] = useState(false);
  const [openFaqIdx, setOpenFaqIdx] = useState(null);

  // Sync with dynamic updates
  useEffect(() => {
    const handlePlanUpdate = () => {
      setConfig(getActiveSubscriptionConfig());
    };
    const handleBankUpdate = () => {
      setBankConfig(getAdminBankConfig());
    };
    window.addEventListener("tyresaathi_subscription_updated", handlePlanUpdate);
    window.addEventListener("tyresaathi_bank_config_updated", handleBankUpdate);
    window.addEventListener("storage", handlePlanUpdate);
    window.addEventListener("storage", handleBankUpdate);
    return () => {
      window.removeEventListener("tyresaathi_subscription_updated", handlePlanUpdate);
      window.removeEventListener("tyresaathi_bank_config_updated", handleBankUpdate);
      window.removeEventListener("storage", handlePlanUpdate);
      window.removeEventListener("storage", handleBankUpdate);
    };
  }, []);

  const handleCopyText = (text, key) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(""), 3000);
  };

  const currentPlanId = profile?.subscriptionPlan || "free_lifetime";
  const plans = config.plans || [];
  const launchFreeMode = config.launchFreeMode;

  const handleOpenUpgrade = (plan) => {
    if (plan.id === "free_lifetime") {
      alert("Your 'Lifetime Free Plan' is already active! 🎉");
      return;
    }
    setSelectedPlan(plan);
    setPaymentModalOpen(true);
  };

  const handleProcessPayment = async () => {
    if (!selectedPlan) return;
    if (!user?.uid) {
      alert("Plan upgrade request bhejne ke liye kripya pehle login karein.");
      window.location.href = "/login";
      return;
    }

    setProcessing(true);

    try {
      const actualAmount = launchFreeMode ? 0 : (billingCycle === "monthly" ? selectedPlan.priceMonthly : selectedPlan.priceYearly);

      // Prefer authenticated server-side API route on Vercel; fall back cleanly to Firestore on local Vite dev
      let submittedViaApi = false;
      if (typeof user?.getIdToken === "function") {
        try {
          const idToken = await user.getIdToken();
          const apiResp = await fetch("/api/subscription-request", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({
              planId: selectedPlan.id,
              billingCycle,
              paymentMethod,
              shopName: profile?.shopName || "TyreSaathi Partner",
            }),
          });
          if (apiResp.ok) {
            submittedViaApi = true;
          } else if (apiResp.status === 401 || apiResp.status === 400 || apiResp.status === 429) {
            const errJson = await apiResp.json().catch(() => ({}));
            throw new Error(errJson?.error || "Subscription request rejected");
          }
        } catch (apiErr) {
          if (apiErr?.message && (apiErr.message.includes("rejected") || apiErr.message.includes("Too many"))) {
            throw apiErr;
          }
        }
      }

      if (!submittedViaApi) {
        const requestPayload = {
          userId: user.uid,
          userEmail: user.email || profile?.email || "",
          shopName: profile?.shopName || "TyreSaathi Partner",
          planId: selectedPlan.id,
          planName: selectedPlan.name,
          billingCycle,
          amount: actualAmount,
          paymentMethod,
          isLaunchOffer: launchFreeMode,
          status: "pending_verification",
          createdAt: new Date().toISOString(),
          timestamp: serverTimestamp(),
        };
        await addDoc(collection(db, "subscription_requests"), requestPayload);
      }

      setProcessing(false);
      setPaymentModalOpen(false);
      alert(
        `✅ Aapki "${selectedPlan.name}" plan request submit ho gayi hai! Admin payment verification ke baad aapka plan activate ho jayega.`
      );
    } catch (err) {
      console.warn("Subscription request submit error:", err);
      setProcessing(false);
      alert("Request bhejne me dikkat aayi: " + (err?.message || "Please try again."));
    }
  };

  return (
    <div className="subscription-page-container">
      {/* ❌ Clean Circular Top-Right Close Button */}
      <button
        type="button"
        className="btn-close-subscription-page"
        onClick={() => {
          if (window.history.length > 1) {
            window.history.back();
          } else {
            window.location.href = "/";
          }
        }}
        title="Close (वापस जाएं)"
        aria-label="Close subscription plans"
      >
        <X size={20} strokeWidth={2.5} />
      </button>

      {/* 🌟 Top Hero Header */}
      <div className="pricing-hero-header">
        <div className="pricing-badge-pill">
          <Crown size={14} color="#FFD200" />
          <span>PARTNER MEMBERSHIP & GROWTH PLANS</span>
        </div>
        <h1 className="pricing-main-title">
          Grow Your Business & Become the <span className="highlight-text">#1 Tyre Hub</span>
        </h1>
        <p className="pricing-sub-desc">
          <strong>100% Free Forever</strong> for small shops. Upgrade anytime to boost customer leads, get verified badges, and advertise on the homepage.
        </p>

        {/* Launch Free Mode Notification Banner */}
        {launchFreeMode && (
          <div className="launch-free-banner">
            <Gift size={18} color="#FFD200" />
            <div>
              <strong>🚀 Special Launch Offer Active:</strong>
              <span> {config.launchBannerNote || "All partner plans are currently 100% FREE during the launch period! Activate any tier for ₹0."}</span>
            </div>
          </div>
        )}

        {/* Monthly / Yearly Billing Toggle */}
        <div className="billing-cycle-toggle-box">
          <button
            className={`cycle-btn ${billingCycle === "monthly" ? "cycle-btn-active" : ""}`}
            onClick={() => setBillingCycle("monthly")}
          >
            Monthly Billing
          </button>
          <button
            className={`cycle-btn ${billingCycle === "yearly" ? "cycle-btn-active" : ""}`}
            onClick={() => setBillingCycle("yearly")}
          >
            Yearly Billing
            <span className="save-pill">⚡ SAVE 30%</span>
          </button>
        </div>
      </div>

      {/* 💳 3 Subscription Plan Cards */}
      <div className="plans-cards-grid">
        {plans.map((plan) => {
          const isCurrent = currentPlanId === plan.id;
          const rawPrice = billingCycle === "monthly" ? plan.priceMonthly : plan.priceYearly;
          const price = launchFreeMode ? 0 : rawPrice;

          return (
            <div
              key={plan.id}
              className={`plan-card ${plan.popular ? "plan-card-popular" : ""} ${isCurrent ? "plan-card-current" : ""}`}
            >
              {plan.popular && (
                <div className="popular-ribbon">
                  <Flame size={12} /> {plan.badge}
                </div>
              )}

              <div className="plan-card-top">
                <span className="plan-badge-tag" style={{ color: plan.color, background: `${plan.color}15`, border: `1px solid ${plan.color}35` }}>
                  {plan.hindiName || plan.name}
                </span>
                <h3 className="plan-title">{plan.name}</h3>
                <p className="plan-tagline">{plan.tagline}</p>
              </div>

              {/* Price Row */}
              <div className="plan-price-wrap">
                {plan.id === "free_lifetime" || (rawPrice === 0 && !launchFreeMode) ? (
                  <div className="free-price-box">
                    <span className="price-big">₹0</span>
                    <span className="price-period">/ Lifetime Free</span>
                  </div>
                ) : launchFreeMode ? (
                  <div className="launch-pricing-box">
                    <div className="striked-row">
                      <span className="price-strikethrough">₹{rawPrice.toLocaleString()}</span>
                      <span className="free-offer-badge">100% FREE NOW</span>
                    </div>
                    <div className="launch-zero-row">
                      <span className="price-big text-green">₹0</span>
                      <span className="price-period">/ Launch Access</span>
                    </div>
                  </div>
                ) : (
                  <div className="paid-price-box">
                    <span className="price-currency">₹</span>
                    <span className="price-big">{price.toLocaleString()}</span>
                    <span className="price-period">
                      /{billingCycle === "monthly" ? "month" : "year"}
                    </span>
                  </div>
                )}
              </div>

              {/* Action Button */}
              <div className="plan-cta-box">
                {isCurrent ? (
                  <button className="btn-plan-active" disabled>
                    <CheckCircle2 size={15} /> Current Active Plan
                  </button>
                ) : (
                  <button
                    className={`btn-plan-upgrade ${plan.popular ? "btn-popular-upgrade" : ""}`}
                    onClick={() => handleOpenUpgrade(plan)}
                  >
                    <Zap size={15} /> {launchFreeMode ? `Claim Free ${plan.name} →` : `Upgrade to ${plan.name} →`}
                  </button>
                )}
              </div>

              {/* Feature List */}
              <div className="plan-features-list">
                <span className="features-header">What's Included:</span>
                {plan.features.map((feat, idx) => (
                  <div key={idx} className="feature-item-row">
                    <CheckCircle2 size={15} className="feature-check-icon" color="#16a34a" />
                    <span>{feat}</span>
                  </div>
                ))}

                {plan.limitations && plan.limitations.length > 0 && (
                  <div className="limitations-wrap">
                    {plan.limitations.map((lim, lIdx) => (
                      <div key={lIdx} className="limitation-item-row">
                        <span className="lim-dash">•</span>
                        <span>{lim}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* ❓ FAQs Accordion Section */}
      <div className="pricing-faq-section">
        <h2 className="faq-main-title">Frequently Asked Questions (FAQs)</h2>
        <div className="faq-list-wrap">
          {SUBSCRIPTION_FAQS.map((faq, idx) => {
            const isOpen = openFaqIdx === idx;
            return (
              <div
                key={idx}
                className={`faq-item-card ${isOpen ? "faq-item-open" : ""}`}
                onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
              >
                <div className="faq-question-row">
                  <h4 className="faq-question">{faq.q}</h4>
                  <span className="faq-toggle-icon">
                    {isOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                  </span>
                </div>
                {isOpen && <p className="faq-answer">{faq.a}</p>}
              </div>
            );
          })}
        </div>
      </div>

      {/* 🌟 Payment Modal */}
      {paymentModalOpen && selectedPlan && (
        <div className="modal-backdrop" onClick={() => setPaymentModalOpen(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <Crown size={18} color="#FFD200" />
                <h3 className="modal-title">Upgrade to {selectedPlan.name}</h3>
              </div>
              <button className="modal-close-btn" onClick={() => setPaymentModalOpen(false)}>
                <X size={18} />
              </button>
            </div>

            <div className="checkout-body">
              {/* Order Summary Box */}
              <div className="order-summary-card">
                <div className="summary-row">
                  <span>Selected Plan:</span>
                  <strong>{selectedPlan.name}</strong>
                </div>
                <div className="summary-row">
                  <span>Billing Period:</span>
                  <span style={{ textTransform: "capitalize" }}>{billingCycle}</span>
                </div>
                <div className="summary-row total-row">
                  <span>Payable Amount:</span>
                  <strong className="summary-total-price" style={{ color: launchFreeMode ? "#16a34a" : "#c0392b" }}>
                    {launchFreeMode ? "₹0 (100% Free Launch Offer)" : `₹${(billingCycle === "monthly" ? selectedPlan.priceMonthly : selectedPlan.priceYearly).toLocaleString()}`}
                  </strong>
                </div>
              </div>

              {launchFreeMode ? (
                <div style={{ background: "rgba(22, 163, 74, 0.08)", border: "1px dashed #16a34a", borderRadius: "10px", padding: "14px", textAlign: "center", margin: "12px 0" }}>
                  <Gift size={22} color="#16a34a" style={{ margin: "0 auto 6px" }} />
                  <h4 style={{ margin: "0 0 4px", fontSize: "13.5px", color: "#16a34a" }}>🎉 100% Free Launch Offer Applied</h4>
                  <p style={{ margin: 0, fontSize: "12px", color: "#64748b" }}>
                    During the TyreSaathi launch period, this plan activates completely free (₹0). No payment required.
                  </p>
                </div>
              ) : (
                <div className="payment-content">
                  {/* Payment method selection if not free */}
                </div>
              )}

              {/* Action Buttons */}
              <div className="modal-actions-bar">
                <button
                  type="button"
                  className="btn-modal-cancel"
                  onClick={() => setPaymentModalOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn-modal-submit"
                  disabled={processing}
                  onClick={handleProcessPayment}
                >
                  {processing ? (
                    <span>Activating Plan...</span>
                  ) : launchFreeMode ? (
                    <span>🚀 Activate {selectedPlan.name} (Free ₹0)</span>
                  ) : (
                    <span>Confirm & Pay ₹{(billingCycle === "monthly" ? selectedPlan.priceMonthly : selectedPlan.priceYearly).toLocaleString()}</span>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* High-End Pricing Styling */}
      <style>{`
        .subscription-page-container {
          width: 100%;
          max-width: 100%;
          margin: 0;
          padding: 18px 0 60px 0;
          font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
          color: #0f172a;
          position: relative;
        }

        /* ❌ Top-Right Circular Close Button */
        .btn-close-subscription-page {
          position: absolute;
          top: 10px;
          right: 8px;
          width: 42px;
          height: 42px;
          border-radius: 50%;
          border: 1.5px solid var(--border, #cbd5e1);
          background: var(--surface, #ffffff);
          color: #475569;
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          box-shadow: 0 3px 10px rgba(0, 0, 0, 0.08);
          transition: all 0.2s ease;
          z-index: 20;
        }
        .btn-close-subscription-page:hover {
          background: #fee2e2;
          border-color: #ef4444;
          color: #dc2626;
          transform: rotate(90deg) scale(1.08);
        }
        @media (max-width: 600px) {
          .btn-close-subscription-page {
            top: 4px;
            right: 4px;
            width: 36px;
            height: 36px;
          }
        }

        .pricing-hero-header {
          text-align: center;
          max-width: 820px;
          margin: 0 auto 28px auto;
          padding: 0 16px;
        }

        .pricing-badge-pill {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          background: rgba(192, 57, 43, 0.08);
          border: 1px solid rgba(192, 57, 43, 0.2);
          color: #c0392b;
          font-size: 11.5px;
          font-weight: 800;
          padding: 5px 14px;
          border-radius: 20px;
          letter-spacing: 0.5px;
          margin-bottom: 10px;
        }

        .pricing-main-title {
          font-size: clamp(1.4rem, 2.5vw, 2.2rem);
          font-weight: 900;
          letter-spacing: -0.5px;
          margin: 0 0 8px 0;
          line-height: 1.25;
        }

        .highlight-text {
          background: linear-gradient(135deg, #FF416C 0%, #FF4B2B 100%);
          -webkit-background-clip: text;
          -webkit-text-fill-color: transparent;
        }

        .pricing-sub-desc {
          font-size: clamp(0.95rem, 1.1vw, 1.1rem);
          color: #475569;
          margin: 0 0 20px 0;
          line-height: 1.5;
        }

        .launch-free-banner {
          display: flex;
          align-items: center;
          gap: 12px;
          background: #f0fdf4;
          border: 1.5px dashed #22c55e;
          padding: 12px 18px;
          border-radius: 12px;
          text-align: left;
          margin: 0 auto 20px auto;
          max-width: 720px;
          font-size: 13.5px;
          color: #166534;
        }

        .billing-cycle-toggle-box {
          display: inline-flex;
          align-items: center;
          background: #f1f5f9;
          padding: 4px;
          border-radius: 26px;
          border: 1px solid #e2e8f0;
          gap: 4px;
        }

        .cycle-btn {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          background: transparent;
          border: none;
          padding: 8px 18px;
          border-radius: 22px;
          font-size: 13.5px;
          font-weight: 700;
          color: #475569;
          cursor: pointer;
          transition: all 0.2s ease;
        }

        .cycle-btn-active {
          background: #c0392b !important;
          color: #ffffff !important;
          box-shadow: 0 2px 10px rgba(192, 57, 43, 0.3);
        }

        .save-pill {
          background: #fef08a;
          color: #854d0e;
          font-size: 11px;
          font-weight: 800;
          padding: 2px 8px;
          border-radius: 10px;
        }

        /* Responsive Cards Grid */
        .plans-cards-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
          gap: 24px;
          margin-bottom: 44px;
          align-items: stretch;
          width: 100%;
        }

        .plan-card {
          background: #ffffff;
          border: 1.5px solid #e2e8f0;
          border-radius: 18px;
          padding: clamp(20px, 2.2vw, 26px);
          display: flex;
          flex-direction: column;
          position: relative;
          box-shadow: 0 4px 16px rgba(0, 0, 0, 0.04);
          transition: all 0.25s ease;
        }

        .plan-card-popular {
          border-color: #fca5a5;
          box-shadow: 0 6px 24px rgba(192, 57, 43, 0.1);
        }

        .popular-ribbon {
          position: absolute;
          top: -12px;
          left: 50%;
          transform: translateX(-50%);
          background: linear-gradient(135deg, #c0392b 0%, #dc2626 100%);
          color: #ffffff;
          font-size: 11px;
          font-weight: 800;
          padding: 4px 14px;
          border-radius: 18px;
          display: inline-flex;
          align-items: center;
          gap: 5px;
          box-shadow: 0 2px 10px rgba(192, 57, 43, 0.35);
          letter-spacing: 0.4px;
        }

        .plan-card-top {
          margin-bottom: 14px;
        }

        .plan-badge-tag {
          display: inline-block;
          font-size: 11.5px;
          font-weight: 800;
          padding: 3px 10px;
          border-radius: 6px;
          margin-bottom: 8px;
        }

        .plan-title {
          font-size: clamp(1.35rem, 1.6vw, 1.65rem);
          font-weight: 800;
          margin: 0 0 6px 0;
          color: #0f172a;
        }

        .plan-tagline {
          font-size: 0.95rem;
          color: #64748b;
          margin: 0;
          line-height: 1.45;
        }

        .plan-price-wrap {
          margin-bottom: 18px;
          padding-bottom: 16px;
          border-bottom: 1px solid #f1f5f9;
        }

        .free-price-box,
        .launch-zero-row,
        .paid-price-box {
          display: flex;
          align-items: baseline;
          gap: 8px;
        }

        .price-big {
          font-size: clamp(2.2rem, 3vw, 2.85rem);
          font-weight: 900;
          color: #0f172a;
          line-height: 1;
        }

        .price-period {
          font-size: 0.95rem;
          color: #64748b;
          font-weight: 600;
        }

        .launch-pricing-box {
          display: flex;
          flex-direction: column;
          gap: 5px;
        }

        .striked-row {
          display: flex;
          align-items: center;
          gap: 10px;
        }

        .price-strikethrough {
          font-size: 1.15rem;
          text-decoration: line-through;
          color: #94a3b8;
          font-weight: 700;
        }

        .free-offer-badge {
          background: #ea580c;
          color: #fff;
          font-size: 12px;
          font-weight: 800;
          padding: 3px 10px;
          border-radius: 6px;
        }

        .text-green {
          color: #16a34a !important;
        }

        .plan-cta-box {
          margin-bottom: 20px;
        }

        .btn-plan-upgrade {
          width: 100%;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          background: #f1f5f9;
          color: #0f172a;
          border: 1.5px solid #cbd5e1;
          padding: 14px 20px;
          border-radius: 12px;
          font-size: 1.05rem;
          font-weight: 800;
          cursor: pointer;
          transition: all 0.2s;
        }

        .btn-popular-upgrade {
          background: #c0392b;
          color: white;
          border-color: #c0392b;
          box-shadow: 0 4px 16px rgba(192, 57, 43, 0.3);
        }

        .btn-popular-upgrade:hover {
          background: #a93226;
          transform: translateY(-2px);
        }

        .btn-plan-active {
          width: 100%;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          background: #dcfce7;
          color: #15803d;
          border: 1.5px solid #bbf7d0;
          padding: 14px 20px;
          border-radius: 12px;
          font-size: 1.05rem;
          font-weight: 800;
          cursor: default;
        }

        .plan-features-list {
          display: flex;
          flex-direction: column;
          gap: 10px;
          flex: 1;
        }

        .features-header {
          font-size: 0.88rem;
          font-weight: 800;
          color: #94a3b8;
          text-transform: uppercase;
          letter-spacing: 0.6px;
          margin-bottom: 6px;
        }

        .feature-item-row {
          display: flex;
          align-items: flex-start;
          gap: 10px;
          font-size: 0.95rem;
          color: #334155;
          line-height: 1.45;
        }

        .feature-check-icon {
          flex-shrink: 0;
          margin-top: 3px;
        }

        .limitations-wrap {
          margin-top: 10px;
          padding-top: 10px;
          border-top: 1px dashed #e2e8f0;
          display: flex;
          flex-direction: column;
          gap: 8px;
        }

        .limitation-item-row {
          display: flex;
          align-items: flex-start;
          gap: 10px;
          font-size: 0.88rem;
          color: #94a3b8;
        }

        .lim-dash {
          font-size: 14px;
        }

        /* FAQ Section */
        .pricing-faq-section {
          max-width: 820px;
          margin: 0 auto;
        }

        .faq-main-title {
          font-size: 1.35rem;
          font-weight: 800;
          text-align: center;
          margin-bottom: 20px;
          color: #0f172a;
        }

        .faq-list-wrap {
          display: flex;
          flex-direction: column;
          gap: 10px;
        }

        .faq-item-card {
          background: #ffffff;
          border: 1.5px solid #e2e8f0;
          border-radius: 12px;
          padding: 16px 18px;
          cursor: pointer;
          transition: all 0.2s;
        }

        .faq-question-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
        }

        .faq-question {
          margin: 0;
          font-size: 0.95rem;
          font-weight: 700;
          color: #1e293b;
        }

        .faq-answer {
          margin: 10px 0 0 0;
          font-size: 0.88rem;
          color: #64748b;
          line-height: 1.5;
        }

        /* Modal */
        .modal-backdrop {
          position: fixed;
          inset: 0;
          background: rgba(0, 0, 0, 0.6);
          display: flex;
          align-items: center;
          justify-content: center;
          z-index: 2000;
          padding: 16px;
        }

        .modal-card {
          background: #ffffff;
          border-radius: 16px;
          max-width: 440px;
          width: 100%;
          overflow: hidden;
          box-shadow: 0 20px 40px rgba(0, 0, 0, 0.2);
        }

        .modal-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 14px 16px;
          border-bottom: 1px solid #f1f5f9;
        }

        .modal-title {
          margin: 0;
          font-size: 1rem;
          font-weight: 800;
        }

        .modal-close-btn {
          background: none;
          border: none;
          color: #94a3b8;
          cursor: pointer;
          padding: 4px;
        }

        .checkout-body {
          padding: 16px;
        }

        .order-summary-card {
          background: #f8fafc;
          border: 1px solid #e2e8f0;
          border-radius: 10px;
          padding: 12px;
          display: flex;
          flex-direction: column;
          gap: 6px;
          font-size: 0.8125rem;
        }

        .summary-row {
          display: flex;
          justify-content: space-between;
          color: #475569;
        }

        .total-row {
          padding-top: 6px;
          border-top: 1px solid #e2e8f0;
          font-size: 0.875rem;
          color: #0f172a;
        }

        .modal-actions-bar {
          display: flex;
          gap: 10px;
          margin-top: 14px;
        }

        .btn-modal-cancel {
          flex: 1;
          padding: 9px;
          border-radius: 8px;
          border: 1px solid #cbd5e1;
          background: white;
          color: #475569;
          font-weight: 700;
          font-size: 0.8125rem;
          cursor: pointer;
        }

        .btn-modal-submit {
          flex: 2;
          padding: 9px;
          border-radius: 8px;
          border: none;
          background: #c0392b;
          color: white;
          font-weight: 700;
          font-size: 0.8125rem;
          cursor: pointer;
        }

        @media (max-width: 600px) {
          .plans-cards-grid {
            grid-template-columns: 1fr;
            gap: 14px;
          }
          .plan-card {
            padding: 16px 14px;
          }
          .pricing-main-title {
            font-size: 1.25rem;
          }
        }
      `}</style>
    </div>
  );
}
