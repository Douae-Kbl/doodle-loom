// Runs the network in plain JavaScript. Also used by tests/model.test.js.
(function (root) {
  function decode(text) {
    const raw = atob(text),
      out = new Int8Array(raw.length);
    for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i); // values above 127 wrap to negative
    return out;
  }

  // int8 back to ordinary numbers: each output channel has its own scale
  function unpack(layers) {
    return layers.map((l) => {
      const whole = decode(l.weights),
        per = whole.length / l.shape[0];
      return { ...l, weights: Float32Array.from(whole, (v, i) => v * l.scale[Math.floor(i / per)]) };
    });
  }

  // A 3 x 3 convolution that moves two pixels at a time, followed by ReLU (negative numbers become 0)
  function conv(layer, input, size) {
    const [outputs, inputs] = layer.shape,
      half = Math.ceil(size / 2);
    const out = new Float32Array(outputs * half * half);
    for (let o = 0; o < outputs; o++)
      for (let y = 0; y < half; y++)
        for (let x = 0; x < half; x++) {
          let sum = layer.bias[o];
          for (let i = 0; i < inputs; i++)
            for (let ky = 0; ky < 3; ky++)
              for (let kx = 0; kx < 3; kx++) {
                const iy = y * 2 + ky - 1,
                  ix = x * 2 + kx - 1;
                if (iy < 0 || ix < 0 || iy >= size || ix >= size) continue;
                sum +=
                  input[(i * size + iy) * size + ix] * layer.weights[((o * inputs + i) * 3 + ky) * 3 + kx];
              }
          out[(o * half + y) * half + x] = Math.max(0, sum);
        }
    return [out, half];
  }

  function linear(layer, input) {
    const [outputs, inputs] = layer.shape;
    return Array.from({ length: outputs }, (_, o) => {
      let sum = layer.bias[o];
      for (let i = 0; i < inputs; i++) sum += input[i] * layer.weights[o * inputs + i];
      return sum;
    });
  }

  // picture: 784 numbers between 0 and 255. Returns one score per class.
  function run(layers, picture) {
    let x = Float32Array.from(picture, (v) => v / 255),
      size = 28;
    for (const l of layers) {
      if (l.type === "conv") [x, size] = conv(l, x, size);
      else x = linear(l, x);
    }
    return x;
  }

  function chances(scores) {
    const top = Math.max(...scores),
      e = scores.map((s) => Math.exp(s - top)),
      sum = e.reduce((a, b) => a + b, 0);
    return e.map((v) => v / sum);
  }

  const api = { unpack, run, chances };
  if (typeof module !== "undefined") module.exports = api;
  else root.Model = api;
})(typeof window !== "undefined" ? window : globalThis);
