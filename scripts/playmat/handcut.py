# Hand-cut layered playmat: the frame is traced by hand (polygons) and refined against the frame-free painting; the
# scene behind is cut into ridge bands by brightness, column by column, so each band runs from its ridge line down to
# the bottom of the picture (nothing can float). Everything behind the frame comes from the frame-free painting.
#   python handcut.py <config.json>
import json, os, sys, numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd

cfg = json.load(open(sys.argv[1]))
name = cfg['name']
orig = np.asarray(Image.open(cfg['orig']).convert('RGB'), float)
H, W = orig.shape[:2]
plate = np.asarray(Image.open(cfg['clean']).convert('RGB').resize((W, H), Image.LANCZOS), float)

# --- line the frame-free painting up with the original and match its colour where both show the scene
def poly_mask(polys):
    im = Image.new('L', (W, H), 0); d = ImageDraw.Draw(im)
    for p in polys: d.polygon([tuple(v) for v in p], fill=255)
    return np.asarray(im) > 0
region = poly_mask(cfg['frame_polys'])
ref = ~nd.binary_dilation(region, iterations=30)
g0, g1 = nd.zoom(orig.mean(2), .25), nd.zoom(plate.mean(2), .25); r4 = nd.zoom(ref.astype(float), .25, order=0) > .5
cc = np.array(g0.shape) / 2; best = (1e9, 1, 0, 0)
for sc in np.arange(.96, 1.0401, .005):
    for dy in range(-8, 9, 2):
        for dx in range(-8, 9, 2):
            g = nd.affine_transform(g1, [sc, sc], offset=cc - sc * cc + [dy, dx], order=1, mode='nearest')
            e = np.abs(g - g0)[r4].mean()
            if e < best[0]: best = (e, sc, dx, dy)
_, sc, dx, dy = best; c2 = np.array([H, W]) / 2
plate = np.stack([nd.affine_transform(plate[..., ch], [sc, sc], offset=c2 - sc * c2 + [dy * 4, dx * 4], order=1, mode='nearest') for ch in range(3)], -1)
rk = ref.astype(float)
def nblur(x, s): return nd.gaussian_filter(x * rk, s) / np.maximum(nd.gaussian_filter(rk, s), 1e-3)
for ch in range(3):
    plate[..., ch] += nblur(orig[..., ch], 40) - nblur(plate[..., ch], 40)
plate = np.clip(plate, 0, 255)
print('plate aligned: scale', round(sc, 3), 'shift', dx * 4, dy * 4, 'err', round(best[0], 1))

# --- soft alpha that follows the painting's own edges
def box(x, r): return nd.uniform_filter(x, 2 * r + 1, mode='reflect')
def guided(p, image, r=6, eps=2e-3):
    gr = image.mean(2) / 255
    mI, mp = box(gr, r), box(p, r)
    a = (box(gr * p, r) - mI * mp) / (box(gr * gr, r) - mI * mI + eps)
    return np.clip(box(a, r) * gr + box(mp - a * mI, r), 0, 1)

# --- the frame: inside the traced region, whatever the frame-free painting does not have (or is near black)
diff = np.abs(nd.gaussian_filter(orig, (2, 2, 0)) - nd.gaussian_filter(plate, (2, 2, 0))).mean(2)
lum = nd.gaussian_filter(orig.mean(2), 1.5)
frame = region & (((diff > cfg.get('frame_diff', 28)) & (lum < cfg.get('frame_max_lum', 75))) | (lum < cfg.get('frame_dark', 30)))
frame = nd.binary_closing(frame, iterations=3)
frame = nd.binary_fill_holes(frame) if cfg.get('fill_holes', False) else frame
lab, n = nd.label(frame)
if n:
    sz = nd.sum(frame, lab, range(1, n + 1)); frame = np.isin(lab, 1 + np.flatnonzero(sz > W * H * 0.0002))
front_alpha = guided(frame.astype(float), orig)

# behind the frame, the frame-free painting keeps its detail but takes its brightness from the scenery just beside the
# frame (the edit tends to paint bright fog where a dark cliff stood, which slid out as a pale sliver)
vis = (~nd.binary_dilation(frame, iterations=4)).astype(float)
def vblur(x, s): return nd.gaussian_filter(x * vis, s) / np.maximum(nd.gaussian_filter(vis, s), 1e-3)
behind = nd.gaussian_filter(nd.binary_dilation(frame, iterations=8).astype(float), 4)[..., None]
toned = plate.copy()
for c in range(3):
    toned[..., c] = plate[..., c] - nd.gaussian_filter(plate[..., c], 30) + vblur(orig[..., c], 30)
plate = np.clip(plate * (1 - behind) + toned * behind, 0, 255)

# --- the scene bands on the frame-free painting: each band starts at the first row (from the top) darker than its
# level, smoothed a little along the ridge so mist flecks do not cut notches
pl = nd.gaussian_filter(plate.mean(2), 2.5)
bands = []; soft = []
for level in cfg['band_levels']:            # far to near
    dark = pl < level
    dark[:cfg.get('top_skip', 0)] = False
    first = np.where(dark.any(0), dark.argmax(0), H)
    first = nd.median_filter(first, 15).astype(float)
    first = nd.grey_closing(first, size=41)            # narrow dips (a gap in the ridge) close up
    first = nd.grey_opening(first, size=21)            # narrow peaks (a lone treetop) drop out
    # a ridge line never jumps straight down: it may only slope, so a band edge never makes a vertical wall that
    # slides into view as a streak
    slope = cfg.get('max_slope', 1.2)
    for x in range(1, W): first[x] = min(first[x], first[x - 1] + slope)
    for x in range(W - 2, -1, -1): first[x] = min(first[x], first[x + 1] + slope)
    first = nd.gaussian_filter1d(first, 4)
    ys = np.arange(H)[:, None]
    m = ys >= first[None, :]
    soft.append(np.clip((ys - first[None, :]) / cfg.get('feather', 14) + 0.5, 0, 1))
    bands.append(m)
for i in range(1, len(bands)): bands[i] &= bands[i - 1]; soft[i] = np.minimum(soft[i], soft[i - 1])   # bands nest

EDGE = 5
def grow(known, image):
    k = known[::2, ::2].astype(float); src = image[::2, ::2]; fill = None
    for s in (120, 48, 18, 6):
        den = nd.gaussian_filter(k, s)
        est = np.stack([nd.gaussian_filter(src[..., c] * k, s) for c in range(3)], -1) / np.maximum(den, 1e-6)[..., None]
        w = np.clip(den * 3, 0, 1)[..., None]; fill = est if fill is None else fill * (1 - w) + est * w
    return np.repeat(np.repeat(fill, 2, 0), 2, 1)[:H, :W]

names = cfg['layer_names']                  # back, then one per band, then front
layers = {}
for i, ln in enumerate(names[:-1]):
    nearer = bands[i] if i < len(bands) else np.zeros((H, W), bool)
    mine = (bands[i - 1] if i > 0 else np.ones((H, W), bool)) & ~nearer
    # where a nearer band covers this one, continue this band downward from its own pixels (never the nearer ridge)
    known = nd.binary_erosion(mine, iterations=EDGE) & ~nd.binary_dilation(nearer, iterations=EDGE)
    # the strip a nearer ridge uncovers: a soft blur of the painting's own tones there (dark forest stays dark), so
    # it reads as hazy forest, never as a pale streak or a sharp copy of the nearer ridge's edge
    if nearer.any():
        soft_tone = np.stack([nd.gaussian_filter(plate[..., c], cfg.get('fill_blur', 22)) for c in range(3)], -1)
        fill = 0.75 * soft_tone + 0.25 * grow(known, plate)
    else:
        fill = plate
    inner = nd.gaussian_filter((nd.binary_erosion(mine, iterations=EDGE) & ~nd.binary_dilation(nearer, iterations=EDGE)).astype(float), 1.2)[..., None]
    colour = plate * inner + fill * (1 - inner)
    alpha = np.ones((H, W)) if i == 0 else np.minimum.reduce(soft[:i])     # hazy, feathered ridge edge
    layers[ln] = (colour, alpha)
layers[names[-1]] = (orig, front_alpha)

out = cfg['out']; os.makedirs(out, exist_ok=True)
ims = {}
for ln, (c, a) in layers.items():
    im = Image.fromarray(np.clip(c, 0, 255).round().astype(np.uint8)).convert('RGBA')
    im.putalpha(Image.fromarray((np.clip(a, 0, 1) * 255).round().astype(np.uint8)))
    im.save(f'{out}/{ln}.webp', quality=84, method=6); ims[ln] = im

# --- check sheet: layer map, rest, strongest lean both ways (inside the mat window)
MX, MY = cfg.get('margin_px', [230, 154])
depth = {ln: i / (len(names) - 1) for i, ln in enumerate(names)}
def comp(s):
    c = Image.new('RGBA', (W, H), (0, 0, 0, 255))
    for ln in names: c.alpha_composite(ims[ln], (int(s * depth[ln] * MX), 0))
    return c.convert('RGB').crop((MX, MY, W - MX, H - MY))
cmap = np.zeros((H, W, 3)); cols = [(60, 90, 200), (60, 200, 90), (230, 200, 40), (230, 120, 40), (200, 60, 200)]
lay = np.zeros((H, W), int)
for i, b in enumerate(bands): lay[b] = i + 1
for i in range(len(bands) + 1): cmap[lay == i] = cols[i]
cmap[frame] = (220, 40, 40)
over = Image.fromarray((orig * .45 + cmap * .55).astype(np.uint8)).crop((MX, MY, W - MX, H - MY))
sh = Image.new('RGB', (2 * 720 + 10, 2 * 480 + 10), (15, 15, 15))
for j, im in enumerate([over, comp(0), comp(1), comp(-1)]): sh.paste(im.resize((720, 480)), ((j % 2) * 730, (j // 2) * 490))
sh.save(f'{name}_check.jpg', quality=85)
rest = np.asarray(comp(0), float); print(name, 'rest error', round(float(np.abs(rest - orig[MY:H - MY, MX:W - MX]).mean()), 2))
