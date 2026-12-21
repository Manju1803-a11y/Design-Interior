import React, { useState, useEffect, useCallback } from 'react';
import {
  Compass, Box, Layers, Calculator, FileSpreadsheet, Save, Plus, Copy, Trash2,
  RotateCw, AlertCircle, CheckCircle2, Palette, Sliders, Home
} from 'lucide-react';
import TwoDStudio from '../components/TwoDStudio';
import ThreeCanvas from '../components/ThreeCanvas';
import { PageHeader, formatINR } from '../components/UI';

const FURNITURE_PRESETS = [
  { type: 'wardrobe', name: 'Sliding Wardrobe', category: 'Carpentry', wFt: 7.0, dFt: 2.0, hFt: 7.5, color: '#8D714D', accentColor: '#D4A76A', textureType: 'wood', accentTextureType: 'metal' },
  { type: 'kitchen', name: 'Modular Kitchen', category: 'Carpentry', wFt: 9.0, dFt: 2.2, hFt: 3.0, color: '#6E7763', accentColor: '#EFECE6', textureType: 'laminate', accentTextureType: 'quartz' },
  { type: 'sofa', name: 'Sofa', category: 'Furniture', wFt: 7.0, dFt: 3.0, hFt: 2.8, color: '#89917D', accentColor: '#242321', textureType: 'fabric', accentTextureType: 'wood' },
  { type: 'bed', name: 'Bed', category: 'Furniture', wFt: 6.5, dFt: 7.0, hFt: 3.2, color: '#585751', accentColor: '#242321', textureType: 'fabric', accentTextureType: 'wood' },
  { type: 'tv', name: 'Media Console', category: 'Carpentry', wFt: 7.5, dFt: 1.5, hFt: 1.8, color: '#242321', accentColor: '#D4A76A', textureType: 'wood', accentTextureType: 'metal' },
  { type: 'table', name: 'Coffee Table', category: 'Furniture', wFt: 4.0, dFt: 2.2, hFt: 1.4, color: '#D6CEC0', accentColor: '#D4A76A', textureType: 'marble', accentTextureType: 'metal' },
  { type: 'light', name: 'Floor Lamp', category: 'Lighting', wFt: 1.4, dFt: 1.4, hFt: 6.0, color: '#F3D299', accentColor: '#D4A76A', textureType: 'fabric', accentTextureType: 'metal' }
];

const TEXTURE_ROTATION_ANGLES = [0, 45, 90, 180, 270, 360];

function makeUniqueId() {
  return `obj-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

function normalizeItem(it) {
  return {
    ...it,
    xFt: Number(it.xFt ?? 2),
    yFt: Number(it.yFt ?? 2),
    wFt: Number(it.wFt ?? 4),
    dFt: Number(it.dFt ?? 2),
    hFt: Number(it.hFt ?? 3),
    rot: Number(it.rotY ?? it.rot ?? 0),
    rotX: Number(it.rotX ?? 0),
    rotY: Number(it.rotY ?? it.rot ?? 0),
    rotZ: Number(it.rotZ ?? 0),
    textureType: it.textureType || 'wood',
    textureRotation: Number(it.textureRotation ?? 0),
    textureScale: Number(it.textureScale ?? 1),
    roughness: it.roughness ?? 0.55,
    metalness: it.metalness ?? 0.05,
    bumpStrength: it.bumpStrength ?? 0.25,
    normalMap: Boolean(it.normalMap),
    opacity: it.opacity ?? 1,
    thicknessMm: Number(it.thicknessMm ?? 18)
  };
}

function normalizeLayout(raw, room) {
  return {
    ...(raw || {}),
    roomId: raw?.roomId || room?.id || null,
    roomName: raw?.roomName || room?.name || 'Living Lounge',
    roomLengthFt: Number(raw?.roomLengthFt || room?.lengthFt || 18),
    roomWidthFt: Number(raw?.roomWidthFt || room?.widthFt || 14),
    wallHeightFt: Number(raw?.wallHeightFt || raw?.roomHeightFt || room?.heightFt || 10),
    wallColor: raw?.wallColor || room?.wallColor || '#F7F5F0',
    wallTexture: raw?.wallTexture || 'paint',
    wallTextureRotation: Number(raw?.wallTextureRotation || 0),
    floorColor: raw?.floorColor || room?.floorColor || '#C89D66',
    floorTexture: raw?.floorTexture || 'tile',
    floorTextureRotation: Number(raw?.floorTextureRotation || 0),
    floorTextureScale: Number(raw?.floorTextureScale || 1),
    items: Array.isArray(raw?.items)
      ? raw.items.map(normalizeItem)
      : [
          normalizeItem({ id: 'obj-1', type: 'sofa', name: 'Sofa', category: 'Furniture', xFt: 5.0, yFt: 8.5, wFt: 7.0, dFt: 3.0, hFt: 2.8, rotY: 0, color: '#89917D', textureType: 'fabric' }),
          normalizeItem({ id: 'obj-2', type: 'wardrobe', name: 'Sliding Wardrobe', category: 'Carpentry', xFt: 0.5, yFt: 1.5, wFt: 7.0, dFt: 2.0, hFt: 7.5, rotY: 0, color: '#8D714D', textureType: 'wood' })
        ]
  };
}

export default function DesignStudioPage({ activeProject, initialMode = '2D', api, notify, onNavigate }) {
  const [mode, setMode] = useState(initialMode);
  const [fullProj, setFullProj] = useState(activeProject);
  const [activeRoomId, setActiveRoomId] = useState(null);
  const [liveLayout, setLiveLayout] = useState(null);
  const [materials, setMaterials] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [activeSurface, setActiveSurface] = useState('primary'); // primary | accent
  const [qtyPreview, setQtyPreview] = useState(null);

  const [busyExport, setBusyExport] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [lastSavedAt, setLastSavedAt] = useState('');

  // Create New Room form state
  const [showNewRoomForm, setShowNewRoomForm] = useState(false);
  const [newRoomName, setNewRoomName] = useState('');
  const [newRoomL, setNewRoomL] = useState(20);
  const [newRoomW, setNewRoomW] = useState(15);
  const [newRoomH, setNewRoomH] = useState(11);

  // Module 7: AI Interior Design Generator state
  const [showAiGen, setShowAiGen] = useState(false);
  const [aiStyle, setAiStyle] = useState('Organic Modern');
  const [aiPkgTier, setAiPkgTier] = useState('Standard');
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiVariations, setAiVariations] = useState([]);
  const [aiCommand, setAiCommand] = useState('');
  const [applyingAiCmd, setApplyingAiCmd] = useState(false);
  const [darkWorkspace, setDarkWorkspace] = useState(false);

  const handleApplyAiCommand = async (e) => {
    e?.preventDefault();
    if (!fullProj?.id || !aiCommand.trim() || !api) return;
    setApplyingAiCmd(true);
    try {
      const res = await api('/api/design/apply-instruction', {
        method: 'POST',
        body: JSON.stringify({
          projectId: fullProj.id,
          roomId: activeRoomId || null,
          instruction: aiCommand.trim()
        })
      });
      if (res.canvasData) {
        const nextLayout = normalizeLayout(res.canvasData, activeRoom);
        setLiveLayout(nextLayout);
        recalculate(nextLayout, fullProj.id);
      }
      setAiCommand('');
      if (notify) notify(`Applied to 2D/3D (v${res.version}): ${res.changes?.join('; ')}`);
    } catch (err) {
      if (notify) notify(err.message, 'error');
    } finally {
      setApplyingAiCmd(false);
    }
  };

  const handleUndoDesignVersion = async () => {
    if (!fullProj?.id || !api) return;
    try {
      const res = await api(`/api/design/undo/${fullProj.id}`, { method: 'POST', body: '{}' });
      if (res.canvasData) {
        const nextLayout = normalizeLayout(res.canvasData, activeRoom);
        setLiveLayout(nextLayout);
        recalculate(nextLayout, fullProj.id);
      }
      if (notify) notify('Reverted to previous 2D/3D design version.');
    } catch (err) {
      if (notify) notify(err.message, 'error');
    }
  };

  const handleGenerateAiDesign = async () => {
    if (!fullProj?.id || !api) return;
    setAiGenerating(true);
    try {
      const res = await api('/api/design/generate', {
        method: 'POST',
        body: JSON.stringify({
          projectId: fullProj.id,
          roomId: activeRoomId || null,
          designStyle: aiStyle,
          packageTier: aiPkgTier,
          variationsCount: 3
        })
      });
      setAiVariations(res.variations || []);
      if (res.variations?.[0]?.canvasData) {
        const nextLayout = normalizeLayout(res.variations[0].canvasData, activeRoom);
        setLiveLayout(nextLayout);
        recalculate(nextLayout, fullProj.id);
      }
      if (notify) notify(`Generated ${res.variations?.length || 0} ${aiStyle} interior design variations!`);
    } catch (err) {
      if (notify) notify(err.message, 'error');
    } finally {
      setAiGenerating(false);
    }
  };

  const handleApproveVariation = async (designId, status) => {
    try {
      const upd = await api(`/api/design/${designId}/approve`, {
        method: 'POST',
        body: JSON.stringify({ status })
      });
      setAiVariations((prev) => prev.map((v) => (v.id === designId ? { ...v, status: upd.status } : v)));
      if (notify) notify(`Design variation ${status.toLowerCase()}.`);
    } catch (err) {
      if (notify) notify(err.message, 'error');
    }
  };

  useEffect(() => { setMode(initialMode); }, [initialMode]);

  const recalculate = useCallback(async (layout, projectId) => {
    const pid = projectId || fullProj?.id;
    if (!pid || !api) return;
    try {
      const q = await api(`/api/projects/${pid}/calculate-quantities`, {
        method: 'POST',
        body: JSON.stringify({ items: layout?.items || [] })
      });
      setQtyPreview(q);
    } catch (err) {
      setLoadError((prev) => prev || `Quantity preview warning: ${err.message}`);
    }
  }, [api, fullProj?.id]);

  const loadStudio = useCallback(async (preferredRoomId = null) => {
    if (!activeProject?.id || !api) return;
    setLoadError('');
    try {
      const [proj, mats] = await Promise.all([
        api(`/api/projects/${activeProject.id}`),
        api('/api/materials')
      ]);
      setFullProj(proj);
      setMaterials(Array.isArray(mats) ? mats : []);

      const rooms = proj.rooms || [];
      const chosenRoom = preferredRoomId
        ? rooms.find((r) => r.id === preferredRoomId) || rooms[0]
        : rooms.find((r) => r.id === proj.designs?.[0]?.roomId) || rooms[0] || null;
      setActiveRoomId(chosenRoom?.id || null);

      const matchingDesign = chosenRoom
        ? proj.designs?.find((d) => d.roomId === chosenRoom.id) || proj.designs?.[0]
        : proj.designs?.[0];

      const layout = normalizeLayout(matchingDesign?.canvasData, chosenRoom);
      setLiveLayout(layout);
      setSelectedId(layout.items?.[0]?.id || null);
      await recalculate(layout, proj.id);
    } catch (err) {
      setLoadError(err.message || 'Failed to load Design Studio');
    }
  }, [activeProject?.id, api, recalculate]);

  useEffect(() => { loadStudio(); }, [activeProject?.id]);

  const handleSelectRoom = (roomId) => {
    const room = (fullProj?.rooms || []).find((r) => r.id === roomId);
    if (!room) return;
    setActiveRoomId(room.id);
    const roomDesign = (fullProj?.designs || []).find((d) => d.roomId === room.id);
    const next = normalizeLayout(
      roomDesign?.canvasData || {
        roomId: room.id,
        roomName: room.name,
        roomLengthFt: room.lengthFt,
        roomWidthFt: room.widthFt,
        wallHeightFt: room.heightFt,
        wallColor: room.wallColor,
        floorColor: room.floorColor,
        floorTexture: 'tile',
        items: []
      },
      room
    );
    setLiveLayout(next);
    setSelectedId(next.items?.[0]?.id || null);
    recalculate(next);
  };

  const handleCreateRoom = async (e) => {
    e.preventDefault();
    if (!fullProj?.id || !newRoomName.trim()) return;
    setSaveError('');
    try {
      const created = await api(`/api/projects/${fullProj.id}/rooms`, {
        method: 'POST',
        body: JSON.stringify({
          name: newRoomName.trim(),
          roomType: 'Custom Studio Room',
          lengthFt: Number(newRoomL || 18),
          widthFt: Number(newRoomW || 14),
          heightFt: Number(newRoomH || 10)
        })
      });
      const updatedProj = { ...fullProj, rooms: [...(fullProj.rooms || []), created] };
      setFullProj(updatedProj);
      setActiveRoomId(created.id);
      const freshLayout = normalizeLayout({
        roomId: created.id,
        roomName: created.name,
        roomLengthFt: created.lengthFt,
        roomWidthFt: created.widthFt,
        wallHeightFt: created.heightFt,
        wallColor: created.wallColor || '#F7F5F0',
        floorColor: created.floorColor || '#C89D66',
        floorTexture: 'tile',
        items: []
      }, created);
      setLiveLayout(freshLayout);
      setSelectedId(null);
      setShowNewRoomForm(false);
      setNewRoomName('');
      if (notify) notify(`Room "${created.name}" created (${created.lengthFt}×${created.widthFt}×${created.heightFt} ft).`);
    } catch (err) {
      setSaveError(err.message || 'Failed to create room');
      if (notify) notify(err.message, 'error');
    }
  };

  const updateLayout = (patch) => {
    setLiveLayout((prev) => {
      const next = { ...(prev || {}), ...patch };
      return next;
    });
  };

  const updateSelectedItem = (patch) => {
    if (!liveLayout || !selectedId) return;
    const nextItems = (liveLayout.items || []).map((it) => {
      if (it.id !== selectedId) return it;
      const merged = { ...it, ...patch };
      // Keep legacy `rot` synchronized with `rotY`
      if (patch.rotY !== undefined) merged.rot = Number(patch.rotY);
      else if (patch.rot !== undefined) merged.rotY = Number(patch.rot);
      return merged;
    });
    const nextLayout = { ...liveLayout, items: nextItems };
    setLiveLayout(nextLayout);
    recalculate(nextLayout);
  };

  const addPresetTo3D = (preset) => {
    const newItem = normalizeItem({
      ...preset,
      id: makeUniqueId(),
      xFt: Number((2 + ((liveLayout?.items?.length || 0) % 4) * 1.5).toFixed(1)),
      yFt: Number((2 + ((liveLayout?.items?.length || 0) % 3) * 1.5).toFixed(1)),
      rot: 0,
      rotX: 0,
      rotY: 0,
      rotZ: 0
    });
    const base = liveLayout || normalizeLayout(null, fullProj?.rooms?.[0]);
    const nextLayout = { ...base, items: [...(base.items || []), newItem] };
    setLiveLayout(nextLayout);
    setSelectedId(newItem.id);
    recalculate(nextLayout);
  };

  const duplicateSelected = () => {
    if (!selectedItem || !liveLayout) return;
    // Deep clone so duplicated item is 100% independent
    const copy = normalizeItem({
      ...JSON.parse(JSON.stringify(selectedItem)),
      id: makeUniqueId(),
      name: `${selectedItem.name} (Copy)`,
      xFt: Number(((selectedItem.xFt || 0) + 1.5).toFixed(2)),
      yFt: Number(((selectedItem.yFt || 0) + 1.5).toFixed(2))
    });
    const nextLayout = { ...liveLayout, items: [...liveLayout.items, copy] };
    setLiveLayout(nextLayout);
    setSelectedId(copy.id);
    recalculate(nextLayout);
  };

  const deleteSelected = () => {
    if (!selectedItem || !liveLayout) return;
    const nextItems = liveLayout.items.filter((i) => i.id !== selectedItem.id);
    const nextLayout = { ...liveLayout, items: nextItems };
    setLiveLayout(nextLayout);
    setSelectedId(nextItems[0]?.id || null);
    recalculate(nextLayout);
  };

  const handleSave = async (canvasData, title) => {
    if (!fullProj?.id) return;
    setSaving(true);
    setSaveError('');
    try {
      const targetRoomId = activeRoomId || fullProj.rooms?.[0]?.id || null;
      const raw = canvasData || liveLayout;
      const dataToSave = {
        ...raw,
        roomId: targetRoomId,
        roomLengthFt: Number(raw.roomLengthFt || 18),
        roomWidthFt: Number(raw.roomWidthFt || 14),
        wallHeightFt: Number(raw.wallHeightFt || raw.roomHeightFt || 10)
      };
      setLiveLayout(dataToSave);

      // 1. Persist DesignVersion (+ linked Room dimension sync on backend)
      const savedDesign = await api(`/api/projects/${fullProj.id}/designs`, {
        method: 'POST',
        body: JSON.stringify({
          roomId: targetRoomId,
          title: title || `${dataToSave.roomName || '3D Studio'} Revision`,
          canvasData: dataToSave,
          status: 'SUBMITTED'
        })
      });

      // 2. Sync DesignComponents for BOM/BOQ/Excel engine
      await api(`/api/projects/${fullProj.id}/components/sync`, {
        method: 'POST',
        body: JSON.stringify({ items: dataToSave.items || [] })
      });

      setFullProj((prev) => prev ? {
        ...prev,
        designs: [savedDesign, ...(prev.designs || [])]
      } : prev);
      setLastSavedAt(new Date().toLocaleTimeString());
      if (notify) notify('2D/3D layout, PBR materials & geometry components saved and synced!');
      recalculate(dataToSave);
      return savedDesign;
    } catch (err) {
      setSaveError(err.message || 'Save & Sync failed. Check your connection and retry.');
      if (notify) notify(err.message || 'Save failed', 'error');
      return null;
    } finally {
      setSaving(false);
    }
  };

  const triggerGenerateBom = async () => {
    try {
      await api(`/api/projects/${fullProj.id}/components/sync`, { method: 'POST', body: JSON.stringify({ items: liveLayout?.items || [] }) });
      const res = await api(`/api/projects/${fullProj.id}/bom/generate`, { method: 'POST', body: JSON.stringify({ items: liveLayout?.items || [] }) });
      notify(`BOM v${res.revision} generated (${res.items.length} material lines)!`);
      if (onNavigate) onNavigate('BOQ & BOM');
    } catch (err) { notify(err.message, 'error'); }
  };

  const triggerGenerateBoq = async () => {
    try {
      await api(`/api/projects/${fullProj.id}/components/sync`, { method: 'POST', body: JSON.stringify({ items: liveLayout?.items || [] }) });
      const res = await api(`/api/projects/${fullProj.id}/boq/generate`, { method: 'POST', body: JSON.stringify({ items: liveLayout?.items || [] }) });
      notify(`BOQ v${res.revision} generated (${res.items.length} work items)!`);
      if (onNavigate) onNavigate('BOQ & BOM');
    } catch (err) { notify(err.message, 'error'); }
  };

  const downloadExcelWorkbook = async () => {
    if (!fullProj?.id) return;
    setBusyExport(true);
    try {
      const token = localStorage.getItem('token');
      const base = import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://localhost:4000' : '');
      const res = await fetch(`${base}/api/projects/${fullProj.id}/export/excel`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) throw new Error('Excel export failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `DEZINE_STREET_${fullProj.projectNumber}_Workbook.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
      notify('12-Sheet Microsoft Excel (.xlsx) workbook downloaded!');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setBusyExport(false);
    }
  };

  if (!activeProject) {
    return <div className="card" style={{ textAlign: 'center', padding: 48 }}>Select a project from the top bar to open the 2D/3D Design Studio.</div>;
  }

  const selectedItem = (liveLayout?.items || []).find((i) => i.id === selectedId) || null;
  const selectedMat = materials.find((m) => m.id === (activeSurface === 'accent' ? selectedItem?.accentMaterialId : selectedItem?.materialId));
  const activeRoom = (fullProj?.rooms || []).find((r) => r.id === activeRoomId) || fullProj?.rooms?.[0];

  const applyCatalogMaterial = (matId) => {
    const mat = materials.find((m) => m.id === matId);
    if (!mat) {
      if (activeSurface === 'accent') updateSelectedItem({ accentMaterialId: '' });
      else updateSelectedItem({ materialId: '' });
      return;
    }
    if (activeSurface === 'accent') {
      updateSelectedItem({
        accentMaterialId: mat.id,
        accentColor: mat.swatchColor || selectedItem?.accentColor || '#242321',
        accentTextureType: mat.textureType || 'metal'
      });
    } else {
      updateSelectedItem({
        materialId: mat.id,
        color: mat.swatchColor || selectedItem?.color,
        textureType: mat.textureType || 'wood',
        finishName: mat.finish,
        thicknessMm: mat.thicknessMm || 18
      });
    }
  };

  return (
    <div className="ds-fade-in">
      <PageHeader
        title={mode === '3D' ? '3D PBR Visualization & Material Studio' : '2D Spatial Floor Plan Studio'}
        subtitle={`Synced geometry, PBR textures, independent rotation & real-time quantity engine for ${activeProject.name}`}
        actions={
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            {lastSavedAt && (
              <span data-testid="studio-saved-indicator" style={{ fontSize: 12, color: 'var(--success)', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <CheckCircle2 size={13} /> Saved {lastSavedAt}
              </span>
            )}
            <div style={{ display: 'flex', border: '1px solid var(--border)', borderRadius: 10, overflow: 'hidden', flexWrap: 'wrap' }}>
              <button type="button" className={`btn btn-sm ${mode === '2D' ? 'btn-primary' : 'btn-secondary'}`} style={{ border: 'none', borderRadius: 0 }} onClick={() => setMode('2D')}>
                <Compass size={14} /> 2D DESIGN
              </button>
              <button type="button" data-testid="switch-to-3d-btn" className={`btn btn-sm ${mode === '3D' ? 'btn-gradient' : 'btn-secondary'}`} style={{ border: 'none', borderRadius: 0 }} onClick={() => setMode('3D')}>
                <Box size={14} /> 3D DESIGN
              </button>
              {onNavigate && (
                <>
                  <button type="button" className="btn btn-sm btn-secondary" style={{ border: 'none', borderRadius: 0 }} onClick={() => onNavigate('Materials')}>MATERIALS</button>
                  <button type="button" className="btn btn-sm btn-secondary" style={{ border: 'none', borderRadius: 0 }} onClick={() => onNavigate('BOQ & BOM')}>BOM & BOQ</button>
                  <button type="button" className="btn btn-sm btn-secondary" style={{ border: 'none', borderRadius: 0 }} onClick={() => onNavigate('Cost Estimation')}>COST ESTIMATION</button>
                </>
              )}
            </div>
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleUndoDesignVersion} title="Undo last saved 2D/3D version">
              <RotateCw size={13} style={{ transform: 'scaleX(-1)' }} /> Undo Version
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setDarkWorkspace((d) => !d)}>
              {darkWorkspace ? 'Light Studio' : 'Dark Studio'}
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setShowAiGen((v) => !v)}>
              <Palette size={14} /> AI Design Generator
            </button>
            <button
              type="button"
              data-testid="studio-save-sync-btn"
              className="btn btn-primary btn-sm"
              disabled={saving}
              onClick={() => handleSave(liveLayout, `Studio Sync ${new Date().toLocaleTimeString()}`)}
            >
              <Save size={14} /> {saving ? 'Saving...' : 'Save & Sync'}
            </button>
          </div>
        }
      />

      {/* Live AI 2D/3D Scene Command Bar */}
      <form
        onSubmit={handleApplyAiCommand}
        className="card"
        style={{
          marginBottom: 14,
          padding: '10px 14px',
          display: 'flex',
          gap: 10,
          alignItems: 'center',
          flexWrap: 'wrap',
          background: darkWorkspace ? '#241912' : 'var(--white)',
          color: darkWorkspace ? '#FAF8F5' : 'var(--text-main)',
          border: '1px solid var(--sage)'
        }}
      >
        <strong style={{ fontSize: 12.5, whiteSpace: 'nowrap', color: '#87A96B' }}>AI 2D/3D Modifier:</strong>
        <input
          className="form-input"
          style={{ flex: 1, minWidth: 240, height: 34, fontSize: 13 }}
          placeholder='e.g. "Change the wall colour to beige", "Replace the existing sofa with an L-shaped sofa", "Add wooden flooring", "Add false ceiling with LED strip"'
          value={aiCommand}
          onChange={(e) => setAiCommand(e.target.value)}
          disabled={applyingAiCmd}
        />
        <button type="submit" className="btn btn-primary btn-sm" disabled={applyingAiCmd || !aiCommand.trim()}>
          {applyingAiCmd ? 'Applying to 3D...' : 'Apply to Live 2D/3D'}
        </button>
      </form>

      {showAiGen && (
        <div className="card" style={{ marginBottom: 16, border: '1px solid #87A96B', background: 'rgba(135,169,107,0.06)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
            <div>
              <strong style={{ fontSize: 14 }}>AI Interior Design Generator (14 Architectural Styles)</strong>
              <div style={{ fontSize: 12, color: 'var(--text-subtle)' }}>Generates 3 real-geometry 2D/3D variations with lighting plan, ceiling design & independent Q1/Q2/Q3 cost.</div>
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <select className="input" style={{ width: 175, height: 34 }} value={aiStyle} onChange={(e) => setAiStyle(e.target.value)}>
                {['Modern', 'Contemporary', 'Minimalist', 'Scandinavian', 'Japandi', 'Luxury', 'Classic', 'Modern Classic', 'Industrial', 'Bohemian', 'Art Deco', 'Traditional Indian', 'Organic Modern', 'Coastal'].map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
              <select className="input" style={{ width: 150, height: 34 }} value={aiPkgTier} onChange={(e) => setAiPkgTier(e.target.value)}>
                <option value="Standard">Q1 — Standard</option>
                <option value="Premium">Q2 — Premium</option>
                <option value="Luxury">Q3 — Luxury</option>
              </select>
              <button type="button" className="btn btn-primary btn-sm" onClick={handleGenerateAiDesign} disabled={aiGenerating}>
                {aiGenerating ? 'Generating 3 Variations...' : 'Generate Variations'}
              </button>
            </div>
          </div>
          {aiVariations.length > 0 && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
              {aiVariations.map((v) => (
                <div key={v.id} style={{ padding: 12, borderRadius: 10, background: '#FFF', border: '1px solid var(--border)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                    <strong style={{ fontSize: 12.5 }}>{v.variationLabel || v.title}</strong>
                    <span className={`badge ${v.status === 'APPROVED' ? 'badge-success' : v.status === 'REJECTED' ? 'badge-danger' : 'badge-neutral'}`}>{v.status}</span>
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-subtle)', marginBottom: 6 }}>
                    Est. Cost: <strong>{formatINR(v.estimatedCost || 0)}</strong> · {v.canvasData?.items?.length || 0} objects
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      style={{ fontSize: 11, height: 26 }}
                      onClick={() => {
                        const nextL = normalizeLayout(v.canvasData, activeRoom);
                        setLiveLayout(nextL);
                        recalculate(nextL, fullProj.id);
                      }}
                    >
                      Load 2D/3D
                    </button>
                    <button type="button" className="btn btn-primary btn-sm" style={{ fontSize: 11, height: 26 }} onClick={() => handleApproveVariation(v.id, 'APPROVED')}>
                      Approve
                    </button>
                    <button type="button" className="btn btn-secondary btn-sm" style={{ fontSize: 11, height: 26 }} onClick={() => handleApproveVariation(v.id, 'REJECTED')}>
                      Reject
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {(saveError || loadError) && (
        <div data-testid="studio-error-banner" style={{ marginBottom: 16, padding: '10px 14px', borderRadius: 10, background: 'var(--danger-bg)', color: 'var(--danger)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13 }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <AlertCircle size={15} /> {saveError || loadError}
          </span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setSaveError(''); setLoadError(''); loadStudio(activeRoomId); }}>Retry</button>
        </div>
      )}

      {mode === '2D' ? (
        <TwoDStudio
          project={fullProj}
          room={activeRoom}
          initialLayout={liveLayout}
          designs={fullProj?.designs || []}
          onSaveLayout={handleSave}
          onSwitchTo3D={(data) => {
            const merged = normalizeLayout(data, activeRoom);
            setLiveLayout(merged);
            setMode('3D');
            recalculate(merged);
          }}
        />
      ) : (
        <div>
          {/* 3-Column Advanced 3D Editor Layout */}
          <div className="grid-12" style={{ marginBottom: 20, alignItems: 'start' }}>
            {/* LEFT PANEL: Room Management, Dimensions, Floor/Wall & Furniture Library */}
            <div className="col-3 card" style={{ padding: 14, maxHeight: 760, overflowY: 'auto' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <h4 style={{ fontSize: 12, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em', display: 'flex', alignItems: 'center', gap: 5 }}>
                  <Home size={13} /> Room & Library
                </h4>
                <button
                  type="button"
                  data-testid="toggle-new-room-btn"
                  className="btn btn-secondary btn-sm"
                  style={{ height: 24, fontSize: 11, padding: '0 8px' }}
                  onClick={() => setShowNewRoomForm(!showNewRoomForm)}
                >
                  <Plus size={11} /> Room
                </button>
              </div>

              {showNewRoomForm && (
                <form onSubmit={handleCreateRoom} data-testid="new-room-form" style={{ padding: 10, background: 'var(--ivory)', borderRadius: 10, marginBottom: 12, border: '1px solid var(--border)' }}>
                  <input
                    className="form-input"
                    data-testid="new-room-name"
                    style={{ height: 30, fontSize: 12, marginBottom: 6 }}
                    placeholder="Room name (e.g. Master Suite)"
                    value={newRoomName}
                    onChange={(e) => setNewRoomName(e.target.value)}
                    required
                  />
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 5, marginBottom: 6 }}>
                    <input type="number" data-testid="new-room-l" className="form-input" style={{ height: 28, fontSize: 11.5 }} value={newRoomL} onChange={(e) => setNewRoomL(Number(e.target.value))} placeholder="L" min={6} />
                    <input type="number" data-testid="new-room-w" className="form-input" style={{ height: 28, fontSize: 11.5 }} value={newRoomW} onChange={(e) => setNewRoomW(Number(e.target.value))} placeholder="W" min={6} />
                    <input type="number" data-testid="new-room-h" className="form-input" style={{ height: 28, fontSize: 11.5 }} value={newRoomH} onChange={(e) => setNewRoomH(Number(e.target.value))} placeholder="H" min={7} />
                  </div>
                  <button type="submit" data-testid="create-room-submit" className="btn btn-primary btn-sm" style={{ width: '100%', height: 28, fontSize: 11.5 }}>Create Room</button>
                </form>
              )}

              {(fullProj?.rooms || []).length > 0 && (
                <div className="form-group" style={{ marginBottom: 10 }}>
                  <label className="form-label" style={{ fontSize: 11 }}>Active Room</label>
                  <select className="form-select" data-testid="room-selector" style={{ height: 32, fontSize: 12 }} value={activeRoomId || ''} onChange={(e) => handleSelectRoom(e.target.value)}>
                    {(fullProj?.rooms || []).map((r) => (
                      <option key={r.id} value={r.id}>{r.name} ({r.lengthFt}×{r.widthFt}×{r.heightFt}′)</option>
                    ))}
                  </select>
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6, marginBottom: 10 }}>
                <div>
                  <label className="form-label" style={{ fontSize: 11 }}>L (ft)</label>
                  <input type="number" min={6} max={80} data-testid="room-len-input" className="form-input" style={{ height: 30, fontSize: 12 }} value={liveLayout?.roomLengthFt ?? 18} onChange={(e) => updateLayout({ roomLengthFt: Number(e.target.value) })} />
                </div>
                <div>
                  <label className="form-label" style={{ fontSize: 11 }}>W (ft)</label>
                  <input type="number" min={6} max={80} data-testid="room-wid-input" className="form-input" style={{ height: 30, fontSize: 12 }} value={liveLayout?.roomWidthFt ?? 14} onChange={(e) => updateLayout({ roomWidthFt: Number(e.target.value) })} />
                </div>
                <div>
                  <label className="form-label" style={{ fontSize: 11 }}>H (ft)</label>
                  <input type="number" min={7} max={30} data-testid="room-ht-input" className="form-input" style={{ height: 30, fontSize: 12 }} value={liveLayout?.wallHeightFt ?? 10} onChange={(e) => updateLayout({ wallHeightFt: Number(e.target.value) })} />
                </div>
              </div>

              <div className="form-group" style={{ marginBottom: 8 }}>
                <label className="form-label" style={{ fontSize: 11 }}>Floor Texture & Rotation ({liveLayout?.floorTextureRotation || 0}°)</label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 62px', gap: 6 }}>
                  <select className="form-select" data-testid="floor-texture-select" style={{ height: 30, fontSize: 12 }} value={liveLayout?.floorTexture || 'tile'} onChange={(e) => updateLayout({ floorTexture: e.target.value })}>
                    <option value="tile">Porcelain Tile Grid</option>
                    <option value="marble">Italian Botticino Marble</option>
                    <option value="wood">Engineered Oak Flooring</option>
                    <option value="quartz">Polished Stone Quartz</option>
                  </select>
                  <input type="color" aria-label="Floor Color" style={{ width: '100%', height: 30, border: '1px solid var(--border)', borderRadius: 6, cursor: 'pointer' }} value={liveLayout?.floorColor || '#C89D66'} onChange={(e) => updateLayout({ floorColor: e.target.value })} />
                </div>
                <div style={{ display: 'flex', gap: 3, marginTop: 5, flexWrap: 'wrap' }}>
                  {TEXTURE_ROTATION_ANGLES.map((deg) => (
                    <button
                      key={`fl-${deg}`}
                      type="button"
                      data-testid={`floor-tex-rot-${deg}`}
                      className={`btn btn-sm ${(liveLayout?.floorTextureRotation || 0) === deg ? 'btn-primary' : 'btn-secondary'}`}
                      style={{ height: 22, fontSize: 10.5, padding: '0 6px' }}
                      onClick={() => updateLayout({ floorTextureRotation: deg })}
                    >
                      {deg}°
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-subtle)', margin: '10px 0 6px' }}>ADD 3D FURNITURE COMPONENT</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5, marginBottom: 12 }}>
                {FURNITURE_PRESETS.map((p) => (
                  <button
                    key={p.type}
                    type="button"
                    data-testid={`add-furniture-${p.type}`}
                    className="btn btn-secondary btn-sm"
                    style={{ justifyContent: 'space-between', height: 30, fontSize: 12 }}
                    onClick={() => addPresetTo3D(p)}
                  >
                    <span>{p.name}</span> <Plus size={13} />
                  </button>
                ))}
              </div>

              {/* Placed Scene Hierarchy List for reliable selection */}
              <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-subtle)', marginBottom: 6 }}>
                  SCENE OBJECTS ({(liveLayout?.items || []).length})
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {(liveLayout?.items || []).map((it) => (
                    <button
                      key={it.id}
                      type="button"
                      data-testid={`scene-item-${it.id}`}
                      className={`btn btn-sm ${selectedId === it.id ? 'btn-primary' : 'btn-ghost'}`}
                      style={{ justifyContent: 'space-between', height: 28, fontSize: 11.5, padding: '0 8px' }}
                      onClick={() => setSelectedId(it.id)}
                    >
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{it.name}</span>
                      <span style={{ width: 10, height: 10, borderRadius: 99, background: it.color || '#8D714D', border: '1px solid rgba(255,255,255,0.4)' }} />
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* CENTRE PANEL: 3D WebGL PBR Viewport */}
            <div className="col-6">
              <ThreeCanvas
                roomName={activeRoom?.name || liveLayout?.roomName || fullProj?.name}
                layoutData={liveLayout || { roomLengthFt: 18, roomWidthFt: 14, wallHeightFt: 10, items: [] }}
                selectedId={selectedId}
                onSelectItem={setSelectedId}
                onExportPng={() => notify && notify('3D PBR viewport snapshot exported as PNG!')}
              />
            </div>

            {/* RIGHT PANEL: Component Transform (Position, Size, X/Y/Z Rotation) + Material & PBR Editor */}
            <div className="col-3 card" style={{ padding: 14, maxHeight: 760, overflowY: 'auto' }}>
              <h4 style={{ fontSize: 12, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 10, display: 'flex', alignItems: 'center', gap: 5 }}>
                <Sliders size={13} /> Transform, Material & PBR
              </h4>

              {selectedItem ? (
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <strong data-testid="selected-item-title" style={{ fontSize: 14 }}>{selectedItem.name}</strong>
                    <div style={{ display: 'flex', gap: 4 }}>
                      <button type="button" data-testid="duplicate-item-btn" className="btn btn-secondary btn-sm" style={{ height: 26, padding: '0 7px' }} onClick={duplicateSelected} title="Duplicate"><Copy size={12} /></button>
                      <button type="button" data-testid="delete-item-btn" className="btn btn-secondary btn-sm" style={{ height: 26, padding: '0 7px', color: 'var(--danger)' }} onClick={deleteSelected} title="Delete"><Trash2 size={12} /></button>
                    </div>
                  </div>

                  {/* Position (Move) */}
                  <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--text-subtle)', marginBottom: 4 }}>POSITION (MOVE FT)</div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginBottom: 8 }}>
                    <div>
                      <label className="form-label" style={{ fontSize: 10.5 }}>X (ft)</label>
                      <input type="number" step="0.5" data-testid="item-pos-x" className="form-input" style={{ height: 28, fontSize: 12 }} value={selectedItem.xFt ?? 0} onChange={(e) => updateSelectedItem({ xFt: Number(e.target.value) })} />
                    </div>
                    <div>
                      <label className="form-label" style={{ fontSize: 10.5 }}>Y / Z (ft)</label>
                      <input type="number" step="0.5" data-testid="item-pos-y" className="form-input" style={{ height: 28, fontSize: 12 }} value={selectedItem.yFt ?? 0} onChange={(e) => updateSelectedItem({ yFt: Number(e.target.value) })} />
                    </div>
                  </div>

                  {/* Dimensions (Resize) */}
                  <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--text-subtle)', marginBottom: 4 }}>DIMENSIONS (RESIZE FT)</div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 5, marginBottom: 8 }}>
                    <div><label className="form-label" style={{ fontSize: 10.5 }}>W</label><input type="number" step="0.5" min="0.5" data-testid="item-dim-w" className="form-input" style={{ height: 28, fontSize: 12 }} value={selectedItem.wFt} onChange={(e) => updateSelectedItem({ wFt: Number(e.target.value) })} /></div>
                    <div><label className="form-label" style={{ fontSize: 10.5 }}>D</label><input type="number" step="0.5" min="0.4" data-testid="item-dim-d" className="form-input" style={{ height: 28, fontSize: 12 }} value={selectedItem.dFt} onChange={(e) => updateSelectedItem({ dFt: Number(e.target.value) })} /></div>
                    <div><label className="form-label" style={{ fontSize: 10.5 }}>H</label><input type="number" step="0.5" min="0.5" data-testid="item-dim-h" className="form-input" style={{ height: 28, fontSize: 12 }} value={selectedItem.hFt} onChange={(e) => updateSelectedItem({ hFt: Number(e.target.value) })} /></div>
                  </div>

                  {/* Independent Object Rotation (X / Y / Z axes) */}
                  <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--text-subtle)', marginBottom: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
                    <RotateCw size={11} /> OBJECT ROTATION (X / Y / Z °)
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 5, marginBottom: 10 }}>
                    <div>
                      <label className="form-label" style={{ fontSize: 10.5, color: '#DC2626' }}>X°</label>
                      <input type="number" step="15" data-testid="item-rot-x" className="form-input" style={{ height: 28, fontSize: 12 }} value={selectedItem.rotX ?? 0} onChange={(e) => updateSelectedItem({ rotX: Number(e.target.value) })} />
                    </div>
                    <div>
                      <label className="form-label" style={{ fontSize: 10.5, color: '#16A34A' }}>Y°</label>
                      <input type="number" step="15" data-testid="item-rot-y" className="form-input" style={{ height: 28, fontSize: 12 }} value={selectedItem.rotY ?? selectedItem.rot ?? 0} onChange={(e) => updateSelectedItem({ rotY: Number(e.target.value) })} />
                    </div>
                    <div>
                      <label className="form-label" style={{ fontSize: 10.5, color: '#2563EB' }}>Z°</label>
                      <input type="number" step="15" data-testid="item-rot-z" className="form-input" style={{ height: 28, fontSize: 12 }} value={selectedItem.rotZ ?? 0} onChange={(e) => updateSelectedItem({ rotZ: Number(e.target.value) })} />
                    </div>
                  </div>

                  {/* Independent Surface Selector (Primary vs Accent) */}
                  <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10, marginBottom: 8 }}>
                    <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--text-subtle)', marginBottom: 5, display: 'flex', alignItems: 'center', gap: 4 }}>
                      <Palette size={11} /> SURFACE MATERIAL EDITOR
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4, marginBottom: 8 }}>
                      <button type="button" data-testid="surface-primary-btn" className={`btn btn-sm ${activeSurface === 'primary' ? 'btn-primary' : 'btn-secondary'}`} style={{ height: 26, fontSize: 11 }} onClick={() => setActiveSurface('primary')}>Primary Surface</button>
                      <button type="button" data-testid="surface-accent-btn" className={`btn btn-sm ${activeSurface === 'accent' ? 'btn-primary' : 'btn-secondary'}`} style={{ height: 26, fontSize: 11 }} onClick={() => setActiveSurface('accent')}>Accent / Trim</button>
                    </div>

                    <div className="form-group" style={{ marginBottom: 8 }}>
                      <label className="form-label" style={{ fontSize: 11 }}>Material Catalogue</label>
                      <select
                        className="form-select"
                        data-testid="material-catalog-select"
                        style={{ height: 30, fontSize: 11.5 }}
                        value={activeSurface === 'accent' ? (selectedItem.accentMaterialId || '') : (selectedItem.materialId || '')}
                        onChange={(e) => applyCatalogMaterial(e.target.value)}
                      >
                        <option value="">Studio Custom Finish</option>
                        {materials.map((m) => (
                          <option key={m.id} value={m.id}>{m.sku} — {m.name} (₹{m.unitPrice}/{m.unit})</option>
                        ))}
                      </select>
                    </div>

                    {/* Swatch Preview */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                      <input
                        type="color"
                        data-testid="pbr-base-color"
                        aria-label="Base Colour"
                        style={{ width: 34, height: 30, border: '1px solid var(--border)', borderRadius: 6, cursor: 'pointer' }}
                        value={activeSurface === 'accent' ? (selectedItem.accentColor || '#242321') : (selectedItem.color || '#8D714D')}
                        onChange={(e) => updateSelectedItem(activeSurface === 'accent' ? { accentColor: e.target.value } : { color: e.target.value })}
                      />
                      <select
                        className="form-select"
                        data-testid="pbr-texture-type"
                        style={{ height: 30, fontSize: 11.5, flex: 1 }}
                        value={activeSurface === 'accent' ? (selectedItem.accentTextureType || 'metal') : (selectedItem.textureType || 'wood')}
                        onChange={(e) => updateSelectedItem(activeSurface === 'accent' ? { accentTextureType: e.target.value } : { textureType: e.target.value })}
                      >
                        <option value="wood">Wood Grain</option>
                        <option value="laminate">Matte Laminate</option>
                        <option value="marble">Italian Marble</option>
                        <option value="quartz">Engineered Quartz</option>
                        <option value="tile">Porcelain Tile</option>
                        <option value="fabric">Woven Fabric</option>
                        <option value="metal">Brushed Metal</option>
                        <option value="glass">Glass / Acrylic</option>
                      </select>
                    </div>

                    {/* Independent Material Texture Rotation (0, 45, 90, 180, 270, 360) */}
                    <div style={{ marginBottom: 8 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 3 }}>
                        <label className="form-label" style={{ margin: 0, fontSize: 11 }}>Texture Rotation</label>
                        <strong className="num" data-testid="tex-rot-value">
                          {activeSurface === 'accent' ? (selectedItem.accentTextureRotation || 0) : (selectedItem.textureRotation || 0)}°
                        </strong>
                      </div>
                      <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap', marginBottom: 5 }}>
                        {TEXTURE_ROTATION_ANGLES.map((deg) => {
                          const cur = activeSurface === 'accent' ? (selectedItem.accentTextureRotation || 0) : (selectedItem.textureRotation || 0);
                          return (
                            <button
                              key={deg}
                              type="button"
                              data-testid={`tex-rot-${deg}`}
                              className={`btn btn-sm ${cur === deg ? 'btn-primary' : 'btn-secondary'}`}
                              style={{ height: 22, fontSize: 10.5, padding: '0 6px' }}
                              onClick={() => updateSelectedItem(activeSurface === 'accent' ? { accentTextureRotation: deg } : { textureRotation: deg })}
                            >
                              {deg}°
                            </button>
                          );
                        })}
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={360}
                        step={5}
                        data-testid="pbr-texture-rotation-slider"
                        style={{ width: '100%' }}
                        value={activeSurface === 'accent' ? (selectedItem.accentTextureRotation || 0) : (selectedItem.textureRotation || 0)}
                        onChange={(e) => updateSelectedItem(activeSurface === 'accent' ? { accentTextureRotation: Number(e.target.value) } : { textureRotation: Number(e.target.value) })}
                      />
                    </div>

                    {/* Full PBR Sliders */}
                    {activeSurface === 'primary' && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 11 }}>
                        <div>
                          <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Roughness</span><strong className="num">{Number(selectedItem.roughness ?? 0.55).toFixed(2)}</strong></div>
                          <input type="range" min={0} max={1} step={0.05} data-testid="pbr-roughness" style={{ width: '100%' }} value={selectedItem.roughness ?? 0.55} onChange={(e) => updateSelectedItem({ roughness: Number(e.target.value) })} />
                        </div>
                        <div>
                          <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Metalness</span><strong className="num">{Number(selectedItem.metalness ?? 0.05).toFixed(2)}</strong></div>
                          <input type="range" min={0} max={1} step={0.05} data-testid="pbr-metalness" style={{ width: '100%' }} value={selectedItem.metalness ?? 0.05} onChange={(e) => updateSelectedItem({ metalness: Number(e.target.value) })} />
                        </div>
                        <div>
                          <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Bump Strength</span><strong className="num">{Number(selectedItem.bumpStrength ?? 0.25).toFixed(2)}</strong></div>
                          <input type="range" min={0} max={1} step={0.05} data-testid="pbr-bump" style={{ width: '100%' }} value={selectedItem.bumpStrength ?? 0.25} onChange={(e) => updateSelectedItem({ bumpStrength: Number(e.target.value) })} />
                        </div>
                        <div>
                          <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Texture Scale</span><strong className="num">{Number(selectedItem.textureScale ?? 1).toFixed(2)}×</strong></div>
                          <input type="range" min={0.25} max={5} step={0.25} data-testid="pbr-scale" style={{ width: '100%' }} value={selectedItem.textureScale ?? 1} onChange={(e) => updateSelectedItem({ textureScale: Number(e.target.value) })} />
                        </div>
                        <div>
                          <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Opacity</span><strong className="num">{Number(selectedItem.opacity ?? 1).toFixed(2)}</strong></div>
                          <input type="range" min={0.1} max={1} step={0.05} data-testid="pbr-opacity" style={{ width: '100%' }} value={selectedItem.opacity ?? 1} onChange={(e) => updateSelectedItem({ opacity: Number(e.target.value) })} />
                        </div>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', paddingTop: 2 }}>
                          <input type="checkbox" data-testid="pbr-normal-map" checked={Boolean(selectedItem.normalMap)} onChange={(e) => updateSelectedItem({ normalMap: e.target.checked })} />
                          <span>Enable Procedural Normal Map</span>
                        </label>
                      </div>
                    )}
                  </div>

                  <div style={{ padding: 9, background: 'var(--ivory)', borderRadius: 10, fontSize: 12 }}>
                    <div>Elevation Area: <strong>{((selectedItem.wFt || 4) * (selectedItem.hFt || 3)).toFixed(1)} sq.ft</strong></div>
                    {selectedMat && <div>Rate: <strong>{formatINR(selectedMat.unitPrice)} / {selectedMat.unit}</strong></div>}
                  </div>
                </div>
              ) : (
                <p style={{ fontSize: 13, color: 'var(--text-subtle)' }}>Click any 3D object in the viewport or Scene Objects list to edit its position, rotation, material, or PBR properties.</p>
              )}
            </div>
          </div>

          {/* BOTTOM PANEL: Live Geometry Schedule & Action Buttons */}
          <div className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">Live 3D Quantity Schedule & Cost Summary</h3>
                <p className="card-subtitle">Calculated automatically from room geometry & selected 3D materials</p>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={triggerGenerateBom}><Layers size={14} /> Generate BOM</button>
                <button type="button" className="btn btn-primary btn-sm" onClick={triggerGenerateBoq}><Calculator size={14} /> Generate BOQ</button>
                <button type="button" className="btn btn-gradient btn-sm" onClick={downloadExcelWorkbook} disabled={busyExport}>
                  <FileSpreadsheet size={14} /> {busyExport ? 'Generating XLSX...' : 'Export 12-Sheet Excel'}
                </button>
              </div>
            </div>

            {qtyPreview && (
              <div>
                <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', padding: 14, background: 'var(--ivory)', borderRadius: 10, marginBottom: 14, fontSize: 13 }}>
                  <span>BOM Materials: <strong className="num">{formatINR(qtyPreview.summary.totalBomCost)}</strong></span>
                  <span>BOQ Work Subtotal: <strong className="num">{formatINR(qtyPreview.summary.totalBoqSubTotal)}</strong></span>
                  <span>BOQ Incl. 18% GST: <strong className="num" style={{ color: '#F36B32' }}>{formatINR(qtyPreview.summary.totalBoqWithGst)}</strong></span>
                  <span>Planned Labour: <strong className="num">{formatINR(qtyPreview.summary.totalPlannedLabourCost)}</strong></span>
                </div>
                <div className="table-container">
                  <table className="data-table">
                    <thead><tr><th>Room</th><th>Component</th><th>Dimensions</th><th>Material & Finish</th><th>Surface Area</th></tr></thead>
                    <tbody>
                      {(qtyPreview.scheduleRows || []).map((s) => (
                        <tr key={s.componentKey}>
                          <td>{s.roomName}</td>
                          <td><strong>{s.name}</strong></td>
                          <td className="num">{s.dimensions}</td>
                          <td>{s.materialName} · <small>{s.finishName}</small></td>
                          <td className="num"><strong>{s.surfaceAreaSqft} sq.ft</strong></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
