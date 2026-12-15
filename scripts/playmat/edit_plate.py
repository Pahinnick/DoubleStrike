import json, sys, time, urllib.request, uuid, os
API = 'http://127.0.0.1:8188'
src, prefix, instruction, seed = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4])
def post(path, data, ctype):
    return json.load(urllib.request.urlopen(urllib.request.Request(API + path, data=data, headers={'Content-Type': ctype})))
b = uuid.uuid4().hex
body = (f'--{b}\r\nContent-Disposition: form-data; name="image"; filename="{os.path.basename(src)}"\r\nContent-Type: image/png\r\n\r\n').encode() + open(src, 'rb').read() + f'\r\n--{b}\r\nContent-Disposition: form-data; name="overwrite"\r\n\r\ntrue\r\n--{b}--\r\n'.encode()
name = post('/upload/image', body, f'multipart/form-data; boundary={b}')['name']
p = {
 '470': {'class_type': 'LoadImage', 'inputs': {'image': name}},
 '451': {'class_type': 'UNETLoader', 'inputs': {'unet_name': 'qwen_image_2.1_turbo_int8_convrot.safetensors', 'weight_dtype': 'default'}},
 '469': {'class_type': 'QwenImage21Cache', 'inputs': {'model': ['451', 0], 'device': 'auto', 'dtype': 'default'}},
 '453': {'class_type': 'CLIPLoader', 'inputs': {'clip_name': 'qwen3vl_8b_int8_convrot.safetensors', 'type': 'qwen_image', 'device': 'default'}},
 '454': {'class_type': 'VAELoader', 'inputs': {'vae_name': 'qwen_image_2.1_vae_bf16.safetensors'}},
 '474': {'class_type': 'TextEncodeQwenImage21', 'inputs': {'clip': ['453', 0], 'vae': ['454', 0], 'prompt': instruction, 'negative_prompt': '', 'resolution': int(os.environ.get('RES', 1024)), 'images.image_1': ['470', 0]}},
 '504': {'class_type': 'RandomNoise', 'inputs': {'noise_seed': seed}},
 '503': {'class_type': 'KSamplerSelect', 'inputs': {'sampler_name': 'euler'}},
 '502': {'class_type': 'ManualSigmas', 'inputs': {'sigmas': '1.0, 0.978453, 0.95418, 0.926626, 0.89508, 0.845148, 0.704534, 0.414568, 0'}},
 '507': {'class_type': 'CFGGuider', 'inputs': {'model': ['469', 0], 'positive': ['474', 0], 'negative': ['474', 1], 'cfg': 1}},
 '505': {'class_type': 'SamplerCustomAdvanced', 'inputs': {'noise': ['504', 0], 'guider': ['507', 0], 'sampler': ['503', 0], 'sigmas': ['502', 0], 'latent_image': ['474', 2]}},
 '457': {'class_type': 'VAEDecode', 'inputs': {'samples': ['505', 0], 'vae': ['454', 0]}},
 '9': {'class_type': 'SaveImage', 'inputs': {'images': ['457', 0], 'filename_prefix': prefix}},
}
try:
    pid = post('/prompt', json.dumps({'prompt': p}).encode(), 'application/json')['prompt_id']
except urllib.error.HTTPError as e:
    print('REJECTED', e.read().decode()[:3000]); sys.exit(1)
t0 = time.time()
while True:
    time.sleep(4)
    h = json.load(urllib.request.urlopen(f'{API}/history/{pid}'))
    if pid in h:
        st = h[pid]['status']
        if st.get('status_str') == 'error':
            print('ERROR', json.dumps(st.get('messages'))[:3000]); sys.exit(1)
        for o in h[pid]['outputs'].values():
            for i in o.get('images', []):
                open(i['filename'], 'wb').write(urllib.request.urlopen(f"{API}/view?filename={i['filename']}&subfolder={i['subfolder']}&type={i['type']}").read())
                print('done in', round(time.time() - t0), 's:', i['filename'])
        break
