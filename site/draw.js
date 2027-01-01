// Everything the page draws.
//   Draw.fit(canvas, width, height)            sets the size and returns a sharp drawing context
//   Draw.circle(ctx, x, y, radius, "#fff")
//   Draw.bar(share, "brand")                   a bar, filled from 0 to 1, as a page element
const Draw = (() => {
  const PAINT = { brand: "#2f5bd0", quiet: "#a9bbe6", pencil: "#f0b429" };

  function fit(canvas, width, height) {
    const k = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * k);
    canvas.height = Math.round(height * k);
    canvas.style.width = width + "px";
    canvas.style.height = height + "px";
    const ctx = canvas.getContext("2d");
    ctx.setTransform(k, 0, 0, k, 0, 0);
    return ctx;
  }

  const circle = (ctx, x, y, r, colour) => {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(x, y, Math.max(0, r), 0, 7);
    ctx.fill();
  };

  function bar(share, paint) {
    const track = document.createElement("span"),
      fill = document.createElement("span");
    track.className = "track";
    fill.style.cssText = `width:${share * 100}%;background:${PAINT[paint]}`;
    track.append(fill);
    return track;
  }

  return { PAINT, fit, circle, bar };
})();
