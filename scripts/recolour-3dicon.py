"""Recolour a 3dicons clay master into the Rinde green ramp.

The ramp is not invented here: it is read back out of the eight icons already
shipped in app/app/public/img/3d, pooled, as a table of output luminance to
output RGB. The clay master's own luminance is stretched onto that table's
range, so the original 3D shading survives and only the hue moves. That is the
same treatment internal/ASSETS.md records for the first eight.
"""
from PIL import Image
import numpy as np, glob, sys

SHIPPED = sorted(glob.glob("app/app/public/img/3d/*.png"))

def build_lut():
    L, R = [], []
    for f in SHIPPED:
        a = np.array(Image.open(f).convert("RGBA")).astype(float)
        m = a[..., 3] > 230
        p = a[..., :3][m]
        L.append(0.2126 * p[:, 0] + 0.7152 * p[:, 1] + 0.0722 * p[:, 2])
        R.append(p)
    L = np.concatenate(L); R = np.concatenate(R)
    keys, vals = [], []
    for lo in range(0, 256, 5):
        s = (L >= lo) & (L < lo + 5)
        if s.sum() > 150:
            keys.append(lo + 2.5); vals.append(R[s].mean(0))
    return np.array(keys), np.array(vals)

def trim_square(im, size):
    a = np.array(im); ys, xs = np.nonzero(a[..., 3] > 8)
    im = im.crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))
    w, h = im.size; s = int(max(w, h) * 1.06)
    pad = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    pad.paste(im, ((s - w) // 2, (s - h) // 2))
    return pad.resize((size, size), Image.LANCZOS)

def main(src, dst):
    keys, vals = build_lut()
    lo_out, hi_out = keys[0], keys[-1]
    im = trim_square(Image.open(src).convert("RGBA"), 384)
    a = np.array(im).astype(float)
    alpha = a[..., 3]
    lum = 0.2126 * a[..., 0] + 0.7152 * a[..., 1] + 0.0722 * a[..., 2]
    m = alpha > 8
    # Percentile stretch, so one stray specular pixel cannot flatten the rest.
    lo_in, hi_in = np.percentile(lum[m], 1), np.percentile(lum[m], 99)
    t = np.clip((lum - lo_in) / (hi_in - lo_in), 0, 1)
    key = lo_out + t * (hi_out - lo_out)
    out = np.stack([np.interp(key, keys, vals[:, c]) for c in range(3)], -1)
    a[..., :3] = np.where(m[..., None], out, a[..., :3])
    Image.fromarray(a.round().clip(0, 255).astype(np.uint8)).save(dst)
    p = a[..., :3][alpha > 230]
    print(dst, "min", p.min(0).astype(int), "max", p.max(0).astype(int))

main(sys.argv[1], sys.argv[2])
