import React, { useState } from 'react';
import { Plus, Search, BookmarkPlus } from 'lucide-react';
import { PageHeader, StatusBadge, formatINR } from '../components/UI';

export default function MaterialsPage({ materials = [], activeProject, user, api, onRefresh, notify }) {
  const [search, setSearch] = useState('');
  const [cat, setCat] = useState('ALL');
  const [showAdd, setShowAdd] = useState(false);
  const [draft, setDraft] = useState({ name: '', category: 'Plywood', brand: '', spec: '', unit: 'sheet', costPrice: 1800, unitPrice: 2200, sku: '', stockQty: 50, swatchColor: '#B8A995' });

  const isStaff = user?.role !== 'CUSTOMER';
  const categories = ['ALL', ...Array.from(new Set(materials.map((m) => m.category)))];

  const filtered = materials.filter((m) => {
    const q = search.toLowerCase();
    const matchQ = !q || m.name.toLowerCase().includes(q) || m.brand?.toLowerCase().includes(q) || m.sku?.toLowerCase().includes(q);
    const matchC = cat === 'ALL' || m.category === cat;
    return matchQ && matchC;
  });

  const addMaterial = async (e) => {
    e.preventDefault();
    try {
      await api('/api/materials', { method: 'POST', body: JSON.stringify(draft) });
      setShowAdd(false);
      setDraft({ name: '', category: 'Plywood', brand: '', spec: '', unit: 'sheet', costPrice: 1800, unitPrice: 2200, sku: '', stockQty: 50, swatchColor: '#B8A995' });
      notify('Material added to catalogue.');
      onRefresh();
    } catch (err) { notify(err.message, 'error'); }
  };

  const shortlist = async (materialId) => {
    if (!activeProject) return notify('Select an active project first.', 'info');
    try {
      await api(`/api/projects/${activeProject.id}/shortlist`, { method: 'POST', body: JSON.stringify({ materialId, roomName: 'General', quantity: 1 }) });
      notify(`Material shortlisted to ${activeProject.name}`);
      onRefresh();
    } catch (err) { notify(err.message, 'error'); }
  };

  return (
    <div>
      <PageHeader
        title="Materials & Furniture Catalogue"
        subtitle="Architectural boards, veneers, marble, lighting, hardware & curated furniture with live stock & pricing"
        actions={
          isStaff && (
            <button className="btn btn-primary btn-sm" onClick={() => setShowAdd(!showAdd)}>
              <Plus size={14} /> {showAdd ? 'Cancel' : 'Add Product'}
            </button>
          )
        }
      />

      {showAdd && isStaff && (
        <form onSubmit={addMaterial} className="card" style={{ marginBottom: 20 }}>
          <div className="grid-12">
            <div className="col-4 form-group"><label className="form-label">Product Name</label><input className="form-input" required value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></div>
            <div className="col-3 form-group"><label className="form-label">Category</label><input className="form-input" required value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value })} /></div>
            <div className="col-3 form-group"><label className="form-label">Brand</label><input className="form-input" value={draft.brand} onChange={(e) => setDraft({ ...draft, brand: e.target.value })} /></div>
            <div className="col-2 form-group"><label className="form-label">SKU</label><input className="form-input" required value={draft.sku} onChange={(e) => setDraft({ ...draft, sku: e.target.value })} /></div>
            <div className="col-3 form-group"><label className="form-label">Unit</label><input className="form-input" value={draft.unit} onChange={(e) => setDraft({ ...draft, unit: e.target.value })} /></div>
            <div className="col-3 form-group"><label className="form-label">Cost Price (₹)</label><input type="number" className="form-input" value={draft.costPrice} onChange={(e) => setDraft({ ...draft, costPrice: Number(e.target.value) })} /></div>
            <div className="col-3 form-group"><label className="form-label">Selling Price (₹)</label><input type="number" className="form-input" required value={draft.unitPrice} onChange={(e) => setDraft({ ...draft, unitPrice: Number(e.target.value) })} /></div>
            <div className="col-3 form-group"><label className="form-label">Initial Stock</label><input type="number" className="form-input" value={draft.stockQty} onChange={(e) => setDraft({ ...draft, stockQty: Number(e.target.value) })} /></div>
          </div>
          <button type="submit" className="btn btn-primary">Save Material</button>
        </form>
      )}

      <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 18 }}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {categories.map((c) => (
            <button key={c} className={`btn btn-sm ${cat === c ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setCat(c)}>
              {c}
            </button>
          ))}
        </div>

        <div style={{ position: 'relative' }}>
          <Search size={14} style={{ position: 'absolute', left: 10, top: 10, color: 'var(--text-light)' }} />
          <input className="form-input" style={{ paddingLeft: 30, width: 240, height: 34, fontSize: 12.5 }} placeholder="Search SKU, brand, material..." value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      </div>

      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th>Swatch & Material</th>
              <th>Category</th>
              <th>SKU</th>
              <th>Dimensions / Spec</th>
              <th>Unit</th>
              <th>Rate (₹)</th>
              <th>Availability</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((m) => (
              <tr key={m.id}>
                <td>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span style={{ width: 22, height: 22, borderRadius: 6, background: m.swatchColor || '#B8A995', border: '1px solid var(--border-strong)', flexShrink: 0 }} />
                    <div>
                      <strong style={{ color: 'var(--charcoal)' }}>{m.name}</strong>
                      <div style={{ fontSize: 11.5, color: 'var(--text-subtle)' }}>{m.brand}</div>
                    </div>
                  </div>
                </td>
                <td><span className="badge badge-bronze">{m.category}</span></td>
                <td><code>{m.sku}</code></td>
                <td style={{ fontSize: 12 }}>{m.spec} {m.dimensions ? `(${m.dimensions})` : ''}</td>
                <td>{m.unit}</td>
                <td className="num"><strong>{formatINR(m.unitPrice)}</strong></td>
                <td>
                  <StatusBadge status={m.stockQty <= m.minStock ? 'DUE' : 'ACTIVE'} />
                  <div style={{ fontSize: 11, color: 'var(--text-subtle)', marginTop: 2 }}>{m.stockQty} in stock</div>
                </td>
                <td>
                  <button className="btn btn-secondary btn-sm" onClick={() => shortlist(m.id)}>
                    <BookmarkPlus size={13} /> Shortlist
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
