import React, { useState, useEffect, useCallback } from 'react';
import {
  Calculator, Download, FileSpreadsheet, FileText, AlertTriangle, RefreshCw, Layers, CheckCircle2
} from 'lucide-react';
import { PageHeader, StatCard, formatINR } from '../components/UI';

const PDF_REPORTS = [
  { id: 'quotation', label: 'Final Customer Quotation PDF' },
  { id: 'proposal', label: 'Interior Design Proposal PDF' },
  { id: 'boq', label: 'Complete BOQ PDF' },
  { id: 'bom', label: 'Complete BOM PDF' },
  { id: 'floorplan', label: 'Floor Plan Report PDF' },
  { id: '2d_drawing', label: '2D Architectural Drawing PDF' },
  { id: 'material_cost', label: 'Material Cost Report PDF' },
  { id: 'labour_cost', label: 'Labour Cost Report PDF' }
];

export default function CostEstimationPage({ projects = [], activeProject, api, token, API_BASE = '', notify }) {
  const [projectId, setProjectId] = useState(activeProject?.id || projects[0]?.id || '');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [gstType, setGstType] = useState('CGST_SGST');
  const [overheadPct, setOverheadPct] = useState(4);
  const [contingencyPct, setContingencyPct] = useState(3);
  const [discount, setDiscount] = useState(0);
  const [downloading, setDownloading] = useState('');

  const calculate = useCallback(async () => {
    if (!projectId || !api) return;
    setLoading(true);
    try {
      const res = await api('/api/costing/calculate', {
        method: 'POST',
        body: JSON.stringify({
          projectId,
          gstType,
          overheadPct: Number(overheadPct),
          contingencyPct: Number(contingencyPct),
          discount: Number(discount)
        })
      });
      setData(res);
    } catch (err) {
      if (notify) notify(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [projectId, gstType, overheadPct, contingencyPct, discount, api]);

  useEffect(() => {
    calculate();
  }, [calculate]);

  const downloadBinary = async (endpoint, body, filename, key) => {
    setDownloading(key);
    try {
      const res = await fetch(`${API_BASE}${endpoint}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify(body)
      });
      if (!res.ok) throw new Error('Report export failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      if (notify) notify(`Downloaded ${filename}`);
    } catch (err) {
      if (notify) notify(err.message, 'error');
    } finally {
      setDownloading('');
    }
  };

  const est = data?.costing?.estimated || {};
  const pkgs = data?.packages || [];

  return (
    <div>
      <PageHeader
        title="Central Cost Estimation Engine & Reports"
        subtitle="Real-time geometry-driven costing with BASIC, STANDARD, and PREMIUM package comparison, tax breakdown, 12-sheet Excel export, and PDF reports."
        actions={
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <select className="input" style={{ width: 240, height: 36 }} value={projectId} onChange={(e) => setProjectId(e.target.value)}>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>{p.projectNumber} — {p.name}</option>
              ))}
            </select>
            <button type="button" className="btn btn-secondary btn-sm" onClick={calculate} disabled={loading}>
              <RefreshCw size={13} /> Recalculate
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={!projectId || downloading === 'excel'}
              onClick={() => downloadBinary('/api/reports/excel', { projectId }, `DEZINE_STREET_${projectId}_12Sheet_Report.xlsx`, 'excel')}
            >
              <FileSpreadsheet size={14} /> {downloading === 'excel' ? 'Generating...' : 'Download 12-Sheet Excel'}
            </button>
          </div>
        }
      />

      {data?.warnings?.length > 0 && (
        <div style={{ padding: 12, borderRadius: 10, background: '#FFFBEB', border: '1px solid #FDE68A', marginBottom: 16, fontSize: 12.5, color: '#92400E' }}>
          {data.warnings.map((w, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <AlertTriangle size={14} /> {w}
            </div>
          ))}
        </div>
      )}

      {/* Top KPI Strip */}
      <div className="kpi-grid" style={{ marginBottom: 18 }}>
        <StatCard label="Material Cost" value={formatINR(est.materialCost)} icon={Layers} />
        <StatCard label="Labour & Installation" value={formatINR(est.labourCost)} icon={Calculator} />
        <StatCard label={`GST (${est.gstPct || 18}%)`} value={formatINR(est.gstAmount)} icon={FileText} />
        <StatCard label="Final Quotation Total" value={formatINR(est.finalValue)} icon={CheckCircle2} />
      </div>

      {/* Q1 Standard / Q2 Premium / Q3 Luxury Independent Side-by-Side Comparison */}
      <div className="card" style={{ marginBottom: 18 }}>
        <h3 className="card-title" style={{ marginBottom: 4 }}>Independent Package Comparison (Q1 Standard vs Q2 Premium vs Q3 Luxury)</h3>
        <p style={{ fontSize: 12.5, color: 'var(--text-subtle)', marginBottom: 14 }}>
          Each package is calculated independently using its own material SKUs, hardware systems, and trade labour rates.
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 14 }}>
          {pkgs.map((pkg) => (
            <div
              key={pkg.tier}
              style={{
                padding: 16,
                borderRadius: 12,
                border: pkg.code === 'Q2' ? '2px solid #87A96B' : '1px solid var(--border)',
                background: pkg.code === 'Q2' ? 'rgba(135,169,107,0.07)' : 'var(--surface)'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <strong style={{ fontSize: 15, color: '#5A3E2B' }}>{pkg.tier}</strong>
                {pkg.code === 'Q2' && <span className="badge badge-success">Recommended</span>}
              </div>
              <p style={{ fontSize: 12, color: 'var(--text-subtle)', marginBottom: 6 }}>{pkg.spec}</p>
              {pkg.materialSpec && (
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)', background: 'var(--ivory)', padding: '6px 8px', borderRadius: 8, marginBottom: 6 }}>
                  <strong>Materials:</strong> {pkg.materialSpec}
                </div>
              )}
              {pkg.furnitureSpec && (
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)', background: 'var(--ivory)', padding: '6px 8px', borderRadius: 8, marginBottom: 8 }}>
                  <strong>Hardware:</strong> {pkg.furnitureSpec}
                </div>
              )}
              <div style={{ fontSize: 22, fontWeight: 800, color: '#5A3E2B', margin: '10px 0' }} className="num">
                {formatINR(pkg.finalValue)}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-subtle)', display: 'flex', flexDirection: 'column', gap: 3 }}>
                <div>Materials: <strong>{formatINR(pkg.materialCost)}</strong></div>
                <div>Labour: <strong>{formatINR(pkg.labourCost)}</strong></div>
                <div>Installation &amp; Transport: <strong>{formatINR((pkg.installationCharges || 0) + (pkg.transportationCharges || 0))}</strong></div>
                <div>Design, PM &amp; Overheads: <strong>{formatINR(pkg.otherCharges || 0)}</strong></div>
                <div>Taxable Subtotal: <strong>{formatINR(pkg.taxableValue)}</strong></div>
                <div>GST (18%): <strong>{formatINR(pkg.gstAmount)}</strong></div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Controls + Room-wise & Labour-wise Breakdown */}
      <div className="grid-12" style={{ marginBottom: 18 }}>
        <div className="col-7 card">
          <h3 className="card-title" style={{ marginBottom: 10 }}>Room-Wise Cost Breakdown</h3>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Room</th>
                  <th>Material Cost</th>
                  <th>Labour Cost</th>
                  <th>Other Charges</th>
                  <th>Room Total</th>
                </tr>
              </thead>
              <tbody>
                {(data?.roomWise || []).map((r) => (
                  <tr key={r.roomName}>
                    <td><strong>{r.roomName}</strong></td>
                    <td className="num">{formatINR(r.materialCost)}</td>
                    <td className="num">{formatINR(r.labourCost)}</td>
                    <td className="num">{formatINR(r.otherCharges)}</td>
                    <td className="num"><strong>{formatINR(r.total)}</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="col-5 card">
          <h3 className="card-title" style={{ marginBottom: 10 }}>Commercial Parameters & Tax</h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 12 }}>
            <div>
              <label className="label">GST Mode</label>
              <select className="input" value={gstType} onChange={(e) => setGstType(e.target.value)}>
                <option value="CGST_SGST">Intra-State (CGST + SGST)</option>
                <option value="IGST">Inter-State (IGST)</option>
              </select>
            </div>
            <div>
              <label className="label">Discount (₹)</label>
              <input className="input" type="number" min={0} value={discount} onChange={(e) => setDiscount(e.target.value)} />
            </div>
            <div>
              <label className="label">Overhead (%)</label>
              <input className="input" type="number" min={0} max={25} value={overheadPct} onChange={(e) => setOverheadPct(e.target.value)} />
            </div>
            <div>
              <label className="label">Contingency (%)</label>
              <input className="input" type="number" min={0} max={25} value={contingencyPct} onChange={(e) => setContingencyPct(e.target.value)} />
            </div>
          </div>
          <div style={{ fontSize: 12.5, display: 'flex', flexDirection: 'column', gap: 5, borderTop: '1px solid var(--border)', paddingTop: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Design + PM Fees</span><strong>{formatINR((est.designFee || 0) + (est.pmFee || 0))}</strong></div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Overhead + Contingency</span><strong>{formatINR((est.overheadCost || 0) + (est.contingencyCost || 0))}</strong></div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Taxable Value</span><strong>{formatINR(est.taxableValue)}</strong></div>
            {gstType === 'IGST' ? (
              <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>IGST ({est.gstPct || 18}%)</span><strong>{formatINR(est.igstAmount)}</strong></div>
            ) : (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>CGST ({(est.gstPct || 18) / 2}%)</span><strong>{formatINR(est.cgstAmount)}</strong></div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>SGST ({(est.gstPct || 18) / 2}%)</span><strong>{formatINR(est.sgstAmount)}</strong></div>
              </>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 15, color: '#059669', borderTop: '1px solid var(--border)', paddingTop: 6 }}>
              <strong>Final Quotation</strong><strong>{formatINR(est.finalValue)}</strong>
            </div>
          </div>
        </div>
      </div>

      {/* Downloadable PDF Reports Suite */}
      <div className="card">
        <h3 className="card-title" style={{ marginBottom: 12 }}>Professional Downloadable PDF Reports</h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10 }}>
          {PDF_REPORTS.map((rep) => (
            <button
              key={rep.id}
              type="button"
              className="btn btn-secondary"
              style={{ justifyContent: 'flex-start', padding: '10px 12px', height: 'auto', textAlign: 'left' }}
              disabled={!projectId || downloading === rep.id}
              onClick={() => downloadBinary('/api/reports/pdf', { projectId, reportType: rep.id }, `DEZINE_STREET_${projectId}_${rep.id}.pdf`, rep.id)}
            >
              <Download size={14} style={{ flexShrink: 0 }} />
              <span style={{ fontSize: 12.5 }}>{downloading === rep.id ? 'Generating...' : rep.label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
