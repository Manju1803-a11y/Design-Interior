import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  Sun, Moon, Eye, EyeOff, Maximize2, Minimize2, Compass, Camera, RotateCcw, ZoomIn, ZoomOut, Move, Layers, Upload,
  Play, Pause, Square, Video, Sparkles, SplitSquareHorizontal
} from 'lucide-react';

const DEG2RAD = Math.PI / 180;

function drawProceduralPattern(ctx, hex, textureType, size = 512) {
  ctx.fillStyle = hex;
  ctx.fillRect(0, 0, size, size);

  if (textureType === 'wood') {
    for (let i = 0; i < 96; i++) {
      const y = (i / 96) * size;
      ctx.strokeStyle = i % 3 === 0 ? 'rgba(30,18,8,0.22)' : 'rgba(255,245,230,0.1)';
      ctx.lineWidth = 1.5 + (i % 3);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(size * 0.33, y + Math.sin(i * 0.7) * 9, size * 0.66, y - Math.cos(i * 0.7) * 9, size, y);
      ctx.stroke();
    }
    // Distinct directional grain planks so 0/45/90/180/270 rotation is clearly visible
    ctx.strokeStyle = 'rgba(20,12,6,0.28)';
    ctx.lineWidth = 2;
    for (let p = 64; p < size; p += 64) {
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
      ctx.stroke();
    }
  } else if (textureType === 'marble') {
    ctx.strokeStyle = 'rgba(115, 105, 92, 0.34)';
    ctx.lineWidth = 2.6;
    for (let v = 0; v < 14; v++) {
      ctx.beginPath();
      let x = (v * 43) % size;
      let y = 0;
      ctx.moveTo(x, y);
      for (let s = 0; s < 8; s++) {
        x += Math.sin(v * 3 + s) * 32;
        y += size / 8;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  } else if (textureType === 'quartz') {
    for (let d = 0; d < 700; d++) {
      ctx.fillStyle = d % 2 === 0 ? 'rgba(255,255,255,0.24)' : 'rgba(60,55,50,0.14)';
      ctx.fillRect((d * 73) % size, (d * 137) % size, 3, 3);
    }
  } else if (textureType === 'tile') {
    ctx.strokeStyle = 'rgba(0,0,0,0.22)';
    ctx.lineWidth = 3;
    for (let g = 0; g <= size; g += 128) {
      ctx.beginPath(); ctx.moveTo(0, g); ctx.lineTo(size, g); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(g, 0); ctx.lineTo(g, size); ctx.stroke();
    }
    // Subtle directional bevel highlight inside each tile
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    for (let gx = 0; gx < size; gx += 128) {
      for (let gy = 0; gy < size; gy += 128) {
        ctx.fillRect(gx + 4, gy + 4, 120, 12);
      }
    }
  } else if (textureType === 'fabric') {
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 1.2;
    for (let p = 0; p < size; p += 8) {
      ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, size); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(size, p); ctx.stroke();
    }
  } else if (textureType === 'metal') {
    for (let m = 0; m < 180; m++) {
      ctx.strokeStyle = m % 2 === 0 ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.15)';
      ctx.beginPath(); ctx.moveTo(0, m * 3); ctx.lineTo(size, m * 3); ctx.stroke();
    }
  } else if (textureType === 'glass') {
    const grad = ctx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, 'rgba(255,255,255,0.28)');
    grad.addColorStop(0.5, 'rgba(255,255,255,0.04)');
    grad.addColorStop(1, 'rgba(255,255,255,0.22)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  } else {
    for (let n = 0; n < 480; n++) {
      ctx.fillStyle = 'rgba(0,0,0,0.04)';
      ctx.fillRect((n * 97) % size, (n * 53) % size, 2.5, 2.5);
    }
  }
}

function buildNormalCanvasFromHeight(heightCanvas) {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const hCtx = heightCanvas.getContext('2d');
  const src = hCtx.getImageData(0, 0, w, h).data;

  const normalCanvas = document.createElement('canvas');
  normalCanvas.width = w;
  normalCanvas.height = h;
  const nCtx = normalCanvas.getContext('2d');
  const dst = nCtx.createImageData(w, h);

  const luma = (x, y) => {
    const cx = (x + w) % w;
    const cy = (y + h) % h;
    const idx = (cy * w + cx) * 4;
    return (src[idx] * 0.299 + src[idx + 1] * 0.587 + src[idx + 2] * 0.114) / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (luma(x + 1, y) - luma(x - 1, y)) * 2.4;
      const dy = (luma(x, y + 1) - luma(x, y - 1)) * 2.4;
      const dz = 1.0;
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);
      const idx = (y * w + x) * 4;
      dst.data[idx] = Math.round(((-dx * invLen) * 0.5 + 0.5) * 255);
      dst.data[idx + 1] = Math.round(((-dy * invLen) * 0.5 + 0.5) * 255);
      dst.data[idx + 2] = Math.round(((dz * invLen) * 0.5 + 0.5) * 255);
      dst.data[idx + 3] = 255;
    }
  }
  nCtx.putImageData(dst, 0, 0);
  return normalCanvas;
}

function configureTexture(tex, repeatX, repeatY, rotationDeg) {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.center.set(0.5, 0.5);
  tex.repeat.set(Math.max(0.1, Number(repeatX || 1)), Math.max(0.1, Number(repeatY || 1)));
  tex.rotation = (Number(rotationDeg || 0) * Math.PI) / 180;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makePbrMaterial({
  hex = '#B8A995',
  textureType = 'laminate',
  isSelected = false,
  repeatX = 1,
  repeatY = 1,
  textureRotation = 0,
  roughness,
  metalness,
  bumpStrength = 0.25,
  normalMap = false,
  opacity = 1
}) {
  const defaultRoughness = { wood: 0.58, marble: 0.22, quartz: 0.28, tile: 0.42, fabric: 0.88, metal: 0.28, glass: 0.12, paint: 0.82, laminate: 0.48 };
  const defaultMetal = { metal: 0.72, glass: 0.15 };

  const diffCanvas = document.createElement('canvas');
  diffCanvas.width = 256;
  diffCanvas.height = 256;
  drawProceduralPattern(diffCanvas.getContext('2d'), hex, textureType, 256);

  const map = configureTexture(new THREE.CanvasTexture(diffCanvas), repeatX, repeatY, textureRotation);

  let bumpMap = null;
  let normTex = null;
  const effBump = Math.max(0, Math.min(1, Number(bumpStrength ?? 0.25)));

  if (normalMap) {
    const nCanvas = buildNormalCanvasFromHeight(diffCanvas);
    normTex = new THREE.CanvasTexture(nCanvas);
    normTex.wrapS = THREE.RepeatWrapping;
    normTex.wrapT = THREE.RepeatWrapping;
    normTex.center.set(0.5, 0.5);
    normTex.repeat.set(Math.max(0.1, Number(repeatX || 1)), Math.max(0.1, Number(repeatY || 1)));
    normTex.rotation = (Number(textureRotation || 0) * Math.PI) / 180;
    normTex.needsUpdate = true;
  } else if (effBump > 0) {
    bumpMap = new THREE.CanvasTexture(diffCanvas);
    bumpMap.wrapS = THREE.RepeatWrapping;
    bumpMap.wrapT = THREE.RepeatWrapping;
    bumpMap.center.set(0.5, 0.5);
    bumpMap.repeat.set(Math.max(0.1, Number(repeatX || 1)), Math.max(0.1, Number(repeatY || 1)));
    bumpMap.rotation = (Number(textureRotation || 0) * Math.PI) / 180;
    bumpMap.needsUpdate = true;
  }

  const effOpacity = Math.max(0.1, Math.min(1, Number(opacity ?? (textureType === 'glass' ? 0.55 : 1))));
  const effRoughness = roughness !== undefined && roughness !== null && roughness !== ''
    ? Math.max(0, Math.min(1, Number(roughness)))
    : (defaultRoughness[textureType] ?? 0.55);
  const effMetalness = metalness !== undefined && metalness !== null && metalness !== ''
    ? Math.max(0, Math.min(1, Number(metalness)))
    : (defaultMetal[textureType] ?? 0.05);

  const mat = new THREE.MeshStandardMaterial({
    map,
    bumpMap,
    bumpScale: bumpMap ? effBump * 0.12 : 0,
    normalMap: normTex,
    normalScale: normTex ? new THREE.Vector2(Math.max(0.15, effBump * 1.4), Math.max(0.15, effBump * 1.4)) : new THREE.Vector2(1, 1),
    roughness: effRoughness,
    metalness: effMetalness,
    opacity: effOpacity,
    transparent: effOpacity < 0.99,
    emissive: isSelected ? new THREE.Color('#F36B32') : new THREE.Color('#000000'),
    emissiveIntensity: isSelected ? 0.14 : 0
  });
  return mat;
}

function disposeObject3D(root) {
  if (!root) return;
  root.traverse((obj) => {
    if (obj.geometry && typeof obj.geometry.dispose === 'function') {
      obj.geometry.dispose();
    }
    if (obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((m) => {
        if (!m) return;
        ['map', 'bumpMap', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap'].forEach((k) => {
          if (m[k] && typeof m[k].dispose === 'function') m[k].dispose();
        });
        if (typeof m.dispose === 'function') m.dispose();
      });
    }
  });
}

function createSelectionGizmo(w, h, d) {
  const gizmo = new THREE.Group();
  gizmo.name = 'selection-gizmo';

  // Wireframe bounding indicator
  const boxGeo = new THREE.BoxGeometry(w + 0.25, h + 0.25, d + 0.25);
  const edges = new THREE.EdgesGeometry(boxGeo);
  boxGeo.dispose();
  const wire = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: 0xf36b32 }));
  wire.position.y = h / 2;
  gizmo.add(wire);

  // Horizontal Y-rotation ring
  const ringR = Math.max(w, d) * 0.62;
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(ringR, 0.035, 8, 48),
    new THREE.MeshBasicMaterial({ color: 0xff9d25 })
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.08;
  gizmo.add(ring);

  // Local X (red), Y (green), Z (blue) axis indicators synchronized with object rotation
  const axisLen = Math.max(1.4, Math.min(2.6, Math.max(w, h, d) * 0.45));
  const originY = h + 0.35;
  const makeAxis = (color, dirVec) => {
    const geom = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, originY, 0),
      new THREE.Vector3(dirVec.x * axisLen, originY + dirVec.y * axisLen, dirVec.z * axisLen)
    ]);
    return new THREE.Line(geom, new THREE.LineBasicMaterial({ color }));
  };
  gizmo.add(makeAxis(0xef4444, new THREE.Vector3(1, 0, 0))); // X
  gizmo.add(makeAxis(0x22c55e, new THREE.Vector3(0, 1, 0))); // Y
  gizmo.add(makeAxis(0x3b82f6, new THREE.Vector3(0, 0, 1))); // Z

  return gizmo;
}

const CAMERA_PRESETS = [
  { id: 'iso', label: 'Isometric' },
  { id: 'persp', label: 'Perspective' },
  { id: 'top', label: 'Top' },
  { id: 'front', label: 'Front' },
  { id: 'side', label: 'Side' },
  { id: 'walk', label: 'Walkthrough' }
];

export default function ThreeCanvas({
  roomName = 'Living Lounge',
  layoutData,
  selectedId = null,
  onSelectItem,
  onExportPng
}) {
  const mountRef = useRef(null);
  const rendererRef = useRef(null);
  const sceneRef = useRef(null);
  const cameraRef = useRef(null);
  const roomGroupRef = useRef(null);
  const furnitureGroupRef = useRef(null);
  const lightsGroupRef = useRef(null);
  const pickableGroupsRef = useRef([]);
  const onSelectRef = useRef(onSelectItem);
  onSelectRef.current = onSelectItem;

  // Persistent camera orbit/pan/zoom state so selecting/editing never resets view
  const camStateRef = useRef({
    preset: 'iso',
    theta: 0.78,
    phi: 0.92,
    radius: 26,
    target: new THREE.Vector3(0, 2.5, 0)
  });

  const containerWrapRef = useRef(null);
  const [isNight, setIsNight] = useState(false);
  const [camPreset, setCamPreset] = useState('iso');
  const [showWalls, setShowWalls] = useState(true);
  const [showCeiling, setShowCeiling] = useState(true);
  const [explodedView, setExplodedView] = useState(false);
  const [beforeMode, setBeforeMode] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [walkPlaying, setWalkPlaying] = useState(false);
  const [walkPath, setWalkPath] = useState('orbit'); // orbit | walkthrough | panorama360 | flyin
  const [walkSpeed, setWalkSpeed] = useState(1.0);
  const [isRecording, setIsRecording] = useState(false);
  const [webglError, setWebglError] = useState('');
  const gltfGroupRef = useRef(null);
  const recorderRef = useRef(null);
  const recordedChunksRef = useRef([]);
  const animStateRef = useRef({
    walkPlaying: false,
    walkPath: 'orbit',
    walkSpeed: 1.0,
    walkTime: 0,
    buildProgress: 1,
    furnitureProgress: 1
  });

  useEffect(() => {
    animStateRef.current.walkPlaying = walkPlaying;
    animStateRef.current.walkPath = walkPath;
    animStateRef.current.walkSpeed = walkSpeed;
  }, [walkPlaying, walkPath, walkSpeed]);

  const lenFt = Math.max(6, Number(layoutData?.roomLengthFt || 18));
  const widFt = Math.max(6, Number(layoutData?.roomWidthFt || 14));
  const htFt = Math.max(7, Number(layoutData?.wallHeightFt || layoutData?.roomHeightFt || 10));
  const wallHex = layoutData?.wallColor || '#F7F5F0';
  const wallTexture = layoutData?.wallTexture || 'paint';
  const wallTextureRotation = Number(layoutData?.wallTextureRotation || 0);
  const floorHex = layoutData?.floorColor || '#C89D66';
  const floorTexture = layoutData?.floorTexture || 'tile';
  const floorTextureRotation = Number(layoutData?.floorTextureRotation || 0);
  const floorTextureScale = Number(layoutData?.floorTextureScale || 1);
  const items = Array.isArray(layoutData?.items) ? layoutData.items : [];

  const applyCameraState = useCallback(() => {
    const camera = cameraRef.current;
    if (!camera) return;
    const st = camStateRef.current;
    const t = st.target;
    if (st.preset === 'top') {
      camera.position.set(t.x, Math.max(8, st.radius), t.z + 0.01);
      camera.lookAt(t.x, 0, t.z);
    } else if (st.preset === 'walk') {
      camera.position.set(
        t.x + Math.sin(st.theta) * Math.min(lenFt * 0.36, st.radius * 0.35),
        5.2,
        t.z + Math.cos(st.theta) * Math.min(widFt * 0.36, st.radius * 0.35)
      );
      camera.lookAt(t.x - Math.sin(st.theta) * 4, 4.2, t.z - Math.cos(st.theta) * 4);
    } else {
      camera.position.set(
        t.x + st.radius * Math.sin(st.phi) * Math.cos(st.theta),
        Math.max(1.5, t.y + st.radius * Math.cos(st.phi)),
        t.z + st.radius * Math.sin(st.phi) * Math.sin(st.theta)
      );
      camera.lookAt(t);
    }
    if (window.__DEZINE_3D_STATE__) {
      window.__DEZINE_3D_STATE__.cameraPreset = st.preset;
      window.__DEZINE_3D_STATE__.cameraPosition = {
        x: Number(camera.position.x.toFixed(2)),
        y: Number(camera.position.y.toFixed(2)),
        z: Number(camera.position.z.toFixed(2))
      };
    }
  }, [lenFt, widFt]);

  const setPresetView = useCallback((presetId) => {
    const baseR = Math.max(lenFt, widFt) * 1.38;
    const st = camStateRef.current;
    st.preset = presetId;
    st.target.set(0, htFt * 0.25, 0);
    if (presetId === 'iso') {
      st.theta = 0.78;
      st.phi = 0.92;
      st.radius = baseR;
    } else if (presetId === 'persp') {
      st.theta = 1.05;
      st.phi = 1.15;
      st.radius = baseR * 0.92;
    } else if (presetId === 'top') {
      st.theta = 0;
      st.phi = 0.05;
      st.radius = Math.max(lenFt, widFt) * 1.48;
      st.target.set(0, 0, 0);
    } else if (presetId === 'front') {
      st.theta = Math.PI / 2;
      st.phi = 1.38;
      st.radius = baseR * 1.05;
    } else if (presetId === 'side') {
      st.theta = 0;
      st.phi = 1.38;
      st.radius = baseR * 1.05;
    } else if (presetId === 'walk') {
      st.theta = 0.75;
      st.phi = 1.45;
      st.radius = baseR * 0.55;
      st.target.set(0, 4.2, 0);
    }
    setCamPreset(presetId);
    applyCameraState();
  }, [lenFt, widFt, htFt, applyCameraState]);

  const handleZoomStep = (delta) => {
    camStateRef.current.radius = Math.max(7, Math.min(70, camStateRef.current.radius + delta));
    applyCameraState();
  };

  // 1. Initialize persistent WebGLRenderer, Scene, Camera, Controls ONCE
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    } catch (err) {
      setWebglError('WebGL context unavailable in this browser environment.');
      return;
    }

    const width = container.clientWidth || 720;
    const height = container.clientHeight || 520;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x1e1d1b);

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 450);
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const roomGroup = new THREE.Group();
    roomGroup.name = 'room-shell';
    const furnitureGroup = new THREE.Group();
    furnitureGroup.name = 'furniture-root';
    const lightsGroup = new THREE.Group();
    lightsGroup.name = 'lights-root';
    scene.add(lightsGroup, roomGroup, furnitureGroup);

    rendererRef.current = renderer;
    sceneRef.current = scene;
    cameraRef.current = camera;
    roomGroupRef.current = roomGroup;
    furnitureGroupRef.current = furnitureGroup;
    lightsGroupRef.current = lightsGroup;

    camStateRef.current.radius = Math.max(lenFt, widFt) * 1.38;
    camStateRef.current.target.set(0, htFt * 0.25, 0);
    applyCameraState();

    // Pointer interaction (Orbit / Pan / Raycast Selection without window click leakage)
    let startedOnCanvas = false;
    let dragMode = 'orbit'; // orbit | pan
    let didDrag = false;
    let prevX = 0;
    let prevY = 0;
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();

    const dom = renderer.domElement;
    const onContextMenu = (e) => e.preventDefault();

    const onDown = (e) => {
      startedOnCanvas = true;
      didDrag = false;
      dragMode = e.button === 2 || e.shiftKey ? 'pan' : 'orbit';
      prevX = e.clientX;
      prevY = e.clientY;
    };

    const onMove = (e) => {
      if (!startedOnCanvas) return;
      const dx = e.clientX - prevX;
      const dy = e.clientY - prevY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) didDrag = true;
      if (!didDrag) return;

      const st = camStateRef.current;
      if (dragMode === 'pan') {
        const panSpeed = st.radius * 0.0018;
        const right = new THREE.Vector3();
        const up = new THREE.Vector3();
        camera.matrixWorld.extractBasis(right, up, new THREE.Vector3());
        st.target.addScaledVector(right, -dx * panSpeed);
        st.target.addScaledVector(up, dy * panSpeed);
      } else {
        st.theta += dx * 0.007;
        st.phi = Math.max(0.12, Math.min(1.48, st.phi - dy * 0.006));
      }
      prevX = e.clientX;
      prevY = e.clientY;
      applyCameraState();
    };

    const onUp = (e) => {
      if (!startedOnCanvas) return;
      if (!didDrag && onSelectRef.current) {
        const rect = dom.getBoundingClientRect();
        pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObjects(pickableGroupsRef.current, true);
        if (hits.length && hits[0].object?.userData?.itemId) {
          onSelectRef.current(hits[0].object.userData.itemId);
        }
      }
      startedOnCanvas = false;
    };

    const onWheel = (e) => {
      e.preventDefault();
      camStateRef.current.radius = Math.max(7, Math.min(70, camStateRef.current.radius + e.deltaY * 0.02));
      applyCameraState();
    };

    dom.addEventListener('contextmenu', onContextMenu);
    dom.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    dom.addEventListener('wheel', onWheel, { passive: false });

    const handleResize = () => {
      if (!container || !rendererRef.current || !cameraRef.current) return;
      const w2 = container.clientWidth || 720;
      const h2 = container.clientHeight || 520;
      cameraRef.current.aspect = w2 / h2;
      cameraRef.current.updateProjectionMatrix();
      rendererRef.current.setSize(w2, h2);
    };
    window.addEventListener('resize', handleResize);
    const resizeObs = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(handleResize) : null;
    if (resizeObs) resizeObs.observe(container);

    let frameId;
    const animate = () => {
      frameId = requestAnimationFrame(animate);
      const a = animStateRef.current;
      // 1. Cinematic Walkthrough Camera Animation
      if (a.walkPlaying) {
        a.walkTime += 0.012 * a.walkSpeed;
        const t = a.walkTime;
        const st = camStateRef.current;
        if (a.walkPath === 'orbit') {
          st.theta += 0.008 * a.walkSpeed;
          st.phi = 0.96 + Math.sin(t * 0.6) * 0.14;
          applyCameraState();
        } else if (a.walkPath === 'panorama360') {
          camera.position.set(0, 5.2, 0);
          camera.lookAt(Math.sin(t) * 10, 4.6, Math.cos(t) * 10);
        } else if (a.walkPath === 'walkthrough') {
          const rx = Math.sin(t * 0.7) * (lenFt * 0.3);
          const rz = Math.cos(t * 0.5) * (widFt * 0.3);
          camera.position.set(rx, 5.0, rz);
          camera.lookAt(Math.sin(t * 0.7 + 0.6) * (lenFt * 0.25), 3.6, Math.cos(t * 0.5 + 0.6) * (widFt * 0.25));
        } else if (a.walkPath === 'flyin') {
          const prog = Math.min(1, (t % 4) / 4);
          const ease = 1 - Math.pow(1 - prog, 3);
          st.radius = Math.max(lenFt, widFt) * (2.1 - ease * 0.85);
          st.theta = 0.4 + ease * 1.1;
          st.phi = 0.55 + ease * 0.55;
          applyCameraState();
        }
      }

      // 2. Animated Room Construction
      if (a.buildProgress < 1) {
        a.buildProgress = Math.min(1, a.buildProgress + 0.025);
        const e = 1 - Math.pow(1 - a.buildProgress, 3);
        roomGroup.scale.set(1, Math.max(0.05, e), 1);
      } else if (roomGroup.scale.y !== 1) {
        roomGroup.scale.set(1, 1, 1);
      }

      // 3. Staggered Furniture Placement Animation
      if (a.furnitureProgress < 1) {
        a.furnitureProgress = Math.min(1, a.furnitureProgress + 0.022);
        furnitureGroup.children.forEach((child, idx) => {
          const localP = Math.max(0, Math.min(1, (a.furnitureProgress - idx * 0.06) / 0.55));
          const ease = 1 - Math.pow(1 - localP, 3);
          const baseY = child.userData?.baseY ?? 0;
          child.position.y = baseY + (1 - ease) * 4.5;
          child.scale.setScalar(Math.max(0.01, ease));
        });
      }

      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(frameId);
      dom.removeEventListener('contextmenu', onContextMenu);
      dom.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      dom.removeEventListener('wheel', onWheel);
      window.removeEventListener('resize', handleResize);
      if (resizeObs) resizeObs.disconnect();
      disposeObject3D(roomGroup);
      disposeObject3D(furnitureGroup);
      renderer.dispose();
      rendererRef.current = null;
      sceneRef.current = null;
      cameraRef.current = null;
    };
  }, []);

  // 2. Rebuild Room, Lighting & Furniture cleanly with full disposal (preserving Camera!)
  useEffect(() => {
    const scene = sceneRef.current;
    const roomGroup = roomGroupRef.current;
    const furnitureGroup = furnitureGroupRef.current;
    const lightsGroup = lightsGroupRef.current;
    if (!scene || !roomGroup || !furnitureGroup || !lightsGroup) return;

    scene.background = new THREE.Color(isNight ? 0x111210 : 0x1e1d1b);

    // Clear & dispose previous scene objects
    disposeObject3D(roomGroup);
    roomGroup.clear();
    disposeObject3D(furnitureGroup);
    furnitureGroup.clear();
    lightsGroup.clear();

    // Lights
    const ambient = new THREE.AmbientLight(isNight ? 0x2a2f3a : 0xfff8ee, isNight ? 0.55 : 0.82);
    lightsGroup.add(ambient);

    const sun = new THREE.DirectionalLight(0xfffaf0, isNight ? 0.32 : 1.25);
    sun.position.set(lenFt * 0.8, htFt * 2.2, widFt * 0.9);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    lightsGroup.add(sun);

    const fill = new THREE.DirectionalLight(0xffe9d2, isNight ? 0.2 : 0.35);
    fill.position.set(-lenFt * 0.6, htFt * 1.1, -widFt * 0.6);
    lightsGroup.add(fill);

    // Room Shell (always fixed at rotation 0,0,0)
    roomGroup.rotation.set(0, 0, 0);
    const floorMat = makePbrMaterial({
      hex: floorHex,
      textureType: floorTexture,
      repeatX: Math.max(1, (lenFt / 4) * floorTextureScale),
      repeatY: Math.max(1, (widFt / 4) * floorTextureScale),
      textureRotation: floorTextureRotation,
      roughness: layoutData?.floorRoughness,
      bumpStrength: 0.25
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(lenFt, widFt), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    roomGroup.add(floor);

    const wallMat = makePbrMaterial({
      hex: wallHex,
      textureType: wallTexture,
      repeatX: 2,
      repeatY: 2,
      textureRotation: wallTextureRotation,
      roughness: 0.82,
      bumpStrength: 0.1
    });
    const skirtMat = makePbrMaterial({ hex: '#242321', textureType: 'wood', repeatX: 2, repeatY: 1 });

    if (showWalls) {
      const backWall = new THREE.Mesh(new THREE.BoxGeometry(lenFt, htFt, 0.35), wallMat);
      backWall.position.set(0, htFt / 2, -widFt / 2 - 0.17);
      backWall.receiveShadow = true;
      roomGroup.add(backWall);

      const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.35, htFt, widFt), wallMat);
      leftWall.position.set(-lenFt / 2 - 0.17, htFt / 2, 0);
      leftWall.receiveShadow = true;
      roomGroup.add(leftWall);

      const backSkirt = new THREE.Mesh(new THREE.BoxGeometry(lenFt, 0.35, 0.08), skirtMat);
      backSkirt.position.set(0, 0.175, -widFt / 2 + 0.04);
      roomGroup.add(backSkirt);

      const leftSkirt = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.35, widFt), skirtMat);
      leftSkirt.position.set(-lenFt / 2 + 0.04, 0.175, 0);
      roomGroup.add(leftSkirt);

      const rightSill = new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.2, widFt), wallMat);
      rightSill.position.set(lenFt / 2 + 0.14, 0.6, 0);
      roomGroup.add(rightSill);

      const frontSill = new THREE.Mesh(new THREE.BoxGeometry(lenFt, 1.2, 0.28), wallMat);
      frontSill.position.set(0, 0.6, widFt / 2 + 0.14);
      roomGroup.add(frontSill);
    }

    if (showCeiling) {
      const ceilingMat = new THREE.MeshStandardMaterial({ color: '#FAF8F5', roughness: 0.9, transparent: true, opacity: 0.42 });
      const coveRim = new THREE.Mesh(new THREE.BoxGeometry(Math.max(2, lenFt - 1.2), 0.35, Math.max(2, widFt - 1.2)), ceilingMat);
      coveRim.position.set(0, htFt - 0.3, 0);
      roomGroup.add(coveRim);
    }

    // Furniture Objects (independent materials, textures, rotations & PBR)
    const pickable = [];
    const debugItems = {};

    items.forEach((item) => {
      const w = Math.max(0.5, Number(item.wFt || 3));
      const d = Math.max(0.4, Number(item.dFt || 2));
      const h = Math.max(0.5, Number(item.hFt || 2.5));
      const cx = Number(item.xFt || 0) + w / 2 - lenFt / 2;
      const cz = Number(item.yFt || 0) + d / 2 - widFt / 2;

      const rotXDeg = Number(item.rotX || 0);
      const rotYDeg = Number(item.rotY ?? item.rot ?? 0);
      const rotZDeg = Number(item.rotZ || 0);

      const isSel = Boolean(selectedId && item.id === selectedId);
      const texType = item.textureType || (item.type === 'sofa' || item.type === 'bed' ? 'fabric' : item.type === 'wardrobe' || item.type === 'kitchen' || item.type === 'tv' ? 'wood' : 'laminate');
      const texScale = Number(item.textureScale || 1);
      const texRot = Number(item.textureRotation || 0);

      const group = new THREE.Group();
      group.position.set(cx, 0, cz);
      group.rotation.order = 'YXZ';
      group.rotation.set(rotXDeg * DEG2RAD, -rotYDeg * DEG2RAD, rotZDeg * DEG2RAD);
      group.userData = { itemId: item.id };

      // Primary surface PBR material (fully independent per item)
      const mainMat = makePbrMaterial({
        hex: item.color || '#8D714D',
        textureType: texType,
        isSelected: isSel,
        repeatX: texScale,
        repeatY: texScale,
        textureRotation: texRot,
        roughness: item.roughness,
        metalness: item.metalness,
        bumpStrength: item.bumpStrength ?? 0.25,
        normalMap: Boolean(item.normalMap),
        opacity: item.opacity ?? 1
      });

      // Independent Accent / Secondary surface material
      const accentHex = item.accentColor || (item.type === 'table' || item.type === 'light' ? '#D4A76A' : item.type === 'kitchen' ? '#EFECE6' : '#242321');
      const accentTexType = item.accentTextureType || (item.type === 'table' || item.type === 'light' ? 'metal' : item.type === 'kitchen' ? 'quartz' : 'wood');
      const accentMat = makePbrMaterial({
        hex: accentHex,
        textureType: accentTexType,
        isSelected: isSel,
        repeatX: Number(item.accentTextureScale || 1),
        repeatY: Number(item.accentTextureScale || 1),
        textureRotation: Number(item.accentTextureRotation || 0),
        roughness: item.accentRoughness,
        metalness: item.accentMetalness,
        bumpStrength: 0.2
      });

      const cushionMat = makePbrMaterial({ hex: '#EAE6DD', textureType: 'fabric', isSelected: isSel, repeatX: 1, repeatY: 1 });

      if (item.type === 'sofa' || item.type === 'sectional') {
        const base = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.45, d), mainMat);
        base.position.y = h * 0.30;
        base.castShadow = true;
        base.receiveShadow = true;
        group.add(base);

        const back = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.56, d * 0.25), mainMat);
        back.position.set(0, h * 0.64, -d * 0.36);
        back.castShadow = true;
        group.add(back);

        const armL = new THREE.Mesh(new THREE.BoxGeometry(0.42, h * 0.62, d), mainMat);
        armL.position.set(-w / 2 + 0.21, h * 0.38, 0);
        group.add(armL);

        const armR = new THREE.Mesh(new THREE.BoxGeometry(0.42, h * 0.62, d), mainMat);
        armR.position.set(w / 2 - 0.21, h * 0.38, 0);
        group.add(armR);

        // Tapered accent legs
        [[-w / 2 + 0.25, -d / 2 + 0.25], [w / 2 - 0.25, -d / 2 + 0.25], [-w / 2 + 0.25, d / 2 - 0.25], [w / 2 - 0.25, d / 2 - 0.25]].forEach(([lx, lz]) => {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.04, h * 0.16, 10), accentMat);
          leg.position.set(lx, h * 0.08, lz);
          group.add(leg);
        });
      } else if (item.type === 'bed') {
        const frame = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.32, d), accentMat);
        frame.position.y = h * 0.16;
        frame.castShadow = true;
        group.add(frame);

        const mattress = new THREE.Mesh(new THREE.BoxGeometry(w * 0.94, h * 0.24, d * 0.9), cushionMat);
        mattress.position.set(0, h * 0.44, d * 0.03);
        mattress.castShadow = true;
        group.add(mattress);

        const headboard = new THREE.Mesh(new THREE.BoxGeometry(w * 1.04, h * 1.15, 0.35), mainMat);
        headboard.position.set(0, h * 0.58, -d / 2 + 0.17);
        headboard.castShadow = true;
        group.add(headboard);
      } else if (item.type === 'table' || item.type === 'dining') {
        const top = new THREE.Mesh(new THREE.BoxGeometry(w, 0.18, d), mainMat);
        top.position.y = h - 0.09;
        top.castShadow = true;
        group.add(top);

        [[-w / 2 + 0.2, -d / 2 + 0.2], [w / 2 - 0.2, -d / 2 + 0.2], [-w / 2 + 0.2, d / 2 - 0.2], [w / 2 - 0.2, d / 2 - 0.2]].forEach(([lx, lz]) => {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.06, Math.max(0.2, h - 0.15), 12), accentMat);
          leg.position.set(lx, (h - 0.15) / 2, lz);
          leg.castShadow = true;
          group.add(leg);
        });
      } else if (item.type === 'wardrobe') {
        const carcass = new THREE.Mesh(new THREE.BoxGeometry(w, h, d * 0.92), mainMat);
        carcass.position.set(0, h / 2, -d * 0.04);
        carcass.castShadow = true;
        carcass.receiveShadow = true;
        group.add(carcass);

        const doorL = new THREE.Mesh(new THREE.BoxGeometry(w * 0.48, h * 0.96, 0.08), mainMat);
        doorL.position.set(-w * 0.24, h / 2, d * 0.46);
        group.add(doorL);

        const doorR = new THREE.Mesh(new THREE.BoxGeometry(w * 0.48, h * 0.96, 0.08), mainMat);
        doorR.position.set(w * 0.24, h / 2, d * 0.43);
        group.add(doorR);

        const handle = new THREE.Mesh(new THREE.BoxGeometry(0.07, h * 0.35, 0.08), accentMat);
        handle.position.set(0, h * 0.5, d * 0.50);
        group.add(handle);
      } else if (item.type === 'kitchen') {
        const baseCab = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.92, d), mainMat);
        baseCab.position.y = (h * 0.92) / 2;
        baseCab.castShadow = true;
        baseCab.receiveShadow = true;
        group.add(baseCab);

        const counter = new THREE.Mesh(new THREE.BoxGeometry(w + 0.1, 0.14, d + 0.12), accentMat);
        counter.position.y = h * 0.92 + 0.07;
        counter.castShadow = true;
        group.add(counter);

        const overhead = new THREE.Mesh(new THREE.BoxGeometry(w, Math.min(2.2, htFt * 0.24), d * 0.58), mainMat);
        overhead.position.set(0, Math.min(htFt - 1.4, h + 2.8), -d * 0.2);
        overhead.castShadow = true;
        group.add(overhead);
      } else if (item.type === 'tv') {
        const body = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.82, d), mainMat);
        body.position.y = h * 0.52;
        body.castShadow = true;
        body.receiveShadow = true;
        group.add(body);

        const topSlab = new THREE.Mesh(new THREE.BoxGeometry(w + 0.05, 0.1, d + 0.05), accentMat);
        topSlab.position.y = h * 0.95;
        group.add(topSlab);

        const trim = new THREE.Mesh(new THREE.BoxGeometry(w * 0.96, 0.06, 0.05), accentMat);
        trim.position.set(0, h * 0.52, d / 2 + 0.03);
        group.add(trim);
      } else if (item.type === 'window') {
        const glass = new THREE.Mesh(
          new THREE.BoxGeometry(w, h, d),
          new THREE.MeshStandardMaterial({ color: '#93C5FD', transparent: true, opacity: 0.45, roughness: 0.1 })
        );
        glass.position.y = h / 2 + 1.5;
        group.add(glass);
      } else if (item.type === 'light') {
        const base = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.5, 0.12, 16), accentMat);
        base.position.y = 0.06;
        group.add(base);

        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, h * 0.85, 10), accentMat);
        pole.position.y = h * 0.44;
        group.add(pole);

        const shade = new THREE.Mesh(new THREE.ConeGeometry(0.58, 0.72, 18), mainMat);
        shade.position.y = h * 0.88;
        group.add(shade);

        const pt = new THREE.PointLight(0xffb86b, isNight ? 2.8 : 0.75, 16);
        pt.position.set(cx, h * 0.82, cz);
        lightsGroup.add(pt);
      } else {
        const box = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mainMat);
        box.position.y = h / 2;
        box.castShadow = true;
        group.add(box);
      }

      group.traverse((child) => {
        if (child.isMesh) child.userData = { itemId: item.id };
      });

      if (isSel) {
        group.add(createSelectionGizmo(w, h, d));
      }

      furnitureGroup.add(group);
      pickable.push(group);

      debugItems[item.id] = {
        id: item.id,
        name: item.name,
        type: item.type,
        positionFt: { x: Number(item.xFt || 0), y: Number(item.yFt || 0) },
        dimensionsFt: { w, d, h },
        rotationDeg: { x: rotXDeg, y: rotYDeg, z: rotZDeg },
        threeRotationRad: {
          x: Number(group.rotation.x.toFixed(4)),
          y: Number(group.rotation.y.toFixed(4)),
          z: Number(group.rotation.z.toFixed(4))
        },
        textureType: texType,
        textureRotationDeg: texRot,
        threeTextureRotationRad: Number((mainMat.map?.rotation || 0).toFixed(4)),
        textureScale: texScale,
        roughness: Number(mainMat.roughness.toFixed(2)),
        metalness: Number(mainMat.metalness.toFixed(2)),
        bumpScale: Number((mainMat.bumpScale || 0).toFixed(4)),
        hasNormalMap: Boolean(mainMat.normalMap),
        opacity: Number(mainMat.opacity.toFixed(2)),
        baseColor: item.color || '#8D714D',
        accentColor: accentHex,
        accentTextureType: accentTexType,
        hasGizmo: isSel
      };
    });

    pickableGroupsRef.current = pickable;
    pickable.forEach((grp) => {
      grp.userData.baseY = grp.position.y;
    });
    furnitureGroup.visible = !beforeMode;

    if (explodedView) {
      pickable.forEach((grp, idx) => {
        grp.position.y += 1.4 + (idx % 3) * 0.65;
        grp.position.x *= 1.16;
        grp.position.z *= 1.16;
      });
    }

    // Publish live scene graph telemetry for QA verification & automated assertions
    window.__DEZINE_3D_STATE__ = {
      roomName,
      roomDimensionsFt: { length: lenFt, width: widFt, height: htFt },
      roomRotationRad: { x: roomGroup.rotation.x, y: roomGroup.rotation.y, z: roomGroup.rotation.z },
      floorTexture,
      floorTextureRotationDeg: floorTextureRotation,
      floorTextureRotationRad: Number((floorMat.map?.rotation || 0).toFixed(4)),
      cameraPreset: camStateRef.current.preset,
      showWalls,
      showCeiling,
      explodedView,
      beforeMode,
      walkPlaying,
      walkPath,
      selectedId,
      itemCount: items.length,
      items: debugItems
    };

    if (rendererRef.current && cameraRef.current) {
      rendererRef.current.render(scene, cameraRef.current);
    }
  }, [
    lenFt, widFt, htFt, wallHex, wallTexture, wallTextureRotation,
    floorHex, floorTexture, floorTextureRotation, floorTextureScale,
    layoutData?.floorRoughness, JSON.stringify(items), selectedId, isNight, roomName,
    showWalls, showCeiling, explodedView, beforeMode
  ]);

  const triggerRoomConstructionAnim = () => {
    animStateRef.current.buildProgress = 0.02;
  };

  const triggerFurniturePlacementAnim = () => {
    setBeforeMode(false);
    animStateRef.current.furnitureProgress = 0.01;
  };

  const toggleFullscreen = async () => {
    const el = containerWrapRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      await el.requestFullscreen?.().catch(() => {});
      setIsFullscreen(true);
    } else {
      await document.exitFullscreen?.().catch(() => {});
      setIsFullscreen(false);
    }
  };

  const toggleRecording = () => {
    const canvas = rendererRef.current?.domElement;
    if (!canvas || typeof MediaRecorder === 'undefined') return;
    if (isRecording && recorderRef.current) {
      recorderRef.current.stop();
      setIsRecording(false);
      return;
    }
    try {
      const stream = canvas.captureStream(30);
      const recorder = new MediaRecorder(stream, { mimeType: 'video/webm' });
      recordedChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordedChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(recordedChunksRef.current, { type: 'video/webm' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${roomName.replace(/\s+/g, '_')}_Walkthrough.webm`;
        a.click();
        URL.revokeObjectURL(url);
      };
      recorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      setWalkPlaying(true);
    } catch {
      setIsRecording(false);
    }
  };

  const handleImportGlb = (e) => {
    const file = e.target.files?.[0];
    if (!file || !sceneRef.current) return;
    const url = URL.createObjectURL(file);
    const loader = new GLTFLoader();
    loader.load(
      url,
      (gltf) => {
        if (gltfGroupRef.current) {
          sceneRef.current.remove(gltfGroupRef.current);
        }
        const root = gltf.scene;
        root.position.set(0, 0, 0);
        sceneRef.current.add(root);
        gltfGroupRef.current = root;
        URL.revokeObjectURL(url);
      },
      undefined,
      () => URL.revokeObjectURL(url)
    );
  };

  const exportSnapshot = () => {
    const renderer = rendererRef.current;
    const scene = sceneRef.current;
    const camera = cameraRef.current;
    if (!renderer || !scene || !camera) return;
    renderer.render(scene, camera);
    const url = renderer.domElement.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `${roomName.replace(/\s+/g, '_')}_3D_PBR_Render.png`;
    a.click();
    if (onExportPng) onExportPng(url);
  };

  return (
    <div ref={containerWrapRef} style={{ position: 'relative', borderRadius: 16, overflow: 'hidden', border: '1px solid var(--border-strong)', background: '#191917' }} data-testid="three-canvas-container">
      {/* Top HUD Bar */}
      <div
        className="three-viewport-hud"
        style={{
          position: 'absolute',
          top: 12,
          left: 12,
          right: 12,
          zIndex: 10,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          pointerEvents: 'none',
          flexWrap: 'wrap',
          gap: 8
        }}
      >
        <div style={{ pointerEvents: 'auto', background: 'rgba(17,17,17,0.88)', backdropFilter: 'blur(8px)', color: '#F7F5F0', padding: '6px 12px', borderRadius: 10, fontSize: 12, border: '1px solid rgba(255,157,37,0.35)' }}>
          <strong>{roomName}</strong> · {lenFt}′ × {widFt}′ × {htFt}′ · {items.length} objects
        </div>

        <div style={{ pointerEvents: 'auto', display: 'flex', gap: 5, flexWrap: 'wrap' }}>
          {CAMERA_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              data-testid={`cam-preset-${preset.id}`}
              className="btn btn-sm"
              style={{
                height: 28,
                padding: '0 9px',
                fontSize: 11.5,
                background: camPreset === preset.id ? '#8D89F0' : 'rgba(24,23,38,0.86)',
                color: camPreset === preset.id ? '#181726' : '#E9E8F8',
                border: '1px solid rgba(255,255,255,0.16)'
              }}
              onClick={() => setPresetView(preset.id)}
            >
              {preset.label}
            </button>
          ))}
          <button
            type="button"
            data-testid="cam-reset-view"
            className="btn btn-sm"
            style={{ height: 28, padding: '0 9px', fontSize: 11.5, background: 'rgba(24,23,38,0.86)', color: '#F5869E', border: '1px solid rgba(233,232,248,0.2)' }}
            onClick={() => setPresetView('iso')}
            title="Reset Camera View"
          >
            <RotateCcw size={12} /> Reset View
          </button>
          <button
            type="button"
            data-testid="toggle-walls"
            className="btn btn-sm"
            style={{ height: 28, padding: '0 9px', fontSize: 11.5, background: showWalls ? 'rgba(16,185,129,0.22)' : 'rgba(17,17,17,0.86)', color: '#F7F5F0', border: '1px solid rgba(255,255,255,0.16)' }}
            onClick={() => setShowWalls((v) => !v)}
          >
            {showWalls ? <Eye size={12} /> : <EyeOff size={12} />} Walls
          </button>
          <button
            type="button"
            data-testid="toggle-ceiling"
            className="btn btn-sm"
            style={{ height: 28, padding: '0 9px', fontSize: 11.5, background: showCeiling ? 'rgba(16,185,129,0.22)' : 'rgba(17,17,17,0.86)', color: '#F7F5F0', border: '1px solid rgba(255,255,255,0.16)' }}
            onClick={() => setShowCeiling((v) => !v)}
          >
            {showCeiling ? <Eye size={12} /> : <EyeOff size={12} />} Ceiling
          </button>
          <button
            type="button"
            data-testid="toggle-exploded"
            className="btn btn-sm"
            style={{ height: 28, padding: '0 9px', fontSize: 11.5, background: explodedView ? '#10B981' : 'rgba(17,17,17,0.86)', color: explodedView ? '#0F172A' : '#F7F5F0', border: '1px solid rgba(255,255,255,0.16)' }}
            onClick={() => setExplodedView((v) => !v)}
          >
            <Layers size={12} /> Exploded
          </button>
          <label
            className="btn btn-sm"
            style={{ height: 28, padding: '0 9px', fontSize: 11.5, background: 'rgba(17,17,17,0.86)', color: '#F7F5F0', border: '1px solid rgba(255,255,255,0.16)', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}
            title="Import GLB/GLTF 3D Furniture Model"
          >
            <Upload size={12} /> GLB/GLTF
            <input type="file" accept=".glb,.gltf" hidden onChange={handleImportGlb} />
          </label>
          <button
            type="button"
            data-testid="toggle-day-night"
            className="btn btn-sm"
            style={{ height: 28, padding: '0 9px', fontSize: 11.5, background: 'rgba(17,17,17,0.86)', color: '#F7F5F0', border: '1px solid rgba(255,255,255,0.16)' }}
            onClick={() => setIsNight(!isNight)}
          >
            {isNight ? <Sun size={12} /> : <Moon size={12} />} {isNight ? 'Daylight' : 'Night'}
          </button>
          <button
            type="button"
            data-testid="export-3d-png"
            className="btn btn-gradient btn-sm"
            style={{ height: 28, padding: '0 10px', fontSize: 11.5 }}
            onClick={exportSnapshot}
          >
            <Camera size={12} /> Export PNG
          </button>
        </div>
      </div>

      {/* Bottom Zoom & Interaction Hint HUD */}
      <div
        style={{
          position: 'absolute',
          bottom: 12,
          left: 12,
          right: 12,
          zIndex: 10,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          pointerEvents: 'none',
          gap: 8,
          flexWrap: 'wrap'
        }}
      >
        <div style={{ pointerEvents: 'auto', background: 'rgba(17,17,17,0.88)', color: '#E5DFD7', padding: '5px 10px', borderRadius: 10, fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', border: '1px solid rgba(135,169,107,0.35)' }}>
          <button
            type="button"
            data-testid="walkthrough-play-pause"
            className="btn btn-sm"
            style={{ height: 26, padding: '0 9px', fontSize: 11, background: walkPlaying ? '#87A96B' : '#5A3E2B', color: '#FFF', border: 'none' }}
            onClick={() => setWalkPlaying((p) => !p)}
          >
            {walkPlaying ? <Pause size={11} /> : <Play size={11} />} {walkPlaying ? 'Pause' : 'Walkthrough'}
          </button>
          <button
            type="button"
            className="btn btn-sm"
            style={{ height: 26, padding: '0 7px', fontSize: 11, background: 'rgba(255,255,255,0.1)', color: '#FFF', border: 'none' }}
            onClick={() => { setWalkPlaying(false); animStateRef.current.walkTime = 0; setPresetView('iso'); }}
            title="Stop Walkthrough"
          >
            <Square size={10} />
          </button>
          <select
            value={walkPath}
            onChange={(e) => setWalkPath(e.target.value)}
            style={{ height: 26, fontSize: 11, background: '#241912', color: '#FFF', border: '1px solid rgba(255,255,255,0.2)', borderRadius: 6, padding: '0 6px' }}
          >
            <option value="orbit">Orbital Showcase</option>
            <option value="walkthrough">Room Walkthrough</option>
            <option value="panorama360">360° Panorama</option>
            <option value="flyin">Architectural Fly-In</option>
          </select>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, margin: 0 }}>
            <span>{walkSpeed.toFixed(1)}x</span>
            <input type="range" min="0.5" max="2.5" step="0.25" value={walkSpeed} onChange={(e) => setWalkSpeed(Number(e.target.value))} style={{ width: 54 }} />
          </label>
          <button type="button" className="btn btn-sm" style={{ height: 26, padding: '0 8px', fontSize: 11, background: 'rgba(255,255,255,0.1)', color: '#FFF', border: 'none' }} onClick={triggerRoomConstructionAnim} title="Animate Room Construction">
            <Sparkles size={11} /> Build
          </button>
          <button type="button" className="btn btn-sm" style={{ height: 26, padding: '0 8px', fontSize: 11, background: 'rgba(255,255,255,0.1)', color: '#FFF', border: 'none' }} onClick={triggerFurniturePlacementAnim} title="Animate Furniture Placement">
            <Move size={11} /> Place
          </button>
          <button type="button" className="btn btn-sm" style={{ height: 26, padding: '0 8px', fontSize: 11, background: beforeMode ? '#87A96B' : 'rgba(255,255,255,0.1)', color: '#FFF', border: 'none' }} onClick={() => setBeforeMode((b) => !b)} title="Before / After Comparison">
            <SplitSquareHorizontal size={11} /> {beforeMode ? 'After' : 'Before'}
          </button>
          <button type="button" className="btn btn-sm" style={{ height: 26, padding: '0 8px', fontSize: 11, background: isRecording ? '#DC2626' : 'rgba(255,255,255,0.1)', color: '#FFF', border: 'none' }} onClick={toggleRecording} title="Record WebM Walkthrough Video">
            <Video size={11} /> {isRecording ? 'Stop Rec' : 'Rec'}
          </button>
        </div>
        <div style={{ pointerEvents: 'auto', display: 'flex', gap: 4 }}>
          <button type="button" className="btn btn-sm" style={{ height: 28, padding: '0 8px', background: 'rgba(17,17,17,0.86)', color: '#FFF', border: '1px solid rgba(255,255,255,0.16)' }} onClick={toggleFullscreen} title="Toggle Fullscreen">
            {isFullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
          </button>
          <button type="button" data-testid="cam-zoom-in" className="btn btn-sm" style={{ height: 28, padding: '0 8px', background: 'rgba(17,17,17,0.86)', color: '#FFF', border: '1px solid rgba(255,255,255,0.16)' }} onClick={() => handleZoomStep(-4)} title="Zoom In"><ZoomIn size={13} /></button>
          <button type="button" data-testid="cam-zoom-out" className="btn btn-sm" style={{ height: 28, padding: '0 8px', background: 'rgba(17,17,17,0.86)', color: '#FFF', border: '1px solid rgba(255,255,255,0.16)' }} onClick={() => handleZoomStep(4)} title="Zoom Out"><ZoomOut size={13} /></button>
        </div>
      </div>

      {webglError ? (
        <div style={{ height: 540, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#F7F5F0', padding: 24, textAlign: 'center' }}>
          {webglError}
        </div>
      ) : (
        <div ref={mountRef} data-testid="three-webgl-mount" style={{ width: '100%', height: 540, cursor: 'grab' }} />
      )}
    </div>
  );
}
