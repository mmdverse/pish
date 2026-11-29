import os
import json
from psd_tools import PSDImage

psd_dir = '/home/user/pishfactor/reference/psd_raw/Pish Factor'
out_dir = '/home/user/pishfactor/assets/templates'
os.makedirs(out_dir, exist_ok=True)

# Layers to hide (sample/variable data) per PSD file
# We will hide specific sample text layers and sample cabin image layer in 6.psd
HIDE_LAYERS = {
    '0.psd': {'حسینی مقدم', 'انسجام', 'مهر ماه ۱۴۰۵', 'مهر ماه 1405'},
    '1.psd': {'مسکونی', '۱ دستگاه', '1 دستگاه', 'لاکچری', '۱/۱۲۳/۷۰۰/۰۰۰ تومان', '1/123/700/000 تومان', 'یک دستگاه آسانسور با مشخصات فوق:'},
    '6.psd': {'GENERAL', 'Layer 1', 'کابین'}, # We'll check exact layer name for cabin photo
}

# First, let's list all type layers and image layers in 0, 1, 6 to be 100% sure
for fname in ['0.psd', '1.psd', '6.psd']:
    psd = PSDImage.open(os.path.join(psd_dir, fname))
    print(f"=== {fname} ===")
    for l in psd.descendants():
        if l.kind == 'type':
            print(f"  [TYPE] {l.name!r}: {getattr(l, 'text', '')!r}")
        elif l.kind in ('pixel', 'smartobject') and l.width > 500 and l.height > 500:
            print(f"  [IMG]  {l.name!r} ({l.width}x{l.height}) bbox={l.bbox}")
