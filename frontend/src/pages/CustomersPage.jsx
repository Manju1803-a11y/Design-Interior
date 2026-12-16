import React, { useState } from 'react';
import { UserPlus, Search, Mail, Phone, MapPin, ArrowLeft, Building2, FileText, CreditCard, LifeBuoy, FolderOpen, Save } from 'lucide-react';
import { PageHeader, StatusBadge, formatINR } from '../components/UI';

export default function CustomersPage({ customers = [], onOpenAddCustomer, onOpenProject, api, notify, onRefresh }) {
  const [search, setSearch] = useState('');
  const [c360, setC360] = useState(null);
  const [c360Tab, setC360Tab] = useState('Overview');
  const [editForm, setEditForm] = useState(null);
  const [saving, setSaving] = useState(false);

  const openCustomer360 = async (custId) => {
    try {
      const res = await api(`/api/customers/${custId}/360`);
      setC360(res);
      setC360Tab('Overview');
      setEditForm({
        name: res.customer.name,
        phone: res.customer.phone || '',
        city: res.customer.city || '',
        status: res.customer.status || 'ACTIVE',
        assignedSupport: res.customer.assignedSupport || '',
        internalNotes: res.customer.internalNotes || ''
      });
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const saveCustomer360 = async (e) => {
    e.preventDefault();
    if (!c360?.customer) return;
    setSaving(true);
    try {
      await api(`/api/customers/${c360.customer.id}`, {
        method: 'PATCH',
        body: JSON.stringify(editForm)
      });
      notify('Customer 360 profile updated.');
      await openCustomer360(c360.customer.id);
      if (onRefresh) onRefresh();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  // CUSTOMER 360 DRILL-DOWN VIEW
  if (c360?.customer) {
    const cust = c360.customer;
    const allProposals = (cust.projects || []).flatMap((p) => (p.proposals || []).map((pr) => ({ ...pr, projectName: p.name })));
    const allWorkOrders = (cust.projects || []).flatMap((p) => (p.workOrders || []).map((wo) => ({ ...wo, projectName: p.name })));
    const allSiteVisits = c360.siteVisits || [];
    const allInvoices = (cust.projects || []).flatMap((p) => (p.invoices || []).map((inv) => ({ ...inv, projectName: p.name })));
    const allDocs = (cust.projects || []).flatMap((p) => (p.documents || []).map((d) => ({ ...d, projectName: p.name })));
    const totalValue = (cust.projects || []).reduce((s, p) => s + (p.budget || 0), 0);
    const totalPaid = allInvoices.filter((i) => i.status === 'PAID').reduce((s, i) => s + i.totalAmount, 0);

    return (
      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12, marginBottom: 18 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <button className="btn btn-secondary btn-sm" onClick={() => setC360(null)}>
              <ArrowLeft size={14} /> All Customers
            </button>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <h1 className="page-title" style={{ fontSize: 22 }}>Customer 360 — {cust.name}</h1>
                <StatusBadge status={cust.status} />
              </div>
              <p className="page-subtitle">
                {cust.email} · {cust.phone || 'No phone'} · {cust.city || 'India'} · Support: {cust.assignedSupport || 'Unassigned'}
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 18, fontSize: 13 }}>
            <div><span style={{ color: 'var(--text-subtle)' }}>Total Value</span><div className="num"><strong>{formatINR(totalValue)}</strong></div></div>
            <div><span style={{ color: 'var(--text-subtle)' }}>Total Paid</span><div className="num" style={{ color: 'var(--success)' }}><strong>{formatINR(totalPaid)}</strong></div></div>
          </div>
        </div>

        <div className="tabs-nav">
          {[
            'Overview',
            `Properties (${cust.properties?.length || 0})`,
            `Site Visits (${allSiteVisits.length})`,
            `Projects (${cust.projects?.length || 0})`,
            `Proposals (${allProposals.length})`,
            `Work Orders (${allWorkOrders.length})`,
            `Payments (${allInvoices.length})`,
            `Documents (${allDocs.length})`,
            `Tickets (${cust.tickets?.length || 0})`,
            'Activity & Notes'
          ].map((label) => {
            const id = label.split(' (')[0];
            return (
              <button key={id} className={`tab-btn ${c360Tab === id ? 'active' : ''}`} onClick={() => setC360Tab(id)}>
                {label}
              </button>
            );
          })}
        </div>

        {c360Tab === 'Overview' && editForm && (
          <div className="grid-12">
            <form onSubmit={saveCustomer360} className="col-8 card">
              <h3 className="card-title" style={{ marginBottom: 14 }}>Personal Profile, Account Status & Staff Assignment</h3>
              <div className="grid-12">
                <div className="col-6 form-group"><label className="form-label">Full Name</label><input className="form-input" required value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} /></div>
                <div className="col-6 form-group"><label className="form-label">Phone</label><input className="form-input" value={editForm.phone} onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })} /></div>
                <div className="col-4 form-group"><label className="form-label">City</label><input className="form-input" value={editForm.city} onChange={(e) => setEditForm({ ...editForm, city: e.target.value })} /></div>
                <div className="col-4 form-group">
                  <label className="form-label">Account Status</label>
                  <select className="form-select" value={editForm.status} onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}>
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="INACTIVE">INACTIVE (Deactivated)</option>
                  </select>
                </div>
                <div className="col-4 form-group">
                  <label className="form-label">Assigned Support / Lead</label>
                  <select className="form-select" value={editForm.assignedSupport} onChange={(e) => setEditForm({ ...editForm, assignedSupport: e.target.value })}>
                    <option value="">Unassigned</option>
                    {(c360.staff || []).map((s) => (
                      <option key={s.id} value={`${s.name} (${s.role})`}>{s.name} ({s.role})</option>
                    ))}
                  </select>
                </div>
                <div className="col-12 form-group">
                  <label className="form-label">Internal Studio Notes (Hidden from Customer)</label>
                  <textarea className="form-textarea" rows={3} value={editForm.internalNotes} onChange={(e) => setEditForm({ ...editForm, internalNotes: e.target.value })} placeholder="Preferences, decision-maker notes, budget flexibility..." />
                </div>
              </div>
              <button type="submit" className="btn btn-primary" disabled={saving}><Save size={14} /> {saving ? 'Saving...' : 'Save Customer 360 Record'}</button>
            </form>

            <div className="col-4 card">
              <h3 className="card-title" style={{ marginBottom: 12 }}>Enquiries History ({c360.leads?.length || 0})</h3>
              {(c360.leads || []).map((l) => (
                <div key={l.id} style={{ padding: 10, border: '1px solid var(--border)', borderRadius: 8, marginBottom: 8, fontSize: 12.5 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}><strong>{l.propertyType}</strong><StatusBadge status={l.stage} /></div>
                  <div style={{ color: 'var(--text-subtle)' }}>{l.source} · {formatINR(l.budget)}</div>
                </div>
              ))}
              {!c360.leads?.length && <p style={{ fontSize: 13, color: 'var(--text-subtle)' }}>Registered directly via portal or admin.</p>}
            </div>
          </div>
        )}

        {c360Tab === 'Properties' && (
          <div className="grid-12">
            {(cust.properties || []).map((pr) => (
              <div key={pr.id} className="col-6 card">
                <span className="badge badge-bronze">{pr.propertyType}</span>
                <h4 style={{ margin: '8px 0 4px' }}>{pr.name}</h4>
                <div style={{ fontSize: 13, color: 'var(--text-subtle)' }}>{pr.address}, {pr.city} · Built-Up: {pr.builtUpArea} sqft · {pr.bedrooms}BHK</div>
              </div>
            ))}
          </div>
        )}

        {c360Tab === 'Projects' && (
          <div className="table-container">
            <table className="data-table">
              <thead><tr><th>Project #</th><th>Name</th><th>Area</th><th>Budget</th><th>Progress</th><th>Status</th><th>Action</th></tr></thead>
              <tbody>
                {(cust.projects || []).map((p) => (
                  <tr key={p.id}>
                    <td><code>{p.projectNumber}</code></td>
                    <td><strong>{p.name}</strong></td>
                    <td className="num">{p.areaSqft} sqft</td>
                    <td className="num">{formatINR(p.budget)}</td>
                    <td className="num">{p.progressPct}%</td>
                    <td><StatusBadge status={p.status} /></td>
                    <td><button className="btn btn-secondary btn-sm" onClick={() => onOpenProject(p)}>Open Project</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {c360Tab === 'Proposals' && (
          <div className="table-container">
            <table className="data-table">
              <thead><tr><th>Ref</th><th>Project</th><th>Title</th><th>Version</th><th>Amount</th><th>Status</th></tr></thead>
              <tbody>
                {allProposals.map((pr) => (
                  <tr key={pr.id}><td><code>{pr.quotationNumber || pr.proposalNumber}</code></td><td>{pr.projectName}</td><td>{pr.title}</td><td>v{pr.version}</td><td className="num"><strong>{formatINR(pr.amount)}</strong></td><td><StatusBadge status={pr.status} /></td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {c360Tab === 'Site Visits' && (
          <div className="table-container">
            <table className="data-table">
              <thead><tr><th>Visit #</th><th>Scheduled</th><th>Project</th><th>Address</th><th>Conditions / Notes</th><th>Status</th></tr></thead>
              <tbody>
                {allSiteVisits.map((sv) => (
                  <tr key={sv.id}>
                    <td><code>{sv.visitNumber}</code></td>
                    <td className="num">{sv.scheduledAt}</td>
                    <td>{sv.project?.name || 'Pre-Sales Survey'}</td>
                    <td>{sv.address}</td>
                    <td>{sv.siteConditions || sv.requirementsSummary || sv.notes || '—'}</td>
                    <td><StatusBadge status={sv.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {c360Tab === 'Work Orders' && (
          <div className="table-container">
            <table className="data-table">
              <thead><tr><th>Work Order #</th><th>Project</th><th>Title</th><th>Timeline</th><th>Value</th><th>Status</th></tr></thead>
              <tbody>
                {allWorkOrders.map((wo) => (
                  <tr key={wo.id}>
                    <td><code>{wo.workOrderNumber}</code></td>
                    <td>{wo.projectName}</td>
                    <td><strong>{wo.title}</strong></td>
                    <td className="num">{wo.startDate} → {wo.targetEndDate}</td>
                    <td className="num"><strong>{formatINR(wo.totalAmount)}</strong></td>
                    <td><StatusBadge status={wo.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {c360Tab === 'Payments' && (
          <div className="table-container">
            <table className="data-table">
              <thead><tr><th>Invoice</th><th>Project</th><th>Milestone</th><th>Total</th><th>Status</th><th>Ref</th></tr></thead>
              <tbody>
                {allInvoices.map((inv) => (
                  <tr key={inv.id}><td><code>{inv.invoiceNumber}</code></td><td>{inv.projectName}</td><td>{inv.milestone}</td><td className="num"><strong>{formatINR(inv.totalAmount)}</strong></td><td><StatusBadge status={inv.status} /></td><td>{inv.transactionRef || '—'}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {c360Tab === 'Documents' && (
          <div className="grid-12">
            {allDocs.map((d) => (
              <div key={d.id} className="col-4 card" style={{ padding: 16 }}>
                <span className="badge badge-bronze">{d.category}</span>
                <div style={{ fontWeight: 700, marginTop: 8 }}>{d.title}</div>
                <small style={{ color: 'var(--text-subtle)' }}>{d.projectName} · v{d.version}</small>
              </div>
            ))}
          </div>
        )}

        {c360Tab === 'Tickets' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {(cust.tickets || []).map((t) => (
              <div key={t.id} className="card">
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><strong>{t.subject}</strong><StatusBadge status={t.status} /></div>
                <div style={{ fontSize: 12.5, color: 'var(--text-subtle)', marginTop: 4 }}>{t.category} · {(t.messages || []).length} messages</div>
              </div>
            ))}
          </div>
        )}

        {c360Tab === 'Activity & Notes' && (
          <div className="card">
            <h3 className="card-title" style={{ marginBottom: 12 }}>Audit Activity Timeline</h3>
            {(cust.auditLogs || []).map((a) => (
              <div key={a.id} style={{ padding: '8px 0', borderBottom: '1px solid var(--border)', fontSize: 13 }}>
                <span className="badge badge-neutral" style={{ marginRight: 8 }}>{a.action}</span>
                <span>{a.details}</span>
                <small style={{ float: 'right', color: 'var(--text-subtle)' }}>{String(a.createdAt).slice(0, 16).replace('T', ' ')}</small>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // CUSTOMER DIRECTORY LIST
  const filtered = customers.filter(
    (c) =>
      c.name.toLowerCase().includes(search.toLowerCase()) ||
      c.email.toLowerCase().includes(search.toLowerCase()) ||
      (c.city && c.city.toLowerCase().includes(search.toLowerCase()))
  );

  return (
    <div>
      <PageHeader
        title="Customer Management & Customer 360"
        subtitle="Inspect full customer journeys, properties, active projects, proposals, payments, and support history"
        actions={
          <button className="btn btn-primary btn-sm" onClick={onOpenAddCustomer}>
            <UserPlus size={14} /> Add Customer
          </button>
        }
      />

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18, flexWrap: 'wrap', gap: 10 }}>
        <div style={{ position: 'relative' }}>
          <Search size={14} style={{ position: 'absolute', left: 10, top: 10, color: 'var(--text-light)' }} />
          <input className="form-input" style={{ paddingLeft: 30, width: 260, height: 34, fontSize: 12.5 }} placeholder="Search by name, email or city..." value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <span style={{ fontSize: 13, color: 'var(--text-subtle)' }}><strong>{filtered.length}</strong> customers</span>
      </div>

      <div className="grid-12">
        {filtered.map((c) => {
          const totalVal = (c.projects || []).reduce((s, p) => s + (p.budget || 0), 0);
          return (
            <div key={c.id} className="col-4 card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div className="user-avatar-sm" style={{ width: 40, height: 40, fontSize: 15 }}>{c.name[0]}</div>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 15 }}>{c.name}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-subtle)', display: 'flex', alignItems: 'center', gap: 4 }}>
                      <Mail size={11} /> {c.email}
                    </div>
                  </div>
                </div>
                <StatusBadge status={c.status || 'ACTIVE'} />
              </div>

              <div style={{ fontSize: 12.5, color: 'var(--text-muted)', display: 'flex', flexDirection: 'column', gap: 4 }}>
                {c.phone && <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}><Phone size={12} /> {c.phone}</div>}
                {c.city && <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}><MapPin size={12} /> {c.city}</div>}
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', background: 'var(--ivory)', padding: '10px 12px', borderRadius: 8, fontSize: 12.5 }}>
                <span>Projects: <strong>{c._count?.projects ?? 0}</strong></span>
                <span className="num">Value: <strong>{formatINR(totalVal)}</strong></span>
              </div>

              <button className="btn btn-primary btn-sm" onClick={() => openCustomer360(c.id)}>
                Open Customer 360 →
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
