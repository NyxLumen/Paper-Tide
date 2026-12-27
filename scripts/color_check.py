import sys
import numpy as np
from PIL import Image

def cells(path, size=(256, 512), grid=4):
    img = Image.open(path).convert("RGB").resize(size).convert("HSV")
    hsv = np.asarray(img).astype(float) / 255.0
    h, w = hsv.shape[:2]
    out = []
    for y in range(grid):
        for x in range(grid):
            c = hsv[y * h // grid:(y + 1) * h // grid, x * w // grid:(x + 1) * w // grid]
            out.append((c[..., 1].mean(), c[..., 2].mean()))
    return np.array(out)

ref_path, ren_path = sys.argv[1], sys.argv[2]
d = cells(ren_path) - cells(ref_path)
for name, col in (("saturation", 0), ("brightness", 1)):
    worst = d[np.abs(d[:, col]).argmax(), col]
    print(f"{name}: mean delta {d[:, col].mean():+.3f}, worst cell {worst:+.3f}")

# Print horizon y check on render
im = np.asarray(Image.open(ren_path).convert("RGB"))
h, w, _ = im.shape
side = np.concatenate([im[:, int(0.02*w):int(0.15*w)], im[:, int(0.85*w):int(0.98*w)]], axis=1)
row_mean = side.mean(axis=1)
gy = np.abs(np.diff(row_mean, axis=0)).mean(axis=1)
hy = int(0.40*h) + np.argmax(gy[int(0.40*h):int(0.65*h)])
print(f"render horizon y: {hy}/{h} ({hy/h*100:.2f}%)")
