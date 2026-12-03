# glTF 2.0 (.gltf + .bin) -> the portfolio's packed-model JSON (same format pack_mesh.py wrote,
# so the pages' loadPacked() reads it unchanged).
#   python3 -I conv_gltf.py <file.gltf> <out_p.json> [node-name-regex]
# glTF is already Y-up and in metres. Node transforms are baked in. UVs are flipped (v -> 1 - v)
# because the portfolio loads textures with three.js's default flipY, as the Blender exports did.
import sys, json, base64, re, struct
import numpy as np

src, out = sys.argv[1], sys.argv[2]
keep = re.compile(sys.argv[3]) if len(sys.argv) > 3 else None
G = json.load(open(src))
base = src.rsplit('/', 1)[0] + '/'
bins = [open(base + b['uri'], 'rb').read() for b in G['buffers']]
CT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


def acc(i):
    a = G['accessors'][i]; bv = G['bufferViews'][a['bufferView']]
    dt = np.dtype(CT[a['componentType']]); n = NC[a['type']]
    off = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    stride = bv.get('byteStride', 0) or dt.itemsize * n
    raw = np.frombuffer(bins[bv['buffer']], dtype=np.uint8, count=stride * (a['count'] - 1) + dt.itemsize * n, offset=off)
    rows = np.lib.stride_tricks.as_strided(raw, (a['count'], dt.itemsize * n), (stride, 1))
    v = np.ascontiguousarray(rows).view(dt).reshape(a['count'], n).astype(np.float64)
    if a.get('normalized'):
        v /= float(np.iinfo(dt).max)
    return v


def local(nd):
    if 'matrix' in nd:
        return np.array(nd['matrix'], dtype=np.float64).reshape(4, 4).T
    t = nd.get('translation', [0, 0, 0]); r = nd.get('rotation', [0, 0, 0, 1]); s = nd.get('scale', [1, 1, 1])
    x, y, z, w = r
    R = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                  [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                  [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
    M = np.eye(4); M[:3, :3] = R * np.array(s); M[:3, 3] = t
    return M


parts = {}   # material name -> list of parts


def visit(ni, parent):
    nd = G['nodes'][ni]; M = parent @ local(nd)
    if 'mesh' in nd and (keep is None or keep.search(nd.get('name', ''))):
        mesh = G['meshes'][nd['mesh']]
        Nm = np.linalg.inv(M[:3, :3]).T
        for pr in mesh['primitives']:
            at = pr['attributes']
            P = acc(at['POSITION']); P = P @ M[:3, :3].T + M[:3, 3]
            N = acc(at['NORMAL']) @ Nm.T; N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
            U = acc(at['TEXCOORD_0']) if 'TEXCOORD_0' in at else np.zeros((len(P), 2))
            U = U.copy(); U[:, 1] = 1 - U[:, 1]
            I = acc(pr['indices']).astype(np.int64).ravel() if 'indices' in pr else np.arange(len(P))
            if np.linalg.det(M[:3, :3]) < 0:   # mirrored node: keep faces facing out
                I = I.reshape(-1, 3)[:, ::-1].ravel()
            mat = G['materials'][pr['material']]['name'] if 'material' in pr else 'default'
            parts.setdefault(mat, []).append((nd.get('name', 'part'), P, N, U, I))
    for c in nd.get('children', []):
        visit(c, M)


for root in G['scenes'][G.get('scene', 0)]['nodes']:
    visit(root, np.eye(4))

b64 = lambda a: base64.b64encode(np.ascontiguousarray(a).tobytes()).decode()
res, tris = {}, 0
for mat, ps in parts.items():
    res[mat] = {'parts': []}
    for name, P, N, U, I in ps:
        lo = P.min(0); sc = np.maximum(P.max(0) - lo, 1e-6)
        q = np.round((P - lo) / sc * 65535).astype(np.uint16)
        nr = np.clip(np.round(N * 127), -127, 127).astype(np.int8)
        if U.min() < -2 or U.max() > 3:
            print('  warning: UVs outside -2..3 in', mat, name, U.min(), U.max())
        uv = np.clip(np.round(U * 8000), -32768, 32767).astype(np.int16)
        big = len(P) > 65535
        part = {'name': name, 'lo': [round(float(v), 5) for v in lo], 'sc': [round(float(v), 5) for v in sc], 'n': int(len(P)),
                'p': b64(q), 'nr': b64(nr), 'uv': b64(uv), 'i': b64(I.astype(np.uint32 if big else np.uint16))}
        if big:
            part['i32'] = True
        res[mat]['parts'].append(part); tris += len(I) // 3
json.dump(res, open(out, 'w'), separators=(',', ':'))
allP = np.concatenate([p[1] for ps in parts.values() for p in ps])
print(f"{out.split('/')[-1]}: materials {list(parts)}, triangles {tris}, size m {np.round(allP.max(0) - allP.min(0), 3).tolist()}")
