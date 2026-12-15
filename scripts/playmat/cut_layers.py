import math
import numpy as np
from PIL import Image, ImageChops, ImageFilter
from scipy import ndimage as nd
mid = Image.open('B_mid_00001_.png').convert('RGB')
back = Image.open('B_back_00001_.png').convert('RGB')
W, H = mid.size
orig = Image.open('optB_00001_.png').convert('RGB').resize((W, H), Image.LANCZOS)
def diff(a, b, blur):
    return np.asarray(ImageChops.difference(a.filter(ImageFilter.GaussianBlur(blur)), b.filter(ImageFilter.GaussianBlur(blur)))).astype(float).sum(2)
def solid(m, close, touching):
    pad = close
    m = np.pad(m, pad, mode='edge')
    m = nd.binary_closing(m, structure=np.ones((close, close)))[pad:-pad, pad:-pad]
    m = nd.binary_fill_holes(m)
    lab, n = nd.label(m)
    keep = set()
    if 'bottom' in touching: keep |= set(np.unique(lab[-1, :]))
    if 'sides' in touching: keep |= set(np.unique(lab[:, 0])) | set(np.unique(lab[:, -1]))
    if 'big' in touching:
        sizes = nd.sum(m, lab, range(1, n + 1))
        keep |= {i + 1 for i, s in enumerate(sizes) if s > m.size * 0.002}
    keep.discard(0)
    return np.isin(lab, list(keep))
# front: the ruins, rocks and ferns are dark and differ strongly from the plate without them; keep shapes touching the bottom or sides
front = (diff(orig, mid, 4) > 90) & (np.asarray(orig.convert('L')) < 95)
front[: int(H * 0.25)] = False
front = solid(front, 25, ('bottom', 'sides'))
# middle: islands, valley and slopes differ from the fog-and-sky plate; keep big solid shapes, and everything below them stays solid
md = diff(mid, back, 4)
midm = solid(md > 40, 21, ('big', 'bottom'))
rows = np.nonzero(midm.mean(1) > 0.9)[0]
if len(rows): midm[rows[0]:] = True
midm |= front
def alpha(m, feather=3):
    return Image.fromarray((m * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(feather))
OUT_W = 1920
OUT_H = round(H * OUT_W / W)
f = orig.convert('RGBA'); f.putalpha(alpha(front))
m = mid.convert('RGBA'); m.putalpha(alpha(midm))
b = back.convert('RGBA')
for im, name in ((f, 'B_front'), (m, 'B_middle'), (b, 'B_back')):
    im.save(name + '.png')
    im.resize((OUT_W, OUT_H), Image.LANCZOS).save(name + '.webp', quality=82, method=6)
print('front %', round(front.mean() * 100), 'middle %', round(midm.mean() * 100), 'out', OUT_W, OUT_H)
margin = 80
vw, vh = W - 2 * margin, H - 2 * margin
frames = []
for i in range(36):
    t = math.sin(2 * math.pi * i / 36)
    c = Image.new('RGBA', (W, H))
    for layer, amp in ((b, 6), (m, 24), (f, 60)):
        c.alpha_composite(layer, (int(round(t * amp)), int(round(t * amp * 0.25))))
    frames.append(c.crop((margin, margin, margin + vw, margin + vh)).resize((vw // 4, vh // 4), Image.LANCZOS).convert('RGB'))
frames[0].save('B_parallax.gif', save_all=True, append_images=frames[1:], duration=70, loop=0)
