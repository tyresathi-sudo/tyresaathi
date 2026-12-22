import React, { createContext, useContext, useState, useEffect } from "react";
import { auth, db } from "../firebase";
import { 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword, 
  signOut, 
  onAuthStateChanged, 
  sendPasswordResetEmail,
  confirmPasswordReset,
  verifyPasswordResetCode,
  updateProfile,
  deleteUser
} from "firebase/auth";
import { doc, getDoc, setDoc, deleteDoc, serverTimestamp } from "firebase/firestore";
import { resolveShopCoordinates } from "../utils/geoService";
import { SAMPLE_SHOPS } from "../config/tyreCatalog";

export const ROLES = {
  CUSTOMER: "customer",
  SHOP_OWNER: "shop_owner",
  ADMIN: "admin",
  USER: "customer",
  VENDOR: "shop_owner"
};

// Staff & admin authorization is verified from Firebase Auth / Firestore user role (never localStorage)
export function getActiveStaffMember() {
  return null;
}

const AuthContext = createContext();

export function AuthProvider({ children }) {
  const [currentUser, setCurrentUser] = useState(auth.currentUser);
  const [userData, setUserData] = useState(null);
  const [role, setRole] = useState(ROLES.CUSTOMER);
  const [loading, setLoading] = useState(true);

  // Login (Strict Firebase Auth only - no hardcoded PIN/localStorage fallbacks)
  async function login(email, password) {
    const cleanEmail = email.trim().toLowerCase();
    const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
    const basicUser = {
      uid: cred.user.uid,
      email: cred.user.email,
      name: cred.user.displayName || cred.user.email?.split("@")[0] || "User",
      role: cred.user.email?.toLowerCase() === "tyresathi@gmail.com" ? ROLES.ADMIN : ROLES.CUSTOMER,
      photoURL: cred.user.photoURL || "",
      phone: "",
      shopName: "",
    };
    setCurrentUser(cred.user);
    setUserData(basicUser);
    return cred;
  }

  // Register with full profile creation
  async function register({ name, phone, email, password, role = ROLES.CUSTOMER, shopName = "", city = "", address = "", lat = null, lng = null }) {
    const cleanEmail = (email || "").trim().toLowerCase();
    const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
    if (name) {
      try {
        await updateProfile(cred.user, { displayName: name });
      } catch (e) {
        console.warn("Could not update displayName", e);
      }
    }

    // Auto-resolve live GPS coordinates if not passed
    let finalLat = (lat !== null && lat !== undefined && lat !== "" && !isNaN(Number(lat))) ? Number(lat) : null;
    let finalLng = (lng !== null && lng !== undefined && lng !== "" && !isNaN(Number(lng))) ? Number(lng) : null;
    if (!finalLat || !finalLng) {
      const resolved = resolveShopCoordinates({ city, address, shopName, name });
      if (resolved && resolved.lat && resolved.lng) {
        finalLat = resolved.lat;
        finalLng = resolved.lng;
      }
    }

    const safeRole = role === ROLES.SHOP_OWNER || role === ROLES.VENDOR ? ROLES.SHOP_OWNER : ROLES.CUSTOMER;
    const userDocData = {
      uid: cred.user.uid,
      name: name || "",
      phone: phone || "",
      email: cleanEmail,
      role: safeRole,
      shopName: shopName || "",
      shopApproved: false,
      subscriptionPlan: "free_lifetime",
      subscriptionStatus: "free",
      photoURL: "",
      address: address || "",
      city: city || "",
      lat: finalLat,
      lng: finalLng,
      hasRealGps: Boolean(finalLat && finalLng),
      openingHours: "09:00 AM - 09:00 PM",
      createdAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, "users", cred.user.uid), userDocData);
    } catch (err) {
      console.error("Firestore user creation warning:", err);
    }
    setUserData(userDocData);
    setRole(userDocData.role);
    try {
      localStorage.setItem("tyresaathi_user_cache", JSON.stringify(userDocData));
    } catch {}
    return cred;
  }

  // Update Profile Data & Sync Context
  async function updateUserProfile(updates) {
    if (!currentUser) return;
    const uid = currentUser.uid;

    // 🔒 Security: Permanent Role & Privilege Lock - protected fields cannot be mutated by client
    const safeUpdates = { ...updates };
    delete safeUpdates.role;
    delete safeUpdates.shopApproved;
    delete safeUpdates.isVerified;
    delete safeUpdates.subscriptionPlan;
    delete safeUpdates.subscriptionStatus;
    delete safeUpdates.subscriptionExpiresAt;
    delete safeUpdates.subscriptionAmount;
    delete safeUpdates.subscriptionBilling;

    let finalLat = safeUpdates.lat !== undefined ? safeUpdates.lat : userData?.lat;
    let finalLng = safeUpdates.lng !== undefined ? safeUpdates.lng : userData?.lng;
    if (!finalLat || !finalLng) {
      const resolved = resolveShopCoordinates({
        city: safeUpdates.city || userData?.city,
        address: safeUpdates.address || userData?.address,
        shopName: safeUpdates.shopName || userData?.shopName,
        name: safeUpdates.name || userData?.name
      });
      if (resolved && resolved.lat && resolved.lng) {
        finalLat = resolved.lat;
        finalLng = resolved.lng;
      }
    }

    const merged = {
      ...(userData || {}),
      ...safeUpdates,
      role: userData?.role || ROLES.CUSTOMER, // Guaranteed immutable
      lat: finalLat !== undefined ? finalLat : null,
      lng: finalLng !== undefined ? finalLng : null,
      hasRealGps: Boolean(finalLat && finalLng),
      uid,
      email: safeUpdates.email || userData?.email || currentUser.email,
      updatedAt: serverTimestamp(),
    };

    const authPhotoUrl =
      updates.photoURL && !String(updates.photoURL).startsWith("data:") && String(updates.photoURL).length < 1800
        ? updates.photoURL
        : undefined;

    if (updates.name || authPhotoUrl) {
      try {
        const authUpdates = {
          displayName: updates.name || currentUser.displayName,
        };
        if (authPhotoUrl) {
          authUpdates.photoURL = authPhotoUrl;
        }
        await updateProfile(currentUser, authUpdates);
      } catch (e) {
        console.warn("Could not update auth profile:", e);
      }
    }

    try {
      await setDoc(doc(db, "users", uid), merged, { merge: true });
    } catch (err) {
      console.warn("Firestore user update warning:", err);
    }

    setUserData(merged);
    try {
      localStorage.setItem("tyresaathi_user_cache", JSON.stringify(merged));
    } catch {}
    setRole(merged.role);
    return merged;
  }

  // Basic Signup alias
  function signup(email, password) {
    return createUserWithEmailAndPassword(auth, (email || "").trim().toLowerCase(), password);
  }

  // Phone OTP Login disabled until real Firebase Phone Auth is enabled
  async function loginWithPhone() {
    throw new Error("Mobile OTP login temporarily disabled for security upgrade. Please use Email & Password.");
  }

  // Logout
  function logout() {
    setUserData(null);
    setRole(ROLES.CUSTOMER);
    setCurrentUser(null);
    try {
      localStorage.removeItem("tyresaathi_user_cache");
    } catch {}
    return signOut(auth);
  }

  // Reset Password
  function resetPassword(email) {
    const cleanEmail = (email || "").trim().toLowerCase();
    return sendPasswordResetEmail(auth, cleanEmail);
  }

  // Confirm In-App Password Reset with Action Code
  function confirmReset(oobCode, newPassword) {
    return confirmPasswordReset(auth, oobCode, newPassword);
  }

  // Verify Reset Code
  function verifyResetCode(oobCode) {
    return verifyPasswordResetCode(auth, oobCode);
  }

  // Delete User Account and archive complete audit trail history (Google Play compliant + Admin Audit Trail)
  async function deleteAccount(reason = "Account deleted by user via Settings") {
    if (!currentUser) return;
    const uid = currentUser.uid;
    const isShop = userData?.role === "vendor" || userData?.role === "shop_owner" || Boolean(userData?.shopName);

    // Create comprehensive deleted account history snapshot
    const deletedRecord = {
      uid,
      accountType: isShop ? "shop" : "customer",
      role: userData?.role || (isShop ? "vendor" : "customer"),
      name: userData?.name || currentUser.displayName || "Unknown",
      shopName: userData?.shopName || (isShop ? userData?.name : "") || "—",
      phone: userData?.phone || userData?.phoneNumber || currentUser.phoneNumber || "—",
      email: userData?.email || currentUser.email || "—",
      city: userData?.city || userData?.location || "—",
      address: userData?.address || "—",
      state: userData?.state || "—",
      pincode: userData?.pincode || "—",
      subscriptionPlan: userData?.subscriptionPlan || "free",
      joinedAt: userData?.createdAt || "—",
      deletedAt: new Date().toISOString(),
      deletedBy: "self",
      deletedByRole: isShop ? "Shop Owner" : "Customer",
      deletionReason: reason,
      profileSnapshot: userData || {}
    };

    try {
      // 1. Archive to deleted_accounts collection in Firestore
      await setDoc(doc(db, "deleted_accounts", uid), deletedRecord, { merge: true });
    } catch (archiveErr) {
      console.warn("Could not archive to deleted_accounts Firestore:", archiveErr);
    }

    // Also persist to local backup
    try {
      const local = localStorage.getItem("tyresaathi_deleted_accounts");
      const existing = local ? JSON.parse(local) : [];
      const updated = [deletedRecord, ...existing.filter((a) => a.uid !== uid)];
      localStorage.setItem("tyresaathi_deleted_accounts", JSON.stringify(updated));
      window.dispatchEvent(new CustomEvent("tyresaathi_account_deleted", { detail: deletedRecord }));
    } catch (e) {}

    try {
      // 2. Delete Firestore active user document
      await deleteDoc(doc(db, "users", uid));
    } catch (err) {
      console.warn("Could not delete user firestore record:", err);
    }

    // 3. Delete Firebase Auth Account
    await deleteUser(currentUser);
    setUserData(null);
    setRole(ROLES.CUSTOMER);
    setCurrentUser(null);
    try {
      localStorage.removeItem("tyresaathi_user_cache");
    } catch {}
  }

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setCurrentUser(user);
      if (user) {
        try {
          const userDoc = await getDoc(doc(db, "users", user.uid));
          if (userDoc.exists()) {
            const data = userDoc.data();
            setUserData(data);
            setRole(data.role || (user.email?.toLowerCase() === "tyresathi@gmail.com" ? ROLES.ADMIN : ROLES.CUSTOMER));
            try {
              localStorage.setItem("tyresaathi_user_cache", JSON.stringify(data));
            } catch {}
          } else {
            const fallbackData = {
              uid: user.uid,
              email: user.email,
              name: user.displayName || user.email?.split("@")[0] || "User",
              role: user.email?.toLowerCase() === "tyresathi@gmail.com" ? ROLES.ADMIN : ROLES.CUSTOMER,
              photoURL: user.photoURL || "",
              phone: "",
              shopName: "",
            };
            setUserData(fallbackData);
            setRole(fallbackData.role);
            try {
              localStorage.setItem("tyresaathi_user_cache", JSON.stringify(fallbackData));
            } catch {}
          }
        } catch (err) {
          console.warn("Firestore user fetch warning:", err);
        }
      } else {
        setUserData(null);
        setRole(ROLES.CUSTOMER);
        try {
          localStorage.removeItem("tyresaathi_user_cache");
        } catch {}
      }
      setLoading(false);
    });

    return unsubscribe;
  }, []);

  const value = {
    user: currentUser,
    currentUser,
    profile: userData,
    userData,
    role,
    loading,
    login,
    loginWithPhone,
    register,
    signup,
    resetPassword,
    confirmReset,
    verifyResetCode,
    updateUserProfile,
    logout,
    deleteAccount,
    isAdmin:
      currentUser?.email?.toLowerCase() === "tyresathi@gmail.com" ||
      role === "admin" ||
      role === ROLES.ADMIN,
    isStaff: false,
    staffProfile: null,
    isVendor: 
      role === "vendor" || 
      role === "shop_owner" || 
      role === ROLES.SHOP_OWNER || 
      role === ROLES.VENDOR ||
      currentUser?.email?.toLowerCase() === "tyresathi@gmail.com",
    isShopOwner: 
      role === "shop_owner" || 
      role === ROLES.SHOP_OWNER ||
      currentUser?.email?.toLowerCase() === "tyresathi@gmail.com",
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
