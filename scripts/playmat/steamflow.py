import numpy as np
from PIL import Image
from scipy import ndimage as nd
W, H = 1080, 720
still = np.asarray(Image.open('../cardmats/vents_final.png').convert('RGB').resize((W, H), Image.LANCZOS), float)
hsv = np.asarray(Image.fromarray(still.astype(np.uint8)).convert('HSV'), float)
m = (still.mean(2) > 150) & (hsv[..., 1] < 80)
m = nd.binary_opening(m, iterations=2)
mask = np.clip(nd.gaussian_filter(m.astype(float), 4) * 1.4, 0, 1)             # where steam is painted
# ship and its contrail stay still
noship = np.asarray(Image.open('../cardmats/vents_noship_960.png').convert('RGB').resize((W, H), Image.LANCZOS), float)
d = np.abs(still - noship).sum(2); box = np.zeros((H, W), bool); box[145:270, 785:W] = True
ship = nd.binary_dilation((d > 90) & box, iterations=7) & box
mask *= 1 - nd.gaussian_filter(ship.astype(float), 3)
yy, xx = np.mgrid[0:H, 0:W].astype(float)
# flow: plumes rise (with a slight lean to the right, like the painting); the low cloud bank at the bottom drifts sideways
rng = np.random.default_rng(7)
def noise(scale):
    n = nd.gaussian_filter(rng.standard_normal((H, W)), scale); return n / n.std()
low = np.clip((yy / H - 0.72) / 0.12, 0, 1)                                    # 0 = plumes, 1 = bottom clouds
fx = (0.18 * (1 - low) + 0.9 * low) + 0.35 * noise(40)
fy = (-1.0 * (1 - low) - 0.05 * low) + 0.25 * noise(40)
fx = nd.gaussian_filter(fx, 6); fy = nd.gaussian_filter(fy, 6)
speed = 1 + 0.6 * (1 - yy / H)                                                  # higher steam moves a bit faster
fx *= speed; fy *= speed
T, D = 72, 32                                                                    # frames per cycle, px travelled per cycle
def warp(img, p):
    sx = xx - fx * D * p; sy = yy - fy * D * p                                   # sample from upstream: texture moves along the flow
    return np.stack([nd.map_coordinates(img[..., c], [sy, sx], order=1, mode='nearest') for c in range(img.shape[2])], -1)
# outside the plumes, fill with nearby steam color, so texture pulled up from below a vent is steam, not lava or land
core = m & (mask > 0.9)
fill = np.stack([nd.gaussian_filter(still[..., c] * core, 18) for c in range(3)], -1) / (nd.gaussian_filter(core.astype(float), 18)[..., None] + 1e-4)
far = nd.gaussian_filter(core.astype(float), 18) < 0.02
fill[far] = still[core].mean(0)
src = np.dstack([np.where(core[..., None], still, fill), mask[..., None] * 255])
for t in range(T):
    acc = np.zeros((H, W, 4)); wsum = 0
    for k in range(3):                                                           # three staggered phases cross-fading
        p = (t / T + k / 3) % 1
        w = 1 - abs(2 * p - 1) + 1e-3
        acc += warp(src, p) * w; wsum += w
    s = acc / wsum
    a = mask[..., None]                                     # only where steam already is: tops fade, shapes hold
    out = still * (1 - a) + s[..., :3] * a
    Image.fromarray(np.clip(out, 0, 255).round().astype(np.uint8)).save(f'vvloop5/{t:05d}.png')
print('steam area %', round(mask.mean() * 100))
