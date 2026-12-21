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
  const [tierEstimates, setTierEstimates] = useState([]);
  const [loadingTierEstimates, setLoadingTierEstimates] = useState(false);
  const [generatingTierEstimates, setGeneratingTierEstimates] = useState(false);
  const [expandedTier, setExpandedTier] = useState(null);

  const blankRoomLayout = (room) => ({
    roomLengthFt: room?.lengthFt || 18,
    roomWidthFt: room?.widthFt || 14,
    wallHeightFt: room?.heightFt || 10,
    items: []
  });

  const layoutForRoom = (room, designList = fullProject?.designs || []) =>
    designList.find((design) => design.roomId === room?.id)?.canvasData ||
    blankRoomLayout(room);

  const selectRoom = (room, designList = fullProject?.designs || []) => {
    setSelectedRoom(room);
    setLiveLayout(layoutForRoom(room, designList));
  };

  const loadFull = async () => {
    if (!project?.id) return;
    try {
      const data = await api(`/api/projects/${project.id}`);
      setFullProject(data);
      const nextRoom = data.rooms?.find((room) => room.id === selectedRoom?.id) || data.rooms?.[0] || null;
      setSelectedRoom(nextRoom);
      if (nextRoom) {
        setLiveLayout(layoutForRoom(nextRoom, data.designs));
      } else {
        setLiveLayout(null);
      }
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  useEffect(() => {
    setLiveLayout(null);
    setTierEstimates([]);
    setExpandedTier(null);
    setActiveTab('Overview');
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

  const loadTierEstimates = async () => {
    if (!project?.id) return;
    setLoadingTierEstimates(true);
    try {
      const result = await api(`/api/projects/${project.id}/estimates/compare`);
      setTierEstimates(result.tiers || []);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setLoadingTierEstimates(false);
    }
  };

  const generateTierEstimates = async () => {
    if (generatingTierEstimates) return;
    setGeneratingTierEstimates(true);
    try {
      await api(`/api/projects/${project.id}/estimates/generate`, { method: 'POST' });
      notify('Q1, Q2 and Q3 estimate revisions were generated.');
      await loadTierEstimates();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setGeneratingTierEstimates(false);
    }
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
    'Estimates',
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
            <button key={id} className={`tab-btn ${activeTab === id ? 'active' : ''}`} onClick={() => { setActiveTab(id); if (id === 'Estimates') loadTierEstimates(); }}>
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
                    <button className="btn btn-secondary btn-sm" onClick={() => { const designRoom = rooms.find((room) => room.id === d.roomId) || selectedRoom; if (designRoom) setSelectedRoom(designRoom); setLiveLayout(d.canvasData); setActiveTab('2D Design'); }}>Load 2D</button>
                    <button className="btn btn-secondary btn-sm" onClick={() => { const designRoom = rooms.find((room) => room.id === d.roomId) || selectedRoom; if (designRoom) setSelectedRoom(designRoom); setLiveLayout(d.canvasData); setActiveTab('3D Design'); }}>View 3D</button>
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
                      <button className="btn btn-secondary btn-sm" style={{ marginRight: 6 }} onClick={() => { selectRoom(r); setActiveTab('2D Design'); }}>Design 2D</button>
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
          initialLayout={liveLayout || blankRoomLayout(selectedRoom)}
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
                  onClick={() => selectRoom(r)}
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
            layoutData={liveLayout || blankRoomLayout(selectedRoom)}
          />
        </div>
      )}

      {activeTab === 'BOQ & BOM' && (
        <BoqBomPage project={fullProject} estimates={fullProject?.estimates || []} user={user} api={api} onRefresh={loadFull} notify={notify} />
      )}

      {activeTab === 'Estimates' && (
        <ThreeTierEstimatesPanel
          estimates={tierEstimates}
          loading={loadingTierEstimates}
          generating={generatingTierEstimates}
          isCustomer={user?.role === 'CUSTOMER' || user?.role === 'CLIENT'}
          expandedTier={expandedTier}
          setExpandedTier={setExpandedTier}
          onGenerate={generateTierEstimates}
        />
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

function ThreeTierEstimatesPanel({ estimates, loading, generating, isCustomer, expandedTier, setExpandedTier, onGenerate }) {
  return (
    <div>
      <div className="card-header" style={{ marginBottom: 14 }}>
        <div>
          <h3 className="card-title">Q1 / Q2 / Q3 Estimate Comparison</h3>
          <p className="card-subtitle">Independent revisions priced from the approved design and published price list.</p>
        </div>
        {!isCustomer && (
          <button type="button" className="btn btn-primary btn-sm" disabled={generating} onClick={onGenerate}>
            {generating ? 'Calculating...' : 'Generate / Recalculate'}
          </button>
        )}
      </div>
      {loading && <div className="card">Loading estimate revisions...</div>}
      {!loading && (
        <div className="grid-12">
          {estimates.map((estimate) => (
            <section key={estimate.tier} className="col-4 card">
              <span className="badge badge-bronze">{estimate.tier} · {estimate.label}</span>
              <div style={{ marginTop: 14, fontSize: 24, fontWeight: 800, color: 'var(--charcoal)' }}>
                {estimate.status === 'AVAILABLE' && Number.isInteger(estimate.totalPaise)
                  ? formatINR(estimate.totalPaise / 100)
                  : 'NOT AVAILABLE'}
              </div>
              {estimate.status === 'AVAILABLE' ? (
                <>
                  <div style={{ fontSize: 12, color: 'var(--text-subtle)', marginTop: 4 }}>
                    Includes applicable taxes · Revision {estimate.revision}
                  </div>
                  {estimate.priceListVersion && <div style={{ fontSize: 12, color: 'var(--text-subtle)' }}>Price list v{estimate.priceListVersion}</div>}
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ marginTop: 12 }}
                    onClick={() => setExpandedTier(expandedTier === estimate.tier ? null : estimate.tier)}
                  >
                    {expandedTier === estimate.tier ? 'Hide breakdown' : 'View breakdown'}
                  </button>
                  {expandedTier === estimate.tier && (
                    <div style={{ marginTop: 12, display: 'grid', gap: 10 }}>
                      {(estimate.roomWise || []).map((room) => (
                        <div key={room.roomName} style={{ borderTop: '1px solid var(--border)', paddingTop: 8 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                            <strong>{room.roomName}</strong>
                            <strong>{formatINR(room.totalPaise / 100)}</strong>
                          </div>
                          {(room.items || []).map((item, index) => (
                            <div key={`${item.componentName}-${index}`} style={{ fontSize: 12, color: 'var(--text-subtle)', marginTop: 4 }}>
                              {item.componentName} · {item.materialName}{item.grade ? ` (${item.grade})` : ''} · {item.quantity} {item.unit}
                            </div>
                          ))}
                        </div>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <div style={{ fontSize: 13, color: 'var(--text-subtle)', marginTop: 8 }}>
                  {estimate.status === 'BLOCKED' && !isCustomer && (estimate.missingItems || []).map((item) => <div key={item}>{item}</div>)}
                  {estimate.status === 'BLOCKED' && isCustomer && 'Pending material, labour, or pricing validation.'}
                  {estimate.status === 'NOT_AVAILABLE' && 'No estimate revision has been generated.'}
                  {estimate.status === 'BLOCKED' && <div style={{ marginTop: 5 }}>Resolve the listed items and generate a new revision.</div>}
                </div>
              )}
            </section>
          ))}
          {!estimates.length && <div className="col-12 card">No estimate comparison is available yet.</div>}
        </div>
      )}
    </div>
  );
}
