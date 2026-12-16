import React, { useState } from 'react';
import { X, Bell } from 'lucide-react';

export function CreateProjectModal({ isOpen, onClose, onSubmit, customers = [], properties = [], currentRole, currentUserId }) {
  const [name, setName] = useState('');
  const [propertyType, setPropertyType] = useState('Apartment');
  const [location, setLocation] = useState('Bengaluru');
  const [areaSqft, setAreaSqft] = useState(1200);
  const [budget, setBudget] = useState(950000);
  const [designStyle, setDesignStyle] = useState('Modern Minimalist');
  const [packageTier, setPackageTier] = useState('Standard');
  const [customerId, setCustomerId] = useState(currentRole === 'CUSTOMER' ? currentUserId : customers[0]?.id || '');
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      await onSubmit({ name: name.trim(), propertyType, location: location.trim(), areaSqft: Number(areaSqft), budget: Number(budget), designStyle, packageTier, customerId });
      setName('');
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h3 className="card-title">Initiate New Interior Project</h3>
            <p className="card-subtitle">Creates a workspace with rooms, 2D/3D studio, BOQ & proposal workflow</p>
          </div>
          <button className="btn-icon" onClick={onClose}><X size={15} /></button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            <div className="form-group">
              <label className="form-label">Project Name</label>
              <input className="form-input" required placeholder="e.g. Prestige Lakeside 3BHK" value={name} onChange={(e) => setName(e.target.value)} />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div className="form-group">
                <label className="form-label">Property Type</label>
                <select className="form-select" value={propertyType} onChange={(e) => setPropertyType(e.target.value)}>
                  <option>Apartment</option><option>Villa</option><option>Independent House</option><option>Commercial</option>
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Location</label>
                <input className="form-input" value={location} onChange={(e) => setLocation(e.target.value)} />
              </div>
              <div className="form-group">
                <label className="form-label">Carpet Area (sq.ft)</label>
                <input type="number" className="form-input" value={areaSqft} onChange={(e) => setAreaSqft(e.target.value)} />
              </div>
              <div className="form-group">
                <label className="form-label">Target Budget (₹)</label>
                <input type="number" className="form-input" value={budget} onChange={(e) => setBudget(e.target.value)} />
              </div>
              <div className="form-group">
                <label className="form-label">Design Style</label>
                <select className="form-select" value={designStyle} onChange={(e) => setDesignStyle(e.target.value)}>
                  <option>Modern Minimalist</option><option>Contemporary</option><option>Luxury</option><option>Scandinavian</option><option>Modern Indian</option>
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Package Tier</label>
                <select className="form-select" value={packageTier} onChange={(e) => setPackageTier(e.target.value)}>
                  <option>Economy</option><option>Standard</option><option>Premium</option><option>Luxury</option>
                </select>
              </div>
            </div>

            {currentRole !== 'CUSTOMER' && customers.length > 0 && (
              <div className="form-group">
                <label className="form-label">Customer</label>
                <select className="form-select" value={customerId || customers[0]?.id} onChange={(e) => setCustomerId(e.target.value)}>
                  {customers.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.email})</option>)}
                </select>
              </div>
            )}
          </div>

          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Creating...' : 'Create Project'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function AddCustomerModal({ isOpen, onClose, onSubmit }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('Bengaluru');

  if (!isOpen) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    onSubmit({ name, email, phone, city });
    setName(''); setEmail(''); setPhone('');
    onClose();
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h3 className="card-title">Register Customer</h3>
            <p className="card-subtitle">Creates verified Client Portal credentials for the homeowner</p>
          </div>
          <button className="btn-icon" onClick={onClose}><X size={15} /></button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            <div className="form-group">
              <label className="form-label">Full Name</label>
              <input className="form-input" required value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="form-group">
              <label className="form-label">Email Address</label>
              <input type="email" className="form-input" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div className="form-group">
                <label className="form-label">Phone</label>
                <input className="form-input" value={phone} onChange={(e) => setPhone(e.target.value)} />
              </div>
              <div className="form-group">
                <label className="form-label">City</label>
                <input className="form-input" value={city} onChange={(e) => setCity(e.target.value)} />
              </div>
            </div>
          </div>

          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary">Create Customer</button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function NotificationDrawer({ isOpen, onClose, notifications = [], onMarkAllRead }) {
  if (!isOpen) return null;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        style={{
          position: 'fixed',
          top: 0,
          right: 0,
          bottom: 0,
          width: 'min(390px, 92vw)',
          background: 'var(--white)',
          boxShadow: 'var(--shadow-lg)',
          display: 'flex',
          flexDirection: 'column',
          zIndex: 120
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Bell size={16} color="var(--bronze)" />
            <h3 className="card-title">Notifications ({notifications.length})</h3>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {notifications.some((n) => !n.isRead) && (
              <button className="btn btn-ghost btn-sm" onClick={onMarkAllRead}>Mark all read</button>
            )}
            <button className="btn-icon" style={{ width: 30, height: 30 }} onClick={onClose}><X size={14} /></button>
          </div>
        </div>

        <div style={{ flex: 1, overflowY: 'auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
          {notifications.map((n) => (
            <div
              key={n.id}
              style={{
                padding: 13,
                borderRadius: 10,
                border: '1px solid var(--border)',
                background: n.isRead ? 'var(--white)' : 'var(--ivory)'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                <strong style={{ fontSize: 13 }}>{n.title}</strong>
                <span className="badge badge-bronze">{n.type}</span>
              </div>
              <p style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>{n.message}</p>
            </div>
          ))}
          {!notifications.length && (
            <div style={{ textAlign: 'center', padding: 40, color: 'var(--text-subtle)', fontSize: 13 }}>
              No notifications at this time.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
