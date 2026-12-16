import React from 'react';
import { CheckCircle2, AlertTriangle, Info, X, Layers } from 'lucide-react';

export const formatINR = (val) => `₹${Math.round(Number(val || 0)).toLocaleString('en-IN')}`;

export function StatusBadge({ status }) {
  const s = String(status || 'NEW').toUpperCase();
  let cls = 'badge-neutral';
  if (['APPROVED', 'COMPLETED', 'HANDOVER', 'PAID', 'ACTIVE', 'RECEIVED', 'CONVERTED', 'LOCKED'].includes(s)) cls = 'badge-success';
  else if (['DESIGN', 'DESIGN_IN_PROGRESS', 'DESIGN_APPROVAL', 'SUBMITTED', 'QUALIFIED', 'SITE_VISIT'].includes(s)) cls = 'badge-bronze';
  else if (['PROPOSAL', 'PROPOSAL_SENT', 'SENT', 'DUE', 'PENDING', 'IN_REVISION', 'ISSUED', 'ESTIMATION', 'OPEN'].includes(s)) cls = 'badge-warning';
  else if (['EXECUTION', 'IN_PROGRESS', 'INSTALLATION', 'REQUIREMENT_GATHERING', 'ENQUIRY', 'NEW'].includes(s)) cls = 'badge-info';
  else if (['REJECTED', 'OVERDUE', 'BLOCKED', 'LOST', 'INACTIVE', 'CANCELLED'].includes(s)) cls = 'badge-danger';

  return <span className={`badge ${cls}`}>{s.replace(/_/g, ' ')}</span>;
}

export function PageHeader({ title, subtitle, actions }) {
  return (
    <div className="page-header">
      <div>
        <h1 className="page-title">{title}</h1>
        {subtitle && <p className="page-subtitle">{subtitle}</p>}
      </div>
      {actions && <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>{actions}</div>}
    </div>
  );
}

export function StatCard({ label, value, meta, icon: Icon, accent = 'default', onClick }) {
  const bg = accent === 'bronze' ? 'var(--bronze-soft)' : accent === 'sage' ? 'var(--sage-soft)' : 'var(--light-grey)';
  const fg = accent === 'bronze' ? 'var(--bronze-dark)' : accent === 'sage' ? '#525B47' : 'var(--charcoal)';

  return (
    <div className="stat-card" onClick={onClick} style={{ cursor: onClick ? 'pointer' : 'default' }}>
      <div className="stat-card-top">
        <span className="stat-label">{label}</span>
        {Icon && (
          <div className="stat-icon-wrap" style={{ background: bg, color: fg }}>
            <Icon size={18} />
          </div>
        )}
      </div>
      <div className="stat-value num">{value}</div>
      {meta && <div className="stat-meta">{meta}</div>}
    </div>
  );
}

export function EmptyState({ icon: Icon = Layers, title, description, action }) {
  return (
    <div className="card" style={{ textAlign: 'center', padding: '48px 24px' }}>
      <div
        style={{
          width: 48,
          height: 48,
          borderRadius: 12,
          background: 'var(--light-grey)',
          color: 'var(--text-subtle)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          margin: '0 auto 14px'
        }}
      >
        <Icon size={22} />
      </div>
      <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: 16, fontWeight: 700, color: 'var(--charcoal)', marginBottom: 6 }}>
        {title}
      </h3>
      <p style={{ fontSize: 13.5, color: 'var(--text-subtle)', maxWidth: 420, margin: '0 auto 18px' }}>
        {description}
      </p>
      {action}
    </div>
  );
}

export function ToastNotification({ toast, onDismiss }) {
  if (!toast) return null;
  return (
    <div className="toast-banner" role="status">
      {toast.type === 'error' ? <AlertTriangle size={17} color="#F87171" /> : toast.type === 'info' ? <Info size={17} color="#A88A63" /> : <CheckCircle2 size={17} color="#6EE7B7" />}
      <span>{toast.message}</span>
      <button onClick={onDismiss} style={{ background: 'none', border: 'none', color: '#B8A995', cursor: 'pointer', marginLeft: 8, display: 'flex' }}>
        <X size={15} />
      </button>
    </div>
  );
}

export function ConfirmDialog({ isOpen, title, message, confirmLabel = 'Confirm', danger = false, onConfirm, onCancel }) {
  if (!isOpen) return null;
  return (
    <div className="modal-overlay" onClick={onCancel}>
      <div className="modal-content" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: 16, fontWeight: 700 }}>{title}</h3>
          <button className="btn-icon" onClick={onCancel}><X size={15} /></button>
        </div>
        <div className="modal-body">
          <p style={{ fontSize: 14, color: 'var(--text-muted)' }}>{message}</p>
        </div>
        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onCancel}>Cancel</button>
          <button
            className="btn btn-primary"
            style={danger ? { background: 'var(--danger)' } : undefined}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
