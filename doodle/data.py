"""100 kinds of drawings from Google's Quick, Draw! dataset, as 28 x 28 pictures."""
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import quote

import numpy as np
import torch

GROUPS = {
    "people": "yoga, face, hand, foot, eye, ear, mouth, skull, angel, mermaid",
    "animals": "bat, bear, bee, bird, butterfly, camel, cat, cow, crab, dolphin, dragon, duck, elephant, "
               "fish, flamingo, frog, giraffe, hedgehog, horse, kangaroo, lion, monkey, mouse, octopus, "
               "owl, penguin, pig, rabbit, sea turtle, shark, sheep, snail, snake, spider, swan, whale",
    "nature": "cactus, cloud, flower, leaf, lightning, moon, mountain, mushroom, palm tree, rainbow, "
              "snowflake, star, sun, tree",
    "food": "apple, banana, birthday cake, carrot, grapes, hamburger, ice cream, pineapple, pizza, "
            "strawberry",
    "places and vehicles": "airplane, bicycle, bus, car, castle, helicopter, hot air balloon, house, sailboat, tent, "
                           "train, windmill",
    "things": "book, candle, chair, crown, envelope, eyeglasses, guitar, hat, key, ladder, light bulb, "
              "scissors, snowman, sock, t-shirt, teapot, toothbrush, umbrella",
}
CLASSES = sorted(name for names in GROUPS.values() for name in names.split(", "))
SHOWN_AS = {"yoga": "person"}   # there is no "person" in the dataset; yoga is the only one with whole people
TRAIN, VALIDATION, TEST = 5000, 500, 1000   # drawings per class
DATA = Path(__file__).parent.parent / "data" / "drawings.npy"
URL = "https://storage.googleapis.com/quickdraw_dataset/full/numpy_bitmap/{}.npy"
HEADER = 80   # bytes before the pictures start


def fetch(name):
    """The first drawings of one kind (5 MB), not the full 100 MB file."""
    count = TRAIN + VALIDATION + TEST
    request = urllib.request.Request(URL.format(quote(name)), headers={"Range": f"bytes=0-{HEADER + count * 784 - 1}"})
    raw = urllib.request.urlopen(request).read()
    assert raw[:6] == b"\x93NUMPY" and raw[HEADER - 1:HEADER] == b"\n", "unexpected file header"
    return np.frombuffer(raw[HEADER:], np.uint8).reshape(count, 784)


def download():
    with ThreadPoolExecutor(8) as pool:
        drawings = np.stack(list(pool.map(fetch, CLASSES)))
    DATA.parent.mkdir(exist_ok=True)
    np.save(DATA, drawings)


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
