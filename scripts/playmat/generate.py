import json, sys, time, urllib.request
API = 'http://127.0.0.1:8188'
prefix, prompt, seed, W, H = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]), int(sys.argv[5])
neg = 'text, letters, watermark, logo, signature, border, frame, card, UI, blurry, low quality'
p = {
 '451': {'class_type': 'UNETLoader', 'inputs': {'unet_name': 'qwen_image_2.1_turbo_int8_convrot.safetensors', 'weight_dtype': 'default'}},
 '490': {'class_type': 'QwenImage21Cache', 'inputs': {'model': ['451', 0], 'device': 'auto', 'dtype': 'default'}},
 '453': {'class_type': 'CLIPLoader', 'inputs': {'clip_name': 'qwen3vl_8b_int8_convrot.safetensors', 'type': 'qwen_image', 'device': 'default'}},
 '454': {'class_type': 'VAELoader', 'inputs': {'vae_name': 'qwen_image_2.1_vae_bf16.safetensors'}},
 '452': {'class_type': 'TextEncodeQwenImage21', 'inputs': {'clip': ['453', 0], 'prompt': prompt, 'negative_prompt': neg, 'resolution': 1024}},
 '456': {'class_type': 'EmptyLatentImage', 'inputs': {'width': W, 'height': H, 'batch_size': 1}},
 '488': {'class_type': 'RandomNoise', 'inputs': {'noise_seed': seed}},
 '487': {'class_type': 'KSamplerSelect', 'inputs': {'sampler_name': 'euler'}},
 '484': {'class_type': 'ManualSigmas', 'inputs': {'sigmas': '1.0, 0.978453, 0.95418, 0.926626, 0.89508, 0.845148, 0.704534, 0.414568, 0'}},
 '489': {'class_type': 'CFGGuider', 'inputs': {'model': ['490', 0], 'positive': ['452', 0], 'negative': ['452', 1], 'cfg': 1}},
 '486': {'class_type': 'SamplerCustomAdvanced', 'inputs': {'noise': ['488', 0], 'guider': ['489', 0], 'sampler': ['487', 0], 'sigmas': ['484', 0], 'latent_image': ['456', 0]}},
 '457': {'class_type': 'VAEDecode', 'inputs': {'samples': ['486', 0], 'vae': ['454', 0]}},
 '9': {'class_type': 'SaveImage', 'inputs': {'images': ['457', 0], 'filename_prefix': prefix}},
}
try:
    pid = json.load(urllib.request.urlopen(urllib.request.Request(API + '/prompt', data=json.dumps({'prompt': p}).encode(), headers={'Content-Type': 'application/json'})))['prompt_id']
except urllib.error.HTTPError as e:
    print('REJECTED', e.read().decode()[:3000]); sys.exit(1)
t0 = time.time()
while True:
    time.sleep(3)
    h = json.load(urllib.request.urlopen(f'{API}/history/{pid}'))
    if pid in h:
        st = h[pid]['status']
        if st.get('status_str') == 'error': print('ERROR', json.dumps(st.get('messages'))[:3000]); sys.exit(1)
        for o in h[pid]['outputs'].values():
            for i in o.get('images', []):
                open(i['filename'], 'wb').write(urllib.request.urlopen(f"{API}/view?filename={i['filename']}&subfolder={i['subfolder']}&type={i['type']}").read())
                print('done in', round(time.time() - t0), 's:', i['filename'])
        break
