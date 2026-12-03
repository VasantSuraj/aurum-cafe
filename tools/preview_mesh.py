# Decode a packed _p.json the way loadPacked() does and draw a shaded front + side view (QA only)
import sys, json, base64, numpy as np, cv2
d = json.load(open(sys.argv[1])); out = sys.argv[2]
tris = []
for mat, v in d.items():
    for p in v['parts']:
        q = np.frombuffer(base64.b64decode(p['p']), np.uint16).reshape(-1, 3).astype(np.float64)
        P = np.array(p['lo']) + q / 65535 * np.array(p['sc'])
        I = np.frombuffer(base64.b64decode(p['i']), np.uint32 if p.get('i32') else np.uint16).reshape(-1, 3)
        tris.append(P[I])
T = np.concatenate(tris); lo = T.reshape(-1, 3).min(0); hi = T.reshape(-1, 3).max(0)
S = 460 / (hi - lo).max(); L = np.array([0.4, 0.7, 0.6]); L /= np.linalg.norm(L)
def view(ax0, ax1, depth, sign):
    img = np.full((520, 520, 3), 235, np.uint8)
    n = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]); n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
    z = T[:, :, depth].mean(1) * sign; order = np.argsort(z)
    for k in order:
        pts = np.stack([(T[k, :, ax0] - lo[ax0]) * S + 30, 490 - (T[k, :, ax1] - lo[ax1]) * S], 1).astype(np.int32)
        c = int(60 + 170 * abs(n[k] @ L)); cv2.fillConvexPoly(img, pts, (c, c, c))
    return img
cv2.imwrite(out, np.hstack([view(0, 1, 2, 1), view(2, 1, 0, -1)]))
print(out, 'Y range', round(lo[1], 3), round(hi[1], 3))
