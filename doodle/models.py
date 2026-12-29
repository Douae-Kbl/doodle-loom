"""Two networks for the same job: a big one, and one small enough for a web page."""
from torch import nn

from .data import CLASSES


def block(inputs, outputs, stride=1):
    return [nn.Conv2d(inputs, outputs, 3, stride, padding=1), nn.BatchNorm2d(outputs), nn.ReLU()]


def big(classes=len(CLASSES)):
    return nn.Sequential(
        *block(1, 32), nn.MaxPool2d(2),
        *block(32, 64), *block(64, 64), nn.MaxPool2d(2),
        *block(64, 128), *block(128, 128),
        nn.AdaptiveAvgPool2d(1), nn.Flatten(), nn.Linear(128, classes))


def small(classes=len(CLASSES)):
    """Each layer halves the picture, so there is little left to compute."""
    return nn.Sequential(
        *block(1, 16, 2), *block(16, 32, 2), *block(32, 64, 2), *block(64, 64, 2),   # 28 -> 14 -> 7 -> 4 -> 2
        nn.Flatten(), nn.Linear(64 * 2 * 2, classes))


def parameters(model):
    return sum(p.numel() for p in model.parameters())
