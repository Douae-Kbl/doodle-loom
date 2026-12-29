"""Train, shrink, measure, export: python -m doodle.run"""
import json
import platform
import tempfile
from pathlib import Path
from statistics import mean

import torch

from . import measure
from .data import CLASSES, GROUPS, SHOWN_AS, TEST, load
from .models import big, parameters, small
from .shrink import int8_weights, merge_batchnorm, pack, packed_bytes
from .train import accuracy, ask, train

ROOT = Path(__file__).parent.parent
SEEDS = 3
EPOCHS = 8
NAMES = [SHOWN_AS.get(c, c) for c in CLASSES]
TEACHING = [(4.0, 0.5), (2.0, 0.5), (1.0, 0.5)]   # (heat, weight) to try, see train()


def get_teacher(data):
    """The big model takes the longest, so it is kept in data/ for the next run."""
    path, model = ROOT / "data" / "big.pt", big()
    if path.exists():
        model.load_state_dict(torch.load(path, weights_only=True))
    else:
        print("training the big model", flush=True)
        torch.manual_seed(0)
        model = train(big(), data["train"], epochs=3)
        torch.save(model.state_dict(), path)
    print(f"  big: validation {accuracy(model, data['validation']):.4f}", flush=True)
    return model.eval()


def mistakes(model, data):
    x, y = data
    with torch.inference_mode():
        guess = torch.cat([model(a).argmax(1) for a in x.split(1000)])
    n = len(CLASSES)
    table = torch.zeros(n, n, dtype=torch.int).index_put_((y, guess), torch.ones(len(y), dtype=torch.int), accumulate=True)
    return table


def main():
    data = load()
    teacher = get_teacher(data)
    hints = ask(teacher, data["train"][0])

    def make(seed, **teaching):
        torch.manual_seed(seed)
        model = train(small(), data["train"], epochs=EPOCHS, seed=seed, **teaching)
        return accuracy(model, data["validation"]), model

    # First find the best way of teaching, on validation data and with a seed that is not used again.
    tries = []
    for heat, weight in TEACHING:
        score, _ = make(99, hints=hints, heat=heat, weight=weight)
        tries.append({"heat": heat, "weight": weight, "validation": score})
        print(f"  teaching with heat {heat}, weight {weight}: validation {score:.4f}", flush=True)
    best = max(tries, key=lambda t: t["validation"])

    runs = {"alone": [], "taught": []}
    for seed in range(SEEDS):
        runs["alone"].append(make(seed))
        runs["taught"].append(make(seed, hints=hints, heat=best["heat"], weight=best["weight"]))
        print(f"  seed {seed}: alone {runs['alone'][-1][0]:.4f}, taught {runs['taught'][-1][0]:.4f}", flush=True)

    # The model for the page is picked on validation data too. Test data is only used below.
    kind, (_, winner) = max(((k, r) for k in runs for r in runs[k]), key=lambda kr: kr[1][0])
    chosen = merge_batchnorm(winner)
    rounded = int8_weights(chosen)
    big_merged = merge_batchnorm(teacher)

    print("measuring", flush=True)
    test = data["test"]
    with tempfile.TemporaryDirectory() as folder:
        folder = Path(folder)
        a = measure.export(big_merged, folder / "big.onnx")
        b = measure.export(chosen, folder / "small.onnx")
        examples = data["train"][0][torch.randperm(len(data["train"][0]))[:500]]
        c = measure.quantise(b, folder / "small8.onnx", examples)
        speed = measure.microseconds([a, b, c], test[0][torch.randperm(len(test[0]))[:200]])
        full_int8 = measure.accuracy(c, test)

    results = {
        "classes": NAMES, "test_drawings": len(test[1]), "test_drawings_each": TEST, "processor": processor(),
        "big": {"accuracy": accuracy(teacher, test), "parameters": parameters(big_merged),
                "bytes": 4 * parameters(big_merged), "microseconds": speed[0]},
        "small": {"parameters": parameters(chosen), "bytes": 4 * parameters(chosen), "microseconds": speed[1],
                  "accuracy_alone": [accuracy(m, test) for _, m in runs["alone"]],
                  "accuracy_taught": [accuracy(m, test) for _, m in runs["taught"]]},
        "teaching_tried": tries,
        "page": {"kind": kind, "accuracy": accuracy(rounded, test), "accuracy_top3": accuracy(rounded, test, 3), "accuracy_before_rounding": accuracy(chosen, test),
                 "bytes": packed_bytes(chosen)},
        "int8_everywhere": {"accuracy": full_int8, "microseconds": speed[2]},
    }
    table = mistakes(rounded, test)
    results["per_class"] = {c: table[i, i].item() / table[i].sum().item() for i, c in enumerate(NAMES)}
    pairs = sorted(((table[i, j].item(), NAMES[i], NAMES[j]) for i in range(len(CLASSES)) for j in range(len(CLASSES)) if i != j), reverse=True)
    results["mix_ups"] = [{"drawing": d, "taken_for": t, "times": n} for n, d, t in pairs[:6]]
    (ROOT / "results").mkdir(exist_ok=True)
    (ROOT / "results" / "results.json").write_text(json.dumps(results, indent=1))

    # A few test drawings with PyTorch's answers, so the JavaScript version can be checked against them.
    x = test[0][::3001]
    with torch.inference_mode():
        answers = rounded(x)
    groups = {g: [SHOWN_AS.get(n, n) for n in names.split(", ")] for g, names in GROUPS.items()}
    page = {"classes": NAMES, "groups": groups, "layers": pack(chosen), "results": results,
            "examples": [{"picture": (p * 255).round().int().flatten().tolist(), "scores": [round(v, 4) for v in s.tolist()]}
                         for p, s in zip(x, answers)]}
    out = ROOT / "site" / "data" / "model.js"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text("window.DOODLE = " + json.dumps(page, separators=(",", ":")) + ";\n")
    print(json.dumps({k: v for k, v in results.items() if k not in ("classes",)}, indent=1))
    print("small alone / taught:", round(mean(results["small"]["accuracy_alone"]), 4), round(mean(results["small"]["accuracy_taught"]), 4))


def processor():
    try:
        return next(l.split(":")[1].strip() for l in open("/proc/cpuinfo") if l.startswith("model name"))
    except (OSError, StopIteration):
        return platform.processor()


if __name__ == "__main__":
    main()
