import React, { useState, useEffect } from 'react';
import { Briefcase, Plus, Printer, CheckCircle2, Clock } from 'lucide-react';
import { PageHeader, StatCard, StatusBadge, formatINR } from '../components/UI';

const WO_STATUSES = ['DRAFT', 'ISSUED', 'IN_PROGRESS', 'ON_HOLD', 'COMPLETED', 'CLOSED'];

export default function WorkOrdersPage({ projects = [], user, api, notify, onRefresh }) {
  const [workOrders, setWorkOrders] = useState([]);
  const [selected, setSelected] = useState(null);
  const [vendors, setVendors] = useState([]);
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({
    projectId: '',
    vendorId: '',
    title: '',
    scopeOfWork: '',
    startDate: new Date().toISOString().slice(0, 10),
    targetEndDate: '',
    assignedSupervisor: '',
    subtotal: 250000
  });

  const isCustomer = user?.role === 'CUSTOMER';

  const load = async () => {
    try {
      const list = await api('/api/work-orders');
      setWorkOrders(list);
      if (list.length && (!selected || !list.some((w) => w.id === selected.id))) {
        setSelected(list[0]);
      } else if (selected) {
        setSelected(list.find((w) => w.id === selected.id) || list[0]);
      }
      if (!isCustomer) {
        const v = await api('/api/partners/vendors');
        setVendors(v);
      }
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  useEffect(() => { load(); }, []);

  const createWorkOrder = async (e) => {
    e.preventDefault();
    try {
      const created = await api('/api/work-orders', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          vendorId: form.vendorId || undefined,
          lineItems: [
            { itemName: form.title, category: 'Turnkey Scope', roomName: 'Site Wide', unit: 'job', quantity: 1, unitRate: Number(form.subtotal || 0) }
          ]
        })
      });
      setShowCreate(false);
      setForm({ projectId: '', vendorId: '', title: '', scopeOfWork: '', startDate: new Date().toISOString().slice(0, 10), targetEndDate: '', assignedSupervisor: '', subtotal: 250000 });
      setSelected(created);
      notify(`Work Order ${created.workOrderNumber} issued.`);
      load();
      if (onRefresh) onRefresh();
    } catch (err) { notify(err.message, 'error'); }
  };

  const updateWo = async (id, patch) => {
    try {
      await api(`/api/work-orders/${id}`, { method: 'PATCH', body: JSON.stringify(patch) });
      notify('Work Order updated.');
      load();
    } catch (err) { notify(err.message, 'error'); }
  };

  const updateMilestoneStatus = async (milestoneId, status) => {
    try {
      await api(`/api/work-orders/milestones/${milestoneId}`, { method: 'PATCH', body: JSON.stringify({ status }) });
      notify('Execution milestone updated.');
      load();
    } catch (err) { notify(err.message, 'error'); }
  };

  const updateItemStatus = async (itemId, status) => {
    try {
      await api(`/api/work-orders/items/${itemId}`, { method: 'PATCH', body: JSON.stringify({ status }) });
      notify('Scope line item updated.');
      load();
    } catch (err) { notify(err.message, 'error'); }
  };

  const totalValue = workOrders.reduce((s, w) => s + (w.totalAmount || 0), 0);
  const inProgressCount = workOrders.filter((w) => ['ISSUED', 'IN_PROGRESS'].includes(w.status)).length;

  return (
    <div>
      <PageHeader
        title="Work Order Management"
        subtitle={isCustomer ? 'Approved execution scope, delivery schedule & milestone sign-offs for your residence' : 'Convert accepted quotations into vendor/site Work Orders with milestones & line items'}
        actions={
          <div style={{ display: 'flex', gap: 8 }}>
            {selected && (
              <button className="btn btn-secondary btn-sm no-print" onClick={() => window.print()}>
                <Printer size={14} /> Print Work Order
              </button>
            )}
            {!isCustomer && (
              <button className="btn btn-primary btn-sm no-print" onClick={() => setShowCreate(!showCreate)}>
                <Plus size={14} /> New Work Order
              </button>
            )}
          </div>
        }
      />

      <div className="stats-grid no-print">
        <StatCard label="Total Work Orders" value={workOrders.length} meta={`${inProgressCount} Active on site`} icon={Briefcase} accent="bronze" />
        <StatCard label="Committed Contract Value" value={formatINR(totalValue)} meta="Incl. 18% GST" icon={CheckCircle2} accent="sage" />
        <StatCard label="Completed Orders" value={workOrders.filter((w) => ['COMPLETED', 'CLOSED'].includes(w.status)).length} meta="Ready for final billing" icon={Clock} />
      </div>

      {showCreate && !isCustomer && (
        <form onSubmit={createWorkOrder} className="card no-print" style={{ marginBottom: 20 }}>
          <h3 className="card-title" style={{ marginBottom: 12 }}>Issue Standalone Work Order</h3>
          <div className="grid-12">
            <div className="col-4 form-group">
              <label className="form-label">Project</label>
              <select className="form-select" required value={form.projectId} onChange={(e) => setForm({ ...form, projectId: e.target.value })}>
                <option value="">Select Project...</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.projectNumber} — {p.name}</option>)}
              </select>
            </div>
            <div className="col-4 form-group">
              <label className="form-label">Execution Vendor / Contractor</label>
              <select className="form-select" value={form.vendorId} onChange={(e) => setForm({ ...form, vendorId: e.target.value })}>
                <option value="">In-House Site Team</option>
                {vendors.map((v) => <option key={v.id} value={v.id}>{v.name} ({v.category})</option>)}
              </select>
            </div>
            <div className="col-4 form-group"><label className="form-label">Contract Subtotal (Excl. GST)</label><input type="number" className="form-input" required value={form.subtotal} onChange={(e) => setForm({ ...form, subtotal: Number(e.target.value) })} /></div>
            <div className="col-6 form-group"><label className="form-label">Work Order Title</label><input className="form-input" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Carpentry & Kitchen Installation Package" /></div>
            <div className="col-3 form-group"><label className="form-label">Start Date</label><input type="date" className="form-input" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} /></div>
            <div className="col-3 form-group"><label className="form-label">Target End Date</label><input type="date" className="form-input" value={form.targetEndDate} onChange={(e) => setForm({ ...form, targetEndDate: e.target.value })} /></div>
            <div className="col-12 form-group"><label className="form-label">Scope of Work</label><textarea className="form-textarea" rows={2} value={form.scopeOfWork} onChange={(e) => setForm({ ...form, scopeOfWork: e.target.value })} /></div>
          </div>
          <button type="submit" className="btn btn-primary">Issue Work Order</button>
        </form>
      )}

      <div className="grid-12">
        <div className="col-4 no-print" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {workOrders.map((wo) => (
            <div
              key={wo.id}
              className="card"
              style={{
                padding: 16,
                cursor: 'pointer',
                borderColor: selected?.id === wo.id ? 'var(--bronze)' : 'var(--border)'
              }}
              onClick={() => setSelected(wo)}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <code>{wo.workOrderNumber}</code>
                <StatusBadge status={wo.status} />
              </div>
              <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 4 }}>{wo.title}</div>
              <div style={{ fontSize: 12, color: 'var(--text-subtle)', marginBottom: 6 }}>
                {wo.project?.name} {!isCustomer && wo.vendor ? `· ${wo.vendor.name}` : ''}
              </div>
              <div className="num" style={{ fontWeight: 800, color: 'var(--bronze-dark)' }}>{formatINR(wo.totalAmount)}</div>
            </div>
          ))}
          {!workOrders.length && <div className="card" style={{ textAlign: 'center', color: 'var(--text-subtle)' }}>No work orders issued yet.</div>}
        </div>

        <div className="col-8">
          {selected ? (
            <div className="card" style={{ padding: 28 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '2px solid var(--charcoal)', paddingBottom: 16, marginBottom: 18 }}>
                <div>
                  <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.1em', color: 'var(--bronze)', textTransform: 'uppercase' }}>
                    WORK ORDER · {selected.workOrderNumber}
                  </div>
                  <h2 className="serif-title" style={{ fontSize: 24, marginTop: 4 }}>{selected.title}</h2>
                  <div style={{ fontSize: 12.5, color: 'var(--text-subtle)' }}>
                    Project: <strong>{selected.project?.projectNumber} — {selected.project?.name}</strong>
                    {selected.proposal ? ` · Quotation: ${selected.proposal.quotationNumber || selected.proposal.proposalNumber}` : ''}
                  </div>
                </div>
                {!isCustomer ? (
                  <select className="form-select no-print" style={{ width: 170 }} value={selected.status} onChange={(e) => updateWo(selected.id, { status: e.target.value })}>
                    {WO_STATUSES.map((st) => <option key={st} value={st}>{st}</option>)}
                  </select>
                ) : (
                  <StatusBadge status={selected.status} />
                )}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, background: 'var(--ivory)', padding: 14, borderRadius: 10, marginBottom: 18, fontSize: 13 }}>
                <div><span style={{ color: 'var(--text-subtle)' }}>Schedule:</span> <strong>{selected.startDate || 'TBD'} → {selected.targetEndDate || 'TBD'}</strong></div>
                <div><span style={{ color: 'var(--text-subtle)' }}>Site Supervisor:</span> <strong>{selected.assignedSupervisor || 'Site Lead'}</strong></div>
                {!isCustomer && (
                  <div><span style={{ color: 'var(--text-subtle)' }}>Assigned Contractor:</span> <strong>{selected.vendor?.name || 'In-House Studio Team'}</strong></div>
                )}
                <div><span style={{ color: 'var(--text-subtle)' }}>Total Value (Incl. GST):</span> <strong className="num">{formatINR(selected.totalAmount)}</strong></div>
              </div>

              {selected.scopeOfWork && (
                <p style={{ fontSize: 13.5, color: 'var(--text-muted)', marginBottom: 18 }}>{selected.scopeOfWork}</p>
              )}

              <h4 style={{ fontSize: 13.5, fontWeight: 700, marginBottom: 8 }}>Scope Line Items ({selected.lineItems?.length || 0})</h4>
              <div className="table-container" style={{ marginBottom: 20 }}>
                <table className="data-table">
                  <thead><tr><th>Item</th><th>Room</th><th>Qty</th><th>Amount</th><th>Status</th></tr></thead>
                  <tbody>
                    {(selected.lineItems || []).map((li) => (
                      <tr key={li.id}>
                        <td><strong>{li.itemName}</strong><div style={{ fontSize: 11.5, color: 'var(--text-subtle)' }}>{li.category}</div></td>
                        <td>{li.roomName}</td>
                        <td className="num">{li.quantity} {li.unit}</td>
                        <td className="num"><strong>{formatINR(li.amount)}</strong></td>
                        <td>
                          {!isCustomer ? (
                            <select className="form-select" style={{ padding: '4px 8px', fontSize: 12 }} value={li.status} onChange={(e) => updateItemStatus(li.id, e.target.value)}>
                              <option value="PENDING">PENDING</option><option value="IN_PROGRESS">IN_PROGRESS</option><option value="COMPLETED">COMPLETED</option>
                            </select>
                          ) : <StatusBadge status={li.status} />}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <h4 style={{ fontSize: 13.5, fontWeight: 700, marginBottom: 8 }}>Execution & Billing Milestones ({selected.milestones?.length || 0})</h4>
              <div className="table-container">
                <table className="data-table">
                  <thead><tr><th>Milestone</th><th>Share</th><th>Value</th><th>Due Date</th><th>Status</th></tr></thead>
                  <tbody>
                    {(selected.milestones || []).map((m) => (
                      <tr key={m.id}>
                        <td><strong>{m.title}</strong></td>
                        <td className="num">{m.percentage}%</td>
                        <td className="num">{formatINR(m.amount)}</td>
                        <td className="num">{m.dueDate || '—'}</td>
                        <td>
                          {!isCustomer ? (
                            <select className="form-select" style={{ padding: '4px 8px', fontSize: 12 }} value={m.status} onChange={(e) => updateMilestoneStatus(m.id, e.target.value)}>
                              <option value="PENDING">PENDING</option><option value="IN_PROGRESS">IN_PROGRESS</option><option value="COMPLETED">COMPLETED</option>
                            </select>
                          ) : <StatusBadge status={m.status} />}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="card" style={{ textAlign: 'center', padding: 48, color: 'var(--text-subtle)' }}>
              Select a Work Order to inspect scope items and execution milestones.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
