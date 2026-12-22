import React, { useState, useEffect, useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import { 
  Search, 
  MapPin, 
  Wrench, 
  ShieldCheck, 
  Truck, 
  ArrowRight, 
  Star, 
  ChevronRight, 
  Calendar, 
  Phone,
  MessageSquare,
  Flame,
  Sparkles,
  Megaphone,
  CheckCircle2,
  Eye,
  X
} from "lucide-react";
import { 
  MEGA_MENU_BRANDS, 
  TYRE_CATEGORIES, 
  INITIAL_FEATURED_PRODUCTS, 
  SAMPLE_SHOPS, 
  SERVICE_TYPES 
} from "../config/tyreCatalog";
import { INITIAL_SHOP_ADS } from "../config/shopAdsData";
import { db } from "../firebase";
import { collection, getDocs, query, where, limit } from "firebase/firestore";
import AdCarouselSlider from "../components/AdCarouselSlider";
import ProductDetailsModal from "../components/ProductDetailsModal.jsx";
import { useAuth } from "../context/AuthContext.jsx";

export default function Home() {
  const { isVendor, isAdmin } = useAuth();
  const navigate = useNavigate();
  const [selectedProductForDetails, setSelectedProductForDetails] = useState(null);
  const [searchSize, setSearchSize] = useState("");
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [selectedVehicleType, setSelectedVehicleType] = useState("Car");
  const [searchBrand, setSearchBrand] = useState("all");
  const [shopAds, setShopAds] = useState(() => {
    try {
      const local = localStorage.getItem("tyresaathi_shop_ads");
      if (local) {
        const parsed = JSON.parse(local);
        const cleaned = parsed.filter(
          (a) => a.id !== "ad-01" && a.id !== "ad-02" && a.id !== "ad-03" && !a.shopName?.toLowerCase().includes("alignment") && !a.shopName?.toLowerCase().includes("star tyre")
        );
        if (cleaned.length > 0) {
          const existingNames = new Set(cleaned.map((c) => c.shopName?.toLowerCase().trim()));
          const missing = INITIAL_SHOP_ADS.filter((init) => !existingNames.has(init.shopName?.toLowerCase().trim()));
          if (missing.length > 0) {
            const merged = [...cleaned, ...missing].sort((a, b) => (Number(a.order) || 999) - (Number(b.order) || 999));
            try {
              localStorage.setItem("tyresaathi_shop_ads", JSON.stringify(merged));
            } catch {}
            return merged;
          }
          return cleaned;
        }
      }
      return INITIAL_SHOP_ADS;
    } catch {
      return INITIAL_SHOP_ADS;
    }
  });

  const [featuredProducts, setFeaturedProducts] = useState(() => {
    try {
      const cached = localStorage.getItem("tyresaathi_featured_products");
      return cached ? JSON.parse(cached) : [];
    } catch {
      return [];
    }
  });
  const [loadingProducts, setLoadingProducts] = useState(false);

  useEffect(() => {
    async function fetchAdsAndProducts() {
      try {
        const [adsRes, prodRes] = await Promise.allSettled([
          getDocs(query(collection(db, "shop_ads"), limit(30))),
          getDocs(query(collection(db, "products"), where("published", "==", true), limit(50)))
        ]);

        if (adsRes.status === "fulfilled" && !adsRes.value.empty) {
          const list = adsRes.value.docs.map((d) => ({ id: d.id, ...d.data() }));
          const existingNames = new Set(list.map((c) => c.shopName?.toLowerCase().trim()));
          const missing = INITIAL_SHOP_ADS.filter((init) => !existingNames.has(init.shopName?.toLowerCase().trim()));
          const merged = missing.length > 0 ? [...list, ...missing] : list;
          merged.sort((a, b) => (Number(a.order) || 999) - (Number(b.order) || 999));
          setShopAds(merged);
          try {
            localStorage.setItem("tyresaathi_shop_ads", JSON.stringify(merged));
          } catch (e) {}
        }

        if (prodRes.status === "fulfilled" && !prodRes.value.empty) {
          const prodList = prodRes.value.docs
            .map((d) => ({
              id: d.id,
              distanceKm: (1.2).toFixed(1),
              isNearest: true,
              ...d.data(),
            }))
            .filter((p) => p.published !== false);
          setFeaturedProducts(prodList);
          try {
            localStorage.setItem("tyresaathi_featured_products", JSON.stringify(prodList));
          } catch (e) {}
        }
      } catch (err) {
        console.warn("Home data fetch notice:", err);
      } finally {
        setLoadingProducts(false);
      }
    }
    fetchAdsAndProducts();

    const handleAdsSync = (e) => {
      try {
        if (e?.detail && Array.isArray(e.detail)) {
          setShopAds(e.detail);
          return;
        }
        const local = localStorage.getItem("tyresaathi_shop_ads");
        if (local) {
          const parsed = JSON.parse(local);
          setShopAds(parsed);
        }
      } catch (err) {
        console.warn("Ads sync error:", err);
      }
    };

    window.addEventListener("tyresaathi_ads_updated", handleAdsSync);
    window.addEventListener("storage", handleAdsSync);
    return () => {
      window.removeEventListener("tyresaathi_ads_updated", handleAdsSync);
      window.removeEventListener("storage", handleAdsSync);
    };
  }, []);

  // 🏪 Live Suggestions for Shops matching user input on Home Page
  const suggestedShops = useMemo(() => {
    const q = searchSize.toLowerCase().trim();
    if (!q || q.length < 2) return [];
    const queryWords = q.split(/\s+/).filter(Boolean);

    return (SAMPLE_SHOPS || []).filter((s) => {
      const sName = (s.name || s.shopName || "").toLowerCase();
      const sOwner = (s.ownerName || "").toLowerCase();
      const sCity = (s.city || "").toLowerCase();
      const combined = `${sName} ${sOwner} ${sCity}`;
      return queryWords.every((w) => combined.includes(w)) || queryWords.some((w) => w.length >= 3 && sName.includes(w));
    }).slice(0, 4);
  }, [searchSize]);

  const VEHICLE_PRESETS = {
    Car: {
      categoryId: "passenger_car",
      placeholder: "e.g. 185/65 R15, Swift, MRF, Raipur...",
      quickSizes: ["185/65 R15", "165/80 R14", "205/55 R16"],
    },
    Bike: {
      categoryId: "two_wheeler",
      placeholder: "e.g. 90/90-12, Activa, Pulsar, CEAT...",
      quickSizes: ["90/90-12", "100/90-17", "80/100-18"],
    },
    Commercial: {
      categoryId: "commercial",
      placeholder: "e.g. 10.00-20, Truck, Bharat Tyre, Apollo...",
      quickSizes: ["10.00-20", "295/80 R22.5", "7.50-16"],
    },
  };

  const activeVehiclePreset = VEHICLE_PRESETS[selectedVehicleType] || VEHICLE_PRESETS.Car;

  const handleHeroSearch = (e) => {
    e.preventDefault();
    setShowSuggestions(false);
    const params = new URLSearchParams();
    if (searchSize.trim()) params.set("q", searchSize.trim());
    if (activeVehiclePreset?.categoryId) params.set("category", activeVehiclePreset.categoryId);
    if (searchBrand !== "all") params.set("brand", searchBrand);
    const qs = params.toString();
    navigate(qs ? `/search?${qs}` : "/search");
  };

  const handleQuickSizeClick = (sizeLabel) => {
    setSearchSize(sizeLabel);
    setShowSuggestions(false);
    const params = new URLSearchParams();
    params.set("q", sizeLabel);
    if (activeVehiclePreset?.categoryId) params.set("category", activeVehiclePreset.categoryId);
    navigate(`/search?${params.toString()}`);
  };

  const activeAds = useMemo(() => {
    const todayStr = new Date().toISOString().split("T")[0];
    return shopAds
      .filter((a) => {
        if (a.isActive === false) return false;
        if (a.startDate && a.startDate > todayStr) return false;
        return true;
      })
      .sort((a, b) => (Number(a.order) || 999) - (Number(b.order) || 999));
  }, [shopAds]);

  return (
    <div className="home-page-container">
      {/* 🌟 1. Hero Section with Tyre Finder */}
      <section className="hero-banner-section">
        <div className="hero-content">
          {/* Top Status & Network Badges Row */}
          <div className="hero-top-row">
            <span className="hero-badge">⚡ India's #1 Tyre & Auto Service Network</span>
            {isVendor && (
              <Link to="/bookings" className="quick-dash-content-pill" title="Open Live Bookings & Shop Dashboard">
                <span className="live-pulse-green" />
                <span>Partner Hub · <strong>Bookings & Billing</strong></span>
                <ArrowRight size={13} />
              </Link>
            )}
          </div>

          <h1 className="hero-heading">
            Find the Perfect Tyre for Your <span className="highlight-text">Car & Bike</span>
          </h1>
          <p className="hero-description">
            Compare prices, verify genuine warranty, and book instant fitment at verified local shops near you.
          </p>

          {/* Quick Search Widget */}
          <form className="hero-search-card" onSubmit={handleHeroSearch}>
            <div className="hero-search-top-row">
              <div className="search-field-unit hero-input-grow" style={{ position: "relative" }}>
                <label htmlFor="hero-tyre-search">TYRE SIZE, VEHICLE OR SHOP NAME</label>
                <div className="hero-input-box">
                  <Search size={18} className="hero-input-icon" />
                  <input
                    id="hero-tyre-search"
                    type="text"
                    placeholder={activeVehiclePreset.placeholder}
                    value={searchSize}
                    onChange={(e) => {
                      setSearchSize(e.target.value);
                      setShowSuggestions(true);
                    }}
                    onFocus={() => setShowSuggestions(true)}
                    onBlur={() => setTimeout(() => setShowSuggestions(false), 250)}
                  />
                  {searchSize && (
                    <button
                      type="button"
                      className="hero-input-clear"
                      onClick={() => setSearchSize("")}
                      aria-label="Clear search"
                    >
                      <X size={15} />
                    </button>
                  )}
                </div>

                {/* 🏪 Live Suggestions Panel when typing Shop Name / Tyre Size */}
                {showSuggestions && suggestedShops.length > 0 && (
                  <div className="search-auto-suggestions-panel">
                    <div className="sugg-header">🏪 Matching Verified Partner Shops:</div>
                    {suggestedShops.map((shop) => (
                      <div 
                        key={shop.id || shop.uid} 
                        className="sugg-item"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          setShowSuggestions(false);
                          navigate(`/store-location?shopId=${shop.id || shop.uid}&shopName=${encodeURIComponent(shop.name || shop.shopName)}`);
                        }}
                      >
                        <div className="sugg-left">
                          <span className="sugg-icon">🏪</span>
                          <div>
                            <div className="sugg-title">{shop.name || shop.shopName}</div>
                            <div className="sugg-sub">📍 {shop.city} • 👤 {shop.ownerName || ""}</div>
                          </div>
                        </div>
                        <span className="sugg-action">Open Store ➔</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <button type="submit" className="hero-search-btn">
                <Search size={17} />
                <span>Search Tyres</span>
                <ArrowRight size={16} />
              </button>
            </div>

            <div className="hero-search-bottom-row">
              <div className="hero-vehicle-group">
                <span className="hero-sub-label">VEHICLE TYPE</span>
                <div className="vehicle-pills-selector" role="group" aria-label="Vehicle Type">
                  <button
                    type="button"
                    className={`veh-type-pill ${selectedVehicleType === "Car" ? "veh-type-pill-active" : ""}`}
                    onClick={() => setSelectedVehicleType("Car")}
                  >
                    🚗 Car
                  </button>
                  <button
                    type="button"
                    className={`veh-type-pill ${selectedVehicleType === "Bike" ? "veh-type-pill-active" : ""}`}
                    onClick={() => setSelectedVehicleType("Bike")}
                  >
                    🏍️ Bike
                  </button>
                  <button
                    type="button"
                    className={`veh-type-pill ${selectedVehicleType === "Commercial" ? "veh-type-pill-active" : ""}`}
                    onClick={() => setSelectedVehicleType("Commercial")}
                  >
                    🚚 Commercial
                  </button>
                </div>
              </div>

              <div className="hero-popular-sizes">
                <span className="hero-sub-label">POPULAR SIZES</span>
                <div className="popular-size-chips">
                  {activeVehiclePreset.quickSizes.map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      className="size-quick-chip"
                      onClick={() => handleQuickSizeClick(sz)}
                    >
                      {sz}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </form>

          {/* Value props */}
          <div className="hero-features-strip">
            <div className="feature-item">
              <ShieldCheck size={16} color="#22c55e" /> 100% Genuine Warranty
            </div>
            <div className="feature-item">
              <MapPin size={16} color="#f87171" /> Verified Partner Stores
            </div>
            <div className="feature-item">
              <Truck size={16} color="#fbbf24" /> Doorstep Mobile Van
            </div>
          </div>
        </div>
      </section>

      {/* 📢 2. Auto-Sliding Ads Banner Carousel */}
      <AdCarouselSlider
        initialAds={activeAds}
        onAdAdded={(newAd) => {
          setShopAds((prev) => [newAd, ...prev]);
        }}
      />

      {/* 🏍️ 2.5 Vehicle Categories Row */}
      <section className="home-section vehicle-categories-section">
        {/* Section Header */}
        <div className="section-header-row mb-6">
          <div>
            <h2 className="section-main-title text-2xl font-bold tracking-tight">
              Shop by Vehicle Category
            </h2>
            <p className="section-sub-title text-sm mt-1">
              Choose your vehicle type to see compatible tyres and sizes
            </p>
          </div>
        </div>

        {/* Grid Container (4 columns on desktop, 3 on tablet, 2 on mobile) */}
        <div className="vehicle-category-grid">
          {TYRE_CATEGORIES.map((cat) => (
            <Link
              key={cat.id}
              to={`/search?category=${cat.id}`}
              className="vehicle-category-card"
            >
              {/* Icon */}
              <div className="vehicle-card-icon">{cat.icon}</div>
              <div className="vehicle-card-info">
                <h3 className="vehicle-card-title">
                  {cat.name}
                </h3>
                <p className="vehicle-card-subtitle">
                  {cat.subtitle || "All models & sizes"}
                </p>
              </div>
              {/* Action Link */}
              <span className="vehicle-card-action">
                View Tyres &rarr;
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* 🌟 3. Popular Brands Row (Matching Reference Photo) */}
      <section className="home-section brands-section">
        <div className="section-header-row">
          <div>
            <h2 className="section-main-title">Popular Tyre & Wheel Brands</h2>
            <p className="section-sub-title">Authorized sales and warranty for all leading manufacturers</p>
          </div>
          <Link to="/search" className="view-all-link">
            All Brands →
          </Link>
        </div>

        <div className="brands-logo-row">
          {MEGA_MENU_BRANDS.slice(0, 12).map((brand, i) => (
            <Link
              key={i}
              to={`/search?brand=${encodeURIComponent(brand.name)}`}
              className="brand-pill-box"
            >
              <span className="brand-name-bold">{brand.name}</span>
              <span className="brand-count-sub">{brand.count}</span>
            </Link>
          ))}
        </div>
      </section>

      {/* 🛞 4. Featured / Related Products (Matching Reference Photo) */}
      <section className="home-section">
        <div className="section-header-row">
          <div>
            <span className="section-tag-red">HOT DEALS</span>
            <h2 className="section-main-title">Featured Tyres & Accessories</h2>
            <p className="section-sub-title">Top rated products in stock with special shop discounts</p>
          </div>
          <Link to="/search" className="view-all-link">
            View All in Search →
          </Link>
        </div>

        {featuredProducts.length > 0 ? (
          <div className="home-products-grid">
            {featuredProducts.slice(0, 8).map((p) => {
              const prodImg = (Array.isArray(p.images) && p.images[0]) || p.imageUrl || "/tyresaathi-logo.png";
              return (
                <div key={p.id} className="home-product-card">
                  <div 
                    className="product-image-box"
                    onClick={() => setSelectedProductForDetails(p)}
                    style={{ cursor: "pointer" }}
                    title="Click to view details & high-res photos"
                  >
                    <img
                      src={prodImg}
                      alt={p.productName || "Tyre"}
                      onError={(e) => { e.target.src = "/tyresaathi-logo.png"; }}
                    />
                    <span className="dist-badge">📍 {p.distanceKm || "1.0"} km (Nearest)</span>
                  </div>
                  <div className="product-info-box">
                    <span className="brand-tag">{p.brandName || "Tyre"} • {p.sizeName || p.size || ""}</span>
                    <h4 
                      className="prod-title"
                      onClick={() => setSelectedProductForDetails(p)}
                      style={{ cursor: "pointer" }}
                      title="Click to view specifications"
                    >
                      {p.productName || p.title}
                    </h4>
                    <div className="price-line">
                      <span className="deal-price">₹{p.offerPrice || p.price}</span>
                      {p.originalPrice && <span className="mrp-price">₹{p.originalPrice}</span>}
                    </div>
                    <div className="shop-line">
                      <small>🏪 {p.shopName || "TyreSaathi Partner"}</small>
                    </div>
                    <div className="btn-row" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        className="btn-view-details"
                        onClick={() => setSelectedProductForDetails(p)}
                        title="View Specifications & Photos"
                      >
                        <Eye size={12} /> Details
                      </button>
                      <Link 
                        to={`/bookings?shopId=${p.shopId || ""}&shopName=${encodeURIComponent(p.shopName || "TyreSaathi Partner Hub")}&shopPhone=${encodeURIComponent(p.shopPhone || "")}&service=${encodeURIComponent(p.productName || "Tyre Purchase & Fitment")}&openModal=true`} 
                        className="btn-book"
                      >
                        <Calendar size={12} /> Book
                      </Link>
                      <Link 
                        to={`/store-location?shopId=${p.shopId || ""}&shopName=${encodeURIComponent(p.shopName || "")}`} 
                        className="btn-call" 
                        title="View Hub Location & Profile"
                      >
                        <MapPin size={13} />
                      </Link>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="empty-prod-card-wrap">
            <div className="empty-prod-icon">🛞</div>
            <h3 className="empty-prod-heading">No Live Tyres Listed In Your Area Yet</h3>
            <p className="empty-prod-sub">
              Tyre shops and dealers can list their real tyre inventory, sizes and offers here.
            </p>
            <div className="empty-prod-btn-row">
              <Link to="/shop/add-product" className="btn-empty-add">
                ➕ List Tyres For Your Shop (टायर लिस्ट करें)
              </Link>
              <Link to="/search" className="btn-empty-search">
                🔍 Browse All Tyre Sizes
              </Link>
            </div>
          </div>
        )}
      </section>

      {/* 🛠️ 5. Instant Service Booking Banner */}
      <section className="home-section service-cta-banner">
        <div className="service-banner-left">
          <Wrench size={36} className="wrench-icon-gold" />
          <div>
            <h3 className="banner-title">Need Urgent Tyre Cut Repair or Puncture Fix?</h3>
            <p className="banner-desc">
              Book doorstep service or priority shop queue. Verified technician reaches within 30 minutes.
            </p>
          </div>
        </div>
        <Link to="/bookings" className="banner-cta-btn">
          📅 Book Tyre Service Now
        </Link>
      </section>

      {/* 📍 6. Store Locator Banner */}
      <section className="home-section store-cta-section">
        <div className="store-cta-card">
          <div className="store-cta-text">
            <h2>📍 Find a TyreSaathi Authorized Store Near You</h2>
            <p>
              Connect with verified local partner tyre shops with instant Nitrogen filling, puncture repair, and 100% genuine brand tyre stocks.
            </p>
            <div className="store-sample-pills">
              <span>📍 Raipur (Rawabhatha)</span>
              <span>📍 Bhilai & Durg</span>
              <span>📍 Bilaspur</span>
              <span>📍 Delhi NCR</span>
              <span>📍 Mumbai</span>
            </div>
            <Link to="/store-location" className="btn-store-explore">
              Open Interactive Store Locator →
            </Link>
          </div>
        </div>
      </section>

      {/* 🛞 Product Details & High-Res Image View Modal */}
      {selectedProductForDetails && (
        <ProductDetailsModal
          product={selectedProductForDetails}
          onClose={() => setSelectedProductForDetails(null)}
        />
      )}

      <style>{`
        .home-page-container {
          width: 100%;
          max-width: 100%;
          margin: 0;
          padding: 0 0 32px 0;
        }

        /* 🌟 Full-Width Automotive Dashboard Hero Banner */
        .hero-banner-section {
          width: 100%;
          background: linear-gradient(135deg, #0b1120 0%, #172033 55%, #090d16 100%);
          background-image:
            radial-gradient(circle at 88% 14%, rgba(220, 38, 38, 0.24) 0%, transparent 48%),
            radial-gradient(circle at 12% 86%, rgba(249, 115, 22, 0.14) 0%, transparent 42%),
            linear-gradient(135deg, #0b1120 0%, #172033 55%, #090d16 100%);
          color: white;
          border-radius: 20px;
          border: 1px solid rgba(255, 255, 255, 0.12);
          padding: clamp(20px, 3vw, 36px) clamp(16px, 2.6vw, 34px);
          margin-top: 0;
          margin-bottom: 26px;
          box-shadow: 0 18px 44px rgba(2, 6, 23, 0.24);
          position: relative;
          overflow: visible;
        }

        .hero-content {
          width: 100%;
          max-width: 100%;
          position: relative;
          z-index: 2;
        }

        .hero-top-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 10px;
          margin-bottom: 14px;
        }

        .quick-dash-content-pill {
          background: rgba(15, 23, 42, 0.72);
          border: 1px solid rgba(34, 197, 94, 0.35);
          backdrop-filter: blur(8px);
          color: #f1f5f9;
          font-size: 12px;
          font-weight: 600;
          padding: 6px 13px;
          border-radius: 999px;
          display: inline-flex;
          align-items: center;
          gap: 7px;
          text-decoration: none;
          box-shadow: 0 4px 12px rgba(0,0,0,0.2);
          transition: all 0.18s ease;
        }
        .quick-dash-content-pill:hover {
          background: rgba(34, 197, 94, 0.16);
          border-color: rgba(34, 197, 94, 0.65);
          transform: translateY(-1px);
        }
        .live-pulse-green {
          width: 7px;
          height: 7px;
          border-radius: 50%;
          background: #22c55e;
          box-shadow: 0 0 8px #22c55e;
          display: inline-block;
        }

        .hero-badge {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          background: rgba(255, 107, 53, 0.14);
          border: 1px solid rgba(255, 107, 53, 0.55);
          color: #ff8a5b;
          font-size: 12.5px;
          font-weight: 700;
          padding: 5px 13px;
          border-radius: 999px;
          letter-spacing: 0.2px;
        }
        .hero-heading {
          font-family: 'Barlow Condensed', sans-serif;
          font-size: clamp(25px, 3.6vw, 38px);
          font-weight: 800;
          line-height: 1.12;
          margin: 0 0 8px;
          letter-spacing: 0.3px;
        }
        .highlight-text {
          background: linear-gradient(90deg, #ffc145 0%, #ff8a3d 100%);
          -webkit-background-clip: text;
          -webkit-text-fill-color: transparent;
          background-clip: text;
        }
        .hero-description {
          font-size: clamp(13.5px, 1.15vw, 15.5px);
          color: #cbd5e1;
          font-weight: 400;
          line-height: 1.5;
          margin: 0 0 18px;
          max-width: 720px;
        }
        .hero-search-card {
          background: rgba(15, 23, 42, 0.78);
          border: 1px solid rgba(255, 255, 255, 0.14);
          backdrop-filter: blur(14px);
          -webkit-backdrop-filter: blur(14px);
          border-radius: 16px;
          padding: 18px 20px;
          display: flex;
          flex-direction: column;
          gap: 14px;
          color: #f8fafc;
          box-shadow: 0 14px 36px rgba(0, 0, 0, 0.34);
          margin-bottom: 18px;
          width: 100%;
          box-sizing: border-box;
        }
        .hero-search-top-row {
          display: flex;
          gap: 12px;
          align-items: flex-end;
          width: 100%;
        }
        @media (max-width: 760px) {
          .hero-search-card {
            padding: 15px 14px;
            gap: 12px;
          }
          .hero-search-top-row {
            flex-direction: column;
            align-items: stretch;
          }
        }
        .hero-input-grow {
          flex: 1;
          min-width: 0;
        }
        .search-field-unit {
          display: flex;
          flex-direction: column;
          gap: 6px;
        }
        .search-field-unit label,
        .hero-sub-label {
          font-size: 11.5px;
          font-weight: 800;
          color: #94a3b8;
          text-transform: uppercase;
          letter-spacing: 0.7px;
        }
        .hero-input-box {
          position: relative;
          display: flex;
          align-items: center;
          width: 100%;
        }
        .hero-input-icon {
          position: absolute;
          left: 14px;
          color: #64748b;
          pointer-events: none;
        }
        .hero-input-box input {
          width: 100%;
          padding: 13px 40px 13px 42px;
          border-radius: 11px;
          border: 1.5px solid #e2e8f0;
          font-size: 15px;
          outline: none;
          color: #0f172a;
          background: #f8fafc;
          font-weight: 500;
          box-sizing: border-box;
          transition: border-color 0.2s ease, box-shadow 0.2s ease, background 0.2s ease;
          min-height: 48px;
        }
        .hero-input-box input:focus {
          background: #ffffff;
          border-color: #ef4444;
          box-shadow: 0 0 0 3px rgba(239, 68, 68, 0.24);
        }
        .hero-input-box input::placeholder {
          color: #64748b;
          font-size: 14px;
        }
        .hero-input-clear {
          position: absolute;
          right: 10px;
          background: #e2e8f0;
          color: #475569;
          border: none;
          width: 24px;
          height: 24px;
          border-radius: 50%;
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          transition: background 0.15s ease;
        }
        .hero-input-clear:hover {
          background: #cbd5e1;
          color: #0f172a;
        }
        .hero-search-bottom-row {
          display: flex;
          align-items: flex-end;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 14px;
          padding-top: 4px;
        }
        .hero-vehicle-group {
          display: flex;
          flex-direction: column;
          gap: 6px;
          flex: 1 1 320px;
        }
        .hero-popular-sizes {
          display: flex;
          flex-direction: column;
          gap: 6px;
          flex: 1 1 240px;
        }
        .popular-size-chips {
          display: flex;
          flex-wrap: wrap;
          gap: 7px;
          align-items: center;
          min-height: 40px;
        }
        .size-quick-chip {
          background: rgba(255, 255, 255, 0.07);
          border: 1px solid rgba(255, 255, 255, 0.16);
          color: #e2e8f0;
          font-size: 12.5px;
          font-weight: 600;
          padding: 7px 12px;
          border-radius: 999px;
          cursor: pointer;
          transition: all 0.16s ease;
          white-space: nowrap;
        }
        .size-quick-chip:hover {
          background: rgba(255, 193, 69, 0.16);
          border-color: rgba(255, 193, 69, 0.65);
          color: #fde68a;
          transform: translateY(-1px);
        }

        /* 🏪 Auto-Suggestions Dropdown Panel */
        .search-auto-suggestions-panel {
          position: absolute;
          top: 100%;
          left: 0;
          right: 0;
          background: #ffffff;
          border-radius: 12px;
          border: 1.5px solid #cbd5e1;
          box-shadow: 0 12px 30px rgba(0,0,0,0.25);
          margin-top: 6px;
          z-index: 100;
          overflow: hidden;
          color: #0f172a;
        }
        .sugg-header {
          font-size: 11px;
          font-weight: 800;
          color: #64748b;
          text-transform: uppercase;
          background: #f8fafc;
          padding: 8px 14px;
          border-bottom: 1px solid #e2e8f0;
          letter-spacing: 0.4px;
        }
        .sugg-item {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 10px 14px;
          border-bottom: 1px solid #f1f5f9;
          cursor: pointer;
          transition: background 0.15s ease;
        }
        .sugg-item:last-child {
          border-bottom: none;
        }
        .sugg-item:hover {
          background: #fef2f2;
        }
        .sugg-left {
          display: flex;
          align-items: center;
          gap: 10px;
        }
        .sugg-icon {
          font-size: 20px;
        }
        .sugg-title {
          font-size: 14px;
          font-weight: 800;
          color: #0f172a;
        }
        .sugg-sub {
          font-size: 11.5px;
          color: #64748b;
          margin-top: 2px;
        }
        .sugg-action {
          font-size: 12px;
          font-weight: 700;
          color: #c0392b;
          background: #fee2e2;
          padding: 4px 9px;
          border-radius: 6px;
          white-space: nowrap;
        }
        .vehicle-pills-selector {
          display: flex;
          gap: 6px;
          flex-wrap: nowrap;
          background: rgba(255, 255, 255, 0.05);
          border: 1px solid rgba(255, 255, 255, 0.1);
          padding: 4px;
          border-radius: 11px;
        }
        .veh-type-pill {
          flex: 1;
          background: transparent;
          border: 1px solid transparent;
          border-radius: 8px;
          padding: 8px 12px;
          font-size: 14px;
          font-weight: 700;
          color: #cbd5e1;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          transition: all 0.16s ease;
          white-space: nowrap;
          min-height: 38px;
        }
        @media (max-width: 480px) {
          .veh-type-pill {
            font-size: 13px;
            padding: 8px 6px;
            gap: 4px;
          }
        }
        .veh-type-pill:hover {
          color: #ffffff;
          background: rgba(255, 255, 255, 0.08);
        }
        .veh-type-pill-active {
          background: rgba(255, 193, 69, 0.18) !important;
          border-color: rgba(255, 193, 69, 0.7) !important;
          color: #fde68a !important;
          box-shadow: 0 2px 10px rgba(255, 193, 69, 0.16);
        }
        .hero-search-btn {
          background: linear-gradient(135deg, #dc2626 0%, #b91c1c 100%);
          color: white;
          border: 1px solid rgba(255, 255, 255, 0.14);
          padding: 13px 24px;
          border-radius: 11px;
          font-weight: 800;
          font-size: 15px;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          white-space: nowrap;
          transition: all 0.2s ease;
          min-height: 48px;
          box-shadow: 0 6px 18px rgba(220, 38, 38, 0.36);
        }
        .hero-search-btn:hover {
          background: linear-gradient(135deg, #ef4444 0%, #b91c1c 100%);
          transform: translateY(-1px);
          box-shadow: 0 10px 24px rgba(220, 38, 38, 0.45);
        }
        .hero-features-strip {
          display: flex;
          gap: 10px;
          flex-wrap: wrap;
          font-size: 13px;
          color: #e2e8f0;
          font-weight: 600;
          padding-top: 14px;
          border-top: 1px solid rgba(255, 255, 255, 0.09);
        }
        @media (max-width: 640px) {
          .hero-features-strip {
            gap: 8px;
            font-size: 12.5px;
          }
        }
        .feature-item {
          display: inline-flex;
          align-items: center;
          gap: 7px;
          background: rgba(255, 255, 255, 0.05);
          border: 1px solid rgba(255, 255, 255, 0.1);
          padding: 6px 12px;
          border-radius: 999px;
        }

        /* Home Sections */
        .home-section {
          margin-bottom: 44px;
        }
        .section-header-row {
          display: flex;
          justify-content: space-between;
          align-items: flex-end;
          margin-bottom: 20px;
          gap: 14px;
        }
        .section-tag-red {
          font-size: 12.5px;
          background: #c0392b;
          color: white;
          padding: 4px 10px;
          border-radius: 6px;
          font-weight: 800;
          letter-spacing: 0.5px;
          display: inline-block;
          margin-bottom: 6px;
        }
        .section-main-title {
          font-size: 22px;
          font-weight: 800;
          color: var(--text);
          margin: 2px 0 4px;
          line-height: 1.25;
        }
        @media (min-width: 640px) {
          .section-main-title {
            font-size: 28px;
          }
        }
        .section-sub-title {
          font-size: 15px;
          color: var(--text-muted);
          margin: 0;
          line-height: 1.45;
        }
        .view-all-link {
          font-size: 15px;
          color: #c0392b;
          font-weight: 800;
          text-decoration: none;
          white-space: nowrap;
          transition: transform 0.2s ease;
        }
        .view-all-link:hover {
          transform: translateX(3px);
        }

        /* Categories Grid */
        .categories-card-grid {
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          gap: 8px;
        }
        @media (min-width: 640px) {
          .categories-card-grid {
            grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
            gap: 20px;
          }
        }
        .cat-box-card {
          background: var(--surface);
          border: 1.5px solid var(--border);
          border-radius: 12px;
          padding: 12px 10px;
          text-decoration: none;
          color: var(--text);
          display: flex;
          flex-direction: column;
          gap: 4px;
          transition: all 0.2s ease;
          box-shadow: 0 2px 8px rgba(0,0,0,0.03);
          min-height: 98px;
          justify-content: space-between;
        }
        @media (min-width: 640px) {
          .cat-box-card {
            border-radius: 16px;
            padding: 22px 24px;
            gap: 8px;
            min-height: 140px;
            box-shadow: 0 4px 14px rgba(0,0,0,0.03);
          }
        }
        .cat-box-card:hover {
          border-color: #c0392b;
          transform: translateY(-3px);
          box-shadow: 0 8px 22px rgba(0,0,0,0.08);
        }
        .cat-box-emoji {
          font-size: 26px;
          line-height: 1;
        }
        @media (min-width: 640px) {
          .cat-box-emoji {
            font-size: 42px;
          }
        }
        .cat-box-name {
          font-size: 13px;
          font-weight: 800;
          margin: 1px 0 0;
          line-height: 1.25;
        }
        @media (min-width: 640px) {
          .cat-box-name {
            font-size: 17.5px;
            margin: 2px 0 0;
            line-height: 1.3;
          }
        }
        .cat-browse-link {
          font-size: 11.5px;
          color: #c0392b;
          font-weight: 800;
          display: flex;
          align-items: center;
          gap: 3px;
          margin-top: 1px;
        }
        @media (min-width: 640px) {
          .cat-browse-link {
            font-size: 14px;
            gap: 4px;
            margin-top: 4px;
          }
        }

        /* Brands Logo Row */
        .brands-logo-row {
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          gap: 8px;
        }
        @media (min-width: 640px) {
          .brands-logo-row {
            grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
            gap: 18px;
          }
        }
        .brand-pill-box {
          background: var(--surface);
          border: 1.5px solid var(--border);
          border-radius: 10px;
          padding: 10px 12px;
          text-decoration: none;
          display: flex;
          flex-direction: column;
          gap: 2px;
          transition: all 0.2s ease;
          box-shadow: 0 2px 6px rgba(0,0,0,0.03);
        }
        @media (min-width: 640px) {
          .brand-pill-box {
            border-radius: 14px;
            padding: 18px 22px;
            gap: 4px;
            box-shadow: 0 3px 10px rgba(0,0,0,0.03);
          }
        }
        .brand-pill-box:hover {
          border-color: #c0392b;
          background: var(--surface-2);
          transform: translateY(-2px);
          box-shadow: 0 6px 16px rgba(0,0,0,0.07);
        }
        .brand-name-bold {
          font-size: 13.5px;
          font-weight: 800;
          color: var(--text);
          line-height: 1.2;
        }
        @media (min-width: 640px) {
          .brand-name-bold {
            font-size: 18px;
          }
        }
        .brand-count-sub {
          font-size: 11px;
          color: var(--text-muted);
          font-weight: 600;
        }
        @media (min-width: 640px) {
          .brand-count-sub {
            font-size: 13.5px;
          }
        }

        /* Products Grid */
        .home-products-grid {
          display: grid;
          grid-template-columns: 1fr;
          gap: 16px;
        }
        @media (min-width: 600px) {
          .home-products-grid {
            grid-template-columns: repeat(2, 1fr);
            gap: 18px;
          }
        }
        @media (min-width: 990px) {
          .home-products-grid {
            grid-template-columns: repeat(auto-fill, minmax(290px, 1fr));
            gap: 22px;
          }
        }
        .home-product-card {
          background: var(--surface);
          border: 1.5px solid var(--border);
          border-radius: 14px;
          overflow: hidden;
          display: flex;
          flex-direction: column;
          transition: transform 0.2s ease, box-shadow 0.2s ease;
        }
        .home-product-card:hover {
          transform: translateY(-4px);
          box-shadow: 0 10px 24px rgba(0,0,0,0.09);
          border-color: #c0392b;
        }
        .product-image-box {
          position: relative;
          height: 200px;
          background: #ffffff;
          display: flex;
          align-items: center;
          justify-content: center;
          overflow: hidden;
          padding: 10px;
          border-bottom: 1px solid #f1f5f9;
        }
        .product-image-box img {
          max-width: 100%;
          max-height: 100%;
          width: auto;
          height: auto;
          object-fit: contain;
          transition: transform 0.3s ease;
        }
        .home-product-card:hover .product-image-box img {
          transform: scale(1.04);
        }
        .dist-badge {
          position: absolute;
          bottom: 8px;
          left: 8px;
          background: rgba(39, 174, 96, 0.95);
          color: white;
          font-size: 0.78rem;
          font-weight: 700;
          padding: 3px 8px;
          border-radius: 6px;
        }
        .product-info-box {
          padding: 12px 14px;
          display: flex;
          flex-direction: column;
          flex: 1;
        }
        .brand-tag {
          font-size: 0.75rem;
          font-weight: 800;
          color: #c0392b;
          text-transform: uppercase;
          letter-spacing: 0.3px;
        }
        .prod-title {
          font-size: 15px;
          font-weight: 800;
          color: var(--text);
          margin: 3px 0 6px;
          line-height: 1.3;
        }
        .price-line {
          display: flex;
          align-items: baseline;
          gap: 8px;
          margin-bottom: 5px;
        }
        .deal-price {
          font-size: 1.35rem;
          font-weight: 800;
          color: #27ae60;
        }
        .mrp-price {
          font-size: 0.85rem;
          color: var(--text-muted);
          text-decoration: line-through;
        }
        .shop-line {
          font-size: 0.8rem;
          color: var(--text-muted);
          margin-bottom: 8px;
          font-weight: 500;
        }
        .btn-row {
          display: flex;
          gap: 6px;
          margin-top: auto;
        }

        /* Empty state styling */
        .empty-prod-card-wrap {
          background: var(--surface);
          border: 1.5px dashed var(--border);
          border-radius: 14px;
          padding: 44px 24px;
          text-align: center;
          margin: 12px 0;
        }
        .empty-prod-icon {
          font-size: 44px;
          margin-bottom: 10px;
        }
        .empty-prod-heading {
          font-size: 1.25rem;
          font-weight: 800;
          color: var(--text);
          margin: 0 0 8px;
        }
        .empty-prod-sub {
          font-size: 0.95rem;
          color: var(--text-muted);
          max-width: 520px;
          margin: 0 auto 18px;
          line-height: 1.5;
        }
        .empty-prod-btn-row {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 12px;
          flex-wrap: wrap;
        }
        .btn-empty-add {
          background: #c0392b;
          color: white;
          padding: 10px 20px;
          border-radius: 10px;
          font-weight: 700;
          font-size: 0.9rem;
          text-decoration: none;
          transition: transform 0.15s ease, background 0.15s ease;
        }
        .btn-empty-add:hover {
          background: #a93226;
          transform: translateY(-2px);
        }
        .btn-empty-search {
          background: var(--surface-2);
          border: 1.5px solid var(--border);
          color: var(--text);
          padding: 10px 20px;
          border-radius: 10px;
          font-weight: 700;
          font-size: 0.9rem;
          text-decoration: none;
          transition: border-color 0.15s ease;
        }
        .btn-empty-search:hover {
          border-color: #c0392b;
        }
        .btn-view-details {
          flex: 1;
          background: var(--surface-2, #f1f5f9);
          color: var(--text, #1e293b);
          border: 1.5px solid var(--border, #cbd5e1);
          border-radius: 8px;
          padding: 7px 6px;
          font-size: 12px;
          font-weight: 700;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 4px;
          min-height: 34px;
          cursor: pointer;
          transition: all 0.15s ease;
          white-space: nowrap;
          box-sizing: border-box;
        }
        .btn-view-details:hover {
          background: #ffffff;
          border-color: #c0392b;
          color: #c0392b;
          transform: translateY(-1px);
        }
        .btn-book {
          flex: 1;
          background: #c0392b;
          color: white;
          border-radius: 8px;
          text-decoration: none;
          font-size: 12px;
          font-weight: 800;
          padding: 7px 6px;
          min-height: 34px;
          text-align: center;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 4px;
          transition: background 0.2s ease, transform 0.15s ease;
          white-space: nowrap;
          box-sizing: border-box;
        }
        .btn-book:hover {
          background: #a93226;
          transform: translateY(-1px);
        }
        .btn-call {
          flex: 0 0 auto;
          background: #27ae60;
          color: white;
          border-radius: 8px;
          text-decoration: none;
          padding: 7px 10px;
          min-height: 34px;
          display: flex;
          align-items: center;
          justify-content: center;
          transition: background 0.2s ease;
          box-sizing: border-box;
        }
        .btn-call:hover {
          background: #219653;
        }

        /* Service Banner */
        .service-cta-banner {
          background: #1e1e24;
          color: white;
          border-radius: 16px;
          padding: 24px 26px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 18px;
          flex-wrap: wrap;
        }
        .service-banner-left {
          display: flex;
          align-items: center;
          gap: 16px;
        }
        .wrench-icon-gold {
          color: #ffc145;
          width: 36px;
          height: 36px;
          flex-shrink: 0;
        }
        .banner-title {
          font-size: 1.2rem;
          font-weight: 800;
          margin: 0 0 4px;
        }
        .banner-desc {
          font-size: 0.9rem;
          color: #cbd5e1;
          margin: 0;
        }
        .banner-cta-btn {
          background: #ff6b35;
          color: white;
          padding: 11px 20px;
          border-radius: 10px;
          font-weight: 800;
          text-decoration: none;
          font-size: 0.95rem;
          white-space: nowrap;
          transition: all 0.2s ease;
        }
        .banner-cta-btn:hover {
          background: #e65c26;
          transform: translateY(-2px);
        }

        /* Store Locator Banner */
        .store-cta-card {
          background: linear-gradient(135deg, #631936 0%, #3e0e20 100%);
          color: white;
          border-radius: 16px;
          padding: 28px 30px;
        }
        .store-cta-text h2 {
          font-size: 1.35rem;
          margin: 0 0 8px;
          font-weight: 800;
        }
        .store-cta-text p {
          font-size: 0.92rem;
          color: #e0d0d8;
          margin: 0 0 16px;
          max-width: 680px;
          line-height: 1.5;
        }
        .store-sample-pills {
          display: flex;
          gap: 8px;
          flex-wrap: wrap;
          margin-bottom: 18px;
        }
        .store-sample-pills span {
          background: rgba(255, 255, 255, 0.15);
          padding: 5px 12px;
          border-radius: 6px;
          font-size: 0.82rem;
          font-weight: 600;
        }
        .btn-store-explore {
          display: inline-block;
          background: white;
          color: #631936;
          padding: 11px 20px;
          border-radius: 10px;
          font-weight: 800;
          text-decoration: none;
          font-size: 0.92rem;
          transition: transform 0.2s ease;
        }
        .btn-store-explore:hover {
          transform: translateY(-2px);
        }

        /* 📢 Shop Ads Section Styles */
        .shop-ads-section {
          margin: 24px 0;
        }
        .ads-section-tag {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          background: #fff0f1;
          color: #ff4757;
          font-size: 0.6875rem;
          font-weight: 800;
          padding: 2px 8px;
          border-radius: 20px;
          margin-bottom: 4px;
          letter-spacing: 0.5px;
        }
        .btn-promote-shop-top {
          background: #ff4757;
          color: white;
          text-decoration: none;
          padding: 6px 12px;
          border-radius: 6px;
          font-size: 0.75rem;
          font-weight: 700;
          display: inline-flex;
          align-items: center;
          gap: 4px;
          transition: transform 0.2s ease, background 0.2s ease;
        }
        .btn-promote-shop-top:hover {
          background: #e03646;
          transform: translateY(-1px);
        }
        .shop-ads-grid {
          display: grid;
          grid-template-columns: 1fr;
          gap: 12px;
          margin-bottom: 16px;
        }
        @media (min-width: 650px) {
          .shop-ads-grid {
            grid-template-columns: repeat(2, 1fr);
            gap: 14px;
          }
        }
        @media (min-width: 1024px) {
          .shop-ads-grid {
            grid-template-columns: repeat(3, 1fr);
            gap: 18px;
          }
        }
        .shop-ad-card {
          border-radius: 12px;
          padding: 14px;
          color: white;
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          box-shadow: 0 6px 20px rgba(0,0,0,0.1);
          position: relative;
          overflow: hidden;
          transition: transform 0.25s ease, box-shadow 0.25s ease;
        }
        .shop-ad-card:hover {
          transform: translateY(-3px);
          box-shadow: 0 10px 24px rgba(0,0,0,0.18);
        }
        .ad-card-top {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 8px;
          margin-bottom: 10px;
        }
        .ad-shop-header {
          display: flex;
          flex-direction: column;
          gap: 2px;
        }
        .ad-shop-badge {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          font-size: 0.6875rem;
          font-weight: 700;
          background: rgba(255, 255, 255, 0.2);
          padding: 2px 6px;
          border-radius: 4px;
          width: fit-content;
        }
        .ad-city-tag {
          font-size: 0.72rem;
          color: rgba(255, 255, 255, 0.85);
          font-weight: 600;
        }
        .ad-offer-pill {
          color: white;
          font-size: 0.6875rem;
          font-weight: 800;
          padding: 4px 8px;
          border-radius: 20px;
          box-shadow: 0 4px 10px rgba(0,0,0,0.2);
          white-space: nowrap;
        }
        .ad-card-body {
          margin-bottom: 12px;
        }
        .ad-shop-name {
          font-size: 1rem; /* text-base */
          font-weight: 800;
          margin: 0 0 4px;
          color: #ffffff;
          line-height: 1.25;
        }
        .ad-tagline {
          font-size: 0.8125rem;
          font-weight: 700;
          color: #ffc145;
          margin: 0 0 6px;
          line-height: 1.3;
        }
        .ad-desc {
          font-size: 0.75rem; /* text-xs */
          color: rgba(255, 255, 255, 0.85);
          margin: 0 0 8px;
          line-height: 1.35;
        }
        .ad-address-snippet {
          font-size: 0.6875rem;
          color: rgba(255, 255, 255, 0.7);
          background: rgba(0, 0, 0, 0.15);
          padding: 3px 6px;
          border-radius: 4px;
        }
        .ad-card-actions {
          display: flex;
          flex-direction: column;
          gap: 6px;
          margin-top: auto;
          border-top: 1px solid rgba(255, 255, 255, 0.15);
          padding-top: 10px;
        }
        .ad-action-top-row {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 6px;
        }
        .btn-ad-call {
          background: #27ae60;
          color: white;
          text-decoration: none;
          padding: 6px 8px;
          border-radius: 6px;
          font-size: 0.75rem; /* text-xs */
          font-weight: 700;
          display: inline-flex;
          align-items: center;
          gap: 4px;
          justify-content: center;
          transition: background 0.15s ease;
        }
        .btn-ad-call:hover { background: #219653; }
        .btn-ad-whatsapp {
          background: #25d366;
          color: white;
          text-decoration: none;
          padding: 6px 8px;
          border-radius: 6px;
          font-size: 0.75rem; /* text-xs */
          font-weight: 700;
          display: inline-flex;
          align-items: center;
          gap: 4px;
          justify-content: center;
          transition: background 0.15s ease;
        }
        .btn-ad-whatsapp:hover { background: #1ebd5a; }
        .btn-ad-book {
          width: 100%;
          background: rgba(255, 255, 255, 0.2);
          color: white;
          text-decoration: none;
          padding: 6px 10px;
          border-radius: 6px;
          font-size: 0.75rem; /* text-xs */
          font-weight: 700;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 4px;
          transition: background 0.15s ease;
          box-sizing: border-box;
        }
        .btn-ad-book:hover { background: rgba(255, 255, 255, 0.32); }

        /* Partner Promo Banner Strip */
        .partner-ad-join-strip {
          background: #fdf2e9;
          border: 1.5px dashed #e67e22;
          border-radius: 10px;
          padding: 12px 14px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          flex-wrap: wrap;
        }
        .join-strip-left {
          display: flex;
          align-items: center;
          gap: 10px;
        }
        .join-strip-icon {
          font-size: 22px;
        }
        .join-strip-left strong {
          display: block;
          font-size: 0.85rem;
          color: #d35400;
          margin-bottom: 2px;
        }
        .join-strip-left p {
          margin: 0;
          font-size: 0.75rem; /* text-xs */
          color: #7f8c8d;
          line-height: 1.3;
        }
        .btn-join-ad-banner {
          background: #e67e22;
          color: white;
          text-decoration: none;
          padding: 7px 14px;
          border-radius: 6px;
          font-size: 0.8125rem; /* text-xs to text-sm */
          font-weight: 700;
          display: inline-flex;
          align-items: center;
          gap: 4px;
          transition: background 0.15s ease;
          white-space: nowrap;
        }
        .btn-join-ad-banner:hover { background: #d35400; }
      `}</style>
    </div>
  );
}
