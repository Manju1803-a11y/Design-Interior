import React from 'react';
import DezineLogo from './DezineLogo';
import {
  LayoutDashboard,
  Building2,
  FolderKanban,
  Compass,
  Box,
  Layers,
  Calculator,
  FileSpreadsheet,
  FileText,
  CreditCard,
  FolderOpen,
  CheckSquare,
  MessageSquare,
  Bot,
  LifeBuoy,
  Users,
  UserPlus,
  Truck,
  Package,
  ShoppingCart,
  Receipt,
  BarChart3,
  Settings,
  Shield,
  ClipboardList,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Wand2,
  X,
  PhoneCall,
  MapPin,
  Briefcase,
  HardHat,
  CalendarCheck,
  Award,
  ClipboardCheck,
  ShieldCheck,
  PackageCheck,
  ArrowDownUp,
  DollarSign,
  TrendingUp
} from 'lucide-react';

export default function Sidebar({
  activeNav,
  setActiveNav,
  user,
  permissions,
  onLogout,
  collapsed,
  setCollapsed,
  mobileOpen,
  setMobileOpen
}) {
  const isCustomer = user?.role === 'CUSTOMER' || user?.role === 'CLIENT';

  const customerSections = [
    {
      title: 'RESIDENCE',
      items: [
        { id: 'Overview', label: 'Overview', icon: LayoutDashboard },
        { id: 'My Properties', label: 'My Properties', icon: Building2 },
        { id: 'My Projects', label: 'My Projects', icon: FolderKanban },
        { id: 'Requirement Wizard', label: 'New Project Wizard', icon: Wand2 }
      ]
    },
    {
      title: 'DESIGN STUDIO',
      items: [
        { id: 'Floor Plan Upload', label: 'Floor Plan Upload', icon: FileSpreadsheet },
        { id: '2D Designer', label: '2D Floor Planner', icon: Compass },
        { id: '3D Visualization', label: '3D Interior Designer', icon: Box },
        { id: 'Design Approvals', label: 'Design Approvals', icon: Award },
        { id: 'Materials', label: 'Material Library', icon: Layers }
      ]
    },
    {
      title: 'ESTIMATION & COMMERCIAL',
      items: [
        { id: 'BOQ & BOM', label: 'BOM & BOQ Generator', icon: Calculator },
        { id: 'Cost Estimation', label: 'Cost Estimation', icon: DollarSign },
        { id: 'Proposals', label: 'Quotations & Proposals', icon: FileText },
        { id: 'Work Orders', label: 'Work Orders', icon: Briefcase },
        { id: 'Payments', label: 'Payments & Invoices', icon: CreditCard }
      ]
    },
    {
      title: 'EXECUTION & SUPPORT',
      items: [
        { id: 'Project Tracking', label: 'Project Tracking', icon: CheckSquare },
        { id: 'Daily Site Reports', label: 'Site Updates', icon: ClipboardCheck },
        { id: 'Documents', label: 'Documents', icon: FolderOpen },
        { id: 'AI Assistant', label: 'AI Design Assistant', icon: Bot },
        { id: 'Support', label: 'Support & Messages', icon: LifeBuoy },
        { id: 'Profile', label: 'My Profile', icon: Settings }
      ]
    }
  ];

  const adminSections = [
    {
      title: 'EXECUTIVE',
      items: [
        { id: 'Overview', label: 'Dashboard', icon: LayoutDashboard, perm: 'dashboard' },
        { id: 'Analytics', label: 'Analytics', icon: BarChart3, perm: 'analytics' },
        { id: 'Reports', label: 'Management Reports', icon: TrendingUp, perm: 'reports' }
      ]
    },
    {
      title: 'CRM & SALES',
      items: [
        { id: 'Leads', label: 'Leads Pipeline', icon: UserPlus, perm: 'leads' },
        { id: 'Follow-ups', label: 'Follow-Ups', icon: PhoneCall, perm: 'followups' },
        { id: 'Site Visits', label: 'Site Visits', icon: MapPin, perm: 'site_visits' },
        { id: 'Customers', label: 'Customers 360', icon: Users, perm: 'customers' },
        { id: 'Properties', label: 'Properties', icon: Building2, perm: 'properties' }
      ]
    },
    {
      title: 'DESIGN MANAGEMENT',
      items: [
        { id: 'AI Assistant', label: 'AI Design Assistant', icon: Bot, perm: 'dashboard' },
        { id: 'Floor Plan Upload', label: 'Floor Plan Upload', icon: FileSpreadsheet, perm: 'two_d_planner' },
        { id: '2D Designer', label: '2D Floor Planner', icon: Compass, perm: 'two_d_planner' },
        { id: '3D Visualization', label: '3D Interior Designer', icon: Box, perm: 'three_d_visualization' },
        { id: 'Design Approvals', label: 'Design Approvals', icon: Award, perm: 'design_approvals' },
        { id: 'Materials', label: 'Material Library', icon: Layers, perm: 'procurement' }
      ]
    },
    {
      title: 'COMMERCIAL MANAGEMENT',
      items: [
        { id: 'BOQ & BOM', label: 'BOM & BOQ Generator', icon: Calculator, perm: 'projects' },
        { id: 'Cost Estimation', label: 'Cost Estimation', icon: DollarSign, perm: 'projects' },
        { id: 'Proposals', label: 'Quotations', icon: FileText, perm: 'projects' },
        { id: 'Work Orders', label: 'Work Orders', icon: Briefcase, perm: 'projects' }
      ]
    },
    {
      title: 'PROJECT OPERATIONS',
      items: [
        { id: 'Projects', label: 'Projects', icon: FolderKanban, perm: 'projects' },
        { id: 'Work Execution', label: 'Work Execution & Handover', icon: Award, perm: 'tasks' },
        { id: 'Project Tracking', label: 'Tasks & Milestones', icon: CheckSquare, perm: 'tasks' },
        { id: 'Daily Site Reports', label: 'Daily Site Reports', icon: ClipboardCheck, perm: 'tasks' },
        { id: 'Quality & Safety', label: 'Quality & Safety', icon: ShieldCheck, perm: 'tasks' }
      ]
    },
    {
      title: 'PROCUREMENT & STORES',
      items: [
        { id: 'Suppliers', label: 'Suppliers', icon: Package, perm: 'vendors' },
        { id: 'Vendors', label: 'Vendors & Contractors', icon: Truck, perm: 'vendors' },
        { id: 'Purchase Requests', label: 'Purchase Requests', icon: FileSpreadsheet, perm: 'procurement' },
        { id: 'Procurement', label: 'Purchase Orders', icon: ShoppingCart, perm: 'procurement' },
        { id: 'Goods Receipt Notes', label: 'Goods Receipt Notes', icon: PackageCheck, perm: 'inventory' },
        { id: 'Inventory', label: 'Inventory & Site Issue', icon: ArrowDownUp, perm: 'inventory' }
      ]
    },
    {
      title: 'WORKFORCE',
      items: [
        { id: 'Labour Management', label: 'Labour Management', icon: HardHat, perm: 'labour' },
        { id: 'Attendance', label: 'Attendance', icon: CalendarCheck, perm: 'attendance' },
        { id: 'Labour Allocation', label: 'Labour Allocation', icon: Users, perm: 'labour' },
        { id: 'Wage Management', label: 'Wage Management', icon: DollarSign, perm: 'labour' }
      ]
    },
    {
      title: 'FINANCE',
      items: [
        { id: 'Payments', label: 'Customer Payments', icon: CreditCard, perm: 'invoices' },
        { id: 'Supplier Payments', label: 'Supplier Payments', icon: Receipt, perm: 'payments' },
        { id: 'Vendor Payments', label: 'Vendor Payments', icon: Receipt, perm: 'payments' },
        { id: 'Labour Payments', label: 'Labour Payments', icon: DollarSign, perm: 'payments' },
        { id: 'Expenses', label: 'Expenses & Margins', icon: TrendingUp, perm: 'expenses' }
      ]
    },
    {
      title: 'ADMINISTRATION',
      items: [
        { id: 'Employees', label: 'Employees', icon: Users, perm: 'user_management' },
        { id: 'Users & Roles', label: 'Users & Roles', icon: Shield, perm: 'user_management' },
        { id: 'Documents', label: 'Documents', icon: FolderOpen, perm: 'documents' },
        { id: 'Support', label: 'Client Tickets', icon: MessageSquare, perm: 'dashboard' },
        { id: 'AI Assistant', label: 'AI Studio Assistant', icon: Bot, perm: 'dashboard' },
        { id: 'Audit Logs', label: 'Audit Logs', icon: ClipboardList, perm: 'settings' },
        { id: 'Settings', label: 'Settings', icon: Settings, perm: 'dashboard' }
      ]
    }
  ];

  const isPrivilegedAdmin = user?.role === 'SUPER_ADMIN' || user?.role === 'ADMIN' || user?.role === 'BUSINESS_ADMIN';
  const filteredAdminSections = adminSections
    .map((sec) => ({
      ...sec,
      items: sec.items.filter((item) => {
        if (isPrivilegedAdmin || !permissions) return true;
        if (!item.perm) return true;
        return Boolean(permissions[item.perm]);
      })
    }))
    .filter((sec) => sec.items.length > 0);

  const sections = isCustomer ? customerSections : filteredAdminSections;

  const handleSelect = (id) => {
    setActiveNav(id);
    if (setMobileOpen) setMobileOpen(false);
  };

  return (
    <>
      {mobileOpen && (
        <div
          className="sidebar-backdrop"
          onClick={() => setMobileOpen && setMobileOpen(false)}
          aria-hidden="true"
        />
      )}
      <aside className={`sidebar ${collapsed ? 'collapsed' : ''} ${mobileOpen ? 'mobile-open' : ''}`}>
      <div className="sidebar-header">
        <div className="brand-badge" onClick={() => handleSelect('Overview')}>
          <DezineLogo size={34} dark compact={collapsed} />
          {!collapsed && (
            <span className="brand-sub" style={{ marginLeft: -4 }}>{isCustomer ? 'Client Concierge' : 'Studio ERP'}</span>
          )}
        </div>

        <button
          type="button"
          className="btn-icon"
          style={{ width: 28, height: 28, border: 'none', background: 'rgba(255,255,255,0.08)', color: '#E8E5DE' }}
          onClick={() => (mobileOpen ? setMobileOpen(false) : setCollapsed(!collapsed))}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {mobileOpen ? <X size={15} /> : collapsed ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
        </button>
      </div>

      <nav className="sidebar-nav">
        {sections.map((sec) => (
          <div key={sec.title}>
            {!collapsed && <div className="nav-section-title">{sec.title}</div>}
            {sec.items.map((item) => {
              const Icon = item.icon;
              const isActive = activeNav === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`nav-${item.id.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
                  className={`nav-item ${isActive ? 'active' : ''}`}
                  onClick={() => handleSelect(item.id)}
                  title={collapsed ? item.label : undefined}
                >
                  <Icon size={17} />
                  {!collapsed && <span>{item.label}</span>}
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="sidebar-footer">
        <div className="user-avatar-sm">{user?.name?.[0]?.toUpperCase() || 'U'}</div>
        {!collapsed && (
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: '#FFF', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {user?.name}
            </div>
            <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--bronze)', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
              {user?.role?.replace(/_/g, ' ')}
            </div>
          </div>
        )}
        <button
          type="button"
          data-testid="sidebar-signout-btn"
          className="btn-icon"
          style={{ width: 30, height: 30, border: 'none', background: 'transparent', color: '#B8A995', flexShrink: 0 }}
          onClick={() => onLogout && onLogout()}
          title="Sign out"
          aria-label="Sign out"
        >
          <LogOut size={16} />
        </button>
      </div>
    </aside>
    </>
  );
}
