#!/usr/bin/env node
/**
 * Till Print Bridge — run on the cashier PC (USB / local / network thermal printer).
 *
 * Cloud-hosted Kiosk cannot reach USB printers. This small local server
 * listens on 127.0.0.1:19500 and accepts raw ESC/POS from the browser.
 *
 * Platforms:
 *   macOS / Linux — CUPS (`lp` / `lpstat`)
 *   Windows 10/11 — PowerShell listener (Install-Kiosk-Print-Bridge.cmd, no Node)
 *   Windows 7     — PowerShell listener (Install-Kiosk-Print-Bridge-Win7.cmd)
 *   All           — Ethernet/Wi‑Fi ESC/POS on TCP port 9100 (X-Printer-Host)
 *
 * Also: POST /drawer/kick — ESC/POS cash-drawer pulse (same printer target headers).
 *       POST /drawer/status — read the drawer switch (network printers only).
 *
 * Usage:
 *   Windows 10/11 (recommended): run Install-Kiosk-Print-Bridge.cmd once — autostarts hidden, no Node.
 *   Windows 7: Install-Kiosk-Print-Bridge-Win7.cmd
 *   Dev / manual: node scripts/till-print-bridge.mjs
 *   pnpm till-print-bridge
 *
 * Optional: TILL_PRINT_BRIDGE_LOG=/path/to/bridge.log for headless file logging.
 */

import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { createConnection } from "node:net";
import { createHash } from "node:crypto";
import {
  appendFileSync,
  existsSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import {
  copyFile,
  mkdir,
  readFile,
  rename,
  rm,
  unlink,
  writeFile,
} from "node:fs/promises";
import { homedir, platform as osPlatform, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const PRINT_ENGINE = "v5-bypass-epson";

const PORT = Number(process.env.TILL_PRINT_BRIDGE_PORT || 19500);
const HOST = "127.0.0.1";
const PLATFORM = osPlatform(); // darwin | linux | win32 | …
const IS_WIN = PLATFORM === "win32";
const IS_UNIX = PLATFORM === "darwin" || PLATFORM === "linux";
const LOG_FILE = (process.env.TILL_PRINT_BRIDGE_LOG || "").trim();

/**
 * The PowerShell raw-print script, needed on Windows only. It is loaded only there, so the
 * macOS and Linux packages do not have to carry a Windows file.
 */
let WINDOWS_RAW_PRINT_PS1 = "";
if (IS_WIN) {
  try {
    ({ WINDOWS_RAW_PRINT_PS1 } = await import("./windows-raw-print-embed.mjs"));
  } catch {
    // Printing through a Windows queue will report the missing script when used.
  }
}

function logLine(...parts) {
  const line = parts.map((p) => String(p)).join(" ");
  try {
    console.log(line);
  } catch {
    // ignore broken stdout when detached
  }
  if (!LOG_FILE) return;
  try {
    appendFileSync(LOG_FILE, `${new Date().toISOString()} ${line}\n`, "utf8");
  } catch {
    // ignore log write failures
  }
}

const LP_BIN = ["/usr/bin/lp", "/bin/lp"].find((p) => existsSync(p));
const LPSTAT_BIN = ["/usr/bin/lpstat", "/bin/lpstat"].find((p) => existsSync(p));

/** CUPS queue names (unix). */
const UNIX_NAME_RE = /^[A-Za-z0-9._-]+$/;
/** Windows printer display names (spaces / parens allowed). */
const WIN_NAME_RE = /^[^\\/:*?"<>|]{1,200}$/;
const HOST_RE = /^[A-Za-z0-9._:-]+$/;
const MAX_BODY = 256_000;
const DEFAULT_RAW_PORT = 9100;
/**
 * Init, both RJ12 pins, two line feeds, then NUL pad to a USB packet.
 * A 10-byte pulse is dropped by these printers.
 */
const DRAWER_KICK = Buffer.alloc(64);
Buffer.from([
  0x1b, 0x40,
  0x1b, 0x70, 0x00, 0x19, 0xfa,
  0x1b, 0x70, 0x01, 0x19, 0xfa,
  0x0a, 0x0a,
]).copy(DRAWER_KICK);

/** Names that look like retail/thermal receipt printers (prefer when auto-picking). */
const THERMAL_HINT_RE =
  /caysn|xprinter|x-printer|epson.?tm|tm-|tm_|star.?tsp|bixolon|citizen|pos[-_ ]?80|pos80|receipt|thermal|cn\d{2,}|rp[-_]?\d|tsp\d*|tsp100|tsp143|rongta|gprinter|munbyn|rpp0|rp58|rp80|xp-?\d+|usb.?print|generic.?\/?\s*text|palmart/i;

/** Virtual / non-receipt devices to deprioritize (esp. Windows). */
const NOISE_PRINTER_RE =
  /fax|oneNote|microsoft.?print.?to.?pdf|microsoft.?xps|adobe.?pdf|send.?to.?onenote|fax.?printer|anydesk|snagit|cutepdf|doPDF|bullzip|novaPDF|pdf.?creator|virtual.?printer|fax$/i;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, X-Printer-Cups-Name, X-Printer-Host, X-Printer-Port",
  // Chrome Private Network Access: HTTPS cloud cashier → http://127.0.0.1
  "Access-Control-Allow-Private-Network": "true",
  "Access-Control-Max-Age": "86400",
};

function send(res, status, body, type = "text/plain") {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  res.writeHead(status, {
    ...CORS,
    "Content-Type": type,
    "Content-Length": Buffer.byteLength(text),
  });
  res.end(text);
}

function readRequest(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function decodePsStdout(buf) {
  if (!buf || buf.length === 0) return "";
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) {
    return buf.toString("utf16le").replace(/^\uFEFF/, "");
  }
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    return buf.swap16().toString("utf16le").replace(/^\uFEFF/, "");
  }
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
    return buf.slice(3).toString("utf8");
  }
  let nulPairs = 0;
  const sample = Math.min(buf.length, 80);
  for (let i = 1; i < sample; i += 2) {
    if (buf[i] === 0) nulPairs += 1;
  }
  if (sample >= 8 && nulPairs >= sample / 4) {
    return buf.toString("utf16le").replace(/^\uFEFF/, "");
  }
  return buf.toString("utf8").replace(/^\uFEFF/, "");
}

function runCmd(bin, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, {
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
      ...opts,
    });
    const outChunks = [];
    const errChunks = [];
    child.stdout.on("data", (c) => {
      outChunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
    });
    child.stderr.on("data", (c) => {
      errChunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
    });
    child.on("error", reject);
    child.on("close", (code) => {
      const stdout = decodePsStdout(Buffer.concat(outChunks));
      const stderr = decodePsStdout(Buffer.concat(errChunks));
      if (code === 0) resolve(stdout);
      else reject(new Error(stderr.trim() || `${bin} exited ${code}`));
    });
  });
}

function isValidPrinterName(name) {
  if (!name) return false;
  if (IS_WIN) return WIN_NAME_RE.test(name);
  return UNIX_NAME_RE.test(name);
}

function isNoisePrinter(name, uri = "") {
  return NOISE_PRINTER_RE.test(name) || NOISE_PRINTER_RE.test(uri);
}

function isLikelyThermal(name, uri = "") {
  if (isNoisePrinter(name, uri)) return false;
  return THERMAL_HINT_RE.test(name) || THERMAL_HINT_RE.test(uri);
}

function rankAndSuggest(printers, defaultName) {
  printers.sort((a, b) => {
    if (a.likelyThermal !== b.likelyThermal) return a.likelyThermal ? -1 : 1;
    const aNoise = isNoisePrinter(a.name, a.uri);
    const bNoise = isNoisePrinter(b.name, b.uri);
    if (aNoise !== bNoise) return aNoise ? 1 : -1;
    if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

  const suggested =
    printers.find((p) => p.likelyThermal)?.name ??
    printers.find((p) => !isNoisePrinter(p.name, p.uri) && p.isDefault)?.name ??
    printers.find((p) => !isNoisePrinter(p.name, p.uri))?.name ??
    (printers.length === 1 ? printers[0].name : null);

  return { printers, suggested, defaultName };
}

/**
 * List CUPS queues from `lpstat -v` / `lpstat -d` (macOS / Linux).
 */
async function listCupsPrinters() {
  if (!LPSTAT_BIN) {
    throw new Error(
      "CUPS lpstat not found. On Linux install cups (`sudo apt install cups`). On macOS it is built-in.",
    );
  }
  const [devicesOut, defaultOut] = await Promise.all([
    runCmd(LPSTAT_BIN, ["-v"]),
    runCmd(LPSTAT_BIN, ["-d"]).catch(() => ""),
  ]);

  const defaultMatch = /system default destination:\s*(\S+)/i.exec(defaultOut);
  const defaultName = defaultMatch?.[1]?.trim() || null;

  const printers = [];
  for (const line of devicesOut.split("\n")) {
    const m = /^device for\s+(\S+):\s*(.*)$/i.exec(line.trim());
    if (!m) continue;
    const name = m[1];
    if (!UNIX_NAME_RE.test(name)) continue;
    const uri = (m[2] || "").trim();
    printers.push({
      name,
      uri,
      isDefault: Boolean(defaultName && name === defaultName),
      likelyThermal: isLikelyThermal(name, uri),
    });
  }

  return rankAndSuggest(printers, defaultName);
}

function printersFromBridgeJson(parsed) {
  const rows = Array.isArray(parsed?.printers)
    ? parsed.printers
    : Array.isArray(parsed)
      ? parsed
      : parsed
        ? [parsed]
        : [];
  const printers = [];
  let defaultName =
    typeof parsed?.defaultName === "string" ? parsed.defaultName : null;
  for (const row of rows) {
    const name = String(row?.name ?? row?.Name ?? "").trim();
    if (!name || !WIN_NAME_RE.test(name)) continue;
    const uri = String(
      row?.uri ?? row?.PortName ?? row?.DriverName ?? "",
    ).trim();
    const isDefault = Boolean(row?.isDefault ?? row?.Default);
    if (isDefault) defaultName = name;
    printers.push({
      name,
      uri,
      isDefault,
      likelyThermal:
        typeof row?.likelyThermal === "boolean"
          ? row.likelyThermal
          : isLikelyThermal(name, uri),
    });
  }
  return rankAndSuggest(printers, defaultName);
}

/**
 * List Windows printers via PowerShell.
 * Prefer the Win10 helper (USB auto-queue + WMI). Fall back to WMI JSON.
 */
async function listWindowsPrinters() {
  const helper = join(SCRIPT_DIR, "till-print-bridge-windows.ps1");
  if (existsSync(helper)) {
    try {
      const out = await runCmd("powershell.exe", [
        "-NoProfile",
        "-NonInteractive",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        helper,
        "-ListOnly",
      ]);
      const trimmed = out.trim();
      if (!trimmed) return rankAndSuggest([], null);
      return printersFromBridgeJson(JSON.parse(trimmed));
    } catch (e) {
      logLine(
        "Windows ListOnly helper failed, falling back to WMI:",
        e instanceof Error ? e.message : e,
      );
    }
  }

  const ps = `
$ProgressPreference = 'SilentlyContinue'
$WarningPreference = 'SilentlyContinue'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
$OutputEncoding = [Console]::OutputEncoding
$rows = @()
try {
  $rows = @(Get-WmiObject -Class Win32_Printer -ErrorAction Stop)
} catch {
  try { $rows = @(Get-Printer -ErrorAction Stop) } catch { $rows = @() }
}
$parts = @()
$suggested = $null
$defaultName = $null
function Esc([string]$s) {
  if ($null -eq $s) { return '' }
  return $s.Replace('\\','\\\\').Replace('"','\\"')
}
foreach ($p in $rows) {
  $name = [string]$p.Name
  if (-not $name) { continue }
  $port = [string]$p.PortName
  $def = $false
  try { $def = [bool]$p.Default } catch { }
  if ($def) { $defaultName = $name }
  $blob = ($name + ' ' + $port).ToLower()
  $lt = $blob -match 'caysn|xprinter|epson|pos.?80|thermal|receipt|xp-?\\d+|usb.?print|generic.?/?\\s*text|usb\\d+|com\\d+'
  $noise = $blob -match 'fax|onenote|print to pdf|xps'
  if ($lt -and -not $suggested) { $suggested = $name }
  $defJson = 'false'
  if ($def) { $defJson = 'true' }
  $ltJson = 'false'
  if ($lt -and -not $noise) { $ltJson = 'true' }
  $parts += ('{"name":"' + (Esc $name) + '","uri":"' + (Esc $port) + '","isDefault":' + $defJson + ',"likelyThermal":' + $ltJson + '}')
}
$arr = '[' + ([string]::Join(',', $parts)) + ']'
$sug = 'null'
if ($suggested) { $sug = '"' + (Esc $suggested) + '"' }
$defj = 'null'
if ($defaultName) { $defj = '"' + (Esc $defaultName) + '"' }
Write-Output ('{"ok":true,"platform":"win32","printers":' + $arr + ',"suggested":' + $sug + ',"defaultName":' + $defj + '}')
`.trim();

  let out;
  try {
    out = await runCmd("powershell.exe", [
      "-NoProfile",
      "-NonInteractive",
      "-ExecutionPolicy",
      "Bypass",
      "-Command",
      ps,
    ]);
  } catch (e) {
    throw new Error(
      e instanceof Error
        ? e.message
        : "PowerShell could not list printers. Is the Print Spooler running?",
    );
  }

  const trimmed = out.trim();
  if (!trimmed) return rankAndSuggest([], null);

  try {
    return printersFromBridgeJson(JSON.parse(trimmed));
  } catch {
    throw new Error(
      "Could not parse Windows printer list from PowerShell. Try restarting the Print Spooler service.",
    );
  }
}

async function listPrinters() {
  if (IS_WIN) return listWindowsPrinters();
  if (IS_UNIX) return listCupsPrinters();
  throw new Error(`Unsupported platform: ${PLATFORM}`);
}

function sendCups(name, data) {
  return new Promise((resolve, reject) => {
    if (!LP_BIN) {
      reject(
        new Error(
          "CUPS lp not found. On Linux install cups. On macOS it is built-in.",
        ),
      );
      return;
    }
    const file = join(tmpdir(), `kiosk-escpos-${process.pid}-${Date.now()}.bin`);
    writeFile(file, data)
      .then(() => {
        const child = spawn(
          LP_BIN,
          [
            "-d",
            name,
            "-o",
            "raw",
            "-o",
            "document-format=application/vnd.cups-raw",
            file,
          ],
          { stdio: ["ignore", "pipe", "pipe"] },
        );
        let stderr = "";
        child.stderr.on("data", (c) => {
          stderr += c.toString();
        });
        child.on("error", reject);
        child.on("close", (code) => {
          unlink(file).catch(() => undefined);
          if (code === 0) resolve();
          else
            reject(
              new Error(
                stderr.trim() ||
                  `lp exited ${code} for queue "${name}" (check lpstat -v)`,
              ),
            );
        });
      })
      .catch(reject);
  });
}

/**
 * Always materialize the v5 print script (embedded in this bridge) so an old
 * install folder missing windows-raw-print.ps1 still gets the fixed engine.
 */
async function materializeWindowsRawPrintPs1() {
  const beside = join(SCRIPT_DIR, "windows-raw-print.ps1");
  let source = WINDOWS_RAW_PRINT_PS1;
  try {
    if (existsSync(beside)) {
      const disk = readFileSync(beside, "utf8");
      if (disk.includes("v5-bypass-epson")) source = disk;
    }
  } catch {
    // use embedded
  }
  const helper = join(
    tmpdir(),
    `palmart-windows-raw-print-${PRINT_ENGINE}.ps1`,
  );
  await writeFile(helper, source, "utf8");
  return helper;
}

/**
 * Send RAW bytes to a Windows printer (port/share first; spooler skipped for Epson).
 */
async function sendWindowsRaw(name, data) {
  const printer = String(name || "").trim();
  if (!printer) {
    throw new Error("Printer name is empty.");
  }
  const file = join(
    tmpdir(),
    `kiosk-escpos-${process.pid}-${Date.now()}.bin`,
  );
  await writeFile(file, data);
  const helper = await materializeWindowsRawPrintPs1();
  if (!helper || !existsSync(helper)) {
    throw new Error("Failed to prepare windows-raw-print.ps1.");
  }
  if (!existsSync(file)) {
    throw new Error("Failed to write temp print file.");
  }

  try {
    await runCmd("powershell.exe", [
      "-NoProfile",
      "-NonInteractive",
      "-ExecutionPolicy",
      "Bypass",
      "-File",
      helper,
      "-PrinterName",
      printer,
      "-FilePath",
      file,
    ]);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    throw new Error(
      msg.trim() || `Windows raw print failed for "${printer}"`,
    );
  } finally {
    unlink(file).catch(() => undefined);
  }
}

/** ESC/POS GS r 2. Bit 0 of the reply is drawer-kick pin 3. */
const DRAWER_STATUS = Buffer.from([0x1d, 0x72, 0x02]);
const STATUS_TIMEOUT_MS = 1_200;
const QUEUE_ENDPOINT_TTL_MS = 60_000;
const queueEndpoints = new Map();

/** A CUPS or Windows queue that is really a network printer, so the switch can be read. */
function endpointFromQueueUri(uri) {
  const text = String(uri || "").trim();
  const socket = /^(?:socket|tcp):\/\/([^/:]+)(?::(\d+))?/i.exec(text);
  if (socket) return endpointOf(socket[1], socket[2]);
  const windowsIp = /^IP_(\d{1,3}(?:\.\d{1,3}){3})(?::(\d+))?$/i.exec(text);
  if (windowsIp) return endpointOf(windowsIp[1], windowsIp[2]);
  const bareIp = /^(\d{1,3}(?:\.\d{1,3}){3})(?::(\d+))?$/.exec(text);
  if (bareIp) return endpointOf(bareIp[1], bareIp[2]);
  return null;
}

function endpointOf(host, portRaw) {
  if (!host || !HOST_RE.test(host)) return null;
  const port = Number(portRaw);
  return { host, port: Number.isInteger(port) && port > 0 && port <= 65535 ? port : DEFAULT_RAW_PORT };
}

async function resolveQueueEndpoint(name) {
  const cached = queueEndpoints.get(name);
  if (cached && Date.now() - cached.at < QUEUE_ENDPOINT_TTL_MS) return cached.endpoint;
  let endpoint = null;
  try {
    const listed = await listPrinters();
    const row = listed.printers.find((printer) => printer.name === name);
    endpoint = row ? endpointFromQueueUri(row.uri) : null;
  } catch {
    endpoint = null;
  }
  queueEndpoints.set(name, { endpoint, at: Date.now() });
  return endpoint;
}

async function replyDrawerStatus(res, host, port) {
  try {
    const status = await readDrawerStatus(host, port);
    send(res, 200, { readable: true, pinHigh: status.pinHigh, raw: status.raw }, "application/json");
  } catch (e) {
    logLine("Drawer status unreadable:", e instanceof Error ? e.message : e);
    send(res, 200, { readable: false, reason: "timeout" }, "application/json");
  }
}

function readDrawerStatus(host, port) {
  return new Promise((resolve, reject) => {
    const socket = createConnection({ host, port });
    let settled = false;
    const finish = (err, value) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      if (err) reject(err);
      else resolve(value);
    };
    socket.setTimeout(STATUS_TIMEOUT_MS, () => {
      finish(new Error(`Timed out reading drawer status from ${host}:${port}`));
    });
    socket.on("connect", () => {
      socket.write(DRAWER_STATUS, (err) => {
        if (err) finish(err);
      });
    });
    socket.on("data", (buf) => {
      if (!buf || buf.length < 1) return;
      const raw = buf[0];
      finish(null, { raw, pinHigh: (raw & 0x01) === 1 });
    });
    socket.on("error", (err) => finish(err));
  });
}

function sendNetworkRaw(host, port, data) {
  return new Promise((resolve, reject) => {
    const socket = createConnection({ host, port }, () => {
      socket.write(data, (err) => {
        if (err) {
          socket.destroy();
          reject(err);
          return;
        }
        // Short jobs (the drawer pulse) are discarded if the socket closes
        // before the printer reads them.
        const holdMs = data.length < 128 ? 200 : 0;
        setTimeout(() => socket.end(() => resolve()), holdMs);
      });
    });
    socket.setTimeout(8_000, () => {
      socket.destroy();
      reject(new Error(`Timed out connecting to ${host}:${port}`));
    });
    socket.on("error", reject);
  });
}

async function sendRaw(name, data) {
  if (IS_WIN) return sendWindowsRaw(name, data);
  if (IS_UNIX) return sendCups(name, data);
  throw new Error(`Unsupported platform: ${PLATFORM}`);
}

function parsePort(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 1 || n > 65535) return DEFAULT_RAW_PORT;
  return Math.trunc(n);
}

// ── Self-update (installed macOS / Linux helpers) ────────────────────────────────────
//
// The helper keeps itself current so nobody at a till has to download an update.
//
// What it will run is decided here and nowhere else:
//   - The source is one fixed HTTPS origin (the platform's own site). It is never taken
//     from a request: any web page can reach this server, so a page-supplied URL would let
//     any site run code on the till. Redirects are refused.
//   - Only the file(s) below are ever replaced, each checked against the size and
//     SHA-256 the manifest lists, and the new copy must start (`--self-test`) before it
//     is put in place. The previous files are kept as *.previous.
//   - It only happens for a copy the installer put in ~/.palmart/till-print-bridge and that
//     launchd or systemd is keeping alive, because the update finishes by exiting and
//     being restarted. A copy run by hand (or from a source checkout) never rewrites itself.
// TILL_PRINT_BRIDGE_NO_UPDATE=1 turns it off.

const UPDATE_FILES = ["till-print-bridge.mjs"];
const UPDATE_MAX_BYTES = 2_000_000;
const UPDATE_EVERY_MS = 6 * 60 * 60 * 1000;
const SELF_TEST = process.argv.includes("--self-test");

function resolveUpdateOrigin() {
  const fixed = "https://kiosk.ke";
  const override = (process.env.TILL_PRINT_BRIDGE_UPDATE_ORIGIN || "").trim().replace(/\/+$/, "");
  if (!override) return fixed;
  // For tests on this computer only: the one override accepted is this computer itself.
  if (/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(override)) return override;
  return fixed;
}
const UPDATE_ORIGIN = resolveUpdateOrigin();

const INSTALLED_COPY =
  IS_UNIX && SCRIPT_DIR === join(homedir(), ".palmart", "till-print-bridge");
// Set by the installers in the launchd plist / systemd unit, and by nothing else: a shell
// can inherit systemd's own markers, and a copy started by hand would not be restarted.
const SUPERVISED = process.env.TILL_PRINT_BRIDGE_SUPERVISED === "1";
const SELF_UPDATE =
  !SELF_TEST &&
  typeof fetch === "function" &&
  process.env.TILL_PRINT_BRIDGE_NO_UPDATE !== "1" &&
  (process.env.TILL_PRINT_BRIDGE_SELF_UPDATE === "1" || (INSTALLED_COPY && SUPERVISED));

function sha256Hex(buf) {
  return createHash("sha256").update(buf).digest("hex");
}

function installedHash(name) {
  try {
    return sha256Hex(readFileSync(join(SCRIPT_DIR, name)));
  } catch {
    return "";
  }
}

/** Short fingerprint of the running helper, reported by /health. */
const BUILD = installedHash("till-print-bridge.mjs").slice(0, 12);

/**
 * The manifest's entries for the files we replace, or null if one is missing or malformed.
 * Other entries are ignored: the manifest still lists the Windows script for helpers
 * installed when the macOS / Linux packages carried it.
 */
function readUpdateList(manifest) {
  const files = manifest?.selfUpdate?.files;
  if (!Array.isArray(files)) return null;
  const out = [];
  for (const name of UPDATE_FILES) {
    const entry = files.find((f) => f && f.name === name);
    if (
      !entry ||
      typeof entry.sha256 !== "string" ||
      !/^[0-9a-f]{64}$/.test(entry.sha256) ||
      !Number.isInteger(entry.bytes) ||
      entry.bytes <= 0 ||
      entry.bytes > UPDATE_MAX_BYTES
    ) {
      return null;
    }
    out.push({ name, sha256: entry.sha256, bytes: entry.bytes });
  }
  return out;
}

async function fetchUpdateBytes(path) {
  const res = await fetch(`${UPDATE_ORIGIN}${path}`, {
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${path}`);
  const declared = Number(res.headers.get("content-length") || 0);
  if (declared > UPDATE_MAX_BYTES) throw new Error(`${path} is too large`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > UPDATE_MAX_BYTES) throw new Error(`${path} is too large`);
  return buf;
}

function runSelfTest(file) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [file, "--self-test"], {
      stdio: "ignore",
      env: { ...process.env, TILL_PRINT_BRIDGE_LOG: "" },
    });
    const timer = setTimeout(() => child.kill("SIGKILL"), 20_000);
    child.on("error", () => {
      clearTimeout(timer);
      resolve(false);
    });
    child.on("exit", (code) => {
      clearTimeout(timer);
      resolve(code === 0);
    });
  });
}

let updateBusy = false;
let lastUpdateCheckAt = 0;
let lastWorkAt = 0;
let workInFlight = 0;

// A new build has to prove itself. The swap leaves a marker; a helper that stays up for a
// minute removes it. If the helper instead starts three times with the marker still there,
// the build is crashing after start-up (the one thing --self-test cannot see): the previous
// files are put back and that build is never fetched again.
const UPDATE_MARKER = join(SCRIPT_DIR, ".update-pending");
const UPDATE_SKIP = join(SCRIPT_DIR, ".update-skip");

function restorePrevious(names) {
  for (const name of names) {
    const live = join(SCRIPT_DIR, name);
    if (existsSync(`${live}.previous`)) {
      writeFileSync(live, readFileSync(`${live}.previous`));
    }
  }
}

function guardAgainstBadUpdate() {
  if (!SELF_UPDATE || !existsSync(UPDATE_MARKER)) return;
  let marker;
  try {
    marker = JSON.parse(readFileSync(UPDATE_MARKER, "utf8"));
  } catch {
    marker = {};
  }
  const boots = (Number(marker.boots) || 0) + 1;
  const names = (Array.isArray(marker.files) ? marker.files : []).filter((n) =>
    UPDATE_FILES.includes(n),
  );
  if (boots < 3) {
    writeFileSync(UPDATE_MARKER, JSON.stringify({ ...marker, files: names, boots }));
    setTimeout(() => rmSync(UPDATE_MARKER, { force: true }), 60_000).unref();
    return;
  }
  logLine("Self-update: the new build keeps stopping. Putting the previous one back.");
  writeFileSync(UPDATE_SKIP, installedHash("till-print-bridge.mjs"));
  restorePrevious(names);
  rmSync(UPDATE_MARKER, { force: true });
  process.exit(75);
}

/** @returns {Promise<"off"|"busy"|"current"|"updated"|"failed">} */
async function checkForUpdate() {
  if (!SELF_UPDATE) return "off";
  if (updateBusy) return "busy";
  updateBusy = true;
  lastUpdateCheckAt = Date.now();
  const stage = join(SCRIPT_DIR, ".update-stage");
  try {
    const manifest = JSON.parse(
      (await fetchUpdateBytes("/downloads/till-print-bridge-manifest.json")).toString("utf8"),
    );
    const list = readUpdateList(manifest);
    if (!list) {
      logLine("Self-update: the manifest lists no update for this helper.");
      return "current";
    }
    const stale = list.filter((f) => installedHash(f.name) !== f.sha256);
    if (stale.length === 0) return "current";
    const offered = list.find((f) => f.name === "till-print-bridge.mjs")?.sha256;
    if (existsSync(UPDATE_SKIP) && readFileSync(UPDATE_SKIP, "utf8").trim() === offered) {
      logLine("Self-update: this build was tried and put back. Waiting for a newer one.");
      return "current";
    }

    // Build a complete copy beside the live one and prove it starts.
    await rm(stage, { recursive: true, force: true });
    await mkdir(stage, { recursive: true });
    for (const f of list) {
      const dest = join(stage, f.name);
      if (!stale.includes(f)) {
        await copyFile(join(SCRIPT_DIR, f.name), dest);
        continue;
      }
      const buf = await fetchUpdateBytes(`/downloads/till-print-bridge/${f.name}`);
      if (buf.length !== f.bytes || sha256Hex(buf) !== f.sha256) {
        throw new Error(`${f.name} does not match the manifest`);
      }
      await writeFile(dest, buf, { mode: 0o755 });
    }
    if (!(await runSelfTest(join(stage, "till-print-bridge.mjs")))) {
      throw new Error("the new helper did not pass its start-up test");
    }

    // Do not cut a receipt in half: wait until nothing is printing and the till has been
    // quiet for 15 seconds, up to two minutes.
    for (
      let i = 0;
      i < 24 && (workInFlight > 0 || Date.now() - lastWorkAt < 15_000);
      i++
    ) {
      await new Promise((r) => setTimeout(r, 5_000));
    }

    const names = stale.map((f) => f.name);
    for (const name of names) {
      const live = join(SCRIPT_DIR, name);
      await copyFile(live, `${live}.previous`);
    }
    try {
      for (const name of names) {
        await rename(join(stage, name), join(SCRIPT_DIR, name));
      }
    } catch (e) {
      // Never leave a new file beside an old one: put every file back.
      restorePrevious(names);
      throw e;
    }
    writeFileSync(UPDATE_MARKER, JSON.stringify({ files: names, boots: 0 }));
    await rm(stage, { recursive: true, force: true });
    logLine(`Self-update: installed ${names.join(", ")}. Restarting.`);
    // Let a request that slipped in finish, then leave. Non-zero so systemd
    // (Restart=on-failure) restarts it too; launchd restarts either way.
    server.close(() => process.exit(75));
    setTimeout(() => process.exit(75), 5_000).unref();
    return "updated";
  } catch (e) {
    logLine("Self-update failed:", e instanceof Error ? e.message : String(e));
    await rm(stage, { recursive: true, force: true }).catch(() => {});
    return "failed";
  } finally {
    updateBusy = false;
  }
}

const server = createServer(async (req, res) => {
  if (req.method === "OPTIONS") {
    send(res, 204, "");
    return;
  }

  const url = req.url?.split("?")[0] ?? "/";

  // Takes no input: it only asks this helper to look at its fixed update source now.
  if (req.method === "POST" && (url === "/update/check" || url === "/update/check/")) {
    const due = SELF_UPDATE && Date.now() - lastUpdateCheckAt > 60_000;
    if (due) void checkForUpdate();
    send(res, 202, { ok: true, selfUpdate: SELF_UPDATE, checking: due }, "application/json");
    return;
  }
  if (req.method === "POST") {
    lastWorkAt = Date.now();
    workInFlight += 1;
    res.once("close", () => {
      workInFlight -= 1;
      lastWorkAt = Date.now();
    });
  }

  if (req.method === "GET" && (url === "/health" || url === "/health/")) {
    send(
      res,
      200,
      {
        ok: true,
        platform: PLATFORM,
        cups: IS_UNIX ? Boolean(LP_BIN) : false,
        lpstat: IS_UNIX ? Boolean(LPSTAT_BIN) : false,
        spooler: IS_WIN,
        powershell: IS_WIN,
        networkRaw: true,
        printEngine: IS_WIN ? PRINT_ENGINE : "cups-or-network",
        ...(IS_WIN ? { listEngine: "usb-pnp-v2" } : {}),
        drawerSwitch: "queue",
        selfUpdate: SELF_UPDATE,
        build: BUILD,
        port: PORT,
      },
      "application/json",
    );
    return;
  }

  if (req.method === "GET" && (url === "/printers" || url === "/printers/")) {
    try {
      const listed = await listPrinters();
      send(
        res,
        200,
        { ok: true, platform: PLATFORM, ...listed },
        "application/json",
      );
    } catch (e) {
      send(res, 502, e instanceof Error ? e.message : String(e));
    }
    return;
  }

  if (req.method === "POST" && (url === "/drawer/status" || url === "/drawer/status/")) {
    const netHost = req.headers["x-printer-host"]?.trim() || "";
    const netPort = parsePort(req.headers["x-printer-port"]);
    const cups = req.headers["x-printer-cups-name"]?.trim() || "";
    if (netHost) {
      if (!HOST_RE.test(netHost)) {
        send(res, 400, "Invalid X-Printer-Host");
        return;
      }
      await replyDrawerStatus(res, netHost, netPort);
      return;
    }
    if (cups) {
      const endpoint = await resolveQueueEndpoint(cups);
      if (endpoint) {
        await replyDrawerStatus(res, endpoint.host, endpoint.port);
        return;
      }
    }
    send(
      res,
      200,
      { readable: false, reason: cups ? "queue" : "no-printer" },
      "application/json",
    );
    return;
  }

  if (
    req.method === "POST" &&
    (url === "/print" ||
      url === "/print/" ||
      url === "/drawer/kick" ||
      url === "/drawer/kick/")
  ) {
    const isDrawerKick = url === "/drawer/kick" || url === "/drawer/kick/";
    const netHost = req.headers["x-printer-host"]?.trim() || "";
    const netPort = parsePort(req.headers["x-printer-port"]);
    const cups = req.headers["x-printer-cups-name"]?.trim() || "";

    const body = isDrawerKick ? DRAWER_KICK : await readRequest(req);
    if (!isDrawerKick && body.length === 0) {
      send(res, 400, "empty body");
      return;
    }
    if (!isDrawerKick && body.length > MAX_BODY) {
      send(res, 413, "payload too large");
      return;
    }

    try {
      if (netHost) {
        if (!HOST_RE.test(netHost)) {
          send(res, 400, "Invalid X-Printer-Host");
          return;
        }
        await sendNetworkRaw(netHost, netPort, body);
        send(
          res,
          200,
          JSON.stringify({
            ok: true,
            mode: "network",
            host: netHost,
            port: netPort,
            ...(isDrawerKick ? { drawer: true } : {}),
          }),
          "application/json",
        );
        return;
      }

      if (!cups || !isValidPrinterName(cups)) {
        send(
          res,
          400,
          "Missing or invalid X-Printer-Cups-Name (set under Branches → Receipt details, or Detect printers)",
        );
        return;
      }

      await sendRaw(cups, body);
      send(
        res,
        200,
        JSON.stringify({
          ok: true,
          mode: IS_WIN ? "windows" : "cups",
          name: cups,
          platform: PLATFORM,
          ...(isDrawerKick ? { drawer: true } : {}),
        }),
        "application/json",
      );
    } catch (e) {
      send(res, 502, e instanceof Error ? e.message : String(e));
    }
    return;
  }

  send(res, 404, "not found");
});

server.on("error", (err) => {
  if (err && err.code === "EADDRINUSE") {
    logLine(
      `Till Print Bridge already listening on http://${HOST}:${PORT} — exiting cleanly.`,
    );
    process.exit(0);
  }
  logLine("Till Print Bridge failed to start:", err instanceof Error ? err.message : err);
  process.exit(1);
});

if (SELF_TEST) {
  // Everything above loaded and parsed: this copy can start. Used before an update is
  // put in place. Does not open the port.
  console.log("self-test ok");
  process.exit(0);
}

guardAgainstBadUpdate();

server.listen(PORT, HOST, () => {
  if (SELF_UPDATE) {
    logLine(`Self-update: on, from ${UPDATE_ORIGIN} (build ${BUILD})`);
    setTimeout(() => void checkForUpdate(), 45_000).unref();
    setInterval(() => void checkForUpdate(), UPDATE_EVERY_MS).unref();
  }
  logLine(`Till Print Bridge listening on http://${HOST}:${PORT}`);
  logLine(`Platform: ${PLATFORM}`);
  if (IS_UNIX) {
    logLine(`CUPS lp: ${LP_BIN ?? "NOT FOUND"}`);
    logLine(`CUPS lpstat: ${LPSTAT_BIN ?? "NOT FOUND"}`);
  } else if (IS_WIN) {
    logLine("Windows: PowerShell WMI / USB auto-queue / WritePrinter (RAW)");
  }
  logLine("Network ESC/POS: X-Printer-Host (+ optional X-Printer-Port, default 9100)");
  logLine("Cash drawer: POST /drawer/kick and POST /drawer/status (same printer headers as /print)");
  if (LOG_FILE) {
    logLine(`Logging to ${LOG_FILE}`);
  } else if (IS_WIN) {
    logLine("Installed via Windows installer? It runs hidden at logon — no console needed.");
  } else {
    logLine("Leave this process running while using cloud cashier (or use the OS installer / autostart).");
  }
});
