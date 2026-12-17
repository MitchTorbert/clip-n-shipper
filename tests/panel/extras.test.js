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
  const keyOf = (q) => T.queueKey(project, q);
  sequences.push(Object.assign({}, sequences[realLen - 1]));
  exports = 0; T.queueState.touched = true; T.queueState.selected.clear(); T.queueState.selected.add(keyOf(sequences[realLen - 1])); ev(qb, "mousedown"); await sleep(300);
  check("same-named sequences queue once", exports === 1, exports + " | " + d.getElementById("queueStatus").textContent);
  sequences.pop();
  T.queueState.touched = false;

  // --- queue list: count on the button, only open sequences, "view all" link
  await T.refreshQueueUi();
  check("button shows the count: current sequence = (1)", qb.textContent === "Queue to Media Encoder (1)", qb.textContent);
  sequences.unshift({ name: "Closed A" }, { name: "Closed B" }); // in the project, not open in a tab
  await T.refreshQueueUi();
  const arrow = d.getElementById("queueArrow"); ev(arrow, "mousedown"); await sleep(30);
  const listText = () => [...d.querySelectorAll("#queueList .queue-name")].map((n) => n.textContent.trim());
  const ql = d.getElementById("queueList");
  check("list shows only open sequences", listText().length >= 1 && !listText().some((t) => /Closed/.test(t)), listText().join("|"));
  check("list ends with the view-all link", /View all sequences in open projects/.test(ql.lastChild.textContent), ql.lastChild.textContent);
  ev(ql.lastChild, "mousedown"); await sleep(30);
  check("view all adds the sequences that aren't open", listText().filter((t) => /Closed/.test(t)).length === 2 && listText().some((t) => /Closed A.*not open/.test(t)), listText().join("|"));
  check("link flips to show only open", /Show only open sequences/.test(ql.lastChild.textContent), ql.lastChild.textContent);
  const boxes = [...ql.querySelectorAll("input")];
  const closedBox = boxes[listText().findIndex((t) => /Closed A/.test(t))];
  closedBox.checked = true; closedBox.dispatchEvent(new w.Event("change"));
  check("ticking one more makes the count (2)", qb.textContent === "Queue to Media Encoder (2)", qb.textContent);
  exports = 0; ev(qb, "mousedown"); await sleep(400);
  check("both ticked sequences are queued", exports === 2, exports + " | " + d.getElementById("queueStatus").textContent);
  check("after queueing it is back to the current sequence only", qb.textContent === "Queue to Media Encoder (1)" && !/Closed/.test(listText().join("|")), qb.textContent + " | " + listText().join("|"));
  // Premiere's own open / close announcements
  H.events.activated[0]({ name: "Closed B" }); await sleep(30);
  check("a sequence Premiere says was opened shows in the list", listText().some((t) => /Closed B/.test(t) && !/not open/.test(t)), listText().join("|"));
  H.events.closed[0]({ name: "Closed B" }); await sleep(30);
  check("and leaves it when it is closed", !listText().some((t) => /Closed B/.test(t)), listText().join("|"));
  ev(arrow, "mousedown"); await sleep(10);
  sequences.splice(0, 2);
  // --- the facecam layer is only cropped at the bottom
  const ft = T.facecamTransform(1920, 1080, { x: 0.70, y: 0.05, width: 0.25, height: 0.3, faceX: 0.78, faceY: 0.12, faceW: 0.08, faceH: 0.12 }, { x: 0, y: 0, w: 1080, h: 600 });
  check("facecam: left, top and right are not cropped", ft.edges.left === 0 && ft.edges.top === 0 && ft.edges.right === 0, JSON.stringify(ft.edges));
  check("facecam: bottom keeps the crop", ft.edges.bottom > 0 && ft.edges.bottom < 1, JSON.stringify(ft.edges));
  w.fetch = orig;

  // --- Settings: delete pills / one color only touch the clips pasted in the panel
  T.setView("settings"); await sleep(20);
  T.cards.slice(1).forEach(() => {});
  const cardP = T.cards[0];
  cardP.rows[0].input.value = "   https://www.twitch.tv/cinna/clip/AAA"; cardP.rows[0].pill.on = true;
  cardP.rows[0].onLinkChanged();
  // an extra streamer pill on the first row
  w.eval("window.__addExtra = (r) => setExtraPills(r, splitLinks(r.input.value)[0], [{ login: 'friend', name: 'Friend' }])");
  w.__addExtra(cardP.rows[0]);
  check("a row can have an extra pill", cardP.rows[0].extras.length === 1);
  const colorSwatches = [...d.querySelectorAll("#settingsColors .palette-swatch")];
  check("color selector shows 8x4 swatches", colorSwatches.length === 32, colorSwatches.length);
  const before = H.calls.length;
  ev(colorSwatches[8], "mousedown"); await sleep(20); // second family, first shade
  const hex = colorSwatches[8].style.background;
  const pills = [cardP.rows[0], cardP.rows[0].manual, ...cardP.rows[0].extras];
  check("every pill in the panel took the color", pills.every((m) => m.pill.color.hex === pills[0].pill.color.hex) && pills[0].pill.color.name === "Smoke", pills.map((m) => m.pill.color.name).join());
  check("note names the color", /Smoke/.test(d.getElementById("settingsColorNote").textContent), d.getElementById("settingsColorNote").textContent);
  check("color change touched nothing in the project", H.calls.length === before);
  const dp = d.getElementById("settingsDeletePills");
  ev(dp, "mousedown"); await sleep(30);
  check("delete all: pills off on every pasted clip, extras gone", cardP.rows[0].pill.on === false && cardP.rows[0].extras.length === 0, JSON.stringify({ on: cardP.rows[0].pill.on, extras: cardP.rows[0].extras.length }));
  check("delete all: says how many were removed", /Removed 3 pills/.test(d.getElementById("settingsPillsNote").textContent), d.getElementById("settingsPillsNote").textContent);
  check("delete all: nothing in the project touched", !H.calls.some((x) => /remove|delete/i.test(x)) && H.calls.length === before);
  // extras must not come back for the same link
  cardP.rows[0].onLinkChanged(); await sleep(50);
  check("extras stay gone for the same link", cardP.rows[0].extras.length === 0);
  // a Run now sends no pill for that clip
  calls.length = 0;
  let sent = null; const prevFetch = w.fetch; w.fetch = async (u, o) => { if (String(u).endsWith("/process")) sent = JSON.parse(o.body); return prevFetch(u, o); };
  await T.onSetupClick(); w.fetch = prevFetch;
  check("a run after Delete all asks the helper for no pills", sent && sent.clips.every((c) => !c.pill || c.pill.enabled === false) && sent.clips.every((c) => !c.extraPills || c.extraPills.length === 0), JSON.stringify(sent && sent.clips.map((c) => [c.pill && c.pill.enabled, (c.extraPills || []).length])));

  // --- "Frame" in a title asks about the size
  w.eval("document.getElementById('resetBtn').dispatchEvent(new MouseEvent('mousedown'))"); await sleep(20);
  const fc = T.cards[0];
  w.eval("window.__rename = (c, t) => setTitle(c, t)"); w.__rename(fc, "Twitch_s150_Frame_9x16");
  check("title with Frame shows a note under the size buttons", fc.frameNote.style.display === "block" && /Frame/.test(fc.frameNote.textContent), fc.frameNote.textContent);
  check("no note for other titles", (w.__rename(fc, "Twitch_s150_Frames_9x16"), fc.frameNote.style.display === "block") === false && (w.__rename(fc, "Reframe it"), fc.frameNote.style.display !== "block"));
  w.__rename(fc, "Twitch_s150_Frame_9x16");
  fc.rows[0].input.value = "   https://www.twitch.tv/cinna/clip/AAA";
  calls.length = 0; let started = 0; const f0 = w.fetch; w.fetch = async (u, o) => { if (String(u).endsWith("/process")) started++; return f0(u, o); };
  await T.onSetupClick();
  check("first Set Up press stops and asks", started === 0 && /Frame/.test(d.getElementById("doneLine").textContent) && !/Show details/.test(d.getElementById("doneLine").textContent), d.getElementById("doneLine").textContent);
  await T.onSetupClick();
  check("pressing again runs it with the size as is", started === 1 && /Complete/.test(d.getElementById("doneLine").textContent), started + " " + d.getElementById("doneLine").textContent);
  // picking a size answers it
  w.eval("document.getElementById('resetBtn').dispatchEvent(new MouseEvent('mousedown'))"); await sleep(20);
  const fc2 = T.cards[0]; w.__rename(fc2, "Frame test"); fc2.rows[0].input.value = "   https://www.twitch.tv/cinna/clip/AAA";
  ev(fc2.chips[1], "mousedown");
  check("choosing a size clears the note", fc2.frameNote.style.display === "none");
  started = 0; await T.onSetupClick();
  check("and Set Up runs straight away", started === 1, started);
  w.fetch = f0;

  // --- the restored link check
  const row = T.cards[0].rows[0];
  row.input.value = "   https://example.com/not-a-clip"; row.input.dispatchEvent(new w.Event("input", { bubbles: true }));
  await sleep(450);
  check("a bad link shows the 'Not a valid video link' note", /Not a valid video link/.test(row.block ? row.block.textContent : d.body.textContent), "");
  H.done();
})().catch((e) => { console.error("CRASH", e); process.exit(2); });
