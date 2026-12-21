import React, { useState, useEffect, useRef } from 'react';
import {
  UserPlus, Phone, Mail, MapPin, Calendar, ClipboardCheck, CheckCircle2,
  AlertTriangle, MessageSquare, ArrowRight, Plus, Clock, Building2, Filter,
  FileSpreadsheet, Upload, ChevronDown, Download, Link2, Share2, Trash2
} from 'lucide-react';
import { PageHeader, StatCard, StatusBadge, formatINR } from '../components/UI';
import MetaImportModal from '../components/MetaImportModal';
import SheetImportModal from '../components/SheetImportModal';

const CRM_STAGES = [
  'NEW',
  'CONTACTED',
  'SITE_VISIT_SCHEDULED',
  'SITE_VISIT_COMPLETED',
  'QUALIFIED',
  'QUOTATION_SENT',
  'NEGOTIATION',
  'WON',
  'CONVERTED',
  'LOST'
];

export function LeadsCrmPage({ api, notify, onRefresh }) {
  const [leads, setLeads] = useState([]);
  const [loadingLeads, setLoadingLeads] = useState(false);
  const [view, setView] = useState('kanban');
  const [search, setSearch] = useState('');
  const [filterPriority, setFilterPriority] = useState('ALL');
  const [showAdd, setShowAdd] = useState(false);
  const [showMetaModal, setShowMetaModal] = useState(false);
  const [showSheetModal, setShowSheetModal] = useState(false);
  const [sheetModalTab, setSheetModalTab] = useState('file');
  const [pickedFile, setPickedFile] = useState(null);
  const [sheetsMenuOpen, setSheetsMenuOpen] = useState(false);
  const [exportingSheet, setExportingSheet] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const laptopFileRef = useRef(null);
  const [dupLeadModal, setDupLeadModal] = useState(null);
  const [editLeadModal, setEditLeadModal] = useState(null);
  const [deleteLeadModal, setDeleteLeadModal] = useState(null);
  const [dragLeadId, setDragLeadId] = useState(null);
  const [activeLead, setActiveLead] = useState(null);
  const [activities, setActivities] = useState([]);
  const [actForm, setActForm] = useState({ activityType: 'CALL', subject: '', notes: '', scheduledAt: '', nextFollowUpDate: '', status: 'PENDING', outcome: '' });
  const [lostModal, setLostModal] = useState(null);
  const [lostForm, setLostForm] = useState({ lostReason: '', competitor: '' });
  const [form, setForm] = useState({
    name: '', email: '', phone: '', city: 'Bengaluru', propertyType: 'Apartment',
    propertyAddress: '', areaSqft: 1400, budget: 1500000, source: 'Website',
    campaign: '', priority: 'MEDIUM', score: 65, expectedTimeline: '90 Days',
    assignedTo: 'Rohan Malhotra', followUpDate: '', notes: '', allowDuplicate: false
  });

  const loadLeads = async () => {
    setLoadingLeads(true);
    try {
      const data = await api('/api/crm/leads');
      setLeads(data);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setLoadingLeads(false);
    }
  };

  const handleDirectLaptopPick = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setPickedFile({ fileName: file.name, fileBase64: String(reader.result || '') });
      setSheetModalTab('file');
      setShowSheetModal(true);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  useEffect(() => { loadLeads(); }, []);

  const downloadSheetFile = async (format = 'xlsx') => {
    if (exportingSheet) return;
    setExportingSheet(true);
    try {
      const token = localStorage.getItem('token');
      const base = import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://localhost:4000' : '');
      const qs = new URLSearchParams({
        format,
        ...(search.trim() ? { search: search.trim() } : {}),
        ...(filterPriority !== 'ALL' ? { priority: filterPriority } : {})
      });
      const res = await fetch(`${base}/api/crm/leads/export/excel?${qs.toString()}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || 'Export failed');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const stamp = new Date().toISOString().slice(0, 10);
      a.download = `DezineStreet_CRM_Leads_${stamp}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
      notify(`CRM leads exported as ${format.toUpperCase()} sheet.`);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setExportingSheet(false);
    }
  };

  const openLeadDrawer = async (lead) => {
    setActiveLead(lead);
    try {
      const acts = await api(`/api/crm/leads/${lead.id}/activities`);
      setActivities(acts);
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const resetForm = () => setForm({
    name: '', email: '', phone: '', city: 'Bengaluru', propertyType: 'Apartment',
    propertyAddress: '', areaSqft: 1400, budget: 1500000, source: 'Website',
    campaign: '', priority: 'MEDIUM', score: 65, expectedTimeline: '90 Days',
    assignedTo: 'Rohan Malhotra', followUpDate: '', notes: '', allowDuplicate: false
  });

  const createLead = async (e, forceDup = false) => {
    if (e) e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      const token = localStorage.getItem('token');
      const base = import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://localhost:4000' : '');
      const res = await fetch(`${base}/api/crm/leads`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          'x-idempotency-key': `${form.email.trim().toLowerCase()}-${Date.now()}`
        },
        body: JSON.stringify({ ...form, allowDuplicate: forceDup })
      });
      const json = await res.json();
      if (res.status === 409 && json.existingLead) {
        setDupLeadModal(json.existingLead);
        return;
      }
      if (!res.ok) throw new Error(json.message || 'Failed to save lead');
      setDupLeadModal(null);
      setShowAdd(false);
      resetForm();
      notify('CRM lead registered.');
      await loadLeads();
      if (onRefresh) onRefresh();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const saveEditLead = async (e) => {
    e.preventDefault();
    if (!editLeadModal || submitting) return;
    setSubmitting(true);
    try {
      await api(`/api/crm/leads/${editLeadModal.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editLeadModal.name,
          email: editLeadModal.email,
          phone: editLeadModal.phone,
          city: editLeadModal.city,
          propertyType: editLeadModal.propertyType,
          propertyAddress: editLeadModal.propertyAddress || '',
          areaSqft: Number(editLeadModal.areaSqft || 0),
          budget: Number(editLeadModal.budget || 0),
          priority: editLeadModal.priority,
          score: Number(editLeadModal.score || 0),
          expectedTimeline: editLeadModal.expectedTimeline || '',
          assignedTo: editLeadModal.assignedTo,
          followUpDate: editLeadModal.followUpDate || '',
          notes: editLeadModal.notes || ''
        })
      });
      setEditLeadModal(null);
      notify('Lead details updated across Kanban & Table views.');
      await loadLeads();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const deleteLead = async () => {
    if (!deleteLeadModal || submitting) return;
    setSubmitting(true);
    try {
      await api(`/api/crm/leads/${deleteLeadModal.id}`, { method: 'DELETE' });
      setDeleteLeadModal(null);
      if (activeLead?.id === deleteLeadModal.id) setActiveLead(null);
      notify('Lead deleted successfully.');
      await loadLeads();
      if (onRefresh) onRefresh();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const updateStage = async (lead, nextStage) => {
    if (nextStage === 'LOST') {
      setLostModal(lead);
      return;
    }
    try {
      await api(`/api/crm/leads/${lead.id}`, { method: 'PATCH', body: JSON.stringify({ stage: nextStage }) });
      notify(`Moved ${lead.name} -> ${nextStage.replace(/_/g, ' ')}`);
      loadLeads();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const submitLostReason = async (e) => {
    e.preventDefault();
    if (!lostModal) return;
    try {
      await api(`/api/crm/leads/${lostModal.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ stage: 'LOST', ...lostForm })
      });
      setLostModal(null);
      setLostForm({ lostReason: '', competitor: '' });
      notify('Lead marked LOST with competitive reason logged.');
      loadLeads();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const convertLead = async (leadId) => {
    if (submitting) return;
    setSubmitting(true);
    try {
      const res = await api(`/api/leads/${leadId}/convert`, { method: 'POST' });
      notify(`Lead converted to Customer & Project (${res.project.projectNumber})!`);
      await loadLeads();
      if (onRefresh) onRefresh();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const logActivity = async (e) => {
    e.preventDefault();
    if (!activeLead || submitting) return;
    setSubmitting(true);
    try {
      await api(`/api/crm/leads/${activeLead.id}/activities`, { method: 'POST', body: JSON.stringify(actForm) });
      setActForm({ activityType: 'CALL', subject: '', notes: '', scheduledAt: '', nextFollowUpDate: '', status: 'PENDING', outcome: '' });
      notify('Follow-up activity saved to database.');
      await openLeadDrawer(activeLead);
      await loadLeads();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const toggleActivityStatus = async (act) => {
    const nextStatus = act.status === 'COMPLETED' ? 'PENDING' : 'COMPLETED';
    try {
      await api(`/api/crm/activities/${act.id}`, { method: 'PATCH', body: JSON.stringify({ status: nextStatus }) });
      notify(`Activity marked ${nextStatus}.`);
      if (activeLead) await openLeadDrawer(activeLead);
      await loadLeads();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const filtered = leads.filter((l) => {
    const q = search.trim().toLowerCase();
    const qDigits = q.replace(/\D/g, '');
    const matchesSearch =
      !q ||
      l.name.toLowerCase().includes(q) ||
      l.email.toLowerCase().includes(q) ||
      (l.city || '').toLowerCase().includes(q) ||
      (l.stage || '').toLowerCase().includes(q) ||
      (l.propertyType || '').toLowerCase().includes(q) ||
      (l.phone || '').toLowerCase().includes(q) ||
      (qDigits.length >= 3 && (l.phone || '').replace(/\D/g, '').includes(qDigits));
    const matchesPri = filterPriority === 'ALL' || l.priority === filterPriority;
    return matchesSearch && matchesPri;
  });

  const wonOrConverted = leads.filter((l) => ['WON', 'CONVERTED'].includes(l.stage)).length;
  const activePipelineVal = leads.filter((l) => l.stage !== 'LOST').reduce((s, l) => s + (l.budget || 0), 0);

  return (
    <div>
      <PageHeader
        title="CRM & Lead Pipeline"
        subtitle="Full-lifecycle lead capture, duplicate protection, follow-up logs, site visits & customer conversion."
        actions={
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <input
              ref={laptopFileRef}
              type="file"
              accept=".xlsx,.xls,.csv,.tsv,.txt,.json,*"
              style={{ display: 'none' }}
              onChange={handleDirectLaptopPick}
            />
            <button className={`btn btn-sm ${view === 'kanban' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setView('kanban')}>Kanban Pipeline</button>
            <button className={`btn btn-sm ${view === 'table' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setView('table')}>Table View</button>
            <div style={{ position: 'relative' }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setSheetsMenuOpen((o) => !o)}
              >
                <Upload size={14} /> Import <ChevronDown size={13} />
              </button>
              {sheetsMenuOpen && (
                <div
                  style={{
                    position: 'absolute',
                    top: 'calc(100% + 6px)',
                    right: 0,
                    minWidth: 270,
                    background: '#FFFFFF',
                    border: '1px solid #DFD9CE',
                    borderRadius: 10,
                    boxShadow: '0 12px 28px rgba(18,18,16,0.16)',
                    padding: 6,
                    zIndex: 900,
                    display: 'grid',
                    gap: 4
                  }}
                >
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ justifyContent: 'flex-start', width: '100%' }}
                    onClick={() => { setSheetsMenuOpen(false); laptopFileRef.current?.click(); }}
                  >
                    <Upload size={14} /> Import Any File from Laptop
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ justifyContent: 'flex-start', width: '100%' }}
                    onClick={() => { setSheetsMenuOpen(false); laptopFileRef.current?.click(); }}
                  >
                    <FileSpreadsheet size={14} /> Upload Excel Sheet (.xlsx / .xls)
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ justifyContent: 'flex-start', width: '100%' }}
                    onClick={() => { setSheetsMenuOpen(false); setPickedFile(null); setSheetModalTab('google'); setShowSheetModal(true); }}
                  >
                    <Link2 size={14} /> Import from Google Sheets (Link)
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ justifyContent: 'flex-start', width: '100%' }}
                    onClick={() => { setSheetsMenuOpen(false); setShowMetaModal(true); }}
                  >
                    <Share2 size={14} /> Import from Meta Lead Ads
                  </button>
                  <div style={{ borderTop: '1px solid #EAE4D9', margin: '2px 0' }} />
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ justifyContent: 'flex-start', width: '100%' }}
                    disabled={exportingSheet}
                    onClick={() => { setSheetsMenuOpen(false); downloadSheetFile('xlsx'); }}
                  >
                    <Download size={14} /> {exportingSheet ? 'Exporting...' : 'Export to Excel (.xlsx)'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ justifyContent: 'flex-start', width: '100%' }}
                    disabled={exportingSheet}
                    onClick={() => { setSheetsMenuOpen(false); downloadSheetFile('csv'); }}
                  >
                    <FileSpreadsheet size={14} /> Export to Google Sheets (.csv)
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ justifyContent: 'flex-start', width: '100%' }}
                    onClick={() => { setSheetsMenuOpen(false); setPickedFile(null); setSheetModalTab('export'); setShowSheetModal(true); }}
                  >
                    <Download size={14} /> Export Options & Templates
                  </button>
                </div>
              )}
            </div>
            <button className="btn btn-bronze btn-sm" onClick={() => setShowAdd(!showAdd)}><UserPlus size={14} /> Add Lead</button>
          </div>
        }
      />

      <div className="stats-grid">
        <StatCard label="Total Leads" value={leads.length} meta={`${wonOrConverted} Won / Converted`} icon={UserPlus} accent="bronze" />
        <StatCard label="Active Pipeline Value" value={formatINR(activePipelineVal)} meta="Excludes lost opportunities" icon={CheckCircle2} accent="sage" />
        <StatCard label="Conversion Rate" value={`${leads.length ? Math.round((wonOrConverted / leads.length) * 100) : 0}%`} meta="Lead to Customer" icon={ArrowRight} />
        <StatCard label="Site Visits Booked" value={leads.filter((l) => l.stage.includes('SITE_VISIT')).length} meta="Ready for measurement" icon={Calendar} />
      </div>

      {showAdd && (
        <form onSubmit={createLead} className="card" style={{ marginBottom: 20 }}>
          <h3 className="card-title" style={{ marginBottom: 14 }}>Register New CRM Lead</h3>
          <div className="grid-12">
            <div className="col-4 form-group"><label className="form-label">Client Name</label><input className="form-input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            <div className="col-4 form-group"><label className="form-label">Email</label><input type="email" className="form-input" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
            <div className="col-4 form-group"><label className="form-label">Phone</label><input className="form-input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
            <div className="col-3 form-group"><label className="form-label">City</label><input className="form-input" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} /></div>
            <div className="col-3 form-group">
              <label className="form-label">Property Type</label>
              <select className="form-select" value={form.propertyType} onChange={(e) => setForm({ ...form, propertyType: e.target.value })}>
                <option>Apartment</option><option>Villa</option><option>Penthouse</option><option>Commercial</option>
              </select>
            </div>
            <div className="col-3 form-group"><label className="form-label">Area (Sqft)</label><input type="number" className="form-input" value={form.areaSqft} onChange={(e) => setForm({ ...form, areaSqft: Number(e.target.value) })} /></div>
            <div className="col-3 form-group"><label className="form-label">Target Budget (₹)</label><input type="number" className="form-input" value={form.budget} onChange={(e) => setForm({ ...form, budget: Number(e.target.value) })} /></div>
            <div className="col-3 form-group">
              <label className="form-label">Lead Source</label>
              <select className="form-select" value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })}>
                <option>Website</option><option>Instagram</option><option>Google Ads</option><option>Referral</option><option>Architect Partner</option><option>Walk-In Studio</option>
              </select>
            </div>
            <div className="col-3 form-group">
              <label className="form-label">Priority</label>
              <select className="form-select" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
                <option value="LOW">LOW</option><option value="MEDIUM">MEDIUM</option><option value="HIGH">HIGH</option><option value="URGENT">URGENT</option>
              </select>
            </div>
            <div className="col-3 form-group"><label className="form-label">Assigned Executive</label><input className="form-input" value={form.assignedTo} onChange={(e) => setForm({ ...form, assignedTo: e.target.value })} /></div>
            <div className="col-3 form-group"><label className="form-label">Next Follow-Up</label><input type="date" className="form-input" value={form.followUpDate} onChange={(e) => setForm({ ...form, followUpDate: e.target.value })} /></div>
            <div className="col-12 form-group"><label className="form-label">Property Address & Notes</label><input className="form-input" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Requirement summary, preferred handover month..." /></div>
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button type="submit" className="btn btn-primary" disabled={submitting}>{submitting ? 'Saving...' : 'Save Lead'}</button>
            <button type="button" className="btn btn-secondary" onClick={() => setShowAdd(false)}>Cancel</button>
          </div>
        </form>
      )}

      <div style={{ display: 'flex', gap: 10, marginBottom: 16, flexWrap: 'wrap', alignItems: 'center' }}>
        <input className="form-input" style={{ maxWidth: 340 }} placeholder="Search name, phone, email, city, stage..." value={search} onChange={(e) => setSearch(e.target.value)} />
        {search && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSearch('')}>Clear Search</button>
        )}
        <select className="form-select" style={{ maxWidth: 180 }} value={filterPriority} onChange={(e) => setFilterPriority(e.target.value)}>
          <option value="ALL">All Priorities</option>
          <option value="URGENT">URGENT</option><option value="HIGH">HIGH</option><option value="MEDIUM">MEDIUM</option><option value="LOW">LOW</option>
        </select>
        {loadingLeads && <span style={{ fontSize: 12, color: 'var(--text-subtle)' }}>Syncing...</span>}
      </div>

      {!loadingLeads && filtered.length === 0 && (
        <div className="card" style={{ padding: 28, textAlign: 'center', marginBottom: 16 }}>
          <strong>No matching leads found</strong>
          <p style={{ fontSize: 13, color: 'var(--text-subtle)', marginTop: 4 }}>Try clearing your search or priority filter.</p>
        </div>
      )}

      {view === 'kanban' ? (
        <div style={{ display: 'flex', gap: 14, overflowX: 'auto', paddingBottom: 12 }}>
          {CRM_STAGES.map((stage) => {
            const stageLeads = filtered.filter((l) => l.stage === stage);
            return (
              <div
                key={stage}
                className="card"
                style={{ minWidth: 270, maxWidth: 270, padding: 14, background: 'var(--ivory)', flexShrink: 0 }}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  const dragged = leads.find((x) => x.id === dragLeadId);
                  setDragLeadId(null);
                  if (dragged && dragged.stage !== stage) updateStage(dragged, stage);
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, paddingBottom: 8, borderBottom: '1px solid var(--border)' }}>
                  <span style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.05em', color: 'var(--charcoal)' }}>{stage.replace(/_/g, ' ')}</span>
                  <span className="badge badge-neutral">{stageLeads.length}</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {stageLeads.map((l) => (
                    <div
                      key={l.id}
                      draggable={l.stage !== 'CONVERTED'}
                      onDragStart={() => setDragLeadId(l.id)}
                      style={{ background: 'var(--white)', padding: 12, borderRadius: 10, border: '1px solid var(--border)', cursor: l.stage !== 'CONVERTED' ? 'grab' : 'default' }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6, marginBottom: 4 }}>
                        <strong style={{ fontSize: 13.5, cursor: 'pointer', color: 'var(--charcoal)' }} onClick={() => openLeadDrawer(l)}>{l.name}</strong>
                        <span className={`badge ${l.priority === 'HIGH' || l.priority === 'URGENT' ? 'badge-warning' : 'badge-neutral'}`}>{l.priority}</span>
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-subtle)', marginBottom: 4 }}>
                        {l.propertyType} · {l.areaSqft} sqft · {l.city}
                      </div>
                      <div className="num" style={{ fontSize: 13, fontWeight: 700, color: 'var(--bronze-dark)', marginBottom: 8 }}>
                        {formatINR(l.budget)} · Score {l.score}/100
                      </div>
                      {l.isDuplicate && (
                        <div style={{ fontSize: 11, color: 'var(--danger)', display: 'flex', alignItems: 'center', gap: 4, marginBottom: 6 }}>
                          <AlertTriangle size={12} /> Duplicate email/phone flag
                        </div>
                      )}
                      {l.followUpDate && (
                        <div style={{ fontSize: 11, color: 'var(--text-subtle)', marginBottom: 6 }}>
                          Follow-up: {l.followUpDate}
                        </div>
                      )}
                      <select
                        className="form-select"
                        style={{ padding: '4px 8px', fontSize: 11.5, marginBottom: 8 }}
                        value={l.stage}
                        onChange={(e) => updateStage(l, e.target.value)}
                      >
                        {CRM_STAGES.map((st) => <option key={st} value={st}>{st.replace(/_/g, ' ')}</option>)}
                      </select>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button className="btn btn-secondary btn-sm" style={{ flex: 1, fontSize: 11 }} onClick={() => openLeadDrawer(l)}>
                          <MessageSquare size={12} /> Activity ({l.activities?.length || 0})
                        </button>
                        {l.stage !== 'CONVERTED' && (
                          <button
                            className="btn-icon"
                            style={{ width: 28, height: 28, color: 'var(--danger)' }}
                            title={`Delete ${l.name}`}
                            onClick={() => setDeleteLeadModal(l)}
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                        {!['CONVERTED', 'LOST'].includes(l.stage) && (
                          <button className="btn btn-bronze btn-sm" style={{ fontSize: 11 }} onClick={() => convertLead(l.id)}>Convert</button>
                        )}
                      </div>
                    </div>
                  ))}
                  {!stageLeads.length && <div style={{ fontSize: 12, color: 'var(--text-subtle)', textAlign: 'center', padding: 14 }}>Empty stage</div>}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="table-container">
          <table className="data-table">
            <thead>
              <tr><th>Lead</th><th>Property</th><th>Source & Owner</th><th>Budget</th><th>Priority</th><th>Stage</th><th>Follow-Up</th><th>Actions</th></tr>
            </thead>
            <tbody>
              {filtered.map((l) => (
                <tr key={l.id}>
                  <td>
                    <strong style={{ cursor: 'pointer' }} onClick={() => openLeadDrawer(l)}>{l.name}</strong>
                    <div style={{ fontSize: 11.5, color: 'var(--text-subtle)' }}>{l.email} · {l.phone}</div>
                  </td>
                  <td>{l.propertyType} ({l.areaSqft} sqft)<div style={{ fontSize: 11.5, color: 'var(--text-subtle)' }}>{l.city}</div></td>
                  <td>{l.source}<div style={{ fontSize: 11.5, color: 'var(--text-subtle)' }}>{l.assignedTo}</div></td>
                  <td className="num"><strong>{formatINR(l.budget)}</strong></td>
                  <td><StatusBadge status={l.priority} /></td>
                  <td><StatusBadge status={l.stage} /></td>
                  <td>{l.followUpDate || '—'}</td>
                  <td>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <button className="btn btn-secondary btn-sm" onClick={() => setEditLeadModal({ ...l })}>Edit</button>
                      <button className="btn btn-secondary btn-sm" onClick={() => openLeadDrawer(l)}>Activities ({l.activities?.length || 0})</button>
                      {l.stage !== 'CONVERTED' && (
                        <button
                          className="btn btn-secondary btn-sm"
                          style={{ color: 'var(--danger)' }}
                          onClick={() => setDeleteLeadModal(l)}
                        >
                          Delete
                        </button>
                      )}
                      {!['CONVERTED', 'LOST'].includes(l.stage) && (
                        <button className="btn btn-primary btn-sm" disabled={submitting} onClick={() => convertLead(l.id)}>Convert</button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Activity Drawer Modal */}
      {activeLead && (
        <div className="modal-backdrop" onClick={() => setActiveLead(null)}>
          <div className="modal" style={{ maxWidth: 680 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <div>
                <h3 className="card-title">{activeLead.name} — Follow-Up & Activity Log</h3>
                <div style={{ fontSize: 12.5, color: 'var(--text-subtle)' }}>{activeLead.email} · {activeLead.phone} · Stage: {activeLead.stage}</div>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button className="btn btn-secondary btn-sm" onClick={() => setEditLeadModal({ ...activeLead })}>Edit</button>
                {activeLead.stage !== 'CONVERTED' && (
                  <button className="btn btn-secondary btn-sm" style={{ color: 'var(--danger)' }} onClick={() => setDeleteLeadModal(activeLead)}>Delete</button>
                )}
                <button className="btn btn-secondary btn-sm" onClick={() => setActiveLead(null)}>Close</button>
              </div>
            </div>

            <form onSubmit={logActivity} style={{ background: 'var(--ivory)', padding: 14, borderRadius: 10, marginBottom: 16 }}>
              <div className="grid-12">
                <div className="col-4 form-group">
                  <label className="form-label">Activity Type</label>
                  <select className="form-select" value={actForm.activityType} onChange={(e) => setActForm({ ...actForm, activityType: e.target.value })}>
                    <option value="CALL">Phone Call</option><option value="WHATSAPP">WhatsApp</option>
                    <option value="EMAIL">Email</option><option value="MEETING">Studio Meeting</option><option value="FOLLOW_UP">Follow-Up</option><option value="NOTE">Internal Note</option>
                  </select>
                </div>
                <div className="col-8 form-group">
                  <label className="form-label">Subject</label>
                  <input className="form-input" required placeholder="e.g. Discussed kitchen budget & floor plan..." value={actForm.subject} onChange={(e) => setActForm({ ...actForm, subject: e.target.value })} />
                </div>
                <div className="col-6 form-group">
                  <label className="form-label">Outcome</label>
                  <input className="form-input" placeholder="e.g. Interested, requested 3D quote" value={actForm.outcome} onChange={(e) => setActForm({ ...actForm, outcome: e.target.value })} />
                </div>
                <div className="col-6 form-group">
                  <label className="form-label">Next Follow-Up Date</label>
                  <input type="date" className="form-input" value={actForm.nextFollowUpDate} onChange={(e) => setActForm({ ...actForm, nextFollowUpDate: e.target.value })} />
                </div>
                <div className="col-12 form-group">
                  <label className="form-label">Notes</label>
                  <textarea className="form-textarea" rows={2} value={actForm.notes} onChange={(e) => setActForm({ ...actForm, notes: e.target.value })} />
                </div>
              </div>
              <button type="submit" className="btn btn-primary btn-sm"><Plus size={14} /> Log Activity</button>
            </form>

            <div style={{ maxHeight: 280, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
              {activities.map((a) => (
                <div key={a.id} style={{ padding: 12, border: '1px solid var(--border)', borderRadius: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4, gap: 6 }}>
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                      <span className="badge badge-bronze">{a.activityType}</span>
                      <StatusBadge status={a.status || 'PENDING'} />
                    </div>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                      <span style={{ fontSize: 11.5, color: 'var(--text-subtle)' }}>{String(a.createdAt).slice(0, 10)} · {a.user?.name || 'Team'}</span>
                      <button type="button" className="btn btn-secondary btn-sm" style={{ padding: '2px 8px', fontSize: 11 }} onClick={() => toggleActivityStatus(a)}>
                        {a.status === 'COMPLETED' ? 'Reopen' : 'Mark Done'}
                      </button>
                    </div>
                  </div>
                  <div style={{ fontWeight: 700, fontSize: 13.5 }}>{a.subject}</div>
                  {a.notes && <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 4 }}>{a.notes}</div>}
                  {a.outcome && <div style={{ fontSize: 12, color: 'var(--success)', marginTop: 4 }}>Outcome: {a.outcome}</div>}
                </div>
              ))}
              {!activities.length && <p style={{ fontSize: 13, color: 'var(--text-subtle)' }}>No follow-up calls or notes recorded yet.</p>}
            </div>
          </div>
        </div>
      )}

      {/* Duplicate Lead Warning Modal */}
      {showSheetModal && (
        <SheetImportModal
          api={api}
          notify={notify}
          initialTab={sheetModalTab}
          initialFile={pickedFile}
          onClose={() => { setShowSheetModal(false); setPickedFile(null); }}
          onDownloadExcel={() => downloadSheetFile('xlsx')}
          onDownloadCsv={() => downloadSheetFile('csv')}
          onOpenMeta={() => setShowMetaModal(true)}
          onImported={async () => {
            await loadLeads();
            if (onRefresh) onRefresh();
          }}
        />
      )}

      {showMetaModal && (
        <MetaImportModal
          api={api}
          notify={notify}
          onClose={() => setShowMetaModal(false)}
          onImported={async () => {
            await loadLeads();
            if (onRefresh) onRefresh();
          }}
        />
      )}

      {dupLeadModal && (
        <div className="modal-backdrop" onClick={() => setDupLeadModal(null)}>
          <div className="modal" style={{ maxWidth: 500 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--warning)', marginBottom: 10 }}>
              <AlertTriangle size={20} />
              <h3 className="card-title">Potential Duplicate Lead Found</h3>
            </div>
            <p style={{ fontSize: 13.5, color: 'var(--text-muted)', marginBottom: 12 }}>
              An existing lead already matches this email or phone number:
            </p>
            <div style={{ padding: 14, background: 'var(--ivory)', borderRadius: 10, border: '1px solid var(--border)', marginBottom: 16, fontSize: 13 }}>
              <div><strong>{dupLeadModal.name}</strong> · <StatusBadge status={dupLeadModal.stage} /></div>
              <div style={{ color: 'var(--text-subtle)', marginTop: 4 }}>{dupLeadModal.email} · {dupLeadModal.phone || 'No phone'}</div>
              <div style={{ marginTop: 4 }}>{dupLeadModal.propertyType} · {dupLeadModal.city} · {formatINR(dupLeadModal.budget || 0)}</div>
            </div>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  const found = leads.find((l) => l.id === dupLeadModal.id) || dupLeadModal;
                  setDupLeadModal(null);
                  setShowAdd(false);
                  openLeadDrawer(found);
                }}
              >
                Open Existing Lead
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={submitting}
                onClick={() => createLead(null, true)}
              >
                Create Separate Project Enquiry
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Lead Modal */}
      {editLeadModal && (
        <div className="modal-backdrop" onClick={() => setEditLeadModal(null)}>
          <form onSubmit={saveEditLead} className="modal" style={{ maxWidth: 560 }} onClick={(e) => e.stopPropagation()}>
            <h3 className="card-title" style={{ marginBottom: 12 }}>Edit Lead — {editLeadModal.name}</h3>
            <div className="grid-12">
              <div className="col-6 form-group"><label className="form-label">Name</label><input className="form-input" required value={editLeadModal.name} onChange={(e) => setEditLeadModal({ ...editLeadModal, name: e.target.value })} /></div>
              <div className="col-6 form-group"><label className="form-label">Phone</label><input className="form-input" value={editLeadModal.phone || ''} onChange={(e) => setEditLeadModal({ ...editLeadModal, phone: e.target.value })} /></div>
              <div className="col-6 form-group"><label className="form-label">Email</label><input type="email" className="form-input" required value={editLeadModal.email || ''} onChange={(e) => setEditLeadModal({ ...editLeadModal, email: e.target.value })} /></div>
              <div className="col-6 form-group"><label className="form-label">Property Type</label><input className="form-input" value={editLeadModal.propertyType || ''} onChange={(e) => setEditLeadModal({ ...editLeadModal, propertyType: e.target.value })} /></div>
              <div className="col-8 form-group"><label className="form-label">Property Address</label><input className="form-input" value={editLeadModal.propertyAddress || ''} onChange={(e) => setEditLeadModal({ ...editLeadModal, propertyAddress: e.target.value })} /></div>
              <div className="col-4 form-group"><label className="form-label">Area (sqft)</label><input type="number" min="0" className="form-input" value={editLeadModal.areaSqft || 0} onChange={(e) => setEditLeadModal({ ...editLeadModal, areaSqft: Number(e.target.value) })} /></div>
              <div className="col-4 form-group"><label className="form-label">City</label><input className="form-input" value={editLeadModal.city || ''} onChange={(e) => setEditLeadModal({ ...editLeadModal, city: e.target.value })} /></div>
              <div className="col-4 form-group"><label className="form-label">Budget (₹)</label><input type="number" className="form-input" value={editLeadModal.budget || 0} onChange={(e) => setEditLeadModal({ ...editLeadModal, budget: Number(e.target.value) })} /></div>
              <div className="col-4 form-group">
                <label className="form-label">Priority</label>
                <select className="form-select" value={editLeadModal.priority} onChange={(e) => setEditLeadModal({ ...editLeadModal, priority: e.target.value })}>
                  <option value="LOW">LOW</option><option value="MEDIUM">MEDIUM</option><option value="HIGH">HIGH</option><option value="URGENT">URGENT</option>
                </select>
              </div>
              <div className="col-6 form-group"><label className="form-label">Assigned Executive</label><input className="form-input" value={editLeadModal.assignedTo || ''} onChange={(e) => setEditLeadModal({ ...editLeadModal, assignedTo: e.target.value })} /></div>
              <div className="col-6 form-group"><label className="form-label">Follow-Up Date</label><input type="date" className="form-input" value={editLeadModal.followUpDate || ''} onChange={(e) => setEditLeadModal({ ...editLeadModal, followUpDate: e.target.value })} /></div>
              <div className="col-12 form-group"><label className="form-label">Notes</label><textarea className="form-textarea" rows={2} value={editLeadModal.notes || ''} onChange={(e) => setEditLeadModal({ ...editLeadModal, notes: e.target.value })} /></div>
            </div>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setEditLeadModal(null)}>Cancel</button>
              <button type="submit" className="btn btn-primary" disabled={submitting}>{submitting ? 'Saving...' : 'Save Changes'}</button>
            </div>
          </form>
        </div>
      )}

      {deleteLeadModal && (
        <div className="modal-backdrop" onClick={() => !submitting && setDeleteLeadModal(null)}>
          <div className="modal" style={{ maxWidth: 480 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
              <Trash2 size={24} color="var(--danger)" />
              <div>
                <h3 className="card-title">Delete lead?</h3>
                <p style={{ color: 'var(--text-subtle)', marginTop: 8 }}>
                  Delete <strong>{deleteLeadModal.name}</strong> and its CRM activity history. This cannot be undone.
                </p>
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 20 }}>
              <button className="btn btn-secondary" disabled={submitting} onClick={() => setDeleteLeadModal(null)}>Cancel</button>
              <button className="btn btn-secondary" style={{ color: 'var(--danger)', borderColor: 'var(--danger)' }} disabled={submitting} onClick={deleteLead}>
                {submitting ? 'Deleting...' : 'Delete Lead'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Lost Reason Modal */}
      {lostModal && (
        <div className="modal-backdrop" onClick={() => setLostModal(null)}>
          <form onSubmit={submitLostReason} className="modal" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
            <h3 className="card-title" style={{ marginBottom: 12 }}>Mark Lead Lost — {lostModal.name}</h3>
            <div className="form-group">
              <label className="form-label">Lost Reason</label>
              <input className="form-input" required placeholder="e.g. Budget gap, postponed possession, chose competitor" value={lostForm.lostReason} onChange={(e) => setLostForm({ ...lostForm, lostReason: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Competitor (Optional)</label>
              <input className="form-input" value={lostForm.competitor} onChange={(e) => setLostForm({ ...lostForm, competitor: e.target.value })} />
            </div>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setLostModal(null)}>Cancel</button>
              <button type="submit" className="btn btn-primary">Confirm Lost</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export function FollowUpsPage({ api, notify }) {
  const [data, setData] = useState({ upcomingLeads: [], recentActivities: [] });
  const [quickAct, setQuickAct] = useState({ leadId: '', activityType: 'CALL', subject: '', outcome: '', nextFollowUpDate: '' });
  const [editLead, setEditLead] = useState(null);
  const [savingLead, setSavingLead] = useState(false);

  const load = async () => {
    try {
      setData(await api('/api/crm/follow-ups'));
    } catch (err) {
      notify(err.message, 'error');
    }
  };
  useEffect(() => { load(); }, []);

  const submitQuick = async (e) => {
    e.preventDefault();
    if (!quickAct.leadId) return;
    try {
      await api(`/api/crm/leads/${quickAct.leadId}/activities`, { method: 'POST', body: JSON.stringify(quickAct) });
      setQuickAct({ leadId: '', activityType: 'CALL', subject: '', outcome: '', nextFollowUpDate: '' });
      notify('Follow-up recorded.');
      load();
    } catch (err) { notify(err.message, 'error'); }
  };

  const saveLead = async (e) => {
    e.preventDefault();
    if (!editLead || savingLead) return;
    setSavingLead(true);
    try {
      await api(`/api/crm/leads/${editLead.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editLead.name,
          ...(editLead.email ? { email: editLead.email } : {}),
          phone: editLead.phone || '',
          city: editLead.city || '',
          propertyType: editLead.propertyType || '',
          propertyAddress: editLead.propertyAddress || '',
          areaSqft: Number(editLead.areaSqft || 0),
          budget: Number(editLead.budget || 0),
          priority: editLead.priority,
          stage: editLead.stage,
          assignedTo: editLead.assignedTo || '',
          followUpDate: editLead.followUpDate || '',
          notes: editLead.notes || ''
        })
      });
      setEditLead(null);
      notify('Lead details updated.');
      await load();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSavingLead(false);
    }
  };

  return (
    <div>
      <PageHeader title="Sales Follow-Ups & Call Queue" subtitle="Track scheduled client callbacks, WhatsApp touchpoints, and consultation outcomes." />

      <form onSubmit={submitQuick} className="card" style={{ marginBottom: 20 }}>
        <h3 className="card-title" style={{ marginBottom: 12 }}>Log Quick Follow-Up</h3>
        <div className="grid-12">
          <div className="col-3 form-group">
            <label className="form-label">Lead</label>
            <select className="form-select" required value={quickAct.leadId} onChange={(e) => setQuickAct({ ...quickAct, leadId: e.target.value })}>
              <option value="">Select Lead...</option>
              {data.upcomingLeads.map((l) => <option key={l.id} value={l.id}>{l.name} ({l.stage})</option>)}
            </select>
          </div>
          <div className="col-2 form-group">
            <label className="form-label">Channel</label>
            <select className="form-select" value={quickAct.activityType} onChange={(e) => setQuickAct({ ...quickAct, activityType: e.target.value })}>
              <option value="CALL">Call</option><option value="WHATSAPP">WhatsApp</option><option value="EMAIL">Email</option><option value="MEETING">Meeting</option>
            </select>
          </div>
          <div className="col-3 form-group"><label className="form-label">Summary</label><input className="form-input" required value={quickAct.subject} onChange={(e) => setQuickAct({ ...quickAct, subject: e.target.value })} placeholder="Spoke regarding site visit..." /></div>
          <div className="col-2 form-group"><label className="form-label">Next Callback</label><input type="date" className="form-input" value={quickAct.nextFollowUpDate} onChange={(e) => setQuickAct({ ...quickAct, nextFollowUpDate: e.target.value })} /></div>
          <div className="col-2" style={{ display: 'flex', alignItems: 'flex-end', paddingBottom: 14 }}>
            <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>Log Call</button>
          </div>
        </div>
      </form>

      <div className="grid-12">
        <div className="col-7 card">
          <h3 className="card-title" style={{ marginBottom: 12 }}>Active Lead Callback Queue ({data.upcomingLeads.length})</h3>
          <div className="table-container">
            <table className="data-table">
              <thead><tr><th>Lead</th><th>Phone</th><th>Stage</th><th>Priority</th><th>Follow-Up</th><th>Actions</th></tr></thead>
              <tbody>
                {data.upcomingLeads.map((l) => (
                  <tr key={l.id}>
                    <td><strong>{l.name}</strong><div style={{ fontSize: 11.5, color: 'var(--text-subtle)' }}>{l.city} · {formatINR(l.budget)}</div></td>
                    <td>{l.phone || '—'}</td>
                    <td><StatusBadge status={l.stage} /></td>
                    <td><StatusBadge status={l.priority} /></td>
                    <td className="num">{l.followUpDate || 'Unscheduled'}</td>
                    <td><button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditLead({ ...l })}>Edit</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="col-5 card">
          <h3 className="card-title" style={{ marginBottom: 12 }}>Recent Touchpoints</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {data.recentActivities.map((a) => (
              <div key={a.id} style={{ padding: 12, background: 'var(--ivory)', borderRadius: 10, fontSize: 13 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                  <span className="badge badge-bronze">{a.activityType}</span>
                  <span style={{ fontSize: 11.5, color: 'var(--text-subtle)' }}>{String(a.createdAt).slice(0, 10)}</span>
                </div>
                <strong>{a.lead?.name}</strong> — {a.subject}
                {a.outcome && <div style={{ fontSize: 12, color: 'var(--success)', marginTop: 3 }}>Outcome: {a.outcome}</div>}
              </div>
            ))}
          </div>
        </div>
      </div>

      {editLead && (
        <div className="modal-backdrop" onClick={() => !savingLead && setEditLead(null)}>
          <form onSubmit={saveLead} className="modal" style={{ maxWidth: 620 }} onClick={(e) => e.stopPropagation()}>
            <h3 className="card-title" style={{ marginBottom: 12 }}>Edit Lead — {editLead.name}</h3>
            <div className="grid-12">
              <div className="col-6 form-group">
                <label className="form-label">Name</label>
                <input className="form-input" required minLength={2} value={editLead.name || ''} onChange={(e) => setEditLead({ ...editLead, name: e.target.value })} />
              </div>
              <div className="col-6 form-group">
                <label className="form-label">Phone</label>
                <input className="form-input" value={editLead.phone || ''} onChange={(e) => setEditLead({ ...editLead, phone: e.target.value })} />
              </div>
              <div className="col-6 form-group">
                <label className="form-label">Email</label>
                <input type="email" className="form-input" value={editLead.email || ''} onChange={(e) => setEditLead({ ...editLead, email: e.target.value })} />
              </div>
              <div className="col-6 form-group">
                <label className="form-label">City</label>
                <input className="form-input" value={editLead.city || ''} onChange={(e) => setEditLead({ ...editLead, city: e.target.value })} />
              </div>
              <div className="col-4 form-group">
                <label className="form-label">Stage</label>
                <select className="form-select" value={editLead.stage} onChange={(e) => setEditLead({ ...editLead, stage: e.target.value })}>
                  {CRM_STAGES.filter((stage) => !['LOST', 'CONVERTED'].includes(stage)).map((stage) => <option key={stage} value={stage}>{stage.replace(/_/g, ' ')}</option>)}
                </select>
              </div>
              <div className="col-4 form-group">
                <label className="form-label">Priority</label>
                <select className="form-select" value={editLead.priority} onChange={(e) => setEditLead({ ...editLead, priority: e.target.value })}>
                  <option value="LOW">LOW</option><option value="MEDIUM">MEDIUM</option><option value="HIGH">HIGH</option><option value="URGENT">URGENT</option>
                </select>
              </div>
              <div className="col-4 form-group">
                <label className="form-label">Next Follow-Up</label>
                <input type="date" className="form-input" value={editLead.followUpDate || ''} onChange={(e) => setEditLead({ ...editLead, followUpDate: e.target.value })} />
              </div>
              <div className="col-4 form-group">
                <label className="form-label">Budget (₹)</label>
                <input type="number" min="0" className="form-input" value={editLead.budget || 0} onChange={(e) => setEditLead({ ...editLead, budget: Number(e.target.value) })} />
              </div>
              <div className="col-4 form-group">
                <label className="form-label">Property Type</label>
                <input className="form-input" value={editLead.propertyType || ''} onChange={(e) => setEditLead({ ...editLead, propertyType: e.target.value })} />
              </div>
              <div className="col-4 form-group">
                <label className="form-label">Area (sqft)</label>
                <input type="number" min="0" className="form-input" value={editLead.areaSqft || 0} onChange={(e) => setEditLead({ ...editLead, areaSqft: Number(e.target.value) })} />
              </div>
              <div className="col-12 form-group">
                <label className="form-label">Assigned Executive</label>
                <input className="form-input" value={editLead.assignedTo || ''} onChange={(e) => setEditLead({ ...editLead, assignedTo: e.target.value })} />
              </div>
              <div className="col-12 form-group">
                <label className="form-label">Notes</label>
                <textarea className="form-textarea" rows={2} value={editLead.notes || ''} onChange={(e) => setEditLead({ ...editLead, notes: e.target.value })} />
              </div>
            </div>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-secondary" disabled={savingLead} onClick={() => setEditLead(null)}>Cancel</button>
              <button type="submit" className="btn btn-primary" disabled={savingLead}>{savingLead ? 'Saving...' : 'Save Changes'}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export function SiteVisitsPage({ projects = [], api, notify }) {
  const [visits, setVisits] = useState([]);
  const [leads, setLeads] = useState([]);
  const [showAdd, setShowAdd] = useState(false);
  const [completeModal, setCompleteModal] = useState(null);
  const [measForm, setMeasForm] = useState({ livingFt: '18 x 14 x 10', masterFt: '14 x 12 x 10', kitchenFt: '11 x 8 x 10', siteConditions: 'Wall plaster ready, electrical points checked', notes: '' });
  const [form, setForm] = useState({ leadId: '', projectId: '', scheduledAt: '2026-12-05 11:00', address: '', requirementsSummary: '', notes: '' });

  const load = async () => {
    try {
      const [v, l] = await Promise.all([api('/api/crm/site-visits'), api('/api/crm/leads')]);
      setVisits(v);
      setLeads(l);
    } catch (err) { notify(err.message, 'error'); }
  };
  useEffect(() => { load(); }, []);

  const scheduleVisit = async (e) => {
    e.preventDefault();
    try {
      await api('/api/crm/site-visits', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          leadId: form.leadId || undefined,
          projectId: form.projectId || undefined
        })
      });
      setShowAdd(false);
      setForm({ leadId: '', projectId: '', scheduledAt: '2026-12-05 11:00', address: '', requirementsSummary: '', notes: '' });
      notify('Site visit scheduled successfully.');
      load();
    } catch (err) { notify(err.message, 'error'); }
  };

  const completeVisit = async (e) => {
    e.preventDefault();
    if (!completeModal) return;
    try {
      await api(`/api/crm/site-visits/${completeModal.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: 'COMPLETED',
          measurementsJson: { livingFt: measForm.livingFt, masterFt: measForm.masterFt, kitchenFt: measForm.kitchenFt },
          siteConditions: measForm.siteConditions,
          notes: measForm.notes
        })
      });
      setCompleteModal(null);
      notify('Site visit measurements logged & marked Completed.');
      load();
    } catch (err) { notify(err.message, 'error'); }
  };

  return (
    <div>
      <PageHeader
        title="Site Visits & Laser Measurements"
        subtitle="Schedule physical site surveys for CRM leads and existing properties, and log exact room dimensions."
        actions={<button className="btn btn-primary btn-sm" onClick={() => setShowAdd(!showAdd)}><Plus size={14} /> Schedule Site Visit</button>}
      />

      {showAdd && (
        <form onSubmit={scheduleVisit} className="card" style={{ marginBottom: 20 }}>
          <h3 className="card-title" style={{ marginBottom: 12 }}>Schedule Site Visit</h3>
          <div className="grid-12">
            <div className="col-4 form-group">
              <label className="form-label">CRM Lead (Optional)</label>
              <select className="form-select" value={form.leadId} onChange={(e) => setForm({ ...form, leadId: e.target.value })}>
                <option value="">None / Project Visit</option>
                {leads.map((l) => <option key={l.id} value={l.id}>{l.name} ({l.city})</option>)}
              </select>
            </div>
            <div className="col-4 form-group">
              <label className="form-label">Linked Project (Optional)</label>
              <select className="form-select" value={form.projectId} onChange={(e) => setForm({ ...form, projectId: e.target.value })}>
                <option value="">None / Lead Visit</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.projectNumber} — {p.name}</option>)}
              </select>
            </div>
            <div className="col-4 form-group"><label className="form-label">Date & Time</label><input className="form-input" required value={form.scheduledAt} onChange={(e) => setForm({ ...form, scheduledAt: e.target.value })} /></div>
            <div className="col-6 form-group"><label className="form-label">Site Address</label><input className="form-input" required value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} placeholder="Tower / Villa #, Community, City" /></div>
            <div className="col-6 form-group"><label className="form-label">Survey Scope & Notes</label><input className="form-input" value={form.requirementsSummary} onChange={(e) => setForm({ ...form, requirementsSummary: e.target.value })} placeholder="Rooms to measure, ceiling clearance check..." /></div>
          </div>
          <button type="submit" className="btn btn-primary">Confirm Visit Schedule</button>
        </form>
      )}

      <div className="table-container">
        <table className="data-table">
          <thead><tr><th>Visit #</th><th>Lead / Project</th><th>Scheduled</th><th>Address & Conditions</th><th>Measurements</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>
            {visits.map((v) => (
              <tr key={v.id}>
                <td><code>{v.visitNumber}</code></td>
                <td>
                  <strong>{v.lead?.name || v.project?.name || 'Site Survey'}</strong>
                  <div style={{ fontSize: 11.5, color: 'var(--text-subtle)' }}>Assigned: {v.assignedTo?.name || 'Supervisor'}</div>
                </td>
                <td className="num">{v.scheduledAt}</td>
                <td>{v.address}<div style={{ fontSize: 11.5, color: 'var(--text-subtle)' }}>{v.siteConditions || v.requirementsSummary}</div></td>
                <td style={{ fontSize: 12 }}>
                  {v.measurementsJson ? Object.entries(v.measurementsJson).map(([k, val]) => <div key={k}><strong>{k}:</strong> {String(val)}</div>) : 'Pending survey'}
                </td>
                <td><StatusBadge status={v.status} /></td>
                <td>
                  {v.status !== 'COMPLETED' && (
                    <button className="btn btn-bronze btn-sm" onClick={() => setCompleteModal(v)}>Log Measurements</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {completeModal && (
        <div className="modal-backdrop" onClick={() => setCompleteModal(null)}>
          <form onSubmit={completeVisit} className="modal" style={{ maxWidth: 520 }} onClick={(e) => e.stopPropagation()}>
            <h3 className="card-title" style={{ marginBottom: 12 }}>Complete Site Visit — {completeModal.visitNumber}</h3>
            <div className="grid-12">
              <div className="col-4 form-group"><label className="form-label">Living (L×W×H ft)</label><input className="form-input" value={measForm.livingFt} onChange={(e) => setMeasForm({ ...measForm, livingFt: e.target.value })} /></div>
              <div className="col-4 form-group"><label className="form-label">Master (L×W×H ft)</label><input className="form-input" value={measForm.masterFt} onChange={(e) => setMeasForm({ ...measForm, masterFt: e.target.value })} /></div>
              <div className="col-4 form-group"><label className="form-label">Kitchen (L×W×H ft)</label><input className="form-input" value={measForm.kitchenFt} onChange={(e) => setMeasForm({ ...measForm, kitchenFt: e.target.value })} /></div>
              <div className="col-12 form-group"><label className="form-label">Site Conditions</label><input className="form-input" value={measForm.siteConditions} onChange={(e) => setMeasForm({ ...measForm, siteConditions: e.target.value })} /></div>
              <div className="col-12 form-group"><label className="form-label">Survey Notes</label><textarea className="form-textarea" rows={2} value={measForm.notes} onChange={(e) => setMeasForm({ ...measForm, notes: e.target.value })} /></div>
            </div>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setCompleteModal(null)}>Cancel</button>
              <button type="submit" className="btn btn-primary">Save & Mark Completed</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
