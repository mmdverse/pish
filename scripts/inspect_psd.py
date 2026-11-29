import os
import json
from psd_tools import PSDImage

psd_dir = '/home/user/pishfactor/reference/psd_raw/Pish Factor'
preview_dir = '/home/user/pishfactor/assets/previews'
os.makedirs(preview_dir, exist_ok=True)

psd_files = sorted([f for f in os.listdir(psd_dir) if f.lower().endswith('.psd')],
                   key=lambda x: int(os.path.splitext(x)[0]) if os.path.splitext(x)[0].isdigit() else 999)

report = {}

def walk_layers(layer, depth=0):
    info = {
        "name": layer.name,
        "kind": layer.kind,
        "visible": layer.visible,
        "bbox": list(layer.bbox) if hasattr(layer, 'bbox') else None,
        "text": getattr(layer, 'text', None) if layer.kind == 'type' else None,
    }
    if layer.is_group():
        info["children"] = [walk_layers(child, depth + 1) for child in layer]
    return info

for fname in psd_files:
    fpath = os.path.join(psd_dir, fname)
    psd = PSDImage.open(fpath)
    # Save composite preview
    base = os.path.splitext(fname)[0]
    preview_path = os.path.join(preview_dir, f"raw_{base}.png")
    img = psd.composite()
    img.thumbnail((1200, 1700))
    img.save(preview_path)
    
    layers = [walk_layers(l) for l in psd]
    report[fname] = {
        "width": psd.width,
        "height": psd.height,
        "color_mode": str(psd.color_mode),
        "layers_count": len(layers),
        "layers": layers
    }
    print(f"{fname}: {psd.width}x{psd.height}, {len(layers)} top-level layers -> {preview_path}")

with open('/home/user/pishfactor/docs/psd_dump.json', 'w', encoding='utf-8') as f:
    json.dump(report, f, ensure_ascii=False, indent=2)
