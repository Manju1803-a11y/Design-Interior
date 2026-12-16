import React, { useState, useEffect } from 'react';
import { Users, Plus } from 'lucide-react';
import { PageHeader, StatusBadge } from '../components/UI';

const ALL_ROLES = [
  'SUPER_ADMIN', 'ADMIN', 'SALES_EXECUTIVE', 'DESIGNER', 'ESTIMATOR',
  'PROJECT_MANAGER', 'SITE_SUPERVISOR', 'PROCUREMENT_MANAGER',
  'FINANCE_MANAGER', 'LABOUR_MANAGER', 'CONTRACTOR', 'VENDOR'
];

export default function EmployeesPage({ api, notify }) {
  const [employees, setEmployees] = useState([]);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', phone: '', role: 'DESIGNER', department: 'Design Studio', designation: '', employeeCode: '', joinDate: new Date().toISOString().slice(0, 10) });

  const load = async () => {
    try { setEmployees(await api('/api/employees')); } catch (err) { notify(err.message, 'error'); }
  };
  useEffect(() => { load(); }, []);

  const createEmployee = async (e) => {
    e.preventDefault();
    try {
      await api('/api/employees', { method: 'POST', body: JSON.stringify(form) });
      setShowAdd(false);
      setForm({ name: '', email: '', phone: '', role: 'DESIGNER', department: 'Design Studio', designation: '', employeeCode: '', joinDate: new Date().toISOString().slice(0, 10) });
      notify('Employee onboarded cleanly.');
      load();
    } catch (err) { notify(err.message, 'error'); }
  };

  return (
    <div>
      <PageHeader
        title="Studio Employees & Department Directory"
        subtitle="Manage architects, estimators, sales executives, site supervisors, procurement & finance personnel."
        actions={<button className="btn btn-primary btn-sm" onClick={() => setShowAdd(!showAdd)}><Plus size={14} /> Add Employee</button>}
      />

      {showAdd && (
        <form onSubmit={createEmployee} className="card" style={{ marginBottom: 20 }}>
          <h3 className="card-title" style={{ marginBottom: 12 }}>Add Studio Staff Member</h3>
          <div className="grid-12">
            <div className="col-4 form-group"><label className="form-label">Full Name</label><input className="form-input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            <div className="col-4 form-group"><label className="form-label">Work Email</label><input type="email" className="form-input" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
            <div className="col-4 form-group"><label className="form-label">Phone</label><input className="form-input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
            <div className="col-3 form-group">
              <label className="form-label">Role</label>
              <select className="form-select" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                {ALL_ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
            </div>
            <div className="col-3 form-group"><label className="form-label">Department</label><input className="form-input" value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} /></div>
            <div className="col-3 form-group"><label className="form-label">Designation</label><input className="form-input" value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} /></div>
            <div className="col-3 form-group"><label className="form-label">Emp Code</label><input className="form-input" placeholder="EMP-010" value={form.employeeCode} onChange={(e) => setForm({ ...form, employeeCode: e.target.value })} /></div>
          </div>
          <button type="submit" className="btn btn-primary">Create Employee Account</button>
        </form>
      )}

      <div className="table-container">
        <table className="data-table">
          <thead><tr><th>Emp Code</th><th>Name & Email</th><th>Department & Title</th><th>RBAC Role</th><th>Joined</th><th>Status</th></tr></thead>
          <tbody>
            {employees.map((e) => (
              <tr key={e.id}>
                <td><code>{e.employeeCode || 'STAFF'}</code></td>
                <td><strong>{e.name}</strong><div style={{ fontSize: 11.5, color: 'var(--text-subtle)' }}>{e.email} · {e.phone || '—'}</div></td>
                <td>{e.department || 'Operations'}<div style={{ fontSize: 11.5, color: 'var(--text-subtle)' }}>{e.designation || e.role.replace(/_/g, ' ')}</div></td>
                <td><span className="badge badge-bronze">{e.role}</span></td>
                <td className="num">{e.joinDate || String(e.createdAt).slice(0, 10)}</td>
                <td><StatusBadge status={e.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
