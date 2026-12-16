import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Bot, Send, Sparkles, X, Plus, History, AlertCircle, MessageSquare, FileSpreadsheet,
  Database, Upload, RefreshCw, Trash2, Eye, CheckCircle2, Search, FileText,
  Download, Image as ImageIcon, ArrowUpRight, Pencil, ArrowUp
} from 'lucide-react';
import { PageHeader, StatusBadge } from '../components/UI';
import SheetImportModal from '../components/SheetImportModal';

const API_BASE = import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://localhost:4000' : '');

function makeWelcomeMessage(userName) {
  return `Hello ${userName || 'there'}! I am DEZINE STREET AI.

How can I help you today? I can:
• Generate & download your Work Order PDF, Quotation PDF, BOQ/BOM PDF, or 12-Sheet Excel Workbook (.xlsx)
• Show 3D Interior Design & Floor Plan images
• Calculate plywood, laminate, kitchen BOQ & budget optimizations
• Retrieve your project documents and specifications`;
}

function ChatAttachmentImage({ att }) {
  const [src, setSrc] = useState(att.requiresAuth === false ? `${API_BASE}${att.url}` : '');
  useEffect(() => {
    if (att.requiresAuth === false) {
      setSrc(`${API_BASE}${att.url}`);
      return;
    }
    let objUrl = '';
    const token = localStorage.getItem('token');
    fetch(`${API_BASE}${att.url}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
      .then((r) => (r.ok ? r.blob() : null))
      .then((blob) => {
        if (blob) {
          objUrl = URL.createObjectURL(blob);
          setSrc(objUrl);
        }
      })
      .catch(() => {});
    return () => { if (objUrl) URL.revokeObjectURL(objUrl); };
  }, [att.url, att.requiresAuth]);

  if (!src) return null;
  return (
    <img
      src={src}
      alt={att.title}
      style={{ width: '100%', maxHeight: 200, objectFit: 'cover', borderRadius: 8, marginBottom: 8, border: '1px solid var(--border)' }}
    />
  );
}

const QUICK_QUESTIONS = [
  'Calculate the complete kitchen BOQ.',
  'Compare basic, standard and premium packages.',
  'Suggest materials for the master bedroom wardrobe.',
  'Calculate the plywood and laminate requirements.',
  'What is the estimated cost of the entire project?',
  'Reduce the project cost to fit the customer budget.',
  'Give me the work order PDF, Excel sheet & 3D image to download.'
];

const KNOWLEDGE_ADMIN_ROLES = new Set([
  'SUPER_ADMIN', 'BUSINESS_ADMIN', 'ADMIN', 'STUDIO_MANAGER', 'PROJECT_MANAGER', 'DESIGNER', 'ESTIMATOR'
]);
const REVISION_ROLES = new Set(['SUPER_ADMIN', 'ADMIN', 'DESIGNER', 'ESTIMATOR', 'PROJECT_MANAGER']);

export default function AIAssistantPage({ user, projects = [], api, permissions, notify, onRefresh, compact = false, onClose }) {
  const [activeTab, setActiveTab] = useState('chat'); // chat | knowledge
  const [selectedProjectId, setSelectedProjectId] = useState(projects[0]?.id || '');
  const [sessionId, setSessionId] = useState(null);
  const [sessions, setSessions] = useState([]);
  const [showHistory, setShowHistory] = useState(false);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [error, setError] = useState('');
  const [chat, setChat] = useState([{ sender: 'assistant', text: makeWelcomeMessage(user?.name), sources: [], attachments: [] }]);
  const [downloadingId, setDownloadingId] = useState('');
  const [showImport, setShowImport] = useState(false);
  const [importNotice, setImportNotice] = useState(null);
  const messagesEndRef = useRef(null);

  // Admin Knowledge Base state
  const isKnowledgeStaff = KNOWLEDGE_ADMIN_ROLES.has(user?.role);
  const isAdmin = ['SUPER_ADMIN', 'BUSINESS_ADMIN', 'ADMIN'].includes(user?.role);
  const canImportLeads = isAdmin || permissions?.leads?.actions?.some((action) => action === 'CREATE' || action === 'MANAGE');
  const [docs, setDocs] = useState([]);
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [uploadProjectId, setUploadProjectId] = useState('');
  const [docPreview, setDocPreview] = useState(null);
  const [retrievalQuery, setRetrievalQuery] = useState('');
  const [retrievalResults, setRetrievalResults] = useState(null);
  const [kbMessage, setKbMessage] = useState('');

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chat, loading]);

  useEffect(() => {
    if (projects.length > 0 && (!selectedProjectId || !projects.some((p) => p.id === selectedProjectId))) {
      setSelectedProjectId(projects[0].id);
    } else if (projects.length === 0 && selectedProjectId) {
      setSelectedProjectId('');
    }
  }, [projects, selectedProjectId]);

  const loadSessions = useCallback(async () => {
    if (!api) return;
    setLoadingHistory(true);
    try {
      const list = await api('/api/ai/sessions');
      setSessions(Array.isArray(list) ? list : []);
    } catch {
      // ignore background error
    } finally {
      setLoadingHistory(false);
    }
  }, [api]);

  const loadDocuments = useCallback(async () => {
    if (!api || !isKnowledgeStaff) return;
    setLoadingDocs(true);
    try {
      const list = await api('/api/ai/documents');
      setDocs(Array.isArray(list) ? list : []);
    } catch {
      // ignore
    } finally {
      setLoadingDocs(false);
    }
  }, [api, isKnowledgeStaff]);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  useEffect(() => {
    if (activeTab === 'knowledge') {
      loadDocuments();
    }
  }, [activeTab, loadDocuments]);

  const startNewChat = (nextProjectId = selectedProjectId) => {
    setSessionId(null);
    setError('');
    setMessage('');
    setChat([{ sender: 'assistant', text: makeWelcomeMessage(user?.name), sources: [], attachments: [] }]);
    if (nextProjectId !== selectedProjectId) {
      setSelectedProjectId(nextProjectId);
    }
  };

  const handleProjectChange = (e) => {
    startNewChat(e.target.value);
  };

  const handleSelectSession = async (sess) => {
    setError('');
    setLoadingHistory(true);
    try {
      const full = await api(`/api/ai/sessions/${sess.id}`);
      setSessionId(full.id);
      setSelectedProjectId(full.projectId || '');
      const restored = (full.messages || []).map((m) => ({
        sender: m.role === 'user' ? 'user' : 'assistant',
        text: m.content,
        provider: m.provider,
        model: m.model,
        sources: Array.isArray(m.sources) ? m.sources : [],
        attachments: Array.isArray(m.attachments) ? m.attachments : []
      }));
      setChat(restored.length ? restored : [{ sender: 'assistant', text: makeWelcomeMessage(user?.name), sources: [], attachments: [] }]);
      if (compact) setShowHistory(false);
    } catch (err) {
      setError(err.message || 'Unable to load conversation.');
    } finally {
      setLoadingHistory(false);
    }
  };

  const handleSend = async (customText) => {
    const raw = typeof customText === 'string' ? customText : message;
    const trimmed = raw.trim();
    if (!trimmed || loading) return;

    setError('');
    if (typeof customText !== 'string') setMessage('');
    setChat((prev) => [...prev, { sender: 'user', text: trimmed }]);
    setLoading(true);

    try {
      const payload = {
        message: trimmed,
        ...(selectedProjectId ? { projectId: selectedProjectId } : {}),
        ...(sessionId ? { sessionId } : {})
      };
      const res = await api('/api/ai/chat', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      if (res.sessionId) setSessionId(res.sessionId);
      setChat((prev) => [
        ...prev,
        {
          sender: 'assistant',
          text: res.reply,
          provider: res.provider,
          model: res.model,
          sources: Array.isArray(res.sources) ? res.sources : [],
          attachments: Array.isArray(res.attachments) ? res.attachments : []
        }
      ]);
      loadSessions();
    } catch (err) {
      setError(err.message || 'Failed to reach DEZINE STREET AI. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadAttachment = async (att) => {
    setDownloadingId(att.id);
    setError('');
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_BASE}${att.url}`, {
        method: att.method || 'GET',
        headers: {
          ...(att.method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
          ...(token && att.requiresAuth !== false ? { Authorization: `Bearer ${token}` } : {})
        },
        ...(att.method === 'POST' && att.body ? { body: JSON.stringify(att.body) } : {})
      });
      if (!res.ok) throw new Error('Unable to download file.');
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = att.fileName || 'deliverable';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(blobUrl);
      if (notify) notify(`Downloaded ${att.fileName || att.title}`);
    } catch (err) {
      setError(err.message || 'Download failed.');
    } finally {
      setDownloadingId('');
    }
  };

  const handleKnowledgeUpload = (e, projectId, fromChat = false) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setUploadingDoc(true);
    setKbMessage('');
    setError('');
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const res = await api('/api/ai/documents/upload', {
          method: 'POST',
          body: JSON.stringify({
            fileName: file.name,
            base64Data: String(reader.result || ''),
            mimeType: file.type || '',
            projectId: projectId || null,
            autoProcess: true
          })
        });
        const status = res.status === 'INDEXED' && projectId
          ? 'Indexed for the selected project.'
          : res.status === 'INDEXED'
            ? 'Indexed but unassigned; associate it with a project in the Knowledge Base before using it in chat.'
            : `Status: ${res.status}. Review it in the Knowledge Base before relying on it.`;
        const resultMessage = `Uploaded "${res.originalFileName}". ${status}`;
        setKbMessage(resultMessage);
        if (fromChat) {
          setChat((prev) => [...prev, { sender: 'assistant', text: resultMessage, sources: [] }]);
        }
        loadDocuments();
      } catch (err) {
        setError(err.message || 'Upload failed.');
      } finally {
        setUploadingDoc(false);
      }
    };
    reader.onerror = () => {
      setError('Could not read the selected file.');
      setUploadingDoc(false);
    };
    reader.readAsDataURL(file);
  };

  const handlePreviewDoc = async (docId) => {
    try {
      const data = await api(`/api/ai/documents/${docId}/preview`);
      setDocPreview(data);
    } catch (err) {
      setError(err.message || 'Could not load document preview.');
    }
  };

  const handleConfirmDoc = async (docId, projectId, isSharedLibrary = false) => {
    try {
      await api(`/api/ai/documents/${docId}/confirm-project`, {
        method: 'POST',
        body: JSON.stringify({ projectId: projectId || null, isSharedLibrary, markIndexed: true })
      });
      setKbMessage('Document association confirmed and indexed.');
      setDocPreview(null);
      loadDocuments();
    } catch (err) {
      setError(err.message || 'Confirmation failed.');
    }
  };

  const handleRetryProcess = async (docId) => {
    try {
      await api(`/api/ai/documents/${docId}/process`, { method: 'POST', body: '{}' });
      setKbMessage('Document re-processed.');
      loadDocuments();
    } catch (err) {
      setError(err.message || 'Re-processing failed.');
    }
  };

  const handleDeleteDoc = async (doc) => {
    if (!window.confirm(`Delete "${doc.originalFileName}" from the AI Knowledge Base?`)) return;
    try {
      await api(`/api/ai/documents/${doc.id}`, { method: 'DELETE' });
      setKbMessage(`Deleted "${doc.originalFileName}".`);
      if (docPreview?.id === doc.id) setDocPreview(null);
      loadDocuments();
    } catch (err) {
      setError(err.message || 'Delete failed.');
    }
  };

  const handleRetrievalTest = async () => {
    if (!retrievalQuery.trim()) return;
    try {
      const res = await api('/api/ai/knowledge/test', {
        method: 'POST',
        body: JSON.stringify({
          query: retrievalQuery.trim(),
          projectId: selectedProjectId || null,
          includeNeedsReview: true
        })
      });
      setRetrievalResults(res);
    } catch (err) {
      setError(err.message || 'Retrieval test failed.');
    }
  };

  const historySidebar = (
    <div className="ai-history-panel" style={compact ? { height: '100%', borderRadius: 0, border: 'none' } : undefined}>
      <div style={{ padding: '14px 14px 10px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--ivory)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 700, color: 'var(--charcoal)' }}>
          <History size={15} /> Conversations
        </div>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => startNewChat()} title="Start a new conversation">
          <Plus size={13} /> New Chat
        </button>
      </div>
      <div className="ai-history-list">
        {loadingHistory && sessions.length === 0 && (
          <div style={{ fontSize: 12, color: 'var(--text-subtle)', padding: 10 }}>Loading history...</div>
        )}
        {!loadingHistory && sessions.length === 0 && (
          <div style={{ fontSize: 12, color: 'var(--text-subtle)', padding: 10 }}>
            No saved conversations yet. Start chatting to build your history.
          </div>
        )}
        {sessions.map((s) => (
          <button
            type="button"
            key={s.id}
            onClick={() => handleSelectSession(s)}
            className={`ai-history-item ${sessionId === s.id ? 'active' : ''}`}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 600, marginBottom: 2 }}>
              <MessageSquare size={12} color="var(--bronze-dark)" style={{ flexShrink: 0 }} />
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.title}</span>
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-subtle)' }}>
              {s.messageCount || 0} msgs · {new Date(s.updatedAt).toLocaleDateString()}
            </div>
          </button>
        ))}
      </div>
    </div>
  );

  const chatCard = (
    <div className="ai-chat-card" style={compact ? { height: '100%', border: 'none', borderRadius: 0 } : undefined}>
      <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, background: 'var(--ivory)', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ width: 32, height: 32, borderRadius: '50%', background: 'var(--charcoal)', color: 'var(--bronze)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <Bot size={16} />
          </div>
          <div>
            <strong style={{ fontSize: 13.5, color: 'var(--charcoal)' }}>DEZINE STREET AI</strong>
            <div style={{ fontSize: 11, color: 'var(--text-subtle)' }}>
              Context-Aware Interior Design, Tool Calling & RAG Agent · {user?.role}
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {compact && projects.length > 0 && (
            <select
              aria-label="Select project context"
              className="form-select"
              style={{ width: 150, height: 32, fontSize: 12 }}
              value={selectedProjectId}
              onChange={handleProjectChange}
            >
              <option value="">General</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          )}
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowHistory((v) => !v)} title="Toggle conversation history">
            <History size={13} /> {compact ? '' : 'History'}
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => startNewChat()} title="New Chat">
            <Plus size={13} /> {compact ? '' : 'New Chat'}
          </button>
          {onClose && (
            <button type="button" className="btn-icon" style={{ width: 30, height: 30 }} onClick={onClose} aria-label="Close AI Assistant">
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="ai-error-banner" role="alert">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <AlertCircle size={15} />
            <span>{error}</span>
          </div>
          <button type="button" onClick={() => setError('')} style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', fontWeight: 700 }}>
            ×
          </button>
        </div>
      )}

      {compact && showHistory ? (
        historySidebar
      ) : (
        <>
          <div className="ai-messages-container">
            {compact && chat.length === 1 && chat[0].sender === 'assistant' ? (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', padding: '18px 12px 8px' }}>
                <div
                  style={{
                    width: 64,
                    height: 64,
                    borderRadius: 18,
                    background: 'radial-gradient(circle at 35% 30%, #87A96B 0%, #5A3E2B 68%, #3F2B1D 100%)',
                    boxShadow: '0 10px 26px rgba(90, 62, 43, 0.34)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    marginBottom: 18
                  }}
                >
                  <span style={{ width: 6, height: 14, borderRadius: 4, background: '#FFFFFF', display: 'inline-block' }} />
                  <span style={{ width: 6, height: 14, borderRadius: 4, background: '#FFFFFF', display: 'inline-block' }} />
                </div>
                <h2 style={{ fontSize: 22, fontWeight: 700, color: '#0F172A', margin: '0 0 18px', lineHeight: 1.25 }}>
                  Hi! How can I<br />help you today?
                </h2>
                <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {[
                    { icon: ArrowUpRight, label: 'Help me find what I need', prompt: 'Help me find what I need: show my project BOQ, work order PDF, and 12-sheet Excel workbook.' },
                    { icon: Pencil, label: 'Build my interior design from description', prompt: 'Build my interior design from description using the Mr. Sanjay design document (TV unit, kitchen, bedrooms, laminates & 3D renders).' },
                    { icon: Bot, label: 'Get an AI expert for my interior project', prompt: 'Get an AI expert recommendation for my interior project: compare Basic, Standard, and Premium packages and suggest cost optimizations.' }
                  ].map((opt) => {
                    const OptIcon = opt.icon;
                    return (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => handleSend(opt.prompt)}
                        style={{
                          width: '100%',
                          padding: '12px 14px',
                          borderRadius: 12,
                          border: '1px solid #E2E8F0',
                          background: '#F8FAFC',
                          color: '#0F172A',
                          fontSize: 13.5,
                          fontWeight: 500,
                          display: 'flex',
                          alignItems: 'center',
                          gap: 10,
                          cursor: 'pointer',
                          textAlign: 'left'
                        }}
                      >
                        <OptIcon size={16} color="#5A3E2B" style={{ flexShrink: 0 }} />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              chat.map((m, i) => (
              <div key={i} className={`ai-bubble ${m.sender}`}>
                <div style={{ whiteSpace: 'pre-wrap' }}>{m.text}</div>
                {m.sender === 'assistant' && m.attachments?.length > 0 && (
                  <div style={{ marginTop: 12, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 10 }}>
                    {m.attachments.map((att) => (
                      <div
                        key={att.id}
                        data-testid={`ai-attachment-${att.kind}`}
                        style={{
                          padding: 10,
                          borderRadius: 10,
                          background: 'var(--ivory)',
                          border: '1px solid var(--border-strong)',
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: 'space-between',
                          gap: 6
                        }}
                      >
                        {att.kind === 'image' && <ChatAttachmentImage att={att} />}
                        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                          {att.kind === 'excel' ? (
                            <FileSpreadsheet size={18} color="#059669" style={{ flexShrink: 0, marginTop: 2 }} />
                          ) : att.kind === 'image' ? (
                            <ImageIcon size={18} color="#1D4ED8" style={{ flexShrink: 0, marginTop: 2 }} />
                          ) : (
                            <FileText size={18} color="#10233E" style={{ flexShrink: 0, marginTop: 2 }} />
                          )}
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--charcoal)', wordBreak: 'break-word' }}>{att.title}</div>
                            {att.subtitle && <div style={{ fontSize: 11, color: 'var(--text-subtle)' }}>{att.subtitle}</div>}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          style={{ width: '100%', justifyContent: 'center', marginTop: 4 }}
                          disabled={downloadingId === att.id}
                          onClick={() => handleDownloadAttachment(att)}
                        >
                          <Download size={13} /> {downloadingId === att.id ? 'Downloading...' : `Download ${att.kind.toUpperCase()}`}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                {m.sender === 'assistant' && m.sources?.length > 0 && (
                  <div style={{ marginTop: 10, paddingTop: 8, borderTop: '1px solid var(--border)', display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {m.sources.map((src, sIdx) => (
                      <span
                        key={sIdx}
                        style={{
                          fontSize: 11,
                          padding: '3px 8px',
                          borderRadius: 6,
                          background: 'var(--ivory)',
                          color: 'var(--charcoal)',
                          border: '1px solid var(--border)'
                        }}
                      >
                        <FileText size={10} style={{ marginRight: 4, verticalAlign: 'middle' }} />
                        {src.fileName} · {src.sourceLabel}
                      </span>
                    ))}
                  </div>
                )}
              </div>
              ))
            )}
            {loading && (
              <div className="ai-bubble assistant" aria-live="polite">
                <span style={{ color: 'var(--text-subtle)', fontStyle: 'italic' }}>
                  DEZINE STREET AI is thinking
                  <span className="ai-thinking-dots">
                    <span />
                    <span />
                    <span />
                  </span>
                </span>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {(canImportLeads || isKnowledgeStaff) && (
            <div style={{ padding: '8px 16px 0', display: 'flex', gap: 6, flexWrap: 'wrap', background: 'var(--white)' }}>
              {REVISION_ROLES.has(user?.role) && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => handleSend('/generate bom and boq')}
                  disabled={loading || !selectedProjectId}
                  title={selectedProjectId ? 'Create saved BOM and BOQ revisions for the selected project' : 'Select a project first'}
                >
                  <FileText size={14} /> Generate BOM &amp; BOQ
                </button>
              )}
              {canImportLeads && (
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setImportNotice(null); setShowImport(true); }}>
                  <FileSpreadsheet size={14} /> Import leads
                </button>
              )}
              {isKnowledgeStaff && (
                <label className="btn btn-secondary btn-sm" style={{ cursor: uploadingDoc ? 'wait' : 'pointer' }}>
                  <Upload size={14} /> {uploadingDoc ? 'Uploading...' : 'Upload PDF / Excel'}
                  <input
                    type="file"
                    aria-label="Upload PDF or Excel for AI knowledge"
                    accept=".xlsx,.xls,.csv,.pdf,.png,.jpg,.jpeg,.webp"
                    style={{ display: 'none' }}
                    onChange={(e) => handleKnowledgeUpload(e, selectedProjectId, true)}
                    disabled={uploadingDoc}
                  />
                </label>
              )}
            </div>
          )}
          <div style={{ padding: '12px 16px 8px', borderTop: '1px solid var(--border)', background: 'var(--white)' }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', border: '1px solid #CBD5E1', borderRadius: 14, padding: '6px 8px 6px 12px', background: '#FFFFFF' }}>
              <input
                style={{ flex: 1, border: 'none', outline: 'none', fontSize: 13.5, background: 'transparent', color: '#0F172A' }}
                placeholder={compact ? 'Ask anything...' : 'Ask about BOQ, quotations, PDF designs, floor plans, BWP plywood vs HDHMR...'}
                value={message}
                maxLength={2000}
                disabled={loading}
                onChange={(e) => setMessage(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
              />
              <button
                type="button"
                onClick={() => handleSend()}
                disabled={loading || !message.trim()}
                aria-label="Send message"
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: '50%',
                  border: 'none',
                  background: loading || !message.trim() ? '#E5DFD7' : '#87A96B',
                  color: '#FFFFFF',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: loading || !message.trim() ? 'default' : 'pointer',
                  flexShrink: 0
                }}
              >
                <ArrowUp size={16} />
              </button>
            </div>
            <div style={{ textAlign: 'center', fontSize: 11, color: '#94A3B8', marginTop: 6 }}>
              AI can make mistakes. Double-check replies.
            </div>
          </div>
        </>
      )}
    </div>
  );

  const importModal = showImport && createPortal(
    <>
      <SheetImportModal
        api={api}
        projects={projects}
        initialProjectId={selectedProjectId}
        notify={(message, type) => { setImportNotice({ message, type }); if (notify) notify(message, type); }}
        onClose={() => { setShowImport(false); setImportNotice(null); }}
        onImported={onRefresh}
      />
      {importNotice && (
        <div role={importNotice.type === 'error' ? 'alert' : 'status'} style={{ position: 'fixed', zIndex: 1201, top: 16, left: '50%', transform: 'translateX(-50%)', maxWidth: '90vw', padding: '10px 16px', borderRadius: 8, background: 'var(--charcoal)', color: 'white' }}>
          {importNotice.message}
        </div>
      )}
    </>,
    document.body
  );

  if (compact) {
    return <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>{chatCard}{importModal}</div>;
  }

  return (
    <div>
      <PageHeader
        title="DEZINE STREET AI – Smart Design & ERP Assistant"
        subtitle="RAG-powered AI assistant connected to authorized projects, Excel quotations, PDF design proposals, floor plans & ERP modules"
        actions={
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            {isKnowledgeStaff && (
              <div style={{ display: 'flex', gap: 6 }}>
                <button type="button" className={`btn btn-sm ${activeTab === 'chat' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setActiveTab('chat')}>
                  <Bot size={14} /> AI Chat
                </button>
                <button type="button" className={`btn btn-sm ${activeTab === 'knowledge' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setActiveTab('knowledge')}>
                  <Database size={14} /> Knowledge Base
                </button>
              </div>
            )}
            {projects.length > 0 && (
              <select
                aria-label="Select project context"
                className="form-select"
                style={{ width: 220, height: 36 }}
                value={selectedProjectId}
                onChange={handleProjectChange}
              >
                <option value="">General Consultation</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            )}
          </div>
        }
      />

      {activeTab === 'chat' && (
        <>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
            {QUICK_QUESTIONS.map((q) => (
              <button key={q} type="button" className="btn btn-secondary btn-sm" onClick={() => handleSend(q)} disabled={loading}>
                <Sparkles size={12} color="var(--bronze-dark)" /> {q}
              </button>
            ))}
          </div>

          <div className={showHistory ? 'ai-workspace' : undefined}>
            {showHistory && historySidebar}
            {chatCard}
          </div>
        </>
      )}
      {importModal}

      {activeTab === 'knowledge' && isKnowledgeStaff && (
        <div style={{ display: 'grid', gap: 16 }}>
          {kbMessage && (
            <div style={{ padding: '10px 14px', borderRadius: 10, background: 'var(--success-bg)', color: 'var(--success)', fontSize: 13 }}>
              {kbMessage}
            </div>
          )}

          {/* Upload Knowledge Document */}
          <div className="card" style={{ padding: 16 }}>
            <h3 className="card-title" style={{ marginBottom: 8 }}>Upload Knowledge Document (Excel, PDF Design Proposal, Floor Plan Image)</h3>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
              <select className="form-select" style={{ width: 230 }} value={uploadProjectId} onChange={(e) => setUploadProjectId(e.target.value)}>
                <option value="">Unassigned (Requires Admin Review)</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              <label className="btn btn-primary btn-sm" style={{ cursor: 'pointer' }}>
                <Upload size={14} /> {uploadingDoc ? 'Uploading & Indexing...' : 'Choose File (.xlsx, .pdf, .png, .jpg)'}
                <input type="file" accept=".xlsx,.xls,.csv,.pdf,.png,.jpg,.jpeg,.webp" style={{ display: 'none' }} onChange={(e) => handleKnowledgeUpload(e, uploadProjectId)} disabled={uploadingDoc} />
              </label>
              <button type="button" className="btn btn-secondary btn-sm" onClick={loadDocuments} disabled={loadingDocs}>
                <RefreshCw size={14} /> Refresh
              </button>
            </div>
          </div>

          {/* Document Library Table */}
          <div className="card" style={{ padding: 0 }}>
            <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)', fontWeight: 700, fontSize: 13.5 }}>
              Indexed & Review Knowledge Library ({docs.length})
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Document</th>
                    <th>Category</th>
                    <th>Customer / Scope</th>
                    <th>Status</th>
                    <th>Confidence</th>
                    <th>Chunks</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {docs.length === 0 && (
                    <tr><td colSpan={7} style={{ textAlign: 'center', padding: 20, color: 'var(--text-subtle)' }}>No knowledge documents uploaded yet.</td></tr>
                  )}
                  {docs.map((d) => (
                    <tr key={d.id}>
                      <td><strong>{d.originalFileName}</strong> (v{d.version})</td>
                      <td>{d.category}</td>
                      <td>
                        {d.isSharedLibrary ? <span className="badge badge-bronze">Shared Design Library</span> : (d.customerName || (d.projectId ? 'Project Linked' : 'Unassigned'))}
                      </td>
                      <td><StatusBadge status={d.status} /></td>
                      <td>{Math.round((d.extractionConfidence || 0) * 100)}%</td>
                      <td>{d._count?.chunks || 0}</td>
                      <td style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => handlePreviewDoc(d.id)} title="Preview extraction">
                          <Eye size={13} />
                        </button>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleRetryProcess(d.id)} title="Reprocess / Reindex">
                          <RefreshCw size={13} />
                        </button>
                        {isAdmin && (
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleDeleteDoc(d)} title="Delete document">
                            <Trash2 size={13} />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Extraction Preview & Confirmation Drawer */}
          {docPreview && (
            <div className="card" style={{ padding: 16, border: '1px solid var(--bronze)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <h4 style={{ margin: 0 }}>Extraction Preview: {docPreview.originalFileName} ({docPreview.category})</h4>
                <button type="button" className="btn-icon" onClick={() => setDocPreview(null)}><X size={14} /></button>
              </div>
              {docPreview.warnings?.length > 0 && (
                <div style={{ marginBottom: 10, padding: 10, borderRadius: 8, background: 'var(--warning-bg)', color: 'var(--warning)', fontSize: 12 }}>
                  {docPreview.warnings.map((w, i) => <div key={i}>• {w}</div>)}
                </div>
              )}
              <div style={{ fontSize: 12.5, marginBottom: 12 }}>
                <strong>Status:</strong> {docPreview.status} · <strong>Pages:</strong> {docPreview.pageCount} · <strong>Worksheets:</strong> {docPreview.worksheetCount} · <strong>Chunks:</strong> {docPreview.chunks?.length || 0}
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
                <select
                  className="form-select"
                  style={{ width: 240, height: 34 }}
                  value={uploadProjectId || docPreview.projectId || ''}
                  onChange={(e) => setUploadProjectId(e.target.value)}
                >
                  <option value="">Select Project to Associate</option>
                  {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => handleConfirmDoc(docPreview.id, uploadProjectId || docPreview.projectId, false)}>
                  <CheckCircle2 size={13} /> Confirm Project & Index
                </button>
                {isAdmin && (
                  <button type="button" className="btn btn-bronze btn-sm" onClick={() => handleConfirmDoc(docPreview.id, null, true)}>
                    Approve for Anonymised Design Library
                  </button>
                )}
              </div>
              <div style={{ maxHeight: 240, overflowY: 'auto', display: 'grid', gap: 8 }}>
                {(docPreview.chunks || []).slice(0, 12).map((ch) => (
                  <div key={ch.id} style={{ padding: 10, borderRadius: 8, background: 'var(--ivory)', fontSize: 12 }}>
                    <strong>{ch.sourceLabel}</strong>
                    <div style={{ whiteSpace: 'pre-wrap', marginTop: 4 }}>{ch.content}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Retrieval Tester */}
          <div className="card" style={{ padding: 16 }}>
            <h4 style={{ margin: '0 0 8px', fontSize: 14 }}>RAG Retrieval Test</h4>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <input
                className="form-input"
                style={{ flex: 1, minWidth: 240 }}
                placeholder="Test a retrieval query (e.g. Vikram kitchen subtotal, UL 695 laminate, C-222 dimensions)..."
                value={retrievalQuery}
                onChange={(e) => setRetrievalQuery(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleRetrievalTest()}
              />
              <button type="button" className="btn btn-primary btn-sm" onClick={handleRetrievalTest}>
                <Search size={14} /> Test Retrieval
              </button>
            </div>
            {retrievalResults && (
              <div style={{ marginTop: 12, display: 'grid', gap: 8 }}>
                <div style={{ fontSize: 12, color: 'var(--text-subtle)' }}>Found {retrievalResults.matchCount} matching chunk(s):</div>
                {retrievalResults.chunks.map((c) => (
                  <div key={c.chunkId} style={{ padding: 10, borderRadius: 8, border: '1px solid var(--border)', fontSize: 12 }}>
                    <div><strong>{c.fileName}</strong> — {c.sourceLabel} (score: {c.score})</div>
                    <div style={{ whiteSpace: 'pre-wrap', marginTop: 4 }}>{c.content}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
