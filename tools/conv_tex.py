# Poly Haven glTF texture maps -> the portfolio's web textures.
#   diff (sRGB) -> <out>_diff_<sz>.jpg
#   nor_gl      -> <out>_nor_<sz>.jpg      (OpenGL convention, as three.js expects)
#   arm (R=AO, G=rough, B=metal) or rough -> <out>_rough_<sz>.jpg, and <out>_metal_<sz>.jpg if any metal
#   python3 -I conv_tex.py <textures dir> <asset prefix> <out dir> <out name> <size px>
import sys, os, glob
import numpy as np, cv2

d, pre, od, name, size = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4], int(sys.argv[5])
tag = '1k' if size >= 1024 else str(size)
Q = [cv2.IMWRITE_JPEG_QUALITY, 86]


def find(kind):
    f = glob.glob(os.path.join(d, f'{pre}_{kind}_*.jpg')) + glob.glob(os.path.join(d, f'{pre}_{kind}_*.png'))
    return f[0] if f else None


def save(img, kind, interp=cv2.INTER_AREA):
    img = cv2.resize(img, (size, size), interpolation=interp)
    p = os.path.join(od, f'{name}_{kind}_{tag}.jpg'); cv2.imwrite(p, img, Q); return os.path.basename(p)


made = []
made.append(save(cv2.imread(find('diff')), 'diff'))
nor = cv2.imread(find('nor_gl')).astype(np.float32)
nor = cv2.resize(nor, (size, size), interpolation=cv2.INTER_AREA)
v = nor / 127.5 - 1; v /= np.maximum(np.linalg.norm(v, axis=2, keepdims=True), 1e-6)   # renormalise after the downscale
made.append(save(((v + 1) * 127.5).clip(0, 255).astype(np.uint8), 'nor'))
arm = find('arm')
if arm:
    a = cv2.imread(arm)          # BGR: B = metal, G = rough, R = AO
    made.append(save(cv2.merge([a[:, :, 1]] * 3), 'rough'))
    if (a[:, :, 0] > 24).mean() > 0.01 or a[:, :, 0].mean() > 24:   # real metal, not noise
        made.append(save(cv2.merge([a[:, :, 0]] * 3), 'metal'))
else:
    r = cv2.imread(find('rough'), cv2.IMREAD_GRAYSCALE)
    made.append(save(cv2.merge([r] * 3), 'rough'))
print(name.ljust(10), ' '.join(made))
