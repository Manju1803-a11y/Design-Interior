import React, { useState, useEffect } from 'react';
import {
  ArrowLeft, DoorOpen, Plus, Trash2, CheckCircle2, Sparkles, Compass, Box,
  Calculator, FileText, CheckSquare, FolderOpen, CreditCard, Bot, Layers
} from 'lucide-react';
import TwoDStudio from '../components/TwoDStudio';
import ThreeCanvas from '../components/ThreeCanvas';
import BoqBomPage from './BoqBomPage';
import ProposalsPage from './ProposalsPage';
import { ExecutionTasksPage, DocumentsPage, FinancePage } from './OperationsPages';
import { StatusBadge, formatINR } from '../components/UI';

export default function ProjectWorkspace({
  project,
  user,
  api,
  onBack,
  onRefreshParent,
  notify
}) {
  const [fullProject, setFullProject] = useState(project);
  const [activeTab, setActiveTab] = useState('Overview');
  const [liveLayout, setLiveLayout] = useState(null);
  const [selectedRoom, setSelectedRoom] = useState(project?.rooms?.[0] || null);
  const [newRoom, setNewRoom] = useState({ name: '', roomType: 'Bedroom', lengthFt: 12, widthFt: 10, heightFt: 10 });
  const [showAddRoom, setShowAddRoom] = useState(false);

  const loadFull = async () => {
    if (!project?.id) return;
    try {
      const data = await api(`/api/projects/${project.id}`);
      setFullProject(data);
      if (data.rooms?.length && !selectedRoom) setSelectedRoom(data.rooms[0]);
      if (data.designs?.[0]?.canvasData && !liveLayout) {
        setLiveLayout(data.designs[0].canvasData);
      }
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  useEffect(() => {
    setLiveLayout(null);
    loadFull();
  }, [project?.id]);

  const addRoom = async (e) => {
    e.preventDefault();
    try {
      await api(`/api/projects/${fullProject.id}/rooms`, { method: 'POST', body: JSON.stringify(newRoom) });
      setNewRoom({ name: '', roomType: 'Bedroom', lengthFt: 12, widthFt: 10, heightFt: 10 });
      setShowAddRoom(false);
      notify('Room added to property.');
      loadFull();
      if (onRefreshParent) onRefreshParent();
    } catch (err) { notify(err.message, 'error'); }
  };

  const deleteRoom = async (roomId) => {
    try {
      await api(`/api/projects/${fullProject.id}/rooms/${roomId}`, { method: 'DELETE' });
      notify('Room removed.');
      loadFull();
    } catch (err) { notify(err.message, 'error'); }
  };

  const saveDesignVersion = async (canvasData, title) => {
    try {
      setLiveLayout(canvasData);
      await api(`/api/projects/${fullProject.id}/designs`, {
        method: 'POST',
        body: JSON.stringify({ roomId: selectedRoom?.id, title, canvasData, status: 'SUBMITTED' })
      });
      notify('2D/3D layout saved as new design revision!');
      loadFull();
    } catch (err) { notify(err.message, 'error'); }
  };

  const updateDesignStatus = async (designId, status) => {
    try {
      await api(`/api/designs/${designId}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
      notify(`Design revision marked ${status}.`);
      loadFull();
    } catch (err) { notify(err.message, 'error'); }
  };

  const rooms = fullProject?.rooms || [];
  const designs = fullProject?.designs || [];
  const totalArea = rooms.reduce((s, r) => s + r.lengthFt * r.widthFt, 0) || fullProject?.areaSqft || 1000;

  const tabs = [
    'Overview',
    `Rooms (${rooms.length})`,
    '2D Design',
    '3D Design',
    'BOQ & BOM',
    'Proposals',
    'Tasks',
    'Documents',
    'Invoices'
  ];

  return (
    <div>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 14, marginBottom: 18 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <button className="btn btn-secondary btn-sm" onClick={onBack}>
            <ArrowLeft size={14} /> Back
          </button>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <span className="badge badge-neutral">{fullProject?.projectNumber}</span>
              <h1 className="page-title" style={{ fontSize: 22 }}>{fullProject?.name}</h1>
              <StatusBadge status={fullProject?.status} />
            </div>
            <p className="page-subtitle">
              {fullProject?.propertyType} · {fullProject?.location} · {totalArea} sq.ft · Client: {fullProject?.customer?.name}
            </p>
          </div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: 11.5, color: 'var(--text-subtle)' }}>Contract / Target Budget</div>
          <div className="num" style={{ fontSize: 20, fontWeight: 800, color: 'var(--bronze-dark)' }}>{formatINR(fullProject?.budget)}</div>
        </div>
      </div>

      {/* Tabs */}
      <div className="tabs-nav">
        {tabs.map((t) => {
          const id = t.startsWith('Rooms') ? 'Rooms' : t;
          return (
            <button key={id} className={`tab-btn ${activeTab === id ? 'active' : ''}`} onClick={() => setActiveTab(id)}>
              {t}
            </button>
          );
        })}
      </div>

      {/* OVERVIEW */}
      {activeTab === 'Overview' && (
        <div className="grid-12">
          <div className="col-8 card">
            <h3 className="card-title" style={{ marginBottom: 14 }}>Property & Design Requirements</h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12, marginBottom: 18 }}>
              <div style={{ padding: 12, background: 'var(--ivory)', borderRadius: 10 }}>
                <small style={{ color: 'var(--text-subtle)' }}>Design Style</small>
                <div><strong>{fullProject?.designStyle || 'Contemporary'}</strong></div>
              </div>
              <div style={{ padding: 12, background: 'var(--ivory)', borderRadius: 10 }}>
                <small style={{ color: 'var(--text-subtle)' }}>Package Tier</small>
                <div><strong>{fullProject?.packageTier || 'Standard'}</strong></div>
              </div>
              <div style={{ padding: 12, background: 'var(--ivory)', borderRadius: 10 }}>
                <small style={{ color: 'var(--text-subtle)' }}>Completion</small>
                <div className="num"><strong>{fullProject?.progressPct || 0}%</strong></div>
              </div>
            </div>

            {fullProject?.requirements && (
              <div style={{ fontSize: 13.5, display: 'flex', flexDirection: 'column', gap: 8, padding: 14, border: '1px solid var(--border)', borderRadius: 10 }}>
                <div><strong>Materials:</strong> {fullProject.requirements.materialPref}</div>
                <div><strong>Colour Palette:</strong> {fullProject.requirements.colourPref}</div>
                {fullProject.requirements.kitchenReq && <div><strong>Kitchen:</strong> {fullProject.requirements.kitchenReq}</div>}
                {fullProject.requirements.storageReq && <div><strong>Storage:</strong> {fullProject.requirements.storageReq}</div>}
              </div>
            )}

            <h4 style={{ fontSize: 14, fontWeight: 700, margin: '18px 0 10px' }}>Shortlisted Materials ({fullProject?.shortlists?.length || 0})</h4>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {(fullProject?.shortlists || []).map((s) => (
                <span key={s.id} className="badge badge-bronze">{s.material?.name} ({s.material?.sku})</span>
              ))}
              {!fullProject?.shortlists?.length && <span style={{ fontSize: 12.5, color: 'var(--text-subtle)' }}>Shortlist materials from the Materials Catalogue tab.</span>}
            </div>
          </div>

          <div className="col-4 card">
            <h3 className="card-title" style={{ marginBottom: 14 }}>Design Revisions ({designs.length})</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {designs.map((d) => (
                <div key={d.id} style={{ padding: 12, border: '1px solid var(--border)', borderRadius: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                    <span className="badge badge-neutral">v{d.version}</span>
                    <StatusBadge status={d.status} />
                  </div>
                  <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 6 }}>{d.title}</div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button className="btn btn-secondary btn-sm" onClick={() => { setLiveLayout(d.canvasData); setActiveTab('2D Design'); }}>Load 2D</button>
                    <button className="btn btn-secondary btn-sm" onClick={() => { setLiveLayout(d.canvasData); setActiveTab('3D Design'); }}>View 3D</button>
                    {d.status !== 'APPROVED' && d.status !== 'LOCKED' && (
                      <button className="btn btn-bronze btn-sm" onClick={() => updateDesignStatus(d.id, 'APPROVED')}>Approve</button>
                    )}
                  </div>
                </div>
              ))}
              {!designs.length && <p style={{ fontSize: 13, color: 'var(--text-subtle)' }}>Open the 2D Design tab to save your first room layout.</p>}
            </div>
          </div>
        </div>
      )}

      {/* ROOMS */}
      {activeTab === 'Rooms' && (
        <div className="card">
          <div className="card-header">
            <div><h3 className="card-title">Measured Room Schedule</h3><p className="card-subtitle">Source measurements for 2D/3D geometry and automated BOQ calculations</p></div>
            <button className="btn btn-primary btn-sm" onClick={() => setShowAddRoom(!showAddRoom)}><Plus size={14} /> Add Room</button>
          </div>
          {showAddRoom && (
            <form onSubmit={addRoom} style={{ display: 'grid', gridTemplateColumns: '2fr 1.2fr 1fr 1fr 1fr auto', gap: 10, marginBottom: 18 }}>
              <input className="form-input" required placeholder="Room Name" value={newRoom.name} onChange={(e) => setNewRoom({ ...newRoom, name: e.target.value })} />
              <select className="form-select" value={newRoom.roomType} onChange={(e) => setNewRoom({ ...newRoom, roomType: e.target.value })}><option>Living Room</option><option>Bedroom</option><option>Kitchen</option><option>Bathroom</option></select>
              <input type="number" step="0.5" className="form-input" value={newRoom.lengthFt} onChange={(e) => setNewRoom({ ...newRoom, lengthFt: Number(e.target.value) })} />
              <input type="number" step="0.5" className="form-input" value={newRoom.widthFt} onChange={(e) => setNewRoom({ ...newRoom, widthFt: Number(e.target.value) })} />
              <input type="number" step="0.5" className="form-input" value={newRoom.heightFt} onChange={(e) => setNewRoom({ ...newRoom, heightFt: Number(e.target.value) })} />
              <button type="submit" className="btn btn-primary">Save</button>
            </form>
          )}
          <div className="table-container">
            <table className="data-table">
              <thead><tr><th>Room</th><th>Type</th><th>Dimensions (L × W × H)</th><th>Floor Area</th><th>Finishes</th><th>Action</th></tr></thead>
              <tbody>
                {rooms.map((r) => (
                  <tr key={r.id}>
                    <td><strong>{r.name}</strong></td>
                    <td>{r.roomType}</td>
                    <td className="num">{r.lengthFt}′ × {r.widthFt}′ × {r.heightFt}′</td>
                    <td className="num"><strong>{(r.lengthFt * r.widthFt).toFixed(0)} sqft</strong></td>
                    <td>{r.flooringType} · {r.ceilingType}</td>
                    <td>
                      <button className="btn btn-secondary btn-sm" style={{ marginRight: 6 }} onClick={() => { setSelectedRoom(r); setActiveTab('2D Design'); }}>Design 2D</button>
                      <button className="btn-icon" onClick={() => deleteRoom(r.id)} title="Delete room"><Trash2 size={14} /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 2D DESIGN */}
      {activeTab === '2D Design' && (
        <TwoDStudio
          project={fullProject}
          room={selectedRoom}
          initialLayout={liveLayout || designs[0]?.canvasData}
          designs={designs}
          onSaveLayout={saveDesignVersion}
          onSwitchTo3D={(data) => { setLiveLayout(data); setActiveTab('3D Design'); }}
        />
      )}

      {/* 3D DESIGN (SYNCED TO 2D GEOMETRY) */}
      {activeTab === '3D Design' && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 10 }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {rooms.map((r) => (
                <button
                  key={r.id}
                  className={`btn btn-sm ${selectedRoom?.id === r.id ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => {
                    setSelectedRoom(r);
                    setLiveLayout((prev) => ({ ...(prev || designs[0]?.canvasData || {}), roomLengthFt: r.lengthFt, roomWidthFt: r.widthFt, wallHeightFt: r.heightFt }));
                  }}
                >
                  <DoorOpen size={13} /> {r.name}
                </button>
              ))}
            </div>
            <button className="btn btn-secondary btn-sm" onClick={() => setActiveTab('2D Design')}>
              <Compass size={14} /> Edit in 2D Planner
            </button>
          </div>
          <ThreeCanvas
            roomName={selectedRoom?.name || fullProject?.name}
            layoutData={liveLayout || designs[0]?.canvasData || { roomLengthFt: selectedRoom?.lengthFt || 18, roomWidthFt: selectedRoom?.widthFt || 14, wallHeightFt: selectedRoom?.heightFt || 10, items: [] }}
          />
        </div>
      )}

      {activeTab === 'BOQ & BOM' && (
        <BoqBomPage project={fullProject} estimates={fullProject?.estimates || []} user={user} api={api} onRefresh={loadFull} notify={notify} />
      )}

      {activeTab === 'Proposals' && (
        <ProposalsPage project={fullProject} proposals={fullProject?.proposals || []} estimates={fullProject?.estimates || []} user={user} api={api} onRefresh={() => { loadFull(); if (onRefreshParent) onRefreshParent(); }} notify={notify} />
      )}

      {activeTab === 'Tasks' && (
        <ExecutionTasksPage project={fullProject} tasks={fullProject?.tasks || []} user={user} api={api} onRefresh={() => { loadFull(); if (onRefreshParent) onRefreshParent(); }} notify={notify} />
      )}

      {activeTab === 'Documents' && (
        <DocumentsPage project={fullProject} documents={fullProject?.documents || []} api={api} onRefresh={loadFull} notify={notify} />
      )}

      {activeTab === 'Invoices' && (
        <FinancePage user={user} projects={[fullProject]} api={api} notify={notify} onRefresh={loadFull} />
      )}
    </div>
  );
}
