"""Potong elemen dari lembar aset 'Congklak Cartoon Game Asset Sheet.png'
(1536x1024) lalu buat latar transparan dengan GrabCut (OpenCV).

Cara pakai:  python3 tools/extract_assets.py [folder-output]   (default: assets/)
Butuh: opencv-python-headless  (pip install opencv-python-headless)
"""
import cv2, numpy as np, os, sys

SRC = '/tmp/arena-coding-uploads/Congklak Cartoon Game Asset Sheet.png'
OUT = sys.argv[1] if len(sys.argv) > 1 else 'assets'
os.makedirs(OUT, exist_ok=True)
img = cv2.imread(SRC)
cv2.setRNGSeed(42)  # GrabCut memakai k-means; seed tetap agar hasil stabil
# Catatan: hasil GrabCut dapat sedikit berbeda antar versi OpenCV.
# File di assets/ adalah hasil kurasi terbaik (sudah diperiksa visual).


def trim(bgra, pad=6):
    ys, xs = np.where(bgra[:, :, 3] > 12)
    if len(xs) == 0:
        return bgra
    y0, y1, x0, x1 = ys.min(), ys.max(), xs.min(), xs.max()
    return bgra[max(0, y0 - pad):y1 + pad + 1, max(0, x0 - pad):x1 + pad + 1]


def grab_rect(crop, frac=0.06, iters=6):
    """GrabCut inisialisasi persegi (GC_INIT_WITH_RECT)."""
    h, w = crop.shape[:2]
    m = max(2, int(min(h, w) * frac))
    mask = np.full((h, w), cv2.GC_PR_BGD, np.uint8)
    mask[m:-m, m:-m] = cv2.GC_PR_FGD
    mask[:m, :] = cv2.GC_BGD; mask[-m:, :] = cv2.GC_BGD
    mask[:, :m] = cv2.GC_BGD; mask[:, -m:] = cv2.GC_BGD
    bgd = np.zeros((1, 65), np.float64); fgd = np.zeros((1, 65), np.float64)
    cv2.grabCut(crop, mask, (m, m, w - 2 * m, h - 2 * m), bgd, fgd, iters, cv2.GC_INIT_WITH_RECT)
    a = np.where((mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD), 255, 0).astype(np.uint8)
    return cv2.GaussianBlur(a, (3, 3), 0)


def grab_mask(crop, fg_inset=(14, 12, 14, 12), frame=5, iters=7):
    """GrabCut inisialisasi masker: fg_inset = margin probable-foreground."""
    h, w = crop.shape[:2]
    l, t, r, b = fg_inset
    mask = np.full((h, w), cv2.GC_PR_BGD, np.uint8)
    mask[t:h - b, l:w - r] = cv2.GC_PR_FGD
    mask[:frame, :] = cv2.GC_BGD; mask[-frame:, :] = cv2.GC_BGD
    mask[:, :frame] = cv2.GC_BGD; mask[:, -frame:] = cv2.GC_BGD
    bgd = np.zeros((1, 65), np.float64); fgd = np.zeros((1, 65), np.float64)
    cv2.grabCut(crop, mask, (0, 0, w, h), bgd, fgd, iters, cv2.GC_INIT_WITH_MASK)
    a = np.where((mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD), 255, 0).astype(np.uint8)
    return cv2.GaussianBlur(a, (3, 3), 0)


def save(name, out):
    cv2.imwrite(os.path.join(OUT, name), out)
    print(name, out.shape[1], 'x', out.shape[0])


def cut(name, box, alpha):
    x0, y0, x1, y1 = [int(v) for v in box]
    crop = img[y0:y1, x0:x1].copy()
    out = cv2.cvtColor(crop, cv2.COLOR_BGR2BGRA)
    out[:, :, 3] = alpha(crop)
    save(name, trim(out))


def cut_plain(name, box):
    x0, y0, x1, y1 = [int(v) for v in box]
    save(name, cv2.cvtColor(img[y0:y1, x0:x1].copy(), cv2.COLOR_BGR2BGRA))


# --- karakter & logo & papan & biji: metode persegi ---
cut('logo.png',  (584, 16, 1216, 282), lambda c: grab_rect(c, 0.03))
cut('board.png', (304, 366, 1302, 604), lambda c: grab_rect(c, 0.045))
cut('seeds.png', (146, 802, 278, 900), lambda c: grab_rect(c, 0.07))

# --- anak laki-laki: persegi + tambal kubah peci + isi lubang kecil di wajah ---
def boy_alpha(crop):
    a = grab_rect(crop, 0.055)
    h, w = crop.shape[:2]
    cx, cy, rx, ry, ang = 452 - 294, 40 - 4, 102, 38, -9   # koordinat lokal crop
    ys, xs = np.mgrid[0:h, 0:w]
    th = np.deg2rad(ang)
    u = ((xs - cx) * np.cos(th) + (ys - cy) * np.sin(th)) / rx
    v = (-(xs - cx) * np.sin(th) + (ys - cy) * np.cos(th)) / ry
    a = np.where(((u * u + v * v) <= 1.0) & (crop.max(axis=2) < 75) & (a < 128), 255, a).astype(np.uint8)
    # isi komponen transparan kecil yang tertutup penuh (mis. mulut)
    n, lab, stats, _ = cv2.connectedComponentsWithStats((a < 128).astype(np.uint8), 4)
    for i in range(1, n):
        x, y, cw, ch, area = stats[i]
        if area < 1500 and x > 0 and y > 0 and x + cw < w and y + ch < h:
            a[lab == i] = 255
    return a

cut('boy.png', (294, 4, 594, 324), boy_alpha)

# --- karakter perempuan & dekorasi desa: metode masker ---
cut('girl.png',   (2, 2, 298, 314),     lambda c: grab_mask(c, (18, 14, 18, 14)))
cut('house.png',  (384, 786, 740, 1010), lambda c: grab_mask(c, (14, 12, 14, 16)))
cut('hut.png',    (714, 796, 1008, 1010), lambda c: grab_mask(c, (12, 12, 12, 14)))
cut('tree.png',   (974, 798, 1202, 1012), lambda c: grab_mask(c, (38, 14, 38, 36)))
cut('bushes.png', (1188, 858, 1536, 1010), lambda c: grab_mask(c, (12, 12, 12, 12)))
cut('tree-top.png', (978, 798, 1202, 940), lambda c: grab_mask(c, (26, 10, 26, 16)))  # kanopi saja untuk sudut atas

# --- avatar: persegi apa adanya, dipotong lingkaran lewat CSS ---
cut_plain('avatar-girl.png', (1224, 26, 1380, 180))
cut_plain('avatar-boy.png',  (1224, 176, 1380, 330))
