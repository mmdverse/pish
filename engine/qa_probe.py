from PIL import Image
import pymupdf

# رندر صفحهٔ PDF با ۳۰۰ dpi و مقایسه با مرجع PSD
doc = pymupdf.open('out/t4.pdf')
page = doc[0]
zoom = 300 / 72
pix = page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), alpha=False)
pix.save('out/t4-300.png')
img = Image.open('out/t4-300.png')
ref = Image.open('qa/reference/4.png')
print('render', img.size, 'reference', ref.size)

# برش‌های تشخیصی
crops = {
    'line1': (140, 2330, 1450, 2420),
    'weights': (140, 1960, 1650, 2070),
    'labels': (1600, 1380, 1900, 2280),
    'top': (600, 950, 2350, 1220),
}
for name, box in crops.items():
    a = img.crop(box)
    b = ref.crop(box)
    w, h = a.size
    canvas = Image.new('RGB', (w, h * 2 + 8), 'white')
    canvas.paste(a, (0, 0))
    canvas.paste(b, (0, h + 8))
    canvas.save(f'out/cmp-{name}.png')
print('crops written')
