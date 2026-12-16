import React, { useState, useEffect } from 'react';
import { Truck, Package, Plus, Star, CreditCard, Briefcase } from 'lucide-react';
import { PageHeader, StatCard, StatusBadge, formatINR } from '../components/UI';

function PartnerDirectory({ mode, projects = [], api, notify }) {
  const isSupplier = mode === 'SUPPLIER';
  const [partners, setPartners] = useState([]);
  const [selected, setSelected] = useState(null);
  const [showAdd, setShowAdd] = useState(false);
  const [payModal, setPayModal] = useState(null);
  const [payForm, setPayForm] = useState({ projectId: '', amount: 25000, referenceType: isSupplier ? 'PURCHASE_ORDER' : 'WORK_ORDER', referenceId: '', paymentMode: 'NEFT', transactionRef: '', notes: '' });
  const [form, setForm] = useState({
    partnerType: mode,
    name: '',
    category: isSupplier ? 'Plywood & Laminates' : 'Carpentry Contractor',
    specialization: '',
    contactPerson: '',
    email: '',
    phone: '',
    city: 'Bengaluru',
    serviceLocations: 'Bengaluru',
    gstin: '',
    paymentTerms: '30 Days Net',
    leadTimeDays: 3,
    contractsSummary: '',
    rating: 4.7
  });

  const load = async () => {
    try {
      const list = await api(isSupplier ? '/api/partners/suppliers' : '/api/partners/vendors');
      setPartners(list);
      if (list.length && (!selected || !list.some((p) => p.id === selected.id))) setSelected(list[0]);
      else if (selected) setSelected(list.find((p) => p.id === selected.id) || list[0]);
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  useEffect(() => { setSelected(null); load(); }, [mode]);

  const createPartner = async (e) => {
    e.preventDefault();
    try {
      const created = await api('/api/partners', { method: 'POST', body: JSON.stringify({ ...form, partnerType: mode }) });
      setShowAdd(false);
      setForm({ ...form, name: '', specialization: '', contactPerson: '', email: '', phone: '', gstin: '' });
      setSelected(created);
      notify(`${isSupplier ? 'Material Supplier' : 'Execution Vendor'} added.`);
      load();
    } catch (err) { notify(err.message, 'error'); }
  };

  const submitPayment = async (e) => {
    e.preventDefault();
    if (!payModal) return;
    try {
      await api('/api/partners/payments', {
        method: 'POST',
        body: JSON.stringify({ ...payForm, vendorId: payModal.id, projectId: payForm.projectId || undefined })
      });
      setPayModal(null);
      notify(`Payment recorded for ${payModal.name}.`);
      load();
    } catch (err) { notify(err.message, 'error'); }
  };

  return (
    <div>
      <PageHeader
        title={isSupplier ? 'Suppliers & Material Catalogues' : 'Execution Vendors & Contractors'}
        subtitle={isSupplier
          ? 'Manage wholesale material suppliers, SKU rate sheets, lead times, POs & settlement ledger'
          : 'Manage carpentry, MEP, ceiling & surface finishing contractors, SLA rate cards & work order payouts'}
        actions={<button className="btn btn-primary btn-sm" onClick={() => setShowAdd(!showAdd)}><Plus size={14} /> Add {isSupplier ? 'Supplier' : 'Vendor'}</button>}
      />

      <div className="stats-grid">
        <StatCard label={isSupplier ? 'Active Suppliers' : 'Empanelled Contractors'} value={partners.length} meta="Verified GST partners" icon={isSupplier ? Package : Truck} accent="bronze" />
        <StatCard label="Average SLA Rating" value={`${partners.length ? (partners.reduce((s, p) => s + p.rating, 0) / partners.length).toFixed(1) : '4.5'} ★`} meta="Site quality & timeliness" icon={Star} accent="sage" />
        <StatCard label={isSupplier ? 'Linked SKUs Supplied' : 'Assigned Work Orders'} value={partners.reduce((s, p) => s + (isSupplier ? (p._count?.materials || 0) : (p._count?.workOrders || 0)), 0)} meta="Tracked in ERP" icon={Briefcase} />
      </div>

      {showAdd && (
        <form onSubmit={createPartner} className="card" style={{ marginBottom: 20 }}>
          <h3 className="card-title" style={{ marginBottom: 12 }}>Onboard New {isSupplier ? 'Supplier' : 'Vendor'}</h3>
          <div className="grid-12">
            <div className="col-4 form-group"><label className="form-label">Company Name</label><input className="form-input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            <div className="col-4 form-group"><label className="form-label">Category</label><input className="form-input" required value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} /></div>
            <div className="col-4 form-group"><label className="form-label">Contact Person</label><input className="form-input" value={form.contactPerson} onChange={(e) => setForm({ ...form, contactPerson: e.target.value })} /></div>
            <div className="col-4 form-group"><label className="form-label">Email</label><input className="form-input" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
            <div className="col-4 form-group"><label className="form-label">Phone</label><input className="form-input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
            <div className="col-4 form-group"><label className="form-label">GSTIN</label><input className="form-input" value={form.gstin} onChange={(e) => setForm({ ...form, gstin: e.target.value })} /></div>
            <div className="col-4 form-group"><label className="form-label">Service Locations</label><input className="form-input" value={form.serviceLocations} onChange={(e) => setForm({ ...form, serviceLocations: e.target.value })} /></div>
            <div className="col-4 form-group"><label className="form-label">Payment Terms</label><input className="form-input" value={form.paymentTerms} onChange={(e) => setForm({ ...form, paymentTerms: e.target.value })} /></div>
            <div className="col-4 form-group"><label className="form-label">Lead Time (Days)</label><input type="number" className="form-input" value={form.leadTimeDays} onChange={(e) => setForm({ ...form, leadTimeDays: Number(e.target.value) })} /></div>
            <div className="col-12 form-group"><label className="form-label">Specialization / Contract Summary</label><input className="form-input" value={form.specialization} onChange={(e) => setForm({ ...form, specialization: e.target.value })} /></div>
          </div>
          <button type="submit" className="btn btn-primary">Save {isSupplier ? 'Supplier' : 'Vendor'}</button>
        </form>
      )}

      <div className="grid-12">
        <div className="col-4" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {partners.map((p) => (
            <div key={p.id} className="card" style={{ padding: 16, cursor: 'pointer', borderColor: selected?.id === p.id ? 'var(--bronze)' : 'var(--border)' }} onClick={() => setSelected(p)}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                <span className="badge badge-bronze">{p.category}</span>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--bronze-dark)' }}>{p.rating} ★</span>
              </div>
              <div style={{ fontWeight: 700, fontSize: 14.5 }}>{p.name}</div>
              <div style={{ fontSize: 12, color: 'var(--text-subtle)' }}>{p.contactPerson} · {p.city} · {p.leadTimeDays}d lead</div>
            </div>
          ))}
        </div>

        <div className="col-8">
          {selected ? (
            <div className="card" style={{ padding: 24 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16, flexWrap: 'wrap', gap: 10 }}>
                <div>
                  <span className="badge badge-neutral">{isSupplier ? 'WHOLESALE SUPPLIER' : 'EXECUTION VENDOR'}</span>
                  <h2 className="serif-title" style={{ fontSize: 24, marginTop: 6 }}>{selected.name}</h2>
                  <div style={{ fontSize: 13, color: 'var(--text-subtle)' }}>
                    {selected.specialization || selected.category} · GSTIN: {selected.gstin || 'Unregistered'} · Terms: {selected.paymentTerms}
                  </div>
                </div>
                <button className="btn btn-bronze btn-sm" onClick={() => setPayModal(selected)}>
                  <CreditCard size={14} /> Record Payment
                </button>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, background: 'var(--ivory)', padding: 14, borderRadius: 10, marginBottom: 18, fontSize: 13 }}>
                <div><strong>Contact:</strong> {selected.contactPerson || '—'} ({selected.phone || '—'})</div>
                <div><strong>Service Zones:</strong> {selected.serviceLocations || selected.city}</div>
                <div><strong>Email:</strong> {selected.email || '—'}</div>
                <div><strong>SLA / Contract:</strong> {selected.contractsSummary || 'Standard Turnkey Terms'}</div>
              </div>

              {!isSupplier && Array.isArray(selected.rateCard) && selected.rateCard.length > 0 && (
                <div style={{ marginBottom: 20 }}>
                  <h4 style={{ fontSize: 13.5, fontWeight: 700, marginBottom: 8 }}>Agreed Rate Card</h4>
                  <div className="table-container">
                    <table className="data-table">
                      <thead><tr><th>Scope Item</th><th>Unit</th><th>Contract Rate</th></tr></thead>
                      <tbody>
                        {selected.rateCard.map((r, i) => (
                          <tr key={i}><td><strong>{r.item}</strong></td><td>{r.unit}</td><td className="num"><strong>{formatINR(r.rate)}</strong></td></tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {isSupplier && (
                <div style={{ marginBottom: 20 }}>
                  <h4 style={{ fontSize: 13.5, fontWeight: 700, marginBottom: 8 }}>Supplier Product Catalogue ({selected.materials?.length || 0} SKUs)</h4>
                  <div className="table-container">
                    <table className="data-table">
                      <thead><tr><th>SKU</th><th>Material</th><th>Cost Price</th><th>MRP / Selling</th><th>Stock</th></tr></thead>
                      <tbody>
                        {(selected.materials || []).map((m) => (
                          <tr key={m.id}>
                            <td><code>{m.sku}</code></td>
                            <td><strong>{m.name}</strong></td>
                            <td className="num">{formatINR(m.costPrice)} / {m.unit}</td>
                            <td className="num">{formatINR(m.unitPrice)}</td>
                            <td className="num">{m.stockQty} {m.unit}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <h4 style={{ fontSize: 13.5, fontWeight: 700, marginBottom: 8 }}>Settlement Ledger ({selected.vendorPayments?.length || 0})</h4>
              <div className="table-container">
                <table className="data-table">
                  <thead><tr><th>Voucher #</th><th>Date</th><th>Ref</th><th>Mode</th><th>Amount</th><th>Status</th></tr></thead>
                  <tbody>
                    {(selected.vendorPayments || []).map((vp) => (
                      <tr key={vp.id}>
                        <td><code>{vp.paymentNumber}</code></td>
                        <td className="num">{vp.paymentDate}</td>
                        <td>{vp.referenceType} {vp.referenceId ? `(${vp.referenceId})` : ''}</td>
                        <td>{vp.paymentMode}</td>
                        <td className="num"><strong>{formatINR(vp.amount)}</strong></td>
                        <td><StatusBadge status={vp.status} /></td>
                      </tr>
                    ))}
                    {!selected.vendorPayments?.length && <tr><td colSpan={6} style={{ textAlign: 'center', color: 'var(--text-subtle)' }}>No disbursements logged yet.</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="card" style={{ textAlign: 'center', padding: 48, color: 'var(--text-subtle)' }}>Select a record to inspect.</div>
          )}
        </div>
      </div>

      {payModal && (
        <div className="modal-backdrop" onClick={() => setPayModal(null)}>
          <form onSubmit={submitPayment} className="modal" style={{ maxWidth: 480 }} onClick={(e) => e.stopPropagation()}>
            <h3 className="card-title" style={{ marginBottom: 12 }}>Record Payout — {payModal.name}</h3>
            <div className="grid-12">
              <div className="col-6 form-group">
                <label className="form-label">Project (Optional)</label>
                <select className="form-select" value={payForm.projectId} onChange={(e) => setPayForm({ ...payForm, projectId: e.target.value })}>
                  <option value="">General Account</option>
                  {projects.map((p) => <option key={p.id} value={p.id}>{p.projectNumber} — {p.name}</option>)}
                </select>
              </div>
              <div className="col-6 form-group"><label className="form-label">Amount (₹)</label><input type="number" className="form-input" required value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: Number(e.target.value) })} /></div>
              <div className="col-6 form-group"><label className="form-label">Reference ID</label><input className="form-input" placeholder="WO / PO Number" value={payForm.referenceId} onChange={(e) => setPayForm({ ...payForm, referenceId: e.target.value })} /></div>
              <div className="col-6 form-group">
                <label className="form-label">Payment Mode</label>
                <select className="form-select" value={payForm.paymentMode} onChange={(e) => setPayForm({ ...payForm, paymentMode: e.target.value })}>
                  <option>NEFT</option><option>RTGS</option><option>UPI</option><option>Cheque</option>
                </select>
              </div>
              <div className="col-12 form-group"><label className="form-label">UTR / Transaction Reference</label><input className="form-input" value={payForm.transactionRef} onChange={(e) => setPayForm({ ...payForm, transactionRef: e.target.value })} /></div>
            </div>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setPayModal(null)}>Cancel</button>
              <button type="submit" className="btn btn-primary">Record Disbursement</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export function VendorsPage(props) { return <PartnerDirectory mode="VENDOR" {...props} />; }
export function SuppliersPage(props) { return <PartnerDirectory mode="SUPPLIER" {...props} />; }
