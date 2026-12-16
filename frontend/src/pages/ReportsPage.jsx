import React, { useState, useEffect } from 'react';
import { BarChart3, Download, TrendingUp, AlertTriangle, CheckCircle2, Package } from 'lucide-react';
import { PageHeader, StatCard, StatusBadge, formatINR } from '../components/UI';

export default function ReportsPage({ api, notify }) {
  const [reports, setReports] = useState(null);

  useEffect(() => {
    api('/api/reports/overview').then(setReports).catch((err) => notify(err.message, 'error'));
  }, []);

  if (!reports) {
    return <div className="card" style={{ padding: 36, textAlign: 'center', color: 'var(--text-subtle)' }}>Compiling real-time ERP reports from database...</div>;
  }

  const exportProfitabilityCsv = () => {
    const rows = [
      ['Project #', 'Project Name', 'Budget', 'Collected', 'Costs', 'Margin'],
      ...(reports.projectProfitabilityReport || []).map((r) => [r.projectNumber, r.name, r.budget, r.collected, r.costs, r.margin])
    ];
    const csv = rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Dezine_Street_Profitability_Report.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div>
      <PageHeader
        title="Executive Management Reports"
        subtitle="Real-time business intelligence computed from live CRM, Quotations, Inventory, Workforce & Site Execution tables."
        actions={<button className="btn btn-secondary btn-sm" onClick={exportProfitabilityCsv}><Download size={14} /> Export Profitability CSV</button>}
      />

      {/* Row 1: Top 4 Report Cards */}
      <div className="stats-grid">
        <StatCard label="1. Lead Conversion" value={`${reports.leadConversionReport.conversionPct}%`} meta={`${reports.leadConversionReport.wonLeads}/${reports.leadConversionReport.totalLeads} won · ${reports.leadConversionReport.siteVisitsCompleted} site visits`} icon={TrendingUp} accent="bronze" />
        <StatCard label="2. Sales Pipeline Value" value={formatINR(reports.salesPipelineReport.totalPipelineValue)} meta={`Active Orders: ${formatINR(reports.salesPipelineReport.activeProjectValue)}`} icon={BarChart3} accent="sage" />
        <StatCard label="3. Quotation Conversion" value={`${reports.quotationConversionReport.conversionPct}%`} meta={`${reports.quotationConversionReport.acceptedCount}/${reports.quotationConversionReport.totalQuotations} accepted`} icon={CheckCircle2} />
        <StatCard label="8. Inventory Valuation" value={formatINR(reports.inventoryReport.totalInventoryValue)} meta={`${reports.inventoryReport.totalSkus} SKUs · ${reports.inventoryReport.lowStockItems.length} low stock`} icon={Package} />
      </div>

      {/* 4. Project Profitability Report */}
      <div className="card" style={{ marginBottom: 20 }}>
        <h3 className="card-title" style={{ marginBottom: 12 }}>4. Project Profitability Report</h3>
        <div className="table-container">
          <table className="data-table">
            <thead><tr><th>Project #</th><th>Residence / Client Scope</th><th>Budget</th><th>Collected</th><th>Direct Costs</th><th>Net Margin</th></tr></thead>
            <tbody>
              {reports.projectProfitabilityReport.map((p) => (
                <tr key={p.projectNumber}>
                  <td><code>{p.projectNumber}</code></td>
                  <td><strong>{p.name}</strong></td>
                  <td className="num">{formatINR(p.budget)}</td>
                  <td className="num">{formatINR(p.collected)}</td>
                  <td className="num">{formatINR(p.costs)}</td>
                  <td className="num" style={{ fontWeight: 700, color: p.margin >= 0 ? 'var(--success)' : 'var(--danger)' }}>{formatINR(p.margin)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid-12" style={{ marginBottom: 20 }}>
        {/* 5. Material Consumption Report */}
        <div className="col-6 card">
          <h3 className="card-title" style={{ marginBottom: 12 }}>5. Site Material Consumption</h3>
          <div className="table-container">
            <table className="data-table">
              <thead><tr><th>Issue #</th><th>Material</th><th>Net Used</th><th>Wastage</th></tr></thead>
              <tbody>
                {reports.materialConsumptionReport.map((m) => (
                  <tr key={m.issueNumber}>
                    <td><code>{m.issueNumber}</code></td>
                    <td><strong>{m.material}</strong><div style={{ fontSize: 11.5, color: 'var(--text-subtle)' }}>{m.project}</div></td>
                    <td className="num">{m.netConsumed} {m.unit}</td>
                    <td className="num">{m.wastageQty} {m.unit}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* 6. Supplier & Vendor Performance Report */}
        <div className="col-6 card">
          <h3 className="card-title" style={{ marginBottom: 12 }}>6. Supplier & Vendor Performance</h3>
          <div className="table-container">
            <table className="data-table">
              <thead><tr><th>Partner</th><th>Type</th><th>Orders</th><th>Rating</th></tr></thead>
              <tbody>
                {reports.partnerPerformanceReport.map((v) => (
                  <tr key={v.id}>
                    <td><strong>{v.name}</strong><div style={{ fontSize: 11.5, color: 'var(--text-subtle)' }}>{v.category}</div></td>
                    <td><StatusBadge status={v.partnerType} /></td>
                    <td className="num">{v.ordersCount}</td>
                    <td className="num"><strong>{v.rating} ★</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="grid-12">
        {/* 7. Labour Cost Report */}
        <div className="col-6 card">
          <h3 className="card-title" style={{ marginBottom: 12 }}>7. Workforce & Labour Cost Summary</h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
            <div style={{ padding: 14, background: 'var(--ivory)', borderRadius: 10 }}>
              <div style={{ fontSize: 11.5, color: 'var(--text-subtle)' }}>Total Wages Settled</div>
              <div className="num" style={{ fontSize: 18, fontWeight: 800 }}>{formatINR(reports.labourCostReport.totalWagesPaid)}</div>
            </div>
            <div style={{ padding: 14, background: 'var(--ivory)', borderRadius: 10 }}>
              <div style={{ fontSize: 11.5, color: 'var(--text-subtle)' }}>Attendance Shifts</div>
              <div className="num" style={{ fontSize: 18, fontWeight: 800 }}>{reports.labourCostReport.totalAttendanceLogs}</div>
            </div>
            <div style={{ padding: 14, background: 'var(--ivory)', borderRadius: 10 }}>
              <div style={{ fontSize: 11.5, color: 'var(--text-subtle)' }}>Overtime Logged</div>
              <div className="num" style={{ fontSize: 18, fontWeight: 800 }}>{reports.labourCostReport.totalOvertimeHours} hrs</div>
            </div>
          </div>
        </div>

        {/* 9. Delay & Quality Snag Report */}
        <div className="col-6 card">
          <h3 className="card-title" style={{ marginBottom: 12 }}>9. Quality & Site Delay Alerts</h3>
          <div style={{ display: 'flex', gap: 12, marginBottom: 12 }}>
            <span className="badge badge-success">Avg QC Score: {reports.delayAndQualityReport.averageQualityScore}%</span>
            <span className={`badge ${reports.delayAndQualityReport.openSnags > 0 ? 'badge-warning' : 'badge-neutral'}`}>
              Open Snags: {reports.delayAndQualityReport.openSnags}
            </span>
          </div>
          {(reports.delayAndQualityReport.recentIssues || []).map((iss) => (
            <div key={iss.id} style={{ padding: 10, background: 'var(--warning-bg)', borderRadius: 8, marginBottom: 6, fontSize: 12.5 }}>
              <strong>{iss.project?.name} ({iss.reportDate}):</strong> {iss.issuesAndDelays}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
