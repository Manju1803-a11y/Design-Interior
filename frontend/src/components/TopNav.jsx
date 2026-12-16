import React, { useState } from 'react';
import {
  Search,
  Bell,
  ChevronDown,
  Menu,
  Globe,
  LogOut,
  User
} from 'lucide-react';

export default function TopNav({
  activeNav,
  selectedProject,
  projects = [],
  onSelectProject,
  user,
  onOpenProfile,
  onOpenCommand,
  onOpenNotifications,
  unreadCount = 0,
  onOpenMobileMenu,
  onOpenPublicSite,
  onLogout
}) {
  const [showAccountMenu, setShowAccountMenu] = useState(false);

  return (
    <header className="topbar">
      <div className="topbar-left">
        <button className="btn-icon mobile-menu-btn" onClick={onOpenMobileMenu} aria-label="Open menu">
          <Menu size={18} />
        </button>

        <div className="breadcrumbs">
          <span className="breadcrumb-prefix" style={{ color: 'var(--bronze)', fontWeight: 700 }}>
            {user?.role === 'CUSTOMER' || user?.role === 'CLIENT' ? 'Client Portal' : 'Studio ERP'}
          </span>
          <span className="breadcrumb-prefix">/</span>
          <strong style={{ whiteSpace: 'nowrap' }}>{activeNav}</strong>
          {selectedProject && (
            <span className="hide-sm" style={{ color: 'var(--text-muted)', fontWeight: 500, maxWidth: 165, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              / {selectedProject.name}
            </span>
          )}
        </div>
      </div>

      <div className="topbar-right">
        <button
          className="btn btn-secondary btn-sm topbar-search-btn"
          onClick={onOpenCommand}
          title="Global Search (Ctrl+K)"
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Search size={14} /> <span className="topbar-search-label">Search...</span>
          </span>
          <kbd className="topbar-search-kbd" style={{ fontSize: 10.5, background: 'var(--light-grey)', padding: '1px 6px', borderRadius: 4, border: '1px solid var(--border)' }}>⌘K</kbd>
        </button>

        {projects.length > 0 && (
          <select
            className="form-select topbar-project-select"
            value={selectedProject?.id || ''}
            onChange={(e) => {
              const found = projects.find((p) => p.id === e.target.value);
              if (found) onSelectProject(found);
            }}
            aria-label="Active Project Selector"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.projectNumber ? `${p.projectNumber} · ` : ''}{p.name}
              </option>
            ))}
          </select>
        )}

        <button className="btn btn-ghost btn-sm hide-sm" onClick={onOpenPublicSite} title="View Public Website">
          <Globe size={14} /> <span>Website</span>
        </button>

        {/* Authenticated User Account Menu */}
        <div style={{ position: 'relative' }}>
          <button
            className="btn btn-secondary btn-sm"
            onClick={() => setShowAccountMenu(!showAccountMenu)}
            style={{ gap: 8, padding: '0 10px' }}
          >
            <span
              style={{
                width: 22,
                height: 22,
                borderRadius: '50%',
                background: 'var(--charcoal)',
                color: 'var(--bronze)',
                fontSize: 11,
                fontWeight: 700,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              {user?.name?.[0]?.toUpperCase() || 'U'}
            </span>
            <span className="hide-sm" style={{ maxWidth: 110, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {user?.name?.split(' ')[0]}
            </span>
            <ChevronDown size={13} />
          </button>

          {showAccountMenu && (
            <div
              style={{
                position: 'absolute',
                top: '115%',
                right: 0,
                width: 240,
                background: 'var(--white)',
                borderRadius: 12,
                boxShadow: 'var(--shadow-lg)',
                border: '1px solid var(--border)',
                zIndex: 60,
                padding: 8
              }}
            >
              <div style={{ padding: '8px 10px', borderBottom: '1px solid var(--border)', marginBottom: 6 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--charcoal)' }}>{user?.name}</div>
                <div style={{ fontSize: 11.5, color: 'var(--text-subtle)', marginBottom: 6 }}>{user?.email}</div>
                <span className="badge badge-bronze">{user?.role?.replace(/_/g, ' ')}</span>
              </div>

              <button
                className="btn btn-ghost btn-sm"
                style={{ width: '100%', justifyContent: 'flex-start' }}
                onClick={() => {
                  setShowAccountMenu(false);
                  if (onOpenProfile) onOpenProfile();
                }}
              >
                <User size={14} /> Account & Security
              </button>

              <button
                className="btn btn-ghost btn-sm"
                style={{ width: '100%', justifyContent: 'flex-start', color: 'var(--danger)' }}
                onClick={() => {
                  setShowAccountMenu(false);
                  onLogout();
                }}
              >
                <LogOut size={14} /> Sign out
              </button>
            </div>
          )}
        </div>

        <button className="btn-icon" onClick={onOpenNotifications} style={{ position: 'relative' }} aria-label="Notifications">
          <Bell size={16} />
          {unreadCount > 0 && (
            <span
              style={{
                position: 'absolute',
                top: -3,
                right: -3,
                width: 17,
                height: 17,
                borderRadius: '50%',
                background: 'var(--bronze)',
                color: '#FFF',
                fontSize: 10,
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              {unreadCount}
            </span>
          )}
        </button>
      </div>
    </header>
  );
}
