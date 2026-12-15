import json, sys, time, urllib.request, glob, os
API = 'http://127.0.0.1:8188'
def run(p):
    pid = json.load(urllib.request.urlopen(urllib.request.Request(API + '/prompt', data=json.dumps({'prompt': p}).encode(), headers={'Content-Type': 'application/json'})))['prompt_id']
    while True:
        h = json.load(urllib.request.urlopen(f'{API}/history/{pid}'))
        if pid in h: return h[pid]
        time.sleep(2)
for src in sorted(glob.glob(sys.argv[1] if len(sys.argv) > 1 else 'p*_00001_.png')):
    name = src.split('_00001_')[0]
    p = {
        'img': {'class_type': 'LoadImage', 'inputs': {'image': src}},
        'mm': {'class_type': 'LoadMoGeModel', 'inputs': {'model_name': 'moge_2_vitl_normal_fp16.safetensors'}},
        'inf': {'class_type': 'MoGeInference', 'inputs': {'moge_model': ['mm', 0], 'image': ['img', 0], 'resolution_level': 9, 'fov_x_degrees': 0.0, 'batch_size': 1, 'force_projection': True, 'apply_mask': False, 'refine_steps': 0}},
        'rd': {'class_type': 'MoGeRender', 'inputs': {'moge_geometry': ['inf', 0], 'output': 'depth'}},
        'rm': {'class_type': 'MoGeRender', 'inputs': {'moge_geometry': ['inf', 0], 'output': 'mask'}},
        'sd': {'class_type': 'SaveImage', 'inputs': {'images': ['rd', 0], 'filename_prefix': f'{name}_depth'}},
        'sm': {'class_type': 'SaveImage', 'inputs': {'images': ['rm', 0], 'filename_prefix': f'{name}_skymask'}},
    }
    h = run(p)
    if h.get('status', {}).get('status_str') != 'success':
        print('FAIL', name, json.dumps(h.get('status'))[:600]); continue
    for out in h['outputs'].values():
        for i in out.get('images', []):
            open(i['filename'], 'wb').write(urllib.request.urlopen(f"{API}/view?filename={i['filename']}&subfolder={i['subfolder']}&type={i['type']}").read())
    print('ok', name)
