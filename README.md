# Doodle Plate

Paint something on a porcelain plate and a neural network says what it is. The network takes 14.6 KB and runs inside the page, with no server and no library.

![A bicycle painted on the plate, recognised by the network](images/plate.png)

I trained a large network in PyTorch, then tried to make it small and fast without losing much:

| Network | Correct | Size of the weights | Time per drawing |
|---|---|---|---|
| Large | 95.5% | 630 KB | 174 µs |
| Small, learning alone | 91.7% | 56.4 KB | 12 µs |
| Small, taught by the large one | 91.8% | 56.4 KB | 12 µs |
| **Taught, stored as int8 (on the page)** | **91.9%** | **14.6 KB** | **12 µs** |
| Taught, calculated in int8 | 91.9% | 14.6 KB | 18 µs |

The network on the page is 43 times smaller and about 15 times faster than the large one, for 3.6 points of accuracy.

Measured on 32,000 drawings that no network had seen. Rows two and three are averages of 3 training runs, and the int8 rows use one of those runs. Times are for ONNX Runtime on one core of an Intel Xeon at 2.30 GHz.

## What I learned

- **The architecture did most of the work.** The small network has three narrow convolution layers instead of five wide ones, and each layer halves the picture, so there is little left to compute. That alone made it 11 times smaller and about 15 times faster.
- **Storing weights as int8 was nearly free.** Four times smaller, and 0.03 points lost.
- **Calculating in int8 was slower here.** 18 µs instead of 12. My guess is that with a network this small, converting the numbers costs more than it saves. I have not proved that.
- **Learning from the large network barely helped.** It added 0.1 points, which is less than the difference between two training runs. Copying the large network more closely made the small one worse.
- **It mixes up what people would.** Mushrooms become umbrellas 88 times out of 2,000. Cats are the hardest, at 86.1%.

## Run it

```bash
pip install -r requirements.txt
python -m doodle.run               # download, train, shrink, measure. Slow on a laptop without a GPU
python -m pytest
node --test tests/model.test.js    # the page gives the same answers as PyTorch
```

To try the page, open `site/index.html`. The trained network is already in `site/data/`, so you do not need to train anything first.

## Where things are

| File | What it does |
|---|---|
| `doodle/models.py` | the two networks |
| `doodle/train.py` | training, with or without the large network as a teacher |
| `doodle/shrink.py` | folds batch normalisation into the convolutions and rounds the weights to int8 |
| `doodle/measure.py` | accuracy and speed with ONNX Runtime |
| `site/model.js` | the small network again, in 60 lines of JavaScript |

## Change it

| I want to change | Edit |
|---|---|
| The things it knows | `CLASSES` in `doodle/data.py`, then delete the `data` folder and run the training again |
| The size of the small network | `small()` in `doodle/models.py`. The page only knows layers that halve the picture, so other kinds also need code in `site/model.js` |
| How closely it copies the large one | `TEACHING` in `doodle/run.py` |
| Colours of the porcelain | the top of `site/porcelain.js` |
| Text, brush and page style | `site/config.js`, `site/main.js`, `site/index.html`, `site/style.css` |

## Limits

- It always picks one of its 16 things, even if you draw a chair.
- The times come from one processor. A phone will give others.
- The drawings were made in a 20-second game, so careful drawings may confuse it.

## Drawings

From the [Quick, Draw! dataset](https://github.com/googlecreativelab/quickdraw-dataset) by Google, licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The code downloads them. The MIT licence of this repository covers the code.
