# Doodle Plate

**[Try it in your browser](https://portfolio.kabelmadouae.com/doodle-plate/)**

Draw something on the plate and a neural network says what it is. It knows 100 things, from people and giraffes to pineapples. The network takes 88 KB and runs inside the page, with no server and no library.

![A giraffe on the plate, recognised by the network](images/plate.png)

I trained a large network in PyTorch, then tried to make it small and fast without losing much:

| Network | Correct | Size of the weights | Time per drawing |
|---|---|---|---|
| Large | 83.5% | 1,160 KB | 351 µs |
| Small, learning alone | 78.6% | 344 KB | 26 µs |
| Small, taught by the large one | 79.1% | 344 KB | 26 µs |
| **Taught, stored as int8 (on the page)** | **79.2%** | **88 KB** | **26 µs** |
| Taught, calculated in int8 | 79.1% | 88 KB | 33 µs |

The network on the page is 13 times smaller and about 14 times faster than the large one, for 4.3 points of accuracy. The right answer is among its first three guesses 90.3% of the time.

Measured on 100,000 drawings that no network had seen, 1,000 of each thing. Rows two and three are averages of 3 training runs, and the int8 rows use one of those runs. Times are for ONNX Runtime on one core of an Intel Xeon at 2.30 GHz.

Built with Python, PyTorch, ONNX Runtime and plain JavaScript.

## What I learned

- **The architecture did most of the work on speed.** In the small network every layer halves the picture, so there is little left to compute.
- **Storing weights as int8 was free.** Four times smaller, with the same accuracy.
- **Calculating in int8 was slower here.** 33 µs instead of 26. My guess is that with a network this small, converting the numbers costs more than it saves. I have not proved that.
- **Learning from the large network helped a little.** It added 0.5 points, and it was better in all three runs. Following the large network's doubts more closely (more heat) helped less.
- **More things to know means more to confuse.** An earlier version knew 16 things and was right 91.9% of the time. With 100, there are birds that look like ducks (117 of 1,000) and hot air balloons that look like light bulbs (124 of 1,000). Dragons are the hardest, at 37%.

## Run it

```bash
pip install -r requirements.txt
python -m doodle.run               # download, train, shrink, measure. About an hour on 4 processor cores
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
| The things it knows | `GROUPS` in `doodle/data.py`, then delete the `data` folder and run the training again |
| The size of the small network | `small()` in `doodle/models.py`. The page only knows layers that halve the picture, so other kinds also need code in `site/model.js` |
| How closely it copies the large one | `TEACHING` in `doodle/run.py` |
| Colours of the drawing and bars | the top of `site/draw.js` |
| Colours of the page and buttons | `:root` at the top of `site/style.css` |
| The logo | `site/favicon.svg` |
| Text, brush and page style | `site/config.js`, `site/main.js`, `site/index.html`, `site/style.css` |

## Limits

- It always picks one of its 100 things, even if you draw a violin.
- The dataset has no "person". What I call a person comes from its drawings of yoga, so unusual people may be missed: it gets 52% of the yoga test drawings right.
- The times come from one processor. A phone will give others.
- The drawings were made in a 20-second game, so careful drawings may confuse it.

## Drawings

From the [Quick, Draw! dataset](https://github.com/googlecreativelab/quickdraw-dataset) by Google, licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The code downloads them. The MIT licence of this repository covers the code.

The fonts are Instrument Serif, Inter Tight and Doto, under the SIL Open Font License. The licences are in `site/fonts/`.
