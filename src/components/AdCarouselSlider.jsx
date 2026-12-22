import React, { useState, useEffect, useRef, useMemo } from "react";
import { Link } from "react-router-dom";
import {
  ChevronLeft,
  ChevronRight,
  Phone,
  MessageSquare,
  ShieldCheck,
  Flame,
  Plus,
  Sparkles,
  Calendar,
  X,
  Megaphone,
  Upload,
  Camera,
  Loader2,
  Trash2
} from "lucide-react";
import { AD_THEMES, INITIAL_SHOP_ADS } from "../config/shopAdsData";
import { db, storage } from "../firebase";
import { collection, addDoc, serverTimestamp, getDocs } from "firebase/firestore";
import { ref, uploadBytes, getDownloadURL } from "firebase/storage";
import { useAuth } from "../context/AuthContext";
import { checkClientCooldown, isValidIndianPhone, normalizeIndianPhone, sanitizeText } from "../utils/validators";

export default function AdCarouselSlider({ initialAds, onAdAdded }) {
  const { user, profile, isAdmin } = useAuth();
  const ads = useMemo(() => {
    const list = Array.isArray(initialAds) ? [...initialAds] : [];
    return list.sort((a, b) => (Number(a.order) || 999) - (Number(b.order) || 999));
  }, [initialAds]);

  const [currentIndex, setCurrentIndex] = useState(0);
  const isPausedRef = useRef(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);

  // Swipe support for touch screens
  const touchStartX = useRef(0);
  const touchEndX = useRef(0);

  // New Ad form state
  const [newAd, setNewAd] = useState({
    shopName: profile?.shopName || "",
    tagline: "",
    offerBadge: "🔥 SPECIAL DISCOUNT",
    description: "",
    phone: profile?.phone || "8877277757",
    whatsapp: profile?.phone || "8877277757",
    city: profile?.city || "New Delhi",
    address: profile?.address || "",
    imageUrl: "",
    themeId: "crimson"
  });

  // Handle Photo Upload
  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
    if (file.type && !allowedTypes.includes(file.type)) {
      alert("Kripya keval JPG, PNG ya WebP photo hi chunein!");
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      alert("Kripya 5MB se chhota photo chunein!");
      return;
    }

    setUploadingImage(true);
    try {
      const storageRef = ref(storage, `shop_ads/${Date.now()}_${file.name.replace(/[^a-zA-Z0-9.]/g, "_")}`);
      await uploadBytes(storageRef, file);
      const downloadUrl = await getDownloadURL(storageRef);
      setNewAd((prev) => ({ ...prev, imageUrl: downloadUrl }));
    } catch (err) {
      console.warn("Storage upload fallback to Data URL:", err);
      const reader = new FileReader();
      reader.onload = (ev) => {
        setNewAd((prev) => ({ ...prev, imageUrl: ev.target.result }));
      };
      reader.readAsDataURL(file);
    } finally {
      setUploadingImage(false);
    }
  };

  // Auto slide every 4.5 seconds
  useEffect(() => {
    if (ads.length <= 1) return;

    const interval = setInterval(() => {
      if (isPausedRef.current) return;
      setCurrentIndex((prev) => (prev + 1) % ads.length);
    }, 4500);

    return () => clearInterval(interval);
  }, [ads.length]);

  const handleNext = () => {
    setCurrentIndex((prev) => (prev + 1) % ads.length);
  };

  const handlePrev = () => {
    setCurrentIndex((prev) => (prev - 1 + ads.length) % ads.length);
  };

  const handleTouchStart = (e) => {
    touchStartX.current = e.targetTouches[0].clientX;
  };

  const handleTouchMove = (e) => {
    touchEndX.current = e.targetTouches[0].clientX;
  };

  const handleTouchEnd = () => {
    if (!touchStartX.current || !touchEndX.current) return;
    const diff = touchStartX.current - touchEndX.current;
    if (diff > 45) {
      handleNext();
    } else if (diff < -45) {
      handlePrev();
    }
    touchStartX.current = 0;
    touchEndX.current = 0;
  };

  // Create new Ad and update state / storage
  const handleCreateAd = async (e) => {
    e.preventDefault();
    const safeShopName = sanitizeText(newAd.shopName, 80);
    const safeTagline = sanitizeText(newAd.tagline, 100);
    const safeDesc = sanitizeText(newAd.description, 320);
    const cleanPhone = normalizeIndianPhone(newAd.phone);
    const cleanWhatsapp = normalizeIndianPhone(newAd.whatsapp || newAd.phone);

    if (!safeShopName || !safeTagline || !safeDesc) {
      alert("Kripya Shop Name, Tagline aur Offer details zaroor bharein!");
      return;
    }
    if (cleanPhone && !isValidIndianPhone(cleanPhone)) {
      alert("Kripya valid 10-digit mobile number darj karein!");
      return;
    }

    const cd = checkClientCooldown("create_ad", 15000);
    if (!cd.allowed) {
      alert(`Kripya ${cd.waitSeconds} second baad dubara submit karein.`);
      return;
    }

    setSubmitting(true);
    const selectedTheme = AD_THEMES.find((t) => t.id === newAd.themeId) || AD_THEMES[2];

    const adData = {
      ownerId: user?.uid || null,
      shopName: safeShopName,
      tagline: safeTagline,
      offerBadge: sanitizeText(newAd.offerBadge, 40),
      description: safeDesc,
      phone: cleanPhone,
      whatsapp: cleanWhatsapp,
      city: sanitizeText(newAd.city, 60),
      address: sanitizeText(newAd.address, 200),
      imageUrl: newAd.imageUrl || "",
      gradient: selectedTheme.gradient,
      badgeColor: selectedTheme.badgeColor,
      isActive: true,
      featured: true,
      views: 1,
      clicks: 0,
      createdAt: new Date().toISOString().split("T")[0]
    };

    try {
      const docRef = await addDoc(collection(db, "shop_ads"), {
        ...adData,
        createdAtServer: serverTimestamp(),
      });
      const finalAd = { id: docRef.id, ...adData };
      const updatedList = [finalAd, ...ads];
      localStorage.setItem("tyresaathi_shop_ads", JSON.stringify(updatedList));
      window.dispatchEvent(new CustomEvent("tyresaathi_ads_updated", { detail: updatedList }));
      if (onAdAdded) onAdAdded(finalAd);
    } catch (err) {
      console.warn("Firestore ad fallback:", err);
      const fallbackAd = { id: "ad-" + Date.now(), ...adData };
      const updatedList = [fallbackAd, ...ads];
      localStorage.setItem("tyresaathi_shop_ads", JSON.stringify(updatedList));
      window.dispatchEvent(new CustomEvent("tyresaathi_ads_updated", { detail: updatedList }));
      if (onAdAdded) onAdAdded(fallbackAd);
    } finally {
      setSubmitting(false);
      setModalOpen(false);
      setCurrentIndex(0); // Jump to new ad
      alert("🎉 Naya Offer Ad successfully Home Slider par laga diya gaya hai!");
    }
  };

  if (ads.length === 0) return null;

  return (
    <section className="ad-carousel-section">
      <div className="ad-carousel-header">
        <div className="header-left-title">
          <div className="ad-badge-tag">
            <Flame size={14} color="#ff6b35" />
            <span>EXCLUSIVE SPONSORED DEALS</span>
          </div>
          <h2 className="ad-section-title">
            Featured Shop Offers & Partner Deals (दुकानदार ऑफर्स)
          </h2>
        </div>

        {isAdmin && (
          <div className="header-right-actions">
            <button
              type="button"
              className="btn-add-ad-top"
              onClick={() => setModalOpen(true)}
            >
              <Plus size={15} /> Add Your Shop Offer (ऐड लगाएं)
            </button>
          </div>
        )}
      </div>

      {/* Main Sliding Banner Frame */}
      <div
        className="ad-slider-viewport"
        onMouseEnter={() => { isPausedRef.current = true; }}
        onMouseLeave={() => { isPausedRef.current = false; }}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        <div
          className="ad-slider-track"
          style={{
            transform: `translate3d(-${(currentIndex * 100) / (ads.length || 1)}%, 0, 0)`,
            width: `${(ads.length || 1) * 100}%`
          }}
        >
          {ads.map((ad, idx) => (
            <div
              key={ad.id || idx}
              className="ad-slide-item"
              style={{
                width: `${100 / (ads.length || 1)}%`,
                flex: `0 0 ${100 / (ads.length || 1)}%`
              }}
            >
              <div
                className="ad-banner-card"
                style={{ background: ad.gradient || "linear-gradient(135deg, #1e3c72 0%, #2a5298 100%)" }}
              >
                {/* Top Row: Partner Badge & Offer Pill */}
                <div className="banner-top-row">
                  <div className="banner-partner-info">
                    <span className="partner-verified-badge">
                      <ShieldCheck size={14} color="#2ed573" /> Verified TyreSaathi Hub
                    </span>
                    <span className="banner-city-tag">📍 {ad.city}</span>
                    {ads.length > 1 && (
                      <span
                        style={{
                          fontSize: "10.5px",
                          fontWeight: 800,
                          background: "rgba(0,0,0,0.4)",
                          backdropFilter: "blur(4px)",
                          padding: "2px 8px",
                          borderRadius: "12px",
                          border: "1px solid rgba(255,255,255,0.25)",
                          color: "#fff",
                          letterSpacing: "0.3px"
                        }}
                        title={`Slide ${idx + 1} of ${ads.length}`}
                      >
                        ⚡ Slide {idx + 1} of {ads.length}
                      </span>
                    )}
                  </div>

                  <span
                    className="banner-offer-pill"
                    style={{ background: ad.badgeColor || "#ff4757" }}
                  >
                    {ad.offerBadge}
                  </span>
                </div>

                {/* Body Content with optional Shop / Offer Image */}
                <div className="banner-main-layout">
                  <div className="banner-body-content">
                    <h3 className="banner-shop-title">{ad.shopName}</h3>
                    <h4 className="banner-tagline">{ad.tagline}</h4>
                    <p className="banner-desc">{ad.description}</p>
                    {ad.address && (
                      <div className="banner-address">
                        🏠 {ad.address}
                      </div>
                    )}
                  </div>
                  {ad.imageUrl && (
                    <div className="banner-image-container">
                      <img
                        src={ad.imageUrl}
                        alt={ad.shopName}
                        className="banner-ad-photo"
                        loading="lazy"
                        onError={(e) => { e.target.style.display = "none"; }}
                      />
                    </div>
                  )}
                </div>

                {/* Bottom Actions Row */}
                <div className="banner-bottom-actions">
                  <div className="banner-contact-group">
                    {ad.phone && (
                      <a href={`tel:${ad.phone}`} className="btn-banner-call">
                        <Phone size={14} /> Call Shop ({ad.phone})
                      </a>
                    )}
                    {ad.whatsapp && (
                      <a
                        href={`https://wa.me/91${ad.whatsapp.replace(/[^0-9]/g, "")}?text=${encodeURIComponent(`Hello ${ad.shopName}, maine TyreSaathi Home Banner par aapka offer (${ad.offerBadge}) dekha.`)}`}
                        target="_blank"
                        rel="noreferrer"
                        className="btn-banner-whatsapp"
                      >
                        <MessageSquare size={14} /> WhatsApp Inquiry
                      </a>
                    )}
                  </div>

                  <Link to="/bookings" className="btn-banner-book">
                    <Calendar size={14} /> 📅 Book Fitment Slot
                  </Link>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Navigation Arrow Controls */}
        {ads.length > 1 && (
          <>
            <button
              type="button"
              className="slider-arrow arrow-left"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                handlePrev();
              }}
              aria-label="Previous Offer"
            >
              <ChevronLeft size={22} />
            </button>
            <button
              type="button"
              className="slider-arrow arrow-right"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                handleNext();
              }}
              aria-label="Next Offer"
            >
              <ChevronRight size={22} />
            </button>
          </>
        )}

        {/* Indicator Dots */}
        {ads.length > 1 && (
          <div className="slider-dots-container">
            {ads.map((_, dotIdx) => (
              <button
                key={dotIdx}
                type="button"
                className={`slider-dot ${currentIndex === dotIdx ? "dot-active" : ""}`}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setCurrentIndex(dotIdx);
                }}
                aria-label={`Go to slide ${dotIdx + 1}`}
              />
            ))}
          </div>
        )}
      </div>

      {/* 🌟 Add New Offer Modal (Admin Only) */}
      {isAdmin && modalOpen && (
        <div className="ad-slider-modal-backdrop" onClick={() => setModalOpen(false)}>
          <div className="ad-slider-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="ad-slider-modal-header">
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <div className="ad-slider-header-icon">
                  <Megaphone size={19} color="#c0392b" />
                </div>
                <div>
                  <h3 className="ad-slider-modal-title">Apni Shop Ka Naya Offer Ad Lagayein</h3>
                  <small className="ad-slider-modal-sub">Home Page Carousel Slider par live offer dikhayein</small>
                </div>
              </div>
              <button type="button" className="ad-slider-close-btn" onClick={() => setModalOpen(false)} aria-label="Close">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateAd} className="ad-slider-modal-form">
              <div className="ad-slider-field">
                <label>Shop / Business Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Al-Madina Tyre Care & Services"
                  value={newAd.shopName}
                  onChange={(e) => setNewAd({ ...newAd, shopName: e.target.value })}
                />
              </div>

              <div className="ad-slider-grid-2">
                <div className="ad-slider-field">
                  <label>Offer Badge (बैज) *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. 🔥 25% OFF + FREE FITMENT"
                    value={newAd.offerBadge}
                    onChange={(e) => setNewAd({ ...newAd, offerBadge: e.target.value })}
                  />
                </div>

                <div className="ad-slider-field">
                  <label>City / Area *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. New Delhi / Patna"
                    value={newAd.city}
                    onChange={(e) => setNewAd({ ...newAd, city: e.target.value })}
                  />
                </div>
              </div>

              <div className="ad-slider-field">
                <label>Offer Main Tagline (आकर्षक हेडलाइन) *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Buy 4 MRF Tyres & Get Free Tube + Nitrogen Fill!"
                  value={newAd.tagline}
                  onChange={(e) => setNewAd({ ...newAd, tagline: e.target.value })}
                />
              </div>

              <div className="ad-slider-field">
                <label>Offer Description / Details *</label>
                <textarea
                  rows={2}
                  required
                  placeholder="e.g. 5 Years unconditional warranty, instant 15-min fitting and doorstep service available."
                  value={newAd.description}
                  onChange={(e) => setNewAd({ ...newAd, description: e.target.value })}
                />
              </div>

              <div className="ad-slider-grid-2">
                <div className="ad-slider-field">
                  <label>Phone Number (Call) *</label>
                  <input
                    type="tel"
                    required
                    placeholder="8877277757"
                    value={newAd.phone}
                    onChange={(e) => setNewAd({ ...newAd, phone: e.target.value })}
                  />
                </div>

                <div className="ad-slider-field">
                  <label>WhatsApp Number *</label>
                  <input
                    type="tel"
                    required
                    placeholder="8877277757"
                    value={newAd.whatsapp}
                    onChange={(e) => setNewAd({ ...newAd, whatsapp: e.target.value })}
                  />
                </div>
              </div>

              <div className="ad-slider-field">
                <label>Shop Full Address</label>
                <input
                  type="text"
                  placeholder="e.g. Main Market, Near Metro Gate No. 2, Jamia Nagar"
                  value={newAd.address}
                  onChange={(e) => setNewAd({ ...newAd, address: e.target.value })}
                />
              </div>

              {/* 📸 Shop Photo / Offer Poster Image Upload */}
              <div className="ad-slider-upload-box">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                  <label style={{ fontWeight: "700", display: "flex", alignItems: "center", gap: "6px", margin: 0, fontSize: "12.5px", color: "#1e293b" }}>
                    <Camera size={15} color="#c0392b" /> Shop Photo / Offer Image (दुकान या ऑफर का फोटो)
                  </label>
                  {newAd.imageUrl && (
                    <button
                      type="button"
                      onClick={() => setNewAd((prev) => ({ ...prev, imageUrl: "" }))}
                      style={{ background: "#fee2e2", border: "1px solid #fecaca", borderRadius: "6px", padding: "3px 8px", color: "#dc2626", fontSize: "11px", fontWeight: "700", cursor: "pointer", display: "flex", alignItems: "center", gap: "3px" }}
                    >
                      <Trash2 size={12} /> Remove
                    </button>
                  )}
                </div>

                {newAd.imageUrl ? (
                  <div style={{ display: "flex", alignItems: "center", gap: "10px", background: "#ffffff", padding: "8px", borderRadius: "8px", border: "1px solid #e2e8f0" }}>
                    <img
                      src={newAd.imageUrl}
                      alt="Offer Preview"
                      style={{ width: "70px", height: "52px", objectFit: "cover", borderRadius: "6px" }}
                    />
                    <div style={{ flex: 1 }}>
                      <span style={{ fontSize: "12px", fontWeight: "700", color: "#16a34a", display: "block" }}>
                        ✅ Photo Uploaded
                      </span>
                      <small style={{ color: "#64748b", fontSize: "11px" }}>
                        Slider banner par offer details ke sath dikhegi.
                      </small>
                    </div>
                  </div>
                ) : (
                  <div>
                    <input
                      type="file"
                      id="carousel-ad-photo-file"
                      accept="image/*"
                      style={{ display: "none" }}
                      onChange={handleImageUpload}
                      disabled={uploadingImage}
                    />
                    <label
                      htmlFor="carousel-ad-photo-file"
                      className="ad-slider-upload-trigger"
                      style={{ cursor: uploadingImage ? "not-allowed" : "pointer" }}
                    >
                      {uploadingImage ? (
                        <>
                          <Loader2 size={14} className="animate-spin" /> Uploading image to Cloud...
                        </>
                      ) : (
                        <>
                          <Upload size={14} /> 📁 Click to Upload Photo (Gallery se chunein)
                        </>
                      )}
                    </label>
                    <small style={{ color: "#64748b", fontSize: "11px", display: "block", marginTop: "5px" }}>
                      * Optional (Max 5MB). Photo lagane se ad zyada aakarshak dikhta hai.
                    </small>
                  </div>
                )}
              </div>

              {/* Theme Color Picker */}
              <div className="ad-slider-field">
                <label>Select Banner Style / Color</label>
                <div className="ad-slider-themes-grid">
                  {AD_THEMES.map((theme) => (
                    <button
                      key={theme.id}
                      type="button"
                      className={`ad-slider-theme-chip ${newAd.themeId === theme.id ? "theme-chip-active" : ""}`}
                      style={{ background: theme.gradient }}
                      onClick={() => setNewAd({ ...newAd, themeId: theme.id })}
                    >
                      {theme.name}
                    </button>
                  ))}
                </div>
              </div>

              <div className="ad-slider-modal-actions">
                <button type="button" className="ad-slider-btn-cancel" onClick={() => setModalOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="ad-slider-btn-submit" disabled={submitting}>
                  {submitting ? "Publishing..." : "🚀 Live Home Slider Par Lagayein"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <style>{`
        .ad-carousel-section {
          margin: 32px 0;
          font-family: 'Inter', sans-serif;
        }

        .ad-carousel-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          margin-bottom: 16px;
          flex-wrap: wrap;
          gap: 14px;
        }

        .ad-badge-tag {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          font-size: 12.5px;
          font-weight: 800;
          color: #ff6b35;
          letter-spacing: 0.8px;
          margin-bottom: 6px;
        }

        .ad-section-title {
          font-size: 24px;
          font-weight: 800;
          color: var(--text, #1c1c1e);
          margin: 0;
          letter-spacing: -0.4px;
        }

        .btn-add-ad-top {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          background: #c0392b;
          color: #ffffff;
          border: none;
          padding: 10px 20px;
          border-radius: 10px;
          font-size: 14px;
          font-weight: 700;
          cursor: pointer;
          transition: all 0.2s;
          box-shadow: 0 4px 14px rgba(192, 57, 43, 0.25);
        }
        .btn-add-ad-top:hover {
          background: #a93226;
          transform: translateY(-2px);
          box-shadow: 0 6px 18px rgba(192, 57, 43, 0.35);
        }

        /* Viewport & Track */
        .ad-slider-viewport {
          position: relative;
          overflow: hidden;
          border-radius: 20px;
          box-shadow: 0 12px 36px rgba(0, 0, 0, 0.18);
        }

        .ad-slider-track {
          display: flex;
          transition: transform 0.5s cubic-bezier(0.25, 1, 0.5, 1);
          will-change: transform;
        }

        .ad-slide-item {
          box-sizing: border-box;
          min-width: 0;
        }

        .ad-banner-card {
          padding: 30px 36px;
          border-radius: 20px;
          color: #ffffff;
          position: relative;
        }

        @media (max-width: 640px) {
          .ad-banner-card {
            padding: 20px 16px;
          }
        }

        .banner-top-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 12px;
          margin-bottom: 16px;
        }

        .banner-partner-info {
          display: flex;
          align-items: center;
          gap: 12px;
          flex-wrap: wrap;
        }

        .partner-verified-badge {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          background: rgba(0, 0, 0, 0.38);
          border: 1.5px solid rgba(255, 255, 255, 0.25);
          backdrop-filter: blur(8px);
          padding: 6px 14px;
          border-radius: 20px;
          font-size: 13px;
          font-weight: 700;
          color: #2ed573;
        }

        .banner-city-tag {
          font-size: 14px;
          color: rgba(255, 255, 255, 0.9);
          font-weight: 700;
        }

        .banner-offer-pill {
          font-size: 14px;
          font-weight: 800;
          padding: 7px 18px;
          border-radius: 20px;
          color: #ffffff;
          box-shadow: 0 4px 14px rgba(0, 0, 0, 0.3);
          letter-spacing: 0.5px;
        }

        .banner-main-layout {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 24px;
          margin-bottom: 22px;
        }

        .banner-body-content {
          flex: 1;
          min-width: 0;
        }

        .banner-image-container {
          flex-shrink: 0;
          width: 170px;
          height: 120px;
          border-radius: 14px;
          overflow: hidden;
          box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4);
          border: 2.5px solid rgba(255, 255, 255, 0.35);
          background: rgba(0, 0, 0, 0.2);
        }

        .banner-ad-photo {
          width: 100%;
          height: 100%;
          object-fit: cover;
          display: block;
        }

        @media (max-width: 640px) {
          .banner-main-layout {
            flex-direction: column-reverse;
            align-items: flex-start;
            gap: 14px;
          }
          .banner-image-container {
            width: 100%;
            height: 140px;
          }
        }

        .banner-shop-title {
          font-size: 30px;
          font-weight: 900;
          color: #ffffff;
          margin: 0 0 6px 0;
          letter-spacing: -0.5px;
          text-shadow: 0 2px 10px rgba(0,0,0,0.5);
          line-height: 1.2;
        }

        @media (max-width: 640px) {
          .banner-shop-title {
            font-size: 22px;
          }
        }

        .banner-tagline {
          font-size: 18px;
          font-weight: 700;
          color: #ffc145;
          margin: 0 0 8px 0;
          text-shadow: 0 1px 4px rgba(0,0,0,0.3);
        }

        .banner-desc {
          font-size: 15px;
          color: rgba(255, 255, 255, 0.95);
          margin: 0;
          max-width: 850px;
          line-height: 1.55;
        }

        .banner-address {
          font-size: 13.5px;
          color: rgba(255, 255, 255, 0.85);
          margin-top: 8px;
          font-weight: 500;
        }

        .banner-bottom-actions {
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 14px;
          padding-top: 18px;
          border-top: 1px solid rgba(255, 255, 255, 0.18);
        }

        .banner-contact-group {
          display: flex;
          align-items: center;
          gap: 12px;
          flex-wrap: wrap;
        }

        .btn-banner-call {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          background: rgba(255, 255, 255, 0.2);
          border: 1.5px solid rgba(255, 255, 255, 0.35);
          backdrop-filter: blur(6px);
          color: #ffffff;
          padding: 10px 18px;
          border-radius: 12px;
          font-size: 14px;
          font-weight: 700;
          text-decoration: none;
          transition: all 0.2s;
        }
        .btn-banner-call:hover {
          background: rgba(255, 255, 255, 0.35);
          transform: translateY(-2px);
        }

        .btn-banner-whatsapp {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          background: #25d366;
          color: #ffffff;
          padding: 10px 18px;
          border-radius: 12px;
          font-size: 14px;
          font-weight: 700;
          text-decoration: none;
          box-shadow: 0 4px 14px rgba(37, 211, 102, 0.4);
          transition: all 0.2s;
        }
        .btn-banner-whatsapp:hover {
          background: #20ba59;
          transform: translateY(-2px);
          box-shadow: 0 6px 18px rgba(37, 211, 102, 0.5);
        }

        .btn-banner-book {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          background: linear-gradient(135deg, #ffc145 0%, #ff6b35 100%);
          color: #1c1c1e;
          padding: 10px 22px;
          border-radius: 12px;
          font-size: 14px;
          font-weight: 800;
          text-decoration: none;
          box-shadow: 0 4px 16px rgba(255, 107, 53, 0.45);
          transition: all 0.2s;
        }
        .btn-banner-book:hover {
          transform: translateY(-2px);
          box-shadow: 0 8px 24px rgba(255, 107, 53, 0.6);
        }

        /* Arrows */
        .slider-arrow {
          position: absolute;
          top: 50%;
          transform: translateY(-50%);
          width: 42px;
          height: 42px;
          background: rgba(0, 0, 0, 0.6);
          border: 1.5px solid rgba(255, 255, 255, 0.25);
          backdrop-filter: blur(6px);
          color: #ffffff;
          border-radius: 50%;
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          z-index: 5;
          transition: all 0.2s;
        }
        .slider-arrow:hover {
          background: rgba(0, 0, 0, 0.9);
          transform: translateY(-50%) scale(1.1);
        }
        .arrow-left { left: 14px; }
        .arrow-right { right: 14px; }

        /* Dots */
        .slider-dots-container {
          position: absolute;
          bottom: 8px;
          left: 50%;
          transform: translateX(-50%);
          display: flex;
          align-items: center;
          gap: 6px;
          z-index: 5;
        }

        .slider-dot {
          width: 8px;
          height: 8px;
          border-radius: 50%;
          background: rgba(255, 255, 255, 0.4);
          border: none;
          cursor: pointer;
          transition: all 0.2s ease;
          padding: 0;
        }
        .dot-active {
          width: 22px;
          border-radius: 10px;
          background: #ffffff;
          box-shadow: 0 0 8px rgba(255, 255, 255, 0.8);
        }

        /* Modal - Clean Light Enterprise Styling */
        .ad-slider-modal-backdrop {
          position: fixed;
          inset: 0;
          background: rgba(15, 23, 42, 0.65);
          backdrop-filter: blur(5px);
          -webkit-backdrop-filter: blur(5px);
          display: flex;
          align-items: center;
          justify-content: center;
          z-index: 99999;
          padding: 20px 16px;
          overflow-y: auto;
        }

        .ad-slider-modal-card {
          background: #ffffff;
          border: 1px solid #e2e8f0;
          border-radius: 18px;
          max-width: 560px;
          width: 100%;
          padding: 20px 22px;
          box-shadow: 0 25px 60px -15px rgba(15, 23, 42, 0.3);
          max-height: min(90vh, 90dvh);
          margin: auto;
          overflow-y: auto;
          color: #0f172a;
        }

        .ad-slider-modal-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          padding-bottom: 12px;
          margin-bottom: 14px;
          border-bottom: 1px solid #e2e8f0;
          position: sticky;
          top: -20px;
          background: #ffffff;
          padding-top: 14px;
          margin-top: -14px;
          z-index: 5;
        }

        .ad-slider-header-icon {
          width: 36px;
          height: 36px;
          border-radius: 10px;
          background: #fef2f2;
          border: 1px solid #fecaca;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }

        .ad-slider-modal-title {
          font-size: 16px;
          font-weight: 800;
          color: #0f172a;
          margin: 0;
          line-height: 1.25;
        }

        .ad-slider-modal-sub {
          font-size: 11.5px;
          color: #64748b;
          font-weight: 500;
          display: block;
          margin-top: 2px;
        }

        .ad-slider-close-btn {
          background: #f1f5f9;
          border: 1px solid #e2e8f0;
          border-radius: 50%;
          width: 32px;
          height: 32px;
          display: flex;
          align-items: center;
          justify-content: center;
          color: #64748b;
          cursor: pointer;
          flex-shrink: 0;
          transition: all 0.15s ease;
        }
        .ad-slider-close-btn:hover {
          background: #fee2e2;
          color: #dc2626;
          border-color: #fca5a5;
        }

        .ad-slider-modal-form {
          display: flex;
          flex-direction: column;
          gap: 12px;
        }

        .ad-slider-field {
          display: flex;
          flex-direction: column;
          gap: 4px;
        }

        .ad-slider-field label {
          font-size: 12px;
          font-weight: 700;
          color: #334155;
        }

        .ad-slider-field input, .ad-slider-field textarea {
          background: #f8fafc;
          border: 1.5px solid #cbd5e1;
          border-radius: 8px;
          padding: 9px 12px;
          color: #0f172a;
          font-size: 13px;
          outline: none;
          transition: all 0.15s ease;
          width: 100%;
          box-sizing: border-box;
        }
        .ad-slider-field input::placeholder, .ad-slider-field textarea::placeholder {
          color: #94a3b8;
        }
        .ad-slider-field input:focus, .ad-slider-field textarea:focus {
          background: #ffffff;
          border-color: #c0392b;
          box-shadow: 0 0 0 3px rgba(192, 57, 43, 0.12);
        }

        .ad-slider-upload-box {
          background: #f8fafc;
          padding: 12px;
          border-radius: 10px;
          border: 1.5px dashed #cbd5e1;
        }

        .ad-slider-upload-trigger {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          padding: 11px;
          border-radius: 8px;
          background: #ffffff;
          border: 1.5px dashed #c0392b;
          color: #c0392b;
          font-weight: 700;
          font-size: 12.5px;
          text-align: center;
          transition: all 0.15s ease;
        }
        .ad-slider-upload-trigger:hover {
          background: #fef2f2;
        }

        .ad-slider-grid-2 {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 10px;
        }

        .ad-slider-themes-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(95px, 1fr));
          gap: 8px;
          margin-top: 2px;
        }

        .ad-slider-theme-chip {
          border: 2px solid transparent;
          color: #ffffff;
          font-size: 11.5px;
          font-weight: 700;
          padding: 8px 6px;
          border-radius: 8px;
          cursor: pointer;
          transition: all 0.15s ease;
          box-shadow: 0 2px 6px rgba(0, 0, 0, 0.12);
        }
        .ad-slider-theme-chip.theme-chip-active {
          border-color: #ffffff;
          box-shadow: 0 0 0 2.5px #c0392b, 0 4px 12px rgba(192, 57, 43, 0.28);
          transform: scale(1.03);
        }

        .ad-slider-modal-actions {
          display: flex;
          justify-content: flex-end;
          gap: 10px;
          margin-top: 8px;
          padding-top: 12px;
          border-top: 1px solid #e2e8f0;
          flex-wrap: wrap;
        }

        .ad-slider-btn-cancel {
          background: #f8fafc;
          border: 1.5px solid #cbd5e1;
          color: #475569;
          padding: 9px 16px;
          border-radius: 8px;
          font-size: 13px;
          font-weight: 700;
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .ad-slider-btn-cancel:hover {
          background: #f1f5f9;
          color: #0f172a;
        }

        .ad-slider-btn-submit {
          background: linear-gradient(135deg, #c0392b 0%, #e74c3c 100%);
          color: #ffffff;
          border: none;
          padding: 9px 18px;
          border-radius: 8px;
          font-size: 13px;
          font-weight: 700;
          cursor: pointer;
          box-shadow: 0 4px 12px rgba(192, 57, 43, 0.25);
          transition: all 0.15s ease;
        }
        .ad-slider-btn-submit:hover {
          transform: translateY(-1px);
          box-shadow: 0 6px 16px rgba(192, 57, 43, 0.35);
        }

        @media (max-width: 640px) {
          .ad-banner-card {
            padding: 18px;
          }
          .banner-shop-title {
            font-size: 20px;
          }
          .banner-tagline {
            font-size: 14px;
          }
          .ad-slider-grid-2 {
            grid-template-columns: 1fr;
          }
          .ad-slider-modal-card {
            padding: 16px;
          }
          .slider-arrow {
            display: none;
          }
        }
      `}</style>
    </section>
  );
}
