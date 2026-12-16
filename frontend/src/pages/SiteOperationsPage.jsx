import React, { useState, useEffect } from 'react';
import { CheckCircle2, ClipboardCheck, ShieldCheck, AlertTriangle, Plus, Layers, Award } from 'lucide-react';
import { PageHeader, StatCard, StatusBadge, formatINR } from '../components/UI';

export function DesignApprovalsPage({ user, api, notify, onRefresh }) {
  const [designs, setDesigns] = useState([]);
  const isCustomer = user?.role === 'CUSTOMER';

  const load = async () => {
    try { setDesigns(await api('/api/execution/design-approvals')); } catch (err) { notify(err.message, 'error'); }
  };
  useEffect(() => { load(); }, []);

  const updateStatus = async (id, status) => {
    try {
      await api(`/api/designs/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
      notify(`Drawing marked ${status.replace(/_/g, ' ')}.`);
      load();
      if (onRefresh) onRefresh();
    } catch (err) { notify(err.message, 'error'); }
  };

  return (
    <div>
      <PageHeader
        title="Design Approvals & Drawing Sign-Offs"
        subtitle={isCustomer ? 'Review 2D/3D concept drawings and sign off before production release' : 'Track client design revisions, production locks & drawing version sign-offs'}
      />

      <div className="stats-grid">
        <StatCard label="Total Revisions" value={designs.length} meta="2D & 3D synced versions" icon={Layers} accent="bronze" />
        <StatCard label="Approved / Locked" value={designs.filter((d) => ['APPROVED', 'LOCKED'].includes(d.status)).length} meta="Cleared for factory production" icon={CheckCircle2} accent="sage" />
        <StatCard label="Pending Client Review" value={designs.filter((d) => ['SUBMITTED', 'REVISION_REQUESTED'].includes(d.status)).length} meta="Awaiting customer sign-off" icon={ClipboardCheck} />
      </div>

      <div className="table-container">
        <table className="data-table">
          <thead><tr><th>Project</th><th>Version & Title</th><th>Created By</th><th>Notes</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>
            {designs.map((d) => (
              <tr key={d.id}>
                <td><code>{d.project?.projectNumber}</code><div style={{ fontSize: 12, fontWeight: 600 }}>{d.project?.name}</div></td>
                <td><span className="badge badge-neutral">v{d.version}</span> <strong style={{ marginLeft: 6 }}>{d.title}</strong></td>
                <td>{d.createdBy || 'Studio Architect'}</td>
                <td style={{ fontSize: 12.5, color: 'var(--text-subtle)' }}>{d.notes || '—'}</td>
                <td><StatusBadge status={d.status} /></td>
                <td>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {d.status !== 'APPROVED' && d.status !== 'LOCKED' && (
                      <>
                        <button className="btn btn-primary btn-sm" onClick={() => updateStatus(d.id, 'APPROVED')}>Approve Design</button>
                        <button className="btn btn-secondary btn-sm" onClick={() => updateStatus(d.id, 'REVISION_REQUESTED')}>Request Revision</button>
                      </>
                    )}
                    {!isCustomer && d.status === 'APPROVED' && (
                      <button className="btn btn-bronze btn-sm" onClick={() => updateStatus(d.id, 'LOCKED')}>Lock Drawing</button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function DailyReportsPage({ projects = [], api, notify, onRefresh }) {
  const [reports, setReports] = useState([]);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({
    projectId: '',
    reportDate: new Date().toISOString().slice(0, 10),
    summary: '',
    workCompleted: '',
    workforceCount: 6,
    weatherOrAccess: 'Clear site access',
    issuesAndDelays: 'None',
    nextDayPlan: '',
    progressPct: 70
  });

  const load = async () => {
    try { setReports(await api('/api/execution/daily-reports')); } catch (err) { notify(err.message, 'error'); }
  };
  useEffect(() => { load(); }, []);

  const submitDpr = async (e) => {
    e.preventDefault();
    try {
      await api('/api/execution/daily-reports', { method: 'POST', body: JSON.stringify(form) });
      setShowAdd(false);
      setForm({ projectId: '', reportDate: new Date().toISOString().slice(0, 10), summary: '', workCompleted: '', workforceCount: 6, weatherOrAccess: 'Clear site access', issuesAndDelays: 'None', nextDayPlan: '', progressPct: 70 });
      notify('Daily Site Progress Report submitted & project % updated.');
      load();
      if (onRefresh) onRefresh();
    } catch (err) { notify(err.message, 'error'); }
  };

  return (
    <div>
      <PageHeader
        title="Daily Site Progress Reports (DPR)"
        subtitle="Track site attendance headcount, completed milestones, delays/blockers, and live completion %."
        actions={<button className="btn btn-primary btn-sm" onClick={() => setShowAdd(!showAdd)}><Plus size={14} /> Submit DPR</button>}
      />

      {showAdd && (
        <form onSubmit={submitDpr} className="card" style={{ marginBottom: 20 }}>
          <h3 className="card-title" style={{ marginBottom: 12 }}>Log Site Daily Progress Report</h3>
          <div className="grid-12">
            <div className="col-4 form-group">
              <label className="form-label">Project</label>
              <select className="form-select" required value={form.projectId} onChange={(e) => setForm({ ...form, projectId: e.target.value })}>
                <option value="">Select Project...</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.projectNumber} — {p.name}</option>)}
              </select>
            </div>
            <div className="col-3 form-group"><label className="form-label">Report Date</label><input type="date" className="form-input" value={form.reportDate} onChange={(e) => setForm({ ...form, reportDate: e.target.value })} /></div>
            <div className="col-2 form-group"><label className="form-label">Workforce Count</label><input type="number" className="form-input" value={form.workforceCount} onChange={(e) => setForm({ ...form, workforceCount: Number(e.target.value) })} /></div>
            <div className="col-3 form-group"><label className="form-label">Updated Progress (%)</label><input type="number" min="0" max="100" className="form-input" value={form.progressPct} onChange={(e) => setForm({ ...form, progressPct: Number(e.target.value) })} /></div>
            <div className="col-6 form-group"><label className="form-label">Executive Summary</label><input className="form-input" required value={form.summary} onChange={(e) => setForm({ ...form, summary: e.target.value })} /></div>
            <div className="col-6 form-group"><label className="form-label">Issues / Material Delays</label><input className="form-input" value={form.issuesAndDelays} onChange={(e) => setForm({ ...form, issuesAndDelays: e.target.value })} /></div>
            <div className="col-12 form-group"><label className="form-label">Detailed Work Completed Today</label><textarea className="form-textarea" rows={2} required value={form.workCompleted} onChange={(e) => setForm({ ...form, workCompleted: e.target.value })} /></div>
          </div>
          <button type="submit" className="btn btn-primary">Publish DPR</button>
        </form>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {reports.map((r) => (
          <div key={r.id} className="card" style={{ padding: 20 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 10 }}>
              <div>
                <code>{r.reportNumber}</code> · <strong>{r.project?.name}</strong>
                <div style={{ fontSize: 12, color: 'var(--text-subtle)' }}>{r.reportDate} · Supervisor: {r.supervisorName} · Crew: {r.workforceCount} workers</div>
              </div>
              <span className="badge badge-bronze">{r.progressPct}% Site Progress</span>
            </div>
            <div style={{ fontWeight: 700, fontSize: 14.5, marginBottom: 4 }}>{r.summary}</div>
            <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 6 }}>{r.workCompleted}</p>
            {r.issuesAndDelays && r.issuesAndDelays !== 'None' && (
              <div style={{ padding: 10, background: 'var(--warning-bg)', borderRadius: 8, fontSize: 12.5 }}>
                <strong>Blocker / Delay Alert:</strong> {r.issuesAndDelays}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export function QualitySafetyPage({ projects = [], api, notify }) {
  const [checks, setChecks] = useState([]);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ projectId: '', stageName: 'Modular Carpentry Plumb & Alignment Check', score: 94, status: 'PASSED', snagNotes: '' });

  const load = async () => {
    try { setChecks(await api('/api/execution/quality-checks')); } catch (err) { notify(err.message, 'error'); }
  };
  useEffect(() => { load(); }, []);

  const submitQc = async (e) => {
    e.preventDefault();
    try {
      await api('/api/execution/quality-checks', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          checklistJson: [
            { item: 'Dimensional tolerance within ±1.5mm', passed: true },
            { item: 'Edge-band adhesion & waterproof sealing', passed: form.status === 'PASSED' },
            { item: 'Site PPE, electrical earthing & safety lockouts', passed: true }
          ]
        })
      });
      setShowAdd(false);
      notify('Quality & Safety inspection logged.');
      load();
    } catch (err) { notify(err.message, 'error'); }
  };

  const resolveSnag = async (id) => {
    try {
      await api(`/api/execution/quality-checks/${id}`, { method: 'PATCH', body: JSON.stringify({ status: 'PASSED', score: 98, snagNotes: 'Snag rectified & verified by site supervisor.' }) });
      notify('Snag rectified & cleared.');
      load();
    } catch (err) { notify(err.message, 'error'); }
  };

  return (
    <div>
      <PageHeader
        title="Quality Assurance & Site Safety"
        subtitle="Stage-gate engineering inspections, snagging lists, rectification tracking & safety compliance."
        actions={<button className="btn btn-primary btn-sm" onClick={() => setShowAdd(!showAdd)}><Plus size={14} /> Log Inspection</button>}
      />

      {showAdd && (
        <form onSubmit={submitQc} className="card" style={{ marginBottom: 20 }}>
          <h3 className="card-title" style={{ marginBottom: 12 }}>Record Quality & Safety Inspection</h3>
          <div className="grid-12">
            <div className="col-4 form-group">
              <label className="form-label">Project</label>
              <select className="form-select" required value={form.projectId} onChange={(e) => setForm({ ...form, projectId: e.target.value })}>
                <option value="">Select Project...</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.projectNumber} — {p.name}</option>)}
              </select>
            </div>
            <div className="col-4 form-group"><label className="form-label">Stage / Gate Name</label><input className="form-input" required value={form.stageName} onChange={(e) => setForm({ ...form, stageName: e.target.value })} /></div>
            <div className="col-2 form-group"><label className="form-label">Score (%)</label><input type="number" min="0" max="100" className="form-input" value={form.score} onChange={(e) => setForm({ ...form, score: Number(e.target.value) })} /></div>
            <div className="col-2 form-group">
              <label className="form-label">Result</label>
              <select className="form-select" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                <option value="PASSED">PASSED</option><option value="RECTIFICATION_REQUIRED">RECTIFICATION_REQUIRED</option><option value="FAILED">FAILED</option>
              </select>
            </div>
            <div className="col-12 form-group"><label className="form-label">Snag Notes / Inspector Observations</label><input className="form-input" value={form.snagNotes} onChange={(e) => setForm({ ...form, snagNotes: e.target.value })} /></div>
          </div>
          <button type="submit" className="btn btn-primary">Save Inspection Report</button>
        </form>
      )}

      <div className="table-container">
        <table className="data-table">
          <thead><tr><th>Inspection #</th><th>Project</th><th>Stage</th><th>Score</th><th>Snag Notes</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>
            {checks.map((c) => (
              <tr key={c.id}>
                <td><code>{c.inspectionNumber}</code><div style={{ fontSize: 11.5, color: 'var(--text-subtle)' }}>{c.inspectionDate}</div></td>
                <td><strong>{c.project?.name}</strong><div style={{ fontSize: 11.5, color: 'var(--text-subtle)' }}>Inspector: {c.inspectorName}</div></td>
                <td>{c.stageName}</td>
                <td className="num"><strong>{c.score}/100</strong></td>
                <td style={{ fontSize: 12.5 }}>{c.snagNotes || '—'}</td>
                <td><StatusBadge status={c.status} /></td>
                <td>
                  {c.status !== 'PASSED' && (
                    <button className="btn btn-bronze btn-sm" onClick={() => resolveSnag(c.id)}>Mark Rectified</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function WorkExecutionPage({ projects = [], api, notify, onRefresh }) {
  const [selectedProjId, setSelectedProjId] = useState(projects[0]?.id || '');
  const [handover, setHandover] = useState(null);
  const [changeOrders, setChangeOrders] = useState([]);
  const [coForm, setCoForm] = useState({ title: '', description: '', costDelta: 45000, timelineDeltaDays: 3 });

  const load = async (projId = selectedProjId) => {
    try {
      const cos = await api('/api/execution/change-orders');
      setChangeOrders(cos);
      if (projId) setHandover(await api(`/api/execution/handover/${projId}`));
    } catch (err) { notify(err.message, 'error'); }
  };
  useEffect(() => { load(selectedProjId); }, [selectedProjId]);

  const submitChangeOrder = async (e) => {
    e.preventDefault();
    if (!selectedProjId) return;
    try {
      await api('/api/execution/change-orders', { method: 'POST', body: JSON.stringify({ ...coForm, projectId: selectedProjId }) });
      setCoForm({ title: '', description: '', costDelta: 45000, timelineDeltaDays: 3 });
      notify('Project change order logged for approval.');
      load(selectedProjId);
    } catch (err) { notify(err.message, 'error'); }
  };

  const approveCo = async (id, status) => {
    try {
      await api(`/api/execution/change-orders/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
      notify(`Change order ${status}.`);
      load(selectedProjId);
      if (onRefresh) onRefresh();
    } catch (err) { notify(err.message, 'error'); }
  };

  const completeHandover = async () => {
    if (!selectedProjId) return;
    try {
      await api(`/api/execution/handover/${selectedProjId}/complete`, { method: 'POST' });
      notify('Project handed over officially!');
      load(selectedProjId);
      if (onRefresh) onRefresh();
    } catch (err) { notify(err.message, 'error'); }
  };

  return (
    <div>
      <PageHeader
        title="Work Execution, Change Orders & Project Handover"
        subtitle="Verify handover readiness gates, manage approved scope variations (change orders), and issue final warranty handover."
        actions={
          <select className="form-select" style={{ minWidth: 260 }} value={selectedProjId} onChange={(e) => setSelectedProjId(e.target.value)}>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.projectNumber} — {p.name}</option>)}
          </select>
        }
      />

      {handover && (
        <div className="card" style={{ marginBottom: 22 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
            <div>
              <h3 className="card-title">Handover Readiness Checklist — {handover.project.name}</h3>
              <p className="page-subtitle" style={{ margin: 0 }}>Status: {handover.project.status} · Progress: {handover.project.progressPct}%</p>
            </div>
            <button className="btn btn-primary" onClick={completeHandover}>
              <Award size={15} /> Complete Official Handover
            </button>
          </div>
          <div className="grid-12" style={{ fontSize: 13 }}>
            <div className="col-3" style={{ padding: 12, background: 'var(--ivory)', borderRadius: 10 }}>Design Sign-off: <strong>{handover.checklist.designApproved ? 'Approved / Locked' : 'Pending'}</strong></div>
            <div className="col-3" style={{ padding: 12, background: 'var(--ivory)', borderRadius: 10 }}>Tasks Completed: <strong>{handover.checklist.tasksCompleted} / {handover.checklist.tasksTotal}</strong></div>
            <div className="col-3" style={{ padding: 12, background: 'var(--ivory)', borderRadius: 10 }}>Open Snag Items: <strong style={{ color: handover.checklist.openSnags > 0 ? 'var(--danger)' : 'var(--success)' }}>{handover.checklist.openSnags}</strong></div>
            <div className="col-3" style={{ padding: 12, background: 'var(--ivory)', borderRadius: 10 }}>Unpaid Balance: <strong>{formatINR(handover.checklist.unpaidAmount)}</strong></div>
          </div>
        </div>
      )}

      <div className="grid-12">
        <form onSubmit={submitChangeOrder} className="col-5 card">
          <h3 className="card-title" style={{ marginBottom: 12 }}>Raise Scope Change Order</h3>
          <div className="form-group"><label className="form-label">Change Title</label><input className="form-input" required value={coForm.title} onChange={(e) => setCoForm({ ...coForm, title: e.target.value })} placeholder="e.g. Add motorised curtains in Living Room" /></div>
          <div className="grid-12">
            <div className="col-6 form-group"><label className="form-label">Cost Delta (₹)</label><input type="number" className="form-input" value={coForm.costDelta} onChange={(e) => setCoForm({ ...coForm, costDelta: Number(e.target.value) })} /></div>
            <div className="col-6 form-group"><label className="form-label">Timeline (+Days)</label><input type="number" className="form-input" value={coForm.timelineDeltaDays} onChange={(e) => setCoForm({ ...coForm, timelineDeltaDays: Number(e.target.value) })} /></div>
          </div>
          <div className="form-group"><label className="form-label">Justification</label><textarea className="form-textarea" rows={2} value={coForm.description} onChange={(e) => setCoForm({ ...coForm, description: e.target.value })} /></div>
          <button type="submit" className="btn btn-bronze">Submit Change Order</button>
        </form>

        <div className="col-7 card">
          <h3 className="card-title" style={{ marginBottom: 12 }}>Project Change Orders ({changeOrders.length})</h3>
          <div className="table-container">
            <table className="data-table">
              <thead><tr><th>Ref</th><th>Project</th><th>Change Scope</th><th>Cost Delta</th><th>Status</th><th>Action</th></tr></thead>
              <tbody>
                {changeOrders.map((co) => (
                  <tr key={co.id}>
                    <td><code>{co.changeNumber}</code></td>
                    <td>{co.project?.name}</td>
                    <td><strong>{co.title}</strong></td>
                    <td className="num"><strong>+{formatINR(co.costDelta)}</strong></td>
                    <td><StatusBadge status={co.status} /></td>
                    <td>
                      {co.status === 'PENDING' && (
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button className="btn btn-primary btn-sm" onClick={() => approveCo(co.id, 'APPROVED')}>Approve</button>
                          <button className="btn btn-secondary btn-sm" onClick={() => approveCo(co.id, 'REJECTED')}>Reject</button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
