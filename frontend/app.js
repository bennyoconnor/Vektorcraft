/* =====================================================================
   VektorCraft Studio — Interactive Vectorizer Frontend
   ===================================================================== */

(() => {
  "use strict";

  const state = {
    presets: {},
    samples: [],
    activePreset: "esport_ultra",
    sourceType: "sample", // "sample" | "upload"
    activeSampleId: "esport_wolf",
    uploadedFile: null,
    activeFilename: "esport_wolf.jpg",
    rasterObjectUrl: null,
    origWidth: 1024,
    origHeight: 1024,
    // SVG data
    rawSvg: "",
    originalTracedSvg: "",
    originalTracedPalette: [],
    mergeHistory: [],
    mergeMode: "delta", // "delta" | "target"
    colorMap: new Map(), // originalHex -> currentHex
    hiddenColors: new Set(), // originalHex
    palette: [],
    stats: null,
    // View state
    viewMode: "split", // split | side | vector | raster
    renderMode: "fill", // fill | xray | wireframe
    backdrop: "checker", // checker | dark | mid | light
    splitPct: 50,
    zoom: 1,
    fitZoom: 1,
    panX: 0,
    panY: 0,
    // Execution state
    isProcessing: false,
    dirty: false,
    autoTraceTimer: null,
  };

  // DOM helper
  const $ = (id) => document.getElementById(id);

  // Elements
  const el = {
    fileInput: $("file-input"),
    btnUpload: $("btn-upload"),
    btnEmptyUpload: $("btn-empty-upload"),
    btnExportToggle: $("btn-export-toggle"),
    exportMenu: $("export-menu"),
    exportSvg: $("export-svg"),
    exportSvgOpt: $("export-svg-opt"),
    exportSvgGrouped: $("export-svg-grouped"),
    exportCopy: $("export-copy"),
    exportPng2k: $("export-png-2k"),
    exportPng4k: $("export-png-4k"),

    activeFilename: $("active-filename"),
    activeDimensions: $("active-dimensions"),
    fileStatusDot: $("file-status-dot"),

    viewport: $("canvas-viewport"),
    canvasTransform: $("canvas-transform"),
    artboard: $("artboard"),
    layerRaster: $("layer-raster"),
    layerVector: $("layer-vector"),
    rasterImg: $("raster-img"),
    svgHost: $("svg-host"),
    splitDivider: $("split-divider"),

    sideStage: $("side-stage"),
    sideRasterTransform: $("side-raster-transform"),
    sideVectorTransform: $("side-vector-transform"),
    sideRasterImg: $("side-raster-img"),
    sideSvgHost: $("side-svg-host"),

    badgeRaster: $("badge-raster"),
    badgeVector: $("badge-vector"),
    emptyState: $("empty-state"),
    processingOverlay: $("processing-overlay"),
    processingTitle: $("processing-title"),
    processingSub: $("processing-sub"),
    dropOverlay: $("drop-overlay"),

    btnZoomOut: $("btn-zoom-out"),
    btnZoomIn: $("btn-zoom-in"),
    btnZoomFit: $("btn-zoom-fit"),
    btnFit: $("btn-fit"),

    statPaths: $("stat-paths"),
    statNodes: $("stat-nodes"),
    statColors: $("stat-colors"),
    statSize: $("stat-size"),
    statTime: $("stat-time"),

    presetGrid: $("preset-grid"),
    sampleList: $("sample-list"),
    paletteList: $("palette-list"),
    paletteCountBadge: $("palette-count-badge"),
    btnResetPalette: $("btn-reset-palette"),

    // Auto-merge palette controls
    segMergeMode: $("seg-merge-mode"),
    mergeDeltaRow: $("merge-delta-row"),
    mergeTargetRow: $("merge-target-row"),
    optMergeDelta: $("opt-merge-delta"),
    valMergeDelta: $("val-merge-delta"),
    optMergeTarget: $("opt-merge-target"),
    valMergeTarget: $("val-merge-target"),
    optMergeDominant: $("opt-merge-dominant"),
    btnMergeColors: $("btn-merge-colors"),
    btnUndoMerge: $("btn-undo-merge"),
    mergeEstimate: $("merge-estimate"),
    mergeResult: $("merge-result"),

    svgCodePreview: $("svg-code-preview"),
    optSvgPrecision: $("opt-svg-precision"),
    btnOptimizeSvg: $("btn-optimize-svg"),
    btnCopyCode: $("btn-copy-code"),
    optResult: $("opt-result"),

    btnTrace: $("btn-trace"),
    btnTraceLabel: $("btn-trace-label"),
    optAutoTrace: $("opt-auto-trace"),
    dirtyPill: $("dirty-pill"),

    // Controls
    optRemoveBg: $("opt-remove-bg"),
    optBgTolerance: $("opt-bg-tolerance"),
    valBgTolerance: $("val-bg-tolerance"),
    optRemoveBgHoles: $("opt-remove-bg-holes"),
    optStripHalo: $("opt-strip-halo"),
    detectedBgRow: $("detected-bg-row"),
    detectedBgSwatch: $("detected-bg-swatch"),
    detectedBgHex: $("detected-bg-hex"),

    segUpscale: $("seg-upscale"),
    valUpscale: $("val-upscale"),
    optDenoise: $("opt-denoise"),
    valDenoise: $("val-denoise"),
    optSharpen: $("opt-sharpen"),
    valSharpen: $("val-sharpen"),
    optContrast: $("opt-contrast"),
    valContrast: $("val-contrast"),
    optQuantize: $("opt-quantize"),
    valQuantize: $("val-quantize"),

    optClustering: $("opt-clustering"),
    optHierarchical: $("opt-hierarchical"),
    optMode: $("opt-mode"),
    watershedControls: $("watershed-controls"),
    optWatershedDetail: $("opt-watershed-detail"),
    valWatershedDetail: $("val-watershed-detail"),
    bwControls: $("bw-controls"),
    optAdaptive: $("opt-adaptive"),
    optBinaryThreshold: $("opt-binary-threshold"),
    valBinaryThreshold: $("val-binary-threshold"),
    colorControls: $("color-controls"),

    optColorPrecision: $("opt-color-precision"),
    valColorPrecision: $("val-color-precision"),
    optLayerDifference: $("opt-layer-difference"),
    valLayerDifference: $("val-layer-difference"),
    optMaxColors: $("opt-max-colors"),
    valMaxColors: $("val-max-colors"),
    optFilterSpeckle: $("opt-filter-speckle"),
    valFilterSpeckle: $("val-filter-speckle"),
    optCornerThreshold: $("opt-corner-threshold"),
    valCornerThreshold: $("val-corner-threshold"),
    optLengthThreshold: $("opt-length-threshold"),
    valLengthThreshold: $("val-length-threshold"),
    optPathPrecision: $("opt-path-precision"),
    valPathPrecision: $("val-path-precision"),
    optOptimize: $("opt-optimize"),
    valOptimize: $("val-optimize"),
    optRemoveTiny: $("opt-remove-tiny"),

    toast: $("toast"),
  };

  let currentUpscale = 1.5;
  let toastTimer = null;

  // ------------------------------------------------------------------
  // Utilities
  // ------------------------------------------------------------------
  function showToast(msg, isError = false) {
    el.toast.textContent = msg;
    el.toast.classList.toggle("error", isError);
    el.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.toast.hidden = true;
    }, 3200);
  }

  function formatBytes(bytes) {
    if (!bytes && bytes !== 0) return "—";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  function formatNumber(n) {
    if (n === undefined || n === null) return "—";
    return n.toLocaleString("id-ID");
  }

  function markDirty(dirty = true) {
    state.dirty = dirty;
    el.dirtyPill.hidden = !dirty;
    if (dirty && el.optAutoTrace.checked) {
      clearTimeout(state.autoTraceTimer);
      state.autoTraceTimer = setTimeout(() => {
        runVectorize();
      }, 420);
    }
  }

  function normalizeHex(val) {
    if (!val) return null;
    const c = val.trim().toLowerCase();
    if (c === "none" || c === "transparent") return null;
    if (c.startsWith("#")) {
      if (c.length === 4) return `#${c[1]}${c[1]}${c[2]}${c[2]}${c[3]}${c[3]}`;
      if (c.length >= 7) return c.slice(0, 7);
    }
    return null;
  }

  // ------------------------------------------------------------------
  // Params Sync
  // ------------------------------------------------------------------
  function updateClusteringUI() {
    const mode = el.optClustering.value;
    el.watershedControls.hidden = mode !== "watershed";
    el.bwControls.hidden = mode !== "bw";
    el.colorControls.hidden = mode === "bw";
  }

  function syncOutputs() {
    el.valBgTolerance.textContent = el.optBgTolerance.value;
    el.valUpscale.textContent = `${currentUpscale}×`;
    el.valDenoise.textContent = el.optDenoise.value;
    el.valSharpen.textContent = el.optSharpen.value;
    el.valContrast.textContent = el.optContrast.value;
    const q = Number(el.optQuantize.value);
    el.valQuantize.textContent = q === 0 ? "Mati" : `${q} warna`;
    el.valWatershedDetail.textContent = el.optWatershedDetail.value;
    el.valBinaryThreshold.textContent = el.optBinaryThreshold.value;
    el.valColorPrecision.textContent = el.optColorPrecision.value;
    el.valLayerDifference.textContent = el.optLayerDifference.value;
    const mc = Number(el.optMaxColors.value);
    el.valMaxColors.textContent = mc === 0 ? "Tak Terbatas" : `${mc} warna`;
    el.valFilterSpeckle.textContent = el.optFilterSpeckle.value;
    el.valCornerThreshold.textContent = `${el.optCornerThreshold.value}°`;
    el.valLengthThreshold.textContent = el.optLengthThreshold.value;
    el.valPathPrecision.textContent = el.optPathPrecision.value;
    el.valOptimize.textContent = el.optOptimize.value;
    updateClusteringUI();
  }

  function setUpscaleUI(val) {
    currentUpscale = Number(val) || 1.25;
    el.segUpscale.querySelectorAll("button").forEach((btn) => {
      const bVal = Number(btn.dataset.upscale);
      btn.classList.toggle("active", Math.abs(bVal - currentUpscale) < 0.05);
    });
    el.valUpscale.textContent = `${currentUpscale}×`;
  }

  function applyPreset(presetKey, shouldHighlight = true) {
    const preset = state.presets[presetKey];
    if (!preset) return;
    state.activePreset = presetKey;
    const p = preset.params;

    if (p.clustering !== undefined) el.optClustering.value = p.clustering;
    if (p.hierarchical !== undefined) el.optHierarchical.value = p.hierarchical;
    if (p.mode !== undefined) el.optMode.value = p.mode;
    if (p.filter_speckle !== undefined) el.optFilterSpeckle.value = p.filter_speckle;
    if (p.color_precision !== undefined) el.optColorPrecision.value = p.color_precision;
    if (p.layer_difference !== undefined) el.optLayerDifference.value = p.layer_difference;
    if (p.corner_threshold !== undefined) el.optCornerThreshold.value = p.corner_threshold;
    if (p.length_threshold !== undefined) el.optLengthThreshold.value = p.length_threshold;
    if (p.path_precision !== undefined) el.optPathPrecision.value = p.path_precision;
    if (p.optimize !== undefined) el.optOptimize.value = p.optimize;
    if (p.max_colors !== undefined) el.optMaxColors.value = p.max_colors;
    if (p.watershed_detail !== undefined) el.optWatershedDetail.value = p.watershed_detail;
    if (p.binary_threshold !== undefined) el.optBinaryThreshold.value = p.binary_threshold;
    if (p.adaptive !== undefined) el.optAdaptive.checked = Boolean(p.adaptive);

    if (p.upscale !== undefined) setUpscaleUI(p.upscale);
    if (p.denoise !== undefined) el.optDenoise.value = p.denoise;
    if (p.sharpen !== undefined) el.optSharpen.value = p.sharpen;
    if (p.contrast !== undefined) el.optContrast.value = p.contrast;
    if (p.quantize_colors !== undefined) el.optQuantize.value = p.quantize_colors;

    syncOutputs();

    if (shouldHighlight) {
      el.presetGrid.querySelectorAll(".preset-card").forEach((card) => {
        card.classList.toggle("active", card.dataset.preset === presetKey);
      });
    }
  }

  function collectParams() {
    return {
      preset: state.activePreset,
      clustering: el.optClustering.value,
      hierarchical: el.optHierarchical.value,
      mode: el.optMode.value,
      filter_speckle: Number(el.optFilterSpeckle.value),
      color_precision: Number(el.optColorPrecision.value),
      layer_difference: Number(el.optLayerDifference.value),
      corner_threshold: Number(el.optCornerThreshold.value),
      length_threshold: Number(el.optLengthThreshold.value),
      path_precision: Number(el.optPathPrecision.value),
      optimize: Number(el.optOptimize.value),
      max_colors: Number(el.optMaxColors.value),
      watershed_detail: Number(el.optWatershedDetail.value),
      binary_threshold: Number(el.optBinaryThreshold.value),
      adaptive: el.optAdaptive.checked,
      upscale: currentUpscale,
      denoise: Number(el.optDenoise.value),
      sharpen: Number(el.optSharpen.value),
      contrast: Number(el.optContrast.value),
      quantize_colors: Number(el.optQuantize.value),
      remove_bg: el.optRemoveBg.checked,
      remove_bg_holes: el.optRemoveBgHoles.checked,
      bg_tolerance: Number(el.optBgTolerance.value),
      strip_edge_halo: el.optStripHalo.checked,
      remove_tiny_paths: el.optRemoveTiny.checked,
    };
  }

  // ------------------------------------------------------------------
  // Viewport Transform, Zoom, Pan & Split Divider
  // ------------------------------------------------------------------
  function applyTransform() {
    const t = `translate(${state.panX}px, ${state.panY}px) scale(${state.zoom})`;
    el.canvasTransform.style.transform = t;
    el.sideRasterTransform.style.transform = t;
    el.sideVectorTransform.style.transform = t;
    el.btnZoomFit.textContent = `${Math.round(state.zoom * 100)}%`;
  }

  function fitToViewport() {
    if (!state.origWidth || !state.origHeight) return;
    const rect = el.viewport.getBoundingClientRect();
    const availW = state.viewMode === "side" ? rect.width * 0.45 : rect.width - 96;
    const availH = rect.height - 140;
    const scale = Math.min(availW / state.origWidth, availH / state.origHeight, 1.5);
    state.fitZoom = Math.max(0.15, scale);
    state.zoom = state.fitZoom;
    state.panX = 0;
    state.panY = 0;

    // Size artboard explicitly so SVG scales identically with raster image
    el.artboard.style.width = `${state.origWidth}px`;
    el.artboard.style.height = `${state.origHeight}px`;
    el.rasterImg.style.width = `${state.origWidth}px`;
    el.rasterImg.style.height = `${state.origHeight}px`;

    el.sideRasterImg.style.width = `${state.origWidth}px`;
    el.sideRasterImg.style.height = `${state.origHeight}px`;
    el.sideSvgHost.style.width = `${state.origWidth}px`;
    el.sideSvgHost.style.height = `${state.origHeight}px`;

    applyTransform();
  }

  function applySplit() {
    const pct = Math.max(0, Math.min(100, state.splitPct));
    state.splitPct = pct;
    el.splitDivider.style.left = `${pct}%`;
    el.splitDivider.setAttribute("aria-valuenow", String(Math.round(pct)));
    if (state.viewMode === "split") {
      el.layerVector.style.clipPath = `inset(0 0 0 ${pct}%)`;
    } else if (state.viewMode === "vector") {
      el.layerVector.style.clipPath = "inset(0 0 0 0)";
    } else if (state.viewMode === "raster") {
      el.layerVector.style.clipPath = "inset(0 0 0 100%)";
    }
  }

  function setViewMode(mode) {
    state.viewMode = mode;
    document.querySelectorAll("[data-view]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.view === mode);
    });
    const isSide = mode === "side";
    el.canvasTransform.hidden = isSide;
    el.sideStage.hidden = !isSide;
    el.splitDivider.hidden = mode !== "split";
    el.badgeRaster.hidden = isSide || mode === "vector";
    el.badgeVector.hidden = isSide || mode === "raster";
    applySplit();
    fitToViewport();
  }

  function setRenderMode(mode) {
    state.renderMode = mode;
    document.querySelectorAll("[data-render]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.render === mode);
    });
    el.viewport.classList.remove("render-wireframe", "render-xray");
    if (mode === "wireframe") el.viewport.classList.add("render-wireframe");
    if (mode === "xray") el.viewport.classList.add("render-xray");
  }

  function setBackdrop(bg) {
    state.backdrop = bg;
    document.querySelectorAll("[data-bg]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.bg === bg);
    });
    el.viewport.classList.remove("bg-checker", "bg-dark", "bg-mid", "bg-light");
    el.viewport.classList.add(`bg-${bg}`);
  }

  // ------------------------------------------------------------------
  // SVG Rendering, Live Recoloring & Palette Inspector
  // ------------------------------------------------------------------
  function tagSvgPaths(host) {
    const svg = host.querySelector("svg");
    if (!svg) return;
    svg.querySelectorAll("path, polygon, polyline, rect, circle, ellipse").forEach((node) => {
      const orig = normalizeHex(node.getAttribute("fill"));
      if (orig) node.dataset.origFill = orig;
    });
  }

  function applyColorEditsToHost(host) {
    const svg = host.querySelector("svg");
    if (!svg) return;
    svg.querySelectorAll("[data-orig-fill]").forEach((node) => {
      const orig = node.dataset.origFill;
      const mapped = state.colorMap.get(orig) || orig;
      node.setAttribute("fill", mapped);
      node.style.display = state.hiddenColors.has(orig) ? "none" : "";
    });
  }

  function getEditedSvgString() {
    if (!state.rawSvg) return "";
    const parser = new DOMParser();
    const doc = parser.parseFromString(state.rawSvg, "image/svg+xml");
    const svg = doc.documentElement;
    if (!svg || svg.nodeName.toLowerCase() !== "svg") return state.rawSvg;

    const nodes = Array.from(
      svg.querySelectorAll("path, polygon, polyline, rect, circle, ellipse")
    );
    nodes.forEach((node) => {
      const orig = normalizeHex(node.getAttribute("fill"));
      if (!orig) return;
      if (state.hiddenColors.has(orig)) {
        node.remove();
        return;
      }
      const mapped = state.colorMap.get(orig);
      if (mapped && mapped !== orig) {
        node.setAttribute("fill", mapped);
      }
    });
    return new XMLSerializer().serializeToString(svg);
  }

  function refreshSvgCodeBox() {
    const edited = getEditedSvgString();
    const previewLimit = 30000;
    if (edited.length > previewLimit) {
      el.svgCodePreview.value =
        edited.slice(0, previewLimit) +
        `\n\n<!-- ... dipotong untuk pratinjau cepat (total ${formatBytes(edited.length)}) — klik Salin atau Unduh untuk kode penuh ... -->`;
    } else {
      el.svgCodePreview.value = edited;
    }
  }

  function mountSvg(svgText, { isInitialTrace = true } = {}) {
    state.rawSvg = svgText;
    state.colorMap.clear();
    state.hiddenColors.clear();
    if (isInitialTrace) {
      state.originalTracedSvg = svgText;
      state.mergeHistory = [];
      el.btnUndoMerge.hidden = true;
      el.mergeResult.hidden = true;
    }
    el.svgHost.innerHTML = svgText;
    el.sideSvgHost.innerHTML = svgText;
    tagSvgPaths(el.svgHost);
    tagSvgPaths(el.sideSvgHost);
    el.btnExportToggle.disabled = false;
    el.optResult.hidden = true;
    refreshSvgCodeBox();
  }

  // Perceptual RGB -> CIE L*a*b* helper for instant client-side merge estimate
  function hexToLab(hex) {
    const clean = (hex || "#000000").replace("#", "");
    const r0 = parseInt(clean.slice(0, 2), 16) / 255;
    const g0 = parseInt(clean.slice(2, 4), 16) / 255;
    const b0 = parseInt(clean.slice(4, 6), 16) / 255;
    const lin = (c) => (c > 0.04045 ? Math.pow((c + 0.055) / 1.055, 2.4) : c / 12.92);
    const r = lin(r0), g = lin(g0), b = lin(b0);
    let x = (r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047;
    let y = (r * 0.2126 + g * 0.7152 + b * 0.0722) / 1.0;
    let z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883;
    const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
    x = f(x); y = f(y); z = f(z);
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  }

  function deltaELabel(val) {
    if (val <= 5) return "Sangat Halus";
    if (val <= 12) return "Seimbang";
    if (val <= 22) return "Ringkas";
    return "Agresif";
  }

  function estimateMergedPaletteCount() {
    const palette = state.palette || [];
    const total = palette.length;
    if (total <= 1) return total;
    if (state.mergeMode === "target") {
      return Math.min(total, Math.max(2, Number(el.optMergeTarget.value)));
    }
    const tol = Number(el.optMergeDelta.value);
    const clusters = palette.map((item) => {
      const hex = (state.colorMap.get(item.hex.toLowerCase()) || item.hex).toLowerCase();
      return { lab: hexToLab(hex), w: item.weight || 1 };
    });
    while (clusters.length > 1) {
      let bestI = -1, bestJ = -1, bestD = Infinity;
      for (let i = 0; i < clusters.length; i++) {
        const a = clusters[i].lab;
        for (let j = i + 1; j < clusters.length; j++) {
          const b = clusters[j].lab;
          const d = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
          if (d < bestD) { bestD = d; bestI = i; bestJ = j; }
        }
      }
      if (bestD > tol) break;
      const ca = clusters[bestI], cb = clusters[bestJ];
      if (cb.w > ca.w) ca.lab = cb.lab;
      ca.w += cb.w;
      clusters.splice(bestJ, 1);
    }
    return clusters.length;
  }

  function updateMergeUI() {
    const delta = Number(el.optMergeDelta.value);
    el.valMergeDelta.textContent = `${delta} · ${deltaELabel(delta)}`;
    el.valMergeTarget.textContent = `${el.optMergeTarget.value} warna`;
    el.mergeDeltaRow.hidden = state.mergeMode !== "delta";
    el.mergeTargetRow.hidden = state.mergeMode !== "target";
    el.segMergeMode.querySelectorAll("button").forEach((b) => {
      b.classList.toggle("active", b.dataset.mergeMode === state.mergeMode);
    });
    el.btnUndoMerge.hidden = state.mergeHistory.length === 0;

    const total = (state.palette || []).length;
    if (total <= 1) {
      el.mergeEstimate.textContent = total === 1 ? "1 warna" : "—";
      el.btnMergeColors.disabled = true;
      return;
    }
    const est = estimateMergedPaletteCount();
    const diff = total - est;
    el.mergeEstimate.textContent = diff > 0 ? `${total} → ~${est}` : `${total} tetap`;
    el.btnMergeColors.disabled = state.isProcessing || diff <= 0;
  }

  async function runMergeColors() {
    if (!state.rawSvg || state.isProcessing) return;
    const edited = getEditedSvgString();
    const tolerance = Number(el.optMergeDelta.value);
    const target_colors = state.mergeMode === "target" ? Number(el.optMergeTarget.value) : 0;
    const keep_dominant = el.optMergeDominant.checked;

    const prevSnapshot = {
      svg: state.rawSvg,
      palette: JSON.parse(JSON.stringify(state.palette)),
      colorMap: new Map(state.colorMap),
      hiddenColors: new Set(state.hiddenColors),
      stats: state.stats ? { ...state.stats } : null,
    };

    el.btnMergeColors.disabled = true;
    el.btnMergeColors.textContent = "Menggabung...";
    try {
      const resp = await fetch("/api/merge-colors", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ svg: edited, tolerance, target_colors, keep_dominant }),
      });
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({ detail: `HTTP ${resp.status}` }));
        throw new Error(err.detail || "Gagal menggabung warna");
      }
      const data = await resp.json();
      if (data.merged_count <= 0) {
        showToast("Tidak ada warna cukup mirip untuk digabung. Naikkan Ambang ΔE.");
        return;
      }

      state.mergeHistory.push(prevSnapshot);
      mountSvg(data.svg, { isInitialTrace: false });
      state.palette = data.palette || [];
      if (state.stats) {
        state.stats = {
          ...state.stats,
          color_count: data.after_colors,
          path_count: data.stats.path_count,
          node_count: data.stats.node_count ?? state.stats.node_count,
          svg_bytes: data.stats.svg_bytes,
        };
        el.statColors.textContent = formatNumber(state.stats.color_count);
        el.statSize.textContent = formatBytes(state.stats.svg_bytes);
      }
      renderPalette();
      el.mergeResult.hidden = false;
      el.mergeResult.textContent = `${data.before_colors} → ${data.after_colors} warna (${data.merged_count} digabung)`;
      showToast(`Palet dirapikan: ${data.before_colors} → ${data.after_colors} warna`);
    } catch (err) {
      showToast(err.message || "Gagal merapikan palet", true);
    } finally {
      el.btnMergeColors.textContent = "Gabung Warna Mirip";
      updateMergeUI();
    }
  }

  function undoMerge() {
    const snap = state.mergeHistory.pop();
    if (!snap) return;
    mountSvg(snap.svg, { isInitialTrace: false });
    state.colorMap = snap.colorMap;
    state.hiddenColors = snap.hiddenColors;
    state.palette = snap.palette;
    state.stats = snap.stats;
    applyColorEditsToHost(el.svgHost);
    applyColorEditsToHost(el.sideSvgHost);
    if (snap.stats) {
      el.statColors.textContent = formatNumber(snap.stats.color_count);
      el.statSize.textContent = formatBytes(snap.stats.svg_bytes);
    }
    el.mergeResult.hidden = true;
    renderPalette();
    updateMergeUI();
    showToast("Penggabungan warna dibatalkan");
  }

  function highlightColorOnCanvas(origHex) {
    const hosts = [el.svgHost, el.sideSvgHost];
    hosts.forEach((host) => {
      if (!origHex) {
        host.classList.remove("isolating");
        host.querySelectorAll("[data-orig-fill]").forEach((n) => {
          delete n.dataset.vcDim;
          delete n.dataset.vcHi;
        });
        return;
      }
      host.classList.add("isolating");
      host.querySelectorAll("[data-orig-fill]").forEach((n) => {
        if (n.dataset.origFill === origHex) {
          n.dataset.vcHi = "1";
          delete n.dataset.vcDim;
        } else {
          n.dataset.vcDim = "1";
          delete n.dataset.vcHi;
        }
      });
    });
  }

  function renderPalette() {
    const palette = state.palette || [];
    el.paletteCountBadge.textContent = String(palette.length);
    if (!palette.length) {
      el.paletteList.innerHTML = `<div class="palette-empty">Tidak ada warna terdeteksi.</div>`;
      updateMergeUI();
      return;
    }

    const maxWeight = Math.max(...palette.map((c) => c.weight), 1);
    const frag = document.createDocumentFragment();

    palette.forEach((item) => {
      const origHex = item.hex.toLowerCase();
      const currentHex = state.colorMap.get(origHex) || origHex;
      const isHidden = state.hiddenColors.has(origHex);

      const row = document.createElement("div");
      row.className = `palette-item${isHidden ? " hidden-layer" : ""}`;
      row.addEventListener("mouseenter", () => highlightColorOnCanvas(origHex));
      row.addEventListener("mouseleave", () => highlightColorOnCanvas(null));

      const colorWrap = document.createElement("div");
      colorWrap.className = "color-input-wrap";
      colorWrap.style.background = currentHex;

      const picker = document.createElement("input");
      picker.type = "color";
      picker.value = currentHex;
      picker.title = `Ubah warna ${origHex.toUpperCase()}`;
      picker.addEventListener("input", (e) => {
        const nextHex = e.target.value.toLowerCase();
        state.colorMap.set(origHex, nextHex);
        colorWrap.style.background = nextHex;
        hexSpan.textContent = nextHex.toUpperCase();
        applyColorEditsToHost(el.svgHost);
        applyColorEditsToHost(el.sideSvgHost);
      });
      picker.addEventListener("change", () => {
        refreshSvgCodeBox();
        updateMergeUI();
      });
      colorWrap.appendChild(picker);

      const info = document.createElement("div");
      info.className = "palette-info";
      const top = document.createElement("div");
      top.className = "palette-top";
      const hexSpan = document.createElement("span");
      hexSpan.className = "palette-hex";
      hexSpan.textContent = currentHex.toUpperCase();
      const meta = document.createElement("span");
      meta.className = "palette-meta";
      meta.textContent = `${item.count} path · ${item.weight}%`;
      top.append(hexSpan, meta);

      const bar = document.createElement("div");
      bar.className = "palette-bar";
      const fill = document.createElement("div");
      fill.className = "palette-bar-fill";
      fill.style.width = `${Math.max(3, (item.weight / maxWeight) * 100)}%`;
      fill.style.background = currentHex;
      bar.appendChild(fill);
      info.append(top, bar);

      const eyeBtn = document.createElement("button");
      eyeBtn.type = "button";
      eyeBtn.className = "eye-btn";
      eyeBtn.title = isHidden ? "Tampilkan warna ini" : "Sembunyikan warna ini";
      eyeBtn.innerHTML = isHidden
        ? `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M3 3l14 14M8.5 8.6A2 2 0 0011.4 11.5M5.3 5.5C3.5 6.8 2.2 8.7 2 10c1 3.4 4.2 5.5 8 5.5 1.5 0 2.9-.3 4.2-.9M17.2 12.2c.4-.7.7-1.4.8-2.2-1-3.4-4.2-5.5-8-5.5-.8 0-1.6.1-2.3.3" stroke-linecap="round"/></svg>`
        : `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M2 10s3-5.5 8-5.5 8 5.5 8 5.5-3 5.5-8 5.5S2 10 2 10z"/><circle cx="10" cy="10" r="2.2"/></svg>`;
      eyeBtn.addEventListener("click", () => {
        if (state.hiddenColors.has(origHex)) {
          state.hiddenColors.delete(origHex);
        } else {
          state.hiddenColors.add(origHex);
        }
        applyColorEditsToHost(el.svgHost);
        applyColorEditsToHost(el.sideSvgHost);
        refreshSvgCodeBox();
        renderPalette();
      });

      row.append(colorWrap, info, eyeBtn);
      frag.appendChild(row);
    });

    el.paletteList.innerHTML = "";
    el.paletteList.appendChild(frag);
    updateMergeUI();
  }

  function updateStats(stats) {
    state.stats = stats;
    el.statPaths.textContent = formatNumber(stats.path_count);
    el.statNodes.textContent = formatNumber(stats.node_count);
    el.statColors.textContent = formatNumber(stats.color_count);
    el.statSize.textContent = formatBytes(stats.svg_bytes);
    el.statTime.textContent = `${(stats.total_ms / 1000).toFixed(2)}s`;

    el.activeDimensions.textContent = `${stats.orig_width} × ${stats.orig_height}`;
    state.origWidth = stats.orig_width;
    state.origHeight = stats.orig_height;

    if (stats.detected_bg) {
      el.detectedBgRow.hidden = false;
      el.detectedBgSwatch.style.background = stats.detected_bg;
      el.detectedBgHex.textContent = stats.detected_bg.toUpperCase();
    } else {
      el.detectedBgRow.hidden = true;
    }

    state.palette = stats.palette || [];
    state.originalTracedPalette = JSON.parse(JSON.stringify(state.palette));
    renderPalette();
  }

  // ------------------------------------------------------------------
  // Vectorization API Calls
  // ------------------------------------------------------------------
  function setProcessing(busy, title = "Memproses Vektor Detail...", sub = "Pra-pemrosesan gambar & kurva Bezier VTracer") {
    state.isProcessing = busy;
    el.processingOverlay.hidden = !busy;
    el.processingTitle.textContent = title;
    el.processingSub.textContent = sub;
    el.btnTrace.disabled = busy;
    el.btnTraceLabel.textContent = busy ? "Memproses..." : "Terapkan & Vectorize";
    el.fileStatusDot.classList.toggle("busy", busy);
  }

  async function runVectorize({ fitAfter = false } = {}) {
    if (state.isProcessing) return;
    if (state.sourceType === "upload" && !state.uploadedFile) return;

    const params = collectParams();
    const form = new FormData();
    form.append("params", JSON.stringify(params));

    const url =
      state.sourceType === "upload"
        ? "/api/vectorize"
        : `/api/vectorize-sample/${encodeURIComponent(state.activeSampleId)}`;

    if (state.sourceType === "upload") {
      form.append("file", state.uploadedFile);
    }

    el.emptyState.hidden = true;
    setProcessing(
      true,
      `Memproses (${state.presets[state.activePreset]?.label || "Custom"})...`,
      params.remove_bg
        ? "Hapus background LAB, denoise, & tracing kurva Bezier..."
        : `Upscale ${params.upscale}× & tracing ${params.clustering}...`
    );

    try {
      const resp = await fetch(url, { method: "POST", body: form });
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({ detail: `HTTP ${resp.status}` }));
        throw new Error(err.detail || "Gagal memproses gambar");
      }
      const data = await resp.json();
      mountSvg(data.svg);
      updateStats(data.stats);
      markDirty(false);
      if (fitAfter) {
        fitToViewport();
      }
      applySplit();
    } catch (err) {
      showToast(err.message || "Terjadi kesalahan saat vectorize", true);
    } finally {
      setProcessing(false);
    }
  }

  function setRasterSource(srcUrl, filename) {
    state.activeFilename = filename;
    el.activeFilename.textContent = filename;
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        state.origWidth = img.naturalWidth;
        state.origHeight = img.naturalHeight;
        el.rasterImg.src = srcUrl;
        el.sideRasterImg.src = srcUrl;
        el.activeDimensions.textContent = `${img.naturalWidth} × ${img.naturalHeight}`;
        fitToViewport();
        resolve();
      };
      img.onerror = () => resolve();
      img.src = srcUrl;
    });
  }

  function clearVectorOutput() {
    state.rawSvg = "";
    state.originalTracedSvg = "";
    state.originalTracedPalette = [];
    state.mergeHistory = [];
    state.colorMap.clear();
    state.hiddenColors.clear();
    state.palette = [];
    el.svgHost.innerHTML = "";
    el.sideSvgHost.innerHTML = "";
    el.svgCodePreview.value = "";
    el.btnExportToggle.disabled = true;
    el.detectedBgRow.hidden = true;
    el.optResult.hidden = true;
    el.mergeResult.hidden = true;
    el.btnUndoMerge.hidden = true;
    el.statPaths.textContent = "—";
    el.statNodes.textContent = "—";
    el.statColors.textContent = "—";
    el.statSize.textContent = "—";
    el.statTime.textContent = "—";
    el.paletteCountBadge.textContent = "0";
    renderPalette();
  }

  async function loadSample(sampleId, autoPreset = true) {
    const sample = state.samples.find((s) => s.id === sampleId);
    if (!sample) return;
    state.sourceType = "sample";
    state.activeSampleId = sampleId;
    state.uploadedFile = null;

    if (autoPreset && sample.recommended_preset) {
      applyPreset(sample.recommended_preset);
    }

    el.sampleList.querySelectorAll(".sample-card").forEach((c) => {
      c.classList.toggle("active", c.dataset.sampleId === sampleId);
    });
    clearVectorOutput();

    await setRasterSource(sample.url, sample.filename);
    await runVectorize({ fitAfter: true });
  }

  async function loadUploadedFile(file) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      showToast("Format tidak didukung. Pilih file PNG, JPG, WEBP, atau BMP.", true);
      return;
    }
    if (state.rasterObjectUrl) {
      URL.revokeObjectURL(state.rasterObjectUrl);
    }
    state.rasterObjectUrl = URL.createObjectURL(file);
    state.sourceType = "upload";
    state.uploadedFile = file;

    el.sampleList.querySelectorAll(".sample-card").forEach((c) => c.classList.remove("active"));
    clearVectorOutput();
    await setRasterSource(state.rasterObjectUrl, file.name);
    await runVectorize({ fitAfter: true });
    showToast(`Berhasil mem-vectorize ${file.name}`);
  }

  // ------------------------------------------------------------------
  // Export Functions
  // ------------------------------------------------------------------
  function getExportStem() {
    return (state.activeFilename || "vektorcraft-logo").replace(/\.[^.]+$/, "") + "-vektor";
  }

  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function exportOptimizedSvg(download = true) {
    const svg = getEditedSvgString();
    if (!svg) return null;
    const precision = Number(el.optSvgPrecision.value);
    const resp = await fetch("/api/optimize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ svg, precision }),
    });
    if (!resp.ok) throw new Error("Optimasi SVG gagal");
    const data = await resp.json();
    el.optResult.hidden = false;
    el.optResult.textContent = `Tersimpan ${data.saved_pct}% · ${formatBytes(data.original_bytes)} → ${formatBytes(data.optimized_bytes)}`;
    if (download) {
      const blob = new Blob([data.svg], { type: "image/svg+xml;charset=utf-8" });
      triggerDownload(blob, `${getExportStem()}-opt.svg`);
      showToast(`SVG teroptimasi diunduh (hemat ${data.saved_pct}%)`);
    }
    return data.svg;
  }

  async function exportGroupedSvg() {
    const svg = getEditedSvgString();
    if (!svg) return;
    const resp = await fetch("/api/group-by-color", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ svg }),
    });
    if (!resp.ok) throw new Error("Gagal mengelompokkan SVG per warna");
    const data = await resp.json();
    const blob = new Blob([data.svg], { type: "image/svg+xml;charset=utf-8" });
    triggerDownload(blob, `${getExportStem()}-grouped.svg`);
    const sizeNote = data.saved_pct > 0 ? ` · hemat ${data.saved_pct}%` : "";
    showToast(`SVG Grouped diunduh (${data.color_count} warna · ${data.group_count} grup${sizeNote})`);
  }

  async function exportPngFromSvg(targetSize) {
    const svgStr = getEditedSvgString();
    if (!svgStr) return;
    const aspect = (state.origWidth || 1) / (state.origHeight || 1);
    let outW = targetSize;
    let outH = targetSize;
    if (aspect > 1) {
      outH = Math.round(targetSize / aspect);
    } else {
      outW = Math.round(targetSize * aspect);
    }

    const blob = new Blob([svgStr], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    try {
      const img = await new Promise((resolve, reject) => {
        const i = new Image();
        i.onload = () => resolve(i);
        i.onerror = reject;
        i.src = url;
      });
      const canvas = document.createElement("canvas");
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, outW, outH);
      const pngBlob = await new Promise((res) => canvas.toBlob(res, "image/png"));
      if (pngBlob) {
        triggerDownload(pngBlob, `${getExportStem()}-${targetSize}px.png`);
        showToast(`PNG ${outW}×${outH}px berhasil diunduh`);
      }
    } catch {
      showToast("Gagal merender PNG dari SVG", true);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  // ------------------------------------------------------------------
  // Event Binding
  // ------------------------------------------------------------------
  function bindEvents() {
    // Upload
    el.btnUpload.addEventListener("click", () => el.fileInput.click());
    el.btnEmptyUpload.addEventListener("click", () => el.fileInput.click());
    el.fileInput.addEventListener("change", (e) => {
      if (e.target.files?.[0]) loadUploadedFile(e.target.files[0]);
      e.target.value = "";
    });

    // Global Drag & Drop
    let dragCounter = 0;
    window.addEventListener("dragenter", (e) => {
      e.preventDefault();
      dragCounter++;
      el.dropOverlay.hidden = false;
    });
    window.addEventListener("dragleave", (e) => {
      e.preventDefault();
      dragCounter = Math.max(0, dragCounter - 1);
      if (dragCounter === 0) el.dropOverlay.hidden = true;
    });
    window.addEventListener("dragover", (e) => e.preventDefault());
    window.addEventListener("drop", (e) => {
      e.preventDefault();
      dragCounter = 0;
      el.dropOverlay.hidden = true;
      const file = e.dataTransfer?.files?.[0];
      if (file) loadUploadedFile(file);
    });

    // Export dropdown
    el.btnExportToggle.addEventListener("click", (e) => {
      e.stopPropagation();
      el.exportMenu.hidden = !el.exportMenu.hidden;
    });
    document.addEventListener("click", () => {
      el.exportMenu.hidden = true;
    });
    el.exportMenu.addEventListener("click", (e) => e.stopPropagation());

    el.exportSvg.addEventListener("click", () => {
      const svg = getEditedSvgString();
      if (!svg) return;
      triggerDownload(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }), `${getExportStem()}.svg`);
      el.exportMenu.hidden = true;
      showToast("SVG berhasil diunduh");
    });

    el.exportSvgOpt.addEventListener("click", async () => {
      el.exportMenu.hidden = true;
      try {
        await exportOptimizedSvg(true);
      } catch (err) {
        showToast(err.message, true);
      }
    });

    el.exportCopy.addEventListener("click", async () => {
      el.exportMenu.hidden = true;
      const svg = getEditedSvgString();
      if (!svg) return;
      try {
        await navigator.clipboard.writeText(svg);
        showToast("Kode SVG disalin ke clipboard");
      } catch {
        showToast("Gagal menyalin ke clipboard", true);
      }
    });

    el.exportPng2k.addEventListener("click", () => {
      el.exportMenu.hidden = true;
      exportPngFromSvg(2048);
    });
    el.exportPng4k.addEventListener("click", () => {
      el.exportMenu.hidden = true;
      exportPngFromSvg(4096);
    });

    // Tabs
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const tab = btn.dataset.tab;
        document.querySelectorAll(".tab-btn").forEach((b) => {
          const active = b.dataset.tab === tab;
          b.classList.toggle("active", active);
          b.setAttribute("aria-selected", String(active));
        });
        document.querySelectorAll(".tab-panel").forEach((panel) => {
          panel.classList.toggle("active", panel.id === `panel-${tab}`);
        });
      });
    });

    // View & render & backdrop controls
    document.querySelectorAll("[data-view]").forEach((btn) => {
      btn.addEventListener("click", () => setViewMode(btn.dataset.view));
    });
    document.querySelectorAll("[data-render]").forEach((btn) => {
      btn.addEventListener("click", () => setRenderMode(btn.dataset.render));
    });
    document.querySelectorAll("[data-bg]").forEach((btn) => {
      btn.addEventListener("click", () => setBackdrop(btn.dataset.bg));
    });

    // Zoom controls
    el.btnZoomIn.addEventListener("click", () => {
      state.zoom = Math.min(12, state.zoom * 1.25);
      applyTransform();
    });
    el.btnZoomOut.addEventListener("click", () => {
      state.zoom = Math.max(0.15, state.zoom / 1.25);
      applyTransform();
    });
    el.btnZoomFit.addEventListener("click", fitToViewport);
    el.btnFit.addEventListener("click", fitToViewport);

    // Wheel zoom centered at pointer
    el.viewport.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
        const nextZoom = Math.max(0.15, Math.min(12, state.zoom * factor));
        const ratio = nextZoom / state.zoom;
        const rect = el.viewport.getBoundingClientRect();
        const cx = e.clientX - (rect.left + rect.width / 2);
        const cy = e.clientY - (rect.top + rect.height / 2);
        if (state.viewMode !== "side") {
          state.panX = cx - (cx - state.panX) * ratio;
          state.panY = cy - (cy - state.panY) * ratio;
        }
        state.zoom = nextZoom;
        applyTransform();
      },
      { passive: false }
    );

    // Pan canvas
    let panning = false;
    let panStartX = 0;
    let panStartY = 0;
    let startPanX = 0;
    let startPanY = 0;

    el.viewport.addEventListener("pointerdown", (e) => {
      if (e.target.closest(".split-divider")) return;
      if (e.button !== 0 && e.button !== 1) return;
      panning = true;
      el.viewport.classList.add("panning");
      panStartX = e.clientX;
      panStartY = e.clientY;
      startPanX = state.panX;
      startPanY = state.panY;
      el.viewport.setPointerCapture(e.pointerId);
    });

    el.viewport.addEventListener("pointermove", (e) => {
      if (!panning) return;
      state.panX = startPanX + (e.clientX - panStartX);
      state.panY = startPanY + (e.clientY - panStartY);
      applyTransform();
    });

    const endPan = () => {
      panning = false;
      el.viewport.classList.remove("panning");
    };
    el.viewport.addEventListener("pointerup", endPan);
    el.viewport.addEventListener("pointercancel", endPan);

    // Split divider drag
    let draggingSplit = false;
    const updateSplitFromClientX = (clientX) => {
      const rect = el.artboard.getBoundingClientRect();
      if (!rect.width) return;
      state.splitPct = ((clientX - rect.left) / rect.width) * 100;
      applySplit();
    };

    el.splitDivider.addEventListener("pointerdown", (e) => {
      e.stopPropagation();
      draggingSplit = true;
      el.splitDivider.setPointerCapture(e.pointerId);
    });
    el.splitDivider.addEventListener("pointermove", (e) => {
      if (!draggingSplit) return;
      e.stopPropagation();
      updateSplitFromClientX(e.clientX);
    });
    const endSplit = () => {
      draggingSplit = false;
    };
    el.splitDivider.addEventListener("pointerup", endSplit);
    el.splitDivider.addEventListener("pointercancel", endSplit);

    el.splitDivider.addEventListener("keydown", (e) => {
      if (e.key === "ArrowLeft") {
        state.splitPct -= 2;
        applySplit();
      } else if (e.key === "ArrowRight") {
        state.splitPct += 2;
        applySplit();
      }
    });

    // Upscale buttons
    el.segUpscale.querySelectorAll("button").forEach((btn) => {
      btn.addEventListener("click", () => {
        setUpscaleUI(btn.dataset.upscale);
        markDirty(true);
      });
    });

    // Parameter inputs -> live labels + dirty marker
    const paramInputs = [
      el.optRemoveBg,
      el.optBgTolerance,
      el.optRemoveBgHoles,
      el.optStripHalo,
      el.optDenoise,
      el.optSharpen,
      el.optContrast,
      el.optQuantize,
      el.optClustering,
      el.optHierarchical,
      el.optMode,
      el.optWatershedDetail,
      el.optAdaptive,
      el.optBinaryThreshold,
      el.optColorPrecision,
      el.optLayerDifference,
      el.optMaxColors,
      el.optFilterSpeckle,
      el.optCornerThreshold,
      el.optLengthThreshold,
      el.optPathPrecision,
      el.optOptimize,
      el.optRemoveTiny,
    ];
    paramInputs.forEach((inp) => {
      inp.addEventListener("input", () => {
        syncOutputs();
        markDirty(true);
      });
      inp.addEventListener("change", () => {
        syncOutputs();
        markDirty(true);
      });
    });

    // Trace button
    el.btnTrace.addEventListener("click", () => runVectorize());

    // Auto-Merge Palette Controls
    el.segMergeMode.querySelectorAll("button").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.mergeMode = btn.dataset.mergeMode;
        updateMergeUI();
      });
    });
    el.optMergeDelta.addEventListener("input", updateMergeUI);
    el.optMergeTarget.addEventListener("input", updateMergeUI);
    el.btnMergeColors.addEventListener("click", runMergeColors);
    el.btnUndoMerge.addEventListener("click", undoMerge);

    // Reset Palette (restores original traced SVG if colors were merged)
    el.btnResetPalette.addEventListener("click", () => {
      if (state.originalTracedSvg && state.originalTracedSvg !== state.rawSvg) {
        mountSvg(state.originalTracedSvg, { isInitialTrace: true });
        state.palette = JSON.parse(JSON.stringify(state.originalTracedPalette || []));
        if (state.stats) {
          state.stats = {
            ...state.stats,
            color_count: state.palette.length,
            svg_bytes: new Blob([state.rawSvg]).size,
          };
          el.statColors.textContent = formatNumber(state.stats.color_count);
          el.statSize.textContent = formatBytes(state.stats.svg_bytes);
        }
      } else {
        state.colorMap.clear();
        state.hiddenColors.clear();
        applyColorEditsToHost(el.svgHost);
        applyColorEditsToHost(el.sideSvgHost);
        refreshSvgCodeBox();
      }
      renderPalette();
      showToast("Palet warna dikembalikan ke asli");
    });

    // Optimize & copy SVG code
    el.btnOptimizeSvg.addEventListener("click", async () => {
      try {
        const optimized = await exportOptimizedSvg(false);
        if (optimized) {
          el.svgCodePreview.value =
            optimized.length > 30000
              ? optimized.slice(0, 30000) + `\n\n<!-- ... dipotong (${formatBytes(optimized.length)}) ... -->`
              : optimized;
          showToast("SVG berhasil dioptimasi!");
        }
      } catch (err) {
        showToast(err.message, true);
      }
    });

    el.btnCopyCode.addEventListener("click", async () => {
      const svg = getEditedSvgString();
      if (!svg) return;
      try {
        await navigator.clipboard.writeText(svg);
        showToast("Kode SVG disalin ke clipboard");
      } catch {
        showToast("Gagal menyalin kode", true);
      }
    });

    // Keyboard shortcuts
    window.addEventListener("keydown", (e) => {
      if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA" || e.target.tagName === "SELECT") return;
      if (e.key === "1") setViewMode("split");
      else if (e.key === "2") setViewMode("side");
      else if (e.key === "3") setViewMode("vector");
      else if (e.key === "4") setViewMode("raster");
      else if (e.key.toLowerCase() === "f") fitToViewport();
      else if ((e.metaKey || e.ctrlKey) && e.key === "Enter") runVectorize();
    });

    window.addEventListener("resize", () => {
      if (state.origWidth && state.origHeight) fitToViewport();
    });
  }

  // ------------------------------------------------------------------
  // Bootstrap
  // ------------------------------------------------------------------
  function renderPresetCards() {
    el.presetGrid.innerHTML = "";
    Object.entries(state.presets).forEach(([key, preset]) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `preset-card${key === state.activePreset ? " active" : ""}`;
      btn.dataset.preset = key;
      btn.title = preset.desc;
      btn.innerHTML = `<span class="preset-title">${preset.label}</span><span class="preset-desc">${preset.desc}</span>`;
      btn.addEventListener("click", () => {
        applyPreset(key);
        markDirty(true);
        if (!el.optAutoTrace.checked) {
          runVectorize();
        }
      });
      el.presetGrid.appendChild(btn);
    });
  }

  function renderSampleCards() {
    el.sampleList.innerHTML = "";
    state.samples.forEach((s) => {
      const card = document.createElement("button");
      card.type = "button";
      card.className = `sample-card${s.id === state.activeSampleId ? " active" : ""}`;
      card.dataset.sampleId = s.id;
      card.innerHTML = `
        <img class="sample-thumb" src="${s.url}" alt="${s.name}" />
        <div class="sample-meta">
          <div class="sample-cat">${s.category}</div>
          <div class="sample-name">${s.name}</div>
          <div class="sample-desc">${s.desc}</div>
        </div>
      `;
      card.addEventListener("click", () => loadSample(s.id, true));
      el.sampleList.appendChild(card);
    });
  }

  async function init() {
    bindEvents();
    syncOutputs();
    applySplit();

    try {
      const [presetsResp, samplesResp] = await Promise.all([
        fetch("/api/presets"),
        fetch("/api/samples"),
      ]);
      const presetsData = await presetsResp.json();
      const samplesData = await samplesResp.json();

      state.presets = presetsData.presets || {};
      state.samples = samplesData.samples || [];

      renderPresetCards();
      renderSampleCards();
      applyPreset("esport_ultra");

      if (state.samples.length > 0) {
        await loadSample(state.samples[0].id, true);
      } else {
        el.emptyState.hidden = false;
      }
    } catch (err) {
      showToast("Gagal terhubung ke server backend VektorCraft", true);
      el.emptyState.hidden = false;
    }
  }

  init();
})();
