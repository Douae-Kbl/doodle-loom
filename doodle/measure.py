"""Speed on one processor core with ONNX Runtime, the same way for every model."""
import time
from statistics import median

import numpy as np
import onnxruntime as ort
import torch
from onnxruntime.quantization import CalibrationDataReader, QuantFormat, QuantType, quantize_static
from onnxruntime.quantization.shape_inference import quant_pre_process


def export(model, path):
    torch.onnx.export(model, (torch.zeros(1, 1, 28, 28),), str(path), input_names=["picture"],
                      output_names=["scores"], dynamo=True, external_data=False, verbose=False)
    return path


def quantise(path, target, pictures):
    """int8 all the way through: weights and the numbers flowing between layers."""
    class Examples(CalibrationDataReader):
        rows = iter(pictures.numpy())
        def get_next(self):
            row = next(self.rows, None)
            return None if row is None else {"picture": row[None]}
    ready = path.with_suffix(".ready.onnx")
    quant_pre_process(str(path), str(ready))
    quantize_static(str(ready), str(target), Examples(), quant_format=QuantFormat.QDQ, per_channel=True,
                    reduce_range=False, activation_type=QuantType.QInt8, weight_type=QuantType.QInt8)
    ready.unlink()
    return target


def session(path):
    options = ort.SessionOptions()
    options.intra_op_num_threads = options.inter_op_num_threads = 1
    options.log_severity_level = 3
    return ort.InferenceSession(str(path), options, providers=["CPUExecutionProvider"])


def accuracy(path, data):
    s, (x, y) = session(path), data
    return float(np.mean([s.run(None, {"picture": row[None]})[0].argmax() == t for row, t in zip(x.numpy(), y.numpy())]))


def microseconds(paths, pictures, rounds=15, each=200):
    """Models take turns, so a busy moment on the machine does not hit only one of them."""
    sessions = [session(p) for p in paths]
    rows = [r[None] for r in pictures.numpy()[:each]]
    times = [[] for _ in paths]
    for turn in range(rounds + 1):
        for s, t in zip(sessions, times):
            start = time.perf_counter()
            for r in rows:
                s.run(None, {"picture": r})
            if turn:                     # the first round only warms up
                t.append((time.perf_counter() - start) / each * 1e6)
    return [median(t) for t in times]
