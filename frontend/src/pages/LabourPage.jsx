import React, { useState, useEffect } from 'react';
import { HardHat, CalendarCheck, Users, DollarSign, Plus, CheckCircle2 } from 'lucide-react';
import { PageHeader, StatCard, StatusBadge, formatINR } from '../components/UI';

export function LabourWorkersPage({ api, notify }) {
  const [workers, setWorkers] = useState([]);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ name: '', phone: '', skillType: 'Carpenter', skillLevel: 'SKILLED', dailyWage: 1100, overtimeRate: 160, aadhaarLast4: '', city: 'Bengaluru' });

  const load = async () => {
    try { setWorkers(await api('/api/labour/workers')); } catch (err) { notify(err.message, 'error'); }
  };
  useEffect(() => { load(); }, []);

  const createWorker = async (e) => {
    e.preventDefault();
    try {
      await api('/api/labour/workers', { method: 'POST', body: JSON.stringify(form) });
      setShowAdd(false);
      setForm({ name: '', phone: '', skillType: 'Carpenter', skillLevel: 'SKILLED', dailyWage: 1100, overtimeRate: 160, aadhaarLast4: '', city: 'Bengaluru' });
      notify('Site worker onboarded.');
      load();
    } catch (err) { notify(err.message, 'error'); }
  };

  return (
    <div>
      <PageHeader
        title="Labour Workforce Management"
        subtitle="Skilled carpenters, electricians, plumbers, painters & helpers with daily wage & advance balances."
        actions={<button className="btn btn-primary btn-sm" onClick={() => setShowAdd(!showAdd)}><Plus size={14} /> Add Worker</button>}
      />

      <div className="stats-grid">
        <StatCard label="Registered Workforce" value={workers.length} meta={`${workers.filter((w) => w.status === 'ACTIVE').length} Active`} icon={HardHat} accent="bronze" />
        <StatCard label="Daily Payroll Capacity" value={formatINR(workers.reduce((s, w) => s + w.dailyWage, 0))} meta="Combined daily wage rate" icon={DollarSign} accent="sage" />
        <StatCard label="Pending Advances" value={formatINR(workers.reduce((s, w) => s + (w.advanceBalance || 0), 0))} meta="Recoverable from wages" icon={Users} />
      </div>

      {showAdd && (
        <form onSubmit={createWorker} className="card" style={{ marginBottom: 20 }}>
          <h3 className="card-title" style={{ marginBottom: 12 }}>Onboard Site Artisan / Helper</h3>
          <div className="grid-12">
            <div className="col-4 form-group"><label className="form-label">Full Name</label><input className="form-input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            <div className="col-4 form-group"><label className="form-label">Phone</label><input className="form-input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
            <div className="col-4 form-group">
              <label className="form-label">Trade / Skill</label>
              <select className="form-select" value={form.skillType} onChange={(e) => setForm({ ...form, skillType: e.target.value })}>
                <option>Carpenter</option><option>Modular Installer</option><option>Electrician</option><option>Plumber</option><option>Painter</option><option>Civil</option><option>Helper</option>
              </select>
            </div>
            <div className="col-3 form-group">
              <label className="form-label">Skill Level</label>
              <select className="form-select" value={form.skillLevel} onChange={(e) => setForm({ ...form, skillLevel: e.target.value })}>
                <option value="SKILLED">SKILLED</option><option value="SEMI_SKILLED">SEMI_SKILLED</option><option value="HELPER">HELPER</option>
              </select>
            </div>
            <div className="col-3 form-group"><label className="form-label">Daily Wage (₹)</label><input type="number" className="form-input" required value={form.dailyWage} onChange={(e) => setForm({ ...form, dailyWage: Number(e.target.value) })} /></div>
            <div className="col-3 form-group"><label className="form-label">Overtime Rate (₹/hr)</label><input type="number" className="form-input" value={form.overtimeRate} onChange={(e) => setForm({ ...form, overtimeRate: Number(e.target.value) })} /></div>
            <div className="col-3 form-group"><label className="form-label">ID Last 4 Digits</label><input className="form-input" maxLength={4} value={form.aadhaarLast4} onChange={(e) => setForm({ ...form, aadhaarLast4: e.target.value })} /></div>
          </div>
          <button type="submit" className="btn btn-primary">Save Worker Profile</button>
        </form>
      )}

      <div className="table-container">
        <table className="data-table">
          <thead><tr><th>Code</th><th>Worker</th><th>Trade & Level</th><th>Daily Wage</th><th>OT Rate</th><th>Active Project</th><th>Advance Bal</th><th>Status</th></tr></thead>
          <tbody>
            {workers.map((w) => (
              <tr key={w.id}>
                <td><code>{w.workerCode}</code></td>
                <td><strong>{w.name}</strong><div style={{ fontSize: 11.5, color: 'var(--text-subtle)' }}>{w.phone || '—'} · ID: ****{w.aadhaarLast4 || '0000'}</div></td>
                <td>{w.skillType} <span className="badge badge-neutral" style={{ marginLeft: 4 }}>{w.skillLevel}</span></td>
                <td className="num"><strong>{formatINR(w.dailyWage)}</strong>/day</td>
                <td className="num">{formatINR(w.overtimeRate)}/hr</td>
                <td>{w.assignments?.[0]?.project?.name || 'Bench / Unassigned'}</td>
                <td className="num" style={{ color: w.advanceBalance > 0 ? 'var(--warning)' : 'var(--text-subtle)' }}>{formatINR(w.advanceBalance)}</td>
                <td><StatusBadge status={w.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AttendancePage({ projects = [], api, notify }) {
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [workers, setWorkers] = useState([]);
  const [rows, setRows] = useState([]);
  const [form, setForm] = useState({ workerId: '', projectId: '', status: 'PRESENT', hoursWorked: 8, overtimeHours: 0, notes: '' });

  const load = async () => {
    try {
      const [w, a] = await Promise.all([api('/api/labour/workers'), api(`/api/labour/attendance?date=${date}`)]);
      setWorkers(w);
      setRows(a);
    } catch (err) { notify(err.message, 'error'); }
  };
  useEffect(() => { load(); }, [date]);

  const markAttendance = async (e) => {
    e.preventDefault();
    try {
      await api('/api/labour/attendance', { method: 'POST', body: JSON.stringify({ ...form, attendanceDate: date, projectId: form.projectId || undefined }) });
      notify('Attendance marked.');
      load();
    } catch (err) { notify(err.message, 'error'); }
  };

  return (
    <div>
      <PageHeader
        title="Daily Site Attendance & Overtime"
        subtitle="Mark shift check-in, half-days, absences, and overtime hours across active sites."
        actions={<input type="date" className="form-input" style={{ width: 170 }} value={date} onChange={(e) => setDate(e.target.value)} />}
      />

      <form onSubmit={markAttendance} className="card" style={{ marginBottom: 20 }}>
        <h3 className="card-title" style={{ marginBottom: 12 }}>Log Worker Attendance ({date})</h3>
        <div className="grid-12">
          <div className="col-3 form-group">
            <label className="form-label">Worker</label>
            <select className="form-select" required value={form.workerId} onChange={(e) => setForm({ ...form, workerId: e.target.value })}>
              <option value="">Select Worker...</option>
              {workers.map((w) => <option key={w.id} value={w.id}>{w.workerCode} — {w.name} ({w.skillType})</option>)}
            </select>
          </div>
          <div className="col-3 form-group">
            <label className="form-label">Site / Project</label>
            <select className="form-select" value={form.projectId} onChange={(e) => setForm({ ...form, projectId: e.target.value })}>
              <option value="">General Studio</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.projectNumber} — {p.name}</option>)}
            </select>
          </div>
          <div className="col-2 form-group">
            <label className="form-label">Status</label>
            <select className="form-select" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
              <option value="PRESENT">PRESENT</option><option value="HALF_DAY">HALF_DAY</option><option value="ABSENT">ABSENT</option>
            </select>
          </div>
          <div className="col-2 form-group"><label className="form-label">Overtime (Hrs)</label><input type="number" min="0" max="12" className="form-input" value={form.overtimeHours} onChange={(e) => setForm({ ...form, overtimeHours: Number(e.target.value) })} /></div>
          <div className="col-2" style={{ display: 'flex', alignItems: 'flex-end', paddingBottom: 14 }}>
            <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>Save Shift</button>
          </div>
        </div>
      </form>

      <div className="table-container">
        <table className="data-table">
          <thead><tr><th>Date</th><th>Worker</th><th>Trade</th><th>Shift Status</th><th>Hours + OT</th><th>Logged By</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="num">{r.attendanceDate}</td>
                <td><strong>{r.worker?.name}</strong> (<code>{r.worker?.workerCode}</code>)</td>
                <td>{r.worker?.skillType}</td>
                <td><StatusBadge status={r.status} /></td>
                <td className="num">{r.hoursWorked}h (+{r.overtimeHours}h OT)</td>
                <td>{r.recordedBy || 'Supervisor'}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={6} style={{ textAlign: 'center', color: 'var(--text-subtle)' }}>No attendance entries logged for {date}.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function LabourAllocationPage({ projects = [], api, notify }) {
  const [workers, setWorkers] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [form, setForm] = useState({ workerId: '', projectId: '', roleOnSite: '', startDate: new Date().toISOString().slice(0, 10) });

  const load = async () => {
    try {
      const [w, a] = await Promise.all([api('/api/labour/workers'), api('/api/labour/assignments')]);
      setWorkers(w);
      setAssignments(a);
    } catch (err) { notify(err.message, 'error'); }
  };
  useEffect(() => { load(); }, []);

  const allocate = async (e) => {
    e.preventDefault();
    try {
      await api('/api/labour/assignments', { method: 'POST', body: JSON.stringify(form) });
      setForm({ workerId: '', projectId: '', roleOnSite: '', startDate: new Date().toISOString().slice(0, 10) });
      notify('Worker allocated to project site.');
      load();
    } catch (err) { notify(err.message, 'error'); }
  };

  const completeAssign = async (id) => {
    try {
      await api(`/api/labour/assignments/${id}`, { method: 'PATCH', body: JSON.stringify({ status: 'COMPLETED' }) });
      notify('Allocation marked completed.');
      load();
    } catch (err) { notify(err.message, 'error'); }
  };

  return (
    <div>
      <PageHeader title="Project Labour Allocation" subtitle="Assign carpenters, MEP specialists & site helpers to active projects." />

      <form onSubmit={allocate} className="card" style={{ marginBottom: 20 }}>
        <h3 className="card-title" style={{ marginBottom: 12 }}>Allocate Worker to Site</h3>
        <div className="grid-12">
          <div className="col-3 form-group">
            <label className="form-label">Worker</label>
            <select className="form-select" required value={form.workerId} onChange={(e) => setForm({ ...form, workerId: e.target.value })}>
              <option value="">Select Worker...</option>
              {workers.map((w) => <option key={w.id} value={w.id}>{w.name} ({w.skillType})</option>)}
            </select>
          </div>
          <div className="col-3 form-group">
            <label className="form-label">Project</label>
            <select className="form-select" required value={form.projectId} onChange={(e) => setForm({ ...form, projectId: e.target.value })}>
              <option value="">Select Project...</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.projectNumber} — {p.name}</option>)}
            </select>
          </div>
          <div className="col-4 form-group"><label className="form-label">Site Role / Scope</label><input className="form-input" placeholder="e.g. Wardrobe installation team lead" value={form.roleOnSite} onChange={(e) => setForm({ ...form, roleOnSite: e.target.value })} /></div>
          <div className="col-2" style={{ display: 'flex', alignItems: 'flex-end', paddingBottom: 14 }}>
            <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>Allocate</button>
          </div>
        </div>
      </form>

      <div className="table-container">
        <table className="data-table">
          <thead><tr><th>Worker</th><th>Project</th><th>Role on Site</th><th>Start Date</th><th>Daily Wage</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>
            {assignments.map((a) => (
              <tr key={a.id}>
                <td><strong>{a.worker?.name}</strong> ({a.worker?.skillType})</td>
                <td><code>{a.project?.projectNumber}</code> · {a.project?.name}</td>
                <td>{a.roleOnSite || 'General Execution'}</td>
                <td className="num">{a.startDate}</td>
                <td className="num">{formatINR(a.worker?.dailyWage || 0)}/day</td>
                <td><StatusBadge status={a.status} /></td>
                <td>
                  {a.status === 'ACTIVE' && <button className="btn btn-secondary btn-sm" onClick={() => completeAssign(a.id)}>Release</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function WageManagementPage({ projects = [], api, notify }) {
  const [workers, setWorkers] = useState([]);
  const [payments, setPayments] = useState([]);
  const [form, setForm] = useState({ workerId: '', projectId: '', paymentType: 'WAGE', daysWorked: 7, overtimeHours: 2, advanceDeducted: 0, advanceAmount: 1000, paymentMode: 'UPI' });

  const load = async () => {
    try {
      const [w, p] = await Promise.all([api('/api/labour/workers'), api('/api/labour/payments')]);
      setWorkers(w);
      setPayments(p);
    } catch (err) { notify(err.message, 'error'); }
  };
  useEffect(() => { load(); }, []);

  const selectedWorker = workers.find((w) => w.id === form.workerId);
  const estGross = selectedWorker
    ? (form.paymentType === 'ADVANCE' ? Number(form.advanceAmount || 0) : Number(form.daysWorked || 0) * selectedWorker.dailyWage + Number(form.overtimeHours || 0) * selectedWorker.overtimeRate)
    : 0;

  const submitPayout = async (e) => {
    e.preventDefault();
    try {
      await api('/api/labour/payments', { method: 'POST', body: JSON.stringify({ ...form, projectId: form.projectId || undefined }) });
      notify(`${form.paymentType === 'ADVANCE' ? 'Advance' : 'Wage payout'} recorded cleanly.`);
      load();
    } catch (err) { notify(err.message, 'error'); }
  };

  return (
    <div>
      <PageHeader title="Wage Calculation, Advances & Payroll" subtitle="Calculate gross daily wages + overtime, recover advances & record settled site payouts." />

      <form onSubmit={submitPayout} className="card" style={{ marginBottom: 20 }}>
        <h3 className="card-title" style={{ marginBottom: 12 }}>Process Worker Wage / Advance</h3>
        <div className="grid-12">
          <div className="col-3 form-group">
            <label className="form-label">Worker</label>
            <select className="form-select" required value={form.workerId} onChange={(e) => setForm({ ...form, workerId: e.target.value })}>
              <option value="">Select Worker...</option>
              {workers.map((w) => <option key={w.id} value={w.id}>{w.name} (₹{w.dailyWage}/d · Adv: ₹{w.advanceBalance})</option>)}
            </select>
          </div>
          <div className="col-2 form-group">
            <label className="form-label">Payout Type</label>
            <select className="form-select" value={form.paymentType} onChange={(e) => setForm({ ...form, paymentType: e.target.value })}>
              <option value="WAGE">WAGE SETTLEMENT</option><option value="ADVANCE">ISSUE ADVANCE</option>
            </select>
          </div>
          {form.paymentType === 'WAGE' ? (
            <>
              <div className="col-2 form-group"><label className="form-label">Days Worked</label><input type="number" step="0.5" className="form-input" value={form.daysWorked} onChange={(e) => setForm({ ...form, daysWorked: Number(e.target.value) })} /></div>
              <div className="col-1 form-group"><label className="form-label">OT Hrs</label><input type="number" className="form-input" value={form.overtimeHours} onChange={(e) => setForm({ ...form, overtimeHours: Number(e.target.value) })} /></div>
              <div className="col-2 form-group"><label className="form-label">Deduct Adv (₹)</label><input type="number" min="0" className="form-input" value={form.advanceDeducted} onChange={(e) => setForm({ ...form, advanceDeducted: Number(e.target.value) })} /></div>
            </>
          ) : (
            <div className="col-5 form-group"><label className="form-label">Advance Amount (₹)</label><input type="number" className="form-input" value={form.advanceAmount} onChange={(e) => setForm({ ...form, advanceAmount: Number(e.target.value) })} /></div>
          )}
          <div className="col-2" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', paddingBottom: 14 }}>
            <div style={{ fontSize: 11.5, color: 'var(--text-subtle)', marginBottom: 4 }}>Est: <strong>{formatINR(estGross)}</strong></div>
            <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>Settle Payout</button>
          </div>
        </div>
      </form>

      <div className="table-container">
        <table className="data-table">
          <thead><tr><th>Date</th><th>Worker</th><th>Type</th><th>Days / OT</th><th>Gross</th><th>Adv Deducted</th><th>Net Paid</th><th>Mode</th></tr></thead>
          <tbody>
            {payments.map((p) => (
              <tr key={p.id}>
                <td className="num">{p.paidDate}</td>
                <td><strong>{p.worker?.name}</strong> (<code>{p.worker?.workerCode}</code>)</td>
                <td><span className={`badge ${p.paymentType === 'ADVANCE' ? 'badge-warning' : 'badge-success'}`}>{p.paymentType}</span></td>
                <td className="num">{p.daysWorked}d / {p.overtimeHours}h</td>
                <td className="num">{formatINR(p.grossWage)}</td>
                <td className="num">{formatINR(p.advanceDeducted)}</td>
                <td className="num"><strong>{formatINR(p.netPaid)}</strong></td>
                <td>{p.paymentMode}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
