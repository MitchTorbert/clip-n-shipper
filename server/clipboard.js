// Reads the clip links out of what's on the clipboard.
//
// A list copied from a spreadsheet often shows "LINK" (or a title) in each cell, with the
// address hidden behind it. A text box only ever receives the visible words, but the
// clipboard also carries a formatted (HTML) copy that still has every address. The panel
// asks for these right after something is pasted into a link box.
//
// Only clip links are ever returned: nothing else on the clipboard leaves this file.

const { execFile } = require("child_process");

const CLIP_PATTERNS = [
  /twitch\.tv\/[^\/]+\/clip\/[^\/?&#]+/i,
  /clips\.twitch\.tv\/[^\/?&#]+/i,
  /(?:x|twitter)\.com\/[^\/?#]+\/status\/\d+/i,
  /(?:youtube\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|live\/|embed\/)|youtu\.be\/)[A-Za-z0-9_-]{11}/i,
];
const isClipUrl = (url) => /^https?:\/\//i.test(url) && CLIP_PATTERNS.some((re) => re.test(url));

function decodeEntities(s) {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (m, n) => String.fromCharCode(Number(n)));
}

// Addresses behind the links in the formatted copy, in the order they appear. Excel and most
// apps use <a href>; Google Sheets sometimes uses a data-sheets-hyperlink attribute instead.
function linksFromHtml(html) {
  const out = [];
  const re = /<(?:a|td|span|div)\b[^>]*?\s(href|data-sheets-hyperlink)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
  let m;
  while ((m = re.exec(html))) {
    const url = decodeEntities(m[2] !== undefined ? m[2] : m[3]).replace(/\s+/g, "");
    if (!isClipUrl(url)) continue;
    if (out[out.length - 1] === url) continue; // the same cell marked both ways
    out.push(url);
  }
  return out;
}

// Plain addresses typed out in the text, even when they've been run together.
function linksFromText(text) {
  return String(text)
    .split(/(?=https?:\/\/)/i)
    .map((part) => (part.match(/^https?:\/\/[^\s<>"'()\[\]]+/i) || [""])[0])
    .filter(isClipUrl);
}

function parseClipboard({ html = "", text = "" }) {
  const fromHtml = linksFromHtml(html);
  const fromText = linksFromText(text);
  const links = fromHtml.length >= fromText.length ? fromHtml : fromText;
  // The first visible line, so the panel can tell this clipboard is what was just pasted.
  const firstLine = (String(text).split(/[\r\n\t]+/).map((l) => l.trim()).find(Boolean) || "").slice(0, 200);
  return { links: links.slice(0, 100), firstLine: links.length ? firstLine : "" };
}

// macOS: ask AppKit for the HTML and plain-text copies. (`pasteboard` is only for testing.)
const MAC_SCRIPT = `
ObjC.import('AppKit');
function run(argv) {
  const pb = argv[0] ? $.NSPasteboard.pasteboardWithName(argv[0]) : $.NSPasteboard.generalPasteboard;
  const get = (type) => {
    const s = pb.stringForType(type);
    return s.isNil() ? '' : ObjC.unwrap(s);
  };
  return JSON.stringify({ html: get('public.html'), text: get('public.utf8-plain-text') });
}`;

const WINDOWS_SCRIPT = [
  "Add-Type -AssemblyName System.Windows.Forms",
  "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8",
  "$h = [System.Windows.Forms.Clipboard]::GetText([System.Windows.Forms.TextDataFormat]::Html)",
  "$t = [System.Windows.Forms.Clipboard]::GetText()",
  "@{ html = $h; text = $t } | ConvertTo-Json -Compress",
].join("; ");

function readRaw(platform = process.platform, pasteboard) {
  const [file, args] =
    platform === "win32"
      ? ["powershell.exe", ["-NoProfile", "-NonInteractive", "-STA", "-Command", WINDOWS_SCRIPT]]
      : ["/usr/bin/osascript", ["-l", "JavaScript", "-e", MAC_SCRIPT, ...(pasteboard ? [pasteboard] : [])]];
  return new Promise((resolve, reject) => {
    execFile(file, args, { timeout: 10000, maxBuffer: 8 * 1024 * 1024, windowsHide: true }, (err, stdout) => {
      if (err) return reject(err);
      try {
        resolve(JSON.parse(stdout));
      } catch (e) {
        reject(new Error("couldn't read the clipboard"));
      }
    });
  });
}

async function clipboardLinks(pasteboard) {
  if (process.platform !== "darwin" && process.platform !== "win32") return { links: [], firstLine: "" };
  return parseClipboard(await readRaw(process.platform, pasteboard));
}

// Puts text on the clipboard (the panel's "Copy" buttons). The text goes to the system tool as
// an argument or on stdin, never through a shell. (`pasteboard` is only for testing.)
const MAC_WRITE_SCRIPT = `
ObjC.import('AppKit');
function run(argv) {
  const pb = argv[1] ? $.NSPasteboard.pasteboardWithName(argv[1]) : $.NSPasteboard.generalPasteboard;
  pb.clearContents;
  pb.setStringForType($(argv[0]), 'public.utf8-plain-text');
  return 'ok';
}`;
const WINDOWS_WRITE_SCRIPT = "[Console]::InputEncoding = [System.Text.Encoding]::UTF8; $t = [Console]::In.ReadToEnd(); Set-Clipboard -Value $t";

function writeClipboard(text, pasteboard) {
  const value = String(text).slice(0, 200000);
  return new Promise((resolve, reject) => {
    let child;
    if (process.platform === "win32") {
      child = execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", WINDOWS_WRITE_SCRIPT], { timeout: 10000, windowsHide: true }, (err) => (err ? reject(err) : resolve()));
      child.stdin.end(value, "utf8");
    } else if (process.platform === "darwin") {
      child = execFile("/usr/bin/osascript", ["-l", "JavaScript", "-e", MAC_WRITE_SCRIPT, value, ...(pasteboard ? [pasteboard] : [])], { timeout: 10000 }, (err) => (err ? reject(err) : resolve()));
    } else {
      reject(new Error("copying isn't supported on this system"));
    }
  });
}

module.exports = { clipboardLinks, writeClipboard, parseClipboard, linksFromHtml, linksFromText };
