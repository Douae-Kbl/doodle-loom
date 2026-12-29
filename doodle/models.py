"""Two networks for the same job: a big one, and one small enough for a web page."""
from torch import nn

from .data import CLASSES


def block(inputs, outputs, stride=1):
    return [nn.Conv2d(inputs, outputs, 3, stride, padding=1), nn.BatchNorm2d(outputs), nn.ReLU()]


def big(classes=len(CLASSES)):
    return nn.Sequential(
        *block(1, 24), nn.MaxPool2d(2),
        *block(24, 48), *block(48, 48), nn.MaxPool2d(2),
        *block(48, 96), *block(96, 96),
        nn.AdaptiveAvgPool2d(1), nn.Flatten(), nn.Linear(96, classes))


def small(classes=len(CLASSES)):
    """Each layer halves the picture, so there is little left to compute."""
    return nn.Sequential(
        *block(1, 8, 2), *block(8, 16, 2), *block(16, 32, 2),   # 28 -> 14 -> 7 -> 4
        nn.Flatten(), nn.Linear(32 * 4 * 4, classes))


def parameters(model):
    return sum(p.numel() for p in model.parameters())
