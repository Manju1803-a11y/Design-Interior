import React, { useState, useEffect } from 'react';
import { DollarSign, TrendingUp, CreditCard, Receipt, Plus } from 'lucide-react';
import { PageHeader, StatCard, StatusBadge, formatINR } from '../components/UI';

export default function FinanceSuitePage({ initialSection = 'Customer Payments', projects = [], api, notify, onRefresh }) {
  const [section, setSection] = useState(initialSection);
  const [summary, setSummary] = useState({
    totals: {},
    invoices: [],
    supplierPayments: [],
    contractorPayments: [],
    labourPayments: [],
    expenses: [],
    projectProfitability: []
  });
  const [expForm, setExpForm] = useState({ projectId: '', title: '', category: 'Site Misc', amount: 3500, paidTo: '', expenseDate: new Date().toISOString().slice(0, 10) });

  useEffect(() => { setSection(initialSection); }, [initialSection]);

  const load = async () => {
    try { setSummary(await api('/api/finance/summary')); } catch (err) { notify(err.message, 'error'); }
  };
  useEffect(() => { load(); }, []);

  const recordExpense = async (e) => {
    e.preventDefault();
    try {
      await api('/api/expenses', { method: 'POST', body: JSON.stringify({ ...expForm, projectId: expForm.projectId || undefined }) });
      setExpForm({ projectId: '', title: '', category: 'Site Misc', amount: 3500, paidTo: '', expenseDate: new Date().toISOString().slice(0, 10) });
      notify('Site expense logged.');
      load();
      if (onRefresh) onRefresh();
    } catch (err) { notify(err.message, 'error'); }
  };

  const t = summary.totals || {};

  return (
    <div>
      <PageHeader
        title={`Finance & Cashflow — ${section}`}
        subtitle="Multi-party accounting across customer receipts, suppliers, contractors, workforce wages & project expenses."
      />

      <div className="stats-grid">
        <StatCard label="Customer Collected" value={formatINR(t.customerReceived || 0)} meta={`Receivable: ${formatINR(t.customerReceivable || 0)}`} icon={DollarSign} accent="sage" />
        <StatCard label="Supplier & Vendor Paid" value={formatINR((t.supplierPaid || 0) + (t.vendorPaid || 0))} meta={`Suppliers ${formatINR(t.supplierPaid || 0)} · Vendors ${formatINR(t.vendorPaid || 0)}`} icon={CreditCard} accent="bronze" />
        <StatCard label="Labour & Expenses" value={formatINR((t.labourPaid || 0) + (t.expenseTotal || 0))} meta={`Wages ${formatINR(t.labourPaid || 0)}`} icon={Receipt} />
        <StatCard label="Net Operating Cashflow" value={formatINR(t.netCashflow || 0)} meta="Realized receipts minus outflows" icon={TrendingUp} accent={t.netCashflow >= 0 ? 'sage' : undefined} />
      </div>

      <div className="tabs-nav">
        {['Customer Payments', 'Supplier Payments', 'Vendor Payments', 'Labour Payments', 'Expenses', 'Project Profitability'].map((tab) => (
          <button key={tab} className={`tab-btn ${section === tab ? 'active' : ''}`} onClick={() => setSection(tab)}>{tab}</button>
        ))}
      </div>

      {section === 'Customer Payments' && (
        <div className="table-container">
          <table className="data-table">
            <thead><tr><th>Invoice #</th><th>Project & Client</th><th>Milestone</th><th>Base + GST</th><th>Total</th><th>Status</th><th>Ref</th></tr></thead>
            <tbody>
              {summary.invoices.map((i) => (
                <tr key={i.id}>
                  <td><code>{i.invoiceNumber}</code></td>
                  <td><strong>{i.project?.name}</strong><div style={{ fontSize: 11.5, color: 'var(--text-subtle)' }}>{i.project?.customer?.name}</div></td>
                  <td>{i.milestone}</td>
                  <td className="num">{formatINR(i.baseAmount)} + {formatINR(i.gstAmount)}</td>
                  <td className="num"><strong>{formatINR(i.totalAmount)}</strong></td>
                  <td><StatusBadge status={i.status} /></td>
                  <td>{i.transactionRef || i.dueDate || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {(section === 'Supplier Payments' || section === 'Vendor Payments') && (
        <div className="table-container">
          <table className="data-table">
            <thead><tr><th>Voucher #</th><th>{section === 'Supplier Payments' ? 'Supplier' : 'Vendor'}</th><th>Project</th><th>Ref</th><th>Mode</th><th>Date</th><th>Amount</th><th>Status</th></tr></thead>
            <tbody>
              {(section === 'Supplier Payments' ? summary.supplierPayments : summary.contractorPayments).map((p) => (
                <tr key={p.id}>
                  <td><code>{p.paymentNumber}</code></td>
                  <td><strong>{p.vendor?.name}</strong></td>
                  <td>{p.project?.name || 'General'}</td>
                  <td>{p.referenceType} {p.referenceId ? `(${p.referenceId})` : ''}</td>
                  <td>{p.paymentMode}</td>
                  <td className="num">{p.paymentDate}</td>
                  <td className="num"><strong>{formatINR(p.amount)}</strong></td>
                  <td><StatusBadge status={p.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {section === 'Labour Payments' && (
        <div className="table-container">
          <table className="data-table">
            <thead><tr><th>Date</th><th>Worker</th><th>Type</th><th>Days / OT</th><th>Gross</th><th>Adv Deducted</th><th>Net Paid</th><th>Mode</th></tr></thead>
            <tbody>
              {summary.labourPayments.map((lp) => (
                <tr key={lp.id}>
                  <td className="num">{lp.paidDate}</td>
                  <td><strong>{lp.worker?.name}</strong> (<code>{lp.worker?.workerCode}</code>)</td>
                  <td><span className="badge badge-neutral">{lp.paymentType}</span></td>
                  <td className="num">{lp.daysWorked}d / {lp.overtimeHours}h</td>
                  <td className="num">{formatINR(lp.grossWage)}</td>
                  <td className="num">{formatINR(lp.advanceDeducted)}</td>
                  <td className="num"><strong>{formatINR(lp.netPaid)}</strong></td>
                  <td>{lp.paymentMode}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {section === 'Expenses' && (
        <div>
          <form onSubmit={recordExpense} className="card" style={{ marginBottom: 18 }}>
            <h3 className="card-title" style={{ marginBottom: 12 }}>Log Direct Site Expense</h3>
            <div className="grid-12">
              <div className="col-3 form-group">
                <label className="form-label">Project</label>
                <select className="form-select" value={expForm.projectId} onChange={(e) => setExpForm({ ...expForm, projectId: e.target.value })}>
                  <option value="">Studio Overhead</option>
                  {projects.map((p) => <option key={p.id} value={p.id}>{p.projectNumber} — {p.name}</option>)}
                </select>
              </div>
              <div className="col-3 form-group"><label className="form-label">Expense Title</label><input className="form-input" required value={expForm.title} onChange={(e) => setExpForm({ ...expForm, title: e.target.value })} /></div>
              <div className="col-2 form-group"><label className="form-label">Category</label><input className="form-input" value={expForm.category} onChange={(e) => setExpForm({ ...expForm, category: e.target.value })} /></div>
              <div className="col-2 form-group"><label className="form-label">Amount (₹)</label><input type="number" className="form-input" required value={expForm.amount} onChange={(e) => setExpForm({ ...expForm, amount: Number(e.target.value) })} /></div>
              <div className="col-2" style={{ display: 'flex', alignItems: 'flex-end', paddingBottom: 14 }}>
                <button type="submit" className="btn btn-primary" style={{ width: '100%' }}><Plus size={14} /> Add Expense</button>
              </div>
            </div>
          </form>

          <div className="table-container">
            <table className="data-table">
              <thead><tr><th>Date</th><th>Title</th><th>Category</th><th>Project</th><th>Paid To</th><th>Amount</th></tr></thead>
              <tbody>
                {summary.expenses.map((ex) => (
                  <tr key={ex.id}>
                    <td className="num">{ex.expenseDate}</td>
                    <td><strong>{ex.title}</strong></td>
                    <td><span className="badge badge-neutral">{ex.category}</span></td>
                    <td>{ex.project?.name || 'Overhead'}</td>
                    <td>{ex.paidTo || '—'}</td>
                    <td className="num"><strong>{formatINR(ex.amount)}</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {section === 'Project Profitability' && (
        <div className="table-container">
          <table className="data-table">
            <thead><tr><th>Project #</th><th>Project</th><th>Contract Value</th><th>Collected</th><th>Actual Spend</th><th>Gross Margin</th><th>Margin %</th></tr></thead>
            <tbody>
              {summary.projectProfitability.map((pr) => (
                <tr key={pr.projectId}>
                  <td><code>{pr.projectNumber}</code></td>
                  <td><strong>{pr.name}</strong></td>
                  <td className="num">{formatINR(pr.budget)}</td>
                  <td className="num">{formatINR(pr.collected)}</td>
                  <td className="num">{formatINR(pr.actualCost)}</td>
                  <td className="num" style={{ color: pr.grossMargin >= 0 ? 'var(--success)' : 'var(--danger)', fontWeight: 700 }}>{formatINR(pr.grossMargin)}</td>
                  <td className="num"><strong>{pr.marginPct}%</strong></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
