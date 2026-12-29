"""16 kinds of drawings from Google's Quick, Draw! dataset, as 28 x 28 pictures."""
import urllib.request
from pathlib import Path

import numpy as np
import torch

CLASSES = ["bicycle", "camel", "cat", "fish", "flower", "house", "moon", "mushroom",
           "octopus", "sailboat", "snowflake", "star", "sun", "teapot", "tree", "umbrella"]
TRAIN, VALIDATION, TEST = 7000, 1000, 2000   # drawings per class
DATA = Path(__file__).parent.parent / "data" / "drawings.npy"
URL = "https://storage.googleapis.com/quickdraw_dataset/full/numpy_bitmap/{}.npy"
HEADER = 80   # bytes before the pictures start


def download():
    """Only the first 10,000 drawings of each class (8 MB each), not the full 100 MB files."""
    count = TRAIN + VALIDATION + TEST
    parts = []
    for name in CLASSES:
        last = HEADER + count * 784 - 1
        request = urllib.request.Request(URL.format(name), headers={"Range": f"bytes=0-{last}"})
        raw = urllib.request.urlopen(request).read()
        assert raw[:6] == b"\x93NUMPY" and raw[HEADER - 1:HEADER] == b"\n", "unexpected file header"
        parts.append(np.frombuffer(raw[HEADER:], np.uint8).reshape(count, 784))
    DATA.parent.mkdir(exist_ok=True)
    np.save(DATA, np.stack(parts))


def load():
    """Returns {part: (pictures, labels)} with pictures between 0 and 1."""
    if not DATA.exists():
        download()
    x = torch.from_numpy(np.load(DATA))                 # class, drawing, 784
    parts, start = {}, 0
    for name, n in [("train", TRAIN), ("validation", VALIDATION), ("test", TEST)]:
        pictures = x[:, start:start + n].reshape(-1, 1, 28, 28).float() / 255
        parts[name] = pictures, torch.arange(len(CLASSES)).repeat_interleave(n)
        start += n
    return parts
