import React, { useState, useRef, useEffect } from 'react';
import {
  Square,
  Armchair,
  Bed,
  Utensils,
  Tv,
  DoorClosed,
  AppWindow,
  RotateCw,
  Trash2,
  Save,
  Copy,
  Undo2,
  Redo2,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Lightbulb,
  Zap,
  Droplets,
  ImagePlus,
  Box,
  Layers
} from 'lucide-react';

const PX_PER_FT = 28;

const OBJECT_LIBRARY = [
  { type: 'sofa', name: '3-Seater Sofa', category: 'Furniture', wFt: 7.0, dFt: 3.0, hFt: 2.8, color: '#89917D', icon: Armchair },
  { type: 'sectional', name: 'L-Shaped Sectional', category: 'Furniture', wFt: 8.5, dFt: 5.5, hFt: 2.8, color: '#6E7763', icon: Armchair },
  { type: 'bed', name: 'King Size Bed', category: 'Furniture', wFt: 6.5, dFt: 7.0, hFt: 3.2, color: '#585751', icon: Bed },
  { type: 'dining', name: '6-Seater Dining', category: 'Furniture', wFt: 6.0, dFt: 3.2, hFt: 2.5, color: '#A88A63', icon: Utensils },
  { type: 'table', name: 'Coffee Table', category: 'Furniture', wFt: 4.0, dFt: 2.2, hFt: 1.4, color: '#B8A995', icon: Square },
  { type: 'tv', name: 'Media Console & TV', category: 'Carpentry', wFt: 7.5, dFt: 1.5, hFt: 1.8, color: '#252522', icon: Tv },
  { type: 'wardrobe', name: 'Sliding Wardrobe', category: 'Carpentry', wFt: 7.0, dFt: 2.0, hFt: 7.5, color: '#8D714D', icon: Square },
  { type: 'kitchen', name: 'Modular Kitchen Run', category: 'Carpentry', wFt: 8.0, dFt: 2.2, hFt: 3.0, color: '#3E3D38', icon: Square },
  { type: 'door', name: 'Flush Door', category: 'Opening', wFt: 3.2, dFt: 0.5, hFt: 7.5, color: '#7A5C3E', icon: DoorClosed },
  { type: 'window', name: 'Glazed Window', category: 'Opening', wFt: 5.0, dFt: 0.4, hFt: 5.5, color: '#7BB5E8', icon: AppWindow },
  { type: 'light', name: 'Ceiling COB / Lamp', category: 'Lighting', wFt: 1.4, dFt: 1.4, hFt: 6.0, color: '#D9A74A', icon: Lightbulb },
  { type: 'electrical', name: 'Switch / Power Point', category: 'MEP', wFt: 1.0, dFt: 0.6, hFt: 4.0, color: '#C86D3B', icon: Zap },
  { type: 'plumbing', name: 'Plumbing / Sink Point', category: 'MEP', wFt: 2.0, dFt: 1.8, hFt: 3.0, color: '#3B82A6', icon: Droplets },
  { type: 'bathroom', name: 'Bathroom Vanity & WC', category: 'MEP', wFt: 3.5, dFt: 2.0, hFt: 2.8, color: '#4B8FA6', icon: Droplets },
  { type: 'wall', name: 'Partition Wall', category: 'Structure', wFt: 6.0, dFt: 0.5, hFt: 10.0, color: '#334155', icon: Square },
  { type: 'column', name: 'Structural Column', category: 'Structure', wFt: 1.2, dFt: 1.2, hFt: 10.0, color: '#475569', icon: Square },
  { type: 'plant', name: 'Indoor Planter', category: 'Decor', wFt: 1.6, dFt: 1.6, hFt: 4.8, color: '#526B4F', icon: Square }
];

const FT_TO_MM = 304.8;
const fmtDim = (ft, unit) => (unit === 'mm' ? `${Math.round(Number(ft || 0) * FT_TO_MM)} mm` : `${Number(ft || 0).toFixed(1)}′`);

export default function TwoDStudio({
  project,
  room,
  initialLayout,
  designs = [],
  onSaveLayout,
  onSwitchTo3D,
  readOnly = false
}) {
  const defaultLen = room?.lengthFt || initialLayout?.roomLengthFt || 18;
  const defaultWid = room?.widthFt || initialLayout?.roomWidthFt || 14;

  const [roomLengthFt, setRoomLengthFt] = useState(initialLayout?.roomLengthFt || defaultLen);
  const [roomWidthFt, setRoomWidthFt] = useState(initialLayout?.roomWidthFt || defaultWid);
  const [wallHeightFt, setWallHeightFt] = useState(initialLayout?.wallHeightFt || room?.heightFt || 10);
  const [wallThicknessMm, setWallThicknessMm] = useState(initialLayout?.wallThicknessMm || 150);
  const [unitSystem, setUnitSystem] = useState(initialLayout?.unitSystem || 'mm');
  const [wallColor, setWallColor] = useState(initialLayout?.wallColor || room?.wallColor || '#F7F5F0');
  const [floorColor, setFloorColor] = useState(initialLayout?.floorColor || room?.floorColor || '#C89D66');

  const [items, setItems] = useState(initialLayout?.items || [
    { id: 'obj-1', type: 'sofa', name: 'Boucle 3-Seater Sofa', category: 'Furniture', xFt: 5.0, yFt: 8.5, wFt: 7.0, dFt: 3.0, hFt: 2.8, rot: 0, color: '#89917D' },
    { id: 'obj-2', type: 'table', name: 'Coffee Table', category: 'Furniture', xFt: 6.5, yFt: 5.2, wFt: 4.0, dFt: 2.2, hFt: 1.4, rot: 0, color: '#A88A63' },
    { id: 'obj-3', type: 'tv', name: 'Media Console & TV', category: 'Carpentry', xFt: 5.0, yFt: 0.6, wFt: 7.5, dFt: 1.5, hFt: 1.8, rot: 0, color: '#252522' }
  ]);

  const [history, setHistory] = useState([]);
  const [future, setFuture] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [draggingId, setDraggingId] = useState(null);
  const [dragOffsetFt, setDragOffsetFt] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [activeLayer, setActiveLayer] = useState('All');
  const [underlayUrl, setUnderlayUrl] = useState(initialLayout?.underlayUrl || null);
  const [versionTitle, setVersionTitle] = useState('');
  const [saving, setSaving] = useState(false);

  const canvasRef = useRef(null);
  const dragStartItemsRef = useRef(null);

  useEffect(() => {
    setItems(initialLayout?.items || []);
    setRoomLengthFt(initialLayout?.roomLengthFt || defaultLen);
    setRoomWidthFt(initialLayout?.roomWidthFt || defaultWid);
    setWallHeightFt(initialLayout?.wallHeightFt || room?.heightFt || 10);
    setWallThicknessMm(initialLayout?.wallThicknessMm || 150);
    setUnitSystem(initialLayout?.unitSystem || 'mm');
    setWallColor(initialLayout?.wallColor || room?.wallColor || '#F7F5F0');
    setFloorColor(initialLayout?.floorColor || room?.floorColor || '#C89D66');
    setUnderlayUrl(initialLayout?.underlayUrl || null);
    setSelectedId(null);
    setHistory([]);
    setFuture([]);
  }, [initialLayout]);

  const commitItems = (nextItems) => {
    setHistory((h) => [...h.slice(-20), items]);
    setFuture([]);
    setItems(nextItems);
  };

  const undo = () => {
    if (!history.length) return;
    const prev = history[history.length - 1];
    setFuture((f) => [items, ...f]);
    setHistory((h) => h.slice(0, -1));
    setItems(prev);
  };

  const redo = () => {
    if (!future.length) return;
    const next = future[0];
    setHistory((h) => [...h, items]);
    setFuture((f) => f.slice(1));
    setItems(next);
  };

  const selectedItem = items.find((i) => i.id === selectedId);

  const handlePointerDown = (e, item) => {
    e.stopPropagation();
    setSelectedId(item.id);
    if (readOnly) return;
    dragStartItemsRef.current = items;
    setDraggingId(item.id);
    const rect = canvasRef.current.getBoundingClientRect();
    const pointerXFt = (e.clientX - rect.left) / (PX_PER_FT * zoom);
    const pointerYFt = (e.clientY - rect.top) / (PX_PER_FT * zoom);
    setDragOffsetFt({ x: pointerXFt - item.xFt, y: pointerYFt - item.yFt });
  };

  const handlePointerMove = (e) => {
    if (!draggingId) return;
    const rect = canvasRef.current.getBoundingClientRect();
    let nx = (e.clientX - rect.left) / (PX_PER_FT * zoom) - dragOffsetFt.x;
    let ny = (e.clientY - rect.top) / (PX_PER_FT * zoom) - dragOffsetFt.y;

    if (snapEnabled) {
      nx = Math.round(nx * 2) / 2;
      ny = Math.round(ny * 2) / 2;
    }

    const draggedItem = items.find((i) => i.id === draggingId);
    nx = Math.max(0, Math.min(roomLengthFt - Number(draggedItem?.wFt || 0), nx));
    ny = Math.max(0, Math.min(roomWidthFt - Number(draggedItem?.dFt || 0), ny));

    setItems((prev) =>
      prev.map((i) => (i.id === draggingId ? { ...i, xFt: Number(nx.toFixed(2)), yFt: Number(ny.toFixed(2)) } : i))
    );
  };

  const handlePointerUp = () => {
    if (!draggingId) return;
    const startItems = dragStartItemsRef.current;
    if (startItems) {
      const before = startItems.find((item) => item.id === draggingId);
      const after = items.find((item) => item.id === draggingId);
      if (before?.xFt !== after?.xFt || before?.yFt !== after?.yFt) {
        setHistory((h) => [...h.slice(-20), startItems]);
        setFuture([]);
      }
    }
    dragStartItemsRef.current = null;
    setDraggingId(null);
  };

  const addItem = (libItem) => {
    const newItem = {
      id: 'obj-' + Date.now(),
      type: libItem.type,
      name: libItem.name,
      category: libItem.category,
      xFt: Number(Math.max(1, roomLengthFt / 2 - libItem.wFt / 2).toFixed(1)),
      yFt: Number(Math.max(1, roomWidthFt / 2 - libItem.dFt / 2).toFixed(1)),
      wFt: libItem.wFt,
      dFt: libItem.dFt,
      hFt: libItem.hFt,
      rot: 0,
      color: libItem.color
    };
    commitItems([...items, newItem]);
    setSelectedId(newItem.id);
  };

  const duplicateSelected = () => {
    if (!selectedItem) return;
    const copy = { ...selectedItem, id: 'obj-' + Date.now(), xFt: selectedItem.xFt + 1, yFt: selectedItem.yFt + 1 };
    commitItems([...items, copy]);
    setSelectedId(copy.id);
  };

  const updateSelected = (patch) => {
    if (!selectedId) return;
    commitItems(items.map((i) => (i.id === selectedId ? { ...i, ...patch } : i)));
  };

  const deleteSelected = () => {
    if (!selectedId) return;
    commitItems(items.filter((i) => i.id !== selectedId));
    setSelectedId(null);
  };

  const handleUnderlayUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setUnderlayUrl(reader.result);
    reader.readAsDataURL(file);
  };

  const buildPayload = () => ({
    ...(initialLayout || {}),
    roomLengthFt: Number(roomLengthFt),
    roomWidthFt: Number(roomWidthFt),
    roomLengthMm: Math.round(Number(roomLengthFt) * FT_TO_MM),
    roomWidthMm: Math.round(Number(roomWidthFt) * FT_TO_MM),
    wallHeightFt: Number(wallHeightFt),
    wallHeightMm: Math.round(Number(wallHeightFt) * FT_TO_MM),
    wallThicknessMm: Number(wallThicknessMm),
    unitSystem,
    wallColor,
    floorColor,
    underlayUrl,
    items: items.map((it) => ({
      ...it,
      wMm: Math.round(Number(it.wFt || 0) * FT_TO_MM),
      dMm: Math.round(Number(it.dFt || 0) * FT_TO_MM),
      hMm: Math.round(Number(it.hFt || 0) * FT_TO_MM)
    }))
  });

  const triggerSave = async () => {
    if (!onSaveLayout) return;
    setSaving(true);
    try {
      await onSaveLayout(buildPayload(), versionTitle || `${room?.name || 'Room'} Layout`);
    } finally {
      setSaving(false);
    }
  };

  const visibleItems = items.filter((i) => activeLayer === 'All' || i.category === activeLayer);

  return (
    <div className="studio-shell">
      {/* LEFT LIBRARY & LAYERS */}
      <div className="studio-panel">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
            Object Library
          </span>
          <span className="badge badge-bronze">{items.length} placed</span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, overflowY: 'auto', maxHeight: 380 }}>
          {OBJECT_LIBRARY.map((lib) => {
            const Icon = lib.icon;
            return (
              <button
                key={lib.name}
                className="btn btn-secondary btn-sm"
                style={{ justifyContent: 'flex-start', padding: '0 10px', height: 34 }}
                onClick={() => addItem(lib)}
                disabled={readOnly}
              >
                <span style={{ width: 18, height: 18, borderRadius: 4, background: lib.color, color: '#FFF', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <Icon size={11} />
                </span>
                <span style={{ flex: 1, textAlign: 'left', overflow: 'hidden', textOverflow: 'ellipsis' }}>{lib.name}</span>
                <small style={{ color: 'var(--text-subtle)' }}>{lib.wFt}×{lib.dFt}′</small>
              </button>
            );
          })}
        </div>

        <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
          <div style={{ fontSize: 11.5, fontWeight: 700, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
            <Layers size={13} /> Layers Filter
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
            {['All', 'Structure', 'Furniture', 'Carpentry', 'Opening', 'Lighting', 'MEP'].map((lyr) => (
              <button
                key={lyr}
                className={`btn btn-sm ${activeLayer === lyr ? 'btn-primary' : 'btn-secondary'}`}
                style={{ height: 26, fontSize: 11, padding: '0 8px' }}
                onClick={() => setActiveLayer(lyr)}
              >
                {lyr}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* CENTER INTERACTIVE CANVAS */}
      <div className="studio-canvas-wrap">
        <div className="studio-toolbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <strong style={{ fontSize: 13.5 }}>{room?.name || 'Floor Plan Canvas'}</strong>
            <span className="badge badge-neutral">
              {fmtDim(roomLengthFt, unitSystem)} × {fmtDim(roomWidthFt, unitSystem)} ({(roomLengthFt * roomWidthFt).toFixed(0)} sqft)
            </span>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setUnitSystem((u) => (u === 'mm' ? 'ft' : 'mm'))}
              title="Toggle Millimetres / Feet-Inches"
            >
              Units: {unitSystem === 'mm' ? 'mm' : 'ft'}
            </button>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11.5, color: 'var(--text-subtle)' }}>
              Wall:
              <input
                type="number"
                min={75}
                max={450}
                step={25}
                value={wallThicknessMm}
                onChange={(e) => setWallThicknessMm(Number(e.target.value || 150))}
                style={{ width: 58, height: 26, fontSize: 11.5, padding: '0 6px', borderRadius: 6, border: '1px solid var(--border)' }}
              />
              mm
            </label>
            <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }} title="Upload Reference Floor Plan Underlay">
              <ImagePlus size={13} /> Underlay
              <input type="file" accept="image/*" hidden onChange={handleUnderlayUpload} />
            </label>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button className="btn-icon" style={{ width: 32, height: 32 }} onClick={undo} disabled={!history.length} title="Undo">
              <Undo2 size={14} />
            </button>
            <button className="btn-icon" style={{ width: 32, height: 32 }} onClick={redo} disabled={!future.length} title="Redo">
              <Redo2 size={14} />
            </button>
            <button
              className={`btn btn-sm ${snapEnabled ? 'btn-bronze' : 'btn-secondary'}`}
              onClick={() => setSnapEnabled(!snapEnabled)}
              title="Toggle 0.5 ft Grid Snap"
            >
              Snap
            </button>
            <button className="btn-icon" style={{ width: 32, height: 32 }} onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.1).toFixed(1))))} title="Zoom Out">
              <ZoomOut size={14} />
            </button>
            <button className="btn-icon" style={{ width: 32, height: 32 }} onClick={() => setZoom((z) => Math.min(1.6, Number((z + 0.1).toFixed(1))))} title="Zoom In">
              <ZoomIn size={14} />
            </button>
            {onSwitchTo3D && (
              <button className="btn btn-secondary btn-sm" onClick={() => onSwitchTo3D(buildPayload())}>
                <Box size={14} /> View in 3D
              </button>
            )}
            {!readOnly && (
              <button className="btn btn-primary btn-sm" onClick={triggerSave} disabled={saving}>
                <Save size={14} /> {saving ? 'Saving...' : 'Save Version'}
              </button>
            )}
          </div>
        </div>

        {/* Canvas Workspace */}
        <div
          style={{
            flex: 1,
            background: '#F4F2EC',
            overflow: 'auto',
            padding: 36,
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'flex-start'
          }}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onClick={() => setSelectedId(null)}
        >
          <div
            ref={canvasRef}
            style={{
              position: 'relative',
              width: roomLengthFt * PX_PER_FT * zoom,
              height: roomWidthFt * PX_PER_FT * zoom,
              backgroundColor: floorColor,
              backgroundImage: `linear-gradient(to right, rgba(37,37,34,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(37,37,34,0.08) 1px, transparent 1px)`,
              backgroundSize: `${PX_PER_FT * zoom}px ${PX_PER_FT * zoom}px`,
              border: '6px solid #252522',
              boxShadow: 'var(--shadow-md)',
              userSelect: 'none',
              flexShrink: 0
            }}
          >
            {underlayUrl && (
              <img
                src={underlayUrl}
                alt="Floor plan underlay"
                style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain', opacity: 0.45, pointerEvents: 'none' }}
              />
            )}

            {/* Room Dimension Callouts */}
            <div style={{ position: 'absolute', top: -24, left: '50%', transform: 'translateX(-50%)', fontSize: 11, fontWeight: 700, background: 'var(--white)', padding: '1px 8px', borderRadius: 4, border: '1px solid var(--border)' }}>
              {roomLengthFt} ft
            </div>
            <div style={{ position: 'absolute', left: -34, top: '50%', transform: 'translateY(-50%) rotate(-90deg)', fontSize: 11, fontWeight: 700, background: 'var(--white)', padding: '1px 8px', borderRadius: 4, border: '1px solid var(--border)' }}>
              {roomWidthFt} ft
            </div>

            {visibleItems.map((item) => {
              const isSelected = item.id === selectedId;
              return (
                <div
                  key={item.id}
                  onPointerDown={(e) => handlePointerDown(e, item)}
                  style={{
                    position: 'absolute',
                    left: item.xFt * PX_PER_FT * zoom,
                    top: item.yFt * PX_PER_FT * zoom,
                    width: item.wFt * PX_PER_FT * zoom,
                    height: item.dFt * PX_PER_FT * zoom,
                    background: item.color,
                    border: isSelected ? '2px solid #FFF' : '1px solid rgba(255,255,255,0.45)',
                    outline: isSelected ? '2px solid var(--bronze)' : 'none',
                    borderRadius: 4,
                    transform: `rotate(${item.rot || 0}deg)`,
                    cursor: readOnly ? 'pointer' : 'move',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: '#FFF',
                    fontSize: 10.5,
                    fontWeight: 600,
                    textAlign: 'center',
                    padding: 2,
                    boxShadow: '0 3px 8px rgba(0,0,0,0.2)',
                    zIndex: isSelected ? 20 : 5,
                    overflow: 'hidden'
                  }}
                >
                  <span style={{ lineHeight: 1.1 }}>{item.name}</span>
                  <small style={{ fontSize: 9, opacity: 0.85 }}>{item.wFt}′×{item.dFt}′</small>
                </div>
              );
            })}
          </div>
        </div>

        {/* Bottom Status Bar */}
        <div style={{ padding: '8px 16px', background: 'var(--white)', borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--text-subtle)' }}>
          <span>Grid: 1 sq = 1.0 ft · Snap: {snapEnabled ? '0.5 ft ON' : 'OFF'} · Saved Versions: {designs.length}</span>
          <span>Zoom: {Math.round(zoom * 100)}%</span>
        </div>
      </div>

      {/* RIGHT INSPECTOR PANEL */}
      <div className="studio-panel">
        <span style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
          {selectedItem ? 'Object Properties' : 'Room Geometry & Finishes'}
        </span>

        {selectedItem ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <label className="form-label">Label</label>
              <input className="form-input" value={selectedItem.name} onChange={(e) => updateSelected({ name: e.target.value })} />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <div>
                <label className="form-label">Width (ft)</label>
                <input type="number" step="0.5" min="0.5" className="form-input" value={selectedItem.wFt} onChange={(e) => updateSelected({ wFt: Number(e.target.value) })} />
              </div>
              <div>
                <label className="form-label">Depth (ft)</label>
                <input type="number" step="0.5" min="0.4" className="form-input" value={selectedItem.dFt} onChange={(e) => updateSelected({ dFt: Number(e.target.value) })} />
              </div>
              <div>
                <label className="form-label">Pos X (ft)</label>
                <input type="number" step="0.5" className="form-input" value={selectedItem.xFt} onChange={(e) => updateSelected({ xFt: Number(e.target.value) })} />
              </div>
              <div>
                <label className="form-label">Pos Y (ft)</label>
                <input type="number" step="0.5" className="form-input" value={selectedItem.yFt} onChange={(e) => updateSelected({ yFt: Number(e.target.value) })} />
              </div>
            </div>

            <div>
              <label className="form-label">Finish / Swatch Colour</label>
              <input type="color" className="form-input" style={{ height: 38, padding: 4 }} value={selectedItem.color} onChange={(e) => updateSelected({ color: e.target.value })} />
            </div>

            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn btn-secondary btn-sm" style={{ flex: 1 }} onClick={() => updateSelected({ rot: ((selectedItem.rot || 0) + 45) % 360 })}>
                <RotateCw size={13} /> Rotate ({selectedItem.rot || 0}°)
              </button>
              <button className="btn btn-secondary btn-sm" onClick={duplicateSelected} title="Duplicate">
                <Copy size={13} />
              </button>
            </div>

            <button className="btn btn-secondary btn-sm" style={{ color: 'var(--danger)', borderColor: '#E5B4B4' }} onClick={deleteSelected}>
              <Trash2 size={13} /> Remove Element
            </button>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <div>
                <label className="form-label">Length (ft)</label>
                <input type="number" min="6" max="50" className="form-input" value={roomLengthFt} onChange={(e) => setRoomLengthFt(Number(e.target.value))} />
              </div>
              <div>
                <label className="form-label">Width (ft)</label>
                <input type="number" min="6" max="50" className="form-input" value={roomWidthFt} onChange={(e) => setRoomWidthFt(Number(e.target.value))} />
              </div>
            </div>

            <div>
              <label className="form-label">Ceiling Height (ft)</label>
              <input type="number" min="8" max="20" className="form-input" value={wallHeightFt} onChange={(e) => setWallHeightFt(Number(e.target.value))} />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <div>
                <label className="form-label">Wall Paint</label>
                <input type="color" className="form-input" style={{ height: 36, padding: 3 }} value={wallColor} onChange={(e) => setWallColor(e.target.value)} />
              </div>
              <div>
                <label className="form-label">Floor Tone</label>
                <input type="color" className="form-input" style={{ height: 36, padding: 3 }} value={floorColor} onChange={(e) => setFloorColor(e.target.value)} />
              </div>
            </div>

            <div>
              <label className="form-label">Version Label</label>
              <input className="form-input" placeholder="e.g. Revised Sofa Zoning v2" value={versionTitle} onChange={(e) => setVersionTitle(e.target.value)} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
