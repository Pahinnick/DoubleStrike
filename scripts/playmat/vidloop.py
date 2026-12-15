"""Turn two forward Wan clips into a seamless looping video mat (see docs/painted-playmats.md, "Making a video mat").

Usage (ComfyUI's embedded Python, which has numpy/scipy/PIL; ffmpeg on PATH):
  python -I vidloop.py <clipA prefix> <clipB prefix> <out dir> [--still still.png] [--mask mask.png] [--fade 40]

  clipA      the first forward clip's frames, <prefix>_00001_.png ... (vid.py with END=none)
  clipB      the second clip, rendered from clip A's last frame (its first frame repeats A's last and is dropped)
  --still    the original painting: needed with --mask
  --mask     white where the AI motion should show (water, steam, fog), black where the still painting is kept;
             greys blend. Without it the whole AI frame is used.
  --fade     how many frames at the end are cross-faded into the start (default 40)

Every frame is first steadied against clip A's first frame: the scale and shift that best line it up are measured and
undone, so a slow AI zoom or drift never shows (or snaps back at the loop). Then the mask composite, then the
cross-fade. Writes <out>/frames/*.png, <out>/loop.webm (VP9, 1080x720), <out>/poster.webp (the first frame) and
<out>/preview.mp4 (two passes, to check the loop seam)."""
import argparse, glob, os, subprocess
import numpy as np
from PIL import Image
from scipy import ndimage as nd

ap = argparse.ArgumentParser()
ap.add_argument('a'); ap.add_argument('b'); ap.add_argument('out')
ap.add_argument('--still'); ap.add_argument('--mask'); ap.add_argument('--fade', type=int, default=40)
args = ap.parse_args()

files = sorted(glob.glob(args.a + '_*_.png')) + sorted(glob.glob(args.b + '_*_.png'))[1:]
if len(files) <= args.fade + 10: raise SystemExit(f'only {len(files)} frames found for {args.a} / {args.b}')
first = Image.open(files[0]).convert('RGB'); W, H = first.size
small = lambda im: nd.zoom(np.asarray(im.convert('L'), float), 0.25)
ref = small(first); h, w = ref.shape; c = np.array([h / 2, w / 2])


def measure(im):
    """The zoom (scale) and shift (pixels, full size) that line this frame up with the first one."""
    g = small(im); best = (1e9, 1.0, 0.0, 0.0)
    for s in np.arange(0.95, 1.0501, 0.0025):
        z = nd.affine_transform(g, [s, s], offset=c - s * c, order=1, mode='nearest')
        e = np.abs(z[15:-15, 15:-15] - ref[15:-15, 15:-15]).mean()
        if e < best[0]: best = (e, s, 0.0, 0.0)
    s = best[1]
    z = nd.affine_transform(g, [s, s], offset=c - s * c, order=1, mode='nearest')
    # shift by phase correlation on the scale-corrected frame
    F = np.fft.fft2(ref) * np.conj(np.fft.fft2(z)); r = np.fft.ifft2(F / np.maximum(np.abs(F), 1e-9)).real
    dy, dx = np.unravel_index(np.argmax(r), r.shape)
    dy = dy - h if dy > h / 2 else dy; dx = dx - w if dx > w / 2 else dx
    return s, dx * 4.0, dy * 4.0


def steady(im, s, dx, dy):
    # output pixel (x, y) samples the input at centre + s * (p - centre) - shift
    cx, cy = W / 2, H / 2
    return im.transform((W, H), Image.AFFINE, (s, 0, cx - s * cx - dx, 0, s, cy - s * cy - dy), Image.BICUBIC)


still = np.asarray(Image.open(args.still).convert('RGB').resize((W, H), Image.LANCZOS), float) if args.still else None
mask = None
if args.mask:
    if still is None: raise SystemExit('--mask needs --still')
    mask = nd.gaussian_filter(np.asarray(Image.open(args.mask).convert('L').resize((W, H), Image.LANCZOS), float) / 255, 3)[..., None]

frames = []
for k, p in enumerate(files):
    im = Image.open(p).convert('RGB')
    s, dx, dy = measure(im) if k else (1.0, 0.0, 0.0)
    if k % 20 == 0: print(f'frame {k}: zoom {100 * (s - 1):+.2f}%  shift {dx:+.1f},{dy:+.1f}px')
    f = np.asarray(steady(im, s, dx, dy), float)
    if mask is not None: f = f * mask + still * (1 - mask)
    frames.append(f)

K = args.fade; n = len(frames) - K
os.makedirs(f'{args.out}/frames', exist_ok=True)
for t in range(n):
    o = frames[t] if t >= K else frames[t] * (t / K) + frames[t + n] * (1 - t / K)
    im = Image.fromarray(np.clip(o, 0, 255).round().astype(np.uint8))
    # trim 1% so an edge the steadying pulled in never shows
    im.crop((W * .01, H * .01, W * .99, H * .99)).resize((1080, 720), Image.LANCZOS).save(f'{args.out}/frames/{t:05d}.png')
print(f'{len(files)} frames -> {n}-frame loop ({n / 16:.1f} s at 16 fps)')

src = f'{args.out}/frames/%05d.png'
subprocess.run(['ffmpeg', '-nostdin', '-y', '-loglevel', 'error', '-framerate', '16', '-i', src, '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuv420p',
                '-crf', '33', '-b:v', '0', '-row-mt', '1', '-deadline', 'good', '-cpu-used', '1', '-an', f'{args.out}/loop.webm'], check=True)
subprocess.run(['ffmpeg', '-nostdin', '-y', '-loglevel', 'error', '-framerate', '16', '-i', src, '-vf', f'loop=1:{n}:0', '-c:v', 'libx264',
                '-pix_fmt', 'yuv420p', '-crf', '20', '-movflags', '+faststart', f'{args.out}/preview.mp4'], check=True)
Image.open(f'{args.out}/frames/00000.png').save(f'{args.out}/poster.webp', quality=82, method=6)
print('wrote', args.out, f"loop.webm {os.path.getsize(f'{args.out}/loop.webm') / 1e6:.1f} MB")
