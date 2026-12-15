# Put the source painting back into the centre of the model's outpainted canvas (lined up first), feathered, so the
# visible mat is exactly the original and only the margin is new.
import sys, numpy as np
from PIL import Image
from scipy import ndimage as nd
src, outp, dst = sys.argv[1], sys.argv[2], sys.argv[3]
W, H, MX, MY = 1920, 1280, 230, 154
s = np.asarray(Image.open(src).convert('RGB').resize((W, H), Image.LANCZOS), float)
o = np.asarray(Image.open(outp).convert('RGB').resize((W + 2 * MX, H + 2 * MY), Image.LANCZOS), float)
# search the model's small drift (scale / shift) on the centre
g0 = nd.zoom(s.mean(2), .25); best = (1e9, 1, 0, 0)
for sc in np.arange(.98, 1.0201, .005):
    for dy in range(-5, 6):
        for dx in range(-5, 6):
            g = nd.zoom(o.mean(2), .25)
            c = np.array(g.shape) / 2
            w = nd.affine_transform(g, [sc, sc], offset=c - sc * c + [dy, dx], order=1, mode='nearest')
            y0, x0 = MY // 4, MX // 4
            e = np.abs(w[y0:y0 + g0.shape[0], x0:x0 + g0.shape[1]] - g0).mean()
            if e < best[0]: best = (e, sc, dx, dy)
_, sc, dx, dy = best
c2 = np.array(o.shape[:2]) / 2
o = np.stack([nd.affine_transform(o[..., ch], [sc, sc], offset=c2 - sc * c2 + [dy * 4, dx * 4], order=1, mode='nearest') for ch in range(3)], -1)
# feathered paste of the source; tone of the margin matched to the source along the seam
ring = np.zeros(o.shape[:2], bool); ring[MY:MY + H, MX:MX + W] = True
inner = nd.binary_erosion(ring, iterations=40)
band = ring & ~inner
for ch in range(3):
    full = o[..., ch].copy(); full[MY:MY + H, MX:MX + W] = s[..., ch]
    d = (full - o[..., ch]) * band
    num = nd.gaussian_filter(d, 60); den = nd.gaussian_filter(band.astype(float), 60)
    o[..., ch] += np.where(ring, 0, num / np.maximum(den, 1e-3) * np.clip(den * 4, 0, 1))
a = nd.gaussian_filter(nd.binary_erosion(ring, iterations=12).astype(float), 6)[..., None]
big = o.copy(); big[MY:MY + H, MX:MX + W] = s
o = big * a + o * (1 - a)
Image.fromarray(np.clip(o, 0, 255).round().astype(np.uint8)).save(dst)
print(dst, 'drift scale', round(sc, 3), 'shift', dx * 4, dy * 4, 'err', round(best[0], 1))
