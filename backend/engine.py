"""
VektorCraft Studio — High-Detail Vectorization Engine
Combines OpenCV/NumPy preprocessing (LAB flood-fill bg removal, bilateral edge-preserving
denoising, unsharp masking, supersampling, perceptual K-Means color quantization)
with Rust-powered VTracer 1.1.0 (color-cluster, watershed, and adaptive B/W engines).
"""

from __future__ import annotations

import io
import re
import time
import xml.etree.ElementTree as ET
from collections import defaultdict
from dataclasses import asdict, dataclass, field
from typing import Any

import cv2
import numpy as np
import vtracer
from PIL import Image
from sklearn.cluster import MiniBatchKMeans

# Register SVG namespace so ElementTree doesn't emit ns0: prefixes
SVG_NS = "http://www.w3.org/2000/svg"
ET.register_namespace("", SVG_NS)


@dataclass
class TraceParams:
    preset: str = "esport_ultra"
    # VTracer core settings
    clustering: str = "color-cluster"  # color-cluster | watershed | bw
    hierarchical: str = "stacked"  # stacked | cutout
    mode: str = "spline"  # spline | polygon | pixel
    filter_speckle: int = 2
    color_precision: int = 8
    layer_difference: int = 14
    corner_threshold: int = 42
    length_threshold: float = 3.5
    max_iterations: int = 10
    splice_threshold: int = 45
    path_precision: int = 2
    optimize: int = 2  # 0, 1, 2
    max_colors: int = 0  # 0 = unlimited
    watershed_detail: int = 140
    binary_threshold: int = 128
    adaptive: bool = False
    adaptive_t: float = 12.0
    # Preprocessing settings
    upscale: float = 1.5  # 1.0, 1.5, 2.0
    denoise: int = 25  # 0 - 100 (bilateral filter)
    sharpen: int = 30  # 0 - 100 (unsharp mask)
    quantize_colors: int = 0  # 0 = off, else 4..96
    contrast: int = 0  # -30..50
    # Background removal
    remove_bg: bool = False
    remove_bg_holes: bool = False
    bg_tolerance: int = 22  # LAB distance threshold (5..80)
    bg_color: str = ""  # Optional hex override, empty = auto-detect from corners
    strip_edge_halo: bool = True
    # Postprocessing
    keep_aspect_viewbox: bool = True
    remove_tiny_paths: bool = False

    def sanitized(self) -> "TraceParams":
        """Clamp all user-supplied parameters to safe operating ranges."""
        self.clustering = (
            self.clustering
            if self.clustering in ("color-cluster", "watershed", "bw")
            else "color-cluster"
        )
        self.hierarchical = (
            self.hierarchical if self.hierarchical in ("stacked", "cutout") else "stacked"
        )
        self.mode = self.mode if self.mode in ("spline", "polygon", "pixel") else "spline"
        self.filter_speckle = int(np.clip(self.filter_speckle, 0, 24))
        self.color_precision = int(np.clip(self.color_precision, 1, 8))
        self.layer_difference = int(np.clip(self.layer_difference, 1, 128))
        self.corner_threshold = int(np.clip(self.corner_threshold, 10, 180))
        self.length_threshold = float(np.clip(self.length_threshold, 1.5, 16.0))
        self.max_iterations = int(np.clip(self.max_iterations, 1, 20))
        self.splice_threshold = int(np.clip(self.splice_threshold, 10, 120))
        self.path_precision = int(np.clip(self.path_precision, 0, 6))
        self.optimize = int(np.clip(self.optimize, 0, 3))
        self.max_colors = int(np.clip(self.max_colors, 0, 128))
        self.watershed_detail = int(np.clip(self.watershed_detail, 16, 255))
        self.binary_threshold = int(np.clip(self.binary_threshold, 1, 254))
        self.adaptive_t = float(np.clip(self.adaptive_t, 1.0, 40.0))
        self.upscale = float(np.clip(self.upscale, 1.0, 2.0))
        self.denoise = int(np.clip(self.denoise, 0, 100))
        self.sharpen = int(np.clip(self.sharpen, 0, 100))
        self.quantize_colors = (
            0 if self.quantize_colors <= 0 else int(np.clip(self.quantize_colors, 2, 96))
        )
        self.contrast = int(np.clip(self.contrast, -30, 60))
        self.bg_tolerance = int(np.clip(self.bg_tolerance, 4, 90))
        return self


PRESETS: dict[str, dict[str, Any]] = {
    "esport_ultra": {
        "label": "Esport Ultra",
        "desc": "Detail maksimal untuk maskot armor, percikan api, & sudut tajam.",
        "params": {
            "clustering": "color-cluster",
            "hierarchical": "stacked",
            "mode": "spline",
            "filter_speckle": 4,
            "color_precision": 7,
            "layer_difference": 18,
            "corner_threshold": 42,
            "length_threshold": 3.5,
            "max_iterations": 12,
            "splice_threshold": 40,
            "path_precision": 2,
            "optimize": 2,
            "max_colors": 48,
            "upscale": 1.25,
            "denoise": 28,
            "sharpen": 34,
            "quantize_colors": 0,
            "contrast": 4,
        },
    },
    "ilustrasi_halus": {
        "label": "Ilustrasi Halus",
        "desc": "Kurva organik mulus untuk api, rambut, asap, & gradasi cel-shading.",
        "params": {
            "clustering": "color-cluster",
            "hierarchical": "stacked",
            "mode": "spline",
            "filter_speckle": 4,
            "color_precision": 7,
            "layer_difference": 22,
            "corner_threshold": 68,
            "length_threshold": 4.0,
            "max_iterations": 10,
            "splice_threshold": 50,
            "path_precision": 2,
            "optimize": 2,
            "max_colors": 36,
            "upscale": 1.25,
            "denoise": 36,
            "sharpen": 20,
            "quantize_colors": 0,
            "contrast": 0,
        },
    },
    "watershed_detail": {
        "label": "Detail Mikro",
        "desc": "Segmentasi watershed untuk ornamen filigree, bulu, & tekstur kompleks.",
        "params": {
            "clustering": "watershed",
            "hierarchical": "stacked",
            "mode": "spline",
            "filter_speckle": 3,
            "color_precision": 7,
            "layer_difference": 16,
            "corner_threshold": 48,
            "length_threshold": 3.5,
            "max_iterations": 10,
            "splice_threshold": 42,
            "path_precision": 2,
            "optimize": 2,
            "max_colors": 48,
            "watershed_detail": 150,
            "upscale": 1.5,
            "denoise": 18,
            "sharpen": 40,
            "quantize_colors": 0,
            "contrast": 6,
        },
    },
    "emblem_vintage": {
        "label": "Emblem & Hatching",
        "desc": "Menjaga garis arsir halus, daun botani, & bingkai ornamen tipis.",
        "params": {
            "clustering": "color-cluster",
            "hierarchical": "stacked",
            "mode": "spline",
            "filter_speckle": 5,
            "color_precision": 7,
            "layer_difference": 24,
            "corner_threshold": 46,
            "length_threshold": 3.8,
            "max_iterations": 12,
            "splice_threshold": 42,
            "path_precision": 2,
            "optimize": 2,
            "max_colors": 24,
            "upscale": 1.25,
            "denoise": 28,
            "sharpen": 38,
            "quantize_colors": 0,
            "contrast": 8,
        },
    },
    "line_art": {
        "label": "Garis & Tinta",
        "desc": "Ekstraksi line art hitam-putih tajam untuk sketsa, tato, & stempel.",
        "params": {
            "clustering": "bw",
            "hierarchical": "stacked",
            "mode": "spline",
            "filter_speckle": 3,
            "corner_threshold": 45,
            "length_threshold": 3.5,
            "max_iterations": 10,
            "splice_threshold": 45,
            "path_precision": 2,
            "optimize": 2,
            "adaptive": True,
            "adaptive_t": 12.0,
            "binary_threshold": 128,
            "upscale": 1.5,
            "denoise": 14,
            "sharpen": 42,
            "quantize_colors": 0,
            "contrast": 12,
        },
    },
    "flat_logo": {
        "label": "Flat Logo Bersih",
        "desc": "Jumlah path ringkas & warna solid untuk ikon, badge, & cutting plotter.",
        "params": {
            "clustering": "color-cluster",
            "hierarchical": "stacked",
            "mode": "spline",
            "filter_speckle": 8,
            "color_precision": 6,
            "layer_difference": 34,
            "corner_threshold": 55,
            "length_threshold": 4.8,
            "max_iterations": 10,
            "splice_threshold": 50,
            "path_precision": 2,
            "optimize": 2,
            "max_colors": 12,
            "upscale": 1.0,
            "denoise": 45,
            "sharpen": 18,
            "quantize_colors": 12,
            "contrast": 4,
        },
    },
}


def _hex_to_rgb(hex_color: str) -> tuple[int, int, int] | None:
    cleaned = hex_color.strip().lstrip("#")
    if len(cleaned) == 3:
        cleaned = "".join(ch * 2 for ch in cleaned)
    if len(cleaned) != 6:
        return None
    try:
        return int(cleaned[0:2], 16), int(cleaned[2:4], 16), int(cleaned[4:6], 16)
    except ValueError:
        return None


def _normalize_hex(color: str) -> str | None:
    if not color:
        return None
    c = color.strip().lower()
    if c == "none" or c == "transparent":
        return None
    if c.startswith("#"):
        if len(c) == 4:
            return f"#{c[1]*2}{c[2]*2}{c[3]*2}"
        if len(c) >= 7:
            return c[:7]
    m = re.match(r"rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)", c)
    if m:
        r, g, b = int(m.group(1)), int(m.group(2)), int(m.group(3))
        return f"#{r:02x}{g:02x}{b:02x}"
    return None


def _detect_background_rgb(rgb: np.ndarray) -> np.ndarray:
    """Estimate dominant background color from border strips (robust median)."""
    h, w, _ = rgb.shape
    pad = max(2, min(h, w) // 60)
    samples = np.concatenate(
        [
            rgb[:pad, :, :].reshape(-1, 3),
            rgb[-pad:, :, :].reshape(-1, 3),
            rgb[:, :pad, :].reshape(-1, 3),
            rgb[:, -pad:, :].reshape(-1, 3),
        ],
        axis=0,
    )
    # Cluster border samples into 2 groups and pick the larger one (handles emblems near edges)
    if len(samples) > 400:
        idx = np.linspace(0, len(samples) - 1, 400, dtype=int)
        samples = samples[idx]
    return np.median(samples, axis=0).astype(np.uint8)


def _remove_background_lab(
    rgba: np.ndarray,
    tolerance: int = 22,
    target_hex: str = "",
    remove_holes: bool = False,
    strip_halo: bool = True,
) -> tuple[np.ndarray, str]:
    """
    Remove solid or near-solid background using LAB perceptual distance + connected
    component flood fill from image borders so interior matching colors stay safe.
    """
    h, w, _ = rgba.shape
    rgb = rgba[:, :, :3].copy()
    alpha = rgba[:, :, 3].copy()

    parsed = _hex_to_rgb(target_hex) if target_hex else None
    bg_rgb = np.array(parsed, dtype=np.uint8) if parsed else _detect_background_rgb(rgb)
    bg_hex = f"#{int(bg_rgb[0]):02x}{int(bg_rgb[1]):02x}{int(bg_rgb[2]):02x}"

    # Convert to float LAB for perceptual delta-E-like distance
    lab = cv2.cvtColor(rgb, cv2.COLOR_RGB2LAB).astype(np.float32)
    bg_lab = cv2.cvtColor(bg_rgb.reshape(1, 1, 3), cv2.COLOR_RGB2LAB).astype(np.float32)[0, 0]

    # Weight L slightly less than a/b to cope with subtle vignette/lighting
    diff = lab - bg_lab
    dist = np.sqrt((diff[:, :, 0] * 0.85) ** 2 + diff[:, :, 1] ** 2 + diff[:, :, 2] ** 2)

    bg_candidate = (dist <= float(tolerance)).astype(np.uint8)

    if remove_holes:
        remove_mask = bg_candidate
    else:
        # Keep only components touching the image borders
        num_labels, labels = cv2.connectedComponents(bg_candidate, connectivity=4)
        border_labels = set()
        border_labels.update(np.unique(labels[0, :]).tolist())
        border_labels.update(np.unique(labels[-1, :]).tolist())
        border_labels.update(np.unique(labels[:, 0]).tolist())
        border_labels.update(np.unique(labels[:, -1]).tolist())
        border_labels.discard(0)
        if border_labels:
            remove_mask = np.isin(labels, list(border_labels)).astype(np.uint8)
        else:
            remove_mask = np.zeros((h, w), dtype=np.uint8)

    # Set alpha to 0 where removed
    new_alpha = alpha.copy()
    new_alpha[remove_mask == 1] = 0

    if strip_halo and np.any(remove_mask == 1):
        # Soft anti-aliased fringe cleanup for border pixels adjacent to removed background
        kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
        dilated_bg = cv2.dilate(remove_mask, kernel, iterations=1)
        fringe = (dilated_bg == 1) & (remove_mask == 0) & (new_alpha > 0)
        if np.any(fringe):
            soft_tol = float(tolerance) * 1.65
            fringe_dist = dist[fringe]
            drop = fringe_dist < soft_tol
            # Fade semi-matching fringe pixels so dark/light halo doesn't trace as a thick rim
            fringe_idx = np.where(fringe)
            fade_factor = np.clip((fringe_dist - tolerance) / max(1.0, soft_tol - tolerance), 0.0, 1.0)
            updated = (new_alpha[fringe_idx].astype(np.float32) * fade_factor).astype(np.uint8)
            # Threshold slightly so VTracer doesn't emit murky halo blobs
            updated[updated < 90] = 0
            new_alpha[fringe_idx] = updated
            # Keep mask consistent for bright/dark color bleed
            _ = drop

    out = np.dstack([rgb, new_alpha])
    return out, bg_hex


def _adjust_contrast(rgb: np.ndarray, contrast: int) -> np.ndarray:
    if contrast == 0:
        return rgb
    alpha = 1.0 + (contrast / 100.0) * 1.15
    f = rgb.astype(np.float32)
    f = (f - 127.5) * alpha + 127.5
    return np.clip(f, 0, 255).astype(np.uint8)


def _apply_bilateral_denoise(rgb: np.ndarray, strength: int) -> np.ndarray:
    if strength <= 0:
        return rgb
    # Scale diameter and sigma carefully to stay fast while obliterating JPEG noise
    d = 5 if strength < 50 else 7
    sigma_color = 12 + (strength / 100.0) * 65
    sigma_space = 8 + (strength / 100.0) * 28
    out = cv2.bilateralFilter(rgb, d=d, sigmaColor=sigma_color, sigmaSpace=sigma_space)
    if strength > 65:
        out = cv2.bilateralFilter(out, d=5, sigmaColor=sigma_color * 0.75, sigmaSpace=sigma_space * 0.7)
    return out


def _apply_unsharp_mask(rgb: np.ndarray, strength: int) -> np.ndarray:
    if strength <= 0:
        return rgb
    sigma = 1.0 if strength < 55 else 1.25
    amount = (strength / 100.0) * 1.45
    blurred = cv2.GaussianBlur(rgb, (0, 0), sigmaX=sigma)
    sharpened = cv2.addWeighted(rgb, 1.0 + amount, blurred, -amount, 0)
    return np.clip(sharpened, 0, 255).astype(np.uint8)


def _quantize_lab_kmeans(rgba: np.ndarray, n_colors: int) -> np.ndarray:
    """Quantize opaque pixels in perceptual LAB space for crisp cel-shaded color blocks."""
    if n_colors <= 0:
        return rgba
    rgb = rgba[:, :, :3]
    alpha = rgba[:, :, 3]
    opaque_mask = alpha > 24
    opaque_pixels = rgb[opaque_mask]
    if len(opaque_pixels) < n_colors * 4:
        return rgba

    # Convert RGB -> LAB for perceptually uniform clustering
    lab_img = cv2.cvtColor(rgb, cv2.COLOR_RGB2LAB)
    lab_pixels = lab_img[opaque_mask].astype(np.float32)

    # Fit on a stratified subsample for speed on high-res artwork
    max_fit = 35000
    if len(lab_pixels) > max_fit:
        rng = np.random.default_rng(42)
        sample_idx = rng.choice(len(lab_pixels), size=max_fit, replace=False)
        fit_data = lab_pixels[sample_idx]
    else:
        fit_data = lab_pixels

    kmeans = MiniBatchKMeans(
        n_clusters=n_colors,
        random_state=42,
        n_init=3,
        batch_size=2048,
        max_iter=80,
    )
    kmeans.fit(fit_data)
    labels = kmeans.predict(lab_pixels)
    centers_lab = np.clip(np.round(kmeans.cluster_centers_), 0, 255).astype(np.uint8)
    centers_rgb = cv2.cvtColor(centers_lab.reshape(1, -1, 3), cv2.COLOR_LAB2RGB).reshape(-1, 3)

    new_rgb = rgb.copy()
    new_rgb[opaque_mask] = centers_rgb[labels]
    return np.dstack([new_rgb, alpha])


def _load_rgba_image(image_bytes: bytes, max_input_dim: int = 1800) -> tuple[np.ndarray, int, int]:
    """Decode uploaded image bytes to RGBA uint8 array, returning (rgba, orig_w, orig_h)."""
    with Image.open(io.BytesIO(image_bytes)) as img:
        img = img.convert("RGBA")
        orig_w, orig_h = img.size
        # Cap huge images gently for predictable latency while keeping crisp logo detail
        longest = max(orig_w, orig_h)
        if longest > max_input_dim:
            scale = max_input_dim / float(longest)
            new_w = max(1, int(round(orig_w * scale)))
            new_h = max(1, int(round(orig_h * scale)))
            img = img.resize((new_w, new_h), Image.Resampling.LANCZOS)
        rgba = np.array(img, dtype=np.uint8)
    return rgba, orig_w, orig_h


def _analyze_and_normalize_svg(
    svg_text: str,
    orig_w: int,
    orig_h: int,
    traced_w: int,
    traced_h: int,
    params: TraceParams,
) -> tuple[str, dict[str, Any]]:
    """
    Normalize SVG root dimensions/viewBox, assign stable color attributes,
    and gather rich telemetry (path count, curve nodes, palette coverage).
    """
    try:
        root = ET.fromstring(svg_text)
    except ET.ParseError:
        return svg_text, {
            "path_count": svg_text.count("<path"),
            "node_count": 0,
            "palette": [],
            "color_count": 0,
            "svg_bytes": len(svg_text.encode("utf-8")),
        }

    # Preserve exact traced coordinate space in viewBox while advertising original display dimensions.
    # Note: ET.register_namespace("", SVG_NS) already emits xmlns; setting it explicitly causes a duplicate xmlns!
    root.attrib.pop("xmlns", None)
    root.set("width", str(orig_w))
    root.set("height", str(orig_h))
    root.set("viewBox", f"0 0 {traced_w} {traced_h}")
    root.set("preserveAspectRatio", "xMidYMid meet")

    color_counts: dict[str, int] = defaultdict(int)
    color_weight: dict[str, float] = defaultdict(float)
    path_count = 0
    node_count = 0
    removed_paths = 0

    # Walk parent->child so we can inherit <g fill="..."> and optionally prune microscopic junk paths
    parent_map = {child: parent for parent in root.iter() for child in parent}
    to_remove: list[tuple[ET.Element, ET.Element]] = []

    def _get_inherited_fill(el: ET.Element) -> str | None:
        curr: ET.Element | None = el
        while curr is not None:
            f = _normalize_hex(curr.attrib.get("fill", ""))
            if f:
                return f
            style = curr.attrib.get("style", "")
            if style:
                m = re.search(r"fill\s*:\s*([^;]+)", style)
                if m:
                    sf = _normalize_hex(m.group(1))
                    if sf:
                        return sf
            curr = parent_map.get(curr)
        return None

    for elem in list(root.iter()):
        tag = elem.tag.split("}")[-1]
        if tag not in ("path", "polygon", "polyline", "rect", "circle", "ellipse"):
            continue
        d = elem.attrib.get("d", "")
        if tag == "path" and params.remove_tiny_paths and len(d) < 34:
            parent = parent_map.get(elem)
            if parent is not None:
                to_remove.append((parent, elem))
                removed_paths += 1
                continue

        path_count += 1
        if d:
            cmds = re.findall(r"[MLHVCSQTAZmlhvcsqtaz]", d)
            node_count += len(cmds)
            d_len = len(d)
        else:
            d_len = 24

        fill = _get_inherited_fill(elem)
        if fill:
            elem.set("fill", fill)
            color_counts[fill] += 1
            color_weight[fill] += float(d_len)

    # Clear fill on <g> wrappers now that leaf paths carry explicit fill attributes
    for elem in root.iter():
        if elem.tag.split("}")[-1] == "g" and "fill" in elem.attrib:
            elem.attrib.pop("fill", None)

    for parent, elem in to_remove:
        try:
            parent.remove(elem)
        except ValueError:
            pass

    total_weight = sum(color_weight.values()) or 1.0
    palette = [
        {
            "hex": hex_color,
            "count": color_counts[hex_color],
            "weight": round((color_weight[hex_color] / total_weight) * 100.0, 2),
        }
        for hex_color in sorted(color_weight.keys(), key=lambda c: color_weight[c], reverse=True)
    ]

    normalized_svg = ET.tostring(root, encoding="unicode")
    # Ensure XML clean headerless inline-ready SVG
    if not normalized_svg.startswith("<svg"):
        normalized_svg = f'<?xml version="1.0" encoding="UTF-8"?>\n{normalized_svg}'

    stats = {
        "orig_width": orig_w,
        "orig_height": orig_h,
        "traced_width": traced_w,
        "traced_height": traced_h,
        "path_count": path_count,
        "removed_tiny_paths": removed_paths,
        "node_count": node_count,
        "color_count": len(palette),
        "palette": palette[:128],
        "svg_bytes": len(normalized_svg.encode("utf-8")),
    }
    return normalized_svg, stats


def vectorize_image(image_bytes: bytes, params: TraceParams) -> dict[str, Any]:
    """
    Execute full preprocessing + VTracer vectorization pipeline.
    Returns SVG markup, detailed metrics, extracted color palette, and timing breakdown.
    """
    t0 = time.perf_counter()
    p = params.sanitized()

    rgba, orig_w, orig_h = _load_rgba_image(image_bytes)
    work = rgba.copy()
    detected_bg = None

    # 1. Background removal in LAB space (before blur so border detection is sharp)
    if p.remove_bg:
        work, detected_bg = _remove_background_lab(
            work,
            tolerance=p.bg_tolerance,
            target_hex=p.bg_color,
            remove_holes=p.remove_bg_holes,
            strip_halo=p.strip_edge_halo,
        )

    # 2. Upscale (supersampling) before tracing so fine details get silky curves
    if p.upscale > 1.01:
        max_traced_dim = 2200
        h, w, _ = work.shape
        target_scale = p.upscale
        if max(w, h) * target_scale > max_traced_dim:
            target_scale = max(1.0, max_traced_dim / float(max(w, h)))
        if target_scale > 1.01:
            new_w = int(round(w * target_scale))
            new_h = int(round(h * target_scale))
            rgb_up = cv2.resize(work[:, :, :3], (new_w, new_h), interpolation=cv2.INTER_CUBIC)
            a_up = cv2.resize(work[:, :, 3], (new_w, new_h), interpolation=cv2.INTER_LINEAR)
            work = np.dstack([rgb_up, a_up])

    # 3. Contrast, edge-preserving denoise, & unsharp mask on RGB only
    rgb = work[:, :, :3]
    alpha = work[:, :, 3]

    if p.contrast != 0:
        rgb = _adjust_contrast(rgb, p.contrast)
    if p.denoise > 0:
        rgb = _apply_bilateral_denoise(rgb, p.denoise)
    if p.sharpen > 0:
        rgb = _apply_unsharp_mask(rgb, p.sharpen)

    work = np.dstack([rgb, alpha])

    # 4. Optional perceptual K-Means color quantization
    if p.quantize_colors > 0 and p.clustering != "bw":
        work = _quantize_lab_kmeans(work, p.quantize_colors)

    t_pre = time.perf_counter()

    # 5. Build VTracer 1.1.0 configuration
    traced_h, traced_w, _ = work.shape
    cfg_kwargs: dict[str, Any] = {
        "clustering": p.clustering,
        "hierarchical": p.hierarchical,
        "mode": p.mode,
        "filter_speckle": p.filter_speckle,
        "color_precision": p.color_precision,
        "layer_difference": p.layer_difference,
        "corner_threshold": p.corner_threshold,
        "length_threshold": p.length_threshold,
        "max_iterations": p.max_iterations,
        "splice_threshold": p.splice_threshold,
        "path_precision": p.path_precision,
        "optimize": p.optimize,
        "watershed_detail": p.watershed_detail,
        "binary_threshold": p.binary_threshold,
        "adaptive": p.adaptive,
        "adaptive_t": p.adaptive_t,
    }
    if p.max_colors > 0 and p.clustering != "bw":
        cfg_kwargs["max_colors"] = p.max_colors

    cfg = vtracer.Config(**cfg_kwargs)

    # Pass raw contiguous RGBA bytes straight to Rust VTracer (zero temp file overhead!)
    rgba_contig = np.ascontiguousarray(work, dtype=np.uint8)
    raw_svg = cfg.convert_pixels(rgba_contig.tobytes(), traced_w, traced_h)

    t_trace = time.perf_counter()

    # 6. Normalize SVG & collect stats + palette
    svg_text, stats = _analyze_and_normalize_svg(
        raw_svg, orig_w, orig_h, traced_w, traced_h, p
    )
    t_end = time.perf_counter()

    stats["detected_bg"] = detected_bg
    stats["input_bytes"] = len(image_bytes)
    stats["preprocess_ms"] = int(round((t_pre - t0) * 1000))
    stats["trace_ms"] = int(round((t_trace - t_pre) * 1000))
    stats["total_ms"] = int(round((t_end - t0) * 1000))

    return {
        "svg": svg_text,
        "stats": stats,
        "params": asdict(p),
    }


def optimize_svg_markup(svg_text: str, precision: int = 2) -> dict[str, Any]:
    """Compact an SVG string safely: strip whitespace/comments & round float decimals."""
    original_bytes = len(svg_text.encode("utf-8"))
    compact = re.sub(r"<!--.*?-->", "", svg_text, flags=re.S)
    compact = re.sub(r">\s+<", "><", compact).strip()
    if precision >= 0:
        min_dec = precision + 1
        pattern = re.compile(rf"-?\d*\.\d{{{min_dec},}}")

        def _round_num(match: re.Match[str]) -> str:
            token = match.group(0)
            try:
                val = float(token)
            except ValueError:
                return token
            formatted = f"{val:.{precision}f}"
            if "." in formatted:
                formatted = formatted.rstrip("0").rstrip(".")
            if formatted.startswith("0."):
                formatted = formatted[1:]
            elif formatted.startswith("-0."):
                formatted = "-" + formatted[2:]
            return formatted if formatted and formatted != "-0" else "0"

        def _opt_d_attr(m: re.Match[str]) -> str:
            inner = pattern.sub(_round_num, m.group(1))
            inner = re.sub(r"\s*,\s*", ",", inner)
            inner = re.sub(r"\s+", " ", inner).strip()
            return f'd="{inner}"'

        compact = re.sub(r'd="([^"]+)"', _opt_d_attr, compact)
    # Remove spaces before self-closing />
    compact = re.sub(r"\s+/>", "/>", compact)
    out_bytes = len(compact.encode("utf-8"))
    return {
        "svg": compact,
        "original_bytes": original_bytes,
        "optimized_bytes": out_bytes,
        "saved_pct": round((1 - out_bytes / max(1, original_bytes)) * 100.0, 1),
    }


def _rgb_to_lab_vec(hex_color: str) -> np.ndarray:
    """Convert a #rrggbb hex color to float32 CIE LAB vector (OpenCV scale converted to standard L*a*b*)."""
    rgb = _hex_to_rgb(hex_color) or (0, 0, 0)
    arr = np.array([[list(rgb)]], dtype=np.uint8)
    lab = cv2.cvtColor(arr, cv2.COLOR_RGB2LAB).astype(np.float32)[0, 0]
    # Convert OpenCV 0..255 L,a,b -> standard CIE L*(0..100), a*(-128..127), b*(-128..127)
    return np.array([lab[0] * (100.0 / 255.0), lab[1] - 128.0, lab[2] - 128.0], dtype=np.float32)


def _lab_vec_to_hex(lab_std: np.ndarray) -> str:
    """Convert standard CIE L*a*b* float vector back to #rrggbb hex."""
    l_cv = np.clip(lab_std[0] * (255.0 / 100.0), 0, 255)
    a_cv = np.clip(lab_std[1] + 128.0, 0, 255)
    b_cv = np.clip(lab_std[2] + 128.0, 0, 255)
    arr = np.array([[[l_cv, a_cv, b_cv]]], dtype=np.uint8)
    rgb = cv2.cvtColor(arr, cv2.COLOR_LAB2RGB)[0, 0]
    return f"#{int(rgb[0]):02x}{int(rgb[1]):02x}{int(rgb[2]):02x}"


def _build_color_merge_map(
    weights: dict[str, float],
    tolerance: float = 10.0,
    target_colors: int = 0,
    keep_dominant: bool = True,
) -> dict[str, str]:
    """
    Cluster hex colors perceptually in standard CIE L*a*b* space (Delta-E76).
    - If target_colors > 0: iteratively merge the closest pair weighted slightly by coverage
      until len(clusters) <= target_colors.
    - Else: iteratively merge closest pair whose Delta-E <= tolerance.
    Complete/centroid-style representative stays crisp when keep_dominant=True.
    """
    if len(weights) <= 1:
        return {h: h for h in weights}

    # Initialize one cluster per unique hex color
    clusters: list[dict[str, Any]] = []
    for hx, w in weights.items():
        lab = _rgb_to_lab_vec(hx)
        clusters.append(
            {
                "members": [hx],
                "member_weights": [float(w)],
                "total_weight": float(w),
                "dom_hex": hx,
                "dom_weight": float(w),
                "lab": lab,
                "lab_sum": lab * float(w),
            }
        )

    def _pair_dist(c1: dict[str, Any], c2: dict[str, Any]) -> float:
        return float(np.linalg.norm(c1["lab"] - c2["lab"]))

    def _merge_two(i: int, j: int) -> None:
        a, b = clusters[i], clusters[j]
        total_w = a["total_weight"] + b["total_weight"]
        if b["dom_weight"] > a["dom_weight"]:
            dom_hex, dom_weight = b["dom_hex"], b["dom_weight"]
        else:
            dom_hex, dom_weight = a["dom_hex"], a["dom_weight"]
        lab_sum = a["lab_sum"] + b["lab_sum"]
        merged_lab = (
            _rgb_to_lab_vec(dom_hex)
            if keep_dominant
            else (lab_sum / max(1e-6, total_w))
        )
        clusters[i] = {
            "members": a["members"] + b["members"],
            "member_weights": a["member_weights"] + b["member_weights"],
            "total_weight": total_w,
            "dom_hex": dom_hex,
            "dom_weight": dom_weight,
            "lab": merged_lab,
            "lab_sum": lab_sum,
        }
        del clusters[j]

    # Sort descending by weight for deterministic tie-breaking
    clusters.sort(key=lambda c: c["total_weight"], reverse=True)

    # Precompute pairwise distances cleanly (palette sizes are typically <= 256)
    while len(clusters) > 1:
        n = len(clusters)
        best_i, best_j = -1, -1
        best_d = float("inf")
        for i in range(n):
            li = clusters[i]["lab"]
            for j in range(i + 1, n):
                d = float(np.linalg.norm(li - clusters[j]["lab"]))
                if d < best_d:
                    best_d = d
                    best_i, best_j = i, j

        if target_colors > 0:
            if len(clusters) <= target_colors:
                break
        else:
            if best_d > float(tolerance):
                break

        if best_i < 0:
            break
        _merge_two(best_i, best_j)

    mapping: dict[str, str] = {}
    for c in clusters:
        rep_hex = (
            c["dom_hex"]
            if keep_dominant
            else _lab_vec_to_hex(c["lab_sum"] / max(1e-6, c["total_weight"]))
        )
        for m in c["members"]:
            mapping[m] = rep_hex
    return mapping


def merge_similar_colors_svg(
    svg_text: str,
    tolerance: float = 10.0,
    target_colors: int = 0,
    keep_dominant: bool = True,
) -> dict[str, Any]:
    """
    Merge perceptually similar fill colors inside an SVG using CIE LAB Delta-E76.
    Preserves exact path z-order (safe for stacked esports mascots!) and returns
    updated SVG, color mapping, before/after counts, and recomputed palette/stats.
    """
    tolerance = float(np.clip(tolerance, 0.5, 60.0))
    target_colors = 0 if target_colors <= 0 else int(np.clip(target_colors, 2, 128))

    try:
        root = ET.fromstring(svg_text)
    except ET.ParseError as exc:
        raise ValueError(f"SVG tidak valid: {exc}") from exc

    root.attrib.pop("xmlns", None)
    parent_map = {child: parent for parent in root.iter() for child in parent}
    shape_tags = ("path", "polygon", "polyline", "rect", "circle", "ellipse")

    def _get_fill(el: ET.Element) -> str | None:
        curr: ET.Element | None = el
        while curr is not None:
            f = _normalize_hex(curr.attrib.get("fill", ""))
            if f:
                return f
            style = curr.attrib.get("style", "")
            if style:
                m = re.search(r"fill\s*:\s*([^;]+)", style)
                if m:
                    sf = _normalize_hex(m.group(1))
                    if sf:
                        return sf
            curr = parent_map.get(curr)
        return None

    # Gather weights & leaf shape elements
    shapes: list[tuple[ET.Element, str, int]] = []
    weights: dict[str, float] = defaultdict(float)

    for elem in root.iter():
        tag = elem.tag.split("}")[-1]
        if tag not in shape_tags:
            continue
        fill = _get_fill(elem)
        if not fill:
            continue
        d_len = len(elem.attrib.get("d", "")) or 24
        shapes.append((elem, fill, d_len))
        weights[fill] += float(d_len)

    before_colors = len(weights)
    if before_colors <= 1:
        svg_bytes = len(svg_text.encode("utf-8"))
        palette = [
            {"hex": hx, "count": sum(1 for _, f, _ in shapes if f == hx), "weight": 100.0}
            for hx in weights
        ]
        return {
            "svg": svg_text,
            "mapping": {hx: hx for hx in weights},
            "before_colors": before_colors,
            "after_colors": before_colors,
            "merged_count": 0,
            "palette": palette,
            "stats": {
                "path_count": len(shapes),
                "color_count": before_colors,
                "svg_bytes": svg_bytes,
            },
        }

    mapping = _build_color_merge_map(
        weights=weights,
        tolerance=tolerance,
        target_colors=target_colors,
        keep_dominant=keep_dominant,
    )

    # Apply mapping & recompute palette stats
    color_counts: dict[str, int] = defaultdict(int)
    color_weight: dict[str, float] = defaultdict(float)
    node_count = 0

    for elem, orig_fill, d_len in shapes:
        new_fill = mapping.get(orig_fill, orig_fill)
        elem.set("fill", new_fill)
        # Clean inline style fill if present so fill attribute is authoritative
        if "style" in elem.attrib:
            cleaned_style = re.sub(r"fill\s*:\s*[^;]+;?", "", elem.attrib["style"]).strip()
            if cleaned_style:
                elem.set("style", cleaned_style)
            else:
                elem.attrib.pop("style", None)
        color_counts[new_fill] += 1
        color_weight[new_fill] += float(d_len)
        d = elem.attrib.get("d", "")
        if d:
            node_count += len(re.findall(r"[MLHVCSQTAZmlhvcsqtaz]", d))

    # Clear fill on <g> wrappers
    for elem in root.iter():
        if elem.tag.split("}")[-1] == "g" and "fill" in elem.attrib:
            elem.attrib.pop("fill", None)

    total_weight = sum(color_weight.values()) or 1.0
    palette = [
        {
            "hex": hx,
            "count": color_counts[hx],
            "weight": round((color_weight[hx] / total_weight) * 100.0, 2),
        }
        for hx in sorted(color_weight.keys(), key=lambda c: color_weight[c], reverse=True)
    ]

    merged_svg = ET.tostring(root, encoding="unicode")
    after_colors = len(palette)
    return {
        "svg": merged_svg,
        "mapping": mapping,
        "before_colors": before_colors,
        "after_colors": after_colors,
        "merged_count": max(0, before_colors - after_colors),
        "palette": palette,
        "stats": {
            "path_count": len(shapes),
            "node_count": node_count,
            "color_count": after_colors,
            "svg_bytes": len(merged_svg.encode("utf-8")),
        },
    }


def group_svg_by_color_safe(svg_text: str) -> dict[str, Any]:
    """
    Create an Illustrator/CorelDRAW-friendly SVG by grouping contiguous runs of
    identical fill colors into named <g id='warna-XX-HEX' fill='#...'> layers.
    Preserves exact z-order so stacked esports logos never break visually!
    """
    try:
        root = ET.fromstring(svg_text)
    except ET.ParseError as exc:
        raise ValueError(f"SVG tidak valid: {exc}") from exc

    root.attrib.pop("xmlns", None)
    orig_bytes = len(svg_text.encode("utf-8"))

    # Flatten direct shape elements (keep single-level order strictly intact)
    shape_tags = {"path", "polygon", "polyline", "rect", "circle", "ellipse"}
    ordered_shapes: list[ET.Element] = []

    def _collect(node: ET.Element, inherited_fill: str | None) -> None:
        fill_here = _normalize_hex(node.attrib.get("fill", "")) or inherited_fill
        tag = node.tag.split("}")[-1]
        if tag in shape_tags:
            copy_el = ET.Element(node.tag, dict(node.attrib))
            if fill_here:
                copy_el.set("fill", fill_here)
            ordered_shapes.append(copy_el)
            return
        for child in list(node):
            _collect(child, fill_here)

    _collect(root, None)

    new_root = ET.Element(root.tag, dict(root.attrib))
    group_idx = 0
    unique_fills: set[str] = set()

    def _flush_run(run_fill: str | None, run_shapes: list[ET.Element]) -> None:
        nonlocal group_idx
        if not run_shapes:
            return
        if run_fill and len(run_shapes) >= 2:
            group_idx += 1
            hex_slug = run_fill.lstrip("#").upper()
            g = ET.SubElement(
                new_root,
                f"{{{SVG_NS}}}g",
                {"id": f"warna-{group_idx:03d}-{hex_slug}", "fill": run_fill},
            )
            for s in run_shapes:
                s.attrib.pop("fill", None)
                g.append(s)
        else:
            for s in run_shapes:
                if run_fill:
                    s.set("fill", run_fill)
                new_root.append(s)

    current_fill: str | None = None
    run_buffer: list[ET.Element] = []

    for shape in ordered_shapes:
        fill = _normalize_hex(shape.attrib.get("fill", ""))
        if fill:
            unique_fills.add(fill)
        if fill == current_fill and run_buffer:
            run_buffer.append(shape)
        else:
            _flush_run(current_fill, run_buffer)
            current_fill = fill
            run_buffer = [shape]
    _flush_run(current_fill, run_buffer)

    out_svg = ET.tostring(new_root, encoding="unicode")
    out_bytes = len(out_svg.encode("utf-8"))
    return {
        "svg": out_svg,
        "group_count": group_idx,
        "color_count": len(unique_fills),
        "original_bytes": orig_bytes,
        "grouped_bytes": out_bytes,
        "saved_pct": round((1 - out_bytes / max(1, orig_bytes)) * 100.0, 1),
    }
