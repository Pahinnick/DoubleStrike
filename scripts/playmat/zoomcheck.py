import glob, sys, numpy as np
from PIL import Image
from scipy import ndimage as nd
f = sorted(glob.glob(sys.argv[1] + '_*_.png'))
g = lambda p: nd.zoom(np.asarray(Image.open(p).convert('L'), float), 0.25)
s0 = g(f[0]); h, w = s0.shape; c = np.array([h / 2, w / 2]); out = []
for p in f[20::20]:
    g0 = g(p); best = (1e9,)
    for s in np.arange(0.95, 1.0501, 0.005):
        e = np.abs(nd.affine_transform(g0, [s, s], offset=c - s * c, order=1, mode='nearest')[15:-15, 15:-15] - s0[15:-15, 15:-15]).mean()
        if e < best[0]: best = (e, s)
    out.append(round((best[1] - 1) * 100, 1))
print(sys.argv[1], 'zoom % at frames 20/40/60/80:', out)
