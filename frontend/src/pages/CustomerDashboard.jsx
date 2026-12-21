import React from 'react';
import {
  Compass, FileText, Calculator, Plus, CreditCard, FolderKanban,
  Bot, Wand2, ArrowRight, Briefcase, Award, ClipboardCheck
} from 'lucide-react';
import { StatCard, StatusBadge, formatINR } from '../components/UI';

const CUST_THUMBS = ['/images/hero-living.jpg', '/images/villa-interior.jpg', '/images/luxury-bedroom.jpg'];

export default function CustomerDashboard({
  user,
  data = { metrics: {}, projects: [], properties: [] },
  onOpenProject,
  onNavigate
}) {
  const { metrics = {}, projects = [], properties = [] } = data;
  const paid = Number(metrics.amountPaid || 0);
  const outstanding = Number(metrics.outstandingAmount || 0);
  const activeProjects = Number(metrics.projects || projects.length);

  return (
    <div className="ds-fade-in">
      <section className="ai-client-hero">
        <div className="ai-client-hero-copy">
          <span className="ai-client-kicker">DEZINE STREET CLIENT PORTAL</span>
          <h1>Welcome to Your Design Journey, <strong>{user?.name?.split(' ')[0] || 'Client'}.</strong></h1>
          <p>
            Explore room layouts, review quotations, track work orders and site updates, and manage milestone payments.
          </p>
          <div className="ai-client-actions">
            <button type="button" className="ai-client-primary" onClick={() => onNavigate('Requirement Wizard')}>
              <Wand2 size={15} /> Start New Interior Project
            </button>
            <button type="button" className="ai-client-secondary" onClick={() => onNavigate('My Properties')}>
              <Plus size={15} /> Add Property
            </button>
          </div>
        </div>
        <div className="ai-client-visual" aria-hidden="true">
          <img src="/images/hero-living.jpg" alt="" />
        </div>
      </section>

      {/* Real Database Financial & Project KPIs */}
      <div className="ai-client-overview">
        <div className="stats-grid ai-client-kpis">
          <StatCard label="My Active Projects" value={activeProjects} meta={`${properties.length} registered properties`} icon={FolderKanban} accent="bronze" onClick={() => onNavigate('My Projects')} />
          <StatCard label="Total Contract Value" value={formatINR(metrics.totalBudget || 0)} meta={`${metrics.pendingProposals || 0} quotation(s) awaiting review`} icon={FileText} onClick={() => onNavigate('Proposals')} />
          <StatCard label="Amount Paid" value={formatINR(paid)} meta="Verified GST settlements" icon={CreditCard} accent="sage" onClick={() => onNavigate('Payments')} />
          <StatCard label="Outstanding Balance" value={formatINR(outstanding)} meta="Due milestone invoices" icon={Calculator} onClick={() => onNavigate('Payments')} />
        </div>
        <aside className="ai-client-progress">
          <div className="ai-client-progress-head">
            <div className="ai-insight-brand"><span><Bot size={15} /></span><strong>Sage AI</strong></div>
            <button type="button" className="ai-insight-more" onClick={() => onNavigate('AI Assistant')} aria-label="Open AI assistant">
              <ArrowRight size={15} />
            </button>
          </div>
          <p className="ai-client-progress-message">
            <Bot size={14} />
            <span>Your next step is to review <strong>{metrics.pendingProposals || 0} pending quotation(s)</strong> and approve project milestones.</span>
          </p>
          <div className="ai-client-progress-ring">
            <div className="ai-progress-ring" style={{ '--progress': `${Math.min(100, activeProjects ? 72 : 0)}%` }}>
              <span>{Math.min(100, activeProjects ? 72 : 0)}%</span>
            </div>
            <div>
              <strong>Journey progress</strong>
              <small>{activeProjects} active project{activeProjects === 1 ? '' : 's'}</small>
            </div>
          </div>
          <button type="button" className="ai-insight-button" onClick={() => onNavigate('AI Assistant')}>
            Ask Sage AI <ArrowRight size={14} />
          </button>
        </aside>
      </div>

      {/* Primary Concierge Shortcuts */}
      <div className="grid-12" style={{ marginBottom: 24 }}>
        {[
          { nav: '2D Designer', icon: Compass, title: '2D & 3D Room Studio', desc: 'Arrange furniture in 2D and explore live 3D walkthroughs.' },
          { nav: 'Design Approvals', icon: Award, title: 'Design Approvals', desc: 'Review concept revisions and sign off drawings.' },
          { nav: 'Proposals', icon: FileText, title: 'My Quotations', desc: 'Inspect GST quotations and approve execution.' },
          { nav: 'Work Orders', icon: Briefcase, title: 'Work Orders & Updates', desc: 'Track issued scope milestones and site reports.' }
        ].map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.nav} className="col-3 card ds-card-hover" style={{ cursor: 'pointer', padding: 18 }} onClick={() => onNavigate(item.nav)}>
              <div className="stat-icon-wrap" style={{ marginBottom: 12, background: 'var(--bronze-soft)', color: 'var(--bronze-dark)' }}>
                <Icon size={18} />
              </div>
              <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 4 }}>{item.title}</div>
              <p style={{ fontSize: 12.5, color: 'var(--text-subtle)', marginBottom: 10 }}>{item.desc}</p>
              <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--bronze-dark)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                Open <ArrowRight size={12} />
              </span>
            </div>
          );
        })}
      </div>

      {/* My Projects List */}
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">My Interior Projects</h2>
            <p className="card-subtitle">Isolated personal residence workspaces</p>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn-secondary btn-sm" onClick={() => onNavigate('Daily Site Reports')}><ClipboardCheck size={14} /> Site Updates</button>
            <button className="btn btn-secondary btn-sm" onClick={() => onNavigate('AI Assistant')}><Bot size={14} /> AI Assistant</button>
          </div>
        </div>

        <div className="grid-12">
          {projects.map((p, idx) => (
            <div key={p.id} className="col-6 card ds-card-hover" style={{ background: 'var(--ivory)', padding: 0, overflow: 'hidden' }}>
              <div style={{ height: 145, position: 'relative', overflow: 'hidden' }}>
                <img src={CUST_THUMBS[idx % CUST_THUMBS.length]} alt={p.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, transparent 35%, rgba(17,17,17,0.78) 100%)' }} />
                <div style={{ position: 'absolute', bottom: 10, left: 16, right: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#FFFFFF' }}>
                  <span className="badge" style={{ background: '#111111', color: '#FFD23F' }}>{p.projectNumber}</span>
                  <StatusBadge status={p.status} />
                </div>
              </div>

              <div style={{ padding: 20 }}>
                <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: 17, fontWeight: 700, marginBottom: 2 }}>{p.name}</h3>
                <div style={{ fontSize: 12.5, color: 'var(--text-subtle)', marginBottom: 12 }}>{p.propertyType} · {p.location}</div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, background: 'var(--white)', padding: 12, borderRadius: 10, border: '1px solid var(--border)', fontSize: 12.5, marginBottom: 12 }}>
                  <div><span style={{ color: 'var(--text-subtle)' }}>Area</span><div><strong className="num">{p.areaSqft} sqft</strong></div></div>
                  <div><span style={{ color: 'var(--text-subtle)' }}>Budget</span><div><strong className="num">{formatINR(p.budget)}</strong></div></div>
                  <div><span style={{ color: 'var(--text-subtle)' }}>Progress</span><div><strong className="num">{p.progressPct || 0}%</strong></div></div>
                </div>

                <div style={{ height: 6, background: '#E2DFD7', borderRadius: 99, overflow: 'hidden', marginBottom: 14 }}>
                  <div style={{ width: `${p.progressPct || 0}%`, height: '100%', background: 'var(--ds-gradient)' }} />
                </div>

                <button className="btn btn-gradient btn-sm" style={{ width: '100%', justifyContent: 'center' }} onClick={() => onOpenProject(p)}>
                  Open Project Workspace <ArrowRight size={14} />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
