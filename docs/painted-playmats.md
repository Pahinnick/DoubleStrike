# Painted playmats

Painted playmat skins (see `src/components/playtest/BattlefieldPaintedMat.tsx`) are either image
layers stacked on the table that slide against each other as the table is panned (parallax), one
looping video (see "Making a video mat" below), or one still painting. Everything is made locally with ComfyUI and Qwen Image 2.1 Turbo; nothing
needs a paid API.

## Making one

All three scripts talk to a running ComfyUI at `http://127.0.0.1:8188` and need its Qwen Image
2.1 Turbo models (`qwen_image_2.1_turbo_int8_convrot`, `qwen3vl_8b_int8_convrot`,
`qwen_image_2.1_vae_bf16`). Run them from a scratch folder.

1. **Generate the art** (16:9, with a clear sky, middle ground and near foreground):

   `python generate.py optB "<prompt>" <seed> 2048 1152`

   Twilight Valley's prompt: a wide panoramic fantasy landscape painting for a card game playmat,
   soft painterly, calm and low contrast in the middle, atmospheric haze, clear separation between
   distant sky, middle ground and near foreground; twilight over a deep mountain valley, layered
   violet mountains, three moss-covered floating stone islands with small waterfalls over a misty
   river, ancient crumbling ruins and ferns along the bottom edge. Seed 202.

2. **Edit out each layer** with the same model's image editing, at full resolution:

   - `RES=2048 python edit_plate.py optB_00001_.png B_mid "Remove the ruins, rocks and ferns in the foreground ... keep the islands, mountains and sky exactly as they are" 31`
   - `RES=2048 python edit_plate.py optB_00001_.png B_back "Remove the islands, river, valley, slopes, ruins and ferns; show only the sky and distant mountains with mist below ..." 32`

3. **Cut the layers** from where the plates differ: `cut_layers.py` (edit the file names at the
   top) keeps the solid shapes, feathers the edges, and writes `B_front/B_middle/B_back.webp` at
   1920 wide plus a `B_parallax.gif` preview.

4. Copy the three `.webp` files into `src/assets/playmats/<name>/` as `back.webp`, `middle.webp`
   and `front.webp`, export a `PaintedMatArt` for them in `paintedMatArt.ts`, and add the
   skin to `BATTLEFIELD_SKINS` in `src/hooks/useBattlefieldSkin.ts` and to the skin switch in
   `PlaytestView.tsx`.

Qwen-Image-Layered (splitting one image into layers automatically) was tried first and did not
work on painted landscapes: it keeps the whole scene in one layer. Editing each plane out in turn
is what works.

## Making a video mat

Video mats (Koi Pond, Steam Vents, Crystal Cave) are less work than layered ones and came out better. This is
the recipe that made them. Every step that was skipped in a failed attempt is called out.

**Needs:** ComfyUI at `http://127.0.0.1:8188` with Wan 2.2 I2V 14B (`wan2.2_i2v_high_noise_14B_fp8_scaled`,
`wan2.2_i2v_low_noise_14B_fp8_scaled`, the lightx2v 4-step LoRAs, `umt5_xxl_fp8_e4m3fn_scaled`, `wan_2.1_vae`),
ffmpeg on PATH, and ComfyUI's embedded Python for the image scripts
(`python_embeded\python.exe -I` in the portable install). The scripts are in `scripts/playmat/`; run them
from a scratch folder, since they save frames into the current folder.

### 1. Pick a scene that has something to move

Good: water (a waterfall, a lake, a pond with fish), steam or smoke, fog rolling, swaying plants (kelp, grass),
drifting particles (spores, embers). The motion must be the point of the scene.
Bad: a still landscape with nothing in it that moves on its own (Ringed Moon: rocks, a crater, a planet). Wan
has nothing to animate, so it either holds the picture or invents motion such as a zoom. Such a scene stays a still
painting (`kind: 'still'`) or becomes a layered mat.
Also avoid people, animals or vehicles that would have to come back to where they started.

The still is 3:2. Make it at 960x640 for Wan (any larger image is scaled down to that).

### 2. Render clip A, forward from the still

```
LORA=0 W=960 H=640 FRAMES=81 SHIFT=5 NEG_EXTRA="zoom in, zooming, dolly in, push in, camera moving forward, scale change, growing, " python vid.py still_960.png clipA "<prompt>" <seed>
```

- **END stays `none`** (the default). Giving the same image as first and last frame (`END=same`) makes a clip
  that barely moves: Wan just holds the picture. The Ringed Moon and Jungle Ruins clips of 2026-12-14 failed this way.
- **`LORA=0`** (the full model, 20 steps at CFG 3.5, about 18 minutes on a 5080) moves more and follows the prompt
  more closely than the 4-step LoRA (about 2 minutes). It is also the only mode where the negative prompt does anything.
  The 4-step mode is fine for trying prompts and seeds quickly.
- **Prompt:** say what moves, then say everything else stays still, then lock the camera. Template:
  `"<Style> painting of <scene>: <thing> <motion>, <thing> <motion>. <The solid things> stay perfectly still.
  Locked-off static camera on a tripod, fixed framing, no zoom, no pan, no camera movement."`
  Crystal Cave's: "...the thin waterfall pours continuously from the opening in the ceiling into the underground lake,
  mist and spray rise where it lands, ripples and light shimmer across the water, dust motes drift in the shaft of
  light... The cave walls and crystals stay perfectly still."
- Add what must not appear to `NEG_EXTRA`, e.g. `"person, diver, fish, creature, "` for an empty kelp forest.
- `python -I zoomcheck.py clipA` prints the zoom at frames 20/40/60/80. A few percent is fixed in step 4;
  much more than that means try another seed.

**Check:** send the raw, untouched clip to the user before going on. If the motion is wrong, change the prompt or
seed here; nothing later fixes motion that isn't there.

### 3. Render clip B, continuing from clip A's last frame

```
LORA=0 W=960 H=640 FRAMES=81 SHIFT=5 NEG_EXTRA="..." python vid.py clipA_00081_.png clipB "<same prompt>" <another seed>
```

Same prompt, END still `none`. Two clips give about 10 seconds of motion, so the loop can cross-fade without the
blend being obvious. Steering clip B back to the still (`END=still_960.png`) is an alternative that loops with no
cross-fade, but only for things that wander and can end anywhere (Koi Pond's fish). Anything that grows or flows
then visibly reverses (Steam Vents' steam billowed out and pulled back), so the default is forward plus cross-fade.

### 4. Mask (only if the AI redraws things that should stay put)

Look at the raw clips. If the solid parts (walls, rocks, land, crystals) slowly change, draw a mask: a greyscale
image the size of the still, white where the AI motion should show (the waterfall, its spray and the lake; the
steam plumes), black elsewhere. Any paint program will do, and soft edges are fine (it is blurred anyway). Outside
the white, the original still is shown, so nothing else can drift or flicker. Crystal Cave and Steam Vents both
needed this; the kelp test did not.

### 5. Loop it

```
python -I vidloop.py clipA clipB out_mat [--still still_960.png --mask mask.png] [--fade 40]
```

This steadies every frame against the first one (measures and undoes zoom and shift), lays the AI frames
into the mask over the still, cross-fades the last 40 frames into the first 40 (161 frames make a 121-frame,
7.6-second loop at 16 fps), and trims 1% off each edge. It writes `out_mat/loop.webm` (VP9, 1080x720, about 1 to
3 MB), `out_mat/poster.webp` and `out_mat/preview.mp4` (two passes, so the seam can be checked).

**Check:** watch `preview.mp4` for the seam (a jump or a pulse where it repeats), any zoom that snaps back, and
anything that pops in or out. Send it to the user.

### 6. Put it in the app

Copy `loop.webm` and `poster.webp` to `src/assets/playmats/<name>/`, then in `paintedMatArt.ts` import them and add
`export const <NAME>: PaintedMatArt = { kind: 'video', video: <loop>, poster: <poster>, reacts: 'none', dim: 0.9 }`
(with a comment on how it was made), add it to `PAINTED_MAT_ART`, and add the skin id to the `BattlefieldSkin` type and an `{ id, label, emoji }` entry to
`BATTLEFIELD_SKINS` in `src/hooks/useBattlefieldSkin.ts`. Then `npx tsc -b`, `npx vitest run` and `npm run build`,
and look at it in Playtest (Playmat skin button, then the gallery).

If the video never works out, use the original painting instead: `{ kind: 'still', image: <webp>, reacts: 'none' }`
(Ringed Moon), a 1920x1280 webp at quality 88.

### The same graph in ComfyUI's editor

`Wan 2.2 - Video mat clip (forward)` in ComfyUI's Workflows sidebar is the clip-A graph of step 2 (no end frame).
For clip B, load clip A's last frame in the Load Image node and change the seed and the save prefix.
Frames are saved to `ComfyUI/output`.

## The mats so far

- **Twilight Valley** (`reacts: 'glow'`): sky / valley with floating islands / ruined wall. Mana added or a land
  played washes that color's light over the valley; your turn starting lifts the horizon. The art was outpainted
  from 16:9 to 3:2 by padding the canvas top and bottom and asking the edit model to continue the sky and the ruins.
- **Twilight Valley brightness**: all three layers share one levels curve (black 2, white 245 over all channels, so
  the twilight hue is kept; per-channel stretching turned it blue) and gamma 0.72, and the mat sets `dim: 0.9` instead
  of the default 0.78. Animated ferns were tried and dropped: Wan 2.2 leaves these dark, misty ferns frozen (same first
  and last frame, free clips, full 20-step quality alike), and magnifying the little motion it gave looked bad. The
  `foliage` clip support is kept for a foreground made to be animated (lit plants standing clear of the stone).
- **Koi Pond** (`kind: 'video'`, `reacts: 'ripple'`): a 10-second looping video, no layers. Made from the pond still
  (seed 501) with Wan 2.2 image-to-video (14B fp8 plus the 4-step lightx2v LoRAs, 960x640, 81 frames at 16 fps, about
  2 minutes a clip). A clip given the same first and last frame barely moves, so the loop is two clips: one from the
  still where the koi swim freely, then one from that clip's last frame steered back to the still. Encoded as VP9 WebM
  at 1080x720 (2.8 MB) with the first frame as a poster. A card put down somewhere new sends waves through it; more
  than two arriving at once (a resumed save, an undo) stays quiet.

- **Arid Mesa** and **Steam Vents** (`reacts: 'none'`): adapted from the card art (Raymond Swanland, Zendikar; Piotr
  Dura, Unfinity) under the Fan Content Policy and credited in README.md. The Scryfall art crop is cropped to 3:2 (Steam
  Vents above its rules box: widening it made the edit model stretch the picture), redrawn at 2496x1664 with the edit
  model ("restore at high resolution, keep everything the same"), then its broad colors matched back to the card.
  Arid Mesa has the birds painted out and four layers (`far` is an optional fourth between back and middle): sky and
  distant spires / desert floor / the two great towers / the thorns, cut by a script like `cut_layers.py` from three
  edit plates (no thorns; no thorns or towers; sky only). The towers are where the thorn-free plate differs from the
  sky plate by more than 190; the floor is everything below the towers' bases; every layer shows the painting's own
  pixels where visible, with plate fill only behind things. Dust gusts (`dust`) are a generated tiling texture that
  two sheets slide across the lower part on different timings, swelling and fading (CSS only, off with reduced motion).
  AI video was tried and dropped here: Wan repainted the towers, added specks and zoomed. Steam Vents is a video.
  A Wan 2.2 clip steered back to the still made the steam billow out and then pull back, so the footage is two
  forward-only clips (81 frames each, the second continuing from the first's last frame) from a copy with the ship
  painted out. Left alone, that steam piles up over the whole landscape and the camera wanders, so: each frame is
  shifted back to undo the drift, the AI frame is shown only inside the painted plumes (bright, unsaturated areas of
  the still, feathered), the ship and contrail are kept from the still, the first 121 frames are used and the last 32
  cross-faded into the first (89-frame loop at 16 fps). `scripts/playmat/steamflow.py` is a non-AI alternative that
  slides the painted steam's own texture up the plumes (a flow-map loop); it was softer.
- **Crystal Cave** (`kind: 'video'`, `reacts: 'none'`): an original scene picked for AI motion (a waterfall, a lake and
  a light shaft, with nothing wandering through it). Wan 2.2 was run forward twice (the second clip continuing from the
  first's last frame), each frame scaled back to undo a slow 3% zoom, and the last 40 of 161 frames cross-faded into
  the first. The user approved the raw clip before it was looped. Steadying
  fixed the camera, but the AI also slowly redrew the walls and crystals, which read as a zoom snapping back at the
  loop: so the AI frames are composited only inside a mask of the waterfall, its spray and the lake (crystals cut out
  of it), over the still first frame.
- **Arid Mesa, behind the towers**: the back layer under the two towers is grown from the painting's own surrounding
  sky (multi-scale normalized blur) plus fine texture from the sky-only plate. Filling from a generated plate doubled a
  distant spire (the far plate) or left a bright halo (the sky-only plate).

Which scenes suit video: ones where the motion is the point (koi swimming). A scene that only gains small local motion
(drifting mist over the valley) is better left as layers with parallax.

A new mat picks layers or video, and its reaction, in `paintedMatArt.ts`; the rings and glows live in `BattlefieldPaintedMat.tsx`
and `playtest.css`.

## Automatic layered mats (Sky Islands, Jungle Ruins, Misty Ridges, Ringed Moon, Castle Valley, Glacier, Tower Hills)

Original scenes generated with a layered composition (dark framing only at the edges, separate middle-ground
landmarks, haze between layers), then cut with no hand work and no repainting:

1. `scripts/playmat/depth.py` runs MoGe-2 in ComfyUI on each `<name>_00001_.png`, saving a depth map and a sky mask.
2. `scripts/playmat/cutdepth.py <name>` makes back (the sky mask), then splits the land with 1-D 2-means: frame
   (front) vs scene, then the scene into middle and far. Thin branches and grass stay in front (no opening there).
   Each edge is snapped to the painting with a guided filter. Behind nearer things a layer is solid, grown from its
   own pixels and everything behind it; the last 6 px at any edge are grown over, never copied (they are a blend with
   what is in front, and copying them left ghost outlines).
3. Everything behind the frame comes from ONE painting: `<name>_noframe`, the scene painted by the edit model without
   its framing, cut into back/far/middle by its own depth map (run depth.py on it too). Only the frame comes from the
   original. Mixing pixels of both paintings behind the frame left bits of framing (hazy fern leaves, vine tips) in
   the layers behind, which slid out as ghost copies. Near the frame, anything clearly darker in the original than
   in the plate is framing too and joins the front layer. The plate is lined up (scale/shift search) and its broad
   colour is taken region by region from the original (the edit drifts colour unevenly). A `<name>_nomiddle` plate
   (Sky Islands, Jungle Ruins, Castle Valley) fills the back and far layers behind solid landmarks.

Parallax lean (parallaxLean.ts): one eased curve (tanh) shared by every layer, scaled by depth (back 1, far 2/3,
middle 1/3, front 0). The old per-layer clamp let back and far stop at the cap while middle kept going.
