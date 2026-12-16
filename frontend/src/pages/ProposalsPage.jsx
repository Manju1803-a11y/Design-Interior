import React, { useState, useEffect } from 'react';
import { FileText, Plus, Printer, Check, X, MessageSquare, Briefcase, Trash2 } from 'lucide-react';
import { PageHeader, StatusBadge, formatINR } from '../components/UI';

export default function ProposalsPage({ project, projects = [], proposals = [], estimates = [], user, api, onRefresh, notify, onNavigate }) {
  const [globalList, setGlobalList] = useState([]);
  const [selected, setSelected] = useState(proposals[0] || null);
  const [showBuilder, setShowBuilder] = useState(false);
  const [comment, setComment] = useState('');
  const [taxMode, setTaxMode] = useState('INTRA'); // INTRA (CGST+SGST) or INTER (IGST)
  const [draft, setDraft] = useState({
    projectId: project?.id || '',
    title: `${project?.name || 'Turnkey Interior'} — Formal Quotation`,
    description: 'Comprehensive interior design, modular carpentry, false ceiling, lighting & execution supervision.',
    scopeSummary: `${project?.areaSqft || 1120} sq.ft complete turnkey scope`,
    timelineWeeks: 8,
    discountPct: 0,
    validUntil: new Date(Date.now() + 21 * 86400000).toISOString().slice(0, 10),
    lineItems: [
      { itemName: 'Modular Kitchen Fabrication & Countertop', room: 'Kitchen', unit: 'sqft', qty: 160, rate: 2150 },
      { itemName: 'Master & Guest Sliding Wardrobes', room: 'Bedrooms', unit: 'sqft', qty: 210, rate: 1850 },
      { itemName: 'Gypsum False Ceiling, Lighting & Painting', room: 'All Rooms', unit: 'sqft', qty: 950, rate: 145 }
    ]
  });

  const isCustomer = user?.role === 'CUSTOMER';

  const loadAllQuotations = async () => {
    try {
      const list = await api('/api/quotations');
      setGlobalList(list);
      if (!selected && list.length) {
        setSelected(project ? (list.find((q) => q.projectId === project.id) || list[0]) : list[0]);
      }
    } catch {
      // Fallback to props
    }
  };

  useEffect(() => {
    loadAllQuotations();
  }, [project?.id]);

  const itemsList = project && proposals.length
    ? proposals.map((p) => globalList.find((g) => g.id === p.id) || p)
    : globalList;

  const activeProp = itemsList.find((q) => q.id === selected?.id) || itemsList[0] || null;
  const activeProject = activeProp?.project || project || projects[0] || null;

  const createQuotation = async (e) => {
    e.preventDefault();
    const targetProjectId = draft.projectId || project?.id || projects[0]?.id;
    if (!targetProjectId) return notify('Select a project for this quotation.', 'error');
    try {
      const created = await api('/api/quotations', {
        method: 'POST',
        body: JSON.stringify({
          ...draft,
          projectId: targetProjectId,
          cgstPct: taxMode === 'INTRA' ? 9 : 0,
          sgstPct: taxMode === 'INTRA' ? 9 : 0,
          igstPct: taxMode === 'INTER' ? 18 : 0,
          status: 'SENT'
        })
      });
      setSelected(created);
      setShowBuilder(false);
      notify(`Quotation ${created.quotationNumber || created.proposalNumber} published.`);
      await loadAllQuotations();
      if (onRefresh) onRefresh();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const updateStatus = async (proposalId, status) => {
    try {
      const upd = await api(`/api/quotations/${proposalId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status, customerComment: comment })
      });
      setSelected(upd);
      setComment('');
      const finalMsg = ['ACCEPTED', 'APPROVED'].includes(status) ? 'Execution milestones & GST invoices generated automatically.' : '';
      notify(`Quotation marked ${status.replace(/_/g, ' ')}. ${finalMsg}`);
      await loadAllQuotations();
      if (onRefresh) onRefresh();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const generateWorkOrder = async (proposalId) => {
    try {
      const wo = await api(`/api/work-orders/from-proposal/${proposalId}`, { method: 'POST', body: JSON.stringify({}) });
      notify(`Work Order ${wo.workOrderNumber} issued!`);
      await loadAllQuotations();
      if (onRefresh) onRefresh();
      if (onNavigate) onNavigate('Work Orders');
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const latestEst = estimates[0];
  const isImmutable = activeProp && ['APPROVED', 'ACCEPTED'].includes(activeProp.status);

  const builderSubtotal = draft.lineItems.reduce((s, it) => s + Number(it.qty || 0) * Number(it.rate || 0), 0);
  const builderDisc = Math.round(builderSubtotal * (Number(draft.discountPct || 0) / 100));
  const builderTax = Math.round((builderSubtotal - builderDisc) * 0.18);
  const builderTotal = builderSubtotal - builderDisc + builderTax;

  return (
    <div>
      <PageHeader
        title="Quotations & Turnkey Proposals"
        subtitle={project ? `Versioned commercial quotations for ${project.name}` : 'Manage line-item quotations, CGST/SGST tax splits, revisions & approvals'}
        actions={
          <>
            {activeProp && (
              <button className="btn btn-secondary btn-sm no-print" onClick={() => window.print()}>
                <Printer size={14} /> Download / Print PDF
              </button>
            )}
            {!isCustomer && (
              <button className="btn btn-primary btn-sm no-print" onClick={() => setShowBuilder(!showBuilder)}>
                <Plus size={14} /> {showBuilder ? 'Close Builder' : 'New Quotation'}
              </button>
            )}
          </>
        }
      />

      {showBuilder && !isCustomer && (
        <form onSubmit={createQuotation} className="card no-print" style={{ marginBottom: 24 }}>
          <h3 className="card-title" style={{ marginBottom: 14 }}>Create Branded GST Quotation</h3>
          <div className="grid-12">
            {!project && (
              <div className="col-4 form-group">
                <label className="form-label">Project</label>
                <select className="form-select" required value={draft.projectId} onChange={(e) => setDraft({ ...draft, projectId: e.target.value })}>
                  <option value="">Select Project...</option>
                  {projects.map((p) => <option key={p.id} value={p.id}>{p.projectNumber} — {p.name}</option>)}
                </select>
              </div>
            )}
            <div className={project ? 'col-6 form-group' : 'col-5 form-group'}>
              <label className="form-label">Quotation Title</label>
              <input className="form-input" required value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
            </div>
            <div className="col-3 form-group">
              <label className="form-label">Tax Regime (GST 18%)</label>
              <select className="form-select" value={taxMode} onChange={(e) => setTaxMode(e.target.value)}>
                <option value="INTRA">Intra-State (9% CGST + 9% SGST)</option>
                <option value="INTER">Inter-State (18% IGST)</option>
              </select>
            </div>
            <div className="col-3 form-group"><label className="form-label">Discount (%)</label><input type="number" min="0" max="40" className="form-input" value={draft.discountPct} onChange={(e) => setDraft({ ...draft, discountPct: Number(e.target.value) })} /></div>
            <div className="col-3 form-group"><label className="form-label">Timeline (Weeks)</label><input type="number" className="form-input" value={draft.timelineWeeks} onChange={(e) => setDraft({ ...draft, timelineWeeks: Number(e.target.value) })} /></div>
            <div className="col-3 form-group"><label className="form-label">Valid Until</label><input type="date" className="form-input" value={draft.validUntil} onChange={(e) => setDraft({ ...draft, validUntil: e.target.value })} /></div>
            <div className="col-3" style={{ display: 'flex', alignItems: 'center', fontWeight: 700, color: 'var(--bronze-dark)' }}>
              Grand Total: {formatINR(builderTotal)}
            </div>

            <div className="col-12" style={{ marginBottom: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <label className="form-label" style={{ margin: 0 }}>Quotation Line Items</label>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setDraft({ ...draft, lineItems: [...draft.lineItems, { itemName: 'Custom Interior Item', room: 'Living', unit: 'sqft', qty: 50, rate: 1200 }] })}
                >
                  + Add Line Item
                </button>
              </div>
              {draft.lineItems.map((it, idx) => (
                <div key={idx} style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 0.7fr 0.7fr 1fr auto', gap: 8, marginBottom: 6 }}>
                  <input className="form-input" value={it.itemName} onChange={(e) => {
                    const next = [...draft.lineItems]; next[idx].itemName = e.target.value; setDraft({ ...draft, lineItems: next });
                  }} />
                  <input className="form-input" value={it.room} onChange={(e) => {
                    const next = [...draft.lineItems]; next[idx].room = e.target.value; setDraft({ ...draft, lineItems: next });
                  }} />
                  <input className="form-input" value={it.unit} onChange={(e) => {
                    const next = [...draft.lineItems]; next[idx].unit = e.target.value; setDraft({ ...draft, lineItems: next });
                  }} />
                  <input type="number" className="form-input" value={it.qty} onChange={(e) => {
                    const next = [...draft.lineItems]; next[idx].qty = Number(e.target.value); setDraft({ ...draft, lineItems: next });
                  }} />
                  <input type="number" className="form-input" value={it.rate} onChange={(e) => {
                    const next = [...draft.lineItems]; next[idx].rate = Number(e.target.value); setDraft({ ...draft, lineItems: next });
                  }} />
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setDraft({ ...draft, lineItems: draft.lineItems.filter((_, i) => i !== idx) })}>
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>

            <div className="col-12 form-group">
              <label className="form-label">Executive Scope & Description</label>
              <textarea className="form-textarea" rows={2} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
            </div>
          </div>
          <button type="submit" className="btn btn-bronze">Publish Quotation to Client Portal</button>
        </form>
      )}

      <div className="grid-12">
        {/* Version Sidebar */}
        <div className="col-4 no-print" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {itemsList.map((p) => (
            <div
              key={p.id}
              className="card"
              style={{
                padding: 16,
                cursor: 'pointer',
                borderColor: activeProp?.id === p.id ? 'var(--bronze)' : 'var(--border)'
              }}
              onClick={() => setSelected(p)}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <span className="badge badge-neutral">v{p.version} · {p.quotationNumber || p.proposalNumber}</span>
                <StatusBadge status={p.status} />
              </div>
              <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--charcoal)', marginBottom: 4 }}>{p.title}</div>
              <div className="num" style={{ fontSize: 16, fontWeight: 800, color: 'var(--bronze-dark)' }}>{formatINR(p.amount)}</div>
              {p.validUntil && <div style={{ fontSize: 11.5, color: 'var(--text-subtle)', marginTop: 4 }}>Valid until {p.validUntil}</div>}
            </div>
          ))}
          {!itemsList.length && (
            <div className="card" style={{ textAlign: 'center', color: 'var(--text-subtle)' }}>
              No quotations published yet.
            </div>
          )}
        </div>

        {/* Branded Document Preview */}
        <div className="col-8">
          {activeProp ? (
            <div className="card" style={{ padding: 32 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '2px solid var(--charcoal)', paddingBottom: 20, marginBottom: 22 }}>
                <div>
                  <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.12em', color: 'var(--bronze)', textTransform: 'uppercase' }}>
                    DEZINE STREET · DESIGN. VISUALIZE. ESTIMATE. EXECUTE.
                  </div>
                  <h2 className="serif-title" style={{ fontSize: 28, marginTop: 4 }}>{activeProp.title}</h2>
                  <div style={{ fontSize: 12.5, color: 'var(--text-subtle)', marginTop: 4 }}>
                    Quotation: <strong>{activeProp.quotationNumber || activeProp.proposalNumber}</strong> · Version {activeProp.version}
                    {activeProp.validUntil ? ` · Valid Until ${activeProp.validUntil}` : ''}
                  </div>
                </div>
                <StatusBadge status={activeProp.status} />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, background: 'var(--ivory)', padding: 16, borderRadius: 12, marginBottom: 20, fontSize: 13 }}>
                <div><span style={{ color: 'var(--text-subtle)' }}>Prepared For:</span> <strong>{activeProject?.customer?.name || 'Valued Client'}</strong></div>
                <div><span style={{ color: 'var(--text-subtle)' }}>Property:</span> <strong>{activeProject?.name} ({activeProject?.location || 'India'})</strong></div>
                <div><span style={{ color: 'var(--text-subtle)' }}>Delivery Timeline:</span> <strong>{activeProp.timelineWeeks} Weeks</strong></div>
                <div><span style={{ color: 'var(--text-subtle)' }}>Tax Split:</span> <strong>{activeProp.igstPct > 0 ? `IGST ${activeProp.igstPct}%` : `CGST ${activeProp.cgstPct ?? 9}% + SGST ${activeProp.sgstPct ?? 9}%`}</strong></div>
              </div>

              <div style={{ marginBottom: 20 }}>
                <h4 style={{ fontSize: 13.5, fontWeight: 700, marginBottom: 6 }}>1. Scope & Specifications</h4>
                <p style={{ fontSize: 13.5, color: 'var(--text-muted)' }}>{activeProp.description}</p>
                {activeProp.scopeSummary && <p style={{ fontSize: 13, color: 'var(--text-subtle)', marginTop: 4 }}>{activeProp.scopeSummary}</p>}
              </div>

              {Array.isArray(activeProp.lineItems) && activeProp.lineItems.length > 0 && (
                <div style={{ marginBottom: 20 }}>
                  <h4 style={{ fontSize: 13.5, fontWeight: 700, marginBottom: 8 }}>2. Commercial Bill of Quantities</h4>
                  <div className="table-container">
                    <table className="data-table">
                      <thead><tr><th>Work Item</th><th>Room</th><th>Qty</th><th>Unit Rate</th><th>Amount</th></tr></thead>
                      <tbody>
                        {activeProp.lineItems.map((it, idx) => (
                          <tr key={idx}>
                            <td><strong>{it.itemName}</strong></td>
                            <td>{it.room}</td>
                            <td className="num">{it.qty} {it.unit}</td>
                            <td className="num">{formatINR(it.rate)}</td>
                            <td className="num"><strong>{formatINR(it.amount || it.qty * it.rate)}</strong></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {latestEst && !activeProp.lineItems?.length && (
                <div style={{ marginBottom: 20 }}>
                  <h4 style={{ fontSize: 13.5, fontWeight: 700, marginBottom: 8 }}>2. BOQ & Cost Breakup ({latestEst.packageType})</h4>
                  <div style={{ fontSize: 13, background: 'var(--light-grey)', padding: 14, borderRadius: 10, display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
                    <span>Materials: <strong className="num">{formatINR(latestEst.materialCost)}</strong></span>
                    <span>Labour: <strong className="num">{formatINR(latestEst.labourCost)}</strong></span>
                    <span>GST (18%): <strong className="num">{formatINR(latestEst.tax)}</strong></span>
                  </div>
                </div>
              )}

              <div style={{ marginBottom: 20, fontSize: 13, color: 'var(--text-muted)' }}>
                <div style={{ marginBottom: 6 }}><strong>Payment Schedule:</strong> {activeProp.paymentTerms}</div>
                <div style={{ marginBottom: 6 }}><strong>Warranty:</strong> {activeProp.warranty}</div>
                <div><strong>Exclusions:</strong> {activeProp.exclusions}</div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: 18, background: 'var(--charcoal)', color: '#FFF', borderRadius: 12, flexWrap: 'wrap', gap: 12 }}>
                <div>
                  <div style={{ fontSize: 11.5, color: 'var(--taupe)', textTransform: 'uppercase' }}>
                    Subtotal {formatINR(activeProp.subtotal || Math.round(activeProp.amount / 1.18))} · GST {formatINR(activeProp.gstAmount || Math.round(activeProp.amount - activeProp.amount / 1.18))}
                  </div>
                  <div className="num" style={{ fontSize: 26, fontWeight: 800 }}>{formatINR(activeProp.amount)}</div>
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  {activeProp.approvedAt && (
                    <span className="badge badge-success">Accepted {String(activeProp.approvedAt).slice(0, 10)}</span>
                  )}
                  {!isCustomer && isImmutable && (
                    <button className="btn btn-bronze btn-sm no-print" onClick={() => generateWorkOrder(activeProp.id)}>
                      <Briefcase size={14} /> Generate Work Order
                    </button>
                  )}
                </div>
              </div>

              {activeProp.customerComment && (
                <div style={{ marginTop: 14, padding: 12, background: 'var(--warning-bg)', borderRadius: 8, fontSize: 13 }}>
                  <strong>Client Remarks:</strong> {activeProp.customerComment}
                </div>
              )}

              {isCustomer && !isImmutable && (
                <div className="no-print" style={{ marginTop: 22, paddingTop: 18, borderTop: '1px solid var(--border)' }}>
                  <div className="form-group">
                    <label className="form-label">Revision Notes / Approval Remarks (Optional)</label>
                    <input className="form-input" placeholder="Request material swap or confirm execution scope..." value={comment} onChange={(e) => setComment(e.target.value)} />
                  </div>
                  <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                    <button className="btn btn-secondary" onClick={() => updateStatus(activeProp.id, 'REVISION_REQUESTED')}>
                      <MessageSquare size={14} /> Request Revision
                    </button>
                    <button className="btn btn-secondary" style={{ color: 'var(--danger)' }} onClick={() => updateStatus(activeProp.id, 'REJECTED')}>
                      <X size={14} /> Reject
                    </button>
                    <button className="btn btn-primary" onClick={() => updateStatus(activeProp.id, 'ACCEPTED')}>
                      <Check size={14} /> Accept Quotation & Start Execution
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="card" style={{ textAlign: 'center', padding: 48, color: 'var(--text-subtle)' }}>
              Select a quotation version to inspect full GST breakdown and deliverables.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
