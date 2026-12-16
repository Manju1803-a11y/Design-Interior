import React, { useState, useEffect } from 'react';
import {
  Building2, Plus, UserCheck, ShoppingCart, CheckCircle2, CreditCard,
  Upload, FileText, MessageSquare, Send, Shield, Settings as SettingsIcon,
  ClipboardList, PackageCheck, DollarSign, Trash2, Edit3, Columns, List
} from 'lucide-react';
import { PageHeader, StatusBadge, formatINR } from '../components/UI';

const API_BASE = import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://localhost:4000' : '');

// ── 1. PROPERTIES PAGE ─────────────────────────────────────────────────────────
export function PropertiesPage({ properties = [], customers = [], user, api, onRefresh, notify }) {
  const [showAdd, setShowAdd] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState({
    name: '', propertyType: 'Apartment', address: '', city: 'Bengaluru', state: 'Karnataka', pinCode: '',
    builtUpArea: 1400, carpetArea: 1120, bedrooms: 2, bathrooms: 2, floorNumber: 4, customerId: customers[0]?.id || ''
  });

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      if (editingId) {
        await api(`/api/properties/${editingId}`, { method: 'PUT', body: JSON.stringify(form) });
        notify('Property updated successfully.');
      } else {
        await api('/api/properties', { method: 'POST', body: JSON.stringify(form) });
        notify('Property registered successfully.');
      }
      setShowAdd(false);
      setEditingId(null);
      setForm({ name: '', propertyType: 'Apartment', address: '', city: 'Bengaluru', state: 'Karnataka', pinCode: '', builtUpArea: 1400, carpetArea: 1120, bedrooms: 2, bathrooms: 2, floorNumber: 4, customerId: customers[0]?.id || '' });
      onRefresh();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const startEdit = (p) => {
    setEditingId(p.id);
    setForm({
      name: p.name, propertyType: p.propertyType, address: p.address || '', city: p.city || 'Bengaluru',
      state: p.state || 'Karnataka', pinCode: p.pinCode || '', builtUpArea: p.builtUpArea,
      carpetArea: p.carpetArea, bedrooms: p.bedrooms, bathrooms: p.bathrooms, floorNumber: p.floorNumber || 1,
      customerId: p.customerId
    });
    setShowAdd(true);
  };

  const deleteProp = async (id) => {
    try {
      await api(`/api/properties/${id}`, { method: 'DELETE' });
      notify('Property deleted.');
      onRefresh();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  return (
    <div>
      <PageHeader
        title={user?.role === 'CUSTOMER' ? 'My Properties' : 'Customer Properties Registry'}
        subtitle="Manage apartments, villas, commercial spaces, and spatial specifications"
        actions={
          <button className="btn btn-primary btn-sm" onClick={() => { setEditingId(null); setShowAdd(!showAdd); }}>
            <Plus size={14} /> {showAdd ? 'Cancel' : 'Add Property'}
          </button>
        }
      />

      {showAdd && (
        <form onSubmit={handleSave} className="card" style={{ marginBottom: 24 }}>
          <h3 className="card-title" style={{ marginBottom: 14 }}>{editingId ? 'Edit Property Details' : 'Register New Property'}</h3>
          <div className="grid-12">
            <div className="col-6 form-group">
              <label className="form-label">Property Name / Unit</label>
              <input className="form-input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Sobha Dream Acres - Wing B 504" />
            </div>
            <div className="col-3 form-group">
              <label className="form-label">Typology</label>
              <select className="form-select" value={form.propertyType} onChange={(e) => setForm({ ...form, propertyType: e.target.value })}>
                <option>Apartment</option><option>Villa</option><option>Independent House</option><option>Office</option><option>Commercial Building</option>
              </select>
            </div>
            <div className="col-3 form-group">
              <label className="form-label">City</label>
              <input className="form-input" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
            </div>
            <div className="col-3 form-group">
              <label className="form-label">Built-Up Area (sqft)</label>
              <input type="number" className="form-input" required value={form.builtUpArea} onChange={(e) => setForm({ ...form, builtUpArea: e.target.value })} />
            </div>
            <div className="col-3 form-group">
              <label className="form-label">Carpet Area (sqft)</label>
              <input type="number" className="form-input" value={form.carpetArea} onChange={(e) => setForm({ ...form, carpetArea: e.target.value })} />
            </div>
            <div className="col-3 form-group">
              <label className="form-label">Bedrooms</label>
              <input type="number" className="form-input" value={form.bedrooms} onChange={(e) => setForm({ ...form, bedrooms: e.target.value })} />
            </div>
            <div className="col-3 form-group">
              <label className="form-label">Bathrooms</label>
              <input type="number" className="form-input" value={form.bathrooms} onChange={(e) => setForm({ ...form, bathrooms: e.target.value })} />
            </div>
            {user?.role !== 'CUSTOMER' && customers.length > 0 && !editingId && (
              <div className="col-6 form-group">
                <label className="form-label">Owner / Customer</label>
                <select className="form-select" value={form.customerId} onChange={(e) => setForm({ ...form, customerId: e.target.value })}>
                  {customers.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.email})</option>)}
                </select>
              </div>
            )}
          </div>
          <button type="submit" className="btn btn-primary">{editingId ? 'Save Changes' : 'Save Property'}</button>
        </form>
      )}

      <div className="grid-12">
        {properties.map((p) => (
          <div key={p.id} className="col-6 card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 }}>
              <div>
                <span className="badge badge-bronze">{p.propertyType}</span>
                <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: 16.5, fontWeight: 700, marginTop: 8 }}>{p.name}</h3>
                <p style={{ fontSize: 13, color: 'var(--text-subtle)' }}>{p.address ? `${p.address}, ` : ''}{p.city}, {p.state}</p>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button className="btn-icon" style={{ width: 32, height: 32 }} onClick={() => startEdit(p)} title="Edit Property"><Edit3 size={14} /></button>
                <button className="btn-icon" style={{ width: 32, height: 32, color: 'var(--danger)' }} onClick={() => deleteProp(p.id)} title="Delete Property"><Trash2 size={14} /></button>
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, padding: 12, background: 'var(--ivory)', borderRadius: 10, fontSize: 12.5 }}>
              <div><span style={{ color: 'var(--text-subtle)' }}>Built-Up</span><div><strong className="num">{p.builtUpArea} sqft</strong></div></div>
              <div><span style={{ color: 'var(--text-subtle)' }}>Carpet</span><div><strong className="num">{p.carpetArea} sqft</strong></div></div>
              <div><span style={{ color: 'var(--text-subtle)' }}>Config</span><div><strong>{p.bedrooms}BHK · {p.bathrooms} Bath</strong></div></div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── 2. CRM & LEADS PAGE (TABLE + KANBAN PIPELINE) ──────────────────────────────
export function LeadsCrmPage({ api, notify, onRefresh }) {
  const [leads, setLeads] = useState([]);
  const [viewMode, setViewMode] = useState('kanban'); // 'kanban' | 'table'
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', phone: '', city: 'Bengaluru', propertyType: 'Apartment', areaSqft: 1400, budget: 1200000, source: 'Website', followUpDate: '2026-12-06', notes: '' });

  const stages = ['NEW', 'CONTACTED', 'SITE_VISIT', 'QUALIFIED', 'CONVERTED'];

  const load = async () => {
    try { setLeads(await api('/api/leads')); } catch (err) { notify(err.message, 'error'); }
  };
  useEffect(() => { load(); }, []);

  const addLead = async (e) => {
    e.preventDefault();
    try {
      await api('/api/leads', { method: 'POST', body: JSON.stringify(form) });
      setShowAdd(false);
      setForm({ ...form, name: '', email: '', phone: '', notes: '' });
      notify('Lead registered in CRM.');
      load();
    } catch (err) { notify(err.message, 'error'); }
  };

  const moveStage = async (leadId, stage) => {
    try {
      await api(`/api/leads/${leadId}`, { method: 'PATCH', body: JSON.stringify({ stage }) });
      notify(`Lead moved to ${stage.replace(/_/g, ' ')}.`);
      load();
    } catch (err) { notify(err.message, 'error'); }
  };

  const convertLead = async (id) => {
    try {
      const res = await api(`/api/leads/${id}/convert`, { method: 'POST', body: '{}' });
      notify(`Lead converted to Customer & Project ${res.project.projectNumber}!`);
      load();
      if (onRefresh) onRefresh();
    } catch (err) { notify(err.message, 'error'); }
  };

  return (
    <div>
      <PageHeader
        title="CRM & Lead Pipeline"
        subtitle="Track website enquiries, site visits, follow-ups and convert qualified leads into customer projects"
        actions={
          <div style={{ display: 'flex', gap: 8 }}>
            <div style={{ display: 'flex', border: '1px solid var(--border)', borderRadius: 8, overflow: 'hidden' }}>
              <button className={`btn btn-sm ${viewMode === 'kanban' ? 'btn-primary' : 'btn-secondary'}`} style={{ border: 'none', borderRadius: 0 }} onClick={() => setViewMode('kanban')}><Columns size={14} /> Kanban</button>
              <button className={`btn btn-sm ${viewMode === 'table' ? 'btn-primary' : 'btn-secondary'}`} style={{ border: 'none', borderRadius: 0 }} onClick={() => setViewMode('table')}><List size={14} /> Table</button>
            </div>
            <button className="btn btn-primary btn-sm" onClick={() => setShowAdd(!showAdd)}><Plus size={14} /> Add Lead</button>
          </div>
        }
      />

      {showAdd && (
        <form onSubmit={addLead} className="card" style={{ marginBottom: 20 }}>
          <div className="grid-12">
            <div className="col-4 form-group"><label className="form-label">Client Name</label><input className="form-input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            <div className="col-4 form-group"><label className="form-label">Email</label><input type="email" className="form-input" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
            <div className="col-4 form-group"><label className="form-label">Phone</label><input className="form-input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
            <div className="col-3 form-group"><label className="form-label">Property</label><select className="form-select" value={form.propertyType} onChange={(e) => setForm({ ...form, propertyType: e.target.value })}><option>Apartment</option><option>Villa</option><option>Commercial</option></select></div>
            <div className="col-3 form-group"><label className="form-label">Area (sqft)</label><input type="number" className="form-input" value={form.areaSqft} onChange={(e) => setForm({ ...form, areaSqft: e.target.value })} /></div>
            <div className="col-3 form-group"><label className="form-label">Budget (₹)</label><input type="number" className="form-input" value={form.budget} onChange={(e) => setForm({ ...form, budget: e.target.value })} /></div>
            <div className="col-3 form-group"><label className="form-label">Follow-Up</label><input type="date" className="form-input" value={form.followUpDate} onChange={(e) => setForm({ ...form, followUpDate: e.target.value })} /></div>
          </div>
          <button type="submit" className="btn btn-primary">Save Lead</button>
        </form>
      )}

      {viewMode === 'kanban' ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14, alignItems: 'start' }}>
          {stages.map((st) => {
            const colLeads = leads.filter((l) => l.stage === st);
            return (
              <div key={st} className="card" style={{ padding: 14, background: 'var(--light-grey)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                  <StatusBadge status={st} />
                  <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-subtle)' }}>{colLeads.length}</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {colLeads.map((l) => (
                    <div key={l.id} className="card" style={{ padding: 14 }}>
                      <div style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 2 }}>{l.name}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-subtle)', marginBottom: 6 }}>{l.propertyType} · {l.areaSqft} sqft</div>
                      <div className="num" style={{ fontSize: 13, fontWeight: 700, color: 'var(--bronze-dark)', marginBottom: 8 }}>{formatINR(l.budget)}</div>
                      {st !== 'CONVERTED' && (
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          <select
                            className="form-select"
                            style={{ height: 28, fontSize: 11, padding: '0 6px', flex: 1 }}
                            value={l.stage}
                            onChange={(e) => moveStage(l.id, e.target.value)}
                          >
                            {stages.filter((x) => x !== 'CONVERTED').map((x) => <option key={x} value={x}>{x.replace(/_/g, ' ')}</option>)}
                          </select>
                          <button className="btn btn-bronze btn-sm" style={{ height: 28, fontSize: 11, padding: '0 8px' }} onClick={() => convertLead(l.id)}>
                            Convert
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                  {!colLeads.length && <div style={{ fontSize: 12, color: 'var(--text-light)', textAlign: 'center', padding: 14 }}>Empty</div>}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="table-container">
          <table className="data-table">
            <thead>
              <tr><th>Lead</th><th>Property</th><th>Budget</th><th>Source</th><th>Follow-Up</th><th>Stage</th><th>Action</th></tr>
            </thead>
            <tbody>
              {leads.map((l) => (
                <tr key={l.id}>
                  <td><strong>{l.name}</strong><div style={{ fontSize: 12 }}>{l.email} · {l.phone}</div></td>
                  <td>{l.propertyType} · {l.areaSqft} sqft ({l.city})</td>
                  <td className="num"><strong>{formatINR(l.budget)}</strong></td>
                  <td>{l.source}</td>
                  <td>{l.followUpDate || 'Pending'}</td>
                  <td><StatusBadge status={l.stage} /></td>
                  <td>
                    {l.stage !== 'CONVERTED' ? (
                      <button className="btn btn-bronze btn-sm" onClick={() => convertLead(l.id)}>
                        <UserCheck size={13} /> Convert to Project
                      </button>
                    ) : (
                      <span style={{ fontSize: 12, color: 'var(--success)', fontWeight: 600 }}>Converted</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ── 3. PROCUREMENT & VENDORS PAGE ──────────────────────────────────────────────
export function ProcurementPage({ projects = [], materials = [], api, notify, onRefresh }) {
  const [vendors, setVendors] = useState([]);
  const [pos, setPos] = useState([]);
  const [showPo, setShowPo] = useState(false);
  const [poDraft, setPoDraft] = useState({ projectId: projects[0]?.id || '', vendorId: '', sku: materials[0]?.sku || 'PLY-BWP-710', qty: 20 });

  const load = async () => {
    try {
      const [v, p] = await Promise.all([api('/api/vendors'), api('/api/purchase-orders')]);
      setVendors(v);
      setPos(p);
      if (v[0] && !poDraft.vendorId) setPoDraft((d) => ({ ...d, vendorId: v[0].id }));
    } catch (err) { notify(err.message, 'error'); }
  };
  useEffect(() => { load(); }, []);

  const issuePo = async (e) => {
    e.preventDefault();
    const mat = materials.find((m) => m.sku === poDraft.sku) || materials[0];
    try {
      await api('/api/purchase-orders', {
        method: 'POST',
        body: JSON.stringify({
          projectId: poDraft.projectId || null,
          vendorId: poDraft.vendorId,
          expectedDate: '2026-12-12',
          items: [{ sku: mat.sku, name: mat.name, qty: Number(poDraft.qty), unit: mat.unit, rate: mat.costPrice || mat.unitPrice }]
        })
      });
      setShowPo(false);
      notify('Purchase Order issued to vendor.');
      load();
    } catch (err) { notify(err.message, 'error'); }
  };

  const receiveGrn = async (poId) => {
    try {
      await api(`/api/purchase-orders/${poId}/receive`, { method: 'PATCH', body: '{}' });
      notify('Goods Receipt Note (GRN) recorded — inventory stock incremented!');
      load();
      if (onRefresh) onRefresh();
    } catch (err) { notify(err.message, 'error'); }
  };

  return (
    <div>
      <PageHeader
        title="Procurement, Vendors & Inventory"
        subtitle="Issue Purchase Orders and record Goods Receipt Notes (GRN) synced to stock levels"
        actions={<button className="btn btn-primary btn-sm" onClick={() => setShowPo(!showPo)}><Plus size={14} /> Issue Purchase Order</button>}
      />

      {showPo && (
        <form onSubmit={issuePo} className="card" style={{ marginBottom: 20 }}>
          <div className="grid-12">
            <div className="col-4 form-group">
              <label className="form-label">Vendor</label>
              <select className="form-select" value={poDraft.vendorId} onChange={(e) => setPoDraft({ ...poDraft, vendorId: e.target.value })}>
                {vendors.map((v) => <option key={v.id} value={v.id}>{v.name} ({v.category})</option>)}
              </select>
            </div>
            <div className="col-4 form-group">
              <label className="form-label">Material SKU</label>
              <select className="form-select" value={poDraft.sku} onChange={(e) => setPoDraft({ ...poDraft, sku: e.target.value })}>
                {materials.map((m) => <option key={m.id} value={m.sku}>{m.sku} — {m.name}</option>)}
              </select>
            </div>
            <div className="col-2 form-group">
              <label className="form-label">Order Qty</label>
              <input type="number" min="1" className="form-input" value={poDraft.qty} onChange={(e) => setPoDraft({ ...poDraft, qty: e.target.value })} />
            </div>
            <div className="col-2 form-group" style={{ display: 'flex', alignItems: 'flex-end' }}>
              <button type="submit" className="btn btn-bronze" style={{ width: '100%' }}>Issue PO</button>
            </div>
          </div>
        </form>
      )}

      <div className="table-container" style={{ marginBottom: 24 }}>
        <table className="data-table">
          <thead><tr><th>PO Number</th><th>Vendor</th><th>Project</th><th>Items</th><th>Total</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>
            {pos.map((po) => (
              <tr key={po.id}>
                <td><code>{po.poNumber}</code></td>
                <td><strong>{po.vendor?.name}</strong></td>
                <td>{po.project?.name || 'General Stock'}</td>
                <td>{(po.items || []).map((i) => `${i.qty} ${i.unit} ${i.sku}`).join(', ')}</td>
                <td className="num"><strong>{formatINR(po.totalAmount)}</strong></td>
                <td><StatusBadge status={po.status} /></td>
                <td>
                  {po.status === 'ISSUED' ? (
                    <button className="btn btn-secondary btn-sm" onClick={() => receiveGrn(po.id)}>
                      <PackageCheck size={13} /> Receive Goods (GRN)
                    </button>
                  ) : (
                    <span style={{ fontSize: 12, color: 'var(--success)' }}>Stock Updated</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h3 className="card-title" style={{ marginBottom: 12 }}>Approved Vendor Directory</h3>
      <div className="grid-12">
        {vendors.map((v) => (
          <div key={v.id} className="col-6 card" style={{ padding: 18 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <div><strong>{v.name}</strong><div style={{ fontSize: 12.5, color: 'var(--text-subtle)' }}>{v.contactPerson} · {v.phone}</div></div>
              <span className="badge badge-bronze">{v.category}</span>
            </div>
            <div style={{ marginTop: 10, fontSize: 12, color: 'var(--text-subtle)' }}>GSTIN: {v.gstin} · City: {v.city} · Rating: {v.rating}★</div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── 4. FINANCE & PAYMENTS PAGE ─────────────────────────────────────────────────
export function FinancePage({ user, projects = [], api, notify, onRefresh }) {
  const [invoices, setInvoices] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [payModal, setPayModal] = useState(null);
  const [utrRef, setUtrRef] = useState('');
  const [payMode, setPayMode] = useState('Razorpay UPI / Card');
  const [expForm, setExpForm] = useState({ projectId: projects[0]?.id || '', title: '', category: 'Labour', amount: 12000, paidTo: '' });

  const isCustomer = user?.role === 'CUSTOMER';

  const load = async () => {
    try {
      const inv = await api('/api/invoices');
      setInvoices(inv);
      if (!isCustomer) setExpenses(await api('/api/expenses'));
    } catch (err) { notify(err.message, 'error'); }
  };
  useEffect(() => { load(); }, []);

  const openRazorpay = async (inv) => {
    try {
      const order = await api(`/api/invoices/${inv.id}/razorpay-order`, { method: 'POST', body: '{}' });
      setUtrRef(`pay_RZP_${Date.now().toString(36).toUpperCase()}`);
      setPayModal({ inv, order });
    } catch (err) { notify(err.message, 'error'); }
  };

  const confirmPayment = async (e) => {
    e.preventDefault();
    try {
      if (window.Razorpay && payModal.order?.keyId) {
        const rzp = new window.Razorpay({
          key: payModal.order.keyId,
          amount: payModal.order.amountPaise,
          currency: payModal.order.currency || 'INR',
          order_id: payModal.order.orderId,
          name: 'DEZINE STREET STUDIO LLP',
          description: `Invoice ${payModal.inv.invoiceNumber}`,
          handler: async (resp) => {
            await api(`/api/invoices/${payModal.inv.id}/verify-payment`, {
              method: 'POST',
              body: JSON.stringify({
                razorpay_order_id: resp.razorpay_order_id,
                razorpay_payment_id: resp.razorpay_payment_id,
                razorpay_signature: resp.razorpay_signature,
                paymentMode: payMode
              })
            });
            setPayModal(null);
            notify('Payment verified via Razorpay HMAC signature and GST receipt updated!');
            load();
            if (onRefresh) onRefresh();
          }
        });
        rzp.open();
        return;
      }
      await api(`/api/invoices/${payModal.inv.id}/verify-payment`, {
        method: 'POST',
        body: JSON.stringify({
          razorpay_order_id: payModal.order.orderId,
          razorpay_payment_id: utrRef,
          paymentMode: payMode
        })
      });
      setPayModal(null);
      notify('Payment verified and GST receipt updated!');
      load();
      if (onRefresh) onRefresh();
    } catch (err) { notify(err.message, 'error'); }
  };

  const addExpense = async (e) => {
    e.preventDefault();
    try {
      await api('/api/expenses', { method: 'POST', body: JSON.stringify(expForm) });
      setExpForm({ ...expForm, title: '', paidTo: '' });
      notify('Expense recorded.');
      load();
    } catch (err) { notify(err.message, 'error'); }
  };

  const totalPaid = invoices.filter((i) => i.status === 'PAID').reduce((s, i) => s + i.totalAmount, 0);
  const totalDue = invoices.filter((i) => i.status === 'DUE' || i.status === 'OVERDUE').reduce((s, i) => s + i.totalAmount, 0);

  return (
    <div>
      <PageHeader
        title="Finance, Invoices & Milestone Payments"
        subtitle="Stage-wise customer billing, Razorpay verified settlements, and project expense tracking"
      />

      <div className="stats-grid">
        <div className="stat-card"><span className="stat-label">Total Settled (Paid)</span><div className="stat-value num" style={{ color: 'var(--success)' }}>{formatINR(totalPaid)}</div></div>
        <div className="stat-card"><span className="stat-label">Currently Due</span><div className="stat-value num" style={{ color: 'var(--warning)' }}>{formatINR(totalDue)}</div></div>
        <div className="stat-card"><span className="stat-label">Total Invoices</span><div className="stat-value num">{invoices.length}</div></div>
        {!isCustomer && <div className="stat-card"><span className="stat-label">Recorded Site Expenses</span><div className="stat-value num">{formatINR(expenses.reduce((s, e) => s + e.amount, 0))}</div></div>}
      </div>

      <div className="table-container" style={{ marginBottom: 24 }}>
        <table className="data-table">
          <thead><tr><th>Invoice #</th><th>Project</th><th>Milestone</th><th>Type</th><th>Base + GST</th><th>Total</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>
            {invoices.map((inv) => (
              <tr key={inv.id}>
                <td><code>{inv.invoiceNumber}</code></td>
                <td>{inv.project?.name}</td>
                <td><strong>{inv.milestone}</strong><div style={{ fontSize: 11.5, color: 'var(--text-subtle)' }}>Due: {inv.dueDate || '—'}</div></td>
                <td><span className="badge badge-neutral">{inv.invoiceType}</span></td>
                <td className="num">{formatINR(inv.baseAmount)} + {formatINR(inv.gstAmount)}</td>
                <td className="num"><strong>{formatINR(inv.totalAmount)}</strong></td>
                <td><StatusBadge status={inv.status} /></td>
                <td>
                  {inv.status === 'PAID' ? (
                    <span style={{ fontSize: 11.5, color: 'var(--success)' }}>Ref: {inv.transactionRef}</span>
                  ) : inv.status === 'DUE' ? (
                    <button className="btn btn-bronze btn-sm" onClick={() => openRazorpay(inv)}>
                      <CreditCard size={13} /> Verify & Pay
                    </button>
                  ) : (
                    <span style={{ fontSize: 12, color: 'var(--text-subtle)' }}>Upcoming</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {!isCustomer && (
        <div className="card">
          <h3 className="card-title" style={{ marginBottom: 14 }}>Record Project Expense</h3>
          <form onSubmit={addExpense} style={{ display: 'grid', gridTemplateColumns: '2fr 1.5fr 1fr 1fr auto', gap: 10, marginBottom: 16 }}>
            <input className="form-input" required placeholder="Expense description..." value={expForm.title} onChange={(e) => setExpForm({ ...expForm, title: e.target.value })} />
            <select className="form-select" value={expForm.projectId} onChange={(e) => setExpForm({ ...expForm, projectId: e.target.value })}>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <select className="form-select" value={expForm.category} onChange={(e) => setExpForm({ ...expForm, category: e.target.value })}><option>Labour</option><option>Material</option><option>Transport</option><option>Site Ops</option></select>
            <input type="number" className="form-input" required value={expForm.amount} onChange={(e) => setExpForm({ ...expForm, amount: e.target.value })} />
            <button type="submit" className="btn btn-primary">Add</button>
          </form>
        </div>
      )}

      {payModal && (
        <div className="modal-overlay" onClick={() => setPayModal(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="card-title">Payment Verification ({payModal.order.keyMode})</h3>
            </div>
            <form onSubmit={confirmPayment}>
              <div className="modal-body">
                <p style={{ fontSize: 13.5, marginBottom: 14 }}>
                  Order ID: <code>{payModal.order.orderId}</code> · Invoice: <strong>{payModal.inv.invoiceNumber}</strong> · Amount: <strong className="num">{formatINR(payModal.inv.totalAmount)}</strong>
                </p>
                <div className="form-group">
                  <label className="form-label">Payment Mode</label>
                  <select className="form-select" value={payMode} onChange={(e) => setPayMode(e.target.value)}>
                    <option>Razorpay UPI / Card</option><option>NEFT / RTGS Bank Transfer</option><option>Cheque Clearing</option>
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Verified Transaction Reference / UTR</label>
                  <input className="form-input" required value={utrRef} onChange={(e) => setUtrRef(e.target.value)} />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setPayModal(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Confirm Verified Settlement</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

// ── 5. EXECUTION TASKS & GANTT TIMELINE PAGE ───────────────────────────────────
export function ExecutionTasksPage({ project, tasks = [], user, api, onRefresh, notify }) {
  const [title, setTitle] = useState('');
  const [phase, setPhase] = useState('Execution');
  const [assignee, setAssignee] = useState('Rajesh Buildcraft');
  const isStaff = user?.role !== 'CUSTOMER';

  const addTask = async (e) => {
    e.preventDefault();
    if (!project) return;
    try {
      await api(`/api/projects/${project.id}/tasks`, { method: 'POST', body: JSON.stringify({ title, phase, assignee, startDay: 10, durationDay: 7, dueDate: '2026-12-20' }) });
      setTitle('');
      notify('Task added to WBS schedule.');
      onRefresh();
    } catch (err) { notify(err.message, 'error'); }
  };

  const toggleStatus = async (task) => {
    if (!isStaff) return;
    const nextStatus = task.status === 'COMPLETED' ? 'IN_PROGRESS' : 'COMPLETED';
    try {
      await api(`/api/tasks/${task.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus, progressPct: nextStatus === 'COMPLETED' ? 100 : 50 })
      });
      notify(`Task marked ${nextStatus}.`);
      onRefresh();
    } catch (err) { notify(err.message, 'error'); }
  };

  return (
    <div>
      <PageHeader
        title="Project Execution & WBS Timeline"
        subtitle={project ? `${project.name} · Overall Completion: ${project.progressPct}%` : 'Select a project'}
      />

      {isStaff && project && (
        <form onSubmit={addTask} className="card" style={{ marginBottom: 20, display: 'grid', gridTemplateColumns: '2fr 1fr 1.5fr auto', gap: 10 }}>
          <input className="form-input" required placeholder="New site work milestone..." value={title} onChange={(e) => setTitle(e.target.value)} />
          <select className="form-select" value={phase} onChange={(e) => setPhase(e.target.value)}><option>Discovery</option><option>Design</option><option>Civil</option><option>Execution</option><option>Handover</option></select>
          <input className="form-input" value={assignee} onChange={(e) => setAssignee(e.target.value)} />
          <button type="submit" className="btn btn-primary">Add Task</button>
        </form>
      )}

      <div className="card">
        <h3 className="card-title" style={{ marginBottom: 16 }}>Work Breakdown Schedule & Gantt View</h3>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {tasks.map((t) => (
            <div key={t.id} style={{ border: '1px solid var(--border)', borderRadius: 12, padding: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 8 }}>
                <div>
                  <span className="badge badge-neutral" style={{ marginRight: 8 }}>{t.phase}</span>
                  <strong>{t.title}</strong>
                  <div style={{ fontSize: 12, color: 'var(--text-subtle)', marginTop: 2 }}>Assigned: {t.assignee} · Target: {t.dueDate || 'TBD'}</div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <StatusBadge status={t.status} />
                  {isStaff && (
                    <button className="btn btn-secondary btn-sm" onClick={() => toggleStatus(t)}>
                      {t.status === 'COMPLETED' ? 'Reopen' : 'Mark Done'}
                    </button>
                  )}
                </div>
              </div>
              <div style={{ height: 8, background: 'var(--light-grey)', borderRadius: 6, overflow: 'hidden', position: 'relative' }}>
                <div style={{ width: `${t.status === 'COMPLETED' ? 100 : t.progressPct}%`, height: '100%', background: t.status === 'COMPLETED' ? 'var(--success)' : 'var(--bronze)' }} />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ── 6. DOCUMENTS & SUPPORT TICKETS ─────────────────────────────────────────────
export function DocumentsPage({ project, documents = [], api, onRefresh, notify }) {
  const [category, setCategory] = useState('Floor Plan');
  const [uploading, setUploading] = useState(false);

  const handleUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file || !project) return;
    setUploading(true);
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        await api(`/api/projects/${project.id}/documents`, {
          method: 'POST',
          body: JSON.stringify({
            title: file.name,
            category,
            fileType: file.type.includes('pdf') ? 'PDF' : 'IMAGE',
            mimeType: file.type || '',
            fileName: file.name,
            base64Data: reader.result
          })
        });
        notify(`Uploaded ${file.name} to project repository.`);
        onRefresh();
      } catch (err) { notify(err.message, 'error'); }
      finally { setUploading(false); }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div>
      <PageHeader
        title="Project Document Vault"
        subtitle="Floor plans, architectural drawings, 3D renders, BOQs, and signed contracts"
        actions={
          project && (
            <div style={{ display: 'flex', gap: 8 }}>
              <select className="form-select" style={{ width: 150, height: 36 }} value={category} onChange={(e) => setCategory(e.target.value)}>
                <option>Floor Plan</option><option>Property Photo</option><option>3D Render</option><option>Contract</option>
              </select>
              <label className="btn btn-primary btn-sm" style={{ cursor: 'pointer' }}>
                <Upload size={14} /> {uploading ? 'Uploading...' : 'Upload File'}
                <input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.xlsx,.csv,.txt,.dwg,.dxf" hidden onChange={handleUpload} />
              </label>
            </div>
          )
        }
      />
      <div className="grid-12">
        {documents.map((d) => (
          <div key={d.id} className="col-4 card" style={{ padding: 18 }}>
            <span className="badge badge-bronze">{d.category}</span>
            <h4 style={{ margin: '10px 0 4px', fontSize: 14.5 }}>{d.title}</h4>
            <div style={{ fontSize: 12, color: 'var(--text-subtle)' }}>v{d.version} · {d.fileType} · By {d.uploadedBy}</div>
            {(d.fileUrl?.startsWith('/api/documents/') || d.fileUrl?.startsWith('/uploads/')) && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ marginTop: 12 }}
                onClick={async () => {
                  try {
                    const tok = localStorage.getItem('token');
                    const url = d.fileUrl.startsWith('/api/') ? `${API_BASE}${d.fileUrl}` : `${API_BASE}/api/documents/${d.id}/download`;
                    const r = await fetch(url, { headers: { Authorization: `Bearer ${tok}` } });
                    if (!r.ok) throw new Error('Access denied or file missing');
                    const blob = await r.blob();
                    const objUrl = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = objUrl;
                    a.download = d.title || 'document';
                    a.click();
                    URL.revokeObjectURL(objUrl);
                  } catch (err) {
                    notify(err.message, 'error');
                  }
                }}
              >
                Download Securely
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export function SupportPage({ user, projects = [], api, notify }) {
  const [tickets, setTickets] = useState([]);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [replyText, setReplyText] = useState({});

  const load = async () => { try { setTickets(await api('/api/tickets')); } catch {} };
  useEffect(() => { load(); }, []);

  const createTicket = async (e) => {
    e.preventDefault();
    try {
      await api('/api/tickets', { method: 'POST', body: JSON.stringify({ subject, message, projectId: projects[0]?.id }) });
      setSubject(''); setMessage('');
      notify('Support request opened.');
      load();
    } catch (err) { notify(err.message, 'error'); }
  };

  const sendReply = async (id) => {
    if (!replyText[id]?.trim()) return;
    try {
      await api(`/api/tickets/${id}/reply`, { method: 'POST', body: JSON.stringify({ text: replyText[id] }) });
      setReplyText({ ...replyText, [id]: '' });
      load();
    } catch (err) { notify(err.message, 'error'); }
  };

  return (
    <div>
      <PageHeader title="Support & Studio Communication" subtitle="Direct communication channel with your interior design and project execution team" />
      <form onSubmit={createTicket} className="card" style={{ marginBottom: 20 }}>
        <div className="grid-12">
          <div className="col-4 form-group"><label className="form-label">Subject</label><input className="form-input" required value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="e.g. Site visit timing or laminate query" /></div>
          <div className="col-6 form-group"><label className="form-label">Message</label><input className="form-input" required value={message} onChange={(e) => setMessage(e.target.value)} /></div>
          <div className="col-2 form-group" style={{ display: 'flex', alignItems: 'flex-end' }}><button type="submit" className="btn btn-primary" style={{ width: '100%' }}>New Ticket</button></div>
        </div>
      </form>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {tickets.map((t) => (
          <div key={t.id} className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
              <div><strong>{t.subject}</strong> <span style={{ fontSize: 12, color: 'var(--text-subtle)' }}>· {t.customer?.name}</span></div>
              <StatusBadge status={t.status} />
            </div>
            {(t.messages || []).map((m, idx) => (
              <div key={idx} style={{ padding: '8px 12px', background: m.role === 'CUSTOMER' ? 'var(--ivory)' : 'var(--light-grey)', borderRadius: 8, marginBottom: 6, fontSize: 13 }}>
                <strong>{m.sender}</strong> <small style={{ color: 'var(--text-subtle)' }}>({m.role} · {m.time})</small>: {m.text}
              </div>
            ))}
            <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
              <input className="form-input" placeholder="Write a reply..." value={replyText[t.id] || ''} onChange={(e) => setReplyText({ ...replyText, [t.id]: e.target.value })} />
              <button className="btn btn-secondary btn-sm" onClick={() => sendReply(t.id)}><Send size={13} /> Reply</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── 7. ADMIN SYSTEM PAGES: USERS, AUDIT LOGS & ESTIMATION SETTINGS ──────────────
export function UsersRolesPage({ api, notify }) {
  const [tab, setTab] = useState('users'); // users | roles
  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [permCatalog, setPermCatalog] = useState({ modules: [], actions: [], dataScopes: [] });
  const [projects, setProjects] = useState([]);
  const [search, setSearch] = useState('');
  const [filterRole, setFilterRole] = useState('ALL');
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [form, setForm] = useState({ name: '', email: '', role: 'SALES_EXECUTIVE', department: 'Sales', city: 'Bengaluru', phone: '' });
  const [selectedRoleId, setSelectedRoleId] = useState('');
  const [matrix, setMatrix] = useState({}); // module -> { scope, actions: Set }
  const [newRoleForm, setNewRoleForm] = useState({ name: '', displayName: '', copyFromRoleId: '' });
  const [assignModalUser, setAssignModalUser] = useState(null);
  const [assignProjIds, setAssignProjIds] = useState([]);

  const loadAll = async () => {
    try {
      const [uRes, rRes, pRes, prjRes] = await Promise.all([
        api('/api/rbac/users'),
        api('/api/rbac/roles'),
        api('/api/rbac/permissions'),
        api('/api/projects').catch(() => [])
      ]);
      setUsers(uRes || []);
      setRoles(rRes || []);
      setPermCatalog(pRes || { modules: [], actions: [], dataScopes: [] });
      setProjects(prjRes || []);
      if (rRes?.length && !selectedRoleId) {
        selectRole(rRes[0]);
      }
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  useEffect(() => { loadAll(); }, []);

  const selectRole = (roleObj) => {
    setSelectedRoleId(roleObj.id);
    const next = {};
    for (const rp of roleObj.permissions || []) {
      const m = rp.permission.module;
      const a = rp.permission.action;
      if (!next[m]) next[m] = { scope: rp.dataScope || 'COMPANY', actions: new Set() };
      next[m].actions.add(a);
    }
    setMatrix(next);
  };

  const addStaff = async (e) => {
    e.preventDefault();
    try {
      await api('/api/rbac/users', { method: 'POST', body: JSON.stringify(form) });
      setForm({ name: '', email: '', role: 'SALES_EXECUTIVE', department: 'Sales', city: 'Bengaluru', phone: '' });
      notify('User account created with RBAC scope.');
      loadAll();
    } catch (err) { notify(err.message, 'error'); }
  };

  const updateUserField = async (userId, patch) => {
    try {
      await api(`/api/rbac/users/${userId}`, { method: 'PATCH', body: JSON.stringify(patch) });
      notify('User access updated.');
      loadAll();
    } catch (err) { notify(err.message, 'error'); }
  };

  const revokeSessions = async (userId) => {
    try {
      await api(`/api/rbac/users/${userId}/revoke-sessions`, { method: 'POST', body: '{}' });
      notify('All active sessions revoked.');
    } catch (err) { notify(err.message, 'error'); }
  };

  const saveProjectAssignments = async () => {
    if (!assignModalUser) return;
    try {
      await api(`/api/rbac/users/${assignModalUser.id}/projects`, {
        method: 'POST',
        body: JSON.stringify({ projectIds: assignProjIds, assignmentType: 'MEMBER' })
      });
      notify(`Updated project access for ${assignModalUser.name}.`);
      setAssignModalUser(null);
      loadAll();
    } catch (err) { notify(err.message, 'error'); }
  };

  const toggleMatrixCell = (mod, act) => {
    setMatrix((prev) => {
      const cur = prev[mod] ? { scope: prev[mod].scope, actions: new Set(prev[mod].actions) } : { scope: 'ASSIGNED', actions: new Set() };
      if (cur.actions.has(act)) cur.actions.delete(act);
      else cur.actions.add(act);
      return { ...prev, [mod]: cur };
    });
  };

  const setModuleScope = (mod, scope) => {
    setMatrix((prev) => {
      const cur = prev[mod] ? { scope, actions: new Set(prev[mod].actions) } : { scope, actions: new Set() };
      return { ...prev, [mod]: cur };
    });
  };

  const saveRoleMatrix = async () => {
    const permissions = [];
    for (const [mod, cfg] of Object.entries(matrix)) {
      for (const act of cfg.actions) {
        permissions.push({ module: mod, action: act, dataScope: cfg.scope || 'COMPANY' });
      }
    }
    try {
      await api(`/api/rbac/roles/${selectedRoleId}/permissions`, {
        method: 'PUT',
        body: JSON.stringify({ permissions })
      });
      notify('Role permissions saved & active sessions refreshed.');
      loadAll();
    } catch (err) { notify(err.message, 'error'); }
  };

  const createCustomRole = async (e) => {
    e.preventDefault();
    try {
      const created = await api('/api/rbac/roles', { method: 'POST', body: JSON.stringify(newRoleForm) });
      setNewRoleForm({ name: '', displayName: '', copyFromRoleId: '' });
      notify(`Custom role ${created.name} created.`);
      await loadAll();
    } catch (err) { notify(err.message, 'error'); }
  };

  const filteredUsers = users.filter((u) => {
    const q = search.trim().toLowerCase();
    const matchSearch = !q || u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q) || (u.department || '').toLowerCase().includes(q);
    const matchRole = filterRole === 'ALL' || u.role === filterRole;
    const matchStatus = filterStatus === 'ALL' || u.status === filterStatus;
    return matchSearch && matchRole && matchStatus;
  });

  return (
    <div>
      <PageHeader
        title="Users & Access Management (RBAC)"
        subtitle="Manage studio roles, module permissions, data-level scopes, project assignments & session revocation"
        actions={
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className={`btn btn-sm ${tab === 'users' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setTab('users')}>Users ({users.length})</button>
            <button type="button" className={`btn btn-sm ${tab === 'roles' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setTab('roles')}>Role & Permission Matrix ({roles.length})</button>
          </div>
        }
      />

      {tab === 'users' && (
        <>
          <form onSubmit={addStaff} className="card" style={{ marginBottom: 16, display: 'grid', gridTemplateColumns: '1.2fr 1.3fr 1fr 0.9fr auto', gap: 10 }}>
            <input className="form-input" required placeholder="Full name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <input type="email" className="form-input" required placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            <select className="form-select" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
              {roles.map((r) => <option key={r.id} value={r.name}>{r.name}</option>)}
            </select>
            <input className="form-input" placeholder="Department" value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} />
            <button type="submit" className="btn btn-primary">Add User</button>
          </form>

          <div style={{ display: 'flex', gap: 10, marginBottom: 14, flexWrap: 'wrap' }}>
            <input className="form-input" style={{ maxWidth: 280 }} placeholder="Search user, email, department..." value={search} onChange={(e) => setSearch(e.target.value)} />
            <select className="form-select" style={{ maxWidth: 200 }} value={filterRole} onChange={(e) => setFilterRole(e.target.value)}>
              <option value="ALL">All Roles</option>
              {roles.map((r) => <option key={r.id} value={r.name}>{r.name}</option>)}
            </select>
            <select className="form-select" style={{ maxWidth: 160 }} value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}>
              <option value="ALL">All Statuses</option>
              <option value="ACTIVE">ACTIVE</option>
              <option value="SUSPENDED">SUSPENDED</option>
              <option value="INACTIVE">INACTIVE</option>
            </select>
          </div>

          <div className="table-container">
            <table className="data-table">
              <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Department</th><th>Assigned Projects</th><th>Status</th><th>Access Controls</th></tr></thead>
              <tbody>
                {filteredUsers.map((u) => (
                  <tr key={u.id}>
                    <td><strong>{u.name}</strong></td>
                    <td>{u.email}</td>
                    <td>
                      <select className="form-select" style={{ fontSize: 12, padding: '4px 6px' }} value={u.role} onChange={(e) => updateUserField(u.id, { role: e.target.value })}>
                        {roles.map((r) => <option key={r.id} value={r.name}>{r.name}</option>)}
                      </select>
                    </td>
                    <td>{u.department || '—'}</td>
                    <td>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setAssignModalUser(u); setAssignProjIds((u.projectAccess || []).map((pa) => pa.projectId)); }}>
                        {u.projectAccess?.length || 0} Project(s)
                      </button>
                    </td>
                    <td>
                      <select className="form-select" style={{ fontSize: 12, padding: '4px 6px' }} value={u.status} onChange={(e) => updateUserField(u.id, { status: e.target.value })}>
                        <option value="ACTIVE">ACTIVE</option>
                        <option value="SUSPENDED">SUSPENDED</option>
                        <option value="INACTIVE">INACTIVE</option>
                      </select>
                    </td>
                    <td>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => revokeSessions(u.id)}>Revoke Sessions</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {tab === 'roles' && (
        <div style={{ display: 'grid', gap: 16 }}>
          <form onSubmit={createCustomRole} className="card" style={{ display: 'grid', gridTemplateColumns: '1fr 1.2fr 1fr auto', gap: 10 }}>
            <input className="form-input" required placeholder="Role Key (e.g. DESIGN_LEAD)" value={newRoleForm.name} onChange={(e) => setNewRoleForm({ ...newRoleForm, name: e.target.value })} />
            <input className="form-input" required placeholder="Display Name" value={newRoleForm.displayName} onChange={(e) => setNewRoleForm({ ...newRoleForm, displayName: e.target.value })} />
            <select className="form-select" value={newRoleForm.copyFromRoleId} onChange={(e) => setNewRoleForm({ ...newRoleForm, copyFromRoleId: e.target.value })}>
              <option value="">Start Blank</option>
              {roles.map((r) => <option key={r.id} value={r.id}>Clone from {r.name}</option>)}
            </select>
            <button type="submit" className="btn btn-bronze">Create Role</button>
          </form>

          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <strong>Editing Role:</strong>
                <select className="form-select" style={{ minWidth: 240 }} value={selectedRoleId} onChange={(e) => {
                  const found = roles.find((r) => r.id === e.target.value);
                  if (found) selectRole(found);
                }}>
                  {roles.map((r) => <option key={r.id} value={r.id}>{r.name} ({r._count?.users || 0} users)</option>)}
                </select>
              </div>
              <button type="button" className="btn btn-primary btn-sm" onClick={saveRoleMatrix}>Save Permission Matrix</button>
            </div>

            <div className="table-container">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Module</th>
                    <th>Data Scope</th>
                    {(permCatalog.actions || []).map((act) => <th key={act} style={{ textAlign: 'center' }}>{act}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {(permCatalog.modules || []).map((mod) => {
                    const row = matrix[mod] || { scope: 'ASSIGNED', actions: new Set() };
                    return (
                      <tr key={mod}>
                        <td><strong>{mod}</strong></td>
                        <td>
                          <select className="form-select" style={{ fontSize: 11, padding: '3px 6px' }} value={row.scope} onChange={(e) => setModuleScope(mod, e.target.value)}>
                            {(permCatalog.dataScopes || []).map((sc) => <option key={sc} value={sc}>{sc}</option>)}
                          </select>
                        </td>
                        {(permCatalog.actions || []).map((act) => (
                          <td key={act} style={{ textAlign: 'center' }}>
                            <input type="checkbox" checked={row.actions.has(act)} onChange={() => toggleMatrixCell(mod, act)} />
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {assignModalUser && (
        <div className="modal-backdrop" onClick={() => setAssignModalUser(null)}>
          <div className="modal" style={{ maxWidth: 480 }} onClick={(e) => e.stopPropagation()}>
            <h3 className="card-title" style={{ marginBottom: 10 }}>Assign Projects — {assignModalUser.name}</h3>
            <div style={{ maxHeight: 280, overflowY: 'auto', display: 'grid', gap: 8, marginBottom: 14 }}>
              {projects.map((p) => (
                <label key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                  <input
                    type="checkbox"
                    checked={assignProjIds.includes(p.id)}
                    onChange={(e) => {
                      setAssignProjIds((prev) => e.target.checked ? [...prev, p.id] : prev.filter((id) => id !== p.id));
                    }}
                  />
                  <span><strong>{p.projectNumber}</strong> — {p.name}</span>
                </label>
              ))}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn btn-secondary" onClick={() => setAssignModalUser(null)}>Cancel</button>
              <button type="button" className="btn btn-primary" onClick={saveProjectAssignments}>Save Assignments</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function AuditLogsPage({ api }) {
  const [logs, setLogs] = useState([]);
  useEffect(() => { api('/api/audit-logs').then(setLogs).catch(() => {}); }, []);
  return (
    <div>
      <PageHeader title="System Audit Trail" subtitle="Immutable log of logins, design approvals, BOQ generation, PO receipts, and payments" />
      <div className="table-container">
        <table className="data-table">
          <thead><tr><th>Timestamp</th><th>Actor</th><th>Action</th><th>Entity</th><th>Details</th></tr></thead>
          <tbody>
            {logs.map((l) => (
              <tr key={l.id}>
                <td>{String(l.createdAt).slice(0, 19).replace('T', ' ')}</td>
                <td><strong>{l.user?.name || 'System'}</strong> <small>({l.user?.role})</small></td>
                <td><span className="badge badge-neutral">{l.action}</span></td>
                <td>{l.entity}</td>
                <td>{l.details}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function SettingsPage({ user, api, notify }) {
  const [cfg, setCfg] = useState(null);
  const [profile, setProfile] = useState({ name: user?.name || '', phone: user?.phone || '', city: user?.city || 'Bengaluru' });
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' });
  const isStaff = user?.role !== 'CUSTOMER';

  useEffect(() => {
    if (isStaff) api('/api/settings').then(setCfg).catch(() => {});
  }, [isStaff]);

  const saveCfg = async (e) => {
    e.preventDefault();
    try {
      await api('/api/settings', { method: 'PUT', body: JSON.stringify(cfg) });
      notify('Estimation & company settings updated.');
    } catch (err) { notify(err.message, 'error'); }
  };

  const saveProfile = async (e) => {
    e.preventDefault();
    try {
      await api('/api/auth/profile', { method: 'PUT', body: JSON.stringify(profile) });
      notify('Profile updated.');
    } catch (err) { notify(err.message, 'error'); }
  };

  const changePassword = async (e) => {
    e.preventDefault();
    try {
      await api('/api/auth/password', { method: 'PUT', body: JSON.stringify(pw) });
      setPw({ currentPassword: '', newPassword: '' });
      notify('Password updated successfully.');
    } catch (err) { notify(err.message, 'error'); }
  };

  if (!isStaff) {
    return (
      <div>
        <PageHeader title="My Profile & Security" subtitle="Manage your personal information and password" />
        <div className="grid-12">
          <form onSubmit={saveProfile} className="col-6 card">
            <h3 className="card-title" style={{ marginBottom: 14 }}>Personal Information</h3>
            <div className="form-group"><label className="form-label">Full Name</label><input className="form-input" required value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} /></div>
            <div className="form-group"><label className="form-label">Email</label><input className="form-input" readOnly value={user?.email || ''} /></div>
            <div className="form-group"><label className="form-label">Phone</label><input className="form-input" value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} /></div>
            <div className="form-group"><label className="form-label">City</label><input className="form-input" value={profile.city} onChange={(e) => setProfile({ ...profile, city: e.target.value })} /></div>
            <button type="submit" className="btn btn-primary">Update Profile</button>
          </form>

          <form onSubmit={changePassword} className="col-6 card">
            <h3 className="card-title" style={{ marginBottom: 14 }}>Change Password</h3>
            <div className="form-group"><label className="form-label">Current Password</label><input type="password" className="form-input" required minLength={8} value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} /></div>
            <div className="form-group"><label className="form-label">New Password (min 8 chars)</label><input type="password" className="form-input" required minLength={8} value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} /></div>
            <button type="submit" className="btn btn-secondary">Update Password</button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader title="Studio & Estimation Engine Settings" subtitle="Configure GST percentage, wastage allowance, design & PM fees, and branding" />
      {cfg && (
        <form onSubmit={saveCfg} className="card" style={{ maxWidth: 720 }}>
          <div className="grid-12">
            <div className="col-6 form-group"><label className="form-label">Company Legal Name</label><input className="form-input" value={cfg.companyName || ''} onChange={(e) => setCfg({ ...cfg, companyName: e.target.value })} /></div>
            <div className="col-6 form-group"><label className="form-label">GSTIN</label><input className="form-input" value={cfg.gstin || ''} onChange={(e) => setCfg({ ...cfg, gstin: e.target.value })} /></div>
            <div className="col-3 form-group"><label className="form-label">Default GST %</label><input type="number" className="form-input" value={cfg.defaultGstPct ?? 18} onChange={(e) => setCfg({ ...cfg, defaultGstPct: Number(e.target.value) })} /></div>
            <div className="col-3 form-group"><label className="form-label">Wastage %</label><input type="number" className="form-input" value={cfg.defaultWastagePct ?? 5} onChange={(e) => setCfg({ ...cfg, defaultWastagePct: Number(e.target.value) })} /></div>
            <div className="col-3 form-group"><label className="form-label">Design Fee %</label><input type="number" className="form-input" value={cfg.designFeePct ?? 6} onChange={(e) => setCfg({ ...cfg, designFeePct: Number(e.target.value) })} /></div>
            <div className="col-3 form-group"><label className="form-label">PM Fee %</label><input type="number" className="form-input" value={cfg.pmFeePct ?? 5} onChange={(e) => setCfg({ ...cfg, pmFeePct: Number(e.target.value) })} /></div>
          </div>
          <button type="submit" className="btn btn-primary">Save Pricing Configuration</button>
        </form>
      )}
    </div>
  );
}
