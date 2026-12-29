"""Training, with or without a teacher."""
import torch
import torch.nn.functional as F


def shift(x):
    """Move each batch by up to 2 pixels, so the model does not rely on exact positions."""
    dx, dy = torch.randint(-2, 3, (2,)).tolist()
    return torch.roll(x, (dy, dx), (2, 3))


def accuracy(model, data, guesses=1):
    """How often the right answer is among the first guesses."""
    model.eval()
    x, y = data
    with torch.inference_mode():
        return sum((model(a).topk(guesses, 1).indices == b[:, None]).sum().item() for a, b in zip(x.split(1000), y.split(1000))) / len(y)


def ask(teacher, x):
    """The teacher's scores for every drawing. It is the slow one, so it looks only once."""
    with torch.inference_mode():
        scores = torch.cat([teacher.eval()(part) for part in x.split(1000)])
    return scores.clone()


def train(model, data, epochs, hints=None, seed=0, heat=4.0, weight=0.7, lr=4e-3, batch=256):
    """With hints from ask(), the model also learns from the teacher's doubts.

    A label only says "cat". The teacher says "cat, but a bit like a camel". Dividing the
    scores by `heat` makes those doubts larger, so there is more to learn from them.
    """
    torch.manual_seed(seed)
    x, y = data
    optimiser = torch.optim.AdamW(model.parameters(), lr=lr, weight_decay=1e-4)
    steps = epochs * (len(y) // batch)
    schedule = torch.optim.lr_scheduler.OneCycleLR(optimiser, lr, total_steps=steps)
    model.train()
    for _ in range(epochs):
        for picked in torch.randperm(len(y)).split(batch):
            if len(picked) < batch:
                continue
            pictures, labels = shift(x[picked]), y[picked]
            scores = model(pictures)
            loss = F.cross_entropy(scores, labels)
            if hints is not None:
                distance = F.kl_div(F.log_softmax(scores / heat, 1), F.softmax(hints[picked] / heat, 1), reduction="batchmean")
                loss = (1 - weight) * loss + weight * heat ** 2 * distance
            optimiser.zero_grad()
            loss.backward()
            optimiser.step()
            schedule.step()
    return model.eval()
