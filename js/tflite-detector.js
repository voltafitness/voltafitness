window.VoltaTFLiteDetector = (function () {
  'use strict';

  var BASE = (function () {
    try { return new URL('.', document.baseURI || location.href).href; }
    catch (e) { return './'; }
  })();
  var MODEL_PATH = BASE + 'vendor/models/efficientdet/efficientdet_lite0.tflite';
  var LABELMAP_PATH = BASE + 'vendor/models/efficientdet/labelmap.txt';
  var TFJS_TFLITE_CDN = 'https://cdn.jsdelivr.net/npm/@tensorflow/tfjs-tflite@0.0.1-alpha.10/dist/tf-tflite.min.js';

  var state = {
    probed: false,
    available: false,
    loading: null,
    tflite: null,
    model: null,
    labels: null,
    inputShape: null,
    inputIdx: -1,
    outputBoxesIdx: -1,
    outputClassesIdx: -1,
    outputScoresIdx: -1,
    outputNumDetectionsIdx: -1,
  };

  var COCO_FOOD_CLASSES = {
    'banana': 1, 'apple': 1, 'sandwich': 1, 'orange': 1, 'broccoli': 1,
    'carrot': 1, 'hot dog': 1, 'pizza': 1, 'donut': 1, 'cake': 1
  };
  var COCO_DINING_CLASSES = {
    'bowl': 1, 'cup': 1, 'wine glass': 1, 'fork': 1, 'knife': 1, 'spoon': 1,
    'plate': 1, 'dining table': 1
  };

  async function fetchOk(url) {
    try {
      var r = await fetch(url, { method: 'HEAD' });
      return r.ok;
    } catch (e) { return false; }
  }

  async function probe() {
    if (state.probed) return state.available;
    state.probed = true;
    var hasModel = await fetchOk(MODEL_PATH);
    var hasLabels = await fetchOk(LABELMAP_PATH);
    if (hasModel && hasLabels) {
      state.available = true;
      return true;
    }
    state.available = false;
    return false;
  }

  async function loadRuntime() {
    if (state.tflite) return state.tflite;
    try {
      await import(TFJS_TFLITE_CDN);
      state.tflite = window.tflite;
      return state.tflite;
    } catch (e) {
      throw new Error('Could not load tfjs-tflite runtime: ' + e.message);
    }
  }

  async function loadLabelmap() {
    if (state.labels) return state.labels;
    try {
      var r = await fetch(LABELMAP_PATH);
      var text = await r.text();
      state.labels = text.split('\n').map(function (s) { return s.trim(); }).filter(Boolean);
      return state.labels;
    } catch (e) {
      throw new Error('Could not load labelmap: ' + e.message);
    }
  }

  async function load() {
    if (state.model) return true;
    if (state.loading) return state.loading;
    state.loading = (async function () {
      try {
        if (!(await probe())) return false;
        var tflite = await loadRuntime();
        await loadLabelmap();
        var model = await tflite.loadTFLiteModel(MODEL_PATH);
        state.model = model;
        var ins = model.inputs || [];
        for (var i = 0; i < ins.length; i++) {
          if (ins[i] && ins[i].shape) {
            state.inputShape = ins[i].shape;
            state.inputIdx = i;
            break;
          }
        }
        var outs = model.outputs || [];
        state.outputBoxesIdx = 0;
        state.outputClassesIdx = 1;
        state.outputScoresIdx = 2;
        state.outputNumDetectionsIdx = 3;
        try { console.log('[TFLiteDetector] EfficientDet-Lite0 ready · input=' + JSON.stringify(state.inputShape)); } catch (e) {}
        return true;
      } catch (e) {
        try { console.warn('[TFLiteDetector] load failed:', e && e.message); } catch (e2) {}
        state.available = false;
        return false;
      } finally {
        state.loading = null;
      }
    })();
    return state.loading;
  }

  function preprocessImage(imgEl, targetW, targetH) {
    var c = document.createElement('canvas');
    c.width = targetW; c.height = targetH;
    var ctx = c.getContext('2d');
    ctx.drawImage(imgEl, 0, 0, targetW, targetH);
    var imgData = ctx.getImageData(0, 0, targetW, targetH);
    return new Uint8Array(imgData.data.buffer);
  }

  async function detect(imgEl) {
    if (!(await load()) || !state.model) return [];
    try {
      var shape = state.inputShape || [1, 320, 320, 3];
      var h = shape[1] || 320, w = shape[2] || 320;
      var input = preprocessImage(imgEl, w, h);
      state.model.setTensor(state.inputIdx, { data: input, shape: shape, dtype: 'uint8' });
      var outputs = state.model.predict();
      var boxesArr = outputs[state.outputBoxesIdx] || [];
      var classesArr = outputs[state.outputClassesIdx] || [];
      var scoresArr = outputs[state.outputScoresIdx] || [];
      var numDArr = outputs[state.outputNumDetectionsIdx] || [0];
      var numD = Math.floor(numDArr[0] || 0);
      var labels = state.labels || [];
      var detections = [];
      for (var j = 0; j < Math.min(numD, 25); j++) {
        var score = scoresArr[j] || 0;
        if (score < 0.30) continue;
        var clsId = Math.floor(classesArr[j] || 0);
        var clsName = labels[clsId] || ('unknown_' + clsId);
        var box = boxesArr[j] || [0, 0, 0, 0];
        detections.push({
          class: clsName,
          classId: clsId,
          score: score,
          box: { ymin: box[0], xmin: box[1], ymax: box[2], xmax: box[3] }
        });
      }
      return detections;
    } catch (e) {
      try { console.warn('[TFLiteDetector] detect failed:', e && e.message); } catch (e2) {}
      return [];
    }
  }

  function findBestFoodRegion(detections) {
    var foodDets = detections.filter(function (d) { return COCO_FOOD_CLASSES[d.class]; });
    if (foodDets.length === 0) {
      foodDets = detections.filter(function (d) { return COCO_DINING_CLASSES[d.class]; });
    }
    if (foodDets.length === 0) return null;
    foodDets.sort(function (a, b) { return b.score - a.score; });
    var best = foodDets[0];
    return {
      class: best.class,
      score: best.score,
      box: best.box,
      isDirectFood: !!COCO_FOOD_CLASSES[best.class]
    };
  }

  function cropToRegion(imgEl, region, padding) {
    if (!region || !region.box) return null;
    padding = padding || 0.05;
    var natW = imgEl.naturalWidth || imgEl.width || 1;
    var natH = imgEl.naturalHeight || imgEl.height || 1;
    var b = region.box;
    var xMin = Math.max(0, (b.xmin - padding) * natW);
    var xMax = Math.min(natW, (b.xmax + padding) * natW);
    var yMin = Math.max(0, (b.ymin - padding) * natH);
    var yMax = Math.min(natH, (b.ymax + padding) * natH);
    var w = xMax - xMin, h = yMax - yMin;
    if (w < 30 || h < 30) return null;
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    c.getContext('2d').drawImage(imgEl, xMin, yMin, w, h, 0, 0, w, h);
    return c;
  }

  return {
    available: function () { return probe().then(function () { return state.available; }); },
    ready: load,
    status: function () {
      return {
        probed: state.probed, available: state.available,
        model: 'efficientdet_lite0', inputShape: state.inputShape
      };
    },
    detect: detect,
    findBestFoodRegion: findBestFoodRegion,
    cropToRegion: cropToRegion,
    COCO_FOOD_CLASSES: Object.keys(COCO_FOOD_CLASSES),
    COCO_DINING_CLASSES: Object.keys(COCO_DINING_CLASSES)
  };
})();
