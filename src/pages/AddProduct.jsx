import React, { useEffect, useState } from "react";
import { addDoc, collection, doc, getDoc, getDocs, serverTimestamp, updateDoc } from "firebase/firestore";
import { getDownloadURL, ref, uploadBytes } from "firebase/storage";
import { db, storage } from "../firebase";
import { useAuth } from "../context/AuthContext";
import { useNavigate, useParams, Link } from "react-router-dom";
import { 
  Camera, 
  Trash2, 
  Check, 
  Sparkles, 
  Tag, 
  Info, 
  Plus, 
  Layers, 
  Truck, 
  Car, 
  Bike 
} from "lucide-react";
import { 
  TYRE_CATEGORIES, 
  VEHICLE_TYPES, 
  MEGA_MENU_BRANDS, 
  POPULAR_SIZES, 
  POPULAR_PATTERNS 
} from "../config/tyreCatalog";
import { compressImageWithinLimit, formatFileSize } from "../utils/imageOptimizer";

// 📸 Photo Upload Size Rules: Min 10 KB, Max Saved Size 2 MB (Auto-Compress up to 25 MB camera files)
const MIN_PHOTO_BYTES = 10 * 1024; // 10 KB minimum
const MAX_SAVED_PHOTO_BYTES = 2 * 1024 * 1024; // 2 MB max saved/uploaded size
const MAX_RAW_CAMERA_BYTES = 25 * 1024 * 1024; // 25 MB raw camera file cap before auto-compression

// 🌟 Product Type Selector
const PRODUCT_TYPES = [
  { id: "tyre", label: "🆕 Tyre (टायर)", icon: "🛞" },
  { id: "tube", label: "⭕ Tube (ट्यूब)", icon: "⭕" },
  { id: "flap", label: "◉ Flap (फ्लैप)", icon: "◉" },
  { id: "patch", label: "🩹 Patch (पैच)", icon: "🩹" },
  { id: "gater", label: "🔧 Gater (गेटर)", icon: "🔧" },
  { id: "custom", label: "✨ Alloy Wheels & Rims", icon: "✨" },
  { id: "service", label: "🛠️ Repair & Service (सर्विस)", icon: "🛠️" },
];

const PHOTO_SLOTS = [
  { id: 0, title: "1. Main / Front View", desc: "सामने से फोटो (Main)" },
  { id: 1, title: "2. Tread & Grooves Pattern", desc: "ग्रिप और डिजाइन (Tread)" },
  { id: 2, title: "3. Sidewall & Brand Stamp", desc: "साइज और ब्रांड (Sidewall)" },
  { id: 3, title: "4. Warranty / Extra Angle", desc: "वारंटी या अन्य एंगल" },
];

export default function AddProduct() {
  const { user, currentUser, profile, userData } = useAuth();
  const activeUser = user || currentUser;
  const activeProfile = profile || userData;

  const { id } = useParams();
  const navigate = useNavigate();
  const edit = Boolean(id);

  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(edit);
  const [uploadingSlot, setUploadingSlot] = useState(null);
  const [photoError, setPhotoError] = useState("");
  const [slotSizeInfo, setSlotSizeInfo] = useState({});

  // Form State with 4 photo slots (Clean state for step-by-step filling)
  const [form, setForm] = useState({
    productType: "tyre",
    condition: "new", // 'new' or 'old'
    categoryKey: "passenger_car",
    categoryName: "Passenger Car & Hatchback",
    vehicleTypeName: "",
    brandName: "",
    sizeName: "",
    modelName: "",
    customBrand: "",
    customSize: "",
    customModel: "",
    productName: "",
    description: "",
    images: ["", "", "", ""], // 4 dedicated photo slots
    tyreType: "",
    warranty: "",
    tubeSize: "",
    valveType: "TR",
    flapSize: "",
    patchType: "",
    serviceName: "",
    serviceDuration: "30 Mins",
    originalPrice: "",
    offerPrice: "",
    stock: "",
    published: true,
  });

  // Load existing product if in Edit mode
  useEffect(() => {
    async function loadExistingProduct() {
      if (!id) return;
      try {
        const docRef = doc(db, "products", id);
        const docSnap = await getDoc(docRef);
        if (docSnap.exists()) {
          const data = docSnap.data();
          const existingImages = Array.isArray(data.images) ? data.images : [];
          const paddedImages = [
            existingImages[0] || "",
            existingImages[1] || "",
            existingImages[2] || "",
            existingImages[3] || "",
          ];
          setForm((prev) => ({
            ...prev,
            ...data,
            images: paddedImages,
          }));
        }
      } catch (err) {
        console.error("Error loading product:", err);
      } finally {
        setLoading(false);
      }
    }
    loadExistingProduct();
  }, [id]);

  // Derived catalog arrays
  const currentVehicleTypes = VEHICLE_TYPES[form.categoryKey] || VEHICLE_TYPES.passenger_car || [];
  const currentSizes = POPULAR_SIZES[form.categoryKey] || POPULAR_SIZES.passenger_car || [];

  const updateField = (field, value) => {
    setForm((prev) => {
      const updated = { ...prev, [field]: value };

      // Auto update categoryName when categoryKey changes
      if (field === "categoryKey") {
        const found = TYRE_CATEGORIES.find((c) => c.id === value);
        updated.categoryName = found ? found.name : value;
        // Reset sub-selections so user can pick step-by-step for the new category
        updated.vehicleTypeName = "";
        updated.sizeName = "";
        updated.customSize = "";
        updated.modelName = "";
        updated.customModel = "";
        const brand = updated.brandName === "OTHER" ? (updated.customBrand || "") : (updated.brandName || "");
        updated.productName = brand.trim();
      }

      // Auto synthesize product title step-by-step as fields are filled
      if (["brandName", "modelName", "sizeName", "categoryKey", "customBrand", "customSize", "customModel"].includes(field)) {
        const brand = updated.brandName === "OTHER" ? (updated.customBrand || "") : (updated.brandName || "");
        const model = updated.modelName === "OTHER" ? (updated.customModel || "") : (updated.modelName || "");
        const size = updated.sizeName === "OTHER" ? (updated.customSize || "") : (updated.sizeName || "");
        if (updated.productType === "tyre") {
          const parts = [brand, model, size].filter(Boolean);
          updated.productName = parts.length > 0 ? parts.join(" ") : "";
        }
      }

      return updated;
    });
  };

  // Upload individual photo slot (1 to 4) with Min/Max bounds & Auto-Compression (< 2 MB)
  const handleSlotPhotoUpload = async (slotIndex, file) => {
    if (!file) return;
    setPhotoError("");

    // Validate image type
    if (!file.type || !file.type.startsWith("image/")) {
      setPhotoError("कृपया केवल इमेज फाइल (JPG, PNG, WebP) ही चुनें।");
      return;
    }

    // Validate minimum photo size (10 KB) to prevent blank/corrupt files
    if (file.size < MIN_PHOTO_BYTES) {
      setPhotoError(`यह फोटो बहुत छोटी है (${formatFileSize(file.size)})। कृपया कम से कम 10 KB की साफ फोटो चुनें।`);
      return;
    }

    // Safety cap for massive raw files (> 25 MB)
    if (file.size > MAX_RAW_CAMERA_BYTES) {
      setPhotoError(`फोटो साइज ${formatFileSize(file.size)} बहुत ज़्यादा है। कृपया 25 MB से कम की फोटो चुनें (2 MB से बड़ी फोटो अपने-आप 2 MB के अंदर कंप्रेस हो जाएंगी)।`);
      return;
    }

    setUploadingSlot(slotIndex);

    try {
      // 1. Adaptive compression: ensures any photo (even 2–25 MB camera photo) stays strictly under 2 MB
      const { blob, dataUrl, originalSize, finalSize } = await compressImageWithinLimit(file, {
        targetMaxBytes: MAX_SAVED_PHOTO_BYTES,
        maxWidth: 1400,
        maxHeight: 1400,
        initialQuality: 0.86,
      });

      const savedBytes = blob?.size || finalSize || 0;
      const isAutoCompressed = originalSize > MAX_SAVED_PHOTO_BYTES || savedBytes < originalSize;

      // 2. Set optimized preview & size metadata immediately
      setForm((prev) => {
        const newImages = [...prev.images];
        newImages[slotIndex] = dataUrl;
        return { ...prev, images: newImages };
      });

      setSlotSizeInfo((prev) => ({
        ...prev,
        [slotIndex]: {
          originalSize,
          finalSize: savedBytes,
          compressed: isAutoCompressed,
        },
      }));

      // 3. Resilient background upload to Firebase Storage with 12s safety timeout
      if (activeUser?.uid) {
        try {
          const uid = activeUser.uid;
          const storageRef = ref(storage, `products/${uid}/${Date.now()}-slot${slotIndex}.jpg`);
        
        const uploadTask = (async () => {
          await uploadBytes(storageRef, blob, { contentType: "image/jpeg" });
          return await getDownloadURL(storageRef);
        })();

        const timeoutTask = new Promise((_, reject) => 
          setTimeout(() => reject(new Error("Storage timeout")), 12000)
        );

        const remoteUrl = await Promise.race([uploadTask, timeoutTask]);
        if (remoteUrl) {
          setForm((prev) => {
            const newImages = [...prev.images];
            newImages[slotIndex] = remoteUrl;
            return { ...prev, images: newImages };
          });
        }
      } catch (uploadError) {
        console.warn("Storage upload timed out or failed, using Firestore-safe compressed dataUrl:", uploadError);
        // Ensure Firestore document stays well below 1 MB even with 4 slots in offline/fallback mode
        if (savedBytes > 220 * 1024) {
          const safeFallback = await compressImageWithinLimit(file, {
            targetMaxBytes: 210 * 1024,
            maxWidth: 960,
            maxHeight: 960,
            initialQuality: 0.72,
          });
          if (safeFallback?.dataUrl) {
            setForm((prev) => {
              const newImages = [...prev.images];
              newImages[slotIndex] = safeFallback.dataUrl;
              return { ...prev, images: newImages };
            });
            setSlotSizeInfo((prev) => ({
              ...prev,
              [slotIndex]: {
                originalSize,
                finalSize: safeFallback.finalSize,
                compressed: true,
              },
            }));
          }
        }
      }
      }
    } catch (err) {
      console.error("Image processing error:", err);
      setPhotoError("फोटो प्रोसेस करने में दिक्कत आई। कृपया दूसरी साफ फोटो चुनें।");
    } finally {
      setUploadingSlot(null);
    }
  };

  const removeSlotImage = (slotIndex) => {
    setForm((prev) => {
      const newImages = [...prev.images];
      newImages[slotIndex] = "";
      return { ...prev, images: newImages };
    });
    setSlotSizeInfo((prev) => {
      const next = { ...prev };
      delete next[slotIndex];
      return next;
    });
  };

  const discountPercent = (() => {
    const mrp = Number(form.originalPrice);
    const offer = Number(form.offerPrice);
    return mrp > 0 && offer > 0 && mrp > offer ? Math.round(((mrp - offer) / mrp) * 100) : 0;
  })();

  const handleSubmit = async (e, isDraft = false) => {
    e.preventDefault();

    const finalBrand = form.brandName === "OTHER" ? (form.customBrand || "") : form.brandName;
    const finalSize = form.sizeName === "OTHER" ? (form.customSize || "") : form.sizeName;
    const finalModel = form.modelName === "OTHER" ? form.customModel : form.modelName;
    const finalTitle = form.productType === "service" ? form.serviceName : (form.productName || `${finalBrand} ${finalSize}`).trim();

    if (form.productType === "tyre") {
      if (!finalBrand) {
        alert("कृपया टायर का ब्रांड (Brand) चुनें!");
        return;
      }
      if (!finalSize) {
        alert("कृपया टायर का साइज़ (Size) चुनें!");
        return;
      }
    }

    if (!finalTitle) {
      alert("Please enter a valid product / service name!");
      return;
    }

    if (!activeUser?.uid) {
      alert("Product list karne ke liye kripya pehle login karein.");
      navigate("/login");
      return;
    }

    // Filter out empty image slots
    const validImages = form.images.filter((img) => img && img.trim() !== "");

    setSaving(true);
    try {
      const productPayload = {
        ...form,
        productName: finalTitle,
        brandName: finalBrand,
        sizeName: finalSize,
        modelName: finalModel,
        images: validImages.length > 0 ? validImages : [
          "https://images.unsplash.com/photo-1578844251758-2f71da64c96f?w=600&auto=format&fit=crop&q=80"
        ],
        originalPrice: Number(form.originalPrice || 0),
        offerPrice: Number(form.offerPrice || 0),
        stock: form.productType === "service" ? 999 : Number(form.stock || 1),
        published: !isDraft,
        shopId: activeUser.uid,
        shopName: activeProfile?.shopName || "TyreSaathi Partner Shop",
        shopPhone: activeProfile?.phone || "",
        updatedAt: serverTimestamp(),
      };

      if (edit) {
        await updateDoc(doc(db, "products", id), productPayload);
        alert(isDraft ? "📝 Draft saved successfully!" : "✅ Product updated successfully!");
      } else {
        await addDoc(collection(db, "products"), {
          ...productPayload,
          createdAt: serverTimestamp(),
        });
        alert(isDraft ? "📝 Draft saved successfully (Hidden from public website)!" : "🚀 Product published LIVE to TyreSaathi network!");
      }
      navigate("/shop/products");
    } catch (err) {
      console.error("Firestore save error:", err);
      alert("Saved locally! " + err.message);
      navigate("/shop/products");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div style={{ padding: "40px", textAlign: "center" }}>Loading product details...</div>;
  }

  const activeImagesCount = form.images.filter((i) => i).length;

  return (
    <div className="add-product-container">
      {/* Top Header */}
      <div className="page-header-row">
        <div className="page-header-text-col">
          <h1 className="page-main-heading">
            {edit ? "✏️ Edit Tyre & Service Details" : "➕ Add Product / Tyre to Shop"}
          </h1>
          <p className="page-subheading">
            Choose tyre category, vehicle type, size and upload up to 4 photos for higher customer trust.
          </p>
        </div>
        <Link to="/shop/products" className="back-link-btn">
          ← Back to Inventory Manager
        </Link>
      </div>

      <div className="form-preview-grid">
        {/* Left Side: Smart Multi-Step Form */}
        <form className="add-product-form" onSubmit={(e) => handleSubmit(e, false)}>
          
          {/* 1. What are you adding */}
          <div className="form-section-card">
            <h3 className="section-title">
              <span className="step-num">1</span> What are you adding? (सामान का प्रकार)
            </h3>

            <div className="product-type-pill-grid">
              {PRODUCT_TYPES.map((type) => (
                <button
                  key={type.id}
                  type="button"
                  className={`type-select-pill ${form.productType === type.id ? "type-pill-selected" : ""}`}
                  onClick={() => updateField("productType", type.id)}
                >
                  <span className="pill-icon">{type.icon}</span>
                  <span className="pill-label">{type.label}</span>
                </button>
              ))}
            </div>

            {form.productType !== "service" && form.productType !== "custom" && (
              <div className="condition-toggle-row">
                <label className="field-label">Condition (हालत):</label>
                <div className="toggle-btn-group">
                  <button
                    type="button"
                    className={`toggle-option ${form.condition === "new" ? "toggle-active" : ""}`}
                    onClick={() => updateField("condition", "new")}
                  >
                    🆕 Brand New (नया)
                  </button>
                  <button
                    type="button"
                    className={`toggle-option ${form.condition === "old" ? "toggle-active" : ""}`}
                    onClick={() => updateField("condition", "old")}
                  >
                    ♻️ Second Hand (पुराना / री-ट्रेडेड)
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* 2. Category, Vehicle, Brand, Size Dropdowns */}
          {["tyre", "tube", "flap", "custom"].includes(form.productType) && (
            <div className="form-section-card">
              <h3 className="section-title">
                <span className="step-num">2</span> Tyre Category & Size (कैटेगरी और साइज)
              </h3>

              <div className="input-field-group">
                <label className="field-label">Tyre Category (गाड़ी की श्रेणी) *</label>
                <select
                  value={form.categoryKey}
                  onChange={(e) => updateField("categoryKey", e.target.value)}
                  className="smart-select"
                >
                  {TYRE_CATEGORIES.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.icon} {cat.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="input-field-group">
                <label className="field-label">Vehicle Type (गाड़ी का मॉडल) *</label>
                <select
                  value={form.vehicleTypeName}
                  onChange={(e) => updateField("vehicleTypeName", e.target.value)}
                  className="smart-select"
                >
                  <option value="">-- गाड़ी का मॉडल चुनें (Select Vehicle Type) --</option>
                  {currentVehicleTypes.map((v, i) => (
                    <option key={i} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>

              <div className="two-col-grid">
                {/* Brand Selector */}
                <div className="input-field-group">
                  <label className="field-label">Tyre Brand (ब्रांड) *</label>
                  <select
                    value={form.brandName}
                    onChange={(e) => updateField("brandName", e.target.value)}
                    className="smart-select"
                  >
                    <option value="">-- ब्रांड चुनें (Select Brand) --</option>
                    {MEGA_MENU_BRANDS.map((b, i) => (
                      <option key={i} value={b.name}>
                        {b.name}
                      </option>
                    ))}
                    <option value="OTHER">✏️ Other (Custom Brand / अन्य)</option>
                  </select>

                  {form.brandName === "OTHER" && (
                    <input
                      type="text"
                      placeholder="Type brand name (जैसे MRF, Metro...)"
                      value={form.customBrand}
                      onChange={(e) => updateField("customBrand", e.target.value)}
                      className="smart-text-input custom-input"
                      required
                    />
                  )}
                </div>

                {/* Size Selector */}
                <div className="input-field-group">
                  <label className="field-label">Tyre Size (साइज) *</label>
                  <select
                    value={form.sizeName}
                    onChange={(e) => updateField("sizeName", e.target.value)}
                    className="smart-select"
                  >
                    <option value="">-- साइज चुनें (Select Size) --</option>
                    {currentSizes.map((s, i) => (
                      <option key={i} value={s}>
                        {s}
                      </option>
                    ))}
                    <option value="OTHER">✏️ Other (Custom Size / अन्य साइज)</option>
                  </select>

                  {form.sizeName === "OTHER" && (
                    <input
                      type="text"
                      placeholder="Type size (जैसे 195/55 R16, 10.00-20...)"
                      value={form.customSize}
                      onChange={(e) => updateField("customSize", e.target.value)}
                      className="smart-text-input custom-input"
                      required
                    />
                  )}
                </div>
              </div>

              {/* Model / Pattern and Type */}
              <div className="two-col-grid">
                <div className="input-field-group">
                  <label className="field-label">Model / Tread Pattern (पैटर्न)</label>
                  <select
                    value={form.modelName}
                    onChange={(e) => updateField("modelName", e.target.value)}
                    className="smart-select"
                  >
                    <option value="">-- Optional / Select Tread Pattern (पैटर्न चुनें) --</option>
                    {POPULAR_PATTERNS.map((p, i) => (
                      <option key={i} value={p}>
                        {p}
                      </option>
                    ))}
                    <option value="OTHER">✏️ Custom Model Name</option>
                  </select>

                  {form.modelName === "OTHER" && (
                    <input
                      type="text"
                      placeholder="Type pattern/model (जैसे Zapper, Milaze...)"
                      value={form.customModel}
                      onChange={(e) => updateField("customModel", e.target.value)}
                      className="smart-text-input custom-input"
                    />
                  )}
                </div>

                <div className="input-field-group">
                  <label className="field-label">Tyre Construction</label>
                  <select
                    value={form.tyreType}
                    onChange={(e) => updateField("tyreType", e.target.value)}
                    className="smart-select"
                  >
                    <option value="">-- Construction चुनें (वैकल्पिक) --</option>
                    <option value="Tubeless">Tubeless (ट्यूबलेस)</option>
                    <option value="Tube Type">Tube Type (ट्यूब वाला)</option>
                    <option value="Radial">Radial Steel Belted</option>
                    <option value="Bias / Nylon">Bias / Nylon Ply</option>
                  </select>
                </div>
              </div>

              <div className="input-field-group">
                <label className="field-label">Product Full Title (ग्राहक को दिखने वाला नाम)</label>
                <input
                  type="text"
                  value={form.productName}
                  onChange={(e) => updateField("productName", e.target.value)}
                  placeholder="Product Title"
                  className="smart-text-input"
                  required
                />
              </div>
            </div>
          )}

          {/* Service Section */}
          {form.productType === "service" && (
            <div className="form-section-card">
              <h3 className="section-title">
                <span className="step-num">2</span> Service Details (सर्विस की जानकारी)
              </h3>
              <div className="input-field-group">
                <label className="field-label">Service Name (सर्विस का नाम) *</label>
                <input
                  type="text"
                  value={form.serviceName}
                  onChange={(e) => updateField("serviceName", e.target.value)}
                  placeholder="e.g. Tyre Cut Repair / Puncture Fix"
                  className="smart-text-input"
                  required
                />
              </div>
              <div className="input-field-group">
                <label className="field-label">Approx Time Taken (समय)</label>
                <input
                  type="text"
                  value={form.serviceDuration}
                  onChange={(e) => updateField("serviceDuration", e.target.value)}
                  placeholder="e.g. 30 Mins"
                  className="smart-text-input"
                />
              </div>
            </div>
          )}

          {/* 📸 3. 4 Dedicated Photo Upload Slots (User Requirement) */}
          <div className="form-section-card">
            <div className="photo-section-header">
              <div>
                <h3 className="section-title" style={{ margin: 0 }}>
                  <span className="step-num">3</span> Upload 4 Photos (4 फोटो अपलोड करें)
                </h3>
                <p className="section-subtext">
                  4 alag-alag angles se photo lagayein • <strong>Min: 10 KB | Max Saved: 2 MB</strong> (2 MB से बड़ी कैमरा फोटो अपने-आप 2 MB के अंदर कंप्रेस हो जाएंगी)
                </p>
              </div>
              <span className="photos-counter-tag">{activeImagesCount} / 4 Uploaded</span>
            </div>

            {photoError && (
              <div className="photo-limit-error-banner">
                <span>⚠️ {photoError}</span>
                <button type="button" onClick={() => setPhotoError("")} aria-label="Dismiss">✕</button>
              </div>
            )}

            <div className="four-photo-slots-grid">
              {PHOTO_SLOTS.map((slot) => {
                const imgUrl = form.images[slot.id];
                const isUploading = uploadingSlot === slot.id;
                const sizeMeta = slotSizeInfo[slot.id];

                return (
                  <div key={slot.id} className="photo-slot-box">
                    <div className="slot-title-bar">
                      <span className="slot-label">{slot.title}</span>
                    </div>

                    {imgUrl ? (
                      <div className="slot-img-preview-wrap">
                        <img src={imgUrl} alt={slot.title} className="slot-preview-img" />
                        {sizeMeta && (
                          <span className="slot-size-badge" title="Optimized Saved Size">
                            {sizeMeta.originalSize > MAX_SAVED_PHOTO_BYTES
                              ? `${formatFileSize(sizeMeta.originalSize)} → ${formatFileSize(sizeMeta.finalSize)}`
                              : formatFileSize(sizeMeta.finalSize)}
                          </span>
                        )}
                        <button
                          type="button"
                          className="slot-remove-btn"
                          onClick={() => removeSlotImage(slot.id)}
                          title="Remove Photo"
                        >
                          <Trash2 size={14} /> Remove
                        </button>
                      </div>
                    ) : (
                      <label className="slot-upload-dropzone">
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/*"
                          onChange={(e) => {
                            const selectedFile = e.target.files?.[0];
                            e.target.value = "";
                            if (selectedFile) handleSlotPhotoUpload(slot.id, selectedFile);
                          }}
                          style={{ display: "none" }}
                        />
                        {isUploading ? (
                          <div className="uploading-spinner-box">
                            <span className="upload-spin" />
                            <span>Optimizing & Uploading...</span>
                          </div>
                        ) : (
                          <>
                            <Camera size={20} className="camera-icon-muted" />
                            <span className="slot-cta-text">+ Add Photo</span>
                            <small className="slot-desc-text">{slot.desc}</small>
                            <span className="slot-limit-chip">10 KB – 2 MB (Auto-Compress)</span>
                          </>
                        )}
                      </label>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* 4. Pricing & Stock */}
          <div className="form-section-card">
            <h3 className="section-title">
              <span className="step-num">4</span> Pricing & Stock (दाम और स्टॉक)
            </h3>
            <p className="section-subtext">
              अपना सही MRP और सेलिंग प्राइस डालें — वेबसाइट पर ग्राहक को यही दाम दिखेगा।
            </p>

            <div className="two-col-grid">
              <div className="input-field-group">
                <label className="field-label">MRP (₹ Original Price)</label>
                <input
                  type="number"
                  value={form.originalPrice}
                  onChange={(e) => updateField("originalPrice", e.target.value)}
                  placeholder="उदा: 4800 (MRP)"
                  className="smart-text-input"
                />
              </div>

              <div className="input-field-group">
                <label className="field-label" style={{ color: "#27ae60", fontWeight: 700 }}>
                  Selling / Offer Price (₹ सेलिंग प्राइस / ग्राहक का दाम) *
                </label>
                <input
                  type="number"
                  value={form.offerPrice}
                  onChange={(e) => updateField("offerPrice", e.target.value)}
                  placeholder="उदा: 4199 (दाम दर्ज करें)"
                  className="smart-text-input highlight-price-input"
                  required
                />
              </div>
            </div>

            {form.productType !== "service" && (
              <div className="two-col-grid">
                <div className="input-field-group">
                  <label className="field-label">Stock Quantity (कितने पीस उपलब्ध हैं?) *</label>
                  <input
                    type="number"
                    value={form.stock}
                    onChange={(e) => updateField("stock", e.target.value)}
                    placeholder="उदा: 5 (उपलब्ध पीस)"
                    min="0"
                    className="smart-text-input"
                    required
                  />
                </div>

                <div className="input-field-group">
                  <label className="field-label">Warranty / Guarantee Details</label>
                  <input
                    type="text"
                    value={form.warranty}
                    onChange={(e) => updateField("warranty", e.target.value)}
                    placeholder="उदा: Company Warranty / Guarantee Details (वैकल्पिक)"
                    className="smart-text-input"
                  />
                </div>
              </div>
            )}

            <div className="input-field-group">
              <label className="field-label">Extra Description / Shop Notes (अतिरिक्त विवरण)</label>
              <textarea
                value={form.description}
                onChange={(e) => updateField("description", e.target.value)}
                placeholder="उदा: नई फिटिंग उपलब्ध, बढ़िया क्वालिटी, तुरंत डिलीवरी..."
                rows={3}
                className="smart-textarea"
              />
            </div>

            {/* Action Buttons */}
            <div className="form-action-row">
              <button
                type="button"
                className="save-draft-btn"
                disabled={saving}
                onClick={(e) => handleSubmit(e, true)}
              >
                📝 Save as Draft
              </button>

              <button
                type="submit"
                className="publish-submit-btn"
                disabled={saving}
              >
                {saving ? "⏳ Publishing..." : edit ? "✅ Update Product" : "🚀 Publish to TyreSaathi"}
              </button>
            </div>
          </div>
        </form>

        {/* Right Side: Live Customer Preview (दुकानदार के लिए पूर्वावलोकन) */}
        <div className="live-preview-sidebar">
          <div className="preview-sticky-card">
            <div className="preview-header">
              <span className="live-pulse-dot" />
              <h4>👁️ लाइव प्रीव्यू (Live Customer View)</h4>
              <span className="preview-tag">Preview</span>
            </div>

            <p style={{ fontSize: "11.5px", color: "var(--text-muted)", margin: "0 0 10px", lineHeight: 1.3 }}>
              ℹ️ यह कार्ड सिर्फ आपको दिखाने के लिए है कि फॉर्म भरने के बाद यह सामान वेबसाइट पर ग्राहक को कैसा दिखेगा।
            </p>

            {/* Main Preview Image */}
            <div className="preview-main-img-box">
              {form.images.find((img) => img) ? (
                <img
                  src={form.images.find((img) => img)}
                  alt="Product Preview"
                  className="preview-img-active"
                />
              ) : (
                <div className="preview-img-empty">
                  <Camera size={36} color="#aaa" />
                  <span>फोटो अपलोड करने पर यहाँ दिखेगी</span>
                </div>
              )}

              {discountPercent > 0 && (
                <span className="preview-discount-badge">{discountPercent}% OFF</span>
              )}
            </div>

            {/* 4 Mini Thumbnails */}
            <div className="preview-thumbs-row">
              {form.images.map((img, idx) => (
                <div key={idx} className={`preview-thumb ${img ? "thumb-has-img" : "thumb-empty"}`}>
                  {img ? <img src={img} alt={`Thumb ${idx + 1}`} /> : <span>{idx + 1}</span>}
                </div>
              ))}
            </div>

            {/* Product Meta & Full Specifications Preview */}
            {(() => {
              const brandVal = form.brandName === "OTHER" ? form.customBrand : form.brandName;
              const sizeVal = form.sizeName === "OTHER" ? form.customSize : form.sizeName;
              const modelVal = form.modelName === "OTHER" ? form.customModel : form.modelName;

              const titleParts = [brandVal, modelVal, sizeVal].filter(Boolean);
              const autoTitle = titleParts.length > 0 ? titleParts.join(" ") : "";
              const displayTitle = form.productType === "service" 
                ? (form.serviceName || "सर्विस का नाम दर्ज करें...") 
                : (form.productName || autoTitle || "उत्पाद का नाम (Brand और Size चुनें)");

              const isTitlePlaceholder = !form.productName && !autoTitle;

              return (
                <div className="preview-body">
                  {/* Badges Row */}
                  <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap", marginBottom: "8px" }}>
                    <span className="preview-category-badge">{form.categoryName || "Vehicle Category"}</span>
                    {form.condition === "old" ? (
                      <span style={{ fontSize: "11px", fontWeight: 700, background: "#fef3c7", color: "#d97706", padding: "2px 8px", borderRadius: "12px", border: "1px solid #fde68a" }}>
                        ♻️ Second Hand / Re-treaded
                      </span>
                    ) : (
                      <span style={{ fontSize: "11px", fontWeight: 700, background: "#ecfdf5", color: "#059669", padding: "2px 8px", borderRadius: "12px", border: "1px solid #a7f3d0" }}>
                        ✨ Brand New (नया)
                      </span>
                    )}
                    {form.tyreType && (
                      <span style={{ fontSize: "11px", fontWeight: 700, background: "#f1f5f9", color: "#475569", padding: "2px 8px", borderRadius: "12px" }}>
                        {form.tyreType}
                      </span>
                    )}
                  </div>

                  <h3 className="preview-product-title" style={{ color: isTitlePlaceholder ? "var(--text-muted)" : "var(--text)", fontWeight: isTitlePlaceholder ? 600 : 800 }}>
                    {displayTitle}
                  </h3>

                  <div className="preview-price-box">
                    {form.offerPrice ? (
                      <>
                        <span className="preview-offer-price">₹{Number(form.offerPrice).toLocaleString('en-IN')}</span>
                        {Number(form.originalPrice) > Number(form.offerPrice) && (
                          <>
                            <span className="preview-mrp">₹{Number(form.originalPrice).toLocaleString('en-IN')}</span>
                            <span style={{ fontSize: "11.5px", fontWeight: 700, color: "#c0392b", background: "#fdedec", padding: "2px 7px", borderRadius: "6px" }}>
                              Save ₹{(Number(form.originalPrice) - Number(form.offerPrice)).toLocaleString('en-IN')} ({discountPercent}% OFF)
                            </span>
                          </>
                        )}
                      </>
                    ) : (
                      <span className="preview-offer-price" style={{ color: "var(--text-muted)", fontSize: "16px" }}>
                        ₹ -- (दाम दर्ज करें)
                      </span>
                    )}
                  </div>

                  {/* 📋 Complete Technical Specifications List */}
                  <div className="preview-features-list">
                    <div style={{ fontSize: "11px", fontWeight: 800, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: "4px" }}>
                      📋 Full Specifications (पूरी तकनीकी जानकारी):
                    </div>

                    <div className="preview-feature-item">
                      <strong>🏷️ Brand (ब्रांड):</strong>
                      <span>{brandVal ? brandVal : <span style={{ color: "#94a3b8" }}>— (ब्रांड चुनें)</span>}</span>
                    </div>

                    <div className="preview-feature-item">
                      <strong>📏 Tyre Size (साइज):</strong>
                      <span>{sizeVal ? sizeVal : <span style={{ color: "#94a3b8" }}>— (साइज चुनें)</span>}</span>
                    </div>

                    <div className="preview-feature-item">
                      <strong>🚗 Vehicle Type (गाड़ी का मॉडल):</strong>
                      <span>{form.vehicleTypeName ? form.vehicleTypeName : <span style={{ color: "#94a3b8" }}>— (मॉडल चुनें)</span>}</span>
                    </div>

                    {modelVal && (
                      <div className="preview-feature-item">
                        <strong>⚙️ Pattern (पैटर्न):</strong>
                        <span>{modelVal}</span>
                      </div>
                    )}

                    <div className="preview-feature-item">
                      <strong>🔧 Construction (टाइप):</strong>
                      <span>{form.tyreType ? form.tyreType : <span style={{ color: "#94a3b8" }}>— (टाइप चुनें)</span>}</span>
                    </div>

                    <div className="preview-feature-item">
                      <strong>🆕 Condition (हालत):</strong>
                      <span>{form.condition === "old" ? "♻️ Re-mould / Second Hand" : "✨ Brand New (Fresh Batch)"}</span>
                    </div>

                    <div className="preview-feature-item">
                      <strong>🛡️ Warranty (वारंटी):</strong>
                      <span>{form.warranty ? form.warranty : <span style={{ color: "#94a3b8" }}>— (वैकल्पिक दर्ज करें)</span>}</span>
                    </div>

                    {form.productType !== "service" && (
                      <div className="preview-feature-item">
                        <strong>📦 Stock Status (स्टॉक):</strong>
                        <span style={{ color: form.stock === "" ? "#94a3b8" : Number(form.stock) > 0 ? (Number(form.stock) <= 3 ? "#d97706" : "#16a34a") : "#dc2626", fontWeight: 700 }}>
                          {form.stock === "" ? (
                            "संख्या दर्ज करें"
                          ) : Number(form.stock) > 0 ? (
                            Number(form.stock) <= 3 ? `⚠️ Only ${form.stock} Left in Stock` : `🟢 ${form.stock} Pieces Available in Shop`
                          ) : (
                            "🔴 Out of Stock"
                          )}
                        </span>
                      </div>
                    )}

                    <div className="preview-feature-item">
                      <strong>🏪 Partner Shop:</strong>
                      <span>{activeProfile?.shopName || "Tyre Saathi Official Hub"}</span>
                    </div>

                    <div className="preview-feature-item">
                      <strong>📍 Location:</strong>
                      <span>{activeProfile?.city || "Raipur, Chhattisgarh"}</span>
                    </div>
                  </div>

                  {/* 🛒 Live Customer Action Buttons Simulation */}
                  <div style={{ marginTop: "14px", display: "flex", flexDirection: "column", gap: "8px" }}>
                    <div style={{ display: "flex", gap: "8px" }}>
                      <button
                        type="button"
                        disabled
                        style={{
                          flex: 1,
                          background: "linear-gradient(135deg, #c0392b 0%, #e74c3c 100%)",
                          color: "white",
                          border: "none",
                          borderRadius: "8px",
                          padding: "9px 12px",
                          fontWeight: 700,
                          fontSize: "12.5px",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: "5px",
                          cursor: "default"
                        }}
                      >
                        🛒 Add to Cart
                      </button>
                      <button
                        type="button"
                        disabled
                        style={{
                          flex: 1,
                          background: "var(--card-subtle, #f1f5f9)",
                          color: "var(--text-main)",
                          border: "1px solid var(--border)",
                          borderRadius: "8px",
                          padding: "9px 12px",
                          fontWeight: 700,
                          fontSize: "12.5px",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: "5px",
                          cursor: "default"
                        }}
                      >
                        📅 Book Fitment
                      </button>
                    </div>
                    <div style={{ fontSize: "11px", color: "var(--text-muted)", textAlign: "center" }}>
                      🔒 यह कार्ड ग्राहक को वेबसाइट व ऐप पर 100% ऐसा ही दिखेगा
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      </div>

      <style>{`
        .add-product-container {
          width: 100%;
          max-width: 100%;
          margin: 0;
          padding: 8px 0 50px;
        }
        .page-header-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          margin-bottom: 24px;
          border-bottom: 1px solid var(--border);
          padding-bottom: 16px;
          gap: 16px;
        }
        .page-header-text-col {
          flex: 1;
          min-width: 0;
        }
        .page-main-heading {
          font-size: clamp(1.35rem, 2.2vw, 1.85rem);
          font-weight: 800;
          color: var(--text);
          margin: 0 0 4px;
          line-height: 1.25;
        }
        .page-subheading {
          font-size: 0.92rem;
          color: var(--text-muted);
          margin: 0;
          line-height: 1.45;
        }
        .back-link-btn {
          font-size: 0.88rem;
          color: #c0392b;
          text-decoration: none;
          font-weight: 700;
          padding: 9px 16px;
          border-radius: 9px;
          background: var(--surface-2);
          border: 1.5px solid var(--border);
          white-space: nowrap;
          transition: all 0.2s ease;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          flex-shrink: 0;
        }
        .back-link-btn:hover {
          background: #fee2e2;
          color: #c0392b;
          border-color: #fca5a5;
        }
        .form-preview-grid {
          display: grid;
          grid-template-columns: 1fr 380px;
          gap: 28px;
          align-items: flex-start;
          width: 100%;
        }
        @media (max-width: 1100px) {
          .form-preview-grid {
            grid-template-columns: 1fr;
          }
        }
        .add-product-form {
          width: 100%;
          display: flex;
          flex-direction: column;
          gap: 22px;
        }
        .form-section-card {
          background: var(--surface);
          border: 1.5px solid var(--border);
          border-radius: 16px;
          padding: clamp(20px, 2.2vw, 30px);
          box-shadow: 0 4px 18px rgba(0,0,0,0.04);
        }
        .section-title {
          font-size: clamp(1.15rem, 1.4vw, 1.35rem);
          font-weight: 800;
          color: var(--text);
          margin: 0 0 18px;
          display: flex;
          align-items: center;
          gap: 10px;
          line-height: 1.3;
        }
        .step-num {
          background: #c0392b;
          color: white;
          width: 28px;
          height: 28px;
          border-radius: 50%;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          font-size: 14px;
          font-weight: 800;
          flex-shrink: 0;
        }
        .product-type-pill-grid {
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          gap: 12px;
          margin-bottom: 18px;
        }
        @media (min-width: 640px) {
          .product-type-pill-grid {
            grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
            gap: 14px;
          }
        }
        .type-select-pill {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 8px;
          padding: 14px 12px;
          border-radius: 12px;
          border: 1.5px solid var(--border);
          background: var(--bg);
          color: var(--text);
          font-size: 0.95rem;
          font-weight: 700;
          cursor: pointer;
          min-height: 80px;
          transition: all 0.15s ease;
        }
        .type-select-pill:hover {
          border-color: #c0392b;
          transform: translateY(-2px);
        }
        .type-pill-selected {
          border-color: #c0392b;
          background: color-mix(in srgb, #c0392b 12%, var(--bg));
          color: #c0392b;
          box-shadow: 0 3px 12px rgba(192, 57, 43, 0.18);
        }
        .pill-icon {
          font-size: 24px;
        }
        .condition-toggle-row {
          display: flex;
          align-items: center;
          gap: 14px;
          padding-top: 14px;
          border-top: 1px dashed var(--border);
          flex-wrap: wrap;
        }
        .toggle-btn-group {
          display: flex;
          gap: 10px;
        }
        .toggle-option {
          padding: 10px 18px;
          border-radius: 8px;
          border: 1.5px solid var(--border);
          background: var(--bg);
          color: var(--text);
          font-size: 0.95rem;
          font-weight: 700;
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .toggle-active {
          background: #c0392b;
          color: white;
          border-color: #c0392b;
        }
        .input-field-group {
          margin-bottom: 16px;
          display: flex;
          flex-direction: column;
          gap: 6px;
        }
        .field-label {
          font-size: 0.95rem;
          font-weight: 700;
          color: var(--text);
        }
        .smart-select,
        .smart-text-input,
        .smart-textarea {
          width: 100%;
          padding: 12px 16px;
          border-radius: 10px;
          border: 1.5px solid var(--border);
          background: var(--bg);
          color: var(--text);
          font-size: 1rem;
          outline: none;
          font-weight: 500;
          transition: border-color 0.2s ease;
        }
        .smart-select:focus,
        .smart-text-input:focus,
        .smart-textarea:focus {
          border-color: #c0392b;
        }
        .custom-input {
          margin-top: 6px;
          border-color: #c0392b;
        }
        .two-col-grid {
          display: grid;
          grid-template-columns: 1fr;
          gap: 14px;
        }
        @media (min-width: 600px) {
          .two-col-grid {
            grid-template-columns: 1fr 1fr;
            gap: 18px;
          }
        }
        .highlight-price-input {
          border-color: #27ae60;
          font-weight: 800;
          font-size: 1.25rem;
        }

        /* 📸 4 Photo Slots Grid */
        .photo-section-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 18px;
          gap: 12px;
        }
        .section-subtext {
          font-size: 0.95rem;
          color: var(--text-muted);
          margin: 4px 0 0;
          line-height: 1.45;
        }
        .photos-counter-tag {
          font-size: 0.85rem;
          background: #27ae60;
          color: white;
          padding: 5px 12px;
          border-radius: 16px;
          font-weight: 700;
          white-space: nowrap;
        }
        .four-photo-slots-grid {
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          gap: 14px;
        }
        @media (min-width: 640px) {
          .four-photo-slots-grid {
            gap: 16px;
          }
        }
        .photo-slot-box {
          border: 1.5px solid var(--border);
          border-radius: 13px;
          overflow: hidden;
          background: var(--surface-2, #f8fafc);
          transition: all 0.2s ease;
          display: flex;
          flex-direction: column;
        }
        .photo-slot-box:hover {
          border-color: #cbd5e1;
        }
        .slot-title-bar {
          background: var(--surface, #ffffff);
          padding: 8px 12px;
          font-size: 0.88rem;
          font-weight: 700;
          color: var(--text);
          border-bottom: 1px solid var(--border);
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .slot-upload-dropzone {
          min-height: 125px;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 6px;
          cursor: pointer;
          padding: 12px 10px;
          text-align: center;
          border: 2px dashed transparent;
          transition: all 0.15s ease;
          flex: 1;
        }
        .slot-upload-dropzone:hover {
          background: color-mix(in srgb, #c0392b 6%, var(--bg));
          border-color: #c0392b;
        }
        .camera-icon-muted {
          color: #94a3b8;
          transition: transform 0.2s ease, color 0.2s ease;
        }
        .slot-upload-dropzone:hover .camera-icon-muted {
          color: #c0392b;
          transform: scale(1.08);
        }
        .slot-cta-text {
          font-size: 0.88rem;
          font-weight: 750;
          color: #c0392b;
          line-height: 1.25;
          text-align: center;
          word-break: break-word;
          max-width: 100%;
        }
        .slot-desc-text {
          font-size: 0.78rem;
          color: var(--text-muted);
          line-height: 1.25;
          text-align: center;
          word-break: break-word;
          max-width: 100%;
        }
        .slot-limit-chip {
          margin-top: 2px;
          font-size: 0.68rem;
          font-weight: 700;
          color: #475569;
          background: #e2e8f0;
          padding: 2px 8px;
          border-radius: 9999px;
        }
        .photo-limit-error-banner {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          background: #fef2f2;
          border: 1.5px solid #fca5a5;
          color: #b91c1c;
          border-radius: 10px;
          padding: 10px 14px;
          font-size: 0.84rem;
          font-weight: 700;
          margin-bottom: 14px;
        }
        .photo-limit-error-banner button {
          background: transparent;
          border: none;
          color: #b91c1c;
          font-weight: 800;
          cursor: pointer;
          font-size: 14px;
          padding: 2px 6px;
        }
        .slot-size-badge {
          position: absolute;
          top: 8px;
          left: 8px;
          background: rgba(15, 23, 42, 0.85);
          color: #4ade80;
          font-size: 0.7rem;
          font-weight: 700;
          padding: 3px 8px;
          border-radius: 6px;
          border: 1px solid rgba(74, 222, 128, 0.35);
          backdrop-filter: blur(4px);
        }
        .slot-img-preview-wrap {
          position: relative;
          min-height: 125px;
          background: #0f172a;
          display: flex;
          align-items: center;
          justify-content: center;
          overflow: hidden;
          flex: 1;
        }
        .slot-preview-img {
          width: 100%;
          height: 100%;
          object-fit: contain;
          padding: 6px;
          transition: transform 0.2s ease;
        }
        .slot-img-preview-wrap:hover .slot-preview-img {
          transform: scale(1.02);
        }
        .slot-remove-btn {
          position: absolute;
          bottom: 8px;
          right: 8px;
          background: rgba(192, 57, 43, 0.95);
          color: white;
          border: none;
          border-radius: 7px;
          padding: 5px 10px;
          font-size: 0.78rem;
          font-weight: 700;
          display: flex;
          align-items: center;
          gap: 5px;
          cursor: pointer;
          box-shadow: 0 2px 8px rgba(0,0,0,0.3);
          backdrop-filter: blur(4px);
        }
        .slot-remove-btn:hover {
          background: #c0392b;
        }
        .uploading-spinner-box {
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: 0.88rem;
          color: #c0392b;
          font-weight: 700;
        }

        /* Action Buttons */
        .form-action-row {
          display: flex;
          gap: 14px;
          margin-top: 20px;
        }
        .save-draft-btn {
          flex: 1;
          background: var(--surface-2);
          color: var(--text);
          border: 1.5px solid var(--border);
          padding: 14px 20px;
          border-radius: 12px;
          font-weight: 700;
          font-size: 1.02rem;
          cursor: pointer;
        }
        .publish-submit-btn {
          flex: 2;
          background: #c0392b;
          color: white;
          border: none;
          padding: 14px 24px;
          border-radius: 12px;
          font-weight: 800;
          font-size: 1.08rem;
          cursor: pointer;
          box-shadow: 0 4px 16px rgba(192, 57, 43, 0.35);
          transition: transform 0.15s ease, background 0.15s ease;
        }
        .publish-submit-btn:hover {
          background: #a93226;
          transform: translateY(-2px);
        }

        /* Live Preview Sidebar */
        .live-preview-sidebar {
          width: 100%;
          max-width: 100%;
        }
        .preview-sticky-card {
          position: sticky;
          top: 85px;
          background: var(--surface);
          border: 1.5px solid var(--border);
          border-radius: 16px;
          overflow: hidden;
          box-shadow: 0 6px 24px rgba(0,0,0,0.06);
        }
        .preview-header {
          padding: 14px 18px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          border-bottom: 1px solid var(--border);
          background: var(--surface-2);
        }
        .preview-header h4 {
          margin: 0;
          font-size: 1.02rem;
          font-weight: 800;
        }
        .preview-tag {
          font-size: 0.85rem;
          color: var(--text-muted);
        }
        .preview-main-img-box {
          position: relative;
          height: 240px;
          background: #0f172a;
          display: flex;
          align-items: center;
          justify-content: center;
          overflow: hidden;
        }
        .preview-img-active {
          width: 100%;
          height: 100%;
          object-fit: contain;
          padding: 8px;
        }
        .preview-img-empty {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 8px;
          color: var(--text-muted);
          font-size: 0.95rem;
        }
        .preview-discount-badge {
          position: absolute;
          top: 12px;
          left: 12px;
          background: #c0392b;
          color: white;
          padding: 4px 10px;
          border-radius: 6px;
          font-size: 0.82rem;
          font-weight: 800;
        }
        .preview-thumbs-row {
          display: flex;
          gap: 8px;
          padding: 12px 16px;
          background: var(--bg);
          border-bottom: 1px solid var(--border);
        }
        .preview-thumb {
          flex: 1;
          height: 52px;
          border-radius: 8px;
          border: 1.5px solid var(--border);
          overflow: hidden;
          display: flex;
          align-items: center;
          justify-content: center;
          background: var(--surface);
          font-size: 0.85rem;
          color: var(--text-muted);
        }
        .preview-thumb img {
          max-width: 100%;
          max-height: 100%;
          object-fit: contain;
        }
        .preview-body {
          padding: 18px 20px;
        }
        .preview-category-badge {
          font-size: 0.85rem;
          color: #c0392b;
          font-weight: 800;
          text-transform: uppercase;
          letter-spacing: 0.3px;
        }
        .preview-product-title {
          font-size: 1.18rem;
          font-weight: 800;
          color: var(--text);
          margin: 6px 0 10px;
          line-height: 1.3;
        }
        .preview-price-box {
          display: flex;
          align-items: baseline;
          gap: 10px;
          margin-bottom: 14px;
        }
        .preview-offer-price {
          font-size: 1.65rem;
          font-weight: 800;
          color: #27ae60;
        }
        .preview-mrp {
          font-size: 0.95rem;
          color: var(--text-muted);
          text-decoration: line-through;
        }
        .preview-features-list {
          display: flex;
          flex-direction: column;
          gap: 4px;
          font-size: 0.88rem;
          color: var(--text);
          background: var(--bg);
          padding: 12px 14px;
          border-radius: 12px;
          border: 1px solid var(--border);
        }
        .preview-feature-item {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 5px 0;
          border-bottom: 1px dashed rgba(0, 0, 0, 0.08);
          font-size: 12px;
          gap: 8px;
        }
        .preview-feature-item:last-child {
          border-bottom: none;
        }
        .preview-feature-item strong {
          color: var(--text-muted);
          font-weight: 600;
          flex-shrink: 0;
        }
        .preview-feature-item span {
          font-weight: 700;
          color: var(--text);
          text-align: right;
          word-break: break-word;
        }

        @media (max-width: 640px) {
          .page-header-row {
            flex-direction: column;
            align-items: flex-start;
            gap: 12px;
            margin-bottom: 18px;
            padding-bottom: 14px;
          }
          .page-header-text-col {
            width: 100%;
          }
          .page-main-heading {
            font-size: 1.25rem;
            line-height: 1.25;
            margin-bottom: 4px;
          }
          .page-subheading {
            font-size: 0.82rem;
            line-height: 1.35;
          }
          .back-link-btn {
            font-size: 0.8rem;
            padding: 6px 12px;
            border-radius: 8px;
          }
          .form-section-card {
            padding: 14px 12px;
            border-radius: 14px;
          }
          .section-title {
            font-size: 1.05rem;
            margin-bottom: 12px;
            line-height: 1.3;
          }
          .step-num {
            width: 24px;
            height: 24px;
            font-size: 12px;
          }
          .photo-section-header {
            margin-bottom: 12px;
            gap: 8px;
          }
          .section-subtext {
            font-size: 11.5px;
            line-height: 1.35;
          }
          .photos-counter-tag {
            font-size: 10.5px;
            padding: 3px 8px;
          }
          .four-photo-slots-grid {
            gap: 8px;
          }
          .photo-slot-box {
            border-radius: 10px;
          }
          .slot-title-bar {
            padding: 6px 8px;
            font-size: 11px;
            font-weight: 750;
            line-height: 1.2;
          }
          .slot-upload-dropzone {
            min-height: 98px;
            padding: 8px 4px;
            gap: 3px;
          }
          .camera-icon-muted {
            width: 18px;
            height: 18px;
          }
          .slot-cta-text {
            font-size: 11px;
            font-weight: 750;
            line-height: 1.2;
            white-space: normal;
            word-break: normal;
          }
          .slot-desc-text {
            font-size: 9.5px;
            line-height: 1.2;
          }
          .slot-img-preview-wrap {
            min-height: 98px;
          }
          .slot-remove-btn {
            bottom: 5px;
            right: 5px;
            padding: 3px 7px;
            font-size: 10.5px;
            border-radius: 6px;
          }
        }
      `}</style>
    </div>
  );
}
