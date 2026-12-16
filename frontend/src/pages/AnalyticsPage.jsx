import React, { useState, useEffect, useCallback } from 'react';
import {
  BarChart3, DollarSign, TrendingUp, Package, Users, Briefcase,
  FolderKanban, Calendar, RefreshCw, AlertCircle
} from 'lucide-react';
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid,
  AreaChart, Area, LineChart, Line, PieChart, Pie, Cell, Legend
} from 'recharts';
import { PageHeader, StatCard, formatINR } from '../components/UI';

const DATE_RANGES = [
  { id: 'all', label: 'All Time' },
  { id: '7d', label: 'Last 7 Days' },
  { id: '30d', label: 'Last 30 Days' },
  { id: '90d', label: 'Last 90 Days' },
  { id: '1y', label: 'Last 12 Months' }
];

const CHART_COLORS = ['#8D89F0', '#F5869E', '#22203A', '#2A6F4E', '#635ED6', '#E9E8F8'];

function EmptyPanel({ text = 'No data available for the selected date range.' }) {
  return (
    <div style={{ height: '100%', minHeight: 220, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--ivory)', borderRadius: 10, color: 'var(--text-subtle)', fontSize: 13, padding: 16, textAlign: 'center' }}>
      {text}
    </div>
  );
}

export default function AnalyticsPage({ data = { metrics: {}, charts: {}, projects: [] }, api }) {
  const [range, setRange] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [liveData, setLiveData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const loadAnalytics = useCallback(async (r, f, t) => {
    if (!api) return;
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (r) qs.set('range', r);
      if (f) qs.set('from', f);
      if (t) qs.set('to', t);
      const res = await api(`/api/dashboard?${qs.toString()}`);
      setLiveData(res);
    } catch (err) {
      setError(err.message || 'Failed to load analytics data');
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    loadAnalytics(range, fromDate, toDate);
  }, [range, fromDate, toDate, loadAnalytics]);

  const active = liveData || data;
  const { metrics = {}, charts = {} } = active;

  const leadFunnel = charts.leadFunnelChart || [];
  const revenueTrends = charts.revenueTrendsChart || [];
  const projectProgress = charts.projectProgressChart || [];
  const customerAcquisition = charts.customerAcquisitionChart || [];
  const materialConsumption = charts.materialConsumptionChart || [];
  const budgetVsActual = charts.budgetVsActualChart || [];
  const workOrderStatus = charts.workOrderStatusChart || [];
  const categoryValuation = charts.categoryChart || [];

  return (
    <div className="ds-fade-in">
      <PageHeader
        title="Unified Analytics & Business Intelligence"
        subtitle="Real-time CRM, project progress, revenue, material consumption, budget vs actual, and work order analytics"
        actions={
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => loadAnalytics(range, fromDate, toDate)}>
            <RefreshCw size={14} /> Refresh
          </button>
        }
      />

      {/* Date Range & Boundary Filters */}
      <div className="card" style={{ padding: '14px 18px', marginBottom: 20, display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between' }} data-testid="analytics-filter-bar">
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <Calendar size={15} style={{ color: 'var(--bronze-dark)' }} />
          {DATE_RANGES.map((opt) => (
            <button
              key={opt.id}
              type="button"
              data-testid={`analytics-range-${opt.id}`}
              className={`btn btn-sm ${range === opt.id && !fromDate && !toDate ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => {
                setFromDate('');
                setToDate('');
                setRange(opt.id);
              }}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            type="date"
            aria-label="Analytics From Date"
            data-testid="analytics-from-date"
            className="form-input"
            style={{ width: 145, height: 32, fontSize: 12.5 }}
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
          />
          <span style={{ fontSize: 12, color: 'var(--text-subtle)' }}>to</span>
          <input
            type="date"
            aria-label="Analytics To Date"
            data-testid="analytics-to-date"
            className="form-input"
            style={{ width: 145, height: 32, fontSize: 12.5 }}
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
          />
          {(fromDate || toDate || range !== 'all') && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setFromDate('');
                setToDate('');
                setRange('all');
              }}
            >
              Clear Filters
            </button>
          )}
          {loading && <span style={{ fontSize: 12, color: 'var(--bronze-dark)', fontWeight: 600 }}>Syncing...</span>}
        </div>
      </div>

      {error && (
        <div style={{ marginBottom: 18, padding: '12px 16px', borderRadius: 12, background: 'var(--danger-bg)', color: 'var(--danger)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 13 }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}><AlertCircle size={16} /> {error}</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => loadAnalytics(range, fromDate, toDate)}>Retry</button>
        </div>
      )}

      {/* Primary KPI Strip */}
      <div className="stats-grid" data-testid="analytics-kpis">
        <StatCard label="Total Leads / Customers" value={`${metrics.leads ?? 0} / ${metrics.customers ?? 0}`} meta={`Lead win rate: ${metrics.leadConversionRate ?? 0}%`} icon={Users} accent="bronze" />
        <StatCard label="Active / Completed Projects" value={`${metrics.activeProjects ?? 0} / ${metrics.completedProjects ?? 0}`} meta={`Total projects: ${metrics.projects ?? 0}`} icon={FolderKanban} accent="sage" />
        <StatCard label="Revenue Collected" value={formatINR(metrics.amountPaid || 0)} meta={`Outstanding: ${formatINR(metrics.outstandingAmount || 0)}`} icon={DollarSign} />
        <StatCard label="Quotations & Work Orders" value={`${metrics.quotations ?? metrics.proposals ?? 0} Q · ${metrics.workOrders ?? 0} WO`} meta={`Proposal win rate: ${metrics.proposalConversionRate ?? 0}%`} icon={Briefcase} />
      </div>

      {/* Charts Grid — All 7 Required Analytics Charts + Inventory Valuation */}
      <div className="grid-12" style={{ marginBottom: 20 }}>
        {/* 1. Lead Conversion Funnel */}
        <div className="col-6 card" data-testid="chart-lead-funnel">
          <h3 className="card-title" style={{ marginBottom: 4 }}>Lead Conversion Funnel</h3>
          <p className="card-subtitle" style={{ marginBottom: 14 }}>CRM pipeline volume from capture to conversion</p>
          <div style={{ width: '100%', height: 250 }}>
            {leadFunnel.some((d) => d.count > 0) ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={leadFunnel} layout="vertical" margin={{ left: 20, right: 16 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E8E5DE" />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                  <YAxis type="category" dataKey="stage" width={120} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="count" fill="#8D89F0" radius={[0, 6, 6, 0]} name="Leads" />
                </BarChart>
              </ResponsiveContainer>
            ) : <EmptyPanel text="No leads recorded in this date range." />}
          </div>
        </div>

        {/* 2. Revenue Trends */}
        <div className="col-6 card" data-testid="chart-revenue-trends">
          <h3 className="card-title" style={{ marginBottom: 4 }}>Revenue Trends (₹)</h3>
          <p className="card-subtitle" style={{ marginBottom: 14 }}>Monthly collected vs outstanding invoiced revenue</p>
          <div style={{ width: '100%', height: 250 }}>
            {revenueTrends.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={revenueTrends}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E8E5DE" />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(v) => formatINR(v)} />
                  <Legend />
                  <Area type="monotone" dataKey="collected" stroke="#2A6F4E" fill="#EBF5EF" name="Collected" />
                  <Area type="monotone" dataKey="outstanding" stroke="#F5869E" fill="#E9E8F8" name="Outstanding" />
                </AreaChart>
              </ResponsiveContainer>
            ) : <EmptyPanel text="No invoice transactions in this date range." />}
          </div>
        </div>

        {/* 3. Project Progress */}
        <div className="col-6 card" data-testid="chart-project-progress">
          <h3 className="card-title" style={{ marginBottom: 4 }}>Project Progress (%)</h3>
          <p className="card-subtitle" style={{ marginBottom: 14 }}>Completion percentage across active & completed projects</p>
          <div style={{ width: '100%', height: 250 }}>
            {projectProgress.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={projectProgress}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E8E5DE" />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(v) => `${v}%`} />
                  <Legend />
                  <Bar dataKey="progress" fill="#2A6F4E" radius={[6, 6, 0, 0]} name="Progress %" />
                </BarChart>
              </ResponsiveContainer>
            ) : <EmptyPanel text="No project progress data in this date range." />}
          </div>
        </div>

        {/* 4. Customer Acquisition */}
        <div className="col-6 card" data-testid="chart-customer-acquisition">
          <h3 className="card-title" style={{ marginBottom: 4 }}>Customer Acquisition</h3>
          <p className="card-subtitle" style={{ marginBottom: 14 }}>New residential & commercial clients onboarded per month</p>
          <div style={{ width: '100%', height: 250 }}>
            {customerAcquisition.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={customerAcquisition}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E8E5DE" />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <Line type="monotone" dataKey="customers" stroke="#B89A70" strokeWidth={2.5} dot={{ r: 4 }} name="New Customers" />
                </LineChart>
              </ResponsiveContainer>
            ) : <EmptyPanel text="No new customers onboarded in this date range." />}
          </div>
        </div>

        {/* 5. Material Consumption */}
        <div className="col-6 card" data-testid="chart-material-consumption">
          <h3 className="card-title" style={{ marginBottom: 4 }}>Material Consumption</h3>
          <p className="card-subtitle" style={{ marginBottom: 14 }}>Site material issues vs net consumed & wastage</p>
          <div style={{ width: '100%', height: 250 }}>
            {materialConsumption.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={materialConsumption}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E8E5DE" />
                  <XAxis dataKey="material" tick={{ fontSize: 10.5 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="issued" fill="#22203A" radius={[5, 5, 0, 0]} name="Issued Qty" />
                  <Bar dataKey="netConsumed" fill="#8D89F0" radius={[5, 5, 0, 0]} name="Net Consumed" />
                  <Bar dataKey="wastage" fill="#F5869E" radius={[5, 5, 0, 0]} name="Wastage" />
                </BarChart>
              </ResponsiveContainer>
            ) : <EmptyPanel text="No site material issue logs recorded in this date range." />}
          </div>
        </div>

        {/* 6. Budget vs Actual Cost */}
        <div className="col-6 card" data-testid="chart-budget-vs-actual">
          <h3 className="card-title" style={{ marginBottom: 4 }}>Budget vs Actual Cost (₹)</h3>
          <p className="card-subtitle" style={{ marginBottom: 14 }}>Contract budget compared against POs, expenses, vendor & labour payouts</p>
          <div style={{ width: '100%', height: 250 }}>
            {budgetVsActual.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={budgetVsActual}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E8E5DE" />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(v) => formatINR(v)} />
                  <Legend />
                  <Bar dataKey="budget" fill="#22203A" radius={[6, 6, 0, 0]} name="Budget" />
                  <Bar dataKey="actualCost" fill="#F5869E" radius={[6, 6, 0, 0]} name="Actual Cost" />
                </BarChart>
              </ResponsiveContainer>
            ) : <EmptyPanel text="No projects found to compare budget vs actual cost." />}
          </div>
        </div>

        {/* 7. Work Order Status */}
        <div className="col-6 card" data-testid="chart-work-order-status">
          <h3 className="card-title" style={{ marginBottom: 4 }}>Work Order Status</h3>
          <p className="card-subtitle" style={{ marginBottom: 14 }}>Distribution of contractor work orders by execution status</p>
          <div style={{ width: '100%', height: 250 }}>
            {workOrderStatus.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={workOrderStatus} dataKey="count" nameKey="status" cx="50%" cy="50%" innerRadius={48} outerRadius={84} paddingAngle={3} label>
                    {workOrderStatus.map((entry, idx) => (
                      <Cell key={entry.status} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            ) : <EmptyPanel text="No work orders in this date range." />}
          </div>
        </div>

        {/* 8. Inventory Stock Valuation by Category */}
        <div className="col-6 card" data-testid="chart-inventory-valuation">
          <h3 className="card-title" style={{ marginBottom: 4 }}>Inventory Stock Valuation by Category (₹)</h3>
          <p className="card-subtitle" style={{ marginBottom: 14 }}>Live warehouse stock quantity × cost price</p>
          <div style={{ width: '100%', height: 250 }}>
            {categoryValuation.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={categoryValuation}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E8E5DE" />
                  <XAxis dataKey="category" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(v) => formatINR(v)} />
                  <Legend />
                  <Bar dataKey="value" fill="#A88A63" radius={[6, 6, 0, 0]} name="Stock Value" />
                </BarChart>
              </ResponsiveContainer>
            ) : <EmptyPanel text="No inventory valuation records available." />}
          </div>
        </div>
      </div>
    </div>
  );
}
