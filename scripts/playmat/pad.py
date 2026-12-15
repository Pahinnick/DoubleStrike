# pad a painting 12% on every side with its own stretched, blurred edges (a hint for the edit model)
import sys, numpy as np
from PIL import Image, ImageFilter
src, dst = sys.argv[1], sys.argv[2]
im = Image.open(src).convert('RGB').resize((1536, 1024), Image.LANCZOS)
W, H = im.size; mx, my = int(W * .12), int(H * .12)
a = np.asarray(im)
p = np.pad(a, ((my, my), (mx, mx), (0, 0)), mode='edge')
big = Image.fromarray(p).filter(ImageFilter.GaussianBlur(28))
big.paste(im, (mx, my)); big.save(dst)
