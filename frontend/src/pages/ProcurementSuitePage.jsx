import React, { useState, useEffect } from 'react';
import { PackageCheck, ClipboardList, ArrowDownUp, Plus, AlertTriangle } from 'lucide-react';
import { PageHeader, StatCard, StatusBadge, formatINR } from '../components/UI';

export function PurchaseRequestsPage({ projects = [], materials = [], api, notify, onRefresh }) {
  const [prs, setPrs] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ projectId: '', supplierId: '', sku: materials[0]?.sku || 'PLY-BWP-710', name: materials[0]?.name || 'CenturyPly BWP 710', qty: 20, unit: 'sheet', estRate: 2150, priority: 'HIGH', neededByDate: '', notes: '' });

  const load = async () => {
    try {
      const [prData, supData] = await Promise.all([api('/api/inventory/purchase-requests'), api('/api/partners/suppliers')]);
      setPrs(prData);
      setSuppliers(supData);
    } catch (err) { notify(err.message, 'error'); }
  };
  useEffect(() => { load(); }, []);

  const createPr = async (e) => {
    e.preventDefault();
    try {
      await api('/api/inventory/purchase-requests', {
        method: 'POST',
        body: JSON.stringify({
          projectId: form.projectId || undefined,
          supplierId: form.supplierId || undefined,
          priority: form.priority,
          neededByDate: form.neededByDate,
          notes: form.notes,
          items: [{ sku: form.sku, name: form.name, qty: Number(form.qty), unit: form.unit, estRate: Number(form.estRate) }]
        })
      });
      setShowAdd(false);
      notify('Purchase Request raised for procurement approval.');
      load();
    } catch (err) { notify(err.message, 'error'); }
  };

  const updatePrStatus = async (id, status) => {
    try {
      await api(`/api/inventory/purchase-requests/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
      notify(`Purchase Request ${status}.`);
      load();
    } catch (err) { notify(err.message, 'error'); }
  };

  const convertToPo = async (pr) => {
    try {
      const vendorId = pr.supplierId || suppliers[0]?.id;
      const po = await api(`/api/inventory/purchase-requests/${pr.id}/convert-po`, { method: 'POST', body: JSON.stringify({ vendorId }) });
      notify(`Converted ${pr.prNumber} -> Purchase Order ${po.poNumber}!`);
      load();
      if (onRefresh) onRefresh();
    } catch (err) { notify(err.message, 'error'); }
  };

  return (
    <div>
      <PageHeader
        title="Purchase Requests (Requisitions)"
        subtitle="Raise project material requisitions, approve budget, and convert approved PRs directly into Purchase Orders."
        actions={<button className="btn btn-primary btn-sm" onClick={() => setShowAdd(!showAdd)}><Plus size={14} /> Raise PR</button>}
      />

      {showAdd && (
        <form onSubmit={createPr} className="card" style={{ marginBottom: 20 }}>
          <h3 className="card-title" style={{ marginBottom: 12 }}>New Material Purchase Request</h3>
          <div className="grid-12">
            <div className="col-3 form-group">
              <label className="form-label">Project</label>
              <select className="form-select" value={form.projectId} onChange={(e) => setForm({ ...form, projectId: e.target.value })}>
                <option value="">Central Store Replenishment</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.projectNumber} — {p.name}</option>)}
              </select>
            </div>
            <div className="col-3 form-group">
              <label className="form-label">Preferred Supplier</label>
              <select className="form-select" value={form.supplierId} onChange={(e) => setForm({ ...form, supplierId: e.target.value })}>
                <option value="">Select Supplier...</option>
                {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div className="col-3 form-group">
              <label className="form-label">Material SKU</label>
              <select className="form-select" value={form.sku} onChange={(e) => {
                const mat = materials.find((m) => m.sku === e.target.value);
                if (mat) setForm({ ...form, sku: mat.sku, name: mat.name, unit: mat.unit, estRate: mat.costPrice });
              }}>
                {materials.map((m) => <option key={m.id} value={m.sku}>{m.sku} — {m.name}</option>)}
              </select>
            </div>
            <div className="col-3 form-group"><label className="form-label">Qty Needed</label><input type="number" className="form-input" required value={form.qty} onChange={(e) => setForm({ ...form, qty: Number(e.target.value) })} /></div>
            <div className="col-3 form-group"><label className="form-label">Priority</label><select className="form-select" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}><option>LOW</option><option>MEDIUM</option><option>HIGH</option><option>URGENT</option></select></div>
            <div className="col-3 form-group"><label className="form-label">Needed By</label><input type="date" className="form-input" value={form.neededByDate} onChange={(e) => setForm({ ...form, neededByDate: e.target.value })} /></div>
            <div className="col-6 form-group"><label className="form-label">Justification</label><input className="form-input" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
          </div>
          <button type="submit" className="btn btn-primary">Submit PR</button>
        </form>
      )}

      <div className="table-container">
        <table className="data-table">
          <thead><tr><th>PR #</th><th>Project</th><th>Requested Items</th><th>Est. Value</th><th>Priority</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>
            {prs.map((pr) => (
              <tr key={pr.id}>
                <td><code>{pr.prNumber}</code><div style={{ fontSize: 11.5, color: 'var(--text-subtle)' }}>By {pr.requestedBy}</div></td>
                <td>{pr.project?.name || 'Central Store'}<div style={{ fontSize: 11.5, color: 'var(--text-subtle)' }}>{pr.supplier?.name || 'Any Supplier'}</div></td>
                <td style={{ fontSize: 12.5 }}>{(pr.items || []).map((i, idx) => <div key={idx}>{i.name} × {i.qty} {i.unit}</div>)}</td>
                <td className="num"><strong>{formatINR(pr.estimatedTotal)}</strong></td>
                <td><StatusBadge status={pr.priority} /></td>
                <td><StatusBadge status={pr.status} /></td>
                <td>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {pr.status === 'PENDING' && (
                      <>
                        <button className="btn btn-primary btn-sm" onClick={() => updatePrStatus(pr.id, 'APPROVED')}>Approve</button>
                        <button className="btn btn-secondary btn-sm" onClick={() => updatePrStatus(pr.id, 'REJECTED')}>Reject</button>
                      </>
                    )}
                    {pr.status === 'APPROVED' && (
                      <button className="btn btn-bronze btn-sm" onClick={() => convertToPo(pr)}>Convert to PO</button>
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

export function GoodsReceiptNotesPage({ api, notify, onRefresh }) {
  const [grns, setGrns] = useState([]);
  const [pos, setPos] = useState([]);
  const [selectedPoId, setSelectedPoId] = useState('');
  const [notes, setNotes] = useState('Material inspected with invoice & delivery challan; zero damage.');

  const load = async () => {
    try {
      const [g, p] = await Promise.all([api('/api/inventory/grn'), api('/api/purchase-orders')]);
      setGrns(g);
      setPos(p.filter((po) => po.status !== 'RECEIVED' && po.status !== 'CANCELLED'));
    } catch (err) { notify(err.message, 'error'); }
  };
  useEffect(() => { load(); }, []);

  const recordGrn = async (e) => {
    e.preventDefault();
    if (!selectedPoId) return;
    try {
      const created = await api('/api/inventory/grn', {
        method: 'POST',
        body: JSON.stringify({ purchaseOrderId: selectedPoId, qualityStatus: 'ACCEPTED', notes })
      });
      setSelectedPoId('');
      notify(`GRN ${created.grnNumber} recorded & inventory stock incremented!`);
      load();
      if (onRefresh) onRefresh();
    } catch (err) { notify(err.message, 'error'); }
  };

  return (
    <div>
      <PageHeader title="Goods Receipt Notes (GRN)" subtitle="Inspect incoming supplier deliveries against open Purchase Orders and credit central inventory stock." />

      <form onSubmit={recordGrn} className="card" style={{ marginBottom: 20 }}>
        <h3 className="card-title" style={{ marginBottom: 12 }}>Log Inward Delivery GRN ({pos.length} Open POs)</h3>
        <div className="grid-12">
          <div className="col-5 form-group">
            <label className="form-label">Select Issued Purchase Order</label>
            <select className="form-select" required value={selectedPoId} onChange={(e) => setSelectedPoId(e.target.value)}>
              <option value="">Choose Open PO...</option>
              {pos.map((po) => <option key={po.id} value={po.id}>{po.poNumber} — {po.vendor?.name} ({formatINR(po.totalAmount)})</option>)}
            </select>
          </div>
          <div className="col-5 form-group"><label className="form-label">Inspection Notes</label><input className="form-input" value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
          <div className="col-2" style={{ display: 'flex', alignItems: 'flex-end', paddingBottom: 14 }}>
            <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>Record GRN</button>
          </div>
        </div>
      </form>

      <div className="table-container">
        <table className="data-table">
          <thead><tr><th>GRN #</th><th>PO Ref & Supplier</th><th>Received By & Date</th><th>Items Verified</th><th>QC Result</th></tr></thead>
          <tbody>
            {grns.map((g) => (
              <tr key={g.id}>
                <td><code>{g.grnNumber}</code></td>
                <td><code>{g.purchaseOrder?.poNumber}</code> · {g.purchaseOrder?.vendor?.name}</td>
                <td>{g.receivedBy}<div style={{ fontSize: 11.5, color: 'var(--text-subtle)' }}>{g.receivedDate}</div></td>
                <td style={{ fontSize: 12 }}>{(g.itemsReceived || []).map((i, idx) => <div key={idx}>{i.name} × {i.qty} {i.unit}</div>)}</td>
                <td><StatusBadge status={g.qualityStatus} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function InventoryTransactionsPage({ projects = [], materials = [], api, notify, onRefresh }) {
  const [txs, setTxs] = useState([]);
  const [issues, setIssues] = useState([]);
  const [issueForm, setIssueForm] = useState({ projectId: projects[0]?.id || '', materialId: materials[0]?.id || '', quantity: 5, issuedTo: 'Buildcraft Carpentry Team', purpose: 'Site cabinet installation', wastageQty: 0 });

  const load = async () => {
    try {
      const [t, i] = await Promise.all([api('/api/inventory/transactions'), api('/api/inventory/issues')]);
      setTxs(t);
      setIssues(i);
    } catch (err) { notify(err.message, 'error'); }
  };
  useEffect(() => { load(); }, []);

  const issueToSite = async (e) => {
    e.preventDefault();
    try {
      const res = await api('/api/inventory/issue', { method: 'POST', body: JSON.stringify(issueForm) });
      notify(`Material issue ${res.issueNumber} logged & stock updated.`);
      load();
      if (onRefresh) onRefresh();
    } catch (err) { notify(err.message, 'error'); }
  };

  const returnMaterial = async (issueId) => {
    try {
      await api(`/api/inventory/issues/${issueId}/return`, { method: 'POST', body: JSON.stringify({ returnedQty: 1 }) });
      notify('1 unit returned to central store.');
      load();
      if (onRefresh) onRefresh();
    } catch (err) { notify(err.message, 'error'); }
  };

  const lowStock = materials.filter((m) => m.stockQty <= m.minStock);

  return (
    <div>
      <PageHeader title="Inventory Ledger & Site Material Issues" subtitle="Issue materials to active projects, prevent negative stock, and track returns & wastage." />

      <div className="stats-grid">
        <StatCard label="Active SKUs" value={materials.length} meta="Central warehouse" icon={PackageCheck} accent="bronze" />
        <StatCard label="Low Stock Alerts" value={lowStock.length} meta={lowStock[0] ? `Lowest: ${lowStock[0].sku}` : 'All stock healthy'} icon={AlertTriangle} />
        <StatCard label="Site Issues Logged" value={issues.length} meta="Material consumption audit" icon={ArrowDownUp} accent="sage" />
      </div>

      <form onSubmit={issueToSite} className="card" style={{ marginBottom: 20 }}>
        <h3 className="card-title" style={{ marginBottom: 12 }}>Issue Stock to Project Site (Zero Negative Stock Guarded)</h3>
        <div className="grid-12">
          <div className="col-3 form-group">
            <label className="form-label">Project</label>
            <select className="form-select" required value={issueForm.projectId} onChange={(e) => setIssueForm({ ...issueForm, projectId: e.target.value })}>
              <option value="">Select Project...</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.projectNumber} — {p.name}</option>)}
            </select>
          </div>
          <div className="col-3 form-group">
            <label className="form-label">Material SKU</label>
            <select className="form-select" required value={issueForm.materialId} onChange={(e) => setIssueForm({ ...issueForm, materialId: e.target.value })}>
              <option value="">Select Material...</option>
              {materials.map((m) => <option key={m.id} value={m.id}>{m.sku} ({m.stockQty} {m.unit} avail)</option>)}
            </select>
          </div>
          <div className="col-2 form-group"><label className="form-label">Qty Issued</label><input type="number" step="0.5" min="0.5" className="form-input" required value={issueForm.quantity} onChange={(e) => setIssueForm({ ...issueForm, quantity: Number(e.target.value) })} /></div>
          <div className="col-2 form-group"><label className="form-label">Issued To</label><input className="form-input" required value={issueForm.issuedTo} onChange={(e) => setIssueForm({ ...issueForm, issuedTo: e.target.value })} /></div>
          <div className="col-2" style={{ display: 'flex', alignItems: 'flex-end', paddingBottom: 14 }}>
            <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>Issue Stock</button>
          </div>
        </div>
      </form>

      <div className="grid-12">
        <div className="col-6 card">
          <h3 className="card-title" style={{ marginBottom: 12 }}>Site Material Consumption ({issues.length})</h3>
          <div className="table-container">
            <table className="data-table">
              <thead><tr><th>Issue #</th><th>Project & Material</th><th>Qty / Ret / Waste</th><th>Action</th></tr></thead>
              <tbody>
                {issues.map((i) => (
                  <tr key={i.id}>
                    <td><code>{i.issueNumber}</code><div style={{ fontSize: 11 }}>{i.issueDate}</div></td>
                    <td><strong>{i.material?.name}</strong><div style={{ fontSize: 11.5, color: 'var(--text-subtle)' }}>{i.project?.name}</div></td>
                    <td className="num">{i.quantity} / {i.returnedQty} / {i.wastageQty}</td>
                    <td><button className="btn btn-secondary btn-sm" onClick={() => returnMaterial(i.id)}>+1 Return</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="col-6 card">
          <h3 className="card-title" style={{ marginBottom: 12 }}>Stock Ledger Transactions</h3>
          <div className="table-container">
            <table className="data-table">
              <thead><tr><th>Type</th><th>Material</th><th>Delta</th><th>Balance</th><th>Ref</th></tr></thead>
              <tbody>
                {txs.map((t) => (
                  <tr key={t.id}>
                    <td><StatusBadge status={t.txType} /></td>
                    <td>{t.material?.sku} — {t.material?.name}</td>
                    <td className="num" style={{ color: t.quantity >= 0 ? 'var(--success)' : 'var(--danger)', fontWeight: 700 }}>{t.quantity > 0 ? `+${t.quantity}` : t.quantity}</td>
                    <td className="num"><strong>{t.balanceAfter}</strong></td>
                    <td><code>{t.referenceNo}</code></td>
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
