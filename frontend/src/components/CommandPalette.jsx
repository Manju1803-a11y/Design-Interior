import React, { useState } from 'react';
import { Search, FolderKanban, Compass, Calculator, Bot, Plus, Layers, FileText } from 'lucide-react';

export default function CommandPalette({ isOpen, onClose, onNavigate, projects = [], onOpenNewProject }) {
  const [query, setQuery] = useState('');

  if (!isOpen) return null;

  const actions = [
    { label: 'Create New Project', icon: Plus, action: () => { onClose(); onOpenNewProject(); } },
    { label: 'Open 2D Floor Planner', icon: Compass, action: () => { onClose(); onNavigate('2D Designer'); } },
    { label: 'Open 3D Visualization', icon: Compass, action: () => { onClose(); onNavigate('3D Visualization'); } },
    { label: 'View Materials Catalogue', icon: Layers, action: () => { onClose(); onNavigate('Materials'); } },
    { label: 'Open BOQ & BOM Estimation', icon: Calculator, action: () => { onClose(); onNavigate('BOQ & BOM'); } },
    { label: 'Ask DEZINE STREET AI Assistant', icon: Bot, action: () => { onClose(); onNavigate('AI Assistant'); } },
    { label: 'Review Proposals & Quotations', icon: FileText, action: () => { onClose(); onNavigate('Proposals'); } }
  ];

  const filteredProjects = projects.filter((p) => p.name.toLowerCase().includes(query.toLowerCase()));
  const filteredActions = actions.filter((a) => a.label.toLowerCase().includes(query.toLowerCase()));

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" style={{ maxWidth: 580, padding: 0 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', alignItems: 'center', padding: '14px 18px', borderBottom: '1px solid var(--border)', gap: 10 }}>
          <Search size={18} style={{ color: 'var(--text-light)' }} />
          <input
            autoFocus
            style={{ flex: 1, border: 'none', outline: 'none', fontFamily: 'var(--font-body)', fontSize: 15, color: 'var(--charcoal)' }}
            placeholder="Type a command or search projects..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <kbd style={{ fontSize: 11, background: 'var(--light-grey)', padding: '2px 6px', borderRadius: 4, color: 'var(--text-subtle)' }}>ESC</kbd>
        </div>

        <div style={{ maxHeight: 360, overflowY: 'auto', padding: 8 }}>
          {filteredActions.length > 0 && (
            <div style={{ marginBottom: 10 }}>
              <div style={{ padding: '6px 12px', fontSize: 11, fontWeight: 700, color: 'var(--text-subtle)' }}>ACTIONS</div>
              {filteredActions.map((a, i) => {
                const Icon = a.icon;
                return (
                  <button
                    key={i}
                    className="btn btn-ghost"
                    style={{ width: '100%', justifyContent: 'flex-start', padding: '0 12px', height: 36, fontSize: 13 }}
                    onClick={a.action}
                  >
                    <Icon size={15} color="#A88A63" />
                    <span>{a.label}</span>
                  </button>
                );
              })}
            </div>
          )}

          {filteredProjects.length > 0 && (
            <div>
              <div style={{ padding: '6px 12px', fontSize: 11, fontWeight: 700, color: 'var(--text-subtle)' }}>PROJECTS</div>
              {filteredProjects.map((p) => (
                <button
                  key={p.id}
                  className="btn btn-ghost"
                  style={{ width: '100%', justifyContent: 'space-between', padding: '0 12px', height: 38, fontSize: 13 }}
                  onClick={() => {
                    onClose();
                    onNavigate('Project workspace', p);
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10, fontWeight: 600 }}>
                    <FolderKanban size={15} color="#A88A63" /> {p.name}
                  </span>
                  <span className="badge badge-neutral">{p.status}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
