# HDR (Radiance) -> portfolio-style RGBE JSON {w,h,sun,d} for lighting + sRGB JPEG backdrop
import sys, json, base64, numpy as np, cv2
src, out, sky = sys.argv[1], sys.argv[2], sys.argv[3]
im = cv2.imread(src, cv2.IMREAD_UNCHANGED)[:, :, ::-1].astype(np.float32)  # BGR->RGB, top row first
lum = im.mean(2); b = cv2.GaussianBlur(lum, (0, 0), 6)
y, x = np.unravel_index(np.argmax(b), b.shape)
sun = [round(x / im.shape[1], 4), round(y / im.shape[0], 4)]
s = cv2.resize(im, (512, 256), interpolation=cv2.INTER_AREA)
m = s.max(2); e = np.ceil(np.log2(np.maximum(m, 1e-32))); e[m < 1e-32] = -128
sc = np.ldexp(1.0, -e.astype(int))[..., None] * 256
rgb = np.clip(np.floor(s * sc), 0, 255).astype(np.uint8)
E = np.where(m < 1e-32, 0, e + 128).astype(np.uint8)[..., None]
d = base64.b64encode(np.concatenate([rgb, E], 2).tobytes()).decode()
json.dump({'w': 512, 'h': 256, 'sun': sun, 'd': d}, open(out, 'w'))
k = 1 / np.percentile(lum, 98)
bg = np.clip(im * k, 0, 1) ** (1 / 2.2)
cv2.imwrite(sky, (bg[:, :, ::-1] * 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 88])
print(src.split('/')[-1], 'sun', sun, 'peak', float(im.max()), 'skyK', round(float(k), 3))
