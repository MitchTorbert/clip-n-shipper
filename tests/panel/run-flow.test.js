const { w, T, project, sequences, calls, fetchLog, clipboard, check, rootItem, done: finish } = require("./harness.js");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ev = (node, type) => node.dispatchEvent(new w.MouseEvent(type, { bubbles: true }));
(async () => {
  await sleep(50);
  // ---------- onClick: a slow click must not fire twice ----------
  let fired = 0; const node = w.document.createElement("div");
  w.eval("window.__oc = onClick"); w.__oc(node, () => fired++);
  ev(node, "mousedown"); await sleep(700); ev(node, "click");   // 700 ms press, like a slow click
  check("slow click fires once (was twice before)", fired === 1, fired);
  ev(node, "click"); // a click with no mouse-down before it (Premiere dropping the press) still works
  check("click alone still fires", fired === 2, fired);
  ev(node, "mousedown"); ev(node, "click");
  check("normal press fires once", fired === 3, fired);

  // ---------- pasting a list into one box ----------
  const c = T.cards[0];
  const urls = ["caseoh_", "jaharajayde", "fairygee", "zerator"].map((n) => `https://www.twitch.tv/${n}/clip/Clip${n}-abc`);
  const box = c.rows[0].input;
  const orig = w.fetch;
  w.fetch = async (u, o) => (String(u).endsWith("/clipboard-links") ? { ok: true, json: async () => ({ links: urls, firstLine: "LINK" }) } : orig(u, o));
  box.value = "   LINKLINKLINKLINK"; box.dispatchEvent(new w.Event("input", { bubbles: true }));
  await sleep(80);
  check("spreadsheet paste makes 4 rows in the same sequence", T.cards[0].rows.length === 4 && T.cards.length === 1, T.cards[0].rows.length);
  check("rows hold the right links in order", T.cards[0].rows.map((r) => r.input.value.trim().match(/twitch\.tv\/([^/]+)/)[1]).join() === "caseoh_,jaharajayde,fairygee,zerator");
  w.fetch = orig;

  // ---------- sequence creation via preset (60 fps) ----------
  const q60 = await T.buildSequence(project, { name: "Seq60", width: 1080, height: 1920 }, 60);
  check("preset path used", calls.some((x) => x.startsWith("createSequenceWithPresetPath Seq60")));
  check("no default createSequence when preset works", !calls.includes("createSequence Seq60"));
  check("no frame-rate hack needed", !calls.includes("setVideoFrameRate"));
  check("sequence is 60 fps 1080x1920 with 60 fps timecode (108)", q60.st.fps === 60 && q60.st.size === "1080x1920" && q60.st.display === 108, JSON.stringify(q60.st));
  // ---------- preset refused -> older way ----------
  project.presetMode = "throw"; calls.length = 0;
  const qf = await T.buildSequence(project, { name: "SeqFallback", width: 1080, height: 1440 }, 60);
  check("falls back to createSequence", calls.includes("createSequence SeqFallback"), calls.join(" | "));
  check("fallback sets size and rate", qf.st.size === "1080x1440" && qf.st.fps === 60, JSON.stringify(qf.st));
  project.presetMode = "";

  // ---------- full Set Up run, two streamers -> color labels, progress, done line ----------
  const d = w.document;
  // reset to a clean card with two clips by two streamers
  T.cards.slice(1).forEach(() => {});
  const card = T.cards[0];
  while (card.rows.length > 2) card.rows.pop();
  card.rows[0].input.value = "   https://www.twitch.tv/cinna/clip/AAA"; card.rows[1].input.value = "   https://www.twitch.tv/northernlion/clip/BBB";
  card.rows.forEach((r) => r.pill.on = true);
  const seenBars = [];
  const timer = setInterval(() => { if (d.getElementById("progress").style.display === "block") seenBars.push(d.getElementById("barFill").style.width); }, 1);
  calls.length = 0; sequences.length = 0;
  await T.onSetupClick();
  clearInterval(timer);
  check("run created a sequence from a preset", calls.some((x) => x.startsWith("createSequenceWithPresetPath")), calls.slice(0, 5).join(" | "));
  const labels = calls.filter((x) => x.startsWith("label "));
  check("footage of both streamers got color labels", labels.filter((x) => /cinna 1|northernlion 2/.test(x)).length === 2, labels.join(" | "));
  const colorOf = (n) => (labels.find((x) => x.startsWith("label " + n + "=")) || "").split("=")[1];
  check("pills share their streamer's color", colorOf("cinna") === colorOf("cinna 1") && colorOf("northernlion") === colorOf("northernlion 2") && colorOf("cinna") !== colorOf("northernlion"), labels.join(" | "));
  check("progress bar filled up as it went", seenBars.length > 0, seenBars.join());
  check("bar never exceeded 100%", seenBars.every((x) => parseInt(x) <= 100), seenBars.join());
  check("bar is hidden at the end", d.getElementById("progress").style.display === "none");
  const done = d.getElementById("doneLine");
  check("shows Complete line with Show details", done.style.display === "block" && /Complete/.test(done.textContent) && /Show details ⬇/.test(done.textContent), done.textContent);
  check("details window hidden until clicked", d.getElementById("report").style.display === "none");
  ev(done, "mousedown");
  check("clicking opens details", d.getElementById("report").style.display === "block" && /Hide details ⬆/.test(done.textContent), done.textContent);
  const txt = d.getElementById("report").textContent;
  check("details include versions, project, sequence timecode and color labels", /v9\.9\.9/.test(txt) && /TestProj/.test(txt) && /timecode display 108/.test(txt) && /color labels: .*=/.test(txt), txt.slice(0, 600));
  check("details include per-clip diagnostics", /1920x1080 at 60 fps/.test(txt) && /no facecam/.test(txt));
  const copyBtn = [...d.querySelectorAll("#report .btn")].find((b) => /Copy details/.test(b.textContent));
  ev(copyBtn, "mousedown"); await sleep(50);
  check("Copy details copies the run + helper checks", clipboard[clipboard.length - 1] && /Recent activity/.test(clipboard[clipboard.length - 1]) && /Helper checks/.test(clipboard[clipboard.length - 1]));

  // ---------- nothing entered: just folders ----------
  T.cards.slice(1).forEach(() => {}); 
  w.eval("document.getElementById('resetBtn').dispatchEvent(new MouseEvent('mousedown'))"); await sleep(30);
  check("Reset hides the Complete line", d.getElementById("doneLine").style.display === "none");
  await T.onSetupClick();
  check("empty setup finishes with Complete", /Complete/.test(d.getElementById("doneLine").textContent), d.getElementById("doneLine").textContent);
  check("empty setup explains in details", /folders, sound effects/.test(d.getElementById("report").textContent));
  finish();
})().catch((e) => { console.error("CRASH", e); process.exit(2); });
