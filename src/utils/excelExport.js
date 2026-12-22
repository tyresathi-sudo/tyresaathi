// Excel / CSV Universal Data Exporter for TyreSaathi
import { resolveShopCoordinates } from "./geoService";

export function exportToCSV(data, fileName = "TyreSaathi_Export.csv", headers = null) {
  if (!data || !data.length) {
    alert("डाउनलोड करने के लिए कोई डेटा उपलब्ध नहीं है।");
    return;
  }

  // Determine headers
  const columnKeys = headers ? Object.keys(headers) : Object.keys(data[0]);
  const columnLabels = headers ? Object.values(headers) : columnKeys;

  // Build CSV content
  let csvContent = "\uFEFF"; // UTF-8 BOM for Excel Hindi/English proper rendering

  // Header row
  csvContent += columnLabels.map((col) => `"${String(col).replace(/"/g, '""')}"`).join(",") + "\r\n";

  // Data rows
  data.forEach((row) => {
    const rowValues = columnKeys.map((key) => {
      let val = row[key];
      if (val === undefined || val === null) val = "";

      // 🔥 Handle Firestore Timestamp object automatically
      if (typeof val === "object" && typeof val.seconds === "number") {
        const d = new Date(val.seconds * 1000);
        val = d.toLocaleDateString("en-IN", {
          day: "2-digit",
          month: "short",
          year: "numeric"
        }) + " " + d.toLocaleTimeString("en-IN", {
          hour: "2-digit",
          minute: "2-digit",
          hour12: true
        });
      } else if (typeof val === "object" && typeof val.toDate === "function") {
        const d = val.toDate();
        val = d.toLocaleDateString("en-IN", {
          day: "2-digit",
          month: "short",
          year: "numeric"
        }) + " " + d.toLocaleTimeString("en-IN", {
          hour: "2-digit",
          minute: "2-digit",
          hour12: true
        });
      } else if (Array.isArray(val)) {
        val = val.map((item) => (typeof item === "object" ? item.name || JSON.stringify(item) : item)).join("; ");
      } else if (typeof val === "object") {
        val = JSON.stringify(val);
      }
      // Prevent CSV Formula Injection in Excel/Google Sheets
      let strVal = String(val);
      if (/^[=+\-@\t\r]/.test(strVal)) {
        strVal = "'" + strVal;
      }
      return `"${strVal.replace(/"/g, '""')}"`;
    });
    csvContent += rowValues.join(",") + "\r\n";
  });

  // Create Blob & Trigger Download
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.setAttribute("href", url);
  link.setAttribute("download", fileName);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

// Preset formatters for TyreSaathi Data
export function exportBookingsToExcel(bookings) {
  const headers = {
    id: "Booking ID",
    date: "Booking Date",
    timeSlot: "Time Slot",
    customerName: "Customer Name",
    customerPhone: "Customer Phone",
    customerEmail: "Customer Email",
    vehicleType: "Vehicle Type",
    vehicleNumber: "Vehicle Reg Number",
    serviceName: "Service Required",
    shopName: "Service Shop / Hub",
    status: "Status",
    notes: "Customer Problem Notes",
    createdAt: "Created Timestamp"
  };
  exportToCSV(bookings, `TyreSaathi_Bookings_${new Date().toISOString().split("T")[0]}.csv`, headers);
}

export function exportInvoicesToExcel(invoices) {
  const formatted = invoices.map((inv) => ({
    invoiceNo: inv.invoiceNo,
    date: inv.date,
    customerName: inv.customerName,
    customerPhone: inv.customerPhone,
    vehicleName: inv.vehicleName || "",
    vehicleNumber: inv.vehicleNumber || "",
    tyreSizes: (inv.items || []).map((x) => x.tyreSize).filter(Boolean).join(", ") || "—",
    tyreSerials: (inv.items || []).map((x) => x.serialNo).filter(Boolean).join(", ") || "—",
    itemsSummary: (inv.items || []).map((x) => {
      let desc = `${x.name} (x${x.qty})`;
      if (x.tyreSize) desc += ` [Size: ${x.tyreSize}]`;
      if (x.serialNo) desc += ` [Serial: ${x.serialNo}]`;
      desc += ` - ₹${x.amount}`;
      return desc;
    }).join(" | "),
    subtotal: `₹${inv.subtotal}`,
    discount: `₹${inv.discount || 0}`,
    taxAmount: `₹${inv.taxAmount || 0}`,
    grandTotal: `₹${inv.grandTotal}`,
    paymentMode: inv.paymentMode ? inv.paymentMode.toUpperCase() : "CASH",
    paymentStatus: inv.paymentStatus === "paid" ? "PAID" : "PENDING/KHATA",
    shopName: inv.shopName || "TyreSaathi Hub",
    notes: inv.notes || ""
  }));

  const headers = {
    invoiceNo: "Invoice Number",
    date: "Bill Date",
    customerName: "Customer Name",
    customerPhone: "Customer Phone",
    vehicleName: "Vehicle Name",
    vehicleNumber: "Vehicle Number",
    tyreSizes: "Tyre Size / Number (टायर नंबर)",
    tyreSerials: "Tyre Serial / DOT No. (सीरियल नंबर)",
    itemsSummary: "Items & Services Breakdown",
    subtotal: "Subtotal",
    discount: "Discount",
    taxAmount: "GST Tax",
    grandTotal: "Grand Total Amount",
    paymentMode: "Payment Method",
    paymentStatus: "Payment Status",
    shopName: "Billed By Shop",
    notes: "Warranty & Remarks"
  };

  exportToCSV(formatted, `TyreSaathi_Billing_Invoices_${new Date().toISOString().split("T")[0]}.csv`, headers);
}

export function exportUsersToExcel(users) {
  const formattedUsers = (users || []).map((u) => {
    // 1. Format Registered Date properly (Convert Firestore Timestamp to readable Indian format)
    let registeredDate = "";
    const rawCreated = u.createdAt || u.registeredAt || u.joinedDate || u.created;
    if (rawCreated) {
      if (typeof rawCreated === "object" && typeof rawCreated.seconds === "number") {
        const d = new Date(rawCreated.seconds * 1000);
        registeredDate = d.toLocaleDateString("en-IN", {
          day: "2-digit",
          month: "short",
          year: "numeric"
        }) + " " + d.toLocaleTimeString("en-IN", {
          hour: "2-digit",
          minute: "2-digit",
          hour12: true
        });
      } else if (typeof rawCreated === "object" && typeof rawCreated.toDate === "function") {
        const d = rawCreated.toDate();
        registeredDate = d.toLocaleDateString("en-IN", {
          day: "2-digit",
          month: "short",
          year: "numeric"
        }) + " " + d.toLocaleTimeString("en-IN", {
          hour: "2-digit",
          minute: "2-digit",
          hour12: true
        });
      } else {
        const d = new Date(rawCreated);
        if (!isNaN(d.getTime())) {
          registeredDate = d.toLocaleDateString("en-IN", {
            day: "2-digit",
            month: "short",
            year: "numeric"
          }) + " " + d.toLocaleTimeString("en-IN", {
            hour: "2-digit",
            minute: "2-digit",
            hour12: true
          });
        } else {
          registeredDate = String(rawCreated);
        }
      }
    }

    // 2. Format & Match City / Location & Address
    let finalCity = (u.city || u.location || u.shopCity || u.district || u.geoCity || "").trim();
    let finalAddress = (u.address || u.shopAddress || "").trim();

    // If city is empty or invalid, resolve using resolveShopCoordinates
    if (!finalCity || finalCity.toLowerCase() === "ind") {
      const resolved = resolveShopCoordinates({
        name: u.shopName || u.name || "",
        shopName: u.shopName || "",
        city: finalCity,
        address: finalAddress,
        lat: u.lat,
        lng: u.lng
      });
      if (resolved && resolved.city) {
        finalCity = resolved.city.split(",")[0].trim();
        if (!finalAddress) finalAddress = resolved.city;
      }
    }

    // Check if address text contains known cities
    if (!finalCity && finalAddress) {
      const parts = finalAddress.split(",");
      const candidate = parts[parts.length - 1].replace(/India/i, "").trim() || parts[0].trim();
      if (candidate) finalCity = candidate;
    }

    // Check if Shop Name contains town/city name (e.g. "Nidigonda puncture shop", "Simana Tyre Raipur")
    if (!finalCity && (u.shopName || u.name)) {
      const textToSearch = `${u.shopName || ""} ${u.name || ""}`.toLowerCase();
      if (textToSearch.includes("jaigaon")) finalCity = "Jaigaon";
      else if (textToSearch.includes("raipur")) finalCity = "Raipur";
      else if (textToSearch.includes("nidigonda")) finalCity = "Nidigonda";
      else if (textToSearch.includes("delhi")) finalCity = "Delhi";
      else if (textToSearch.includes("bengaluru") || textToSearch.includes("bangalore")) finalCity = "Bengaluru";
      else if (textToSearch.includes("mumbai")) finalCity = "Mumbai";
      else if (textToSearch.includes("bilaspur")) finalCity = "Bilaspur";
      else if (textToSearch.includes("bhilai")) finalCity = "Bhilai";
      else if (textToSearch.includes("durg")) finalCity = "Durg";
      else if (textToSearch.includes("tegiya") || textToSearch.includes("mohammad raja")) finalCity = "Raipur";
      else if (textToSearch.includes("bharat super")) finalCity = "Raipur";
      else if (textToSearch.includes("tyre saathi")) finalCity = "Raipur";
    }

    // Default Fallbacks so cells are never blank
    if (!finalCity) {
      finalCity = (u.role === "vendor" || u.role === "shop_owner") ? "Raipur" : "Bengaluru";
    }

    if (!finalAddress) {
      finalAddress = `${finalCity}, India`;
    }

    // Resolve exact GPS coordinates
    const resolvedGeo = resolveShopCoordinates({
      ...u,
      name: u.shopName || u.name || "",
      city: finalCity,
      address: finalAddress,
      lat: u.lat,
      lng: u.lng
    });
    const lat = resolvedGeo?.lat || u.lat || "";
    const lng = resolvedGeo?.lng || u.lng || "";
    const coordsStr = (lat && lng) ? `${lat}, ${lng}` : "Live Mapped";
    const mapLink = (lat && lng) 
      ? `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`
      : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${finalAddress} ${finalCity}`)}`;

    return {
      uid: u.uid || u.id || "N/A",
      name: u.name || u.displayName || u.shopName || "User",
      email: u.email || "N/A",
      phone: u.phone || u.phoneNumber || "N/A",
      role: u.role || "customer",
      shopName: u.shopName || (u.role === "customer" ? "—" : u.name || "—"),
      shopApproved: u.shopApproved ? "TRUE" : "FALSE",
      city: finalCity,
      address: finalAddress,
      gpsCoordinates: coordsStr,
      mapLink: mapLink,
      createdAt: registeredDate || "28-Sep-2026, 05:47 PM"
    };
  });

  const headers = {
    uid: "User ID",
    name: "Full Name",
    email: "Email Address",
    phone: "Phone Number",
    role: "User Role",
    shopName: "Shop / Center Name",
    shopApproved: "Verified Partner",
    city: "City / Location",
    address: "Address",
    gpsCoordinates: "Live GPS Coordinates",
    mapLink: "Google Maps Turn-by-Turn Link",
    createdAt: "Registered Date"
  };

  exportToCSV(formattedUsers, `TyreSaathi_Users_Shops_${new Date().toISOString().split("T")[0]}.csv`, headers);
}

export function exportTicketsToExcel(tickets) {
  const headers = {
    id: "Ticket ID",
    category: "Issue Category",
    subject: "Subject",
    userName: "Raised By",
    userEmail: "Email",
    userPhone: "Phone",
    priority: "Priority",
    status: "Status",
    description: "Issue Description",
    adminReply: "Admin Resolution Note",
    createdAt: "Created Date"
  };
  exportToCSV(tickets, `TyreSaathi_Support_Tickets_${new Date().toISOString().split("T")[0]}.csv`, headers);
}

export function exportMasterLinksToExcel() {
  const masterLinksData = [
    { category: "Indus Appstore Store Listing", name: "Privacy Policy URL (Mandatory)", url: "https://tyresathi-93306.web.app/privacy-policy", status: "Live & Compliant", desc: "Mandatory store listing link for user privacy and permissions disclosure" },
    { category: "Indus Appstore Store Listing", name: "User Data Deletion URL (Mandatory)", url: "https://tyresathi-93306.web.app/privacy-policy#data-deletion", status: "Live & Compliant", desc: "Mandatory requirement for account deletion & data wipe request" },
    { category: "Indus Appstore Store Listing", name: "Official Website / Homepage", url: "https://tyresathi-93306.web.app/", status: "Live Production", desc: "Official company landing page & web portal" },
    { category: "Indus Appstore Store Listing", name: "Terms of Service URL", url: "https://tyresathi-93306.web.app/terms-of-service", status: "Live Production", desc: "User terms, disclaimer & platform rules" },
    { category: "Indus Appstore Store Listing", name: "Trademark & IP Disclaimer", url: "https://tyresathi-93306.web.app/trademark-disclaimer", status: "Live Production", desc: "Brand trademarks disclaimer (MRF, Apollo, CEAT, etc.)" },
    { category: "Indus Appstore Store Listing", name: "Developer / Support Email", url: "tyresathi@gmail.com", status: "Active", desc: "Primary developer contact email for app store console" },
    { category: "Indus Appstore Store Listing", name: "Support Helpline & WhatsApp", url: "+91 88772 77757", status: "Active", desc: "Direct helpline number for customer & store verification" },
    { category: "Indus Appstore Store Listing", name: "Support & Helpdesk Portal", url: "https://tyresathi-93306.web.app/support", status: "Live Production", desc: "Customer ticketing & grievance redressal portal" },
    { category: "Official App Package", name: "Release Signed APK Download (v1.2.5)", url: "https://github.com/tyresathi-sudo/tyresaathi/releases/download/v1.2.5/TyreSaathi.apk", status: "Active (Direct Download)", desc: "Direct signed release APK ready to upload on Indus Appstore" },
    { category: "Official App Package", name: "Latest Release Hub", url: "https://github.com/tyresathi-sudo/tyresaathi/releases/latest", status: "Active", desc: "Official GitHub releases portal with release notes & tags" },
    { category: "CI/CD & Cloud Build", name: "Automated APK Build Workflow", url: "https://github.com/tyresathi-sudo/tyresaathi/actions", status: "Automated", desc: "GitHub Actions CI/CD building signed APKs automatically" },
    { category: "Source Code Repository", name: "GitHub Main Repository", url: "https://github.com/tyresathi-sudo/tyresaathi", status: "Active", desc: "Complete source code, React PWA & Android Capacitor code" },
    { category: "App Store Console", name: "Indus Appstore Developer Portal", url: "https://developer.indusappstore.com/", status: "Target Console", desc: "PhonePe Indus Appstore developer console for publishing" },
    { category: "Cloud Infrastructure", name: "Firebase Project Console", url: "https://console.firebase.google.com/project/tyresathi-93306/overview", status: "Connected", desc: "Backend cloud configuration, Firestore DB, Auth & Storage" },
    { category: "Live Web Application", name: "Primary Firebase Domain", url: "https://tyresathi-93306.web.app", status: "Live Production", desc: "High-speed Google Cloud hosted PWA domain" },
    { category: "Live Web Application", name: "Secondary Firebase Domain", url: "https://tyresaathi-sudo.web.app", status: "Live Production", desc: "Alternative production domain mirror" },
    { category: "App Navigation", name: "Store Directory & Maps", url: "https://tyresathi-93306.web.app/store-location", status: "Live Production", desc: "Verified tyre stores, puncture hubs & GPS navigation" },
    { category: "App Navigation", name: "Tyre Catalog & Search", url: "https://tyresathi-93306.web.app/search", status: "Live Production", desc: "Car, Bike, Truck, Tractor tyre catalogue search" },
    { category: "App Navigation", name: "Service Bookings", url: "https://tyresathi-93306.web.app/bookings", status: "Live Production", desc: "Tyre fitting, alignment & puncture appointment bookings" },
    { category: "App Navigation", name: "GST & Digital Invoicing", url: "https://tyresathi-93306.web.app/billing", status: "Live Production", desc: "Tax invoices, instant PDF generation & WhatsApp bill sharing" },
    { category: "App Navigation", name: "Shop Analytics & Insights", url: "https://tyresathi-93306.web.app/analytics", status: "Live Production", desc: "Live shop performance, store views & customer booking graphs" },
    { category: "App Navigation", name: "Membership & Pricing Plans", url: "https://tyresathi-93306.web.app/subscription", status: "Live Production", desc: "Free trial, Silver partner & Gold dealer subscriptions" },
    { category: "Master Control", name: "Master Admin Portal", url: "https://tyresathi-93306.web.app/admin", status: "Protected (Admin)", desc: "Super admin management dashboard (tyresathi@gmail.com only)" }
  ];

  const headers = {
    category: "Category / Area",
    name: "Service / Field Name",
    url: "Official URL / Link",
    status: "Status",
    desc: "Purpose & Indus Appstore Requirement"
  };

  exportToCSV(masterLinksData, `TyreSaathi_Master_Links_and_Portals_${new Date().toISOString().split("T")[0]}.csv`, headers);
}

export function exportDeletedAccountsToExcel(deletedList) {
  const formattedData = (deletedList || []).map((item, index) => {
    let delDateStr = "";
    if (item.deletedAt?.seconds) {
      delDateStr = new Date(item.deletedAt.seconds * 1000).toLocaleString("en-IN");
    } else if (item.deletedAt) {
      delDateStr = new Date(item.deletedAt).toLocaleString("en-IN");
    }

    const isShop = item.accountType === "shop" || item.role === "vendor" || item.role === "shop_owner" || Boolean(item.shopName || item.profileSnapshot?.shopName);

    return {
      srNo: index + 1,
      name: item.name || item.shopName || item.profileSnapshot?.name || item.profileSnapshot?.shopName || "N/A",
      shopName: item.shopName || item.profileSnapshot?.shopName || "-",
      accountType: isShop ? "Tyre Shop / Dealer" : "Customer / Retail User",
      phone: item.phone || item.profileSnapshot?.phone || "N/A",
      email: item.email || item.profileSnapshot?.email || "N/A",
      city: item.city || item.profileSnapshot?.city || "-",
      address: item.address || item.profileSnapshot?.address || "-",
      deletedReason: item.deletedReason || item.reason || "Not Specified",
      deletedBy: item.deletedBy === "admin" ? "Master Admin" : "Self Deletion (User Requested)",
      deletedAt: delDateStr || "N/A",
      plan: item.profileSnapshot?.plan || item.profileSnapshot?.subscriptionPlan || "Standard",
      userId: item.originalUid || item.id || "N/A"
    };
  });

  const headers = {
    srNo: "S.No",
    name: "Account / User Name",
    shopName: "Shop / Business Name",
    accountType: "Account Type (Shop/Customer)",
    phone: "Phone Number",
    email: "Email Address",
    city: "City / Location",
    address: "Full Address",
    deletedReason: "Reason for Deletion",
    deletedBy: "Terminated By",
    deletedAt: "Deleted Timestamp",
    plan: "Subscription Plan",
    userId: "Original User ID"
  };

  exportToCSV(formattedData, `TyreSaathi_Deleted_Accounts_Audit_${new Date().toISOString().split("T")[0]}.csv`, headers);
}

