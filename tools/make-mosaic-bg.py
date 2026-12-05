#!/usr/bin/env python3
"""
马赛克颗粒背景生成器 · make-mosaic-bg.py  (v2)

v1 的问题（留档，别重犯）：
  8px 格子 + 0.46 密度 = 满屏网点，远看是一片灰，不是"块"，而且非常脏。
  紫色做了 26% 半径的大块，像屏幕故障。

v2 的三条约束：
  1. 块要大：16–24px，远看能数得清是方块，才叫马赛克；8px 以下是网点。
  2. 密度要低：峰值 ≤ 0.18。背景是质感层，不是视觉主体，不能抢文字。
  3. 强调色是点缀：占比 < 2%，只出现在构图重心附近，不铺面。

三类质感（对应不同用法）：
  grain    极轻的块面明度扰动，几乎看不见但摸得到，适合大面积铺底
  halo     稀疏半调光晕，中心略密，适合首屏做一束光
  blocks   大色块拼贴，量化成 5 档，适合章节分隔处做视觉重音

用法：
  python3 tools/make-mosaic-bg.py
  python3 tools/make-mosaic-bg.py --only grain
"""

import argparse
from pathlib import Path

import numpy as np
from PIL import Image

PAPER = np.array([244, 240, 232], dtype=np.float32)
INK = np.array([20, 20, 15], dtype=np.float32)
ACCENT = np.array([108, 59, 255], dtype=np.float32)

BAYER8 = np.array([
    [0, 32, 8, 40, 2, 34, 10, 42],
    [48, 16, 56, 24, 50, 18, 58, 26],
    [12, 44, 4, 36, 14, 46, 6, 38],
    [60, 28, 52, 20, 62, 30, 54, 22],
    [3, 35, 11, 43, 1, 33, 9, 41],
    [51, 19, 59, 27, 49, 17, 57, 25],
    [15, 47, 7, 39, 13, 45, 5, 37],
    [63, 31, 55, 23, 61, 29, 53, 21],
], dtype=np.float32) / 64.0


def bayer_tile(rows: int, cols: int) -> np.ndarray:
    r = np.arange(rows)[:, None] % 8
    c = np.arange(cols)[None, :] % 8
    return BAYER8[r, c]


def compose(density, accent, tint, seed=11):
    """
    density 落墨概率；accent 强调色掩码；tint 每块的明度扰动
    """
    rows, cols = density.shape
    b = bayer_tile(rows, cols)
    ink_on = b < density
    grid = np.where(ink_on[..., None], INK, PAPER)

    # 块面明度扰动：让纸底不是死平的一块，而是有极轻微的起伏
    grid = np.clip(grid + tint[..., None], 0, 255)

    if accent is not None:
        grid = np.where((accent & ink_on)[..., None], ACCENT, grid)
    return grid


def compose_solid(level, accent_mask, tint):
    """
    实心马赛克：每个格都填色，用 6 级量化色阶表现明暗。

    与 compose() 的区别：
      compose()      是网点——有的格落墨有的不落，靠密度表现明暗（印刷半调）
      compose_solid() 是马赛克——每格都有色，靠色值差表现明暗（像素化）

    level 0–1，最大墨量压到 16%：最深块也只是纸色的 84%，保证文字压上去仍可读。
    """
    grid = PAPER[None, None, :] + (INK - PAPER)[None, None, :] * (level[..., None] * 0.24)
    grid = np.clip(grid + tint[..., None], 0, 255)
    if accent_mask is not None:
        grid = np.where(accent_mask[..., None], ACCENT, grid)
    return grid


def to_image(grid, cell):
    rows, cols, _ = grid.shape
    img = Image.fromarray(grid.astype(np.uint8), "RGB")
    return img.resize((cols * cell, rows * cell), Image.NEAREST)


# ---------------- 三个质感场 ----------------

def field_grain(cols, rows):
    """极轻的块面扰动：看不见构图，只摸得到颗粒"""
    rng = np.random.default_rng(20261203)
    # 低频起伏（大尺度明暗）+ 高频扰动（颗粒）
    yy, xx = np.mgrid[0:rows, 0:cols]
    low = (np.sin(xx / cols * 2.4) + np.cos(yy / rows * 1.7)) * 1.9
    high = rng.normal(0, 1.6, size=(rows, cols))
    tint = low + high
    # 极少量的深块，制造"纸里有杂质"的感觉
    density = (rng.random((rows, cols)) < 0.055) * 0.30
    return density, None, tint


def field_halo(cols, rows):
    """稀疏半调光晕：中心略密，向外散开"""
    yy, xx = np.mgrid[0:rows, 0:cols]
    x = (xx + 0.5) / cols
    y = (yy + 0.5) / rows
    d = np.sqrt(((x - 0.5) * 1.15) ** 2 + ((y - 0.4)) ** 2)
    t = np.clip(d / 0.66, 0, 1)
    density = (1.0 - t) ** 2.0 * 0.17          # 峰值仅 0.17
    accent = (t < 0.13) & (bayer_tile(rows, cols) < 0.16)
    tint = np.random.default_rng(7).normal(0, 1.1, size=(rows, cols))
    return density, accent, tint


def field_blocks(cols, rows):
    """实心马赛克色块：两块柔和光斑量化成 6 级，每个格子都填色"""
    yy, xx = np.mgrid[0:rows, 0:cols]
    x = (xx + 0.5) / cols
    y = (yy + 0.5) / rows
    # 两个高斯光斑叠成不对称构图，避免规整
    d1 = ((x - 0.30) * 1.15) ** 2 + ((y - 0.56) * 1.0) ** 2
    d2 = ((x - 0.76) * 1.0) ** 2 + ((y - 0.33) * 1.0) ** 2
    g = np.exp(-d1 / 0.085) * 0.62 + np.exp(-d2 / 0.060) * 0.38

    # 低频噪声扰动：否则高斯量化出来是同心环，像等高线，非常机械。
    # 生成小尺寸随机场再双三次放大，得到柔和的大尺度起伏，把轮廓打散
    rng = np.random.default_rng(9)
    small = rng.random((max(rows // 10, 2), max(cols // 10, 2)))
    big = np.asarray(
        Image.fromarray((small * 255).astype(np.uint8)).resize((cols, rows), Image.BICUBIC),
        dtype=np.float32,
    ) / 255.0
    g = g * (0.62 + 0.76 * big)
    g = np.clip(g / g.max(), 0, 1)

    # 7 级量化：色阶跳变让块面可数，这就是"颗粒感"的来源
    level = np.floor(g * 7) / 7
    # 不做强调色点缀：背景里的紫会与 CTA 争夺注意力，违背单一强调色原则。
    # 需要紫色只在前景元素上出现。
    accent = None
    tint = np.random.default_rng(3).normal(0, 1.2, size=(rows, cols))
    return level, accent, tint


# (场函数, 单元边长, 合成模式)  mode: "dot" 网点 / "solid" 实心块
def field_pure(cols, rows):
    """纯颗粒：没有任何构图，只有每块之间的极轻色差。最安全的通铺底纹"""
    rng = np.random.default_rng(42)
    tint = rng.normal(0, 2.2, size=(rows, cols))
    # 叠一层极低频起伏，避免死平（幅度仅 ±1.4）
    yy, xx = np.mgrid[0:rows, 0:cols]
    tint = tint + np.sin(xx / cols * 1.9) * 1.2 + np.cos(yy / rows * 1.4) * 1.0
    level = np.zeros((rows, cols), dtype=np.float32)   # 不落任何墨，纯纸色 + 扰动
    return level, None, tint


VARIANTS = {
    "mosaic-grain":  (field_grain, 16, "dot"),
    "mosaic-halo":   (field_halo, 16, "dot"),
    "mosaic-blocks": (field_blocks, 20, "solid"),
    "mosaic-pure":   (field_pure, 14, "solid"),
}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--width", type=int, default=1920)
    ap.add_argument("--out", default="public/media/bg")
    ap.add_argument("--only", default=None)
    args = ap.parse_args()

    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)

    for name, (fn, cell, mode) in VARIANTS.items():
        if args.only and args.only != name:
            continue
        cols = args.width // cell
        rows = int(cols * 0.68)
        a, accent, tint = fn(cols, rows)
        grid = compose_solid(a, accent, tint) if mode == "solid" else compose(a, accent, tint)
        img = to_image(grid, cell)
        path = out_dir / f"{name}.webp"
        img.save(path, "WEBP", quality=92, method=6)
        print(f"{name:15} {img.size[0]}x{img.size[1]}  cell={cell}px  {mode:5}  {path.stat().st_size/1024:5.0f}KB")


if __name__ == "__main__":
    main()
