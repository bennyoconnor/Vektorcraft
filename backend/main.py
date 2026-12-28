"""
VektorCraft Studio — FastAPI Server
Serves the REST API for high-detail logo vectorization, sample assets,
SVG optimization, and the studio web UI.
"""

from __future__ import annotations

import json
import mimetypes
from pathlib import Path
from typing import Any

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from .engine import PRESETS, TraceParams, optimize_svg_markup, vectorize_image

BASE_DIR = Path(__file__).resolve().parent.parent
FRONTEND_DIR = BASE_DIR / "frontend"
SAMPLES_DIR = BASE_DIR / "samples"

MAX_UPLOAD_BYTES = 20 * 1024 * 1024  # 20 MB

SAMPLES_META: list[dict[str, str]] = [
    {
        "id": "esport_wolf",
        "name": "Phoenix Wolf Esport",
        "category": "Maskot Esport",
        "filename": "esport_wolf.jpg",
        "recommended_preset": "esport_ultra",
        "desc": "Perisai armor tajam, sorot api oranye, & percikan listrik.",
    },
    {
        "id": "oni_samurai",
        "name": "Oni Samurai Cyber",
        "category": "Ilustrasi Maskot",
        "filename": "oni_samurai.jpg",
        "recommended_preset": "ilustrasi_halus",
        "desc": "Ornamen emas filigree, mata neon teal, & lidah api halus.",
    },
    {
        "id": "botanical_hawk",
        "name": "Golden Hawk Roastery",
        "category": "Emblem & Hatching",
        "filename": "botanical_hawk.jpg",
        "recommended_preset": "emblem_vintage",
        "desc": "Detail arsir bulu, daun botani, & bingkai ornamen tipis.",
    },
]

app = FastAPI(
    title="VektorCraft Studio API",
    description="High-detail raster-to-SVG logo vectorizer for esports mascots and complex illustrations.",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


def _parse_params_json(raw: str | None) -> TraceParams:
    if not raw:
        return TraceParams()
    try:
        data: dict[str, Any] = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise HTTPException(status_code=400, detail=f"Parameter JSON tidak valid: {exc}") from exc

    preset_key = data.get("preset")
    merged: dict[str, Any] = {}
    if preset_key and preset_key in PRESETS:
        merged.update(PRESETS[preset_key]["params"])
        merged["preset"] = preset_key
    for k, v in data.items():
        if hasattr(TraceParams, k) and v is not None:
            merged[k] = v
    return TraceParams(**merged)


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok", "engine": "vtracer-1.1.0"}


@app.get("/api/presets")
def get_presets() -> dict[str, Any]:
    return {"presets": PRESETS}


@app.get("/api/samples")
def get_samples() -> dict[str, Any]:
    items = []
    for item in SAMPLES_META:
        fp = SAMPLES_DIR / item["filename"]
        if fp.exists():
            items.append({**item, "url": f"/samples/{item['filename']}"})
    return {"samples": items}


@app.post("/api/vectorize")
async def api_vectorize(
    file: UploadFile = File(...),
    params: str = Form("{}"),
) -> JSONResponse:
    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="File gambar kosong.")
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="Ukuran file maksimal 20 MB.")

    trace_params = _parse_params_json(params)
    try:
        result = vectorize_image(content, trace_params)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Gagal memproses gambar: {exc}") from exc

    result["filename"] = file.filename or "logo.png"
    return JSONResponse(result)


@app.post("/api/vectorize-sample/{sample_id}")
def api_vectorize_sample(
    sample_id: str,
    params: str = Form("{}"),
) -> JSONResponse:
    meta = next((m for m in SAMPLES_META if m["id"] == sample_id), None)
    if not meta:
        raise HTTPException(status_code=404, detail="Sampel logo tidak ditemukan.")
    fp = SAMPLES_DIR / meta["filename"]
    if not fp.exists():
        raise HTTPException(status_code=404, detail="File sampel tidak ditemukan di server.")

    trace_params = _parse_params_json(params)
    try:
        result = vectorize_image(fp.read_bytes(), trace_params)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Gagal memproses sampel: {exc}") from exc

    result["filename"] = meta["filename"]
    return JSONResponse(result)


class OptimizeRequest(BaseModel):
    svg: str
    precision: int = 2


@app.post("/api/optimize")
def api_optimize(req: OptimizeRequest) -> dict[str, Any]:
    if not req.svg or "<svg" not in req.svg:
        raise HTTPException(status_code=400, detail="Konten SVG tidak valid.")
    return optimize_svg_markup(req.svg, precision=max(0, min(4, req.precision)))


class MergeColorsRequest(BaseModel):
    svg: str
    tolerance: float = 10.0
    target_colors: int = 0
    keep_dominant: bool = True


@app.post("/api/merge-colors")
def api_merge_colors(req: MergeColorsRequest) -> dict[str, Any]:
    if not req.svg or "<svg" not in req.svg:
        raise HTTPException(status_code=400, detail="Konten SVG tidak valid.")
    try:
        return merge_similar_colors_svg(
            req.svg,
            tolerance=req.tolerance,
            target_colors=req.target_colors,
            keep_dominant=req.keep_dominant,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


class GroupColorsRequest(BaseModel):
    svg: str


@app.post("/api/group-by-color")
def api_group_by_color(req: GroupColorsRequest) -> dict[str, Any]:
    if not req.svg or "<svg" not in req.svg:
        raise HTTPException(status_code=400, detail="Konten SVG tidak valid.")
    try:
        return group_svg_by_color_safe(req.svg)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


# Serve sample artwork and static frontend
if SAMPLES_DIR.exists():
    app.mount("/samples", StaticFiles(directory=str(SAMPLES_DIR)), name="samples")

if FRONTEND_DIR.exists():
    app.mount("/static", StaticFiles(directory=str(FRONTEND_DIR)), name="static")


@app.get("/")
def serve_index() -> FileResponse:
    index_path = FRONTEND_DIR / "index.html"
    if not index_path.exists():
        raise HTTPException(status_code=404, detail="Frontend index.html belum tersedia.")
    return FileResponse(str(index_path), media_type="text/html")


@app.get("/{asset_name}")
def serve_root_asset(asset_name: str) -> FileResponse:
    # Serve styles.css / app.js cleanly from root if referenced directly
    safe_path = (FRONTEND_DIR / asset_name).resolve()
    if safe_path.parent != FRONTEND_DIR.resolve() or not safe_path.is_file():
        raise HTTPException(status_code=404, detail="Asset tidak ditemukan.")
    mime, _ = mimetypes.guess_type(str(safe_path))
    return FileResponse(str(safe_path), media_type=mime or "application/octet-stream")
