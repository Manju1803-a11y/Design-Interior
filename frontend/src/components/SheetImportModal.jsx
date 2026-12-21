import React, { useState, useEffect } from 'react';
import {
  FileSpreadsheet, Upload, Download, Link2, CheckCircle2,
  AlertTriangle, X, Share2, RefreshCw, Layers, FileCheck
} from 'lucide-react';
import { formatINR } from './UI';

const LEAD_TARGET_FIELDS = [
  { value: '', label: 'Auto / Notes' },
  { value: 'name', label: 'Full Name' },
  { value: 'email', label: 'Email' },
  { value: 'phone', label: 'Phone / Mobile' },
  { value: 'city', label: 'City' },
  { value: 'propertyAddress', label: 'Address' },
  { value: 'propertyType', label: 'Property Type' },
  { value: 'areaSqft', label: 'Area (Sq.Ft)' },
  { value: 'budget', label: 'Budget (INR)' },
  { value: 'source', label: 'Lead Source' },
  { value: 'stage', label: 'Stage' },
  { value: 'priority', label: 'Priority' },
  { value: 'notes', label: 'Notes' },
  { value: 'assignedTo', label: 'Assigned To' },
  { value: 'followUpDate', label: 'Next Follow-Up' },
  { value: 'SKIP', label: 'Skip Column' }
];

const fieldLabel = (value) =>
  LEAD_TARGET_FIELDS.find((field) => field.value === value)?.label || 'Auto / Notes';

const autoMappingForHeader = (header, aliases = {}) => {
  const normalized = String(header || '').toLowerCase().replace(/[:*]/g, '').replace(/\s+/g, ' ').trim();
  if (/^remarks(?:\s+as\s+on)?\b/.test(normalized)) return 'notes';
  if (/^next\s*follow/.test(normalized)) return 'followUpDate';
  if (/^(assigned|handled)\b/.test(normalized)) return 'assignedTo';
  return aliases[normalized] || '';
};

export default function SheetImportModal({
  api,
  notify,
  onClose,
  onImported,
  onDownloadExcel,
  onDownloadCsv,
  onOpenMeta,
  projects = [],
  initialTab = 'file',
  initialFile = null,
  initialProjectId
}) {
  const [tab, setTab] = useState(initialTab);
  const [fileName, setFileName] = useState(initialFile?.fileName || '');
  const [fileBase64, setFileBase64] = useState(initialFile?.fileBase64 || '');
  const [googleSheetUrl, setGoogleSheetUrl] = useState('');
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [importing, setImporting] = useState(false);
  const [previewData, setPreviewData] = useState(null);
  const [selectedRows, setSelectedRows] = useState({});
  const [rowActions, setRowActions] = useState({});
  const [selectedSheet, setSelectedSheet] = useState('');
  const [headerRowOverride, setHeaderRowOverride] = useState('');
  const [importTypeOverride, setImportTypeOverride] = useState('');
  const [customMappings, setCustomMappings] = useState({});
  const [targetProjectId, setTargetProjectId] = useState(initialProjectId ?? projects[0]?.id ?? '');
  const [customerEmailInput, setCustomerEmailInput] = useState('');

  const base = import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://localhost:4000' : '');

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setSelectedSheet('');
    setHeaderRowOverride('');
    setImportTypeOverride('');
    setCustomMappings({});
    const reader = new FileReader();
    reader.onload = () => {
      const b64 = String(reader.result || '');
      setFileBase64(b64);
      runPreview('file', { fileName: file.name, fileBase64: b64, sheetName: undefined, headerRow: undefined, importType: undefined, mappings: {} });
    };
    reader.readAsDataURL(file);
  };

  useEffect(() => {
    if (initialFile?.fileBase64) {
      runPreview('file', initialFile);
    }
  }, []);

  const downloadTemplate = async () => {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${base}/api/crm/leads/import-template`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) throw new Error('Failed to download template');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'DezineStreet_Lead_Import_Template.xlsx';
      a.click();
      URL.revokeObjectURL(url);
      notify('Downloaded Excel Lead Import Template.');
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const runPreview = async (mode, override = {}) => {
    const chosenName = override.fileName || fileName;
    const chosenB64 = override.fileBase64 || fileBase64;
    const chosenSheet = override.sheetName !== undefined ? override.sheetName : selectedSheet;
    const chosenHeaderRow = override.headerRow !== undefined ? override.headerRow : headerRowOverride;
    const chosenType = override.importType !== undefined ? override.importType : importTypeOverride;
    const chosenMappings = override.mappings !== undefined ? override.mappings : customMappings;

    if (mode === 'file' && !chosenB64) {
      notify('Please choose an Excel, CSV, or data file first.', 'error');
      return;
    }
    if (mode === 'google' && !googleSheetUrl.trim()) {
      notify('Please paste your Google Sheets link first.', 'error');
      return;
    }
    setLoadingPreview(true);
    try {
      const body = {
        ...(mode === 'google'
          ? { googleSheetUrl: googleSheetUrl.trim() }
          : { fileBase64: chosenB64, fileName: chosenName }),
        ...(chosenSheet ? { sheetName: chosenSheet } : {}),
        ...(chosenHeaderRow ? { headerRow: Number(chosenHeaderRow) } : {}),
        ...(chosenType ? { importType: chosenType } : {}),
        customMappings: chosenMappings
      };
      const res = await api('/api/crm/leads/import-sheet/preview', {
        method: 'POST',
        body: JSON.stringify(body)
      });
      setPreviewData(res);
      setSelectedSheet(res.sheetName || '');
      setHeaderRowOverride(res.headerRow ? String(res.headerRow) : '');
      setImportTypeOverride(res.effectiveType || res.classification?.detectedType || '');
      if (res.quotation?.masterData?.email) {
        setCustomerEmailInput(res.quotation.masterData.email);
      }

      const sel = {};
      const act = {};
      for (const r of res.rows || []) {
        act[r.rowIndex] = r.defaultAction || 'CREATE_NEW';
        sel[r.rowIndex] = Boolean(r.isValid && r.defaultAction !== 'SKIP');
      }
      setSelectedRows(sel);
      setRowActions(act);

      const typeLabel = res.effectiveType || res.classification?.detectedType || 'SHEET';
      notify(
        typeLabel === 'QUOTATION'
          ? `Detected Quotation workbook (${res.worksheetCount} worksheet(s), ${res.quotation?.summary?.itemCount || 0} line items).`
          : `Parsed ${res.totalRows} row(s) from "${res.sheetName}" (${typeLabel}).`
      );
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setLoadingPreview(false);
    }
  };

  const runLeadCommit = async (importAll = false) => {
    if (!['CRM_LEADS', 'CUSTOMERS', 'GENERIC'].includes(previewData?.effectiveType)) {
      notify('Choose CRM LEADS and map the contact columns before importing leads.', 'error');
      return;
    }
    if (!previewData?.rows?.length) return;
    const chosen = previewData.rows.filter((r) => (importAll ? r.isValid : selectedRows[r.rowIndex] && r.isValid));
    if (!chosen.length) {
      notify('Select at least one valid row to import.', 'error');
      return;
    }
    setImporting(true);
    try {
      const payload = chosen.map((r) => ({
        name: r.name,
        email: r.email || '',
        phone: r.phone,
        city: r.city,
        propertyType: r.propertyType,
        areaSqft: r.areaSqft,
        budget: r.budget,
        source: r.source,
        sourcePlatform: r.sourcePlatform,
        campaign: r.campaign,
        priority: r.priority,
        stage: r.stage,
        assignedTo: r.assignedTo,
        followUpDate: r.followUpDate,
        notes: r.notes,
        action: importAll && rowActions[r.rowIndex] === 'SKIP' && !r.duplicateMatch ? 'CREATE_NEW' : (rowActions[r.rowIndex] || 'CREATE_NEW'),
        existingLeadId: r.duplicateMatch?.id || null
      }));
      const res = await api('/api/crm/leads/import-sheet/commit', {
        method: 'POST',
        body: JSON.stringify({ leads: payload })
      });
      notify(`Import complete: ${res.importedCount} created, ${res.updatedCount} updated, ${res.skippedCount} skipped${res.failedCount ? `, ${res.failedCount} failed` : ''}.`);
      if (onImported) await onImported();
      onClose();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setImporting(false);
    }
  };

  const runQuotationCommit = async (actionType) => {
    if (!previewData?.quotation) return;
    setImporting(true);
    try {
      const res = await api('/api/crm/leads/import-quotation/commit', {
        method: 'POST',
        body: JSON.stringify({
          actionType,
          projectId: targetProjectId || null,
          customerEmail: customerEmailInput.trim() || null,
          quotation: previewData.quotation
        })
      });
      if (actionType === 'CRM_LEAD') notify(`Imported "${res.lead.name}" as a CRM Lead.`);
      else if (actionType === 'CUSTOMER') notify(`Created Customer account for "${res.customer.name}".`);
      else if (actionType === 'DRAFT_QUOTATION') notify('Saved Draft Quotation to selected project.');
      else if (actionType === 'BOM_BOQ') notify(`Imported ${res.importedBoqCount} BOQ item(s) to selected project.`);
      if (onImported) await onImported();
      onClose();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setImporting(false);
    }
  };

  const formatCellVal = (v) => {
    if (v === null || v === undefined || v === '') return '—';
    if (typeof v === 'number') return v.toLocaleString('en-IN');
    return String(v);
  };

  const q = previewData?.quotation || null;
  const isQuotationMode = previewData && previewData.effectiveType === 'QUOTATION' && q;
  const isLeadMode = previewData && ['CRM_LEADS', 'CUSTOMERS', 'GENERIC'].includes(previewData.effectiveType);
  const isSheetPreviewMode = previewData && !isQuotationMode && !isLeadMode;

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(18,18,16,0.65)', zIndex: 1200, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div className="card" style={{ width: '100%', maxWidth: 1140, maxHeight: '94vh', overflow: 'hidden', display: 'flex', flexDirection: 'column', padding: 0 }}>
        {/* Header */}
        <div style={{ background: '#1E1E1B', color: '#F7F5F0', padding: '16px 22px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '2px solid #B89A70' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{ width: 34, height: 34, borderRadius: 8, background: 'linear-gradient(135deg, #D9A441, #B89A70)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#1E1E1B' }}>
              <FileSpreadsheet size={18} />
            </div>
            <div>
              <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>Smart Excel & Google Sheets Import Engine</h2>
              <p style={{ margin: 0, fontSize: 12, color: '#C9C3B8' }}>
                Multi-worksheet auto-detection for Quotations, CRM Leads, Customers, BOM/BOQ & Add-Ons with verified value preview
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close Import Modal" style={{ background: 'transparent', border: 'none', color: '#F7F5F0', cursor: 'pointer', padding: 6 }}>
            <X size={20} />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div style={{ display: 'flex', gap: 8, padding: '10px 20px', background: '#F7F5F0', borderBottom: '1px solid #E5E0D5', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button type="button" className={`btn btn-sm ${tab === 'file' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setTab('file')}>
              <Upload size={14} /> Upload Excel / CSV
            </button>
            <button type="button" className={`btn btn-sm ${tab === 'google' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setTab('google')}>
              <Link2 size={14} /> Google Sheets Link
            </button>
            {onDownloadExcel && onDownloadCsv && (
              <button type="button" className={`btn btn-sm ${tab === 'export' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setTab('export')}>
                <Download size={14} /> Download Excel / CSV
              </button>
            )}
          </div>
          {onOpenMeta && (
            <button type="button" className="btn btn-bronze btn-sm" onClick={() => { onClose(); onOpenMeta(); }}>
              <Share2 size={14} /> Meta Lead Ads Sync
            </button>
          )}
        </div>

        {/* Body */}
        <div style={{ padding: 20, overflowY: 'auto', flex: 1, display: 'grid', gap: 16 }}>
          {tab === 'file' && (
            <div className="card" style={{ border: '1px solid #E5E0D5' }}>
              <h3 className="card-title" style={{ marginBottom: 6 }}>Upload Workbook (.xlsx, .xls, .csv, .tsv)</h3>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                <input type="file" accept=".xlsx,.xls,.csv,.tsv,.txt,.json" className="form-input" style={{ maxWidth: 360 }} onChange={handleFileChange} />
                <button type="button" className="btn btn-primary btn-sm" onClick={() => runPreview('file')} disabled={loadingPreview || !fileBase64}>
                  <RefreshCw size={14} /> {loadingPreview ? 'Analysing Workbook...' : 'Re-Analyse'}
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={downloadTemplate}>
                  <Download size={14} /> Lead Template (.xlsx)
                </button>
              </div>
            </div>
          )}

          {tab === 'google' && (
            <div className="card" style={{ border: '1px solid #E5E0D5' }}>
              <h3 className="card-title" style={{ marginBottom: 6 }}>Direct Import from Google Sheets URL</h3>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                <input
                  type="url"
                  className="form-input"
                  style={{ flex: 1, minWidth: 280 }}
                  placeholder="https://docs.google.com/spreadsheets/d/.../edit#gid=0"
                  value={googleSheetUrl}
                  onChange={(e) => setGoogleSheetUrl(e.target.value)}
                />
                <button type="button" className="btn btn-primary btn-sm" onClick={() => runPreview('google')} disabled={loadingPreview}>
                  <RefreshCw size={14} /> {loadingPreview ? 'Fetching...' : 'Fetch & Preview'}
                </button>
              </div>
            </div>
          )}

          {tab === 'export' && (
            <div className="card" style={{ border: '1px solid #E5E0D5' }}>
              <h3 className="card-title" style={{ marginBottom: 6 }}>Export CRM Leads</h3>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-primary btn-sm" onClick={onDownloadExcel}>
                  <FileSpreadsheet size={14} /> Download Excel (.xlsx)
                </button>
                <button type="button" className="btn btn-bronze btn-sm" onClick={onDownloadCsv}>
                  <Download size={14} /> Download CSV (.csv)
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={downloadTemplate}>
                  <Download size={14} /> Blank Lead Template (.xlsx)
                </button>
              </div>
            </div>
          )}

          {/* Workbook Classification & Controls Bar */}
          {previewData && (
            <div className="card" style={{ border: '1px solid #E5E0D5', background: '#FCFBF9', padding: 14 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                  <span className="badge badge-bronze">
                    <Layers size={12} style={{ marginRight: 4 }} />
                    Detected: {previewData.classification?.detectedType} ({Math.round((previewData.classification?.confidence || 0) * 100)}%)
                  </span>
                  <span style={{ fontSize: 12.5, color: 'var(--text-subtle)' }}>
                    {previewData.worksheetCount} worksheet(s) in <strong>{previewData.fileName}</strong>
                  </span>
                </div>

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                  <select
                    aria-label="Import Type"
                    className="form-select"
                    style={{ width: 170, height: 32, fontSize: 12 }}
                    value={importTypeOverride}
                    onChange={(e) => {
                      setImportTypeOverride(e.target.value);
                      runPreview(tab === 'google' ? 'google' : 'file', { importType: e.target.value });
                    }}
                  >
                    {(previewData.importTypes || ['CRM_LEADS', 'QUOTATION', 'BOM', 'BOQ', 'CUSTOMERS', 'GENERIC']).map((t) => (
                      <option key={t} value={t}>{t.replace(/_/g, ' ')}</option>
                    ))}
                  </select>

                  {previewData.worksheets?.length > 0 && (
                    <select
                      aria-label="Worksheet Selector"
                      className="form-select"
                      style={{ width: 180, height: 32, fontSize: 12 }}
                      value={selectedSheet}
                      onChange={(e) => {
                        setSelectedSheet(e.target.value);
                        runPreview(tab === 'google' ? 'google' : 'file', { sheetName: e.target.value, headerRow: undefined });
                      }}
                    >
                      {previewData.worksheets.map((w) => (
                        <option key={w.name} value={w.name}>
                          {w.name} {w.isHidden ? '(Hidden)' : ''} [{w.layoutType}]
                        </option>
                      ))}
                    </select>
                  )}

                  <input
                    type="number"
                    min={1}
                    max={50}
                    className="form-input"
                    style={{ width: 95, height: 32, fontSize: 12 }}
                    placeholder="Header row"
                    title="Override Header Row"
                    value={headerRowOverride}
                    onChange={(e) => setHeaderRowOverride(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => runPreview(tab === 'google' ? 'google' : 'file', { headerRow: headerRowOverride })}
                  >
                    Apply Row
                  </button>
                </div>
              </div>

              {previewData.validationWarnings?.length > 0 && (
                <div style={{ marginTop: 10, padding: '8px 12px', borderRadius: 8, background: 'var(--warning-bg)', color: 'var(--warning)', fontSize: 12 }}>
                  {previewData.validationWarnings.map((w, idx) => (
                    <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <AlertTriangle size={13} /> <span>{w}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* DEDICATED QUOTATION PREVIEW */}
          {isQuotationMode && (
            <div style={{ display: 'grid', gap: 16 }}>
              {/* Customer Info Card & Financial Summary */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 14 }}>
                <div className="card" style={{ border: '1px solid #E5E0D5', padding: 14 }}>
                  <h4 style={{ margin: '0 0 10px', fontSize: 14 }}>Customer & Quotation Master Data</h4>
                  <div style={{ display: 'grid', gap: 6, fontSize: 12.5 }}>
                    <div><strong>Customer Name:</strong> {q.masterData.customerName || '—'}</div>
                    <div><strong>Mobile:</strong> {q.masterData.mobile || '—'}</div>
                    <div><strong>Address:</strong> {q.masterData.address || '—'}</div>
                    <div><strong>Quotation No:</strong> {q.masterData.quotationNumber || '—'} {q.masterData.revision !== '' ? `(Rev ${q.masterData.revision})` : ''}</div>
                    <div><strong>Quotation Date:</strong> {q.masterData.quotationDate || '—'} | <strong>Enquiry Date:</strong> {q.masterData.enquiryDate || '—'}</div>
                    <div><strong>Location / Category:</strong> {q.masterData.location || '—'} · {q.masterData.category || '—'}</div>
                  </div>
                </div>

                <div className="card" style={{ border: '1px solid #E5E0D5', padding: 14 }}>
                  <h4 style={{ margin: '0 0 10px', fontSize: 14 }}>Quotation Financial Summary</h4>
                  <div style={{ display: 'grid', gap: 6, fontSize: 12.5 }}>
                    <div><strong>Sections / Line Items:</strong> {q.summary.sectionCount} sections · {q.summary.itemCount} items</div>
                    <div><strong>Subtotal:</strong> {formatINR(q.summary.subtotal)}</div>
                    <div><strong>Discount:</strong> {formatINR(q.summary.discount)}</div>
                    <div style={{ fontSize: 14 }}><strong>Final Quoted (Before GST):</strong> {formatINR(q.summary.finalBeforeGst)}</div>
                    <div><strong>GST Applicability:</strong> {q.summary.gstNote}</div>
                    <div>
                      <span className={`badge ${q.summary.reconciliationPassed ? 'badge-success' : 'badge-danger'}`}>
                        {q.summary.reconciliationPassed ? 'Totals Reconciled' : 'Reconciliation Mismatch Flagged'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Section Subtotals Strip */}
              {q.table.sections.length > 0 && (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {q.table.sections.map((s) => (
                    <div key={s.name} style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--white)', fontSize: 12 }}>
                      <strong>{s.name}:</strong> {formatINR(s.effectiveSubtotal)} ({s.itemCount})
                    </div>
                  ))}
                </div>
              )}

              {/* Detailed Line Items Table */}
              <div className="card" style={{ border: '1px solid #E5E0D5', padding: 0 }}>
                <div style={{ padding: '10px 14px', background: '#F7F5F0', borderBottom: '1px solid #E5E0D5', fontWeight: 700, fontSize: 13 }}>
                  Quotation Line Items (Sheet: {q.table.sheetName} · Header Row {q.table.headerRowNumber})
                </div>
                <div style={{ overflowX: 'auto', maxHeight: 280 }}>
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Row</th>
                        <th>Room / Section</th>
                        <th>Item Description</th>
                        <th>Dimensions</th>
                        <th>Qty</th>
                        <th>Rate</th>
                        <th>Amount</th>
                        <th>Sheet</th>
                      </tr>
                    </thead>
                    <tbody>
                      {q.table.items.map((it, idx) => (
                        <tr key={idx}>
                          <td>{it.excelRowNumber}</td>
                          <td><strong>{it.roomSection}</strong></td>
                          <td>{it.itemDescription}</td>
                          <td>{it.lengthFt || it.heightFt ? `${formatCellVal(it.lengthFt)} × ${formatCellVal(it.heightFt)}` : '—'}</td>
                          <td>{formatCellVal(it.quantity)}</td>
                          <td>{formatCellVal(it.rate)}</td>
                          <td>{typeof it.amount === 'number' ? formatINR(it.amount) : formatCellVal(it.amount)}</td>
                          <td>{it.sourceSheet}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Additional Items & Add-Ons Table */}
              {(q.additionalItems.length > 0 || q.addOns.length > 0 || q.reviewItems.length > 0) && (
                <div className="card" style={{ border: '1px solid #E5E0D5', padding: 0 }}>
                  <div style={{ padding: '10px 14px', background: '#F7F5F0', borderBottom: '1px solid #E5E0D5', fontWeight: 700, fontSize: 13 }}>
                    Additional Scope, Add-Ons & Ambiguous Cells (Not Auto-Added to Quotation Total)
                  </div>
                  <div style={{ overflowX: 'auto', maxHeight: 220 }}>
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Item / Value</th>
                          <th>Status</th>
                          <th>Source Sheet</th>
                          <th>Row</th>
                          <th>Review Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {[...q.additionalItems, ...q.addOns].map((a, idx) => (
                          <tr key={`a-${idx}`}>
                            <td>{a.item}</td>
                            <td>{a.status}</td>
                            <td>{a.sourceSheet}</td>
                            <td>{a.excelRowNumber}</td>
                            <td><span className="badge badge-warning">{a.reviewStatus}</span></td>
                          </tr>
                        ))}
                        {q.reviewItems.map((rev, idx) => (
                          <tr key={`r-${idx}`} style={{ background: 'var(--danger-bg)' }}>
                            <td><strong>Unlabeled Numeric: {rev.rawText}</strong> ({rev.cell})</td>
                            <td>{rev.reason}</td>
                            <td>{rev.sourceSheet}</td>
                            <td>{rev.rowNumber}</td>
                            <td><span className="badge badge-danger">{rev.reviewStatus}</span></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Separate Quotation Import Actions */}
              <div className="card" style={{ border: '1px solid #E5E0D5', padding: 14, display: 'grid', gap: 10 }}>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                  <input
                    type="email"
                    className="form-input"
                    style={{ width: 240, height: 34, fontSize: 12.5 }}
                    placeholder="Customer email (required only for Portal account)"
                    value={customerEmailInput}
                    onChange={(e) => setCustomerEmailInput(e.target.value)}
                  />
                  {projects.length > 0 && (
                    <select
                      className="form-select"
                      style={{ width: 240, height: 34, fontSize: 12.5 }}
                      value={targetProjectId}
                      onChange={(e) => setTargetProjectId(e.target.value)}
                    >
                      <option value="">Target Project (for Draft/BOQ)</option>
                      {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button type="button" className="btn btn-primary btn-sm" disabled={importing} onClick={() => runQuotationCommit('CRM_LEAD')}>
                    <FileCheck size={14} /> Import as CRM Lead
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" disabled={importing} onClick={() => runQuotationCommit('CUSTOMER')}>
                    Import as Customer
                  </button>
                  <button type="button" className="btn btn-bronze btn-sm" disabled={importing || !targetProjectId} onClick={() => runQuotationCommit('DRAFT_QUOTATION')}>
                    Save as Draft Quotation
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" disabled={importing || !targetProjectId} onClick={() => runQuotationCommit('BOM_BOQ')}>
                    Import as BOM/BOQ Data
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
                    Cancel Import
                  </button>
                </div>
              </div>
            </div>
          )}

          {isSheetPreviewMode && (
            <div className="card" style={{ border: '1px solid #E5E0D5', padding: 0 }}>
              <div role="status" style={{ padding: 14, background: 'var(--warning-bg)', color: 'var(--warning)', fontSize: 13 }}>
                This sheet is classified as {previewData.effectiveType.replace(/_/g, ' ')}. Its rows are shown as spreadsheet data, not leads.
                To import contacts, select a lead worksheet or upload a file with name and email or phone columns.
                If this sheet contains contacts, choose CRM LEADS above and map its contact columns.
              </div>
              <div style={{ padding: '12px 16px', fontWeight: 700 }}>
                {previewData.totalRows} row(s) in sheet "{previewData.sheetName}" (Header row {previewData.headerRow})
              </div>
              <div style={{ overflow: 'auto', maxHeight: 340 }}>
                <table className="data-table">
                  <thead><tr><th>Row</th>{(previewData.headers || []).map((header, i) => <th key={`${header}-${i}`}>{header}</th>)}</tr></thead>
                  <tbody>
                    {(previewData.rawRows || []).map((row, i) => (
                      <tr key={row.__excelRow || i}>
                        <td>{row.__excelRow || i + previewData.headerRow + 1}</td>
                        {(previewData.headers || []).map((header, col) => <td key={`${header}-${col}`}>{formatCellVal(row[header])}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TABULAR CRM LEADS / GENERIC PREVIEW */}
          {isLeadMode && (
            <div className="card" style={{ border: '1px solid #E5E0D5', padding: 0 }}>
              {/* Manual Field Mapping Bar */}
              {previewData.headers?.length > 0 && (
                <div style={{ padding: '10px 14px', borderBottom: '1px solid #E5E0D5', background: '#FCFBF9' }}>
                  <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>Column Field Mapping (Optional Override)</div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {previewData.headers.map((h) => (
                      <label key={h} style={{ fontSize: 11.5, display: 'flex', flexDirection: 'column', gap: 2 }}>
                        <span style={{ color: 'var(--text-subtle)' }}>{h}</span>
                        <select
                          className="form-select"
                          style={{ height: 30, fontSize: 11.5, width: 155 }}
                          value={customMappings[h] || ''}
                          onChange={(e) => {
                            const next = { ...customMappings, [h]: e.target.value };
                            setCustomMappings(next);
                            runPreview(tab === 'google' ? 'google' : 'file', { mappings: next });
                          }}
                        >
                          <option value="">
                            {fieldLabel(autoMappingForHeader(h, previewData.headerAliases))}
                          </option>
                          {LEAD_TARGET_FIELDS.filter((f) => f.value !== '').map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
                        </select>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <div style={{ padding: '12px 16px', background: '#F7F5F0', borderBottom: '1px solid #E5E0D5', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                <div>
                  <strong>{previewData.totalRows} row(s)</strong> in sheet "{previewData.sheetName}" (Header row {previewData.headerRow})
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => runLeadCommit(false)} disabled={importing}>
                    <CheckCircle2 size={14} /> {importing ? 'Importing...' : 'Import Selected'}
                  </button>
                  <button type="button" className="btn btn-bronze btn-sm" onClick={() => runLeadCommit(true)} disabled={importing}>
                    Import All Valid
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>Cancel</button>
                </div>
              </div>

              <div style={{ overflowX: 'auto', maxHeight: 340 }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Select</th>
                      <th>Row</th>
                      <th>Name</th>
                      <th>Email</th>
                      <th>Phone</th>
                      <th>City</th>
                      <th>Budget</th>
                      <th>Status / Validation</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(previewData.rows || []).map((r) => (
                      <tr key={r.rowIndex}>
                        <td>
                          <input
                            type="checkbox"
                            disabled={!r.isValid}
                            checked={Boolean(selectedRows[r.rowIndex])}
                            onChange={(e) => setSelectedRows((prev) => ({ ...prev, [r.rowIndex]: e.target.checked }))}
                          />
                        </td>
                        <td>{r.excelRowNumber}</td>
                        <td><strong>{r.name || '—'}</strong></td>
                        <td>{r.email || '—'}</td>
                        <td>{r.phone || '—'}</td>
                        <td>{r.city || '—'}</td>
                        <td>{r.budget > 0 ? formatINR(r.budget) : '—'}</td>
                        <td>
                          {!r.isValid ? (
                            <span className="badge badge-danger">Missing: {(r.missingFields || []).join(', ')}</span>
                          ) : r.duplicateMatch ? (
                            <span className="badge badge-warning">Duplicate ({r.duplicateMatch.stage})</span>
                          ) : (
                            <span className="badge badge-success">Valid</span>
                          )}
                        </td>
                        <td>
                          <select
                            aria-label={`Import action for ${r.name || `row ${r.excelRowNumber}`}`}
                            className="form-select"
                            style={{ height: 32, minWidth: 150, fontSize: 11.5, padding: '4px 28px 4px 8px' }}
                            value={rowActions[r.rowIndex] || 'CREATE_NEW'}
                            onChange={(e) => setRowActions((prev) => ({ ...prev, [r.rowIndex]: e.target.value }))}
                          >
                            <option value="CREATE_NEW">Create New Lead</option>
                            {r.duplicateMatch && <option value="UPDATE_EXISTING">Update Existing Lead</option>}
                            <option value="SKIP">Skip Row</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
