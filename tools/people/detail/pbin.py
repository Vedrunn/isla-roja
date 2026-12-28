"""Read and write the game's .pbin people files (src/peopleasset.js) as numpy arrays. Game axes: x to his left, y up, z forward."""
import struct, json, gzip, base64
import numpy as np

KEYS = dict(position=("<f4", 3), normal=("i1", 4), color=("u1", 4), mat=("u1", 1), skinIndex=("u1", 4), skinWeight=("u1", 4), uv=("<u2", 2))


def read(path):
    b = open(path, "rb").read()
    if path.endswith(".b64"):
        b = base64.b64decode(b)
    if b[:2] == b"\x1f\x8b":
        b = gzip.decompress(b)
    jl = struct.unpack_from("<I", b, 8)[0]
    j = json.loads(b[12:12 + jl]); base = 12 + jl
    lods = []
    for L in j["lods"]:
        n = L["verts"]; d = {}
        for k, (t, c) in KEYS.items():
            if k in L["off"]:
                a = np.frombuffer(b, t, n * c, base + L["off"][k])
                d[k] = a.reshape(n, c).copy() if c > 1 else a.copy()
        d["tri"] = np.frombuffer(b, "<u2", L["tris"] * 3, base + L["off"]["index"]).reshape(-1, 3).astype(np.int64)
        lods.append(d)
    return j, lods


def write(path, j, lods):
    """lods: dicts with position, normal (float), color (0..1, stored as it is), mat, skinIndex, skinWeight (float), uv (0..1), tri."""
    blob, meta = bytearray(), []

    def put(a):
        off = len(blob); b = a.tobytes(); blob.extend(b + b"\0" * (-len(b) % 4)); return off
    for d in lods:
        n = len(d["position"]); assert n < 65536, n; o = {}
        o["position"] = put(d["position"].astype("<f4"))
        N = d["normal"] / np.maximum(np.linalg.norm(d["normal"], axis=1, keepdims=True), 1e-9)
        q = np.zeros((n, 4), np.int8); q[:, :3] = np.round(N * 127); o["normal"] = put(q)
        c = np.full((n, 4), 255, np.uint8); c[:, :3] = np.round(np.clip(d["color"], 0, 1) * 255); o["color"] = put(c)
        o["mat"] = put(d["mat"].astype(np.uint8))
        o["skinIndex"] = put(d["skinIndex"].astype(np.uint8))
        w = d["skinWeight"] / np.maximum(d["skinWeight"].sum(1, keepdims=True), 1e-9)
        w8 = np.round(w * 255).astype(np.int32); w8[np.arange(n), w8.argmax(1)] += 255 - w8.sum(1)
        o["skinWeight"] = put(w8.astype(np.uint8))
        o["uv"] = put(np.round(np.clip(d["uv"], 0, 1) * 65535).astype("<u2"))
        o["index"] = put(d["tri"].reshape(-1).astype("<u2"))
        meta.append(dict(verts=n, tris=len(d["tri"]), off=o))
    js = json.dumps({**{k: v for k, v in j.items() if k != "lods"}, "lods": meta}, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    raw = b"PEOP" + struct.pack("<II", 2, len(js)) + js + bytes(blob)
    open(path, "wb").write(gzip.compress(raw, 9, mtime=0))
    return len(raw)
