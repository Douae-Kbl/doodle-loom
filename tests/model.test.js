// Run with: node --test tests/model.test.js
const test = require("node:test");
const assert = require("node:assert");
const Model = require("../site/model.js");
global.window = {};
require("../site/data/model.js");
const { layers, examples, classes } = window.DOODLE;

test("the page gives the same scores as PyTorch", () => {
  const net = Model.unpack(layers);
  assert.ok(examples.length >= 8);
  for (const e of examples) {
    const scores = Model.run(net, e.picture);
    assert.strictEqual(scores.length, classes.length);
    scores.forEach((s, i) => assert.ok(Math.abs(s - e.scores[i]) < 0.02, `${s} is not ${e.scores[i]}`));
  }
});

test("chances add up to one, even for very large scores", () => {
  const c = Model.chances([1000, 999, -1000]);
  assert.ok(Math.abs(c.reduce((a, b) => a + b) - 1) < 1e-9 && c[0] > c[1]);
});
