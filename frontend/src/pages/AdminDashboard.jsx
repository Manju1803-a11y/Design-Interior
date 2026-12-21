import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  FolderKanban, Users, Compass, Calculator, DollarSign, Plus, RefreshCw,
  LayoutGrid, List, Search, Bot, AlertTriangle, FileText, UserPlus, Briefcase,
  ArrowRight, Shield, CheckCircle2, Calendar, TrendingUp
} from 'lucide-react';
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid,
  PieChart, Pie, Cell, AreaChart, Area, Legend
} from 'recharts';
import { PageHeader, StatCard, StatusBadge, formatINR } from '../components/UI';

const PROJECT_THUMBS = [
  '/images/villa-interior.jpg',
  '/images/hero-living.jpg',
  '/images/modular-kitchen.jpg',
  '/images/luxury-bedroom.jpg'
];

const PIE_COLORS = ['#3B8F7B', '#A7F432', '#246653', '#7DAA80', '#506C59'];

const DATE_RANGES = [
  { id: 'all', label: 'All Time' },
  { id: '7d', label: '7 Days' },
  { id: '30d', label: '30 Days' },
  { id: '90d', label: '90 Days' },
  { id: '1y', label: '1 Year' }
];

function EmptyChart({ message = 'No records match the selected date range.' }) {
  return (
    <div style={{ height: '100%', minHeight: 140, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-subtle)', fontSize: 12.5, textAlign: 'center', padding: 16, background: 'var(--ivory)', borderRadius: 10 }}>
      {message}
    </div>
  );
}

export default function AdminDashboard({
  data = { metrics: {}, charts: {}, projects: [], lowStockMaterials: [], auditLogs: [] },
  user,
  api,
  onOpenProject,
  onOpenCreateProject,
  onOpenCreateCustomer,
  onNavigate,
  onRefresh
}) {
  const [viewMode, setViewMode] = useState('table');
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [studioTab, setStudioTab] = useState('Design');

  // Unified Date Range Filter state
  const [dateRange, setDateRange] = useState('all');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [filteredDash, setFilteredDash] = useState(null);
  const [loadingFilter, setLoadingFilter] = useState(false);
  const [apiError, setApiError] = useState('');
  const filterRequestRef = useRef(0);

  const [erpLive, setErpLive] = useState({ crm: null, workOrders: [], quotations: [], siteVisits: [] });

  const fetchFilteredDashboard = useCallback(async (rangeVal, fromVal, toVal) => {
    if (!api) return;
    const requestId = ++filterRequestRef.current;
    if (rangeVal === 'all' && !fromVal && !toVal) {
      setFilteredDash(null);
      setApiError('');
      setLoadingFilter(false);
      return;
    }
    setLoadingFilter(true);
    setApiError('');
    try {
      const qs = new URLSearchParams();
      if (rangeVal) qs.set('range', rangeVal);
      if (fromVal) qs.set('from', fromVal);
      if (toVal) qs.set('to', toVal);
      const res = await api(`/api/dashboard?${qs.toString()}`);
      if (requestId === filterRequestRef.current) setFilteredDash(res);
    } catch (err) {
      if (requestId === filterRequestRef.current) {
        setApiError(err.message || 'Failed to load filtered analytics');
      }
    } finally {
      if (requestId === filterRequestRef.current) setLoadingFilter(false);
    }
  }, [api]);

  useEffect(() => {
    fetchFilteredDashboard(dateRange, customFrom, customTo);
  }, [dateRange, customFrom, customTo, fetchFilteredDashboard]);

  useEffect(() => {
    if (!api) return;
    let cancelled = false;
    Promise.all([
      api('/api/crm/analytics').catch(() => null),
      api('/api/work-orders').catch(() => []),
      api('/api/quotations').catch(() => []),
      api('/api/crm/site-visits').catch(() => [])
    ]).then(([crm, workOrders, quotations, siteVisits]) => {
      if (!cancelled) {
        setErpLive({
          crm,
          workOrders: Array.isArray(workOrders) ? workOrders : [],
          quotations: Array.isArray(quotations) ? quotations : [],
          siteVisits: Array.isArray(siteVisits) ? siteVisits : []
        });
      }
    });
    return () => { cancelled = true; };
  }, [api, data?.projects?.length]);

  const activeData = filteredDash || data;
  const { metrics = {}, charts = {}, projects = [], lowStockMaterials = [], auditLogs = [] } = activeData;

  const filteredProjects = projects.filter((p) => {
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      p.name.toLowerCase().includes(q) ||
      p.projectNumber?.toLowerCase().includes(q) ||
      p.customer?.name?.toLowerCase().includes(q) ||
      p.location?.toLowerCase().includes(q) ||
      p.status?.toLowerCase().includes(q);
    const matchesStatus = filterStatus === 'ALL' || p.status === filterStatus;
    return matchesSearch && matchesStatus;
  });

  const leadFunnel = charts.leadFunnelChart || [];
  const getFunnelCount = (stageLabel) => leadFunnel.find((f) => f.stage === stageLabel)?.count ?? 0;

  const pipelineFunnel = [
    { label: 'New Leads', val: getFunnelCount('New'), bg: '#0F1F16', color: '#EAF3E7' },
    { label: 'Contacted & Visits', val: getFunnelCount('Contacted & Visits'), bg: '#246653', color: '#FFFFFF' },
    { label: 'Qualified & Quoted', val: getFunnelCount('Qualified & Quoted'), bg: '#3B8F7B', color: '#FFFFFF' },
    { label: 'Won / Converted', val: getFunnelCount('Won / Converted'), bg: '#A7F432', color: '#0F1F16' }
  ];

  const onTrackCount = projects.filter((p) => (p.progressPct || 0) >= 35 && !['COMPLETED', 'HANDOVER'].includes(p.status)).length;
  const completedCount = projects.filter((p) => ['COMPLETED', 'HANDOVER'].includes(p.status)).length;
  const earlyStageCount = Math.max(0, projects.length - onTrackCount - completedCount);
  const donutData = [
    { name: 'Active Execution', value: onTrackCount },
    { name: 'Early Design/Est', value: earlyStageCount },
    { name: 'Completed/Handover', value: completedCount }
  ].filter((d) => d.value > 0);

  const revenueTrends = charts.revenueTrendsChart || [];
  const budgetVsActual = charts.budgetVsActualChart || [];
  const workOrderStatus = charts.workOrderStatusChart || [];

  const totalWos = metrics.workOrders ?? erpLive.workOrders.length;
  const totalQuotes = metrics.quotations ?? metrics.proposals ?? erpLive.quotations.length;
  const latestQuotation = erpLive.quotations[0];
  const latestWorkOrder = erpLive.workOrders[0];
  const todayLabel = new Date().toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

  const handleRefreshAll = () => {
    if (onRefresh) onRefresh();
    fetchFilteredDashboard(dateRange, customFrom, customTo);
  };

  return (
    <div className="ds-fade-in">
      <section className="ai-dashboard-hero">
        <div>
          <span className="ai-dashboard-kicker">DEZINE STREET COMMAND CENTER</span>
          <h1><span>Ai</span><strong>Dashboard</strong></h1>
          <p>{todayLabel} · {user?.role?.replace(/_/g, ' ') || 'Administrator'}</p>
        </div>
        <div className="ai-dashboard-actions">
          <button type="button" className="ai-hero-action" onClick={handleRefreshAll} title="Refresh dashboard">
            <RefreshCw size={16} /> <span>Refresh</span>
          </button>
          <button type="button" className="ai-hero-action" onClick={onOpenCreateCustomer}>
            <UserPlus size={16} /> <span>Add Customer</span>
          </button>
          <button type="button" className="ai-hero-primary" onClick={onOpenCreateProject}>
            <Plus size={16} /> <span>New Project</span>
          </button>
        </div>
      </section>

      {/* Unified Command Center Date Range Filter Bar */}
      <div className="card" style={{ padding: '12px 16px', marginBottom: 18, display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between' }} data-testid="command-center-filter-bar">
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <Calendar size={14} style={{ color: 'var(--bronze-dark)' }} />
          <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-subtle)', marginRight: 4 }}>DATE RANGE:</span>
          {DATE_RANGES.map((r) => (
            <button
              key={r.id}
              type="button"
              data-testid={`dash-range-${r.id}`}
              className={`btn btn-sm ${dateRange === r.id && !customFrom && !customTo ? 'btn-primary' : 'btn-secondary'}`}
              style={{ height: 28, fontSize: 11.5, padding: '0 10px' }}
              onClick={() => {
                setCustomFrom('');
                setCustomTo('');
                setDateRange(r.id);
              }}
            >
              {r.label}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            type="date"
            aria-label="Filter from date"
            className="form-input"
            style={{ width: 138, height: 30, fontSize: 12, padding: '0 8px' }}
            value={customFrom}
            onChange={(e) => setCustomFrom(e.target.value)}
          />
          <span style={{ fontSize: 11.5, color: 'var(--text-subtle)' }}>to</span>
          <input
            type="date"
            aria-label="Filter to date"
            className="form-input"
            style={{ width: 138, height: 30, fontSize: 12, padding: '0 8px' }}
            value={customTo}
            onChange={(e) => setCustomTo(e.target.value)}
          />
          {(customFrom || customTo || dateRange !== 'all') && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ height: 28, fontSize: 11.5 }}
              onClick={() => {
                setCustomFrom('');
                setCustomTo('');
                setDateRange('all');
              }}
            >
              Reset
            </button>
          )}
          {loadingFilter && <span style={{ fontSize: 11.5, color: 'var(--bronze-dark)', fontWeight: 600 }}>Updating...</span>}
        </div>
      </div>

      {apiError && (
        <div style={{ marginBottom: 16, padding: '10px 14px', borderRadius: 10, background: 'var(--danger-bg)', color: 'var(--danger)', fontSize: 13, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span><strong>Analytics Error:</strong> {apiError}</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={handleRefreshAll}>Retry</button>
        </div>
      )}

      {/* Quick Actions Bar */}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 20 }}>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigate('Leads')}><UserPlus size={14} /> CRM Pipeline ({metrics.leads || 0})</button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigate('Floor Plan Upload')}><FileText size={14} /> Floor Plan Upload</button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigate('2D Designer')}><Compass size={14} /> 2D Floor Planner</button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigate('3D Visualization')}><TrendingUp size={14} /> 3D Interior Designer</button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigate('BOQ & BOM')}><Calculator size={14} /> BOM & BOQ</button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigate('Cost Estimation')}><DollarSign size={14} /> Cost Estimation</button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigate('Proposals')}><FileText size={14} /> Quotations ({totalQuotes})</button>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => onNavigate('AI Assistant')}><Bot size={14} /> AI Design Assistant</button>
      </div>

      {/* AI-inspired executive overview */}
      <div className="ai-overview-grid" data-testid="command-center-kpis">
        <div className="stats-grid ai-kpi-grid">
          <StatCard
            label="Customers & Leads"
            value={`${metrics.customers ?? 0} / ${metrics.leads ?? 0}`}
            meta={`${metrics.leadConversionRate ?? erpLive.crm?.conversionRate ?? 0}% lead conversion`}
            icon={Users}
            accent="sage"
            onClick={() => onNavigate('Leads')}
          />
          <StatCard
            label="Projects"
            value={`${metrics.activeProjects ?? 0} Active`}
            meta={`${metrics.completedProjects ?? 0} completed · ${metrics.pendingDesignApprovals ?? 0} approvals`}
            icon={FolderKanban}
            accent="bronze"
            onClick={() => onNavigate('Projects')}
          />
          <StatCard
            label="Project Value"
            value={formatINR(metrics.totalEstimatedValue || metrics.totalBudget || 0)}
            meta={`Collected ${formatINR(metrics.amountPaid || 0)}`}
            icon={DollarSign}
            accent="sage"
            onClick={() => onNavigate('Cost Estimation')}
          />
          <StatCard
            label="BOM / BOQ"
            value={`${metrics.generatedBomReports ?? 0} / ${metrics.generatedBoqReports ?? 0}`}
            meta={`${metrics.procurementPendingCount ?? 0} POs pending`}
            icon={Briefcase}
            accent="bronze"
            onClick={() => onNavigate('BOQ & BOM')}
          />
        </div>

        <aside className="ai-insight-card">
          <div className="ai-insight-header">
            <div className="ai-insight-brand"><span><Bot size={15} /></span><strong>Sage AI</strong></div>
            <button type="button" className="ai-insight-more" onClick={() => onNavigate('AI Assistant')}><ArrowRight size={15} /></button>
          </div>
          <div className="ai-insight-message">
            <span className="ai-insight-avatar"><Bot size={13} /></span>
            <p>You have <strong>{formatINR(metrics.amountPaid || 0)}</strong> collected this month across your active projects.</p>
          </div>
          <div className="ai-insight-chart">
            {revenueTrends.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={revenueTrends.slice(-8)} margin={{ top: 8, right: 4, left: 4, bottom: 0 }}>
                  <defs>
                    <linearGradient id="aiAreaFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#87A96B" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#87A96B" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <XAxis dataKey="month" hide />
                  <YAxis hide />
                  <Tooltip formatter={(v) => formatINR(v)} />
                  <Area type="monotone" dataKey="collected" stroke="#87A96B" strokeWidth={2.5} fill="url(#aiAreaFill)" />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="ai-insight-empty">Live revenue data will appear here.</div>
            )}
          </div>
          <button type="button" className="ai-insight-button" onClick={() => onNavigate('AI Assistant')}>
            Open AI Assistant <ArrowRight size={14} />
          </button>
        </aside>
      </div>

      {/* Row 1 Charts: Lead Conversion Funnel + Project Progress Donut + Upcoming Site Visits */}
      <div className="grid-12" style={{ marginBottom: 24 }}>
        <div className="col-5 card">
          <div className="card-header">
            <h3 className="card-title">Lead Conversion Funnel & Project Status</h3>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigate('Leads')}>View All →</button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, marginBottom: 16 }}>
            {pipelineFunnel.map((st) => (
              <div key={st.label} style={{ background: st.bg, color: st.color, padding: '12px 8px', borderRadius: 10, textAlign: 'center' }}>
                <div className="num" style={{ fontSize: 20, fontWeight: 800 }}>{st.val}</div>
                <div style={{ fontSize: 10.5, fontWeight: 600, opacity: 0.9 }}>{st.label}</div>
              </div>
            ))}
          </div>
          <div style={{ height: 155 }}>
            {(charts.stageChart || []).length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={charts.stageChart} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E8E5DE" />
                  <XAxis dataKey="stage" tick={{ fontSize: 10, fill: '#585751' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: '#585751' }} />
                  <Tooltip contentStyle={{ borderRadius: 10, border: '1px solid #E8E5DE' }} />
                  <Bar dataKey="count" fill="#8D89F0" radius={[5, 5, 0, 0]} name="Projects" />
                </BarChart>
              </ResponsiveContainer>
            ) : <EmptyChart message="No projects in this date range." />}
          </div>
        </div>

        <div className="col-3 card">
          <div className="card-header">
            <h3 className="card-title">Project Progress</h3>
          </div>
          <div style={{ height: 165 }}>
            {donutData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={donutData} dataKey="value" nameKey="name" innerRadius={42} outerRadius={66} paddingAngle={3}>
                    {donutData.map((d, i) => <Cell key={d.name} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            ) : <EmptyChart message="No project progress data." />}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12 }}>
            {donutData.map((d, i) => (
              <div key={d.name} style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ width: 9, height: 9, borderRadius: 99, background: PIE_COLORS[i % PIE_COLORS.length] }} />
                  {d.name}
                </span>
                <strong className="num">{d.value}</strong>
              </div>
            ))}
          </div>
        </div>

        <div className="col-4 card">
          <div className="card-header">
            <h3 className="card-title">Upcoming Site Visits & Alerts</h3>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigate('Site Visits')}>Schedule →</button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {erpLive.siteVisits.length > 0 ? erpLive.siteVisits.slice(0, 3).map((sv) => (
              <div key={sv.id} style={{ padding: 10, background: 'var(--ivory)', borderRadius: 10, fontSize: 12.5 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <strong>{sv.lead?.name || sv.project?.name || sv.visitNumber}</strong>
                  <StatusBadge status={sv.status} />
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--text-subtle)' }}>{sv.scheduledAt} · {sv.address}</div>
              </div>
            )) : <div style={{ fontSize: 12.5, color: 'var(--text-subtle)', padding: 10, background: 'var(--ivory)', borderRadius: 10 }}>No site visits scheduled.</div>}
            {lowStockMaterials.length > 0 && (
              <div style={{ padding: 10, borderRadius: 10, background: 'var(--warning-bg)', fontSize: 12 }}>
                <strong style={{ color: 'var(--warning)', display: 'flex', alignItems: 'center', gap: 5 }}>
                  <AlertTriangle size={13} /> Low Stock ({lowStockMaterials.length} SKUs): {lowStockMaterials[0].sku} ({lowStockMaterials[0].stockQty} left)
                </strong>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Row 2 Unified Executive Charts: Revenue Trends + Budget vs Actual + Work Order Status */}
      <div className="grid-12" style={{ marginBottom: 24 }}>
        <div className="col-4 card">
          <div className="card-header">
            <h3 className="card-title">Revenue Trends (₹)</h3>
          </div>
          <div style={{ height: 190 }}>
            {revenueTrends.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={revenueTrends} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E8E5DE" />
                  <XAxis dataKey="month" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} />
                  <Tooltip formatter={(v) => formatINR(v)} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Area type="monotone" dataKey="collected" stroke="#2A6F4E" fill="#EBF5EF" name="Collected" />
                  <Area type="monotone" dataKey="outstanding" stroke="#F5869E" fill="#E9E8F8" name="Outstanding" />
                </AreaChart>
              </ResponsiveContainer>
            ) : <EmptyChart message="No invoice revenue in this period." />}
          </div>
        </div>

        <div className="col-4 card">
          <div className="card-header">
            <h3 className="card-title">Budget vs Actual Cost (₹)</h3>
          </div>
          <div style={{ height: 190 }}>
            {budgetVsActual.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={budgetVsActual} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E8E5DE" />
                  <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} />
                  <Tooltip formatter={(v) => formatINR(v)} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="budget" fill="#22203A" radius={[4, 4, 0, 0]} name="Budget" />
                  <Bar dataKey="actualCost" fill="#F5869E" radius={[4, 4, 0, 0]} name="Actual Cost" />
                </BarChart>
              </ResponsiveContainer>
            ) : <EmptyChart message="No budget records in this period." />}
          </div>
        </div>

        <div className="col-4 card">
          <div className="card-header">
            <h3 className="card-title">Work Order Status</h3>
          </div>
          <div style={{ height: 190 }}>
            {workOrderStatus.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={workOrderStatus} margin={{ top: 6, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E8E5DE" />
                  <XAxis dataKey="status" tick={{ fontSize: 10 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
                  <Tooltip />
                  <Bar dataKey="count" fill="#B89A70" radius={[4, 4, 0, 0]} name="Work Orders" />
                </BarChart>
              </ResponsiveContainer>
            ) : <EmptyChart message="No work orders in this period." />}
          </div>
        </div>
      </div>

      {/* Recent Projects + Interactive Design/Quotation/WO Widget */}
      <div className="grid-12" style={{ marginBottom: 24 }}>
        <div className="col-5 card">
          <div className="card-header">
            <h3 className="card-title">Recent Projects</h3>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigate('Projects')}>View All →</button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {projects.length > 0 ? projects.slice(0, 3).map((p, idx) => (
              <div key={p.id} className="ds-card-hover" style={{ display: 'flex', gap: 12, padding: 12, borderRadius: 12, border: '1px solid var(--border)', background: 'var(--ivory)', alignItems: 'center' }}>
                <img
                  src={PROJECT_THUMBS[idx % PROJECT_THUMBS.length]}
                  alt={p.name}
                  style={{ width: 84, height: 68, borderRadius: 8, objectFit: 'cover', flexShrink: 0 }}
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6, marginBottom: 3 }}>
                    <strong style={{ fontSize: 13.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</strong>
                    <StatusBadge status={p.status} />
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-subtle)', marginBottom: 6 }}>
                    {p.propertyType} · {p.areaSqft} sqft · <strong className="num">{formatINR(p.budget)}</strong>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <div style={{ flex: 1, height: 6, background: '#E2DFD7', borderRadius: 99, overflow: 'hidden' }}>
                      <div style={{ width: `${p.progressPct || 0}%`, height: '100%', background: 'var(--ds-gradient)' }} />
                    </div>
                    <span className="num" style={{ fontSize: 11.5, fontWeight: 700 }}>{p.progressPct || 0}%</span>
                    <button type="button" className="btn btn-secondary btn-sm" style={{ padding: '4px 9px', fontSize: 11 }} onClick={() => onOpenProject(p)}>
                      Track →
                    </button>
                  </div>
                </div>
              </div>
            )) : <EmptyChart message="No projects found in the selected date range." />}
          </div>
        </div>

        {/* Design / Quotation / Work Order / Execution Quick Studio Panel */}
        <div className="col-7 card">
          <div className="card-header" style={{ marginBottom: 12 }}>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {['Design', 'Quotation', 'Work Order', 'Execution'].map((t) => (
                <button key={t} type="button" className={`tab-btn ${studioTab === t ? 'active' : ''}`} onClick={() => setStudioTab(t)}>
                  {t}
                </button>
              ))}
            </div>
            <button type="button" className="btn btn-gradient btn-sm" onClick={() => onNavigate(studioTab === 'Design' ? '3D Visualization' : studioTab === 'Quotation' ? 'Proposals' : studioTab === 'Work Order' ? 'Work Orders' : 'Work Execution')}>
              Open Full Module <ArrowRight size={13} />
            </button>
          </div>

          {studioTab === 'Design' && (
            <div className="grid-12" style={{ alignItems: 'center' }}>
              <div className="col-6">
                <div style={{ position: 'relative', borderRadius: 12, overflow: 'hidden', height: 220 }}>
                  <img src="/images/modular-kitchen.jpg" alt="Studio 3D Design Preview" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  <div style={{ position: 'absolute', bottom: 10, left: 10, display: 'flex', gap: 6 }}>
                    <button type="button" className="btn btn-sm" style={{ background: '#22203A', color: '#E9E8F8', fontSize: 11 }} onClick={() => onNavigate('2D Designer')}>2D Planner</button>
                    <button type="button" className="btn btn-gradient btn-sm" style={{ fontSize: 11 }} onClick={() => onNavigate('3D Visualization')}>3D View</button>
                  </div>
                </div>
              </div>
              <div className="col-6">
                <h4 style={{ fontWeight: 700, marginBottom: 8 }}>Live Material & BOQ Snapshot</h4>
                <div className="table-container">
                  <table className="data-table">
                    <thead><tr><th>Material</th><th>Stock</th><th>Unit Rate</th></tr></thead>
                    <tbody>
                      {lowStockMaterials.slice(0, 3).map((m) => (
                        <tr key={m.id}><td>{m.name}</td><td className="num">{m.stockQty} {m.unit}</td><td className="num">{formatINR(m.unitPrice)}</td></tr>
                      ))}
                      {!lowStockMaterials.length && (
                        <tr><td colSpan={3} style={{ fontSize: 12.5, color: 'var(--text-subtle)' }}>All {metrics.materials || 17} studio SKUs stocked & linked to 2D/3D BOQ.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <div style={{ marginTop: 10, fontSize: 12, color: 'var(--success)', display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                  <CheckCircle2 size={14} /> Automated Formula BOQ & BOM Synced
                </div>
              </div>
            </div>
          )}

          {studioTab === 'Quotation' && (
            <div style={{ padding: 14, background: 'var(--ivory)', borderRadius: 12 }}>
              {latestQuotation ? (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                    <code>{latestQuotation.quotationNumber || latestQuotation.proposalNumber}</code>
                    <StatusBadge status={latestQuotation.status} />
                  </div>
                  <h4 style={{ fontSize: 16, fontWeight: 700, marginBottom: 4 }}>{latestQuotation.title}</h4>
                  <div className="num" style={{ fontSize: 22, fontWeight: 800, color: '#635ED6', marginBottom: 8 }}>{formatINR(latestQuotation.amount)}</div>
                  <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>{latestQuotation.scopeSummary}</p>
                </>
              ) : <p style={{ fontSize: 13, color: 'var(--text-subtle)' }}>No quotations created yet.</p>}
            </div>
          )}

          {studioTab === 'Work Order' && (
            <div style={{ padding: 14, background: 'var(--ivory)', borderRadius: 12 }}>
              {latestWorkOrder ? (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                    <code>{latestWorkOrder.workOrderNumber}</code>
                    <StatusBadge status={latestWorkOrder.status} />
                  </div>
                  <h4 style={{ fontSize: 16, fontWeight: 700, marginBottom: 4 }}>{latestWorkOrder.title}</h4>
                  <div className="num" style={{ fontSize: 22, fontWeight: 800, color: '#111111', marginBottom: 8 }}>{formatINR(latestWorkOrder.totalAmount)}</div>
                  <div style={{ fontSize: 12.5, color: 'var(--text-subtle)' }}>
                    Vendor: {latestWorkOrder.vendor?.name || 'In-House'} · Due: {latestWorkOrder.targetEndDate || 'TBD'}
                  </div>
                </>
              ) : <p style={{ fontSize: 13, color: 'var(--text-subtle)' }}>Accept a quotation to generate your first Work Order.</p>}
            </div>
          )}

          {studioTab === 'Execution' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {auditLogs.length > 0 ? auditLogs.slice(0, 4).map((log) => (
                <div key={log.id} style={{ padding: 10, background: 'var(--ivory)', borderRadius: 10, fontSize: 12.5, display: 'flex', justifyContent: 'space-between' }}>
                  <span><strong>{log.action.replace(/_/g, ' ')}</strong> — {log.details || log.entity}</span>
                  <span style={{ color: 'var(--text-subtle)', fontSize: 11 }}>{String(log.createdAt).slice(0, 10)}</span>
                </div>
              )) : <p style={{ fontSize: 13, color: 'var(--text-subtle)' }}>No recent audit activity.</p>}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Summary Row */}
      <div className="grid-12" style={{ marginBottom: 24 }}>
        <div className="col-4 card">
          <div className="card-header"><h3 className="card-title">Quotation Summary</h3><button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigate('Proposals')}>View All →</button></div>
          {latestQuotation ? (
            <div>
              <div style={{ fontWeight: 700, marginBottom: 4 }}>{latestQuotation.title}</div>
              <div className="num" style={{ fontSize: 20, fontWeight: 800, marginBottom: 6 }}>{formatINR(latestQuotation.amount)}</div>
              <StatusBadge status={latestQuotation.status} />
            </div>
          ) : <div style={{ fontSize: 13, color: 'var(--text-subtle)' }}>No quotations yet.</div>}
        </div>

        <div className="col-4 card">
          <div className="card-header"><h3 className="card-title">Work Orders</h3><button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigate('Work Orders')}>View All →</button></div>
          {latestWorkOrder ? (
            <div>
              <div style={{ fontWeight: 700, marginBottom: 4 }}>{latestWorkOrder.workOrderNumber}</div>
              <div style={{ fontSize: 13, color: 'var(--text-subtle)', marginBottom: 6 }}>{latestWorkOrder.title}</div>
              <StatusBadge status={latestWorkOrder.status} />
            </div>
          ) : <div style={{ fontSize: 13, color: 'var(--text-subtle)' }}>No active work orders.</div>}
        </div>

        <div className="col-4 card">
          <div className="card-header"><h3 className="card-title">Role Access Overview</h3><button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigate('Users & Roles')}>Manage Roles →</button></div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 12 }}>
            {[
              { label: 'Super Admin', bg: '#FBF4E8', color: '#9B7847' },
              { label: 'Project Manager', bg: '#EDF4FA', color: '#2D5D8A' },
              { label: 'Customer Portal', bg: '#EBF5EF', color: '#2A6F4E' },
              { label: 'Sales & Design', bg: '#FDF4E6', color: '#A66A14' }
            ].map((r) => (
              <div key={r.label} style={{ padding: '10px 12px', borderRadius: 10, background: r.bg, color: r.color, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                <Shield size={13} /> {r.label}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* All Projects Table / Grid */}
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Project Execution Portfolio</h2>
            <p className="card-subtitle">Open any project to manage 2D/3D designs, BOQ, quotations, tasks, and invoices</p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ position: 'relative' }}>
              <Search size={14} style={{ position: 'absolute', left: 10, top: 10, color: 'var(--text-light)' }} />
              <input className="form-input" style={{ paddingLeft: 30, width: 210, height: 34, fontSize: 12.5 }} placeholder="Search project or client..." value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <select className="form-select" style={{ width: 150, height: 34, padding: '0 10px', fontSize: 12.5 }} value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}>
              <option value="ALL">All Stages</option>
              <option value="REQUIREMENT_GATHERING">Requirements</option>
              <option value="DESIGN_IN_PROGRESS">Design</option>
              <option value="ESTIMATION">Estimation</option>
              <option value="PROPOSAL_SENT">Proposal Sent</option>
              <option value="EXECUTION">Execution</option>
              <option value="HANDOVER">Handover</option>
              <option value="COMPLETED">Completed</option>
            </select>
            <div style={{ display: 'flex', border: '1px solid var(--border)', borderRadius: 8, overflow: 'hidden' }}>
              <button type="button" className="btn-icon" style={{ border: 'none', borderRadius: 0, width: 34, height: 34, background: viewMode === 'table' ? 'var(--light-grey)' : 'var(--white)' }} onClick={() => setViewMode('table')}><List size={15} /></button>
              <button type="button" className="btn-icon" style={{ border: 'none', borderRadius: 0, width: 34, height: 34, background: viewMode === 'grid' ? 'var(--light-grey)' : 'var(--white)' }} onClick={() => setViewMode('grid')}><LayoutGrid size={15} /></button>
            </div>
          </div>
        </div>

        {filteredProjects.length === 0 ? (
          <EmptyChart message="No projects match your current search or stage filter." />
        ) : viewMode === 'table' ? (
          <div className="table-container">
            <table className="data-table">
              <thead>
                <tr><th>Project</th><th>Customer</th><th>Property & Area</th><th>Budget</th><th>Progress</th><th>Status</th><th style={{ textAlign: 'right' }}>Workspace</th></tr>
              </thead>
              <tbody>
                {filteredProjects.map((p) => (
                  <tr key={p.id}>
                    <td><div style={{ fontWeight: 700, color: 'var(--charcoal)' }}>{p.name}</div><small style={{ color: 'var(--text-subtle)' }}>{p.projectNumber} · {p.location}</small></td>
                    <td>{p.customer?.name}</td>
                    <td>{p.propertyType} · <span className="num">{p.areaSqft}</span> sqft ({p.rooms?.length || 0} rooms)</td>
                    <td className="num"><strong>{formatINR(p.budget)}</strong></td>
                    <td style={{ minWidth: 110 }}>
                      <div style={{ fontSize: 11.5, fontWeight: 700, marginBottom: 3 }}>{p.progressPct || 0}%</div>
                      <div style={{ height: 6, background: 'var(--light-grey)', borderRadius: 4, overflow: 'hidden' }}>
                        <div style={{ width: `${p.progressPct || 0}%`, height: '100%', background: 'var(--ds-gradient)' }} />
                      </div>
                    </td>
                    <td><StatusBadge status={p.status} /></td>
                    <td style={{ textAlign: 'right' }}>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => onOpenProject(p)}>Open Workspace →</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="grid-12">
            {filteredProjects.map((p) => (
              <div key={p.id} className="col-4 card" style={{ padding: 18 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                  <span className="badge badge-neutral">{p.projectNumber}</span>
                  <StatusBadge status={p.status} />
                </div>
                <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: 15.5, fontWeight: 700, marginBottom: 4 }}>{p.name}</h3>
                <div style={{ fontSize: 12.5, color: 'var(--text-subtle)', marginBottom: 12 }}>{p.customer?.name} · {p.areaSqft} sqft</div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 14 }}>
                  <span>Budget: <strong className="num">{formatINR(p.budget)}</strong></span>
                  <span>Progress: <strong>{p.progressPct || 0}%</strong></span>
                </div>
                <button type="button" className="btn btn-gradient btn-sm" style={{ width: '100%' }} onClick={() => onOpenProject(p)}>Open Studio →</button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
