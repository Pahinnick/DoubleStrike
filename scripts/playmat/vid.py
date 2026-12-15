"""One video clip from a still with Wan 2.2 I2V 14B. By default it runs forward from the still (END=none), which is what a
video mat needs; see docs/painted-playmats.md, "Making a video mat".
Usage: vid.py <src.png> <prefix> <prompt> <seed>   env: W, H (multiples of 16), FRAMES (4n+1), SHIFT
Saves every frame as <prefix>_NNNNN_.png in this folder."""
import json, sys, time, urllib.request, uuid, os
API = 'http://127.0.0.1:8188'
src, prefix, prompt, seed = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4])
W, H, FRAMES = int(os.environ.get('W', 960)), int(os.environ.get('H', 640)), int(os.environ.get('FRAMES', 81))
SHIFT = float(os.environ.get('SHIFT', 5))
# LORA=0: the full model without the 4-step speed-up — slower, but more motion and closer to the prompt.
LORA = os.environ.get('LORA', '1') == '1'
STEPS = int(os.environ.get('STEPS', 4 if LORA else 20))
CFG = float(os.environ.get('CFG', 1 if LORA else 3.5))
# NOTE: the negative prompt only has an effect when CFG > 1 (LORA=0); the 4-step LoRA runs at CFG 1 and ignores it.
NEG = os.environ.get('NEG_EXTRA', '') + 'camera movement, camera pan, zoom, shaking, blurry, low quality, distorted, merging, morphing, flicker, text, watermark'


def post(path, data, ctype):
    return json.load(urllib.request.urlopen(urllib.request.Request(API + path, data=data, headers={'Content-Type': ctype})))


b = uuid.uuid4().hex
body = (
    f'--{b}\r\nContent-Disposition: form-data; name="image"; filename="{os.path.basename(src)}"\r\nContent-Type: image/png\r\n\r\n'
).encode() + open(src, 'rb').read() + f'\r\n--{b}\r\nContent-Disposition: form-data; name="overwrite"\r\n\r\ntrue\r\n--{b}--\r\n'.encode()
name = post('/upload/image', body, f'multipart/form-data; boundary={b}')['name']


def upload(path):
    b = uuid.uuid4().hex
    body = (
        f'--{b}\r\nContent-Disposition: form-data; name="image"; filename="{os.path.basename(path)}"\r\nContent-Type: image/png\r\n\r\n'
    ).encode() + open(path, 'rb').read() + f'\r\n--{b}\r\nContent-Disposition: form-data; name="overwrite"\r\n\r\ntrue\r\n--{b}--\r\n'.encode()
    return post('/upload/image', body, f'multipart/form-data; boundary={b}')['name']


# END: 'none' (default) lets the clip run forward and end anywhere -- use this for mats; 'same' forces the last frame to
# be the first, which barely moves (the AI just holds the picture), or a path to an end image.
END = os.environ.get('END', 'none')


def expert(n, unet, lora):
    return {
        f'u{n}': {'class_type': 'UNETLoader', 'inputs': {'unet_name': unet, 'weight_dtype': 'default'}},
        f'l{n}': {'class_type': 'LoraLoaderModelOnly', 'inputs': {'model': [f'u{n}', 0], 'lora_name': lora, 'strength_model': 1.0 if LORA else 0.0}},
        f'm{n}': {'class_type': 'ModelSamplingSD3', 'inputs': {'model': [f'l{n}', 0], 'shift': SHIFT}},
    }


p = {
    'img': {'class_type': 'LoadImage', 'inputs': {'image': name}},
    'sc': {'class_type': 'ImageScale', 'inputs': {'image': ['img', 0], 'upscale_method': 'lanczos', 'width': W, 'height': H, 'crop': 'center'}},
    **({} if END in ('same', 'none') else {
        'endimg': {'class_type': 'LoadImage', 'inputs': {'image': upload(END)}},
        'endsc': {'class_type': 'ImageScale', 'inputs': {'image': ['endimg', 0], 'upscale_method': 'lanczos', 'width': W, 'height': H, 'crop': 'center'}},
    }),
    'clip': {'class_type': 'CLIPLoader', 'inputs': {'clip_name': 'umt5_xxl_fp8_e4m3fn_scaled.safetensors', 'type': 'wan', 'device': 'default'}},
    'vae': {'class_type': 'VAELoader', 'inputs': {'vae_name': 'wan_2.1_vae.safetensors'}},
    'pos': {'class_type': 'CLIPTextEncode', 'inputs': {'clip': ['clip', 0], 'text': prompt}},
    'neg': {'class_type': 'CLIPTextEncode', 'inputs': {'clip': ['clip', 0], 'text': NEG}},
    'flf': {
        'class_type': 'WanFirstLastFrameToVideo',
        'inputs': {
            'positive': ['pos', 0], 'negative': ['neg', 0], 'vae': ['vae', 0], 'width': W, 'height': H, 'length': FRAMES, 'batch_size': 1,
            'start_image': ['sc', 0], **({} if END == 'none' else {'end_image': ['sc', 0] if END == 'same' else ['endsc', 0]}),
        },
    },
    **expert('h', 'wan2.2_i2v_high_noise_14B_fp8_scaled.safetensors', 'wan2.2_i2v_lightx2v_4steps_lora_v1_high_noise.safetensors'),
    **expert('w', 'wan2.2_i2v_low_noise_14B_fp8_scaled.safetensors', 'wan2.2_i2v_lightx2v_4steps_lora_v1_low_noise.safetensors'),
    'k1': {
        'class_type': 'KSamplerAdvanced',
        'inputs': {
            'model': ['mh', 0], 'add_noise': 'enable', 'noise_seed': seed, 'steps': STEPS, 'cfg': CFG, 'sampler_name': 'euler', 'scheduler': 'simple',
            'positive': ['flf', 0], 'negative': ['flf', 1], 'latent_image': ['flf', 2], 'start_at_step': 0, 'end_at_step': STEPS // 2,
            'return_with_leftover_noise': 'enable',
        },
    },
    'k2': {
        'class_type': 'KSamplerAdvanced',
        'inputs': {
            'model': ['mw', 0], 'add_noise': 'disable', 'noise_seed': seed, 'steps': STEPS, 'cfg': CFG, 'sampler_name': 'euler', 'scheduler': 'simple',
            'positive': ['flf', 0], 'negative': ['flf', 1], 'latent_image': ['k1', 0], 'start_at_step': STEPS // 2, 'end_at_step': 10000,
            'return_with_leftover_noise': 'disable',
        },
    },
    'dec': {'class_type': 'VAEDecode', 'inputs': {'samples': ['k2', 0], 'vae': ['vae', 0]}},
    'save': {'class_type': 'SaveImage', 'inputs': {'images': ['dec', 0], 'filename_prefix': prefix}},
}
try:
    pid = post('/prompt', json.dumps({'prompt': p}).encode(), 'application/json')['prompt_id']
except urllib.error.HTTPError as e:
    print('REJECTED', e.read().decode()[:3000])
    sys.exit(1)
t0 = time.time()
while True:
    time.sleep(5)
    h = json.load(urllib.request.urlopen(f'{API}/history/{pid}'))
    if pid in h:
        st = h[pid]['status']
        if st.get('status_str') == 'error':
            print('ERROR', json.dumps(st.get('messages'))[:3000])
            sys.exit(1)
        n = 0
        for o in h[pid]['outputs'].values():
            for i in o.get('images', []):
                open(i['filename'], 'wb').write(urllib.request.urlopen(f"{API}/view?filename={i['filename']}&subfolder={i['subfolder']}&type={i['type']}").read())
                n += 1
        print('done in', round(time.time() - t0), 's:', n, 'frames', prefix)
        break
