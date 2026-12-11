const H = require("./harness.js");
const { w, T, project, sequences, calls, check, rootItem, mkItem } = H;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ev = (node, type) => node.dispatchEvent(new w.MouseEvent(type, { bubbles: true }));
const d = w.document;
(async () => {
  await sleep(50);
  const card = T.cards[0];
  // --- one streamer, two clips: no labels
  card.rows[0].input.value = "   https://www.twitch.tv/cinna/clip/AAA";
  T.addSequenceCard ? 0 : 0;
  // add a second row via the panel's own button
  w.document.querySelector(".btn.ghost").dispatchEvent(new w.MouseEvent("mousedown"));
  card.rows[1].input.value = "   https://www.twitch.tv/cinna/clip/CCC";
  calls.length = 0;
  await T.onSetupClick();
  check("one streamer: no color labels applied", !calls.some((x) => x.startsWith("label ")), calls.filter((x) => x.startsWith("label ")).join());
  check("one streamer: still 'Complete'", /Complete/.test(d.getElementById("doneLine").textContent));

  // --- two sequences: the bar is about half full once sequence 1 is done
  w.eval("document.getElementById('resetBtn').dispatchEvent(new MouseEvent('mousedown'))"); await sleep(20);
  T.addSequenceCard();
  T.cards[0].rows[0].input.value = "   https://www.twitch.tv/cinna/clip/AAA";
  T.cards[1].rows[0].input.value = "   https://www.twitch.tv/northernlion/clip/BBB";
  const widths = [], texts = [];
  const timer = setInterval(() => { if (d.getElementById("progress").style.display === "block") { widths.push(parseInt(d.getElementById("barFill").style.width)); texts.push(d.getElementById("progressText").textContent); } }, 1);
  await T.onSetupClick(); clearInterval(timer);
  check("two sequences: bar passes through ~50%", widths.some((x) => x >= 45 && x <= 60), widths.join());
  check("bar only moves forward", widths.every((x, i) => i === 0 || x >= widths[i - 1]), widths.join());
  check("text says which sequence", texts.some((t) => /Sequence 2 of 2/.test(t)), texts.slice(-3).join("|"));

  // --- queue: second press while running is ignored, one queue per sequence
  let exports = 0;
  H.ppro.EncoderManager.getManager = () => ({ isAMEInstalled: true, exportSequence: async () => { exports++; await sleep(40); return true; } });
  const orig = w.fetch; w.fetch = async (u, o) => (String(u).startsWith("http://localhost:8934/render-info") ? { ok: true, json: async () => ({ preset: "/p.epr", rendersDir: "/tmp/r" }) } : orig(u, o));
  const qb = d.getElementById("queueBtn");
  exports = 0;
  ev(qb, "mousedown"); await sleep(5); ev(qb, "mousedown"); ev(qb, "click"); ev(qb, "click"); await sleep(400);
  check("queue pressed 4 times quickly queues once", exports === 1, exports + " | " + d.getElementById("queueStatus").textContent);
  // two sequences with the same name must not both be queued
  const realLen = sequences.length;
  sequences.push(Object.assign({}, sequences[realLen - 1]));
  exports = 0; w.eval("queueTouched = true; queueSelected = new Set(['" + sequences[realLen - 1].name + "'])"); ev(qb, "mousedown"); await sleep(300);
  check("same-named sequences queue once", exports === 1, exports + " | " + d.getElementById("queueStatus").textContent);
  sequences.pop();
  w.fetch = orig;

  // --- delete pills: finds pill clips by their source in 02 Pills, asks twice
  const pillsBin = rootItem.children.find((i) => i.name === "02 Pills");
  const pillSrc = mkItem("cinna", {});
  pillsBin.children = [pillSrc];
  const fakeClip = { getProjectItem: async () => pillSrc };
  const other = { getProjectItem: async () => mkItem("footage") };
  const seq0 = sequences[0]; seq0.getVideoTrackCount = async () => 2; seq0.getVideoTrack = async (i) => ({ getTrackItems: () => (i === 1 ? [fakeClip, other] : [other]) });
  let removed = 0; H.ppro.SequenceEditor.getEditor = () => ({ createRemoveItemsAction: (sel, rip, mt) => ({ run() { removed++; } }) });
  const dp = d.getElementById("settingsDeletePills");
  ev(dp, "mousedown"); await sleep(50);
  check("first click only counts the pills", removed === 0 && /Click again to delete 1 pill/.test(dp.textContent), dp.textContent + "|" + removed);
  ev(dp, "mousedown"); await sleep(50);
  check("second click removes them", removed >= 1 && /Deleted 1 pill/.test(d.getElementById("settingsPillsNote").textContent), d.getElementById("settingsPillsNote").textContent);

  // --- the restored link check
  const row = T.cards[0].rows[0];
  row.input.value = "   https://example.com/not-a-clip"; row.input.dispatchEvent(new w.Event("input", { bubbles: true }));
  await sleep(450);
  check("a bad link shows the 'Not a valid video link' note", /Not a valid video link/.test(row.block ? row.block.textContent : d.body.textContent), "");
  H.done();
})().catch((e) => { console.error("CRASH", e); process.exit(2); });
