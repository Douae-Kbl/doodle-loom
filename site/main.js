// Connects the plate you paint on, the network and the charts.
(function () {
  const cfg = window.DOODLE_CONFIG, D = window.DOODLE, R = D.results;
  const $ = (id) => document.getElementById(id);
  const make = (tag, text) => Object.assign(document.createElement(tag), { textContent: text ?? "" });
  const net = window.Model.unpack(D.layers);
  // "a cat", "an apple", but "scissors" and "lightning" need nothing in front
  const a = (word) => (/^(eyeglasses|scissors|grapes|lightning|ice cream|pizza)$/.test(word) ? "" : /^[aeiou]/.test(word) ? "an " : "a ") + word;
  let lines = [], shown = null, next = 0, ctx, side;

  $("title").textContent = cfg.title;
  $("intro").textContent = cfg.intro;
  for (const id of ["home", "home-end"]) {
    $(id).href = cfg.home;
    $(id).textContent = id === "home" ? cfg.homeText : "Back to " + cfg.homeText;
  }

  function strokes(ctx, colour, thickness, place) {
    ctx.lineCap = ctx.lineJoin = "round"; ctx.lineWidth = thickness; ctx.strokeStyle = colour;
    for (const line of lines) {
      ctx.beginPath();
      line.forEach((p, i) => ctx[i ? "lineTo" : "moveTo"](...place(p)));
      if (line.length === 1) ctx.lineTo(...place(line[0]));
      ctx.stroke();
    }
  }

  // Draw the lines on a hidden square canvas and return how dark each pixel is, 0 to 255.
  function raster(size, thickness, place) {
    const c = make("canvas"); c.width = c.height = size;
    const hidden = c.getContext("2d", { willReadFrequently: true });
    strokes(hidden, "#000", thickness, place);
    const px = hidden.getImageData(0, 0, size, size).data;
    return Array.from({ length: size * size }, (_, i) => px[i * 4 + 3]);
  }

  // The network learned from drawings that were centred and scaled to the same size, so yours is too.
  // The numbers are the ones Google used: a 256 square with a border of 24 and a line 16 wide.
  function forNetwork() {
    const all = lines.flat(), xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
    const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0;
    const grow = 255 / Math.max(w, h, 0.05), k = 28 / 304;
    return raster(28, 16 * k, ([x, y]) => [((x - x0) * grow + (256 - w * grow) / 2 + 24) * k, ((y - y0) * grow + (256 - h * grow) / 2 + 24) * k]);
  }

  // ---- the plate
  function drawPlate() {
    const m = side / 2, r = side * .45, disc = (radius, fill) => { ctx.fillStyle = fill; ctx.beginPath(); ctx.arc(m, m, radius, 0, 7); ctx.fill(); };
    const light = (from, to) => { const g = ctx.createLinearGradient(m - r * .7, m - r * .7, m + r * .7, m + r * .7); g.addColorStop(0, from); g.addColorStop(1, to); return g; };
    ctx.clearRect(0, 0, side, side);
    ctx.save();
    ctx.shadowColor = "rgba(20,35,79,.3)"; ctx.shadowBlur = side * .04 * Math.min(devicePixelRatio || 1, 2); ctx.shadowOffsetY = side * .015 * Math.min(devicePixelRatio || 1, 2);
    disc(r * .985, "#fff");
    ctx.restore();
    disc(r, light("#ffffff", "#ccd8ea"));            // the edge
    disc(r * .985, light("#f1f5fb", "#ffffff"));     // the rim
    disc(r * .8, light("#cfdbec", "#ffffff"));       // the step down
    disc(r * .785, light("#f4f8fd", "#ffffff"));     // where you paint
    ctx.strokeStyle = "#1a3c9c";
    for (const [radius, width] of [[.945, .012], [.915, .004]]) {
      ctx.lineWidth = r * width; ctx.beginPath(); ctx.arc(m, m, r * radius, 0, 7); ctx.stroke();
    }
  }
  // An example is only 28 pixels wide. Enlarged softly and then sharpened, it looks painted.
  function paintExample() {
    const small = make("canvas"), large = make("canvas"), n = 616; small.width = small.height = 28; large.width = large.height = n;
    const s = small.getContext("2d"), l = large.getContext("2d"), dots = s.createImageData(28, 28);
    shown.forEach((v, i) => { dots.data[i * 4 + 3] = v; });
    s.putImageData(dots, 0, 0);
    l.imageSmoothingQuality = "high"; l.filter = "blur(5px)"; l.drawImage(small, 0, 0, n, n);
    const px = l.getImageData(0, 0, n, n);
    for (let i = 0; i < px.data.length; i += 4) {
      px.data.set([26, 60, 156, Math.max(0, Math.min(255, (px.data[i + 3] - 118) * 7))], i);
    }
    l.putImageData(px, 0, 0);
    ctx.drawImage(large, side * .22, side * .22, side * .56, side * .56);
  }

  function draw() {
    drawPlate();
    ctx.save();
    ctx.beginPath(); ctx.arc(side / 2, side / 2, side * .45 * .985, 0, 7); ctx.clip();
    if (shown) paintExample();
    else {
      strokes(ctx, "#1a3c9c", cfg.brush * side, ([x, y]) => [x * side, y * side]);
      strokes(ctx, "rgba(111,144,224,.35)", cfg.brush * side * .3, ([x, y]) => [x * side, y * side - cfg.brush * side * .12]);
    }
    ctx.restore();
    guess(shown ?? (lines.length ? forNetwork() : null));
  }

  // One labelled bar for each item: [name, value as text, share from 0 to 1, glaze]
  function bars(list, items) {
    list.replaceChildren(...items.map(([name, value, share, glaze]) => {
      const li = make("li"), row = make("div");
      row.append(make("span", name), make("b", value));
      li.append(row, Porcelain.rod(share, glaze));
      return li;
    }));
    return list;
  }

  function guess(picture) {
    if (!picture) {
      $("answer").textContent = "Paint something.";
      return bars($("guesses"), []);
    }
    const chances = window.Model.chances(window.Model.run(net, picture));
    const best = D.classes.map((name, i) => [chances[i], name]).sort((p, q) => q[0] - p[0]).slice(0, cfg.guesses);
    $("answer").textContent = best[0][0] > 0.6 ? `${/^(eyeglasses|scissors|grapes)$/.test(best[0][1]) ? "Those are" : "That is"} ${a(best[0][1])}.` : `Maybe ${a(best[0][1])}?`;
    bars($("guesses"), best.map(([c, name], i) => [name, Math.round(c * 100) + "%", c, i ? "light" : "cobalt"]));
  }

  // ---- painting
  let active = null;
  const spot = (e) => { const b = $("plate").getBoundingClientRect(); return [(e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height]; };
  $("plate").addEventListener("pointerdown", (e) => {
    if (e.button) return;
    e.preventDefault();
    $("plate").setPointerCapture(e.pointerId);
    if (shown) { shown = null; lines = []; }
    active = e.pointerId;
    lines.push([spot(e)]);
    draw();
  });
  $("plate").addEventListener("pointermove", (e) => {
    if (e.pointerId !== active) return;
    for (const m of e.getCoalescedEvents?.() ?? [e]) lines.at(-1).push(spot(m));
    draw();
  });
  for (const end of ["pointerup", "pointercancel"]) $("plate").addEventListener(end, () => { active = null; });
  $("clear").onclick = () => { lines = []; shown = null; draw(); };
  $("example").onclick = () => { lines = []; shown = D.examples[next++ % D.examples.length].picture; draw(); };

  // ---- the numbers
  const mean = (v) => v.reduce((p, q) => p + q, 0) / v.length;
  const pct = (v) => (v * 100).toFixed(1) + "%";
  const kb = (v) => (v < 1e5 ? (v / 1000).toFixed(1) : Math.round(v / 1000).toLocaleString("en")) + " KB";
  const us = (v) => Math.round(v) + " \u00b5s";
  $("known").textContent = `It knows ${D.classes.length} things. Try ${cfg.ideas.map(a).join(", ").replace(/, ([^,]*)$/, " or $1")}.`;
  $("all").replaceChildren(...Object.entries(D.groups).map(([group, names]) => {
    const p = make("p");
    p.append(make("b", group[0].toUpperCase() + group.slice(1)), ": " + names.join(", "));
    return p;
  }));
  $("small-title").textContent = `${Math.round(R.big.bytes / R.page.bytes)} times smaller, ${Math.round(R.big.microseconds / R.small.microseconds)} times faster, and right ${pct(R.page.accuracy)} of the time instead of ${pct(R.big.accuracy)}`;
  for (const [title, large, small, show] of [["Size", R.big.bytes, R.page.bytes, kb], ["Time per drawing", R.big.microseconds, R.small.microseconds, us],
    ["Correct answers", R.big.accuracy, R.page.accuracy, pct]]) {
    const box = make("div"), list = make("ul"), full = title === "Correct answers" ? 1 : large;
    list.className = "bars";
    box.append(make("h3", title), bars(list, [["Large", show(large), large / full, "light"], ["On this page", show(small), small / full, "cobalt"]]));
    $("compare").append(box);
  }
  $("how").textContent = `Two things I did not expect. Letting the small network learn from the large one added only ` +
    `${((mean(R.small.accuracy_taught) - mean(R.small.accuracy_alone)) * 100).toFixed(1)} points. And calculating with small whole numbers (int8) was slower, ` +
    `probably because this network is so small that converting the numbers takes longer than it saves.`;
  $("measured").textContent = `Measured on ${R.test_drawings.toLocaleString("en")} drawings that no network had seen. Times are for one core of an ` +
    `${R.processor.replace(/\(R\)/g, "").replace(" Processor", "")} with ONNX Runtime. In the table, the second and third rows are averages of ${R.small.accuracy_alone.length} training runs.`;
  (function () {
    const t = make("table"), row = (cells, tag, parent) => { const tr = make("tr"); tr.append(...cells.map((c) => make(tag, c))); parent.append(tr); };
    row(["Network", "Correct", "Size", "Time per drawing"], "th", t.createTHead());
    const body = t.createTBody();
    for (const r of [
      ["Large", pct(R.big.accuracy), kb(R.big.bytes), us(R.big.microseconds)],
      ["Small, learning alone", pct(mean(R.small.accuracy_alone)), kb(R.small.bytes), us(R.small.microseconds)],
      ["Small, taught by the large one", pct(mean(R.small.accuracy_taught)), kb(R.small.bytes), us(R.small.microseconds)],
      ["Taught, stored as int8 (on this page)", pct(R.page.accuracy), kb(R.page.bytes), us(R.small.microseconds)],
      ["Taught, calculated in int8", pct(R.int8_everywhere.accuracy), kb(R.page.bytes), us(R.int8_everywhere.microseconds)],
    ]) row(r, "td", body);
    $("sizes").append(t);
  })();
  const hardest = Object.entries(R.per_class).reduce((p, q) => (q[1] < p[1] ? q : p));
  const worst = R.mix_ups[0], each = R.test_drawings_each.toLocaleString("en");
  $("mix-title").textContent = `Its most common mistake is taking ${a(worst.drawing)} for ${a(worst.taken_for)}`;
  $("mix-text").textContent = `The six mistakes it makes most often, out of ${each} drawings of each thing. ${hardest[0][0].toUpperCase() + hardest[0].slice(1)}s are the hardest: it gets only ${Math.round(hardest[1] * 100)}% of them right. ` +
    `The right answer is among its first three guesses ${pct(R.page.accuracy_top3)} of the time.`;
  bars($("mixups"), R.mix_ups.map((m, i) => [`${m.drawing}, taken for ${a(m.taken_for)}`, String(m.times), m.times / worst.times, i ? "light" : "cobalt"]));

  // ---- start
  function resize() {
    side = Math.min($("stage").clientWidth, innerHeight * .8);
    ctx = Porcelain.fit($("plate"), side, side);
    draw();
  }
  shown = D.examples[13].picture; next = 14;   // the page opens with a giraffe
  resize();
  let width = innerWidth;
  addEventListener("resize", () => { if (innerWidth !== width) { width = innerWidth; resize(); } });
})();
