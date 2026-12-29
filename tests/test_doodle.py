import base64

import numpy as np
import torch

from doodle.data import CLASSES
from doodle.models import big, parameters, small
from doodle.shrink import int8_weights, merge_batchnorm, pack, to_int8
from doodle.train import accuracy, ask, train

X = torch.rand(4, 1, 28, 28)


def test_both_models_give_one_score_per_class():
    assert big()(X).shape == small()(X).shape == (4, len(CLASSES))
    assert parameters(small()) * 3 < parameters(big())


def test_merging_batchnorm_changes_nothing():
    for make in (big, small):
        model = make()
        model(torch.rand(32, 1, 28, 28))      # gives batch normalisation something to remember
        model.eval()
        assert torch.allclose(model(X), merge_batchnorm(model)(X), atol=1e-4)


def test_rounding_error_is_at_most_half_a_step():
    w = torch.randn(8, 4, 3, 3)
    whole, scale = to_int8(w)
    error = (whole * scale[:, None, None, None] - w).abs()
    assert (error <= scale[:, None, None, None] / 2 + 1e-6).all()
    assert whole.abs().amax() == 127


def test_packed_weights_can_be_read_back():
    model = merge_batchnorm(small())
    first = pack(model)[0]
    whole = np.frombuffer(base64.b64decode(first["weights"]), np.int8).reshape(first["shape"])
    back = whole * np.array(first["scale"]).reshape(-1, 1, 1, 1)
    assert np.allclose(back, int8_weights(model)[0].weight.detach().numpy(), atol=1e-5)


def test_training_learns_an_easy_task_with_and_without_a_teacher():
    y = torch.arange(1024) % 2
    x = torch.zeros(1024, 1, 28, 28)
    x[y == 1, :, 10:18] = 1
    torch.manual_seed(0)
    teacher = train(small(2), (x, y), epochs=5, batch=64)
    assert accuracy(teacher, (x, y)) > 0.95
    torch.manual_seed(1)
    assert accuracy(train(small(2), (x, y), epochs=5, hints=ask(teacher, x), batch=64), (x, y)) > 0.95
