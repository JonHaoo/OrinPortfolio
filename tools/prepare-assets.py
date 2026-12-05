#!/usr/bin/env python3
"""
资产落地管线 · prepare-assets.py

为什么需要这个脚本：
  生成图与图库图带右下角平台水印、体积偏大、命名不可读。
  站点需要的是：无水印、统一色域、WebP、语义化命名的成品。
  一次性脚本处理，避免每次手工裁切，也保证可复现。

规则：
  · 统一裁掉底部 80px —— 平台水印所在带，多为地面留白，裁切损失可忽略
  · 输出 WebP quality 88 / method 6（体积与肉眼质量的最优折点）
  · 最长边不超过 2000px（通栏媒体在 1680 max-w 下 2x 屏足够）
  · 保留 sRGB，不嵌 ICC（浏览器默认按 sRGB 处理，去掉可省 3-4KB）

用法：
  python3 tools/prepare-assets.py <输入目录> <输出目录> [--crop-bottom N] [--quality N]
  例：python3 tools/prepare-assets.py .temp/raw public/media/editorial
"""

import argparse
import sys
from pathlib import Path

try:
    from PIL import Image, ImageFilter, ImageStat
    import numpy as np
except ImportError:
    sys.exit("缺少 Pillow：python3 -m pip install --user pillow")


def warmth(im: Image.Image) -> float:
    """暖度指标：R 均值减 B 均值。正值为暖，站点暖纸底 #F4F0E8 基准为 +12。"""
    r, g, b = ImageStat.Stat(im).mean[:3]
    return r - b


def normalize_warmth(im: Image.Image, target: float, max_gain: float = 1.12) -> Image.Image:
    """
    把暖度（R均值 - B均值）拉向目标值：只调 B 通道，不动 R/G。

    注意方向：B 增大 → R-B 减小 → 画面变冷。因此不能直接用 (target - current) 当增量。
    正确推导：R - B' = target  →  B' = R - target  →  gain = (R - target) / B。

    为什么只调 B：R、G 承载主体的明暗与质感，动它会改变对比度。色温偏差在图片上
    主要表现为蓝通道偏移，动 B 的副作用最小。

    为什么有 max_gain 上限：暗图（均值 <40）像素基数小，大幅提 B 会在暗部产生色噪。
    超过上限就停在边界，宁可保留一点色偏，不引入脏台阶——本批 desk-dusk 亮度仅 26，
    校正会被此上限截断，属预期行为。
    """
    r, g, b = im.split()
    mean_r, _, mean_b = ImageStat.Stat(im).mean[:3]
    if mean_b < 1:
        return im
    delta = abs((mean_r - mean_b) - target)
    if delta < 1.5:
        return im
    gain = (mean_r - target) / mean_b
    gain = min(max(gain, 1 / max_gain), max_gain)
    b = b.point(lambda v: max(0, min(255, int(v * gain))))
    return Image.merge("RGB", (r, g, b))


def grade(im: Image.Image, gamma: float, contrast: float, sat: float, sharpen: float) -> Image.Image:
    """
    调色：提亮中间调 + 拉开对比 + 降饱和 + 锐化。

    为什么不直接拉 brightness：
      背景图的问题不是「整体暗」，而是「中间调全挤在 50–150 的窄带、两端没有像素」。
      简单提亮会把整幅图抬成一层灰雾，对比度反而更低，看起来更脏更糊。
      所以先做 gamma 抬中间调（不动黑场），再用 S 曲线把中间调向两端拉开，
      最后降饱和去掉浑浊的黄，锐化补回清晰度。

    参数含义：
      gamma    <1 提亮中间调（0.86 约等于 +1/3 档）；>1 压暗。黑场不受影响。
      contrast 围绕 0.5 的线性拉伸；>1 提高对比。1.16 约等于拉开 16%。
      sat      饱和度倍数；<1 去浑。0.86 表示降 14%。
      sharpen  锐化强度（1.0 = 不锐化）。
    """
    arr = np.asarray(im).astype(np.float32) / 255.0

    # 1) gamma：只动中间调，黑场保持
    if gamma != 1.0:
        arr = np.power(np.clip(arr, 0, 1), gamma)

    # 2) 对比：围绕中灰拉伸。限制下界避免死黑成块
    if contrast != 1.0:
        arr = (arr - 0.5) * contrast + 0.5

    # 3) 饱和：向亮度轴收缩，去掉发黄发浑
    if sat != 1.0:
        lum = (arr @ np.array([0.299, 0.587, 0.114], dtype=np.float32))[..., None]
        arr = lum + (arr - lum) * sat

    arr = np.clip(arr, 0, 1)
    out = Image.fromarray((arr * 255.0 + 0.5).astype(np.uint8))

    if sharpen != 1.0:
        out = out.filter(
            ImageFilter.UnsharpMask(radius=1.5, percent=int(round(110 * sharpen)), threshold=3)
        )
    return out


def process(src: Path, out_dir: Path, crop_bottom: int, quality: int, max_edge: int,
            warm_target: float | None, grading: dict | None) -> Path | None:
    if src.suffix.lower() not in {".png", ".jpg", ".jpeg", ".webp"}:
        return None

    im = Image.open(src).convert("RGB")
    w, h = im.size

    # 裁水印带
    if crop_bottom and h > crop_bottom * 2:
        im = im.crop((0, 0, w, h - crop_bottom))
        w, h = im.size

    # 限最长边
    if max(w, h) > max_edge:
        ratio = max_edge / max(w, h)
        im = im.resize((round(w * ratio), round(h * ratio)), Image.LANCZOS)

    # 色温归一（在缩放之后做：插值会轻微改变均值）
    if warm_target is not None:
        im = normalize_warmth(im, warm_target)

    # 调色放在色温之后：先把白平衡拉正，再做反差，否则色偏会被对比度放大
    if grading:
        im = grade(im, **grading)

    out = out_dir / (src.stem + ".webp")
    im.save(out, "WEBP", quality=quality, method=6)
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("src_dir")
    ap.add_argument("out_dir")
    ap.add_argument("--crop-bottom", type=int, default=80, help="裁掉的底部像素（去水印带），0 关闭")
    ap.add_argument("--quality", type=int, default=88)
    ap.add_argument("--max-edge", type=int, default=2000)
    ap.add_argument(
        "--warm-target",
        type=float,
        default=None,
        help="色温归一目标（R均值-B均值）。站点暖纸底为 +12，建议图片取 +14～+16；不填则跳过",
    )
    ap.add_argument("--gamma", type=float, default=1.0, help="<1 提亮中间调，黑场不动")
    ap.add_argument("--contrast", type=float, default=1.0, help=">1 拉开对比")
    ap.add_argument("--sat", type=float, default=1.0, help="<1 降饱和去浑")
    ap.add_argument("--sharpen", type=float, default=1.0, help="锐化强度，1.0 为不锐化")
    args = ap.parse_args()

    src_dir = Path(args.src_dir)
    out_dir = Path(args.out_dir)
    if not src_dir.is_dir():
        sys.exit(f"输入目录不存在：{src_dir}")
    out_dir.mkdir(parents=True, exist_ok=True)

    done = 0
    for f in sorted(src_dir.iterdir()):
        grading = None
        if (args.gamma, args.contrast, args.sat, args.sharpen) != (1.0, 1.0, 1.0, 1.0):
            grading = dict(gamma=args.gamma, contrast=args.contrast,
                           sat=args.sat, sharpen=args.sharpen)
        out = process(f, out_dir, args.crop_bottom, args.quality, args.max_edge,
                      args.warm_target, grading)
        if out:
            kb = out.stat().st_size / 1024
            print(f"{f.name}  →  {out.name}  {kb:.0f}KB")
            done += 1
    print(f"\n完成 {done} 张 → {out_dir}")


if __name__ == "__main__":
    main()
