"""Materialize synthetic K/V pages on an Apple GPU. No model or prompts.

The measurement is the sum of unique tensors' nbytes after evaluation.
It is intentionally distinct from allocator peak or total device memory.
"""
import argparse
from dataclasses import dataclass
import json
from pathlib import Path
import platform

import mlx.core as mx

LAYERS, HEADS, PAGE, DIM, GROUP = 32, 4, 64, 128, 32
SEED = 678


@dataclass
class Page:
    serial: int
    arrays: tuple
    valid: int


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def compare(left, right, a, b):
    return all(mx.array_equal(x[..., a:b, :], y[..., a:b, :]).item() for x, y in zip(left, right))


class Arena:
    def __init__(self, bits):
        self.bits = bits
        self.pages = []
        self.copies = 0

    def new(self, added, tail=None):
        used = tail.valid if tail else 0
        require(0 < added <= PAGE - used, "bad append")
        shape = (LAYERS, 2, HEADS, PAGE, DIM)
        # One physical allocation covers both K/V axes across all 32 layers.
        values = mx.random.normal(shape).astype(mx.bfloat16)
        parts = (values,) if self.bits == 16 else tuple(mx.quantize(
            values, group_size=GROUP, bits=self.bits, mode="affine"))
        if tail:
            parts = tuple(mx.concatenate([old[..., :used, :], new[..., used:, :]], axis=-2)
                          for old, new in zip(tail.arrays, parts))
            self.copies += 1
        mx.eval(*parts)
        if tail:
            require(compare(tail.arrays, parts, 0, used), "packed prefix changed")
            require(not compare(tail.arrays, parts, used, used+1), "first new slot not written")
        p = Page(len(self.pages), parts, used+added)
        self.pages.append(p)
        return p

    def append(self, base, count):
        # The parent stays live. A child initially references exactly the parent's pages.
        sequence = list(base)
        while count:
            tail = sequence.pop() if sequence and sequence[-1].valid < PAGE else None
            take = min(count, PAGE - (tail.valid if tail else 0))
            sequence.append(self.new(take, tail))
            count -= take
        return sequence

    def payload(self):
        return sum(t.nbytes for p in self.pages for t in p.arrays)


def experiment(name, bits, prefix, additions):
    mx.random.seed(SEED)
    store = Arena(bits)
    parent = store.append([], prefix)
    before = store.payload()
    parent_ids = [p.serial for p in parent]
    forks = [store.append(parent, n) for n in additions]
    owned = set(parent_ids)
    branches = []
    for child, n in zip(forks, additions):
        require(sum(p.valid for p in child) == prefix+n, "wrong visible length")
        shared = 0
        while shared < len(parent) and child[shared] is parent[shared]:
            shared += 1
        private = [p.serial for p in child[shared:]]
        require(owned.isdisjoint(private), "overlapping private pages")
        owned.update(private)
        branches.append(dict(newTokens=n, shared=shared, private=private))
    require(len(owned) == len(store.pages), "unreachable page")
    require([p.serial for p in parent] == parent_ids, "parent changed")
    for p in store.pages:
        require(all(a.shape == b.shape and a.dtype == b.dtype for a, b in zip(
            p.arrays, store.pages[0].arrays)), "inconsistent page")
    components = [dict(shape=list(t.shape), dtype=str(t.dtype).split(".")[-1], bytes=t.nbytes)
                  for t in store.pages[0].arrays]
    return dict(case=name, format={4:"q4", 8:"q8", 16:"bf16"}[bits], prefix=prefix,
                parent=parent_ids, branches=branches, physicalPages=len(store.pages),
                copiedTails=store.copies, componentLayout=components, parentBytes=before,
                tensorBytes=store.payload())


def matrix():
    for bits, count in [(16, 4), (8, 13), (4, 30)]:
        for p, cap in [(1023, count), (1024, 2*count)]:
            for n in (cap, cap+1):
                yield f"edge-{bits}-{p}-{n}", bits, p, [2]*n
    yield "mixed-fits", 8, 1023, [1]*10+[2]*8
    yield "mixed-over", 8, 1023, [1]*9+[2]*9
    yield "empty-forks", 8, 1023, [0, 0, 1, 2, 65, 66]
    for n in [33, 36, 37, 64, 65]:
        yield f"padding-{n}", 8, 0, [n]


def contiguous():
    # A separate reference uses exactly the occupied slots, with no page padding.
    out = {}
    for n in [33, 36, 37, 64, 65]:
        values = mx.random.normal((LAYERS, 2, HEADS, n, DIM)).astype(mx.bfloat16)
        mx.eval(values)
        out[str(n)] = values.nbytes
    return out


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    opt = parser.parse_args()
    require(not opt.out.exists(), "Use a fresh output file")
    require(mx.metal.is_available(), "Use an Apple Silicon machine with Metal")
    mx.set_default_device(mx.gpu)
    mx.set_cache_limit(96 << 20)
    model = mx.device_info().get("device_name", "Apple GPU")
    data = dict(scope="unique evaluated tensor payload", mlx=mx.__version__, gpu=model,
                os="macOS "+platform.mac_ver()[0], seed=SEED, page=PAGE, layers=LAYERS,
                heads=HEADS, headDim=DIM, group=GROUP, components=["K", "V"], rows=[])
    for task in matrix():
        item = experiment(*task)
        data["rows"].append(item)
        print(item["case"], item["physicalPages"], item["tensorBytes"], flush=True)
    data["compactBF16"] = contiguous()
    with opt.out.open("x", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
        f.write("\n")
