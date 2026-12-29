"""Make a trained model smaller: merge layers, then store weights as whole numbers."""
import base64
import copy

import torch
from torch import nn
from torch.nn.utils.fusion import fuse_conv_bn_eval


def merge_batchnorm(model):
    """After training, batch normalisation is only a scale and a shift, so the convolution can absorb it."""
    layers, out = list(copy.deepcopy(model).eval()), []
    for layer in layers:
        if isinstance(layer, nn.BatchNorm2d):
            out[-1] = fuse_conv_bn_eval(out[-1], layer)
        else:
            out.append(layer)
    return nn.Sequential(*out).eval()


def to_int8(weight):
    """One scale per output channel: the largest weight becomes 127, the rest follow."""
    flat = weight.flatten(1)
    scale = flat.abs().amax(1).clamp(min=1e-8) / 127
    return torch.round(flat / scale[:, None]).to(torch.int8).reshape(weight.shape), scale


def pack(model):
    """The model as plain data for JavaScript: int8 weights, and a few ordinary numbers per channel."""
    layers = []
    for layer in model:
        if isinstance(layer, (nn.Conv2d, nn.Linear)):
            whole, scale = to_int8(layer.weight.detach())
            layers.append({
                "type": "conv" if isinstance(layer, nn.Conv2d) else "linear",
                "shape": list(whole.shape),
                "weights": base64.b64encode(whole.numpy().tobytes()).decode(),
                "scale": [float(f"{v:.6g}") for v in scale],
                "bias": [float(f"{v:.6g}") for v in layer.bias.detach()],
            })
    return layers


def int8_weights(model):
    """The same model in PyTorch, with the rounding error included, to measure what it costs."""
    model = copy.deepcopy(model)
    for layer in model:
        if isinstance(layer, (nn.Conv2d, nn.Linear)):
            whole, scale = to_int8(layer.weight.detach())
            shape = (-1,) + (1,) * (whole.dim() - 1)
            layer.weight.data = whole.float() * scale.reshape(shape)
    return model


def packed_bytes(model):
    """One byte per weight, four per scale and bias."""
    return sum(l.weight.numel() + 8 * l.bias.numel() for l in model if isinstance(l, (nn.Conv2d, nn.Linear)))
