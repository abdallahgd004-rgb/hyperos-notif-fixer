const http = require("http");
const fs = require("fs");
const path = require("path");
const os = require("os");
const https = require("https");
const { execFile, spawn } = require("child_process");

const PORT = Number(process.env.PORT) || 3456;
const ROOT_DIR = __dirname;
const PUBLIC_DIR = path.join(ROOT_DIR, "public");
const PLATFORM_TOOLS_DIR = path.join(ROOT_DIR, "platform-tools");
const BACKUPS_DIR = path.join(ROOT_DIR, "backups");

if (!fs.existsSync(BACKUPS_DIR)) {
  fs.mkdirSync(BACKUPS_DIR, { recursive: true });
}

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};

function getPlatformInfo() {
  const p = process.platform;
  if (p === "win32") {
    return {
      id: "windows",
      label: "Windows",
      adbBinary: "adb.exe",
      downloadUrl: "https://dl.google.com/android/repository/platform-tools-latest-windows.zip",
    };
  }
  if (p === "darwin") {
    return {
      id: "macos",
      label: "macOS",
      adbBinary: "adb",
      downloadUrl: "https://dl.google.com/android/repository/platform-tools-latest-darwin.zip",
    };
  }
  return {
    id: "linux",
    label: "Linux",
    adbBinary: "adb",
    downloadUrl: "https://dl.google.com/android/repository/platform-tools-latest-linux.zip",
  };
}

function execFileAsync(cmd, args, timeoutMs = 20000) {
  return new Promise((resolve, reject) => {
    execFile(
      cmd,
      args,
      { timeout: timeoutMs, maxBuffer: 10 * 1024 * 1024, windowsHide: true },
      (error, stdout, stderr) => {
        if (error) {
          error.stdout = stdout;
          error.stderr = stderr;
          return reject(error);
        }
        resolve({ stdout: stdout || "", stderr: stderr || "" });
      }
    );
  });
}

async function resolveAdbPath() {
  const info = getPlatformInfo();
  const localAdb = path.join(PLATFORM_TOOLS_DIR, info.adbBinary);
  if (fs.existsSync(localAdb)) {
    return localAdb;
  }

  if (process.platform === "win32") {
    const cDriveAdb = "C:\\platform-tools\\adb.exe";
    if (fs.existsSync(cDriveAdb)) {
      return cDriveAdb;
    }
  }

  try {
    const locator = process.platform === "win32" ? "where" : "which";
    const { stdout } = await execFileAsync(locator, [info.adbBinary], 5000);
    const firstMatch = stdout
      .split(/\r?\n/)
      .map((s) => s.trim())
      .find(Boolean);
    if (firstMatch && fs.existsSync(firstMatch)) {
      return firstMatch;
    }
  } catch {
    // Not in PATH
  }

  return null;
}

let adbInstallState = {
  status: "idle", // "idle" | "downloading" | "extracting" | "done" | "error"
  percent: 0,
  downloadedBytes: 0,
  totalBytes: 0,
  error: null,
};
const adbInstallListeners = new Set();
let adbResetTimer = null;

function notifyAdbInstallListeners() {
  for (const fn of adbInstallListeners) {
    try {
      fn();
    } catch {
      // ignore listener errors
    }
  }
}

function setAdbInstallState(patch) {
  adbInstallState = { ...adbInstallState, ...patch };
  notifyAdbInstallListeners();
}

function downloadFile(url, destPath, onProgress) {
  return new Promise((resolve, reject) => {
    const request = (currentUrl, redirectsLeft = 5) => {
      https
        .get(currentUrl, (res) => {
          if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
            if (redirectsLeft <= 0) {
              return reject(new Error("Too many redirects while downloading Platform-Tools."));
            }
            return request(res.headers.location, redirectsLeft - 1);
          }
          if (res.statusCode !== 200) {
            return reject(new Error(`Download failed with HTTP ${res.statusCode}`));
          }

          const totalBytes = Number(res.headers["content-length"]) || 0;
          let downloadedBytes = 0;
          if (onProgress) onProgress(downloadedBytes, totalBytes);

          res.on("data", (chunk) => {
            downloadedBytes += chunk.length;
            if (onProgress) onProgress(downloadedBytes, totalBytes);
          });

          const file = fs.createWriteStream(destPath);
          res.pipe(file);
          file.on("finish", () => file.close(resolve));
          file.on("error", (err) => {
            fs.unlink(destPath, () => {});
            reject(err);
          });
        })
        .on("error", reject);
    };
    request(url);
  });
}

async function installAdb() {
  if (adbResetTimer) {
    clearTimeout(adbResetTimer);
    adbResetTimer = null;
  }

  const info = getPlatformInfo();
  const zipPath = path.join(os.tmpdir(), `platform-tools-${Date.now()}.zip`);
  let lastProgressEmit = 0;

  setAdbInstallState({
    status: "downloading",
    percent: 0,
    downloadedBytes: 0,
    totalBytes: 0,
    error: null,
  });

  try {
    await downloadFile(info.downloadUrl, zipPath, (downloadedBytes, totalBytes) => {
      const now = Date.now();
      if (now - lastProgressEmit < 150 && downloadedBytes < totalBytes) return;
      lastProgressEmit = now;
      const percent = totalBytes > 0 ? Math.min(99, Math.round((downloadedBytes / totalBytes) * 100)) : 0;
      setAdbInstallState({
        status: "downloading",
        percent,
        downloadedBytes,
        totalBytes,
        error: null,
      });
    });

    setAdbInstallState({ status: "extracting", percent: 100 });

    if (process.platform === "win32") {
      await execFileAsync(
        "powershell",
        [
          "-NoProfile",
          "-Command",
          `Expand-Archive -Path '${zipPath.replace(/'/g, "''")}' -DestinationPath '${ROOT_DIR.replace(/'/g, "''")}' -Force`,
        ],
        60000
      );
    } else {
      try {
        await execFileAsync("unzip", ["-o", zipPath, "-d", ROOT_DIR], 60000);
      } catch {
        await execFileAsync(
          "python3",
          ["-m", "zipfile", "-e", zipPath, ROOT_DIR],
          60000
        );
      }
      const adbBin = path.join(PLATFORM_TOOLS_DIR, "adb");
      if (fs.existsSync(adbBin)) {
        fs.chmodSync(adbBin, 0o755);
      }
      const fastbootBin = path.join(PLATFORM_TOOLS_DIR, "fastboot");
      if (fs.existsSync(fastbootBin)) {
        fs.chmodSync(fastbootBin, 0o755);
      }
    }

    const installedPath = await resolveAdbPath();
    if (!installedPath) {
      throw new Error("Platform-Tools extracted, but adb binary was not found.");
    }
    const { stdout } = await execFileAsync(installedPath, ["version"]);

    setAdbInstallState({ status: "done", percent: 100, error: null });
    adbResetTimer = setTimeout(() => {
      setAdbInstallState({
        status: "idle",
        percent: 0,
        downloadedBytes: 0,
        totalBytes: 0,
        error: null,
      });
    }, 5000);

    return { path: installedPath, version: stdout.trim() };
  } catch (err) {
    setAdbInstallState({ status: "error", error: err.message });
    throw err;
  } finally {
    if (fs.existsSync(zipPath)) {
      fs.unlinkSync(zipPath);
    }
  }
}

function parseAdbDevices(output) {
  const lines = output
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("List of devices") && !l.startsWith("*"));

  return lines.map((line) => {
    const parts = line.split(/\s+/);
    const serial = parts[0];
    const state = parts[1] || "unknown";
    const details = {};
    for (const part of parts.slice(2)) {
      const idx = part.indexOf(":");
      if (idx > 0) {
        details[part.slice(0, idx)] = part.slice(idx + 1);
      }
    }
    return {
      serial,
      state,
      model: details.model || "",
      product: details.product || "",
      device: details.device || "",
    };
  });
}

function validatePackageName(pkg) {
  return typeof pkg === "string" && /^[a-zA-Z0-9._-]+$/.test(pkg);
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 2 * 1024 * 1024) {
        reject(new Error("Request body too large"));
      }
    });
    req.on("end", () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error("Invalid JSON body"));
      }
    });
    req.on("error", reject);
  });
}

function createBackupFile(whitelistRaw, label = "auto") {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const filename = `whitelist-${label}-${stamp}.json`;
  const filePath = path.join(BACKUPS_DIR, filename);
  const packages =
    whitelistRaw && whitelistRaw !== "null"
      ? whitelistRaw
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      : [];
  const data = {
    createdAt: new Date().toISOString(),
    label,
    raw: whitelistRaw,
    count: packages.length,
    packages,
  };
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), "utf8");
  return { filename, ...data };
}

function listBackups() {
  if (!fs.existsSync(BACKUPS_DIR)) return [];
  return fs
    .readdirSync(BACKUPS_DIR)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .reverse()
    .slice(0, 20)
    .map((filename) => {
      try {
        const content = JSON.parse(fs.readFileSync(path.join(BACKUPS_DIR, filename), "utf8"));
        return {
          filename,
          createdAt: content.createdAt,
          label: content.label || "manual",
          count: content.count || 0,
        };
      } catch {
        return { filename, createdAt: "", label: "unknown", count: 0 };
      }
    });
}

async function getStatusPayload() {
  const platform = getPlatformInfo();
  const adbPath = await resolveAdbPath();
  let adbVersion = null;
  let devices = [];

  if (adbPath) {
    try {
      const ver = await execFileAsync(adbPath, ["version"]);
      adbVersion = ver.stdout.split(/\r?\n/)[0] || ver.stdout.trim();
      const dev = await execFileAsync(adbPath, ["devices", "-l"]);
      devices = parseAdbDevices(dev.stdout);
    } catch (err) {
      return {
        platform,
        adbInstalled: Boolean(adbPath),
        adbPath,
        adbVersion,
        devices: [],
        adbInstall: adbInstallState,
        error: err.message,
      };
    }
  }

  return {
    platform,
    adbInstalled: Boolean(adbPath),
    adbPath,
    adbVersion,
    devices,
    adbInstall: adbInstallState,
  };
}

async function handleApi(req, res, urlObj) {
  const pathname = urlObj.pathname;

  if (req.method === "GET" && pathname === "/api/status") {
    const payload = await getStatusPayload();
    return sendJson(res, 200, payload);
  }

  if (req.method === "GET" && pathname === "/api/status/stream") {
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    });

    let closed = false;
    let inFlight = false;
    let lastJson = "";
    let ticksSinceSend = 0;

    const pushStatus = async () => {
      if (closed || inFlight) return;
      inFlight = true;
      try {
        const payload = await getStatusPayload();
        if (closed) return;
        const json = JSON.stringify(payload);
        if (json !== lastJson) {
          lastJson = json;
          ticksSinceSend = 0;
          res.write(`data: ${json}\n\n`);
        } else {
          ticksSinceSend += 1;
          if (ticksSinceSend >= 10) {
            ticksSinceSend = 0;
            res.write(": keepalive\n\n");
          }
        }
      } catch {
        // ignore transient errors on stream tick
      } finally {
        inFlight = false;
      }
    };

    adbInstallListeners.add(pushStatus);
    await pushStatus();
    const timer = setInterval(pushStatus, 1500);

    req.on("close", () => {
      closed = true;
      clearInterval(timer);
      adbInstallListeners.delete(pushStatus);
    });
    return;
  }

  if (req.method === "POST" && pathname === "/api/adb/install") {
    if (adbInstallState.status === "downloading" || adbInstallState.status === "extracting") {
      return sendJson(res, 202, { ok: true, inProgress: true });
    }
    try {
      const result = await installAdb();
      return sendJson(res, 200, { ok: true, ...result });
    } catch (err) {
      return sendJson(res, 500, { ok: false, error: err.message });
    }
  }

  if (req.method === "GET" && pathname === "/api/apps") {
    const adbPath = await resolveAdbPath();
    if (!adbPath) {
      return sendJson(res, 400, { ok: false, error: "ADB is not installed yet." });
    }

    const serial = urlObj.searchParams.get("serial");
    const prefixArgs = serial ? ["-s", serial] : [];

    try {
      const [thirdPartyRes, gmsRes, whitelistRes] = await Promise.all([
        execFileAsync(adbPath, [...prefixArgs, "shell", "pm", "list", "packages", "-e", "-3"]),
        execFileAsync(adbPath, [...prefixArgs, "shell", "pm", "list", "packages", "-e", "com.google.android.gms"]),
        execFileAsync(adbPath, [...prefixArgs, "shell", "cmd", "settings", "get", "system", "cloud_lowlatency_whitelist"]),
      ]);

      const thirdPartyPkgs = thirdPartyRes.stdout
        .split(/\r?\n/)
        .map((l) => l.trim().replace(/^package:/, ""))
        .filter(Boolean);

      const gmsPkgs = gmsRes.stdout
        .split(/\r?\n/)
        .map((l) => l.trim().replace(/^package:/, ""))
        .filter((p) => p === "com.google.android.gms");

      const allPackages = Array.from(new Set([...gmsPkgs, ...thirdPartyPkgs])).sort();

      const whitelistRaw = whitelistRes.stdout.trim();
      const whitelist =
        whitelistRaw && whitelistRaw !== "null"
          ? whitelistRaw
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean)
          : [];

      return sendJson(res, 200, {
        ok: true,
        packages: allPackages,
        whitelist,
        whitelistRaw,
      });
    } catch (err) {
      return sendJson(res, 500, {
        ok: false,
        error: err.stderr || err.message,
      });
    }
  }

  if (req.method === "POST" && pathname === "/api/whitelist/apply") {
    const adbPath = await resolveAdbPath();
    if (!adbPath) {
      return sendJson(res, 400, { ok: false, error: "ADB is not installed yet." });
    }

    try {
      const body = await readJsonBody(req);
      const selected = Array.isArray(body.packages) ? body.packages.filter(validatePackageName) : [];
      const preserveExisting = body.preserveExisting !== false;
      const applyBattery = Boolean(body.applyBattery);
      const serial = body.serial || "";
      const prefixArgs = serial ? ["-s", serial] : [];

      const currentRes = await execFileAsync(adbPath, [
        ...prefixArgs,
        "shell",
        "cmd",
        "settings",
        "get",
        "system",
        "cloud_lowlatency_whitelist",
      ]);
      const currentRaw = currentRes.stdout.trim();
      const backup = createBackupFile(currentRaw, "before-apply");

      const currentList =
        preserveExisting && currentRaw && currentRaw !== "null"
          ? currentRaw
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean)
          : [];

      const merged = Array.from(new Set([...currentList, ...selected]));
      if (merged.length === 0) {
        return sendJson(res, 400, { ok: false, error: "No valid packages selected." });
      }

      const newValue = merged.join(",");
      await execFileAsync(adbPath, [
        ...prefixArgs,
        "shell",
        "cmd",
        "settings",
        "put",
        "system",
        "cloud_lowlatency_whitelist",
        newValue,
      ]);

      const verifyRes = await execFileAsync(adbPath, [
        ...prefixArgs,
        "shell",
        "cmd",
        "settings",
        "get",
        "system",
        "cloud_lowlatency_whitelist",
      ]);
      const verifiedRaw = verifyRes.stdout.trim();
      const verified = verifiedRaw === newValue;

      const batteryResults = { succeeded: 0, failed: 0 };
      if (applyBattery && selected.length > 0) {
        for (const pkg of selected) {
          try {
            await execFileAsync(adbPath, [...prefixArgs, "shell", "dumpsys", "deviceidle", "whitelist", `+${pkg}`], 5000);
            await execFileAsync(
              adbPath,
              [...prefixArgs, "shell", "cmd", "appops", "set", pkg, "RUN_ANY_IN_BACKGROUND", "allow"],
              5000
            );
            batteryResults.succeeded += 1;
          } catch {
            batteryResults.failed += 1;
          }
        }
      }

      return sendJson(res, 200, {
        ok: true,
        verified,
        totalCount: merged.length,
        addedCount: merged.length - currentList.length,
        backupFile: backup.filename,
        batteryResults: applyBattery ? batteryResults : null,
      });
    } catch (err) {
      return sendJson(res, 500, { ok: false, error: err.stderr || err.message });
    }
  }

  if (req.method === "GET" && pathname === "/api/backups") {
    return sendJson(res, 200, { ok: true, backups: listBackups() });
  }

  if (req.method === "POST" && pathname === "/api/backups/create") {
    const adbPath = await resolveAdbPath();
    if (!adbPath) {
      return sendJson(res, 400, { ok: false, error: "ADB is not installed yet." });
    }
    try {
      const body = await readJsonBody(req);
      const prefixArgs = body.serial ? ["-s", body.serial] : [];
      const currentRes = await execFileAsync(adbPath, [
        ...prefixArgs,
        "shell",
        "cmd",
        "settings",
        "get",
        "system",
        "cloud_lowlatency_whitelist",
      ]);
      const backup = createBackupFile(currentRes.stdout.trim(), "manual");
      return sendJson(res, 200, { ok: true, backup });
    } catch (err) {
      return sendJson(res, 500, { ok: false, error: err.stderr || err.message });
    }
  }

  if (req.method === "POST" && pathname === "/api/backups/restore") {
    const adbPath = await resolveAdbPath();
    if (!adbPath) {
      return sendJson(res, 400, { ok: false, error: "ADB is not installed yet." });
    }
    try {
      const body = await readJsonBody(req);
      const filename = path.basename(body.filename || "");
      const filePath = path.join(BACKUPS_DIR, filename);
      if (!filename || !fs.existsSync(filePath)) {
        return sendJson(res, 404, { ok: false, error: "Backup file not found." });
      }
      const backupData = JSON.parse(fs.readFileSync(filePath, "utf8"));
      const prefixArgs = body.serial ? ["-s", body.serial] : [];
      const rawValue = backupData.raw || (backupData.packages || []).join(",");
      await execFileAsync(adbPath, [
        ...prefixArgs,
        "shell",
        "cmd",
        "settings",
        "put",
        "system",
        "cloud_lowlatency_whitelist",
        rawValue,
      ]);
      return sendJson(res, 200, { ok: true, restoredCount: (backupData.packages || []).length });
    } catch (err) {
      return sendJson(res, 500, { ok: false, error: err.stderr || err.message });
    }
  }

  if (req.method === "POST" && pathname === "/api/app-settings/open") {
    const adbPath = await resolveAdbPath();
    if (!adbPath) {
      return sendJson(res, 400, { ok: false, error: "ADB is not installed yet." });
    }
    try {
      const body = await readJsonBody(req);
      const pkg = body.packageName;
      if (!validatePackageName(pkg)) {
        return sendJson(res, 400, { ok: false, error: "Invalid package name." });
      }
      const prefixArgs = body.serial ? ["-s", body.serial] : [];
      await execFileAsync(adbPath, [
        ...prefixArgs,
        "shell",
        "am",
        "start",
        "-a",
        "android.settings.APPLICATION_DETAILS_SETTINGS",
        "-d",
        `package:${pkg}`,
      ]);
      return sendJson(res, 200, { ok: true, packageName: pkg });
    } catch (err) {
      return sendJson(res, 500, { ok: false, error: err.stderr || err.message });
    }
  }

  return sendJson(res, 404, { ok: false, error: "API route not found." });
}

function serveStatic(req, res, urlObj) {
  let reqPath = urlObj.pathname === "/" ? "/index.html" : urlObj.pathname;
  const safePath = path.normalize(reqPath).replace(/^(\.\.[/\\])+/, "");
  const fullPath = path.join(PUBLIC_DIR, safePath);

  if (!fullPath.startsWith(PUBLIC_DIR) || !fs.existsSync(fullPath)) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    return res.end("Not Found");
  }

  const ext = path.extname(fullPath).toLowerCase();
  res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
  fs.createReadStream(fullPath).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url, `http://127.0.0.1:${PORT}`);
  if (urlObj.pathname.startsWith("/api/")) {
    return handleApi(req, res, urlObj);
  }
  return serveStatic(req, res, urlObj);
});

function openBrowser(url) {
  if (process.env.NO_OPEN === "1") return;
  if (process.platform === "win32") {
    spawn("cmd", ["/c", "start", "", url], { detached: true, stdio: "ignore", windowsHide: true }).unref();
  } else if (process.platform === "darwin") {
    spawn("open", [url], { detached: true, stdio: "ignore" }).unref();
  } else {
    spawn("xdg-open", [url], { detached: true, stdio: "ignore" }).unref();
  }
}

server.listen(PORT, "127.0.0.1", () => {
  const url = `http://127.0.0.1:${PORT}`;
  console.log(`HyperOS Notification Fixer running at ${url}`);
  openBrowser(url);
});
