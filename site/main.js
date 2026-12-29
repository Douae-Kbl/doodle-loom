// Connects the rug you draw on, the network and the tables.
(function () {
  const cfg = window.LOOM_CONFIG, D = window.DOODLE, R = D.results;
  const $ = (id) => document.getElementById(id);
  const net = window.Model.unpack(D.layers);
  const EDGE = 2, inner = cfg.knots - 2 * EDGE;
  const a = (word) => (/^[aeiou]/.test(word) ? "an " : "a ") + word;
  let lines = [], shown = null, next = 0, rug, sees;

  $("title").textContent = cfg.title;
  $("intro").textContent = cfg.intro;
  for (const id of ["home", "home-end"]) {
    $(id).href = cfg.home;
    $(id).textContent = id === "home" ? cfg.homeText : "Back to " + cfg.homeText;
  }

  // Draw lines on a hidden square canvas and return how dark each pixel is, 0 to 255.
  function raster(size, thickness, place) {
    const c = document.createElement("canvas"); c.width = c.height = size;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    ctx.lineCap = ctx.lineJoin = "round"; ctx.lineWidth = thickness;
    for (const line of lines) {
      ctx.beginPath();
      line.forEach((p, i) => ctx[i ? "lineTo" : "moveTo"](...place(p)));
      if (line.length === 1) ctx.lineTo(...place(line[0]));
      ctx.stroke();
    }
    const px = ctx.getImageData(0, 0, size, size).data;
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

  function draw() {
    let cells, picture;
    if (shown) {
      picture = shown;
      cells = Array.from({ length: inner * inner }, (_, i) =>
        shown[Math.floor(Math.floor(i / inner) * 28 / inner) * 28 + Math.floor((i % inner) * 28 / inner)]);
    } else {
      cells = raster(inner, cfg.thread, ([x, y]) => [x * inner, y * inner]);
      picture = lines.length ? forNetwork() : null;
    }
    rug.weave((c, r) => {
      if (c < EDGE || r < EDGE || c >= cfg.knots - EDGE || r >= cfg.knots - EDGE) return BLACK;
      return cells[(r - EDGE) * inner + c - EDGE] > 100 ? BLACK : IVORY;
    });
    sees.weave((c, r) => (picture && picture[r * 28 + c] > 100 ? BLACK : IVORY));
    guess(picture);
  }

  function guess(picture) {
    if (!picture) {
      $("answer").textContent = "Draw something.";
      $("took").textContent = "";
      $("guesses").replaceChildren();
      return;
    }
    const start = performance.now();
    const chances = window.Model.chances(window.Model.run(net, picture));
    const took = performance.now() - start;
    const best = D.classes.map((name, i) => [chances[i], name]).sort((p, q) => q[0] - p[0]).slice(0, cfg.guesses);
    $("answer").textContent = best[0][0] > 0.6 ? `That is ${a(best[0][1])}.` : `Maybe ${a(best[0][1])}?`;
    $("took").textContent = `It answered in ${took < 1 ? "under a millisecond" : Math.round(took) + " ms"}.`;
    $("guesses").replaceChildren(...best.map(([chance, name], i) => {
      const li = document.createElement("li"), row = document.createElement("span"), bar = document.createElement("canvas");
      row.append(name, Object.assign(document.createElement("span"), { textContent: Math.round(chance * 100) + "%" }));
      li.append(row, bar); li.bar = [bar, chance, i];
      return li;
    }));
    const width = $("guesses").clientWidth, knots = 60;
    for (const li of $("guesses").children) {
      const [bar, chance, i] = li.bar;
      new Loom(bar, knots, 2, width).weave((c) => (c < Math.round(chance * knots) ? (i ? BLACK : RED) : IVORY));
    }
  }

  // ---- drawing
  let active = null;
  const spot = (e) => {
    const b = $("rug").getBoundingClientRect(), side = b.width / cfg.knots;
    return [(e.clientX - b.left - EDGE * side) / (inner * side), (e.clientY - b.top - EDGE * side) / (inner * side)];
  };
  $("rug").addEventListener("pointerdown", (e) => {
    if (e.button) return;
    e.preventDefault();
    $("rug").setPointerCapture(e.pointerId);
    if (shown) { shown = null; lines = []; }
    active = e.pointerId;
    lines.push([spot(e)]);
    draw();
  });
  $("rug").addEventListener("pointermove", (e) => {
    if (e.pointerId !== active) return;
    for (const m of e.getCoalescedEvents?.() ?? [e]) lines.at(-1).push(spot(m));
    draw();
  });
  for (const end of ["pointerup", "pointercancel"]) $("rug").addEventListener(end, () => { active = null; });
  $("clear").onclick = () => { lines = []; shown = null; draw(); };
  $("example").onclick = () => { lines = []; shown = D.examples[next++ % D.examples.length].picture; draw(); };

  // ---- tables
  const mean = (v) => v.reduce((p, q) => p + q, 0) / v.length;
  const pct = (v) => (v * 100).toFixed(1) + "%";
  const kb = (v) => (v < 1e5 ? (v / 1000).toFixed(1) : Math.round(v / 1000)) + " KB";
  const us = (v) => Math.round(v) + " \u00b5s";
  function table(head, rows) {
    const t = document.createElement("table");
    const add = (cells, tag, parent) => {
      const tr = document.createElement("tr");
      for (const c of cells) tr.append(Object.assign(document.createElement(tag), { textContent: c }));
      parent.append(tr);
    };
    add(head, "th", t.createTHead());
    const body = t.createTBody();
    rows.forEach((r) => add(r, "td", body));
    return t;
  }
  $("known").textContent = `It knows ${D.classes.length} things: ${D.classes.slice(0, -1).join(", ")} and ${D.classes.at(-1)}.`;
  $("story").textContent = `I trained a large network first, then small ones. The one on this page takes ${kb(R.page.bytes)}, ` +
    `${Math.round(R.big.bytes / R.page.bytes)} times less than the large one, and it is about ${Math.round(R.big.microseconds / R.small.microseconds)} times faster. ` +
    `The price is accuracy: it is right ${pct(R.page.accuracy)} of the time instead of ${pct(R.big.accuracy)}.`;
  $("sizes").append(table(["Network", "Correct", "Size", "Time per drawing"], [
    ["Large", pct(R.big.accuracy), kb(R.big.bytes), us(R.big.microseconds)],
    ["Small, learning alone", pct(mean(R.small.accuracy_alone)), kb(R.small.bytes), us(R.small.microseconds)],
    ["Small, taught by the large one", pct(mean(R.small.accuracy_taught)), kb(R.small.bytes), us(R.small.microseconds)],
    ["Taught, stored as int8 (on this page)", pct(R.page.accuracy), kb(R.page.bytes), us(R.small.microseconds)],
    ["Taught, calculated in int8", pct(R.int8_everywhere.accuracy), kb(R.page.bytes), us(R.int8_everywhere.microseconds)],
  ]));
  $("how").textContent = `Two things I did not expect. Learning from the large network added only ` +
    `${((mean(R.small.accuracy_taught) - mean(R.small.accuracy_alone)) * 100).toFixed(1)} points. And calculating in int8 was slower, ` +
    `probably because this network is so small that converting the numbers takes longer than it saves.`;
  $("measured").textContent = `Measured on ${R.test_drawings.toLocaleString("en")} drawings that no network had seen. The second and third rows are averages of ` +
    `${R.small.accuracy_alone.length} training runs. Times are for one core of an ${R.processor.replace(/\(R\)/g, "").replace(" Processor", "")} with ONNX Runtime.`;
  $("mixups").append(table(["Drawing", "Taken for", "Out of 2,000"], R.mix_ups.map((m) => [m.drawing, m.taken_for, m.times])));

  // ---- start
  function resize() {
    rug = new Loom($("rug"), cfg.knots, cfg.knots, Math.min($("stage").clientWidth, innerHeight * 0.85));
    sees = new Loom($("sees"), 28, 28, 112);
    draw();
  }
  shown = D.examples[2].picture; next = 3;
  resize();
  let width = innerWidth;
  addEventListener("resize", () => { if (innerWidth !== width) { width = innerWidth; resize(); } });
})();
