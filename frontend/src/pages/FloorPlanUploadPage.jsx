import React, { useState, useEffect, useCallback } from 'react';
import {
  Upload, FileText, CheckCircle2, AlertTriangle, Plus, Trash2, Compass, Box, RefreshCw, Save, ShieldCheck
} from 'lucide-react';
import { PageHeader, StatusBadge } from '../components/UI';

const ROOM_TYPES = [
  'Living Room', 'Dining Room', 'Kitchen', 'Master Bedroom', 'Bedroom',
  'Bathroom', 'Balcony', 'Utility', 'Walk-in Wardrobe', 'Foyer', 'Pooja Room', 'Study'
];

export default function FloorPlanUploadPage({ projects = [], activeProject, api, notify, onNavigate }) {
  const [selectedProjectId, setSelectedProjectId] = useState(activeProject?.id || projects[0]?.id || '');
  const [floorPlans, setFloorPlans] = useState([]);
  const [selectedPlan, setSelectedPlan] = useState(null);
  const [editableRooms, setEditableRooms] = useState([]);
  const [builtUpArea, setBuiltUpArea] = useState('');
  const [unitSystem, setUnitSystem] = useState('mm');
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [approving, setApproving] = useState(false);

  const loadPlans = useCallback(async () => {
    if (!api) return;
    try {
      const qs = selectedProjectId ? `?projectId=${selectedProjectId}` : '';
      const list = await api(`/api/floorplans${qs}`);
      setFloorPlans(Array.isArray(list) ? list : []);
      if (list?.length && !selectedPlan) {
        selectPlan(list[0]);
      }
    } catch (err) {
      if (notify) notify(err.message, 'error');
    }
  }, [api, selectedProjectId]);

  useEffect(() => {
    loadPlans();
  }, [loadPlans]);

  const selectPlan = (plan) => {
    setSelectedPlan(plan);
    setBuiltUpArea(plan?.builtUpAreaSqft ? String(plan.builtUpAreaSqft) : '');
    setUnitSystem(plan?.unitSystem || 'mm');
    setEditableRooms(
      (plan?.rooms || []).map((r) => ({
        ...r,
        lengthMm: r.lengthMm ?? '',
        widthMm: r.widthMm ?? '',
        lengthFt: r.lengthFt ?? '',
        widthFt: r.widthFt ?? ''
      }))
    );
  };

  const handleFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const created = await api('/api/floorplans/upload', {
          method: 'POST',
          body: JSON.stringify({
            fileName: file.name,
            mimeType: file.type,
            base64Data: reader.result,
            projectId: selectedProjectId || null,
            unitSystem,
            autoAnalyze: true
          })
        });
        if (notify) notify(`Floor plan "${file.name}" analyzed (${created.rooms?.length || 0} rooms detected).`);
        await loadPlans();
        selectPlan(created);
      } catch (err) {
        if (notify) notify(err.message, 'error');
      } finally {
        setUploading(false);
        e.target.value = '';
      }
    };
    reader.readAsDataURL(file);
  };

  const updateRoomField = (idx, field, val) => {
    setEditableRooms((prev) =>
      prev.map((r, i) => {
        if (i !== idx) return r;
        const next = { ...r, [field]: val, sourceType: 'MANUAL' };
        if (field === 'lengthMm' && val !== '') next.lengthFt = (Number(val) / 304.8).toFixed(2);
        if (field === 'widthMm' && val !== '') next.widthFt = (Number(val) / 304.8).toFixed(2);
        if (field === 'lengthFt' && val !== '') next.lengthMm = Math.round(Number(val) * 304.8);
        if (field === 'widthFt' && val !== '') next.widthMm = Math.round(Number(val) * 304.8);
        const lF = Number(next.lengthFt);
        const wF = Number(next.widthFt);
        next.areaSqft = lF > 0 && wF > 0 ? Math.round(lF * wF * 10) / 10 : null;
        next.isUncertain = !(lF > 0 && wF > 0);
        return next;
      })
    );
  };

  const addManualRoom = () => {
    setEditableRooms((prev) => [
      ...prev,
      {
        name: `Room ${prev.length + 1}`,
        roomType: 'Bedroom',
        lengthMm: 3658,
        widthMm: 3048,
        lengthFt: 12,
        widthFt: 10,
        areaSqft: 120,
        confidence: 1,
        sourceType: 'MANUAL',
        isUncertain: false,
        isVerified: true
      }
    ]);
  };

  const saveCorrections = async () => {
    if (!selectedPlan) return;
    setSaving(true);
    try {
      const updated = await api(`/api/floorplans/${selectedPlan.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          projectId: selectedProjectId || null,
          unitSystem,
          builtUpAreaSqft: builtUpArea ? Number(builtUpArea) : null,
          rooms: editableRooms.map((r) => ({
            name: r.name,
            roomType: r.roomType || 'Room',
            lengthMm: r.lengthMm !== '' && r.lengthMm != null ? Number(r.lengthMm) : null,
            widthMm: r.widthMm !== '' && r.widthMm != null ? Number(r.widthMm) : null,
            lengthFt: r.lengthFt !== '' && r.lengthFt != null ? Number(r.lengthFt) : null,
            widthFt: r.widthFt !== '' && r.widthFt != null ? Number(r.widthFt) : null,
            sourceType: r.sourceType || 'MANUAL',
            isVerified: !r.isUncertain
          }))
        })
      });
      selectPlan(updated);
      await loadPlans();
      if (notify) notify('Room measurements saved and verified.');
    } catch (err) {
      if (notify) notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const approvePlan = async () => {
    if (!selectedPlan) return;
    setApproving(true);
    try {
      const approved = await api(`/api/floorplans/${selectedPlan.id}/approve`, {
        method: 'POST',
        body: JSON.stringify({ projectId: selectedProjectId || null })
      });
      selectPlan(approved);
      await loadPlans();
      if (notify) notify('Floor plan approved! Verified rooms synced to Project for 2D/3D design.');
    } catch (err) {
      if (notify) notify(err.message, 'error');
    } finally {
      setApproving(false);
    }
  };

  const totalCarpetSqft = editableRooms.reduce((s, r) => s + Number(r.areaSqft || 0), 0);
  const uncertainCount = editableRooms.filter((r) => r.isUncertain || !r.lengthFt || !r.widthFt).length;

  return (
    <div>
      <PageHeader
        title="Floor Plan Upload & AI Architectural Analysis"
        subtitle="Upload PDF, PNG, JPG, or DWG/DXF floor plans. Gemini Vision extracts room boundaries & dimensions with confidence scores — never fabricating missing measurements."
        actions={
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <select
              className="input"
              style={{ width: 220, height: 36 }}
              value={selectedProjectId}
              onChange={(e) => setSelectedProjectId(e.target.value)}
            >
              <option value="">All / Unassigned Plans</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>{p.projectNumber} — {p.name}</option>
              ))}
            </select>
            <label className="btn btn-primary btn-sm" style={{ cursor: 'pointer' }}>
              <Upload size={14} /> {uploading ? 'Analyzing...' : 'Upload Floor Plan'}
              <input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.dwg,.dxf" hidden onChange={handleFileUpload} disabled={uploading} />
            </label>
          </div>
        }
      />

      <div className="grid-12">
        {/* Left: Uploaded Floor Plans List */}
        <div className="col-4 card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <h3 className="card-title">Uploaded Floor Plans ({floorPlans.length})</h3>
            <button type="button" className="btn btn-secondary btn-sm" onClick={loadPlans}><RefreshCw size={13} /></button>
          </div>
          {!floorPlans.length ? (
            <p style={{ fontSize: 13, color: 'var(--text-subtle)' }}>
              No floor plans uploaded yet. Upload a PDF, PNG, JPG, or DXF drawing to begin AI room extraction.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {floorPlans.map((fp) => (
                <div
                  key={fp.id}
                  onClick={() => selectPlan(fp)}
                  style={{
                    padding: 12,
                    borderRadius: 10,
                    cursor: 'pointer',
                    border: selectedPlan?.id === fp.id ? '2px solid #10B981' : '1px solid var(--border)',
                    background: selectedPlan?.id === fp.id ? 'rgba(16,185,129,0.06)' : 'var(--surface)'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <strong style={{ fontSize: 13 }}>{fp.title}</strong>
                    <StatusBadge status={fp.status} />
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-subtle)', marginTop: 4 }}>
                    {fp.fileFormat} · {fp.rooms?.length || 0} rooms · Confidence: {Math.round((fp.confidence || 0) * 100)}%
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right: Editable Floor Plan Interpretation Screen */}
        <div className="col-8 card">
          {!selectedPlan ? (
            <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-subtle)' }}>
              <FileText size={32} style={{ margin: '0 auto 10px', opacity: 0.5 }} />
              <div>Select or upload a floor plan to inspect and verify detected rooms.</div>
            </div>
          ) : (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
                <div>
                  <h3 className="card-title" style={{ marginBottom: 2 }}>{selectedPlan.title}</h3>
                  <div style={{ fontSize: 12, color: 'var(--text-subtle)' }}>
                    Engine: <strong>{selectedPlan.analysisProvider || 'local-analyser'}</strong> · Overall Confidence: <strong>{Math.round((selectedPlan.confidence || 0) * 100)}%</strong>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setUnitSystem((u) => (u === 'mm' ? 'ft' : 'mm'))}>
                    Units: {unitSystem === 'mm' ? 'Millimetres (mm)' : 'Feet (ft)'}
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={saveCorrections} disabled={saving}>
                    <Save size={13} /> {saving ? 'Saving...' : 'Save Corrections'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={approvePlan}
                    disabled={approving || uncertainCount > 0}
                    title={uncertainCount > 0 ? 'Resolve all uncertain dimensions before approval' : 'Approve and sync to 2D/3D'}
                  >
                    <ShieldCheck size={14} /> {approving ? 'Approving...' : 'Approve Floor Plan'}
                  </button>
                </div>
              </div>

              {/* Area Summary Strip */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, marginBottom: 14 }}>
                <div style={{ padding: 10, borderRadius: 10, background: 'var(--ivory)' }}>
                  <div style={{ fontSize: 11, color: 'var(--text-subtle)' }}>Calculated Carpet Area</div>
                  <div style={{ fontSize: 16, fontWeight: 700 }}>{totalCarpetSqft.toFixed(1)} sq.ft</div>
                </div>
                <div style={{ padding: 10, borderRadius: 10, background: 'var(--ivory)' }}>
                  <div style={{ fontSize: 11, color: 'var(--text-subtle)' }}>Built-Up Area (Optional)</div>
                  <input
                    className="input"
                    type="number"
                    placeholder="Enter sq.ft"
                    value={builtUpArea}
                    onChange={(e) => setBuiltUpArea(e.target.value)}
                    style={{ height: 28, fontSize: 13, marginTop: 2 }}
                  />
                </div>
                <div style={{ padding: 10, borderRadius: 10, background: 'var(--ivory)' }}>
                  <div style={{ fontSize: 11, color: 'var(--text-subtle)' }}>Detected Rooms</div>
                  <div style={{ fontSize: 16, fontWeight: 700 }}>{editableRooms.length}</div>
                </div>
                <div style={{ padding: 10, borderRadius: 10, background: uncertainCount > 0 ? '#FEF3C7' : '#D1FAE5' }}>
                  <div style={{ fontSize: 11, color: '#334155' }}>Needs Verification</div>
                  <div style={{ fontSize: 16, fontWeight: 700, color: uncertainCount > 0 ? '#B45309' : '#047857' }}>
                    {uncertainCount} room(s)
                  </div>
                </div>
              </div>

              {/* Warnings */}
              {Array.isArray(selectedPlan.warningsJson) && selectedPlan.warningsJson.length > 0 && (
                <div style={{ padding: 10, borderRadius: 10, background: '#FFFBEB', border: '1px solid #FDE68A', marginBottom: 14, fontSize: 12.5, color: '#92400E' }}>
                  {selectedPlan.warningsJson.map((w, i) => (
                    <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <AlertTriangle size={13} /> {w}
                    </div>
                  ))}
                </div>
              )}

              {/* Editable Room Dimensions Table */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <strong style={{ fontSize: 13 }}>Room Boundaries & Dimensions</strong>
                <button type="button" className="btn btn-secondary btn-sm" onClick={addManualRoom}>
                  <Plus size={13} /> Add Room
                </button>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Room Name</th>
                      <th>Type</th>
                      <th>Length ({unitSystem})</th>
                      <th>Width ({unitSystem})</th>
                      <th>Area (sq.ft)</th>
                      <th>Source / Confidence</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {editableRooms.map((r, idx) => (
                      <tr key={idx} style={{ background: r.isUncertain ? 'rgba(254,243,199,0.4)' : 'transparent' }}>
                        <td>
                          <input className="input" style={{ height: 30, fontSize: 12.5 }} value={r.name} onChange={(e) => updateRoomField(idx, 'name', e.target.value)} />
                        </td>
                        <td>
                          <select className="input" style={{ height: 30, fontSize: 12 }} value={r.roomType} onChange={(e) => updateRoomField(idx, 'roomType', e.target.value)}>
                            {ROOM_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                          </select>
                        </td>
                        <td>
                          <input
                            className="input"
                            type="number"
                            style={{ height: 30, width: 88, fontSize: 12.5 }}
                            placeholder="Missing"
                            value={unitSystem === 'mm' ? r.lengthMm : r.lengthFt}
                            onChange={(e) => updateRoomField(idx, unitSystem === 'mm' ? 'lengthMm' : 'lengthFt', e.target.value)}
                          />
                        </td>
                        <td>
                          <input
                            className="input"
                            type="number"
                            style={{ height: 30, width: 88, fontSize: 12.5 }}
                            placeholder="Missing"
                            value={unitSystem === 'mm' ? r.widthMm : r.widthFt}
                            onChange={(e) => updateRoomField(idx, unitSystem === 'mm' ? 'widthMm' : 'widthFt', e.target.value)}
                          />
                        </td>
                        <td className="num">{r.areaSqft ? `${r.areaSqft}` : '—'}</td>
                        <td>
                          <span className={`badge ${r.isUncertain ? 'badge-warning' : 'badge-success'}`}>
                            {r.sourceType === 'MANUAL' ? 'Manual (100%)' : `AI (${Math.round((r.confidence || 0.5) * 100)}%)`}
                          </span>
                        </td>
                        <td>
                          <button type="button" className="btn-icon" onClick={() => setEditableRooms((prev) => prev.filter((_, i) => i !== idx))}>
                            <Trash2 size={13} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {selectedPlan.status === 'APPROVED' && onNavigate && (
                <div style={{ marginTop: 16, padding: 12, borderRadius: 10, background: '#ECFDF5', border: '1px solid #A7F3D0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#065F46', fontSize: 13 }}>
                    <CheckCircle2 size={16} /> Approved by {selectedPlan.approvedByName || 'Designer'}. Ready for 2D/3D interior design & estimation.
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigate('2D Designer')}>
                      <Compass size={13} /> Open 2D Floor Planner
                    </button>
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => onNavigate('3D Visualization')}>
                      <Box size={13} /> Launch 3D Designer
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
