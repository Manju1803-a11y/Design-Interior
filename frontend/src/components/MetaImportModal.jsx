import React, { useState, useEffect } from 'react';
import {
  Share2, RefreshCw, CheckCircle2, AlertTriangle, X, Download,
  Sliders, History, Link2, Unlink, ShieldCheck, Globe, Instagram
} from 'lucide-react';
import { formatINR } from './UI';

export default function MetaImportModal({ api, notify, onClose, onImported }) {
  const [tab, setTab] = useState('connection'); // connection | sources | mapping | history
  const [statusData, setStatusData] = useState(null);
  const [loadingStatus, setLoadingStatus] = useState(false);

  // Source & filter state
  const [selectedPageId, setSelectedPageId] = useState('');
  const [selectedFormId, setSelectedFormId] = useState('');
  const [selectedCampaignId, setSelectedCampaignId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [importFilter, setImportFilter] = useState('NOT_IMPORTED');
  const [assignedTo, setAssignedTo] = useState('Rohan Malhotra');

  // Preview & selection state
  const [fetchingLeads, setFetchingLeads] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState(0);
  const [previewLeads, setPreviewLeads] = useState([]);
  const [selectedIds, setSelectedIds] = useState({});
  const [rowActions, setRowActions] = useState({});
  const [discoveredFields, setDiscoveredFields] = useState([]);

  // Field mapping state
  const [crmFields, setCrmFields] = useState([]);
  const [mappings, setMappings] = useState({});
  const [savingMappings, setSavingMappings] = useState(false);

  // History state
  const [historyLogs, setHistoryLogs] = useState([]);
  const [selectedLog, setSelectedLog] = useState(null);

  const loadStatus = async () => {
    setLoadingStatus(true);
    try {
      const data = await api('/api/meta/status');
      setStatusData(data);
      const firstPage = data.integration?.pages?.[0];
      if (firstPage && !selectedPageId) {
        setSelectedPageId(firstPage.pageId);
        const firstForm = firstPage.leadSources?.[0];
        if (firstForm) setSelectedFormId(firstForm.formId);
      }
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setLoadingStatus(false);
    }
  };

  const loadMappings = async () => {
    try {
      const data = await api('/api/meta/mappings');
      setCrmFields(data.crmTargetFields || []);
      setMappings({ ...(data.defaultMappings || {}), ...(data.customMappings || {}) });
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const loadHistory = async () => {
    try {
      const logs = await api('/api/meta/history');
      setHistoryLogs(logs || []);
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  useEffect(() => {
    loadStatus();
    loadMappings();
    loadHistory();
  }, []);

  const connectMeta = async (sandboxDemo = false) => {
    try {
      const res = await api('/api/meta/oauth/start', {
        method: 'POST',
        body: JSON.stringify({ sandboxDemo })
      });
      if (res.mode === 'OAUTH' && res.authUrl) {
        window.location.href = res.authUrl;
        return;
      }
      notify('Meta Business Account connected.');
      await loadStatus();
      setTab('sources');
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const disconnectMeta = async () => {
    try {
      await api('/api/meta/disconnect', { method: 'POST' });
      notify('Meta Business Account disconnected.');
      setPreviewLeads([]);
      await loadStatus();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const subscribeWebhook = async (pageId) => {
    try {
      await api(`/api/meta/pages/${pageId}/subscribe`, { method: 'POST' });
      notify('Page subscribed to real-time Meta leadgen webhooks.');
      await loadStatus();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const fetchPreviewLeads = async () => {
    setFetchingLeads(true);
    try {
      const res = await api('/api/meta/leads/preview', {
        method: 'POST',
        body: JSON.stringify({
          pageId: selectedPageId,
          formId: selectedFormId,
          campaignId: selectedCampaignId || undefined,
          startDate: startDate || undefined,
          endDate: endDate || undefined,
          importFilter
        })
      });
      const rows = res.leads || [];
      setPreviewLeads(rows);
      if (res.discoveredFields?.length) {
        setDiscoveredFields(res.discoveredFields);
      }
      const nextSel = {};
      const nextAct = {};
      for (const r of rows) {
        nextAct[r.metaLeadId] = r.defaultAction || 'CREATE_NEW';
        nextSel[r.metaLeadId] = r.defaultAction !== 'SKIP';
      }
      setSelectedIds(nextSel);
      setRowActions(nextAct);
      notify(`Fetched ${rows.length} lead(s) from Meta (${res.pagesFetched || 1} page(s)).`);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setFetchingLeads(false);
    }
  };

  const runImport = async (importAll = false) => {
    const targets = previewLeads.filter((l) => (importAll ? true : selectedIds[l.metaLeadId]));
    if (!targets.length) {
      notify('Select at least one lead to import.', 'error');
      return;
    }
    setImporting(true);
    setImportProgress(25);
    try {
      const payload = targets.map((l) => ({
        metaLeadId: l.metaLeadId,
        metaPageId: l.metaPageId,
        metaFormId: l.metaFormId,
        metaAdId: l.metaAdId,
        metaCampaignId: l.metaCampaignId,
        metaCreatedAt: l.metaCreatedAt,
        campaign: l.campaign,
        formName: l.formName,
        pageName: l.pageName,
        sourcePlatform: l.sourcePlatform,
        name: l.name,
        email: l.email,
        phone: l.phone,
        city: l.city,
        propertyType: l.propertyType,
        areaSqft: l.areaSqft,
        budget: l.budget,
        notes: l.notes,
        assignedTo,
        priority: 'MEDIUM',
        action: importAll && rowActions[l.metaLeadId] === 'SKIP' && !l.alreadyImported ? 'CREATE_NEW' : (rowActions[l.metaLeadId] || 'CREATE_NEW'),
        existingLeadId: l.existingLead?.id || null
      }));
      setImportProgress(65);
      const res = await api('/api/meta/leads/import', {
        method: 'POST',
        body: JSON.stringify({ leads: payload })
      });
      setImportProgress(100);
      notify(`Meta Import complete: ${res.importedCount} imported, ${res.skippedCount} skipped, ${res.failedCount} failed.`);
      await loadHistory();
      await fetchPreviewLeads();
      if (onImported) await onImported();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setImporting(false);
      setTimeout(() => setImportProgress(0), 600);
    }
  };

  const saveMappings = async () => {
    const hasName = Object.values(mappings).includes('name');
    const hasEmail = Object.values(mappings).includes('email');
    if (!hasName || !hasEmail) {
      notify('Mandatory CRM fields (Lead Name and Email) must be mapped before saving.', 'error');
      return;
    }
    setSavingMappings(true);
    try {
      await api('/api/meta/mappings', {
        method: 'PUT',
        body: JSON.stringify({ mappings })
      });
      notify('Meta field mappings saved.');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSavingMappings(false);
    }
  };

  const retrySyncLog = async (logId) => {
    try {
      const res = await api(`/api/meta/history/${logId}/retry`, { method: 'POST' });
      notify(`Retry finished: ${res.importedCount} imported, ${res.skippedCount} skipped.`);
      await loadHistory();
      if (onImported) await onImported();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const downloadErrors = (logId) => {
    const token = localStorage.getItem('token');
    const base = import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://localhost:4000' : '');
    fetch(`${base}/api/meta/history/${logId}/errors`, {
      headers: { Authorization: `Bearer ${token}` }
    })
      .then((r) => r.blob())
      .then((blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `meta-errors-${logId}.csv`;
        a.click();
        URL.revokeObjectURL(url);
      })
      .catch((err) => notify(err.message, 'error'));
  };

  const integration = statusData?.integration;
  const pages = integration?.pages || [];
  const activePage = pages.find((p) => p.pageId === selectedPageId) || pages[0];
  const forms = activePage?.leadSources || [];
  const mappingKeys = Array.from(new Set([...Object.keys(mappings), ...discoveredFields]));

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(18,18,16,0.65)', zIndex: 1200, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div className="card" style={{ width: '100%', maxWidth: 1120, maxHeight: '92vh', overflow: 'hidden', display: 'flex', flexDirection: 'column', padding: 0 }}>
        {/* Header */}
        <div style={{ background: '#1E1E1B', color: '#F7F5F0', padding: '16px 22px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '2px solid #B89A70' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{ width: 34, height: 34, borderRadius: 8, background: 'linear-gradient(135deg, #D9A441, #B89A70)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#1E1E1B' }}>
              <Share2 size={18} />
            </div>
            <div>
              <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>Import Leads from Meta (Facebook & Instagram)</h2>
              <p style={{ margin: 0, fontSize: 12, color: '#C9C3B8' }}>
                Graph API {statusData?.graphVersion || 'v22.0'} • Instant Forms, Lead Ads & Real-Time Webhooks
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close Meta Import" style={{ background: 'transparent', border: 'none', color: '#F7F5F0', cursor: 'pointer', padding: 6 }}>
            <X size={20} />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div style={{ display: 'flex', gap: 6, padding: '10px 20px', background: '#F7F5F0', borderBottom: '1px solid #E5E0D5', flexWrap: 'wrap' }}>
          <button type="button" className={`btn btn-sm ${tab === 'connection' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setTab('connection')}>
            <Link2 size={14} /> Account Connection
          </button>
          <button type="button" className={`btn btn-sm ${tab === 'sources' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setTab('sources')}>
            <Globe size={14} /> Lead Sources & Preview
          </button>
          <button type="button" className={`btn btn-sm ${tab === 'mapping' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setTab('mapping')}>
            <Sliders size={14} /> Field Mapping
          </button>
          <button type="button" className={`btn btn-sm ${tab === 'history' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => { setTab('history'); loadHistory(); }}>
            <History size={14} /> Import History ({historyLogs.length})
          </button>
        </div>

        {/* Scrollable Body */}
        <div style={{ padding: 20, overflowY: 'auto', flex: 1 }}>
          {/* TAB 1: ACCOUNT CONNECTION */}
          {tab === 'connection' && (
            <div style={{ display: 'grid', gap: 16 }}>
              <div className="card" style={{ border: '1px solid #E5E0D5' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                  <div>
                    <h3 className="card-title" style={{ marginBottom: 4 }}>Meta Business Account</h3>
                    {integration ? (
                      <div style={{ fontSize: 13 }}>
                        <strong>{integration.accountName}</strong> • Status:{' '}
                        <span className="badge badge-success">{integration.connectionStatus}</span>
                        {integration.businessId && <span style={{ marginLeft: 8, color: 'var(--text-subtle)' }}>Portfolio ID: {integration.businessId}</span>}
                        <div style={{ fontSize: 12, color: 'var(--text-subtle)', marginTop: 4 }}>
                          Last Sync: {integration.lastSyncAt ? new Date(integration.lastSyncAt).toLocaleString('en-IN') : 'Not synced yet'}
                        </div>
                      </div>
                    ) : (
                      <p style={{ fontSize: 13, color: 'var(--text-subtle)', margin: 0 }}>
                        Connect your Meta Business Manager to sync Facebook & Instagram Instant Form leads.
                      </p>
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {statusData?.configured ? (
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => connectMeta(false)}>
                        <Link2 size={14} /> {integration ? 'Reconnect Meta OAuth' : 'Connect Meta Business Account'}
                      </button>
                    ) : (
                      <button type="button" className="btn btn-bronze btn-sm" onClick={() => connectMeta(true)}>
                        <Link2 size={14} /> {integration ? 'Reconnect Sandbox Demo' : 'Connect Meta (Sandbox Demo)'}
                      </button>
                    )}
                    {integration && (
                      <button type="button" className="btn btn-secondary btn-sm" onClick={disconnectMeta}>
                        <Unlink size={14} /> Disconnect
                      </button>
                    )}
                  </div>
                </div>

                {!statusData?.configured && (
                  <div style={{ marginTop: 12, padding: 10, borderRadius: 8, background: '#FFF9ED', border: '1px solid #E9D29F', fontSize: 12 }}>
                    <strong>Environment Note:</strong> Live Meta OAuth requires <code>META_APP_ID</code>, <code>META_APP_SECRET</code>, and <code>META_REDIRECT_URI</code> on the server. Use <strong>Sandbox Demo</strong> to test Page selection, Instant Forms, Field Mapping, Duplicate Review, and Import History immediately.
                  </div>
                )}
              </div>

              {/* Connected Pages & Instagram Accounts */}
              {pages.length > 0 && (
                <div className="card" style={{ border: '1px solid #E5E0D5' }}>
                  <h3 className="card-title" style={{ marginBottom: 10 }}>Authorized Facebook Pages & Linked Instagram Accounts</h3>
                  <div className="table-wrap">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Facebook Page</th>
                          <th>Linked Instagram</th>
                          <th>Ad Account</th>
                          <th>Lead Forms</th>
                          <th>Page Auth</th>
                          <th>Webhook Auto-Sync</th>
                        </tr>
                      </thead>
                      <tbody>
                        {pages.map((pg) => (
                          <tr key={pg.id}>
                            <td><strong>{pg.pageName}</strong><div style={{ fontSize: 11, color: 'var(--text-subtle)' }}>{pg.pageId}</div></td>
                            <td>{pg.instagramUsername ? <span><Instagram size={12} style={{ verticalAlign: 'middle' }} /> {pg.instagramUsername}</span> : '—'}</td>
                            <td>{pg.adAccountId || '—'}</td>
                            <td>{pg.leadSources?.length || 0} form(s)</td>
                            <td><span className={`badge ${pg.authorizationStatus === 'AUTHORIZED' ? 'badge-success' : 'badge-warning'}`}>{pg.authorizationStatus}</span></td>
                            <td>
                              {pg.webhookSubscribed ? (
                                <span className="badge badge-success">Subscribed</span>
                              ) : (
                                <button type="button" className="btn btn-secondary btn-sm" onClick={() => subscribeWebhook(pg.pageId)}>Enable Webhook</button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Permissions & App Review Notice */}
              <div className="card" style={{ border: '1px solid #E5E0D5' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                  <ShieldCheck size={16} color="#B89A70" />
                  <h3 className="card-title" style={{ margin: 0 }}>Meta Permissions, App Review & Lead Access</h3>
                </div>
                <p style={{ fontSize: 12, color: 'var(--text-subtle)', marginBottom: 10 }}>
                  Connecting a Facebook profile does not automatically grant lead access for every Page. Each Page requires Business Manager <strong>Lead Access</strong> assignment and Meta App Review approval for production tokens.
                </p>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 8 }}>
                  {(statusData?.requiredPermissions || []).map((p) => (
                    <div key={p.key} style={{ padding: 8, borderRadius: 6, background: '#F7F5F0', fontSize: 12 }}>
                      <strong>{p.label}</strong> {p.appReviewRequired && <span className="badge badge-warning" style={{ marginLeft: 4 }}>App Review</span>}
                      <div style={{ color: 'var(--text-subtle)', marginTop: 2 }}>{p.requiredFor}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: LEAD SOURCES, FILTERS & PREVIEW */}
          {tab === 'sources' && (
            <div style={{ display: 'grid', gap: 14 }}>
              {!integration ? (
                <div className="card" style={{ textAlign: 'center', padding: 28 }}>
                  <p>Connect your Meta Business Account in the <strong>Account Connection</strong> tab first.</p>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => setTab('connection')}>Go to Account Connection</button>
                </div>
              ) : (
                <>
                  <div className="card" style={{ border: '1px solid #E5E0D5' }}>
                    <div className="grid-12">
                      <div className="col-4 form-group">
                        <label className="form-label">Facebook Page / IG Source</label>
                        <select className="form-select" value={selectedPageId} onChange={(e) => {
                          const pid = e.target.value;
                          setSelectedPageId(pid);
                          const pg = pages.find((x) => x.pageId === pid);
                          setSelectedFormId(pg?.leadSources?.[0]?.formId || '');
                        }}>
                          {pages.map((p) => (
                            <option key={p.pageId} value={p.pageId}>
                              {p.pageName} {p.instagramUsername ? `(${p.instagramUsername})` : ''}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="col-4 form-group">
                        <label className="form-label">Lead Generation Form</label>
                        <select className="form-select" value={selectedFormId} onChange={(e) => setSelectedFormId(e.target.value)}>
                          <option value="">All Authorized Forms</option>
                          {forms.map((f) => (
                            <option key={f.formId} value={f.formId}>{f.formName}</option>
                          ))}
                        </select>
                      </div>
                      <div className="col-4 form-group">
                        <label className="form-label">Campaign</label>
                        <select className="form-select" value={selectedCampaignId} onChange={(e) => setSelectedCampaignId(e.target.value)}>
                          <option value="">All Campaigns</option>
                          {forms.filter((f) => f.campaignId).map((f) => (
                            <option key={f.campaignId} value={f.campaignId}>{f.campaignName}</option>
                          ))}
                        </select>
                      </div>
                      <div className="col-3 form-group">
                        <label className="form-label">Start Date</label>
                        <input type="date" className="form-input" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
                      </div>
                      <div className="col-3 form-group">
                        <label className="form-label">End Date</label>
                        <input type="date" className="form-input" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
                      </div>
                      <div className="col-3 form-group">
                        <label className="form-label">Import Filter</label>
                        <select className="form-select" value={importFilter} onChange={(e) => setImportFilter(e.target.value)}>
                          <option value="NOT_IMPORTED">Not Imported Only</option>
                          <option value="ALL">All Leads</option>
                          <option value="IMPORTED">Already Imported</option>
                        </select>
                      </div>
                      <div className="col-3 form-group">
                        <label className="form-label">Assign To Executive</label>
                        <input className="form-input" value={assignedTo} onChange={(e) => setAssignedTo(e.target.value)} />
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                      <button type="button" className="btn btn-primary btn-sm" onClick={fetchPreviewLeads} disabled={fetchingLeads}>
                        <RefreshCw size={14} /> {fetchingLeads ? 'Fetching...' : 'Fetch & Preview Leads'}
                      </button>
                      <button type="button" className="btn btn-bronze btn-sm" onClick={() => runImport(false)} disabled={importing || !previewLeads.length}>
                        Import Selected
                      </button>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => runImport(true)} disabled={importing || !previewLeads.length}>
                        Import All
                      </button>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>Cancel</button>
                    </div>

                    {importProgress > 0 && (
                      <div style={{ marginTop: 10, background: '#E5E0D5', borderRadius: 99, height: 8, overflow: 'hidden' }}>
                        <div style={{ width: `${importProgress}%`, background: '#B89A70', height: '100%', transition: 'width 0.25s' }} />
                      </div>
                    )}
                  </div>

                  {/* Lead Preview Table */}
                  {previewLeads.length > 0 && (
                    <div className="card" style={{ border: '1px solid #E5E0D5', padding: 0 }}>
                      <div className="table-wrap">
                        <table className="table">
                          <thead>
                            <tr>
                              <th>Sel</th>
                              <th>Full Name</th>
                              <th>Email / Phone</th>
                              <th>City / Type</th>
                              <th>Area / Budget</th>
                              <th>Campaign / Form</th>
                              <th>Source</th>
                              <th>Created</th>
                              <th>Duplicate / Action</th>
                            </tr>
                          </thead>
                          <tbody>
                            {previewLeads.map((l) => (
                              <tr key={l.metaLeadId}>
                                <td>
                                  <input
                                    type="checkbox"
                                    checked={Boolean(selectedIds[l.metaLeadId])}
                                    onChange={(e) => setSelectedIds({ ...selectedIds, [l.metaLeadId]: e.target.checked })}
                                  />
                                </td>
                                <td><strong>{l.name || '—'}</strong></td>
                                <td><div>{l.email || '—'}</div><div style={{ fontSize: 11, color: 'var(--text-subtle)' }}>{l.phone || '—'}</div></td>
                                <td><div>{l.city || '—'}</div><div style={{ fontSize: 11, color: 'var(--text-subtle)' }}>{l.projectType} • {l.propertyType}</div></td>
                                <td><div>{l.areaSqft ? `${l.areaSqft} sqft` : '—'}</div><div style={{ fontSize: 11 }}>{l.budget ? formatINR(l.budget) : 'Not provided'}</div></td>
                                <td><div>{l.campaign || '—'}</div><div style={{ fontSize: 11, color: 'var(--text-subtle)' }}>{l.formName || l.metaFormId}</div></td>
                                <td><span className="badge badge-info">{l.sourcePlatform}</span></td>
                                <td style={{ fontSize: 12 }}>{l.metaCreatedAt ? new Date(l.metaCreatedAt).toLocaleDateString('en-IN') : '—'}</td>
                                <td>
                                  {l.duplicateType && (
                                    <div style={{ fontSize: 11, color: '#B45309', marginBottom: 4 }}>
                                      <AlertTriangle size={11} style={{ verticalAlign: 'middle' }} /> {l.duplicateType === 'META_ID' ? 'Already Imported' : `Matches ${l.existingLead?.name}`}
                                    </div>
                                  )}
                                  <select
                                    className="form-select"
                                    style={{ fontSize: 11, padding: '4px 6px' }}
                                    value={rowActions[l.metaLeadId] || 'CREATE_NEW'}
                                    onChange={(e) => setRowActions({ ...rowActions, [l.metaLeadId]: e.target.value })}
                                  >
                                    <option value="CREATE_NEW">Import as New Lead</option>
                                    <option value="SKIP">Skip Duplicate</option>
                                    {l.existingLead && <option value="UPDATE_EXISTING">Update Existing Lead</option>}
                                  </select>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* TAB 3: FIELD MAPPING */}
          {tab === 'mapping' && (
            <div className="card" style={{ border: '1px solid #E5E0D5' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <div>
                  <h3 className="card-title" style={{ margin: 0 }}>Dynamic Meta Instant Form → CRM Field Mapping</h3>
                  <p style={{ fontSize: 12, color: 'var(--text-subtle)', margin: '4px 0 0' }}>
                    Mandatory CRM fields: <strong>Lead Name</strong> and <strong>Email</strong>. Unmapped questions are preserved in Notes.
                  </p>
                </div>
                <button type="button" className="btn btn-primary btn-sm" onClick={saveMappings} disabled={savingMappings}>
                  {savingMappings ? 'Saving...' : 'Save Mappings'}
                </button>
              </div>
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Meta Instant Form Field</th>
                      <th>Target DEZINE STREET CRM Field</th>
                    </tr>
                  </thead>
                  <tbody>
                    {mappingKeys.map((mf) => (
                      <tr key={mf}>
                        <td><code>{mf}</code></td>
                        <td>
                          <select
                            className="form-select"
                            value={mappings[mf] || 'SKIP'}
                            onChange={(e) => setMappings({ ...mappings, [mf]: e.target.value })}
                          >
                            {crmFields.map((cf) => (
                              <option key={cf.key} value={cf.key}>{cf.label}</option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 4: IMPORT HISTORY */}
          {tab === 'history' && (
            <div className="card" style={{ border: '1px solid #E5E0D5', padding: 0 }}>
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Type</th>
                      <th>Page / Campaign / Form</th>
                      <th>Fetched</th>
                      <th>Imported</th>
                      <th>Skipped</th>
                      <th>Failed</th>
                      <th>Status</th>
                      <th>Imported By</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {historyLogs.length === 0 ? (
                      <tr><td colSpan={10} style={{ textAlign: 'center', padding: 24, color: 'var(--text-subtle)' }}>No Meta import history yet.</td></tr>
                    ) : historyLogs.map((log) => (
                      <tr key={log.id}>
                        <td style={{ fontSize: 12 }}>{new Date(log.startedAt).toLocaleString('en-IN')}</td>
                        <td><span className="badge badge-info">{log.syncType}</span></td>
                        <td>
                          <strong>{log.pageName || '—'}</strong>
                          <div style={{ fontSize: 11, color: 'var(--text-subtle)' }}>{log.campaignName || log.formName || '—'}</div>
                        </td>
                        <td>{log.recordsFetched}</td>
                        <td><strong>{log.recordsImported}</strong></td>
                        <td>{log.recordsSkipped}</td>
                        <td>{log.recordsFailed}</td>
                        <td><span className={`badge ${log.status === 'COMPLETED' ? 'badge-success' : log.status === 'PARTIAL' ? 'badge-warning' : 'badge-danger'}`}>{log.status}</span></td>
                        <td style={{ fontSize: 12 }}>{log.importedBy || '—'}</td>
                        <td>
                          <div style={{ display: 'flex', gap: 6 }}>
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSelectedLog(log)}>Details</button>
                            {log.recordsFailed > 0 && (
                              <>
                                <button type="button" className="btn btn-bronze btn-sm" onClick={() => retrySyncLog(log.id)}>Retry</button>
                                <button type="button" className="btn btn-secondary btn-sm" onClick={() => downloadErrors(log.id)}><Download size={12} /></button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {selectedLog && (
                <div style={{ padding: 14, borderTop: '1px solid #E5E0D5', background: '#F7F5F0', fontSize: 12 }}>
                  <strong>Sync Log Details ({selectedLog.id}):</strong> {selectedLog.recordsImported} imported, {selectedLog.recordsSkipped} duplicate/skipped, {selectedLog.recordsFailed} failed.
                  {selectedLog.errorMessage && <div style={{ color: '#B91C1C', marginTop: 4 }}>{selectedLog.errorMessage}</div>}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
