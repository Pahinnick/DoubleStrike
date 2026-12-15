"""Cut a painting into back/far/middle/front parallax layers from a MoGe depth map + sky mask, no repainting.

usage: cutdepth.py <name>   (reads <name>_00001_.png, <name>_depth_00001_.png, <name>_skymask_00001_.png;
                             writes layers/<name>/{back,far,middle,front}.webp and layers/<name>_check.jpg)

- back = the sky mask; the rest is split by depth into far / middle / front (1-D k-means, so it adapts per scene).
- each layer's edge is snapped to the painting's own edges with a guided filter.
- behind nearer things, each layer is continued ("grown" from its own pixels by multi-scale normalized blur) only
  where it is the layer that actually touches that spot, up to the widest the layers can slide apart; so a cliff
  against the sky gets sky behind it, not middle ground. The back layer is filled everywhere.
"""
import os, sys
import numpy as np
from PIL import Image
from scipy import ndimage as nd

name = sys.argv[1]
OUT_W, OUT_H = (2380, 1588) if name.startswith('w') else (1920, 1280)   # w*: outpainted, 230/154 px margin
img = Image.open(f'{name}_00001_.png').convert('RGB').resize((OUT_W, OUT_H), Image.LANCZOS)
rgb = np.asarray(img, float)
H, W = rgb.shape[:2]
depth = np.asarray(Image.open(f'{name}_depth_00001_.png').convert('L').resize((W, H), Image.BILINEAR), float)
sky = np.asarray(Image.open(f'{name}_skymask_00001_.png').convert('L').resize((W, H), Image.NEAREST)) < 128

# --- split the land by depth (bright = near): first the frame (front) from the scene, then the scene into
# middle and far, each with a 1-D 2-means, so the middle layer is the scene's own landmarks, not the frame's rim
def two_means(v):
    c = np.quantile(v, [0.25, 0.75])
    for _ in range(30):
        lab = np.abs(v - c[0]) > np.abs(v - c[1])
        c = np.array([v[~lab].mean() if (~lab).any() else c[0], v[lab].mean() if lab.any() else c[1]])
    return c.mean()
d_raw = depth
d = nd.median_filter(depth, 3)
land = ~sky
t_front = two_means(d[land])
front = land & (d_raw >= t_front)
t_mid = two_means(d[land & ~front])
middle = land & ~front & (d >= t_mid)
def grounded(mid, far_land):
    """Middle pieces must stand on something: ones resting on far-layer ground (a clump cut out of a ridge) would
    slide off it as a floating block, so they go back to the far layer. Pieces against open sky, or reaching the
    bottom of the picture, stay."""
    lab, n = nd.label(mid); keep = np.zeros_like(mid)
    for i in range(1, n + 1):
        c = lab == i
        if c[int(mid.shape[0] * .97):].any(): keep |= c; continue
        below = np.zeros_like(c); below[6:] = c[:-6]; below &= ~c
        if below.sum() == 0 or (below & far_land).sum() / below.sum() < 0.5: keep |= c
    return keep
def tidy(m, open_it=1, min_share=0.0004):
    m = nd.binary_closing(m, iterations=3)
    if open_it: m = nd.binary_opening(m, iterations=open_it)
    lab, n = nd.label(m)
    if n:
        sz = nd.sum(m, lab, range(1, n + 1)); m = np.isin(lab, 1 + np.flatnonzero(sz > W * H * min_share))
    return m
front = tidy(front, open_it=0, min_share=0.0001)     # no opening: keep thin branches and grass in the front layer
middle = tidy(middle & ~front)
middle = grounded(middle, land & ~front & ~middle)
far = land & ~front & ~middle
back = ~(front | middle | far)
masks = {'back': back, 'far': far, 'middle': middle, 'front': front}
ORDER = ['back', 'far', 'middle', 'front']

# --- guided filter: soft alpha that follows the painting's own edges
def box(x, r): return nd.uniform_filter(x, 2 * r + 1, mode='reflect')
def guided(p, r=6, eps=2e-3, image=None):
    gray = (rgb if image is None else image).mean(2) / 255
    mI, mp = box(gray, r), box(p, r)
    a = (box(gray * p, r) - mI * mp) / (box(gray * gray, r) - mI * mI + eps)
    b = mp - a * mI
    return np.clip(box(a, r) * gray + box(b, r), 0, 1)

# --- grow a layer's colours into where it is hidden
def grow(known, image=None):
    small = lambda x: x[::2, ::2]
    k = small(known.astype(float)); src = small(rgb if image is None else image)
    fill = None
    for sig in (120, 48, 18, 6):
        den = nd.gaussian_filter(k, sig)
        est = np.stack([nd.gaussian_filter(src[..., ch] * k, sig) for ch in range(3)], -1) / np.maximum(den, 1e-6)[..., None]
        w = np.clip(den * 3, 0, 1)[..., None]
        fill = est if fill is None else fill * (1 - w) + est * w
    fill = np.repeat(np.repeat(fill, 2, 0), 2, 1)[:H, :W]
    return fill

EDGE = 6
# --- behind the edge framing: the same scene painted without it (edit model), lined up and colour-matched to the
# painting; the smeared fill only works for smooth things like sky, not for what a cliff or tree hides
def load_plate(path, hidden):
    """An edit-model painting of the scene without something, lined up and colour-matched to the painting where
    both show the same scene (away from the removed thing)."""
    if not os.path.exists(path):
        return None, None
    pl = np.asarray(Image.open(path).convert('RGB').resize((W, H), Image.LANCZOS), float)
    ref = ~nd.binary_dilation(hidden, iterations=20)
    pl_raw = None
    g0, g1 = nd.zoom(rgb.mean(2), 0.25), nd.zoom(pl.mean(2), 0.25); r4 = nd.zoom(ref.astype(float), 0.25, order=0) > 0.5
    cc = np.array(g0.shape) / 2; best = (1e9, 1, 0, 0)
    for sc in np.arange(0.97, 1.0301, 0.005):
        for dy in range(-6, 7, 2):
            for dx in range(-6, 7, 2):
                g = nd.affine_transform(g1, [sc, sc], offset=cc - sc * cc + [dy, dx], order=1, mode='nearest')
                e = np.abs(g - g0)[r4].mean()
                if e < best[0]: best = (e, sc, dx, dy)
    _, sc, dx, dy = best; c2 = np.array([H, W]) / 2
    warp = lambda x, order=1: nd.affine_transform(x, [sc, sc], offset=c2 - sc * c2 + [dy * 4, dx * 4], order=order, mode='nearest')
    pl = np.stack([warp(pl[..., ch]) for ch in range(3)], -1)
    for ch in range(3):
        a_, b_ = pl[..., ch][ref], rgb[..., ch][ref]
        pl[..., ch] = (pl[..., ch] - a_.mean()) * (b_.std() / max(a_.std(), 1e-6)) + b_.mean()
    # then region by region: keep the plate's detail but take the painting's broad colour wherever the painting shows
    # the scene (the edit drifts colour unevenly - Glacier's ice came out bluer and its sky yellower); behind the
    # removed thing the correction carries over from around it
    # anything the edit removed (the painting is clearly darker there) is not a colour reference either
    removed = nd.binary_dilation(nd.gaussian_filter(pl.mean(2), 2) - nd.gaussian_filter(rgb.mean(2), 2) > 25, iterations=8)
    rk = (ref & ~removed).astype(float)
    def nblur(x, sig): return nd.gaussian_filter(x * rk, sig) / np.maximum(nd.gaussian_filter(rk, sig), 1e-3)
    for ch in range(3):
        corr = nblur(rgb[..., ch], 14) - nblur(pl[..., ch], 14)
        far_corr = nblur(rgb[..., ch], 60) - nblur(pl[..., ch], 60)
        w = np.clip(nd.gaussian_filter(rk, 14) * 2, 0, 1)
        pl[..., ch] += corr * w + far_corr * (1 - w)
    print(os.path.basename(path), 'aligned: scale', round(sc, 3), 'shift', dx * 4, dy * 4, 'err', round(best[0], 1))
    return np.clip(pl, 0, 255), warp
# behind the edge framing, and (for big solid landmarks) behind the middle ground: the smeared fill only works for
# smooth things like sky and haze, not for what a cliff, tree or arch hides
plate, warp = load_plate(f'{name}_noframe_00001_.png', front)
layers = {}
if plate is not None and os.path.exists(f'{name}_noframe_depth_00001_.png'):
    # Everything behind the frame comes from ONE painting, the frame-free one, cut by its own depth map; only the
    # frame comes from the original. A bit of frame the depth map misses then just is not there behind, so nothing
    # can slide out as a ghost copy (mixing pixels of both paintings behind the frame did exactly that).
    near_frame = nd.binary_dilation(front, iterations=int(0.15 * W))
    darker = nd.gaussian_filter(plate.mean(2), 2) - nd.gaussian_filter(rgb.mean(2), 2)
    extra = near_frame & (darker > 25)        # the frame is darker than what the edit painted in its place
    extra = nd.binary_opening(nd.binary_closing(extra, iterations=3), iterations=1)
    lab, n = nd.label(extra)
    if n:
        touch = np.unique(lab[nd.binary_dilation(front, iterations=3) & extra]); extra = np.isin(lab, touch[touch > 0])
    print('frame grown by', round(float((extra & ~front).mean()) * 100, 1), '% of the mat from the edit')
    front = front | extra
    pd = warp(np.asarray(Image.open(f'{name}_noframe_depth_00001_.png').convert('L').resize((W, H), Image.BILINEAR), float))
    psky = warp(np.asarray(Image.open(f'{name}_noframe_skymask_00001_.png').convert('L').resize((W, H), Image.NEAREST), float), 0) < 128
    pdm = nd.median_filter(pd, 3)
    t = two_means(pdm[~psky])
    middle = tidy(~psky & (pdm >= t))
    middle = grounded(middle, ~psky & ~middle)
    far = ~psky & ~middle
    if psky.mean() < 0.05:   # no open sky (hazy ridges, a white sky): the farthest land is the still backdrop
        tb = two_means(pdm[far]); far = tidy(far & (pdm >= tb)); far = grounded(far, ~psky & ~middle & ~far)
    back = ~(middle | far)
    masks = {'back': back, 'far': far, 'middle': middle, 'front': front}
    plate_mid, _ = load_plate(f'{name}_nomiddle_00001_.png', middle)
    behind_middle = nd.gaussian_filter(nd.binary_dilation(middle, iterations=EDGE + 2).astype(float), 3)[..., None]
    for i, k in enumerate(ORDER[:3]):
        m = masks[k]
        nearer = np.zeros_like(m)
        for kk in ORDER[i + 1:3]: nearer |= masks[kk]
        here_or_behind = np.zeros_like(m)
        for kk in ORDER[:i + 1]: here_or_behind |= masks[kk]
        known = nd.binary_erosion(here_or_behind, iterations=EDGE) & ~nd.binary_dilation(nearer, iterations=EDGE)
        fill = grow(known, plate) if nearer.any() else plate
        inner = nd.gaussian_filter((nd.binary_erosion(m, iterations=EDGE) & ~nd.binary_dilation(nearer, iterations=EDGE)).astype(float), 1.5)
        colour = plate * inner[..., None] + fill * (1 - inner[..., None])
        if plate_mid is not None and k in ('back', 'far'):
            colour = colour * (1 - behind_middle) + plate_mid * behind_middle
        alpha = np.ones((H, W)) if k == 'back' else guided((m | nearer).astype(float), image=plate)
        layers[k] = (colour, alpha)
    layers['front'] = (rgb, np.maximum(guided(front.astype(float)), nd.gaussian_filter(extra.astype(float), 1.5)))
else:
    plate_mid, _ = load_plate(f'{name}_nomiddle_00001_.png', middle)
    behind_middle = nd.gaussian_filter(nd.binary_dilation(middle, iterations=EDGE + 2).astype(float), 3)[..., None]
    for i, k in enumerate(ORDER):
        m = masks[k]
        nearer = np.zeros_like(m)
        for kk in ORDER[i + 1:]: nearer |= masks[kk]
        if k == 'front':
            layers[k] = (rgb, guided(m.astype(float)))
            continue
        here_or_behind = np.zeros_like(m)
        for kk in ORDER[:i + 1]: here_or_behind |= masks[kk]
        known = nd.binary_erosion(here_or_behind, iterations=EDGE) & ~nd.binary_dilation(nearer, iterations=EDGE)
        fill = grow(known)
        inner = nd.gaussian_filter((nd.binary_erosion(m, iterations=EDGE) & ~nd.binary_dilation(nearer, iterations=EDGE)).astype(float), 1.5)
        colour = rgb * inner[..., None] + fill * (1 - inner[..., None])
        if plate_mid is not None and k in ('back', 'far'):
            colour = colour * (1 - behind_middle) + plate_mid * behind_middle
        alpha = np.ones((H, W)) if k == 'back' else guided((m | nearer).astype(float))
        layers[k] = (colour, alpha)

os.makedirs(f'layers/{name}', exist_ok=True)
ims = {}
for k, (colour, alpha) in layers.items():
    im = Image.fromarray(np.clip(colour, 0, 255).round().astype(np.uint8)).convert('RGBA')
    im.putalpha(Image.fromarray((np.clip(alpha, 0, 1) * 255).round().astype(np.uint8)))
    im.save(f'layers/{name}/{k}.webp', quality=84, method=6)
    ims[k] = im

# --- check: rest composite error, a colour map of the layers, and 3x lean both ways
def comp(shift):
    out = Image.new('RGBA', (W, H), (0, 0, 0, 255))
    for k, dep in zip(ORDER, (1, 2 / 3, 1 / 3, 0)):
        out.alpha_composite(ims[k], (int(shift * dep * 0.12 * W), 0))
    return out.convert('RGB')
rest = np.asarray(comp(0), float)
err = np.abs(rest - rgb).mean()
cmap = np.zeros((H, W, 3)); cols = {'back': (60, 90, 200), 'far': (60, 200, 90), 'middle': (230, 200, 40), 'front': (220, 60, 60)}
for k, m in masks.items(): cmap[m] = cols[k]
over = Image.fromarray((rgb * 0.45 + cmap * 0.55).astype(np.uint8))
sh = Image.new('RGB', (2 * 640 + 10, 2 * 427 + 10), (15, 15, 15))
for j, im in enumerate([img, over, comp(1), comp(-1)]):
    sh.paste(im.resize((640, 427)), ((j % 2) * 650, (j // 2) * 437))
sh.save(f'layers/{name}_check.jpg', quality=85)
print(name, 'share %', {k: round(float(m.mean()) * 100) for k, m in masks.items()}, 'rest error', round(float(err), 2))
