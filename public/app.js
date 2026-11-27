const APP_CATALOG = {
  "com.google.android.gms": { name: "Google Play Services (FCM)", tier: 1 },
  "com.whatsapp": { name: "WhatsApp", tier: 1 },
  "com.facebook.orca": { name: "Messenger", tier: 1 },
  "org.telegram.messenger": { name: "Telegram", tier: 1 },
  "com.discord": { name: "Discord", tier: 1 },
  "com.truecaller": { name: "Truecaller", tier: 1 },
  "com.google.android.gm": { name: "Gmail", tier: 1 },
  "com.android.email": { name: "Email", tier: 1 },
  "com.egyptianbanks.instapay": { name: "InstaPay", tier: 1 },
  "io.telda.app": { name: "Telda", tier: 1 },
  "com.redotpay": { name: "RedotPay", tier: 1 },
  "com.jeton.app": { name: "Jeton", tier: 1 },
  "com.axismarkets.thndr": { name: "Thndr", tier: 1 },
  "com.google.android.apps.authenticator2": { name: "Google Authenticator", tier: 1 },
  "com.talabat": { name: "Talabat", tier: 1 },
  "sinet.startup.inDriver": { name: "inDrive", tier: 1 },
  "com.ionicframework.vezeetapatientsmobile694843": { name: "Vezeeta", tier: 1 },
  "com.arabiait.belal": { name: "Belal (Prayer Times)", tier: 1 },
  "org.thoughtcrime.securesms": { name: "Signal", tier: 1 },
  "com.viber.voip": { name: "Viber", tier: 1 },
  "com.microsoft.office.outlook": { name: "Outlook", tier: 1 },
  "com.Slack": { name: "Slack", tier: 1 },
  "com.microsoft.teams": { name: "Microsoft Teams", tier: 1 },

  "com.facebook.katana": { name: "Facebook", tier: 2 },
  "com.instagram.android": { name: "Instagram", tier: 2 },
  "com.twitter.android": { name: "X (Twitter)", tier: 2 },
  "com.reddit.frontpage": { name: "Reddit", tier: 2 },
  "com.zhiliaoapp.musically": { name: "TikTok", tier: 2 },
  "com.snapchat.android": { name: "Snapchat", tier: 2 },
  "com.google.android.calendar": { name: "Google Calendar", tier: 2 },
  "com.google.android.youtube": { name: "YouTube", tier: 2 },
  "com.google.android.apps.youtube.creator": { name: "YouTube Studio", tier: 2 },
  "com.olxmena.horizontal": { name: "Dubizzle / OLX", tier: 2 },
  "com.opensooq.OpenSooq": { name: "OpenSooq", tier: 2 },
  "com.haraj.app": { name: "Haraj", tier: 2 },
  "com.ucare.we": { name: "My WE", tier: 2 },
  "com.ntra.citizen": { name: "MyNTRA", tier: 2 },
  "gov.mcit.Egypass": { name: "EgyPass", tier: 2 },
  "com.emeint.android.myservices": { name: "MyServices", tier: 2 },
  "com.linkedin.android": { name: "LinkedIn", tier: 2 },
};

const state = {
  adbInstalled: false,
  activeSerial: null,
  packages: [],
  whitelist: new Set(),
  selected: new Set(),
  filter: "all",
  collapsedTiers: new Set(),
};

const els = {
  step1: document.getElementById("step1"),
  step2: document.getElementById("step2"),
  step3: document.getElementById("step3"),
  filterPills: document.getElementById("filterPills"),
  liveBadge: document.getElementById("liveBadge"),
  osBadge: document.getElementById("osBadge"),
  refreshAllBtn: document.getElementById("refreshAllBtn"),
  adbBadge: document.getElementById("adbBadge"),
  adbDesc: document.getElementById("adbDesc"),
  adbProgressBox: document.getElementById("adbProgressBox"),
  adbProgressStage: document.getElementById("adbProgressStage"),
  adbProgressSize: document.getElementById("adbProgressSize"),
  adbProgressFill: document.getElementById("adbProgressFill"),
  installAdbBtn: document.getElementById("installAdbBtn"),
  deviceBadge: document.getElementById("deviceBadge"),
  deviceDesc: document.getElementById("deviceDesc"),
  loadAppsBtn: document.getElementById("loadAppsBtn"),
  appsToolbar: document.getElementById("appsToolbar"),
  searchInput: document.getElementById("searchInput"),
  selectRecommendedBtn: document.getElementById("selectRecommendedBtn"),
  selectAllBtn: document.getElementById("selectAllBtn"),
  clearAllBtn: document.getElementById("clearAllBtn"),
  appsStats: document.getElementById("appsStats"),
  appsContainer: document.getElementById("appsContainer"),
  applyBar: document.getElementById("applyBar"),
  batteryCheck: document.getElementById("batteryCheck"),
  applyBtn: document.getElementById("applyBtn"),
  resultBanner: document.getElementById("resultBanner"),
  createBackupBtn: document.getElementById("createBackupBtn"),
  backupsList: document.getElementById("backupsList"),
};

function classifyPackage(pkg) {
  if (APP_CATALOG[pkg]) {
    return APP_CATALOG[pkg];
  }
  const lower = pkg.toLowerCase();
  if (
    lower.includes("whatsapp") ||
    lower.includes("telegram") ||
    lower.includes("bank") ||
    lower.includes("pay") ||
    lower.includes("mail") ||
    lower.includes("sms")
  ) {
    return { name: formatPackageName(pkg), tier: 1 };
  }
  if (
    lower.includes("facebook") ||
    lower.includes("instagram") ||
    lower.includes("twitter") ||
    lower.includes("social")
  ) {
    return { name: formatPackageName(pkg), tier: 2 };
  }
  return { name: formatPackageName(pkg), tier: 3 };
}

function formatPackageName(pkg) {
  const parts = pkg.split(".");
  return parts[parts.length - 1] || pkg;
}

const isTauri = Boolean(window.__TAURI__?.core?.invoke);

async function invokeTauriRoute(url, options = {}) {
  const { invoke } = window.__TAURI__.core;
  const body = options.body ? JSON.parse(options.body) : {};

  if (url === "/api/status") {
    return invoke("get_status");
  }
  if (url === "/api/adb/install") {
    return invoke("install_adb");
  }
  if (url.startsWith("/api/apps")) {
    const parsed = new URL(url, "http://localhost");
    const serial = parsed.searchParams.get("serial") || null;
    return invoke("get_apps", { serial });
  }
  if (url === "/api/whitelist/apply") {
    return invoke("apply_whitelist", {
      serial: body.serial || null,
      packages: body.packages || [],
      preserveExisting: body.preserveExisting ?? true,
      applyBattery: body.applyBattery ?? false,
    });
  }
  if (url === "/api/backups") {
    return invoke("list_backups");
  }
  if (url === "/api/backups/create") {
    return invoke("create_backup", { serial: body.serial || null });
  }
  if (url === "/api/backups/restore") {
    return invoke("restore_backup", {
      filename: body.filename,
      serial: body.serial || null,
    });
  }
  if (url === "/api/app-settings/open") {
    return invoke("open_app_settings", {
      packageName: body.packageName,
      serial: body.serial || null,
    });
  }
  throw new Error(`Unknown Tauri route: ${url}`);
}

async function fetchJson(url, options = {}) {
  if (isTauri) {
    return invokeTauriRoute(url, options);
  }
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  const data = await res.json();
  if (!res.ok || data.ok === false) {
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  return data;
}

function showBanner(message, isError = false) {
  els.resultBanner.textContent = message;
  els.resultBanner.className = `banner ${isError ? "banner-error" : "banner-success"}`;
  els.resultBanner.classList.remove("hidden");
}

function setLiveIndicator(online) {
  if (!els.liveBadge) return;
  if (online) {
    els.liveBadge.classList.remove("offline");
    els.liveBadge.innerHTML = '<span class="live-dot"></span>مباشر';
  } else {
    els.liveBadge.classList.add("offline");
    els.liveBadge.innerHTML = '<span class="live-dot"></span>إعادة اتصال...';
  }
}

function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return "0 MB";
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function renderAdbInstallProgress(adbInstall) {
  if (!adbInstall || adbInstall.status === "idle") {
    els.adbProgressBox.classList.add("hidden");
    els.adbProgressFill.classList.remove("done", "indeterminate");
    els.adbProgressFill.style.width = "0%";
    return;
  }

  els.adbProgressBox.classList.remove("hidden");
  els.adbProgressFill.classList.remove("done", "indeterminate");

  if (adbInstall.status === "downloading") {
    els.installAdbBtn.disabled = true;
    els.installAdbBtn.textContent = "جاري التحميل...";
    els.adbProgressStage.textContent = "جاري تحميل Platform-Tools...";

    if (adbInstall.totalBytes > 0) {
      els.adbProgressFill.style.width = `${adbInstall.percent}%`;
      els.adbProgressSize.textContent = `${formatBytes(adbInstall.downloadedBytes)} / ${formatBytes(adbInstall.totalBytes)} (${adbInstall.percent}%)`;
    } else {
      els.adbProgressFill.classList.add("indeterminate");
      els.adbProgressSize.textContent = `${formatBytes(adbInstall.downloadedBytes)}`;
    }
  } else if (adbInstall.status === "extracting") {
    els.installAdbBtn.disabled = true;
    els.installAdbBtn.textContent = "جاري فك الضغط...";
    els.adbProgressStage.textContent = "جاري فك الضغط وتجهيز ADB...";
    els.adbProgressFill.style.width = "100%";
    els.adbProgressSize.textContent = adbInstall.totalBytes > 0 ? `${formatBytes(adbInstall.totalBytes)} (100%)` : "100%";
  } else if (adbInstall.status === "done") {
    els.adbProgressStage.textContent = "تم التثبيت بنجاح — جاهز!";
    els.adbProgressFill.classList.add("done");
    els.adbProgressFill.style.width = "100%";
    els.adbProgressSize.textContent = "100%";
  } else if (adbInstall.status === "error") {
    els.installAdbBtn.disabled = false;
    els.installAdbBtn.textContent = "تحميل وتجهيز ADB تلقائياً";
    els.adbProgressStage.textContent = `فشل التثبيت: ${adbInstall.error || "خطأ غير معروف"}`;
    els.adbProgressSize.textContent = "";
    els.adbProgressFill.style.width = "0%";
  }
}

function applyStatusData(data) {
  const prevSerial = state.activeSerial;

  els.osBadge.textContent = `النظام: ${data.platform.label}`;
  state.adbInstalled = data.adbInstalled;

  if (data.adbInstalled) {
    els.adbBadge.textContent = "جاهز";
    els.adbBadge.className = "badge badge-success";
    els.adbDesc.textContent = `${data.adbVersion || "ADB"} (${data.adbPath})`;
    els.installAdbBtn.classList.add("hidden");
  } else {
    els.adbBadge.textContent = "غير مثبت";
    els.adbBadge.className = "badge badge-warning";
    els.adbDesc.textContent = "ADB غير موجود على جهازك. اضغط الزرار بالأسفل لتنزيله وتجهيزه تلقائياً.";
    els.installAdbBtn.classList.remove("hidden");
  }

  renderAdbInstallProgress(data.adbInstall);

  const readyDevice = (data.devices || []).find((d) => d.state === "device");
  const authDevice = (data.devices || []).find((d) => d.state === "unauthorized" || d.state === "authorizing");

  if (readyDevice) {
    state.activeSerial = readyDevice.serial;
    els.deviceBadge.textContent = "متصل وجاهز";
    els.deviceBadge.className = "badge badge-success";
    els.deviceDesc.textContent = `الجهاز: ${readyDevice.model || readyDevice.product || readyDevice.serial} (${readyDevice.serial})`;
    els.loadAppsBtn.disabled = false;
    els.createBackupBtn.disabled = false;
  } else if (authDevice) {
    state.activeSerial = null;
    els.deviceBadge.textContent = "بانتظار الموافقة";
    els.deviceBadge.className = "badge badge-warning";
    els.deviceDesc.textContent = `الجهاز (${authDevice.serial}) ظاهر، لكنه محتاج تضغط "Allow USB debugging" على شاشة الموبايل.`;
    els.loadAppsBtn.disabled = true;
    els.createBackupBtn.disabled = true;
  } else {
    state.activeSerial = null;
    els.deviceBadge.textContent = "غير متصل";
    els.deviceBadge.className = "badge badge-danger";
    els.deviceDesc.textContent = "مفيش موبايل متوصل حالياً. وصّل كابل USB وتأكد من تفعيل USB Debugging.";
    els.loadAppsBtn.disabled = true;
    els.createBackupBtn.disabled = true;
  }

  if (prevSerial !== state.activeSerial) {
    loadBackups();
  }
  updateStepper();
}

async function refreshStatus() {
  try {
    const data = await fetchJson("/api/status");
    applyStatusData(data);
  } catch (err) {
    els.deviceDesc.textContent = `خطأ في الاتصال بالسيرفر المحلي: ${err.message}`;
  }
}

function startLiveStatusStream() {
  if (isTauri && window.__TAURI__?.event?.listen) {
    setLiveIndicator(true);
    window.__TAURI__.event.listen("status-update", (event) => {
      setLiveIndicator(true);
      applyStatusData(event.payload);
    });
    return;
  }

  const source = new EventSource("/api/status/stream");

  source.onopen = () => {
    setLiveIndicator(true);
  };

  source.onmessage = (event) => {
    try {
      const data = JSON.parse(event.data);
      setLiveIndicator(true);
      applyStatusData(data);
    } catch {
      // ignore malformed event payload
    }
  };

  source.onerror = () => {
    setLiveIndicator(false);
  };
}

async function installAdb() {
  els.installAdbBtn.disabled = true;
  els.installAdbBtn.textContent = "جاري بدء التحميل...";
  els.adbProgressBox.classList.remove("hidden");
  els.adbProgressStage.textContent = "جاري الاتصال بسيرفر Google...";
  els.adbProgressSize.textContent = "";
  els.adbProgressFill.classList.remove("done");
  els.adbProgressFill.classList.add("indeterminate");
  try {
    await fetchJson("/api/adb/install", { method: "POST" });
    await refreshStatus();
  } catch (err) {
    alert(`فشل تثبيت ADB: ${err.message}`);
  } finally {
    els.installAdbBtn.disabled = false;
    els.installAdbBtn.textContent = "تحميل وتجهيز ADB تلقائياً";
  }
}

async function loadApps() {
  els.loadAppsBtn.disabled = true;
  els.loadAppsBtn.textContent = "جاري جلب التطبيقات...";
  try {
    const query = state.activeSerial ? `?serial=${encodeURIComponent(state.activeSerial)}` : "";
    const data = await fetchJson(`/api/apps${query}`);
    state.packages = data.packages;
    state.whitelist = new Set(data.whitelist);

    state.selected = new Set();
    for (const pkg of state.packages) {
      const info = classifyPackage(pkg);
      if (state.whitelist.has(pkg) || info.tier <= 2) {
        state.selected.add(pkg);
      }
    }

    els.appsToolbar.classList.remove("hidden");
    els.appsStats.classList.remove("hidden");
    els.applyBar.classList.remove("hidden");
    updateStepper();
    renderApps();
  } catch (err) {
    showBanner(`فشل جلب التطبيقات: ${err.message}`, true);
  } finally {
    els.loadAppsBtn.disabled = false;
    els.loadAppsBtn.textContent = "جلب التطبيقات من الموبايل";
  }
}

function updateStepper() {
  if (!els.step1 || !els.step2 || !els.step3) return;
  const s1Done = state.adbInstalled;
  const s2Done = Boolean(state.activeSerial);
  const s3Done = state.packages.length > 0;

  els.step1.className = `step ${s1Done ? "done" : "active"}`;
  els.step2.className = `step ${s2Done ? "done" : s1Done ? "active" : ""}`;
  els.step3.className = `step ${s3Done ? "done" : s2Done ? "active" : ""}`;
}

function renderApps() {
  const search = els.searchInput.value.trim().toLowerCase();
  const tiers = {
    1: { title: "الفئة 1: أولوية قصوى (رسائل، بنوك، توصيل، خدمات جوجل)", items: [] },
    2: { title: "الفئة 2: أولوية عالية (سوشيال ميديا وتقويم)", items: [] },
    3: { title: "الفئة 3: تطبيقات وأدوات أخرى", items: [] },
  };

  for (const pkg of state.packages) {
    const info = classifyPackage(pkg);
    if (search && !pkg.toLowerCase().includes(search) && !info.name.toLowerCase().includes(search)) {
      continue;
    }
    if (state.filter === "selected" && !state.selected.has(pkg)) continue;
    if (state.filter === "whitelisted" && !state.whitelist.has(pkg)) continue;
    if (state.filter === "not-whitelisted" && state.whitelist.has(pkg)) continue;
    tiers[info.tier].items.push({ pkg, name: info.name });
  }

  els.appsStats.textContent = `إجمالي التطبيقات: ${state.packages.length} | المحدد حالياً: ${state.selected.size} | الموجود في القائمة بالفعل: ${state.whitelist.size}`;
  els.appsContainer.innerHTML = "";

  let renderedCount = 0;
  for (const tierKey of [1, 2, 3]) {
    const group = tiers[tierKey];
    if (group.items.length === 0) continue;
    renderedCount += group.items.length;

    const section = document.createElement("div");
    const isCollapsed = state.collapsedTiers.has(tierKey);
    section.className = `tier-group tier-${tierKey}${isCollapsed ? " collapsed" : ""}`;

    const title = document.createElement("div");
    title.className = "tier-title";
    title.innerHTML = `<span>${group.title} (${group.items.length})</span><span class="tier-chevron">▼</span>`;
    title.addEventListener("click", () => {
      if (state.collapsedTiers.has(tierKey)) {
        state.collapsedTiers.delete(tierKey);
        section.classList.remove("collapsed");
      } else {
        state.collapsedTiers.add(tierKey);
        section.classList.add("collapsed");
      }
    });
    section.appendChild(title);

    const body = document.createElement("div");
    body.className = "tier-body";

    for (const item of group.items) {
      const row = document.createElement("div");
      const isSelected = state.selected.has(item.pkg);
      row.className = `app-row${isSelected ? " is-selected" : ""}`;

      const main = document.createElement("label");
      main.className = "app-main";

      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = isSelected;
      checkbox.addEventListener("change", () => {
        if (checkbox.checked) {
          state.selected.add(item.pkg);
          row.classList.add("is-selected");
        } else {
          state.selected.delete(item.pkg);
          row.classList.remove("is-selected");
        }
        els.appsStats.textContent = `إجمالي التطبيقات: ${state.packages.length} | المحدد حالياً: ${state.selected.size} | الموجود في القائمة بالفعل: ${state.whitelist.size}`;
      });

      const info = document.createElement("div");
      info.className = "app-info";
      info.innerHTML = `<span class="app-name">${item.name}</span><span class="app-pkg">${item.pkg}</span>`;

      main.appendChild(checkbox);
      main.appendChild(info);

      const actions = document.createElement("div");
      actions.className = "app-actions";

      if (state.whitelist.has(item.pkg)) {
        const badge = document.createElement("span");
        badge.className = "badge badge-success";
        badge.textContent = "مضاف";
        actions.appendChild(badge);
      }

      const openBtn = document.createElement("button");
      openBtn.type = "button";
      openBtn.className = "btn btn-secondary btn-sm";
      openBtn.textContent = "فتح الإعدادات على الموبايل";
      openBtn.addEventListener("click", () => openAppSettings(item.pkg));
      actions.appendChild(openBtn);

      row.appendChild(main);
      row.appendChild(actions);
      body.appendChild(row);
    }

    section.appendChild(body);
    els.appsContainer.appendChild(section);
  }

  if (renderedCount === 0) {
    els.appsContainer.innerHTML = '<div class="empty-state">لا توجد تطبيقات مطابقة للبحث.</div>';
  }
}

async function openAppSettings(pkg) {
  try {
    await fetchJson("/api/app-settings/open", {
      method: "POST",
      body: JSON.stringify({ packageName: pkg, serial: state.activeSerial }),
    });
  } catch (err) {
    showBanner(`تعذر فتح إعدادات ${pkg}: ${err.message}`, true);
  }
}

async function applyWhitelist() {
  if (state.selected.size === 0) {
    showBanner("اختر تطبيق واحد على الأقل قبل التطبيق.", true);
    return;
  }

  els.applyBtn.disabled = true;
  els.applyBtn.textContent = "جاري التطبيق...";
  try {
    const data = await fetchJson("/api/whitelist/apply", {
      method: "POST",
      body: JSON.stringify({
        serial: state.activeSerial,
        packages: Array.from(state.selected),
        preserveExisting: true,
        applyBattery: els.batteryCheck.checked,
      }),
    });

    let msg = `تم تحديث القائمة بنجاح! الإجمالي الآن ${data.totalCount} تطبيق (تمت إضافة ${data.addedCount} جديد). تم حفظ نسخة احتياطية: ${data.backupFile}.`;
    if (data.batteryResults) {
      msg += ` | استثناء البطارية: نجح لـ ${data.batteryResults.succeeded} تطبيق.`;
    }
    showBanner(msg, false);
    await loadApps();
    await loadBackups();
  } catch (err) {
    showBanner(`حدث خطأ أثناء التطبيق: ${err.message}`, true);
  } finally {
    els.applyBtn.disabled = false;
    els.applyBtn.textContent = "تطبيق التعديلات على الموبايل";
  }
}

async function loadBackups() {
  try {
    const data = await fetchJson("/api/backups");
    const backups = data.backups || [];
    if (backups.length === 0) {
      els.backupsList.innerHTML = '<div class="empty-state">لا توجد نسخ احتياطية محفوظة بعد.</div>';
      return;
    }

    els.backupsList.innerHTML = "";
    for (const b of backups) {
      const row = document.createElement("div");
      row.className = "backup-row";
      const dateStr = b.createdAt ? new Date(b.createdAt).toLocaleString("ar-EG") : "";
      row.innerHTML = `
        <div>
          <div class="app-name">${b.filename}</div>
          <div class="muted">${dateStr} — عدد التطبيقات: ${b.count}</div>
        </div>
      `;

      const btn = document.createElement("button");
      btn.className = "btn btn-secondary btn-sm";
      btn.textContent = "استرجاع هذه النسخة";
      btn.disabled = !state.activeSerial;
      btn.addEventListener("click", () => restoreBackup(b.filename));
      row.appendChild(btn);
      els.backupsList.appendChild(row);
    }
  } catch {
    // ignore
  }
}

async function createBackup() {
  try {
    await fetchJson("/api/backups/create", {
      method: "POST",
      body: JSON.stringify({ serial: state.activeSerial }),
    });
    await loadBackups();
    showBanner("تم حفظ نسخة احتياطية من القائمة الحالية بنجاح.", false);
  } catch (err) {
    showBanner(`فشل حفظ النسخة: ${err.message}`, true);
  }
}

async function restoreBackup(filename) {
  try {
    const data = await fetchJson("/api/backups/restore", {
      method: "POST",
      body: JSON.stringify({ filename, serial: state.activeSerial }),
    });
    showBanner(`تم استرجاع النسخة الاحتياطية بنجاح (${data.restoredCount} تطبيق).`, false);
    if (state.packages.length > 0) {
      await loadApps();
    }
  } catch (err) {
    showBanner(`فشل الاسترجاع: ${err.message}`, true);
  }
}

els.refreshAllBtn.addEventListener("click", async () => {
  await refreshStatus();
  await loadBackups();
});
els.installAdbBtn.addEventListener("click", installAdb);
els.loadAppsBtn.addEventListener("click", loadApps);
els.searchInput.addEventListener("input", renderApps);
if (els.filterPills) {
  els.filterPills.addEventListener("click", (e) => {
    const btn = e.target.closest(".pill[data-filter]");
    if (!btn) return;
    state.filter = btn.dataset.filter;
    for (const p of els.filterPills.querySelectorAll(".pill")) {
      p.classList.toggle("active", p === btn);
    }
    renderApps();
  });
}
els.selectRecommendedBtn.addEventListener("click", () => {
  state.selected = new Set(
    state.packages.filter((pkg) => classifyPackage(pkg).tier <= 2 || state.whitelist.has(pkg))
  );
  renderApps();
});
els.selectAllBtn.addEventListener("click", () => {
  state.selected = new Set(state.packages);
  renderApps();
});
els.clearAllBtn.addEventListener("click", () => {
  state.selected = new Set();
  renderApps();
});
els.applyBtn.addEventListener("click", applyWhitelist);
els.createBackupBtn.addEventListener("click", createBackup);

refreshStatus().then(() => {
  loadBackups();
  startLiveStatusStream();
});
