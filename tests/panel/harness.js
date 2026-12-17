// Runs the panel's real script in a simulated page (jsdom) with a fake Premiere and a fake helper.
// It can't tell how things look or what real Premiere does, but it catches code mistakes and checks
// the panel's own logic: pasting, progress, color labels, the queue guard, the details window...
// Run: cd tests/panel && npm install && npm test
const fs = require("fs");
const { JSDOM } = require("jsdom");
const path = require("path");
const ROOT = path.join(__dirname, "..", "..", "uxp-panel") + path.sep;
const html = fs.readFileSync(ROOT + "index.html", "utf8").replace(/<script src="index.js"><\/script>/, "");
const src = fs.readFileSync(ROOT + "index.js", "utf8");

const calls = []; // what the fake Premiere was asked to do
const fetchLog = [];
let failures = 0;
const check = (name, ok, extra) => { console.log((ok ? "PASS " : "FAIL ") + name + (extra && !ok ? "  -> " + extra : "")); if (!ok) failures++; };

const dom = new JSDOM(html, { runScripts: "outside-only", pretendToBeVisual: true, url: "http://localhost/" });
const w = dom.window;

// ---- fake Premiere ----
function mkItem(name, extra = {}) {
  const it = { name, labelIndex: 0, createSetColorLabelAction(i) { return { kind: "label", item: it, i }; }, getColorLabelIndex() { return it.labelIndex; }, getItems: async () => it.children || [], ...extra };
  return it;
}
const rootItem = mkItem("Root", { children: [] });
rootItem.createBinAction = (name) => ({ run() { rootItem.children.push(mkItem(name, { children: [] })); } });
const sequences = [];
const project = {
  name: "TestProj", path: "/tmp/TestProj/TestProj.prproj",
  getRootItem: async () => rootItem,
  getSequences: async () => sequences,
  getActiveSequence: async () => sequences[sequences.length - 1],
  setActiveSequence: async (q) => { calls.push("setActiveSequence " + q.name); },
  lockedAccess: (fn) => fn(),
  executeTransaction: (fn) => { const actions = []; fn({ addAction: (a) => actions.push(a) }); for (const a of actions) if (a && a.kind === "label") { a.item.labelIndex = a.i; calls.push("label " + a.item.name + "=" + a.i); } else if (a && a.run) a.run(); return true; },
  importFiles: async (paths, sup, bin) => { for (const p of paths) { const n = p.split("/").pop().replace(/\.[^.]+$/, ""); const it = mkItem(n); (bin.children = bin.children || []).push(it); } return true; },
  createSequence: async (name) => { calls.push("createSequence " + name); return mkSeq(name, { fps: 29.97, size: "1920x1080", display: 102 }); },
  createSequenceWithPresetPath: async (name, path) => { calls.push("createSequenceWithPresetPath " + name + " " + path); if (project.presetMode === "throw") throw new Error("nope"); const x = fs.readFileSync(path, "utf8"); const fps = { 4233600000: 60, 8467200000: 30, 4237833600: 59.94 }[x.match(/<VideoFrameRate>(\d+)/)[1]]; const sz = x.match(/<VideoFrameSize>0,0,(\d+),(\d+)/); return mkSeq(name, { fps, size: sz[1] + "x" + sz[2], display: Number(x.match(/<VideoTimeDisplay>(\d+)/)[1]) }); },
};
const mkParam = (name) => ({ displayName: name, createKeyframe: (v) => ({ v }), createSetValueAction: (k) => ({ run() { calls.push("param " + name + "=" + JSON.stringify(k.v)); } }) });
const motion = { getMatchName: async () => "AE.ADBE Motion", getParamCount: () => 11, getParam: (i) => mkParam(["Position", "Scale", "x", "x", "x", "x", "x", "Crop Left", "Crop Top", "Crop Right", "Crop Bottom"][i]), getDisplayName: async () => "Motion" };
const mkTrackItem = (name) => ({ name, getComponentChain: async () => ({ getComponentCount: () => 1, getComponentAtIndex: () => motion, createAppendComponentAction: () => ({ run() {} }) }), createSetNameAction: () => ({ run() {} }) });
function mkSeq(name, st) {
  const q = { name, st, tracks: [[], []], getSettings: async () => ({ getVideoFrameRect: async () => ({ width: Number(q.st.size.split("x")[0]), height: Number(q.st.size.split("x")[1]) }), getVideoFrameRate: async () => ({ value: q.st.fps }), setVideoFrameRect: async (r) => { q.st.size = r.width + "x" + r.height; calls.push("setVideoFrameRect"); }, setVideoFrameRate: async (r) => { q.st.fps = r.value; calls.push("setVideoFrameRate"); }, createSetSettingsAction: 0 }), getSequenceVideoTimeDisplayFormat: async () => q.st.display, createSetSettingsAction: () => ({ run() {} }), getVideoTrackCount: async () => 3, getVideoTrack: async () => ({ getTrackItems: () => [mkTrackItem('v')] }), getAudioTrack: async () => ({ getTrackItems: () => (q.audioGone ? [] : [mkTrackItem('a')]) }) };
  sequences.push(q); return q;
}
const events = {}; // what the panel listens for in the fake Premiere
const ppro = {
  Project: { getActiveProject: async () => project },
  ProjectUtils: { getProjectViewIds: async () => [], getProjectFromViewId: async () => project },
  FolderItem: { cast: (x) => x },
  RectF: function () {}, FrameRate: { createWithValue: (v) => ({ value: v }) },
  Constants: { SequenceEvent: { ACTIVATED: 'activated', CLOSED: 'closed' }, ExportType: { QUEUE_TO_AME: 2 }, VideoDisplayFormatType: { FPS_23_976: 110, FPS_25: 101, FPS_29_97: 102, FPS_29_97_NON_DROP: 103, FRAMES: 109 }, TrackItemType: { CLIP: 1 }, MediaType: { VIDEO: 1, AUDIO: 2 } },
  EventManager: { addGlobalEventListener: (name, fn) => { (events[name] = events[name] || []).push(fn); } },
  EncoderManager: { getManager: () => ({ isAMEInstalled: true, exportSequence: async () => true }) },
  TickTime: { createWithSeconds: (x) => x },
  SequenceEditor: { getEditor: (q) => ({ createInsertProjectItemAction: (item, t, v, a) => ({ run() { calls.push(`insert ${item.name} at ${t} V${v} A${a}`); } }), createOverwriteItemAction: (item, t, v) => ({ run() { calls.push(`pill ${item.name} at ${t} V${v}`); } }), createRemoveItemsAction: () => ({ run() { q.audioGone = true; } }) }) },
  TrackItemSelection: { createEmptySelection: (cb) => cb({ addItem() {} }) },
  VideoFilterFactory: { createComponent: async () => ({}) },
  PointF: function (x, y) { this.x = x; this.y = y; },
};

// ---- fake helper ----
const clipboard = [];
w.fetch = async (url, opts = {}) => {
  const u = String(url).replace("http://localhost:8934", ""); fetchLog.push((opts.method || "GET") + " " + u);
  const json = (obj, ok = true) => ({ ok, json: async () => obj });
  if (u === "/ping") return json({ ok: true, version: "9.9.9", stale: false });
  if (u === "/ambassadors") return json({ logins: [] });
  if (u.startsWith("/streamer")) return json({ name: "Whoever", others: [] });
  if (u.startsWith("/check-url")) return json({ ok: true });
  if (u === "/sequence-preset") { const b = JSON.parse(opts.body); const { writePreset } = require(path.join(__dirname, "..", "..", "server", "sequencePreset.js")); return json({ path: writePreset(b, require("os").tmpdir() + "/cns-panel-test-presets") }); }
  if (u === "/clipboard-write") { clipboard.push(JSON.parse(opts.body).text); return json({ ok: true }); }
  if (u === "/clipboard-links") return json({ links: [], firstLine: "" });
  if (u === "/health") return json({ rows: [{ level: "ok", label: "yt-dlp", detail: "fine" }] });
  if (u === "/prepare") return json({ folders: { sourceFootage: "01 Source Footage", pills: "02 Pills", sfx: "03 SFX", gfx: "04 GFX", renders: "05 Renders" }, sfxFiles: [], styleFiles: [] });
  if (u === "/process") { w.__jobs = w.__jobs || {}; const body = JSON.parse(opts.body); w.__jobs.j1 = body; return json({ jobId: "j1" }); }
  if (u.startsWith("/status/")) {
    const body = w.__jobs.j1; const clips = body.clips.map((c, i) => { const name = c.url.match(/twitch\.tv\/([^/]+)\//)[1]; return { url: c.url, filePath: `/tmp/TestProj/01 Source Footage/${name} ${i + 1}.mp4`, displayName: name, number: i + 1, srcWidth: 1920, srcHeight: 1080, fps: 60, durationSeconds: 20, facecam: { found: false, reason: "no face seen consistently" }, captions: { found: false }, pill: { path: `/tmp/TestProj/02 Pills/${name}.mov`, name, login: name } }; });
    return json({ status: "done", log: ["Clip 1/2: Reading clip info…", "Clip 2/2: Reading clip info…", "Done."], manifest: { clips, folders: { sourceFootage: "01 Source Footage", pills: "02 Pills", sfx: "03 SFX", gfx: "04 GFX", renders: "05 Renders" }, sfxFiles: [], styleFiles: [], nameCounts: {} } });
  }
  return json({}, false);
};
w.require = (name) => { if (name === "premierepro") return ppro; if (name === "uxp") return { host: { version: "26.5.1" }, versions: { plugin: "9.9.9" }, entrypoints: { setup() {} } }; if (name === "os") return { platform: () => "darwin" }; throw new Error("no module " + name); };
w.console = console;

w.eval(src + "\n;window.__t = { cards, collectSequences, collectStreamerNames, handlePaste, renderSettings, setView, labelFor, streamerLabels, buildSequence, createSequenceFromPreset, onSetupClick, queueRunning: () => queueRunning, DIMENSIONS, doneLine, addSequenceCard, rowsInfo: () => cards.map((c) => c.rows.length), get defaultDim() { return defaultDim; }, queueKey, refreshQueueUi, facecamTransform, queueState: { get selected() { return queueSelected; }, set touched(v) { queueTouched = v; }, get touched() { return queueTouched; } } };");
const T = w.__t;
module.exports = { events, w, T, project, sequences, calls, fetchLog, clipboard, check, ppro, rootItem, mkItem, done: () => { console.log(failures ? failures + " FAILED" : "all passed"); process.exit(failures ? 1 : 0); } };
