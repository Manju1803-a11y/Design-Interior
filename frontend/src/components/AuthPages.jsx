import React, { useState } from 'react';
import {
  User, Home, Building2, Shield, Eye, EyeOff, ArrowLeft, ArrowRight,
  CheckCircle2, Lock, HelpCircle, Phone, Mail, Sparkles, KeyRound
} from 'lucide-react';
import DezineLogo from './DezineLogo';

export function AuthLandingPage({ onOpenPortal, onBackHome, onForgot }) {
  return (
    <div style={{ background: 'var(--ivory)', minHeight: 'calc(100vh - 74px)', padding: '48px 0 72px' }}>
      <div className="public-container ds-fade-in">
        <div style={{ textAlign: 'center', maxWidth: 680, margin: '0 auto 42px' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '6px 14px', borderRadius: 99, background: '#111111', color: '#FFD23F', fontSize: 11.5, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 14 }}>
            <Sparkles size={13} /> Design. Visualize. Estimate. Execute.
          </div>
          <h1 className="serif-title" style={{ fontSize: 'clamp(32px, 4.5vw, 48px)', color: '#111111', marginBottom: 10 }}>
            Welcome to DEZINE <span className="ds-gradient-text">STREET</span>
          </h1>
          <p style={{ fontSize: 16, color: 'var(--text-muted)' }}>
            Your space. Your vision. One seamless experience.
          </p>
        </div>

        <div className="ds-auth-cards">
          {/* CARD A: CUSTOMER PORTAL */}
          <div
            className="ds-card-hover ds-img-zoom"
            style={{
              position: 'relative',
              borderRadius: 20,
              overflow: 'hidden',
              minHeight: 480,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'flex-end',
              border: '1px solid rgba(243, 107, 50, 0.25)',
              boxShadow: 'var(--shadow-lg)',
              background: '#242321'
            }}
          >
            <img
              src="/images/hero-living.jpg"
              alt="Luxury Residence — Customer Portal"
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
            />
            <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(17,17,17,0.22) 0%, rgba(17,17,17,0.84) 55%, rgba(17,17,17,0.97) 100%)' }} />
            <div style={{ position: 'relative', zIndex: 2, padding: 32, color: '#FFFFFF' }}>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '6px 12px', borderRadius: 99, background: 'rgba(141, 137, 240, 0.22)', border: '1px solid rgba(245, 134, 158, 0.45)', color: '#E9E8F8', fontSize: 11.5, fontWeight: 700, marginBottom: 14 }}>
                <Home size={13} /> CLIENT CONCIERGE
              </div>
              <h2 className="serif-title" style={{ fontSize: 30, marginBottom: 8 }}>Customer Portal</h2>
              <p style={{ fontSize: 14, color: '#E9E8F8', marginBottom: 18, lineHeight: 1.55 }}>
                Explore your designs, review quotations, approve proposals and track your interior project.
              </p>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 22, fontSize: 12.5, color: '#E9E8F8' }}>
                {['My Properties', 'Design Approvals', 'Quotations', 'Project Tracking', 'Payments and Documents'].map((f) => (
                  <div key={f} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <CheckCircle2 size={13} color="#F5869E" /> {f}
                  </div>
                ))}
              </div>
              <button className="btn btn-gradient" style={{ width: '100%', height: 46, justifyContent: 'center', fontSize: 14.5 }} onClick={() => onOpenPortal('customer')}>
                <User size={16} /> Customer Login <ArrowRight size={15} />
              </button>
            </div>
          </div>

          {/* CARD B: ADMIN / STUDIO CONSOLE */}
          <div
            className="ds-card-hover ds-img-zoom"
            style={{
              position: 'relative',
              borderRadius: 20,
              overflow: 'hidden',
              minHeight: 480,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'flex-end',
              border: '1px solid rgba(184, 154, 112, 0.35)',
              boxShadow: 'var(--shadow-lg)',
              background: '#111111'
            }}
          >
            <img
              src="/images/admin-studio.jpg"
              alt="Architectural Studio — Admin Console"
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
            />
            <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(17,17,17,0.35) 0%, rgba(17,17,17,0.9) 52%, rgba(11,11,11,0.98) 100%)' }} />
            <div style={{ position: 'relative', zIndex: 2, padding: 32, color: '#FFFFFF' }}>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '6px 12px', borderRadius: 99, background: 'rgba(141, 137, 240, 0.16)', border: '1px solid rgba(141, 137, 240, 0.45)', color: '#E9E8F8', fontSize: 11.5, fontWeight: 700, marginBottom: 14 }}>
                <Shield size={13} /> ENTERPRISE ERP
              </div>
              <h2 className="serif-title" style={{ fontSize: 30, marginBottom: 8 }}>Admin / Studio Console</h2>
              <p style={{ fontSize: 14, color: '#E9E8F8', marginBottom: 18, lineHeight: 1.55 }}>
                Manage customers, CRM, projects, quotations, procurement, workforce and business operations.
              </p>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 22, fontSize: 12.5, color: '#E9E8F8' }}>
                {['CRM and Leads', 'Customer Management', 'Design Management', 'Quotations and Work Orders', 'Vendors and Suppliers', 'Labour and Execution', 'Finance and Reports'].map((f) => (
                  <div key={f} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <CheckCircle2 size={13} color="#8D89F0" /> {f}
                  </div>
                ))}
              </div>
              <button
                className="btn"
                style={{ width: '100%', height: 46, justifyContent: 'center', fontSize: 14.5, background: '#22203A', color: '#E9E8F8', border: '1px solid rgba(141, 137, 240, 0.55)' }}
                onClick={() => onOpenPortal('admin')}
              >
                <Building2 size={16} /> Admin Login <ArrowRight size={15} />
              </button>
            </div>
          </div>
        </div>

        {/* Access Your DEZINE STREET Workspace + Help Section */}
        <div className="card" style={{ marginTop: 32, padding: 28, background: '#FFFFFF' }}>
          <div className="grid-12" style={{ alignItems: 'start' }}>
            <div className="col-4">
              <div className="ds-accent-bar" style={{ marginBottom: 10 }} />
              <h3 className="serif-title" style={{ fontSize: 22, marginBottom: 6 }}>Access Your DEZINE STREET Workspace</h3>
              <p style={{ fontSize: 13, color: 'var(--text-subtle)' }}>
                Role-isolated authentication ensures clients and studio personnel see only their authorized workspace.
              </p>
              <button className="btn btn-secondary btn-sm" style={{ marginTop: 12 }} onClick={onBackHome}>
                <ArrowLeft size={14} /> Back to Website
              </button>
            </div>

            <div className="col-4">
              <div style={{ padding: 14, background: 'var(--ivory)', borderRadius: 12, marginBottom: 10 }}>
                <strong style={{ fontSize: 13.5, display: 'block', marginBottom: 4 }}>Customer Account</strong>
                <p style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                  For clients who want to view their properties, designs, quotations, payments and project updates.
                </p>
              </div>
              <div style={{ padding: 14, background: 'var(--ivory)', borderRadius: 12 }}>
                <strong style={{ fontSize: 13.5, display: 'block', marginBottom: 4 }}>Admin / Employee Account</strong>
                <p style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                  For authorized staff who manage CRM, design, estimation, projects, vendors, suppliers, labour and finance.
                </p>
              </div>
            </div>

            <div className="col-4">
              <div style={{ padding: 16, border: '1px solid var(--border)', borderRadius: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 13.5, marginBottom: 8 }}>
                  <HelpCircle size={15} color="#8D89F0" /> Need Help Signing In?
                </div>
                <ul style={{ fontSize: 12.5, color: 'var(--text-muted)', paddingLeft: 16, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <li>Use <strong>Forgot Password</strong> to generate a secure reset token via your registered email.</li>
                  <li>New residential or commercial clients can register directly from the Customer Portal or book a consultation.</li>
                  <li>Studio concierge support: <strong>concierge@dezinestreet.in</strong> · <strong>+91 80 4123 8900</strong>.</li>
                  <li>All passwords are bcrypt-hashed and sessions are protected by server-side RBAC.</li>
                </ul>
                <button type="button" className="btn btn-secondary btn-sm" style={{ marginTop: 10 }} onClick={onForgot}>
                  <KeyRound size={13} /> Reset Password
                </button>
              </div>
            </div>
          </div>

          {import.meta.env.DEV && (
            <div style={{ marginTop: 18, padding: 14, background: '#E9E8F8', border: '1px dashed #8D89F0', borderRadius: 10, fontSize: 12 }}>
              <strong>Development-Only Seeded Workspace Reference:</strong> Customer: <code>customer@example.com</code> · Admin: <code>admin@example.com</code> · Password: <code>Password123!</code> (automatically hidden in production builds).
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function CustomerLoginPage({
  authMode, setAuthMode, email, setEmail, password, setPassword,
  rememberMe, setRememberMe, name, setName, phone, setPhone, city, setCity,
  authError, busy, onSubmit, onForgot, onBackHome, onOpenContact
}) {
  const [showPwd, setShowPwd] = useState(false);

  return (
    <div className="ds-auth-split ds-fade-in">
      {/* Left: Luxury Interior Photo */}
      <div className="ds-auth-split-visual" style={{ position: 'relative', overflow: 'hidden', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: '40px 44px', color: '#FFFFFF', background: '#191917' }}>
        <img
          src="/images/luxury-bedroom.jpg"
          alt="DEZINE STREET Luxury Interior"
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
        />
        <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(17,17,17,0.45) 0%, rgba(17,17,17,0.72) 55%, rgba(17,17,17,0.94) 100%)' }} />

        <div style={{ position: 'relative', zIndex: 2 }}>
          <DezineLogo size={42} dark showTagline />
        </div>

        <div style={{ position: 'relative', zIndex: 2, maxWidth: 480 }}>
          <div className="ds-accent-bar" style={{ marginBottom: 14 }} />
          <h2 className="serif-title" style={{ fontSize: 34, marginBottom: 10 }}>
            Your design journey, all in one place.
          </h2>
          <p style={{ fontSize: 14, color: '#E2DFD7', marginBottom: 20 }}>
            Dedicated homeowner workspace with complete transparency from floor plan to final handover.
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 9, fontSize: 13.5 }}>
            {[
              'View your property & measured room dimensions',
              'Explore 2D floor plans and live 3D walkthroughs',
              'Review and digitally approve GST quotations',
              'Track live site execution progress & milestones',
              'View milestone payments, invoices and documents'
            ].map((item) => (
              <div key={item} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <CheckCircle2 size={15} color="#FF9D25" /> <span>{item}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Right: Warm Ivory Form */}
      <div style={{ background: 'var(--ivory)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '40px 24px' }}>
        <div style={{ width: '100%', maxWidth: 440 }}>
          <button type="button" className="btn btn-secondary btn-sm" style={{ marginBottom: 20 }} onClick={onBackHome}>
            <ArrowLeft size={14} /> Back to Website
          </button>

          <div className="card" style={{ padding: 32 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <DezineLogo size={36} />
              <span className="badge badge-bronze">Customer Portal</span>
            </div>

            <h1 className="serif-title" style={{ fontSize: 30, marginBottom: 4 }}>
              {authMode === 'register' ? 'Create Your Account.' : 'Welcome Home.'}
            </h1>
            <p style={{ fontSize: 13.5, color: 'var(--text-subtle)', marginBottom: 20 }}>
              {authMode === 'register'
                ? 'Register your residence to start planning with DEZINE STREET.'
                : 'Sign in to experience your design journey.'}
            </p>

            {authError && (
              <div style={{ padding: '10px 12px', background: 'var(--danger-bg)', color: 'var(--danger)', borderRadius: 8, fontSize: 13, marginBottom: 14 }}>
                {authError}
              </div>
            )}

            <form onSubmit={(e) => onSubmit(e, 'customer')}>
              {authMode === 'register' && (
                <>
                  <div className="form-group">
                    <label className="form-label">Full Name</label>
                    <input className="form-input" required placeholder="Priya Sharma" value={name} onChange={(e) => setName(e.target.value)} />
                  </div>
                  <div className="grid-12">
                    <div className="col-6 form-group"><label className="form-label">Mobile Number</label><input className="form-input" placeholder="+91 98..." value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
                    <div className="col-6 form-group"><label className="form-label">City</label><input className="form-input" value={city} onChange={(e) => setCity(e.target.value)} /></div>
                  </div>
                </>
              )}

              <div className="form-group">
                <label className="form-label">Email Address</label>
                <input type="email" className="form-input" required placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>

              <div className="form-group">
                <label className="form-label">Password</label>
                <div style={{ position: 'relative' }}>
                  <input
                    type={showPwd ? 'text' : 'password'}
                    className="form-input"
                    required
                    minLength={8}
                    placeholder="Minimum 8 characters"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    style={{ paddingRight: 42 }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPwd(!showPwd)}
                    aria-label={showPwd ? 'Hide password' : 'Show password'}
                    style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-subtle)' }}
                  >
                    {showPwd ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              {authMode === 'login' && (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18, fontSize: 12.5 }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', color: 'var(--text-muted)' }}>
                    <input type="checkbox" checked={rememberMe} onChange={(e) => setRememberMe(e.target.checked)} /> Remember me
                  </label>
                  <button type="button" onClick={onForgot} style={{ background: 'none', border: 'none', color: '#F36B32', fontWeight: 600, cursor: 'pointer' }}>
                    Forgot password?
                  </button>
                </div>
              )}

              <button type="submit" className="btn btn-gradient" style={{ width: '100%', height: 44, justifyContent: 'center' }} disabled={busy}>
                <Lock size={15} /> {busy ? 'Signing in...' : authMode === 'register' ? 'Create Customer Account' : 'Sign In to My Home Portal'}
              </button>
            </form>

            <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12.5, flexWrap: 'wrap', gap: 8 }}>
              <button
                type="button"
                onClick={() => setAuthMode(authMode === 'login' ? 'register' : 'login')}
                style={{ background: 'none', border: 'none', color: '#111111', fontWeight: 700, cursor: 'pointer' }}
              >
                {authMode === 'login' ? 'New homeowner? Create account →' : 'Already registered? Sign in →'}
              </button>
              <button type="button" onClick={onOpenContact} style={{ background: 'none', border: 'none', color: 'var(--text-subtle)', cursor: 'pointer' }}>
                Contact Support
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function AdminLoginPage({
  email, setEmail, password, setPassword, rememberMe, setRememberMe,
  authError, busy, onSubmit, onForgot, onBackHome
}) {
  const [showPwd, setShowPwd] = useState(false);

  return (
    <div
      className="ds-fade-in"
      style={{
        minHeight: 'calc(100vh - 74px)',
        position: 'relative',
        background: '#111111',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '44px 20px',
        overflow: 'hidden'
      }}
    >
      <img
        src="/images/admin-studio.jpg"
        alt="DEZINE STREET Studio Command Center"
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: 0.36 }}
      />
      <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(circle at 20% 20%, rgba(243,107,50,0.16), transparent 45%), linear-gradient(180deg, rgba(17,17,17,0.75) 0%, rgba(11,11,11,0.96) 100%)' }} />

      <div style={{ position: 'relative', zIndex: 2, width: '100%', maxWidth: 960 }}>
        <button
          type="button"
          className="btn btn-sm"
          style={{ marginBottom: 18, background: 'rgba(255,255,255,0.08)', color: '#E8E5DE', border: '1px solid rgba(255,255,255,0.14)' }}
          onClick={onBackHome}
        >
          <ArrowLeft size={14} /> Back to DEZINE STREET Website
        </button>

        <div className="grid-12" style={{ alignItems: 'stretch' }}>
          {/* Left Studio Info */}
          <div
            className="col-6"
            style={{
              background: 'rgba(34, 24, 17, 0.9)',
              backdropFilter: 'blur(12px)',
              border: '1px solid rgba(135, 169, 107, 0.3)',
              borderRadius: 18,
              padding: 32,
              color: '#FFFFFF',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between'
            }}
          >
            <div>
              <DezineLogo size={42} dark showTagline />
              <div className="ds-accent-bar" style={{ margin: '22px 0 14px' }} />
              <h1 className="serif-title" style={{ fontSize: 34, marginBottom: 8 }}>Studio Command Center</h1>
              <p style={{ fontSize: 14, color: '#C8C4BC', marginBottom: 24 }}>
                Manage every project. Every detail. Every possibility.
              </p>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, fontSize: 12.5, color: '#E8E5DE' }}>
                {[
                  'Business Overview',
                  'CRM and Leads',
                  'Project Management',
                  'Quotations & Work Orders',
                  'Procurement & Vendors',
                  'Workforce Management',
                  'Finance & Analytics'
                ].map((cap) => (
                  <div key={cap} style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '8px 10px', borderRadius: 8, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(135,169,107,0.16)' }}>
                    <CheckCircle2 size={13} color="#87A96B" /> {cap}
                  </div>
                ))}
              </div>
            </div>

            <div style={{ marginTop: 24, paddingTop: 16, borderTop: '1px solid rgba(255,255,255,0.1)', fontSize: 12, color: '#D2C7BA', display: 'flex', alignItems: 'center', gap: 8 }}>
              <Shield size={14} color="#87A96B" /> Authorized Personnel & Studio Executives Only · Server-Side RBAC Active
            </div>
          </div>

          {/* Right Admin Form */}
          <div
            className="col-6"
            style={{
              background: '#241912',
              border: '1px solid rgba(135, 169, 107, 0.28)',
              borderRadius: 18,
              padding: 34,
              color: '#FFFFFF',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
              <span style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.1em', color: '#87A96B', textTransform: 'uppercase' }}>
                INTERNAL ERP ACCESS
              </span>
              <Lock size={15} color="#87A96B" />
            </div>

            <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: 22, fontWeight: 700, marginBottom: 6 }}>
              Administrator & Staff Sign In
            </h2>
            <p style={{ fontSize: 13, color: '#9A9890', marginBottom: 20 }}>
              Enter your studio email and password to launch your role workspace.
            </p>

            {authError && (
              <div style={{ padding: '10px 12px', background: 'rgba(180, 52, 52, 0.22)', border: '1px solid rgba(239, 68, 68, 0.45)', color: '#FCA5A5', borderRadius: 8, fontSize: 13, marginBottom: 14 }}>
                {authError}
              </div>
            )}

            <form onSubmit={(e) => onSubmit(e, 'admin')}>
              <div className="form-group">
                <label className="form-label" style={{ color: '#D4D0C8' }}>Admin Email / Employee ID</label>
                <input
                  type="text"
                  autoComplete="username"
                  className="form-input"
                  required
                  placeholder="staff@dezinestreet.in or EMP-001"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  style={{ background: '#111111', borderColor: 'rgba(255,255,255,0.16)', color: '#FFFFFF' }}
                />
              </div>

              <div className="form-group">
                <label className="form-label" style={{ color: '#D4D0C8' }}>Password</label>
                <div style={{ position: 'relative' }}>
                  <input
                    type={showPwd ? 'text' : 'password'}
                    className="form-input"
                    required
                    minLength={8}
                    placeholder="Enter studio password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    style={{ background: '#111111', borderColor: 'rgba(255,255,255,0.16)', color: '#FFFFFF', paddingRight: 42 }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPwd(!showPwd)}
                    aria-label={showPwd ? 'Hide password' : 'Show password'}
                    style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: '#9A9890' }}
                  >
                    {showPwd ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, fontSize: 12.5 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', color: '#C8C4BC' }}>
                  <input type="checkbox" checked={rememberMe} onChange={(e) => setRememberMe(e.target.checked)} /> Remember this device
                </label>
                <button type="button" onClick={onForgot} style={{ background: 'none', border: 'none', color: '#87A96B', fontWeight: 600, cursor: 'pointer' }}>
                  Forgot password?
                </button>
              </div>

              <button
                type="submit"
                className="btn"
                style={{
                  width: '100%',
                  height: 46,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  fontSize: 14.5,
                  fontWeight: 700,
                  background: '#87A96B',
                  borderColor: '#87A96B',
                  color: '#FFFFFF',
                  whiteSpace: 'nowrap'
                }}
                disabled={busy}
              >
                <Shield size={16} /> {busy ? 'Verifying Role...' : 'Access Studio Command Center'}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
