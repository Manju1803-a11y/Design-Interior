import React, { useEffect, useState } from 'react';
import { Plus, Search, BookmarkPlus, Upload, CheckCircle2 } from 'lucide-react';
import { PageHeader, StatusBadge, formatINR } from '../components/UI';

export default function MaterialsPage({ materials = [], activeProject, user, api, onRefresh, notify }) {
  const [search, setSearch] = useState('');
  const [cat, setCat] = useState('ALL');
  const [showAdd, setShowAdd] = useState(false);
  const [draft, setDraft] = useState({ name: '', category: 'Plywood', brand: '', spec: '', unit: 'sheet', costPrice: 1800, unitPrice: 2200, sku: '', stockQty: 50, swatchColor: '#B8A995' });
  const [priceFile, setPriceFile] = useState(null);
  const [pricePreview, setPricePreview] = useState(null);
  const [priceVersions, setPriceVersions] = useState([]);
  const [priceEffectiveAt, setPriceEffectiveAt] = useState(new Date().toISOString().slice(0, 10));
  const [pricingConfig, setPricingConfig] = useState({});
  const [savingPricing, setSavingPricing] = useState(false);

  const isStaff = user?.role !== 'CUSTOMER';
  const canManagePricing = ['SUPER_ADMIN', 'ADMIN', 'BUSINESS_ADMIN', 'PROCUREMENT_MANAGER', 'PROCUREMENT', 'ESTIMATOR'].includes(user?.role);
  const categories = ['ALL', ...Array.from(new Set(materials.map((m) => m.category)))];

  const loadPricingAdmin = async () => {
    try {
      const [versions, config] = await Promise.all([
        api('/api/pricing/versions'),
        api('/api/pricing/config')
      ]);
      setPriceVersions(versions);
      if (config) {
        setPricingConfig({
          ...config,
          installationCostRupees: (config.installationCostPaise / 100).toString(),
          transportCostRupees: (config.transportCostPaise / 100).toString(),
          otherDirectCostRupees: (config.otherDirectCostPaise / 100).toString()
        });
      }
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  useEffect(() => {
    if (canManagePricing) loadPricingAdmin();
  }, [canManagePricing]);

  const readPriceFile = (file) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({ fileName: file.name, fileBase64: String(reader.result || '') });
    reader.onerror = () => reject(new Error('Could not read the selected price list file.'));
    reader.readAsDataURL(file);
  });

  const previewPriceFile = async () => {
    if (!priceFile) return;
    setSavingPricing(true);
    try {
      const file = await readPriceFile(priceFile);
      const preview = await api('/api/pricing/import/preview', { method: 'POST', body: JSON.stringify(file) });
      setPricePreview({ ...preview, file });
      notify(preview.valid ? 'Price list validated.' : 'Price list preview has validation errors.', preview.valid ? 'success' : 'error');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSavingPricing(false);
    }
  };

  const commitPriceFile = async () => {
    if (!pricePreview?.valid || !pricePreview.file) return;
    setSavingPricing(true);
    try {
      await api('/api/pricing/import/commit', {
        method: 'POST',
        body: JSON.stringify({ ...pricePreview.file, effectiveAt: `${priceEffectiveAt}T00:00:00.000Z` })
      });
      setPriceFile(null);
      setPricePreview(null);
      notify('Price list imported as a draft. Publish it after review.');
      await loadPricingAdmin();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSavingPricing(false);
    }
  };

  const publishPriceList = async (versionId) => {
    try {
      await api(`/api/pricing/versions/${versionId}/publish`, { method: 'POST' });
      notify('Price list published and available for new estimates.');
      await loadPricingAdmin();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const savePricingConfig = async (e) => {
    e.preventDefault();
    setSavingPricing(true);
    try {
      const { installationCostRupees, transportCostRupees, otherDirectCostRupees, ...policy } = pricingConfig;
      const saved = await api('/api/pricing/config', {
        method: 'PUT',
        body: JSON.stringify({
          ...policy,
          installationCostPaise: Math.round(Number(installationCostRupees) * 100),
          transportCostPaise: Math.round(Number(transportCostRupees) * 100),
          otherDirectCostPaise: Math.round(Number(otherDirectCostRupees) * 100)
        })
      });
      setPricingConfig({
        ...saved,
        installationCostRupees: (saved.installationCostPaise / 100).toString(),
        transportCostRupees: (saved.transportCostPaise / 100).toString(),
        otherDirectCostRupees: (saved.otherDirectCostPaise / 100).toString()
      });
      notify('Three-tier pricing policy saved.');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSavingPricing(false);
    }
  };

  const filtered = materials.filter((m) => {
    const q = search.trim().toLowerCase();
    const matchQ = !q || String(m.name || '').toLowerCase().includes(q) || m.brand?.toLowerCase().includes(q) || m.sku?.toLowerCase().includes(q);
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

      {canManagePricing && (
        <div className="card" style={{ marginBottom: 20 }}>
          <h3 className="card-title">Three-Tier Price Lists & Pricing Policy</h3>
          <p className="card-subtitle" style={{ marginBottom: 14 }}>
            Import actual catalogue purchase rates. CSV imports material rates; use an .xlsx workbook with a Material Price List and Labour Rate worksheet to publish a complete list.
          </p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
            <input type="file" accept=".xlsx,.csv" onChange={(e) => { setPriceFile(e.target.files?.[0] || null); setPricePreview(null); }} />
            <label style={{ fontSize: 12 }}>Effective date <input type="date" className="form-input" style={{ display: 'inline-block', width: 150, marginLeft: 6 }} required value={priceEffectiveAt} onChange={(e) => setPriceEffectiveAt(e.target.value)} /></label>
            <button type="button" className="btn btn-secondary btn-sm" disabled={!priceFile || savingPricing} onClick={previewPriceFile}>
              <Upload size={14} /> {savingPricing ? 'Validating...' : 'Preview Price List'}
            </button>
            <button type="button" className="btn btn-primary btn-sm" disabled={!pricePreview?.valid || savingPricing} onClick={commitPriceFile}>Save Draft Version</button>
          </div>
          {pricePreview && (
            <div style={{ padding: 12, marginBottom: 14, borderRadius: 8, background: pricePreview.valid ? 'var(--success-bg)' : 'var(--ivory)' }}>
              <strong>{pricePreview.valid ? 'Ready to import' : 'Fix validation issues before import'}</strong>
              <div style={{ fontSize: 12, marginTop: 4 }}>{pricePreview.uniqueMaterials} materials · {pricePreview.rows.length} material rates · {(pricePreview.labourRates || []).length} labour rates</div>
              {!!pricePreview.errors.length && <ul style={{ margin: '8px 0 0', paddingLeft: 20 }}>{pricePreview.errors.map((error) => <li key={error}>{error}</li>)}</ul>}
              {!!pricePreview.warnings?.length && <ul style={{ margin: '8px 0 0', paddingLeft: 20 }}>{pricePreview.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>}
              {!!pricePreview.rows.length && (
                <div className="table-container" style={{ marginTop: 10 }}>
                  <table className="data-table">
                    <thead><tr><th>SKU</th><th>Tier</th><th>Grade</th><th>Unit</th><th>Purchase Rate</th></tr></thead>
                    <tbody>{pricePreview.rows.map((rate) => (
                      <tr key={`${rate.sku}-${rate.tier}`}>
                        <td><code>{rate.sku}</code></td><td>{rate.tier}</td><td>{rate.grade || '—'}</td><td>{rate.unit}</td><td className="num">{formatINR(rate.costRatePaise / 100)}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              )}
              {!!pricePreview.labourRates?.length && (
                <div style={{ fontSize: 12, marginTop: 8 }}>
                  Labour tiers: {pricePreview.labourRates.map((rate) => `${rate.trade} ${rate.tier} ${formatINR(rate.ratePaise / 100)}/${rate.unit}`).join(' · ')}
                </div>
              )}
            </div>
          )}
          {priceVersions.map((version) => (
            <div key={version.id} style={{ display: 'flex', gap: 12, alignItems: 'center', justifyContent: 'space-between', borderTop: '1px solid var(--border)', padding: '10px 0' }}>
              <div>
                <strong>Price list v{version.version}</strong> · <StatusBadge status={version.status} />
                <div style={{ fontSize: 12, color: 'var(--text-subtle)' }}>
                  Effective {String(version.effectiveAt).slice(0, 10)} · {version._count.materialRates} material rates · {version._count.labourRates} labour rates
                </div>
              </div>
              {version.status === 'DRAFT' && ['SUPER_ADMIN', 'ADMIN', 'BUSINESS_ADMIN'].includes(user?.role) && (
                <button type="button" className="btn btn-bronze btn-sm" onClick={() => publishPriceList(version.id)}>
                  <CheckCircle2 size={14} /> Publish
                </button>
              )}
            </div>
          ))}
          <form onSubmit={savePricingConfig} style={{ borderTop: '1px solid var(--border)', paddingTop: 14, marginTop: 8 }}>
            <h4 style={{ fontSize: 14, marginBottom: 10 }}>Selling Price & Cost Configuration</h4>
            <div className="grid-12">
              <div className="col-3 form-group">
                <label className="form-label">Pricing Method</label>
                <select className="form-select" required value={pricingConfig.pricingMethod || ''} onChange={(e) => setPricingConfig({ ...pricingConfig, pricingMethod: e.target.value })}>
                  <option value="">Select method...</option><option value="MARKUP">Markup on cost</option><option value="TARGET_MARGIN">Target margin</option>
                </select>
              </div>
              {pricingConfig.pricingMethod === 'MARKUP' && <div className="col-3 form-group"><label className="form-label">Markup (%)</label><input type="number" min="0" step="0.01" required className="form-input" value={pricingConfig.markupPct ?? ''} onChange={(e) => setPricingConfig({ ...pricingConfig, markupPct: Number(e.target.value) })} /></div>}
              {pricingConfig.pricingMethod === 'TARGET_MARGIN' && <div className="col-3 form-group"><label className="form-label">Target Margin (%)</label><input type="number" min="0" max="99.99" step="0.01" required className="form-input" value={pricingConfig.targetMarginPct ?? ''} onChange={(e) => setPricingConfig({ ...pricingConfig, targetMarginPct: Number(e.target.value) })} /></div>}
              <div className="col-2 form-group"><label className="form-label">Overhead (%)</label><input type="number" min="0" step="0.01" required className="form-input" value={pricingConfig.overheadPct ?? ''} onChange={(e) => setPricingConfig({ ...pricingConfig, overheadPct: Number(e.target.value) })} /></div>
              <div className="col-2 form-group"><label className="form-label">Contingency (%)</label><input type="number" min="0" step="0.01" required className="form-input" value={pricingConfig.contingencyPct ?? ''} onChange={(e) => setPricingConfig({ ...pricingConfig, contingencyPct: Number(e.target.value) })} /></div>
              <div className="col-2 form-group"><label className="form-label">Tax (%)</label><input type="number" min="0" step="0.01" required className="form-input" value={pricingConfig.taxPct ?? ''} onChange={(e) => setPricingConfig({ ...pricingConfig, taxPct: Number(e.target.value) })} /></div>
              <div className="col-4 form-group"><label className="form-label">Installation (₹)</label><input type="number" min="0" step="0.01" required className="form-input" value={pricingConfig.installationCostRupees ?? ''} onChange={(e) => setPricingConfig({ ...pricingConfig, installationCostRupees: e.target.value })} /></div>
              <div className="col-4 form-group"><label className="form-label">Transport (₹)</label><input type="number" min="0" step="0.01" required className="form-input" value={pricingConfig.transportCostRupees ?? ''} onChange={(e) => setPricingConfig({ ...pricingConfig, transportCostRupees: e.target.value })} /></div>
              <div className="col-4 form-group"><label className="form-label">Other Direct Costs (₹)</label><input type="number" min="0" step="0.01" required className="form-input" value={pricingConfig.otherDirectCostRupees ?? ''} onChange={(e) => setPricingConfig({ ...pricingConfig, otherDirectCostRupees: e.target.value })} /></div>
            </div>
            <button type="submit" className="btn btn-primary btn-sm" disabled={savingPricing}>{savingPricing ? 'Saving...' : 'Save Pricing Configuration'}</button>
          </form>
        </div>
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
