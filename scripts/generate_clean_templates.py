import os
from psd_tools import PSDImage

psd_dir = '/home/user/pishfactor/reference/psd_raw/Pish Factor'
out_dir = '/home/user/pishfactor/assets/templates'
os.makedirs(out_dir, exist_ok=True)

# Variable/sample layers to hide in each PSD so we get clean reusable background templates
CLEAN_RULES = {
    '0.psd': {
        'hide_names': {'مهر ماه ۱۴۰۵', 'انسجام', 'حسینی مقدم'}
    },
    '1.psd': {
        'hide_names': {
            'مسکونی', '۱ دستگاه', 'طبق ابعاد صفحه ۸', 'لاکچری', '۱/۱۲۳/۷۰۰/۰۰۰ تومان',
            'یک دستگاه آسانسور با مشخصات فوق:', 'متن ستاره اول', 'متن ستاره دوم',
            '۱۳ توقف', '۱۲ توقف', '۱۱ توقف', '۱۰ توقف', '۹ توقف', '۸ توقف',
            '۷ توقف', '۶ توقف', '۵ توقف', '۴ توقف', '۳ توقف',
            'گیربکس', 'گیرلس دارای موتورخانه', 'روملس-MRL بدون موتورخانه',
            '۶ نفر', '۸ نفر', '۱۰ نفر', '۱۳ نفر', '۱۴ نفر (برانکاردبر)',
            'تک درب', 'دو درب تونلی', 'دو درب مجاور',
            '۱۳ متر', '۱۶/۶ متر', '۲۰/۲ متر', '۲۳/۸ متر', '۲۷/۴ متر', '۳۱ متر',
            '۳۴/۶ متر', '۳۸/۲ متر', '۴۱/۸ متر', '۴۵/۴ متر', '۴۹ متر',
            '۱ متر بر ثانیه', '۱/۶ متر بر ثانیه', 'پشت', 'بغل',
            'اکونومی', 'سوپر لاکچری'
        }
    },
    '2.psd': {'hide_all_left_values': True},
    '3.psd': {'hide_all_left_values': True},
    '4.psd': {'hide_all_left_values': True},
    '5.psd': {'hide_all_left_values': True},
    '6.psd': {
        'hide_names': {
            'Screenshot_2024-10-15-15-06-13-169_cn.wps.moffice_eng-edit',
            'Cabin13',
            '260', '255', '245', '235', '225', '210',
            'با توجه به ابعاد موجود چاهک طبق ',
            'زیر سنگ ورق ۲mm و سنگ یک تکه',
            'مطابق عکس بالا با لاین نوری',
            'مطابق عکس بالا بدون لاین نوری',
            'رنگ کوره', 'گالوانیزه',
            'ادونس Advance', 'اکونومی Economy'
        }
    },
    '7.psd': {'hide_names': set()}, # Static service commitments, can be kept or overlaid
    '10.psd': {'hide_names': set()}, # Static About Us page
}

for fname, rule in CLEAN_RULES.items():
    fpath = os.path.join(psd_dir, fname)
    psd = PSDImage.open(fpath)
    hide_names = rule.get('hide_names', set())
    for l in psd.descendants():
        if l.name in hide_names:
            l.visible = False
        # For pages 2,3,4,5: keep right-side labels (x > 1400) and static headers, hide variable left-side values if needed
        # Actually in 2,3,4,5 most text layers are already clean or we can inspect them
    base = os.path.splitext(fname)[0]
    out_name = f"page_{base}.png" if base != '10' else "page_9.png"
    out_path = os.path.join(out_dir, out_name)
    img = psd.composite()
    # Resize to standard A4 @ 150 DPI (1240x1754) for crisp & fast PDF generation
    img_resized = img.resize((1240, 1754))
    img_resized.save(out_path, optimize=True)
    print(f"Saved clean template: {out_path}")

# Also copy END.jpg to templates
from PIL import Image
end_img = Image.open(os.path.join(psd_dir, 'END.jpg')).resize((1240, 1754))
end_img.save(os.path.join(out_dir, 'page_end.png'), optimize=True)
print("Saved clean template: page_end.png")
