import React, { useState, useEffect } from 'react';
import {
  Compass,
  Box,
  Calculator,
  Bot,
  ArrowRight,
  CheckCircle2,
  Phone,
  Mail,
  MapPin,
  ShieldCheck,
  Menu,
  X,
  KeyRound,
  Sparkles,
  Award,
  Layers,
  Quote,
  ChevronLeft,
  ChevronRight,
  MessageCircle,
  Star,
  Clock,
  Users as UsersIcon
} from 'lucide-react';
import DezineLogo from '../components/DezineLogo';
import { AuthLandingPage, CustomerLoginPage, AdminLoginPage } from '../components/AuthPages';

const GALLERY_PROJECTS = [
  {
    id: 1,
    title: 'Palm Meadows Courtyard Villa',
    category: 'Residential',
    tag: 'Villa Interiors',
    style: 'Luxury Contemporary',
    area: '2,950 sq.ft',
    budget: '₹34.2L',
    image: '/images/villa-interior.jpg',
    summary: 'Double-height Botticino marble living atrium, fluted Burma teak paneling, and sculptural timber staircase.'
  },
  {
    id: 2,
    title: 'Prestige Habitat Sage Kitchen',
    category: 'Modular Kitchens',
    tag: 'Modular Kitchen',
    style: 'Modern Minimalist',
    area: '1,120 sq.ft',
    budget: '₹11.3L',
    image: '/images/modular-kitchen.jpg',
    summary: 'Matte sage and warm oak island kitchen with Carrara quartz waterfall countertop and Hafele hardware.'
  },
  {
    id: 3,
    title: 'Indiranagar Master Suite & Closet',
    category: 'Bedrooms',
    tag: 'Bedroom & Wardrobe',
    style: 'Warm Luxury',
    area: '1,480 sq.ft',
    budget: '₹15.8L',
    image: '/images/luxury-bedroom.jpg',
    summary: 'Fluted walnut headboard wall, recessed warm cove ceiling lighting, and smoked-glass walk-in wardrobe.'
  },
  {
    id: 4,
    title: 'Atelier Executive FinTech Studio',
    category: 'Commercial',
    tag: 'Commercial Interiors',
    style: 'Contemporary Studio',
    area: '2,400 sq.ft',
    budget: '₹26.5L',
    image: '/images/commercial-studio.jpg',
    summary: 'Charcoal acoustic wood-slat paneling, monolithic travertine reception desk, and linear architectural lighting.'
  }
];

const ROUTE_TO_SECTION = {
  '/': 'home',
  '/gallery': 'gallery',
  '/packages': 'packages',
  '/about': 'about',
  '/contact': 'contact',
  '/auth': 'auth-landing',
  '/login': 'customer-auth',
  '/register': 'customer-auth',
  '/forgot-password': 'forgot-password',
  '/admin/login': 'admin-auth'
};

export default function PublicWebsite({ API, onAuthSuccess, initialPath = '/', onNavigatePath }) {
  const getInitialSection = (path) => ROUTE_TO_SECTION[path] || 'home';
  const [section, setSection] = useState(getInitialSection(initialPath));
  const [authMode, setAuthMode] = useState(initialPath === '/register' ? 'register' : 'login');
  const [galleryFilter, setGalleryFilter] = useState('All');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('Bengaluru');
  const [authError, setAuthError] = useState('');
  const [busy, setBusy] = useState(false);

  const [resetEmail, setResetEmail] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [resetMsg, setResetMsg] = useState('');

  const [enquiry, setEnquiry] = useState({ name: '', email: '', phone: '', city: 'Bengaluru', propertyType: 'Apartment', areaSqft: 1400, budget: 1250000, notes: '' });
  const [enquiryResult, setEnquiryResult] = useState('');
  const [heroForm, setHeroForm] = useState({ name: '', phone: '', email: '', requirement: 'Residential Full Home Interiors' });
  const [heroSubmitted, setHeroSubmitted] = useState('');
  const carouselRef = React.useRef(null);

  useEffect(() => {
    const mapped = getInitialSection(initialPath);
    setSection(mapped);
    if (initialPath === '/register') setAuthMode('register');
    else if (initialPath === '/login') setAuthMode('login');
  }, [initialPath]);

  const go = (sec, path) => {
    setSection(sec);
    setAuthError('');
    setMobileNavOpen(false);
    if (onNavigatePath && path) onNavigatePath(path);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openPortalAuth = (portal, mode = 'login') => {
    setAuthError('');
    setEmail('');
    setPassword('');
    if (portal === 'admin') {
      setAuthMode('login');
      go('admin-auth', '/admin/login');
    } else {
      setAuthMode(mode);
      go('customer-auth', mode === 'register' ? '/register' : '/login');
    }
  };

  const submitAuth = async (e, portalOverride) => {
    if (e) e.preventDefault();
    if (busy) return;
    setAuthError('');
    setBusy(true);
    try {
      const portal = portalOverride || (section === 'admin-auth' ? 'admin' : 'customer');
      const endpoint = authMode === 'register' && section === 'customer-auth' ? '/api/auth/register' : '/api/auth/login';
      const trimmedEmail = String(email || '').trim();
      const body = endpoint.includes('register')
        ? { name: String(name || '').trim(), email: trimmedEmail, password, phone, city }
        : { email: trimmedEmail, password, portal, rememberMe };

      const res = await fetch(API + endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      const json = await res.json();
      if (!res.ok || !json.token) throw new Error(json.message || 'Authentication failed');
      onAuthSuccess(json.token, json.user, json.permissions);
    } catch (err) {
      setAuthError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const requestReset = async (e) => {
    e.preventDefault();
    setResetMsg('');
    try {
      const res = await fetch(API + '/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: resetEmail })
      });
      const json = await res.json();
      setResetMsg(json.message);
    } catch (err) {
      setResetMsg('Error: ' + err.message);
    }
  };

  const confirmReset = async (e) => {
    e.preventDefault();
    setResetMsg('');
    try {
      const res = await fetch(API + '/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: resetEmail, token: resetToken, newPassword })
      });
      const json = await res.json();
      setResetMsg(json.message);
    } catch (err) {
      setResetMsg('Error: ' + err.message);
    }
  };

  const submitEnquiry = async (e) => {
    e.preventDefault();
    setEnquiryResult('');
    try {
      const res = await fetch(API + '/api/public/enquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(enquiry)
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message);
      setEnquiryResult(json.message);
      setEnquiry({ name: '', email: '', phone: '', city: 'Bengaluru', propertyType: 'Apartment', areaSqft: 1400, budget: 1250000, notes: '' });
    } catch (err) {
      setEnquiryResult('Error: ' + err.message);
    }
  };

  const submitHeroForm = async (e) => {
    e.preventDefault();
    setHeroSubmitted('');
    try {
      const safeEmail = heroForm.email?.trim() || `${heroForm.name.toLowerCase().replace(/[^a-z0-9]/g, '') || 'client'}@enquiry.dezinestreet.in`;
      const res = await fetch(API + '/api/public/enquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: heroForm.name,
          email: safeEmail,
          phone: heroForm.phone,
          city: 'Bengaluru',
          propertyType: heroForm.requirement.includes('Commercial') ? 'Commercial' : heroForm.requirement.includes('Villa') ? 'Villa' : 'Apartment',
          notes: `Hero Consultation Request: ${heroForm.requirement}`
        })
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message);
      setHeroSubmitted('Thank you! Our DEZINE STREET design advisor will call you shortly.');
      setHeroForm({ name: '', phone: '', email: '', requirement: 'Residential Full Home Interiors' });
    } catch (err) {
      setHeroSubmitted('Error: ' + err.message);
    }
  };

  const scrollCarousel = (dir) => {
    if (!carouselRef.current) return;
    carouselRef.current.scrollBy({ left: dir * 360, behavior: 'smooth' });
  };

  return (
    <div style={{ minHeight: '100vh', background: 'var(--ivory)', color: 'var(--charcoal)' }}>
      {/* Sticky Official DEZINE STREET Navigation */}
      <header className="public-nav">
        <div className="public-container" style={{ minHeight: 74, paddingTop: 10, paddingBottom: 10, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
          <div style={{ cursor: 'pointer', minWidth: 0 }} onClick={() => go('home', '/')}>
            <DezineLogo size={40} dark showTagline />
          </div>

          <nav className="public-nav-links">
            {[
              { id: 'home', label: 'Home', path: '/' },
              { id: 'about', label: 'About', path: '/about' },
              { id: 'gallery', label: 'Spaces', path: '/gallery' },
              { id: 'packages', label: 'Journal', path: '/packages' },
              { id: 'contact', label: 'Contact', path: '/contact' }
            ].map((item) => (
              <button
                key={item.id}
                onClick={() => go(item.id, item.path)}
                style={{
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: 13.5,
                  fontWeight: section === item.id ? 700 : 500,
                  color: section === item.id ? '#87A96B' : '#FAF8F5',
                  padding: '6px 0',
                  borderBottom: section === item.id ? '2px solid #87A96B' : '2px solid transparent'
                }}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="public-nav-actions">
            <button className="btn btn-outline-light btn-sm" onClick={() => go('auth-landing', '/auth')}>
              Portal Gateway
            </button>
            <button className="btn btn-sm text-white" style={{ background: '#87A96B', borderColor: '#87A96B' }} onClick={() => openPortalAuth('customer', 'login')}>
              Customer Login
            </button>
            <button className="btn btn-sm text-white" style={{ background: '#5A3E2B', borderColor: '#87A96B' }} onClick={() => openPortalAuth('admin')}>
              Studio Console
            </button>
          </div>

          <button className="btn-icon public-mobile-toggle" onClick={() => setMobileNavOpen(!mobileNavOpen)} aria-label="Toggle Menu">
            {mobileNavOpen ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>

        {mobileNavOpen && (
          <div style={{ padding: '12px 16px 18px', borderTop: '1px solid var(--border)', background: 'var(--white)', display: 'flex', flexDirection: 'column', gap: 8 }}>
            {[
              { id: 'home', label: 'Home', path: '/' },
              { id: 'gallery', label: 'Portfolio', path: '/gallery' },
              { id: 'packages', label: 'Packages', path: '/packages' },
              { id: 'about', label: 'Craft & Process', path: '/about' },
              { id: 'contact', label: 'Consultation', path: '/contact' }
            ].map((item) => (
              <button key={item.id} className="btn btn-secondary btn-sm" style={{ justifyContent: 'flex-start' }} onClick={() => go(item.id, item.path)}>
                {item.label}
              </button>
            ))}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 6 }}>
              <button className="btn btn-gradient btn-sm" onClick={() => openPortalAuth('customer', 'login')}>Customer Login</button>
              <button className="btn btn-primary btn-sm" style={{ background: '#111111' }} onClick={() => openPortalAuth('admin')}>Admin Login</button>
            </div>
          </div>
        )}
      </header>

      {/* ROUTE VIEWS */}
      {section === 'auth-landing' && (
        <AuthLandingPage
          onOpenPortal={(p) => openPortalAuth(p, 'login')}
          onBackHome={() => go('home', '/')}
          onForgot={() => go('forgot-password', '/forgot-password')}
        />
      )}

      {section === 'customer-auth' && (
        <CustomerLoginPage
          authMode={authMode}
          setAuthMode={setAuthMode}
          email={email}
          setEmail={setEmail}
          password={password}
          setPassword={setPassword}
          rememberMe={rememberMe}
          setRememberMe={setRememberMe}
          name={name}
          setName={setName}
          phone={phone}
          setPhone={setPhone}
          city={city}
          setCity={setCity}
          authError={authError}
          busy={busy}
          onSubmit={submitAuth}
          onForgot={() => go('forgot-password', '/forgot-password')}
          onBackHome={() => go('home', '/')}
          onOpenContact={() => go('contact', '/contact')}
        />
      )}

      {section === 'admin-auth' && (
        <AdminLoginPage
          email={email}
          setEmail={setEmail}
          password={password}
          setPassword={setPassword}
          rememberMe={rememberMe}
          setRememberMe={setRememberMe}
          authError={authError}
          busy={busy}
          onSubmit={submitAuth}
          onForgot={() => go('forgot-password', '/forgot-password')}
          onBackHome={() => go('home', '/')}
        />
      )}

      {section === 'forgot-password' && (
        <section className="public-container ds-fade-in" style={{ padding: '64px 20px', maxWidth: 500 }}>
          <div className="card" style={{ padding: 32 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
              <KeyRound size={20} color="#8D89F0" />
              <h2 className="serif-title" style={{ fontSize: 28 }}>Reset Password</h2>
            </div>
            <p style={{ fontSize: 13.5, color: 'var(--text-subtle)', marginBottom: 18 }}>
              Request a password reset token for your DEZINE STREET customer or studio account.
            </p>
            {resetMsg && <div style={{ padding: 12, background: 'var(--ivory)', borderRadius: 8, fontSize: 13, marginBottom: 14 }}>{resetMsg}</div>}
            <form onSubmit={requestReset} style={{ marginBottom: 20 }}>
              <div className="form-group"><label className="form-label">Registered Email</label><input type="email" className="form-input" required value={resetEmail} onChange={(e) => setResetEmail(e.target.value)} /></div>
              <button type="submit" className="btn btn-secondary" style={{ width: '100%' }}>Request Reset Token</button>
            </form>
            <form onSubmit={confirmReset} style={{ paddingTop: 16, borderTop: '1px solid var(--border)' }}>
              <div className="form-group"><label className="form-label">Reset Token</label><input className="form-input" required value={resetToken} onChange={(e) => setResetToken(e.target.value)} /></div>
              <div className="form-group"><label className="form-label">New Password (min 8 chars)</label><input type="password" className="form-input" required minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} /></div>
              <button type="submit" className="btn btn-gradient" style={{ width: '100%' }}>Update Password</button>
            </form>
            <div style={{ marginTop: 16, textAlign: 'center' }}>
              <button className="btn btn-secondary btn-sm" onClick={() => go('auth-landing', '/auth')}>Back to Portal Login</button>
            </div>
          </div>
        </section>
      )}

      {/* HOME LANDING PAGE */}
      {section === 'home' && (
        <div className="ds-fade-in">
          {/* Editorial Organic Arch Hero ("Spaces that feel alive.") */}
          <section
            style={{
              position: 'relative',
              minHeight: 620,
              display: 'flex',
              alignItems: 'center',
              background: '#EFE8DF',
              overflow: 'hidden'
            }}
          >
            <img
              src="/images/spaces-alive-hero.jpg"
              alt="Spaces that feel alive — organic sage & walnut interior"
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center right' }}
            />
            <div
              style={{
                position: 'absolute',
                inset: 0,
                background: 'linear-gradient(90deg, rgba(244,239,232,0.95) 0%, rgba(244,239,232,0.82) 38%, rgba(90,62,43,0.12) 100%)'
              }}
            />
            <div className="container py-5" style={{ position: 'relative', zIndex: 2 }}>
              <div className="row align-items-center">
                <div className="col-lg-6 col-md-8">
                  <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.2em', color: '#5A3E2B', textTransform: 'uppercase', marginBottom: 18 }}>
                    NATURE &nbsp;/&nbsp; INTERIORS &nbsp;/&nbsp; BALANCE
                  </div>
                  <h1 className="serif-title" style={{ fontSize: 'clamp(46px, 6vw, 76px)', lineHeight: 0.98, color: '#2D1F15', marginBottom: 20 }}>
                    Spaces<br />
                    that feel<br />
                    <em style={{ fontStyle: 'italic', color: '#5A3E2B' }}>alive.</em>
                  </h1>
                  <p style={{ fontSize: 16, lineHeight: 1.65, color: '#5A3E2B', maxWidth: 380, marginBottom: 28 }}>
                    Curated interiors inspired by nature, designed for a calmer, more intentional way of living.
                  </p>
                  <div className="d-flex align-items-center gap-3 mb-5">
                    <button
                      type="button"
                      onClick={() => go('gallery', '/gallery')}
                      className="btn rounded-circle d-inline-flex align-items-center justify-content-center"
                      style={{ width: 46, height: 46, border: '1.5px solid #5A3E2B', color: '#5A3E2B', background: 'rgba(255,255,255,0.65)' }}
                      aria-label="Explore spaces"
                    >
                      <ArrowRight size={18} />
                    </button>
                    <button
                      type="button"
                      onClick={() => go('gallery', '/gallery')}
                      className="btn btn-link text-decoration-none p-0"
                      style={{ fontSize: 12, fontWeight: 700, letterSpacing: '0.18em', color: '#5A3E2B' }}
                    >
                      EXPLORE
                    </button>
                    <button
                      type="button"
                      onClick={() => openPortalAuth('customer', 'login')}
                      className="btn btn-sm ms-3 text-white px-3 py-2 rounded-pill"
                      style={{ background: '#87A96B', borderColor: '#87A96B', fontWeight: 600 }}
                    >
                      Client Portal
                    </button>
                  </div>
                  <div className="d-flex align-items-center gap-3" style={{ fontSize: 11.5, fontWeight: 600, color: '#786557', letterSpacing: '0.1em' }}>
                    <span style={{ color: '#2D1F15' }}>01</span>
                    <span style={{ width: 34, height: 1.5, background: '#87A96B', display: 'inline-block' }} />
                    <span>02</span>
                    <span>03</span>
                  </div>
                </div>
              </div>
            </div>
          </section>
          {/* Split Consultation Section with Bootstrap Grid */}
          <section className="living-consultation" style={{ position: 'relative', minHeight: 560, display: 'flex', alignItems: 'center', overflow: 'hidden', background: '#F7F5F1' }}>
            <img
              src="/images/hero-living.jpg"
              alt="DEZINE STREET Luxury Contemporary Living Room"
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
            />
            <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(90deg, rgba(250,248,245,0.96) 0%, rgba(250,248,245,0.88) 46%, rgba(63,43,29,0.42) 100%)' }} />

            <div className="container py-5" style={{ position: 'relative', zIndex: 2 }}>
              <div className="row align-items-center g-4">
                <div className="col-lg-7">
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10, fontSize: 11.5, fontWeight: 800, letterSpacing: '0.12em', color: '#5A3E2B', textTransform: 'uppercase', marginBottom: 14 }}>
                    <span>INTERIOR DESIGNERS IN BANGALORE</span>
                    <span style={{ width: 46, height: 2, background: '#87A96B', display: 'inline-block' }} />
                  </div>

                  <h2 className="serif-title" style={{ fontSize: 'clamp(36px, 4.8vw, 56px)', lineHeight: 1.08, color: '#2D1F15', marginBottom: 16 }}>
                    Designing Spaces <br />
                    That Feel Like <span style={{ color: '#87A96B' }}>Home</span>
                  </h2>

                  <p style={{ fontSize: 16, color: '#5A3E2B', lineHeight: 1.65, maxWidth: 540, marginBottom: 22 }}>
                    Premium interior design solutions for Homes, Villas, Offices and Commercial Spaces — crafted with 3D precision and turnkey accountability by <strong>DEZINE STREET</strong>.
                  </p>

                  <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', marginBottom: 26, fontSize: 13.5, fontWeight: 600, color: '#2D1F15' }}>
                    {['Functional Designs', 'Natural Sage & Walnut Aesthetics', 'End-to-End Execution'].map((pt) => (
                      <span key={pt} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <CheckCircle2 size={15} color="#87A96B" /> {pt}
                      </span>
                    ))}
                  </div>

                  <div className="d-flex gap-3 flex-wrap">
                    <button className="btn text-white px-4 py-2" style={{ background: '#5A3E2B', borderColor: '#5A3E2B' }} onClick={() => go('contact', '/contact')}>
                      Get a Free Consultation <ArrowRight size={15} />
                    </button>
                    <button
                      className="btn btn-outline-dark px-4 py-2"
                      style={{ borderColor: '#5A3E2B', color: '#5A3E2B' }}
                      onClick={() => go('gallery', '/gallery')}
                    >
                      <MessageCircle size={15} color="#87A96B" /> Explore Portfolio
                    </button>
                  </div>
                </div>

                {/* Floating Right Lead Capture Card */}
                <div className="col-lg-5">
                  <div className="card shadow-lg border-0 p-4" style={{ background: '#FFFFFF', borderRadius: 18, borderTop: '4px solid #87A96B' }}>
                    <div style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: '0.12em', color: '#87A96B', textTransform: 'uppercase', marginBottom: 4 }}>
                      LET'S GET STARTED
                    </div>
                    <h2 className="serif-title" style={{ fontSize: 28, color: '#2D1F15', marginBottom: 4 }}>Plan Your Dream Space</h2>
                    <p style={{ fontSize: 13, color: 'var(--text-subtle)', marginBottom: 16 }}>
                      Share your details and our DEZINE STREET team will get in touch.
                    </p>

                    {heroSubmitted && (
                      <div style={{ padding: 10, borderRadius: 8, background: 'var(--success-bg)', color: 'var(--success)', fontSize: 12.5, fontWeight: 600, marginBottom: 12 }}>
                        {heroSubmitted}
                      </div>
                    )}

                    <form onSubmit={submitHeroForm}>
                      <div className="form-group">
                        <input className="form-input" required placeholder="Your Name" value={heroForm.name} onChange={(e) => setHeroForm({ ...heroForm, name: e.target.value })} />
                      </div>
                      <div className="form-group">
                        <input className="form-input" required placeholder="Phone Number (+91)" value={heroForm.phone} onChange={(e) => setHeroForm({ ...heroForm, phone: e.target.value })} />
                      </div>
                      <div className="form-group">
                        <input type="email" className="form-input" placeholder="Email Address" value={heroForm.email} onChange={(e) => setHeroForm({ ...heroForm, email: e.target.value })} />
                      </div>
                      <div className="form-group">
                        <select className="form-select" value={heroForm.requirement} onChange={(e) => setHeroForm({ ...heroForm, requirement: e.target.value })}>
                          <option>Residential Full Home Interiors</option>
                          <option>Modular Kitchen & Wardrobes</option>
                          <option>Luxury Villa Turnkey Execution</option>
                          <option>Commercial & Office Interiors</option>
                        </select>
                      </div>
                      <button type="submit" className="btn btn-primary" style={{ width: '100%', height: 44, justifyContent: 'center', background: '#111111' }}>
                        Request a Consultation →
                      </button>
                    </form>
                    <div style={{ textAlign: 'center', fontSize: 12, color: 'var(--text-subtle)', marginTop: 12 }}>
                      Or call us: <strong style={{ color: '#111111' }}>+91 80 4123 8900</strong>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Luxury Trust Strip Banner */}
          <section style={{ background: '#0F1F16', color: '#FFFFFF', padding: '22px 0', borderBottom: '2px solid rgba(167, 244, 50, 0.3)' }}>
            <div className="public-container">
              <div className="grid-12" style={{ alignItems: 'center' }}>
                {[
                  { icon: Star, title: 'End-to-End', sub: 'Interior Solutions' },
                  { icon: UsersIcon, title: 'Experienced', sub: 'Design Team' },
                  { icon: Award, title: 'Quality Materials', sub: '& Workmanship' },
                  { icon: Clock, title: 'On-Time', sub: 'Project Delivery' }
                ].map((b) => {
                  const Icon = b.icon;
                  return (
                    <div key={b.title} className="col-3" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <div style={{ width: 40, height: 40, borderRadius: 10, background: 'rgba(167, 244, 50, 0.12)', border: '1px solid rgba(167, 244, 50, 0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                        <Icon size={18} color="#A7F432" />
                      </div>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 14 }}>{b.title}</div>
                        <div style={{ fontSize: 12, color: '#B2C4B5' }}>{b.sub}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          {/* ABOUT DEZINE STREET Editorial Section */}
          <section className="public-container" style={{ padding: '68px 32px' }}>
            <div className="grid-12" style={{ alignItems: 'center', gap: 32 }}>
              <div className="col-6">
                <div style={{ position: 'relative', padding: '0 14px 14px 0' }}>
                  <div style={{ position: 'absolute', top: 14, left: 14, right: 0, bottom: 0, border: '2px solid #B89A70', borderRadius: 16, pointerEvents: 'none' }} />
                  <div style={{ position: 'relative', borderRadius: 14, overflow: 'hidden', boxShadow: 'var(--shadow-lg)' }}>
                    <img src="/images/villa-interior.jpg" alt="About DEZINE STREET" loading="lazy" style={{ width: '100%', height: 370, objectFit: 'cover', display: 'block' }} />
                    <div style={{ position: 'absolute', bottom: 16, left: 16, background: 'rgba(17,17,17,0.9)', color: '#FFFFFF', padding: '12px 18px', borderRadius: 10, borderLeft: '3px solid #FF9D25' }}>
                      <div style={{ fontSize: 11, color: '#FFD23F', fontWeight: 600 }}>Thoughtfully Designed</div>
                      <div className="serif-title" style={{ fontSize: 20 }}>Beautifully Lived</div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="col-6">
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10, fontSize: 11.5, fontWeight: 800, letterSpacing: '0.12em', color: '#9B7847', textTransform: 'uppercase', marginBottom: 10 }}>
                  <span>ABOUT DEZINE STREET</span>
                  <span style={{ width: 46, height: 2, background: 'var(--ds-gradient)', display: 'inline-block' }} />
                </div>
                <h2 className="serif-title" style={{ fontSize: 38, lineHeight: 1.15, marginBottom: 14 }}>
                  Creating Beautiful, <br />Functional & Lasting Spaces
                </h2>
                <p style={{ fontSize: 14.5, color: 'var(--text-main)', fontWeight: 600, marginBottom: 12 }}>
                  DEZINE STREET is a Bangalore-based architectural & interior design studio specializing in bespoke, practical and luxury spaces for residential, villa and commercial clients.
                </p>
                <p style={{ fontSize: 14, color: 'var(--text-muted)', lineHeight: 1.65, marginBottom: 12 }}>
                  We believe every space has a story to tell. Our approach combines thoughtful 2D planning, photorealistic 3D PBR visualization and transparent BOQ/BOM engineering.
                </p>
                <p style={{ fontSize: 14, color: 'var(--text-muted)', lineHeight: 1.65, marginBottom: 22 }}>
                  From initial concept to final turnkey handover, our dedicated designers, supervisors and master craftsmen deliver every milestone on schedule.
                </p>
                <div style={{ display: 'flex', alignItems: 'center', gap: 18, flexWrap: 'wrap' }}>
                  <button className="btn btn-primary" style={{ background: '#111111' }} onClick={() => go('about', '/about')}>
                    Discover Our Approach →
                  </button>
                  <button className="btn btn-secondary" onClick={() => go('contact', '/contact')}>
                    <Phone size={14} color="#F36B32" /> Let's discuss your space · Call Now
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* Residential vs Commercial Two Large Cards */}
          <section style={{ background: '#FFFFFF', padding: '64px 0', borderTop: '1px solid var(--border)', borderBottom: '1px solid var(--border)' }}>
            <div className="public-container">
              <div style={{ textAlign: 'center', maxWidth: 640, margin: '0 auto 36px' }}>
                <div className="ds-accent-bar" style={{ margin: '0 auto 12px' }} />
                <p style={{ fontSize: 16, color: 'var(--text-muted)' }}>
                  Thoughtfully designed spaces that bring together functionality, comfort and timeless aesthetics.
                </p>
              </div>

              <div className="grid-12">
                <div className="col-6 card ds-card-hover ds-img-zoom" style={{ padding: 0, overflow: 'hidden', borderRadius: 18 }}>
                  <img src="/images/hero-living.jpg" alt="Residential Interiors" loading="lazy" style={{ width: '100%', height: 280, objectFit: 'cover', display: 'block' }} />
                  <div style={{ padding: 28 }}>
                    <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.1em', color: '#9B7847', marginBottom: 6 }}>HOME INTERIOR DESIGN</div>
                    <h3 className="serif-title" style={{ fontSize: 28, marginBottom: 8 }}>Residential Interiors</h3>
                    <p style={{ fontSize: 14, color: 'var(--text-muted)', marginBottom: 16 }}>
                      Transform your apartment or villa into a refined, comfortable and functional sanctuary tailored to your family.
                    </p>
                    <button className="btn btn-gradient btn-sm" onClick={() => go('gallery', '/gallery')}>Explore Residential →</button>
                  </div>
                </div>

                <div className="col-6 card ds-card-hover ds-img-zoom" style={{ padding: 0, overflow: 'hidden', borderRadius: 18 }}>
                  <img src="/images/commercial-studio.jpg" alt="Commercial Interiors" loading="lazy" style={{ width: '100%', height: 280, objectFit: 'cover', display: 'block' }} />
                  <div style={{ padding: 28 }}>
                    <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.1em', color: '#9B7847', marginBottom: 6 }}>BUSINESS INTERIOR DESIGN</div>
                    <h3 className="serif-title" style={{ fontSize: 28, marginBottom: 8 }}>Commercial Interiors</h3>
                    <p style={{ fontSize: 14, color: 'var(--text-muted)', marginBottom: 16 }}>
                      Create impressive executive offices, reception lounges and acoustic workspaces that elevate your brand identity.
                    </p>
                    <button className="btn btn-primary btn-sm" style={{ background: '#111111' }} onClick={() => go('gallery', '/gallery')}>Explore Commercial →</button>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* "Our Works — Projects Completed" Interactive Carousel */}
          <section className="public-container" style={{ padding: '68px 32px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 14, marginBottom: 28 }}>
              <div>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10, fontSize: 12, fontWeight: 800, color: '#9B7847', marginBottom: 6 }}>
                  <span>Our Works</span>
                  <span style={{ width: 42, height: 2, background: 'var(--ds-gradient)', display: 'inline-block' }} />
                </div>
                <h2 className="serif-title" style={{ fontSize: 36 }}>Projects Completed</h2>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn-icon" style={{ background: '#111111', color: '#FFFFFF', borderRadius: 99 }} onClick={() => scrollCarousel(-1)} aria-label="Scroll Projects Left">
                  <ChevronLeft size={18} />
                </button>
                <button className="btn-icon" style={{ background: '#111111', color: '#FFFFFF', borderRadius: 99 }} onClick={() => scrollCarousel(1)} aria-label="Scroll Projects Right">
                  <ChevronRight size={18} />
                </button>
              </div>
            </div>

            <div
              ref={carouselRef}
              style={{
                display: 'flex',
                gap: 20,
                overflowX: 'auto',
                scrollSnapType: 'x mandatory',
                paddingBottom: 10
              }}
            >
              {[
                { title: 'Modular Kitchen Design', desc: 'Functional kitchens with smart storage and practical layouts.', img: '/images/modular-kitchen.jpg' },
                { title: 'Dining & Common Areas', desc: 'Well-designed dining and shared spaces that connect your home.', img: '/images/villa-interior.jpg' },
                { title: 'Wardrobe & Storage Solutions', desc: 'Custom storage to keep your home organised and clutter-free.', img: '/images/luxury-bedroom.jpg' },
                { title: 'Living Room Interior Design', desc: 'Comfortable and stylish living spaces for family and guests.', img: '/images/hero-living.jpg' },
                { title: 'Executive Office & Studio', desc: 'Acoustic wood-slat lounges and contemporary reception zones.', img: '/images/commercial-studio.jpg' }
              ].map((card) => (
                <div
                  key={card.title}
                  className="card ds-card-hover ds-img-zoom"
                  style={{
                    minWidth: 320,
                    maxWidth: 340,
                    padding: 0,
                    overflow: 'hidden',
                    flexShrink: 0,
                    scrollSnapAlign: 'start',
                    background: '#F7F5F0',
                    cursor: 'pointer'
                  }}
                  onClick={() => go('gallery', '/gallery')}
                >
                  <img src={card.img} alt={card.title} loading="lazy" style={{ width: '100%', height: 210, objectFit: 'cover', display: 'block' }} />
                  <div style={{ padding: 20, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                    <div>
                      <h4 style={{ fontFamily: 'var(--font-heading)', fontWeight: 700, fontSize: 16, marginBottom: 4 }}>{card.title}</h4>
                      <p style={{ fontSize: 12.5, color: 'var(--text-subtle)' }}>{card.desc}</p>
                    </div>
                    <div style={{ width: 34, height: 34, borderRadius: 99, background: 'var(--ds-gradient)', color: '#111111', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <ChevronRight size={16} />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* 2D Planning & 3D Visualization Showcase */}
          <section style={{ background: '#111111', color: '#FFFFFF', padding: '68px 0' }}>
            <div className="public-container">
              <div className="grid-12" style={{ alignItems: 'center' }}>
                <div className="col-6">
                  <div className="ds-accent-bar" style={{ marginBottom: 12 }} />
                  <h2 className="serif-title" style={{ fontSize: 36, marginBottom: 12 }}>
                    2D Spatial Precision Meets <span className="ds-gradient-text">Live 3D PBR Walkthroughs</span>
                  </h2>
                  <p style={{ fontSize: 14.5, color: '#C8C4BC', lineHeight: 1.65, marginBottom: 22 }}>
                    Every room layout drawn in our 2D Architectural Studio renders immediately in interactive WebGL 3D with wood grain, marble veining & quartz finishes, computing BOM, BOQ and Excel workbooks automatically.
                  </p>
                  <div className="grid-12">
                    {[
                      { icon: Compass, title: '2D Floor Planner', text: 'Feet-accurate furniture zoning & snap-to-grid layouts.' },
                      { icon: Box, title: '3D PBR Studio', text: 'Walk through lighting, veneers & marble finishes live.' },
                      { icon: Calculator, title: 'BOQ / BOM & Excel', text: 'Transparent material, labour & 12-sheet XLSX exports.' },
                      { icon: Bot, title: 'AI Design Concierge', text: 'Instant material guidance & room layout suggestions.' }
                    ].map((f) => {
                      const Icon = f.icon;
                      return (
                        <div key={f.title} className="col-6" style={{ padding: 14, borderRadius: 12, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.08)' }}>
                          <Icon size={18} color="#FF9D25" style={{ marginBottom: 8 }} />
                          <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 3 }}>{f.title}</div>
                          <div style={{ fontSize: 12, color: '#A8A59E' }}>{f.text}</div>
                        </div>
                      );
                    })}
                  </div>
                </div>
                <div className="col-6">
                  <div style={{ borderRadius: 18, overflow: 'hidden', border: '1px solid rgba(255, 157, 37, 0.3)', boxShadow: 'var(--shadow-lg)' }}>
                    <img src="/images/admin-studio.jpg" alt="DEZINE STREET Architecture Studio" loading="lazy" style={{ width: '100%', height: 380, objectFit: 'cover', display: 'block' }} />
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Testimonials & Dual Portal CTA */}
          <section className="public-container" style={{ padding: '68px 32px' }}>
            <div style={{ textAlign: 'center', marginBottom: 32 }}>
              <h2 className="serif-title" style={{ fontSize: 32 }}>Trusted by Discerning Homeowners & Founders</h2>
            </div>
            <div className="grid-12" style={{ marginBottom: 40 }}>
              {[
                { quote: 'Seeing our Palm Meadows living room in 3D alongside a line-by-line BOQ gave us complete peace of mind before signing.', author: 'Priya Sharma', meta: 'Courtyard Villa, Whitefield' },
                { quote: 'Daily site progress reports, quality check scores, and work order milestones meant zero surprises during execution.', author: 'Rahul Mehta', meta: 'Nordic Loft, Indiranagar' },
                { quote: 'DEZINE STREET delivered our 2,400 sq.ft fintech studio on schedule with acoustic wood-slat craftsmanship.', author: 'Arjun Kapoor', meta: 'Executive Office, Mumbai' }
              ].map((t) => (
                <div key={t.author} className="col-4 card" style={{ padding: 24 }}>
                  <Quote size={20} color="#8D89F0" style={{ marginBottom: 10 }} />
                  <p style={{ fontSize: 13.5, color: 'var(--text-muted)', marginBottom: 14, lineHeight: 1.6 }}>"{t.quote}"</p>
                  <div style={{ fontWeight: 700, fontSize: 13.5 }}>{t.author}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-subtle)' }}>{t.meta}</div>
                </div>
              ))}
            </div>

            <div className="card" style={{ background: '#3F2B1D', color: '#FFFFFF', padding: 36, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 20, border: '1px solid rgba(135,169,107,0.35)' }}>
              <div>
                <h3 className="serif-title" style={{ fontSize: 28, marginBottom: 6 }}>Ready to Access Your DEZINE STREET Workspace?</h3>
                <p style={{ fontSize: 14, color: '#E5DFD7' }}>Sign in as a Client Homeowner or Launch the Studio Command Center.</p>
              </div>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <button className="btn text-white px-4 py-2" style={{ background: '#87A96B', borderColor: '#87A96B', fontWeight: 600 }} onClick={() => openPortalAuth('customer', 'login')}>Customer Login</button>
                <button className="btn btn-outline-light px-4 py-2" onClick={() => openPortalAuth('admin')}>Admin / Studio Console</button>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* PORTFOLIO PAGE */}
      {section === 'gallery' && (
        <section className="public-container ds-fade-in" style={{ padding: '48px 32px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 16, marginBottom: 28 }}>
            <div>
              <div className="ds-accent-bar" style={{ marginBottom: 10 }} />
              <h2 className="serif-title" style={{ fontSize: 36 }}>Curated Portfolio</h2>
              <p style={{ color: 'var(--text-subtle)' }}>Residential Villas, Modular Kitchens, Bedrooms & Commercial Interiors by DEZINE STREET</p>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {['All', 'Residential', 'Modular Kitchens', 'Bedrooms', 'Commercial'].map((cat) => (
                <button key={cat} className={`btn btn-sm ${galleryFilter === cat ? 'btn-gradient' : 'btn-secondary'}`} onClick={() => setGalleryFilter(cat)}>
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <div className="grid-12">
            {GALLERY_PROJECTS.filter((g) => galleryFilter === 'All' || g.category === galleryFilter).map((item) => (
              <div key={item.id} className="col-6 card ds-card-hover ds-img-zoom" style={{ padding: 0, overflow: 'hidden' }}>
                <img src={item.image} alt={item.title} loading="lazy" style={{ width: '100%', height: 260, objectFit: 'cover', display: 'block' }} />
                <div style={{ padding: 24 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                    <span className="badge badge-bronze">{item.tag} · {item.style}</span>
                    <span className="num" style={{ fontWeight: 700 }}>{item.area} · {item.budget}</span>
                  </div>
                  <h3 className="serif-title" style={{ fontSize: 24, marginBottom: 6 }}>{item.title}</h3>
                  <p style={{ fontSize: 13.5, color: 'var(--text-muted)', marginBottom: 14 }}>{item.summary}</p>
                  <button className="btn btn-secondary btn-sm" onClick={() => go('contact', '/contact')}>Request Similar Estimate →</button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* PACKAGES PAGE */}
      {section === 'packages' && (
        <section className="public-container ds-fade-in" style={{ padding: '48px 32px' }}>
          <div style={{ textAlign: 'center', maxWidth: 640, margin: '0 auto 36px' }}>
            <h2 className="serif-title" style={{ fontSize: 38, marginBottom: 8 }}>Transparent Turnkey Packages</h2>
            <p style={{ color: 'var(--text-subtle)' }}>Every tier includes 2D floor planning, interactive 3D walkthrough, and formula-audited BOQ/BOM.</p>
          </div>
          <div className="grid-12">
            {[
              { tier: 'Economy', rate: '₹1,150 / sq.ft', spec: 'Commercial Ply + Matte Laminate', items: ['2D & 3D Conceptual Views', 'Essential Modular Kitchen', 'Hinges & Channel Hardware', '5-Year Structural Warranty'] },
              { tier: 'Standard', rate: '₹1,450 / sq.ft', spec: 'BWP 710 Ply + Merino Laminate', items: ['Full 2D/3D Walkthroughs', 'Quartz Kitchen Countertop', 'Gypsum False Ceiling + COBs', '10-Year BWP Warranty'], featured: true },
              { tier: 'Premium', rate: '₹1,950 / sq.ft', spec: 'BWP + Veneer + Hafele Soft-Close', items: ['Custom Fluted Wood Panelling', 'Rehau Acrylic Kitchen Shutters', 'Profile LED & Smart Switches', 'Dedicated Site Supervisor'] },
              { tier: 'Luxury', rate: '₹2,650 / sq.ft', spec: 'Italian Marble + PU + Automation', items: ['Botticino Marble & Oak Floors', 'Duco / Italian PU Lacquer', 'Smart Home Automation', 'Priority 45-Day Factory Delivery'] }
            ].map((pkg) => (
              <div key={pkg.tier} className="col-3 card ds-card-hover" style={{ borderColor: pkg.featured ? '#8D89F0' : 'var(--border)', background: pkg.featured ? '#22203A' : 'var(--white)', color: pkg.featured ? '#FFFFFF' : 'var(--charcoal)' }}>
                <span className="badge badge-bronze" style={{ marginBottom: 10 }}>{pkg.tier}</span>
                <div className="num" style={{ fontSize: 26, fontWeight: 800, marginBottom: 4 }}>{pkg.rate}</div>
                <div style={{ fontSize: 12.5, color: pkg.featured ? '#E9E8F8' : 'var(--text-subtle)', marginBottom: 16 }}>{pkg.spec}</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 20 }}>
                  {pkg.items.map((it) => (
                    <div key={it} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                      <CheckCircle2 size={14} color="#F5869E" /> {it}
                    </div>
                  ))}
                </div>
                <button className={`btn ${pkg.featured ? 'btn-gradient' : 'btn-primary'}`} style={{ width: '100%' }} onClick={() => go('contact', '/contact')}>
                  Get Quote
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* CRAFT & PROCESS PAGE */}
      {section === 'about' && (
        <section className="public-container ds-fade-in" style={{ padding: '48px 32px' }}>
          <div className="card" style={{ padding: 36 }}>
            <div className="ds-accent-bar" style={{ marginBottom: 12 }} />
            <h2 className="serif-title" style={{ fontSize: 34, marginBottom: 10 }}>Our Turnkey Design & Execution Lifecycle</h2>
            <p style={{ color: 'var(--text-muted)', maxWidth: 780, marginBottom: 24 }}>
              DEZINE STREET integrates CRM, laser site surveys, 2D/3D studio visualization, automated BOQ/BOM estimation, GST quotations, work orders, procurement, and site quality assurance into one accountable workflow.
            </p>
            <div className="grid-12">
              {[
                { step: '01', title: 'Consultation & Site Survey', desc: 'Capture property measurements, lifestyle needs & target budget.' },
                { step: '02', title: '2D Planning & 3D Walkthrough', desc: 'Interactive spatial zoning, furniture placement & realistic lighting.' },
                { step: '03', title: 'BOQ / BOM & GST Quotation', desc: 'Formula-audited quantities, transparent rates & digital customer approval.' },
                { step: '04', title: 'Work Order, Execution & Handover', desc: 'Factory production, daily site reports, quality snagging & 10-year warranty.' }
              ].map((s) => (
                <div key={s.step} className="col-3" style={{ padding: 18, background: 'var(--ivory)', borderRadius: 12, border: '1px solid var(--border)' }}>
                  <div className="num ds-gradient-text" style={{ fontSize: 22, fontWeight: 800, marginBottom: 6 }}>{s.step}</div>
                  <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 4 }}>{s.title}</div>
                  <p style={{ fontSize: 13, color: 'var(--text-subtle)' }}>{s.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* CONSULTATION PAGE */}
      {section === 'contact' && (
        <section className="public-container ds-fade-in" style={{ padding: '48px 32px' }}>
          <div className="grid-12">
            <div className="col-5">
              <div className="ds-accent-bar" style={{ marginBottom: 12 }} />
              <h2 className="serif-title" style={{ fontSize: 34, marginBottom: 10 }}>Book Your Private Design Consultation</h2>
              <p style={{ color: 'var(--text-muted)', marginBottom: 20 }}>
                Submit your property details. Our architectural advisory team receives your enquiry directly in DEZINE STREET CRM.
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: 14 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><MapPin size={16} color="#8D89F0" /> Level 4, 100 Feet Road, Indiranagar, Bengaluru 560038</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><Phone size={16} color="#8D89F0" /> +91 80 4123 8900</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><Mail size={16} color="#8D89F0" /> concierge@dezinestreet.in</div>
              </div>
            </div>
            <div className="col-7 card" style={{ padding: 28 }}>
              {enquiryResult && (
                <div style={{ padding: 12, background: 'var(--success-bg)', color: 'var(--success)', borderRadius: 10, marginBottom: 16, fontSize: 13.5, fontWeight: 600 }}>
                  {enquiryResult}
                </div>
              )}
              <form onSubmit={submitEnquiry}>
                <div className="grid-12">
                  <div className="col-6 form-group"><label className="form-label">Full Name</label><input className="form-input" required value={enquiry.name} onChange={(e) => setEnquiry({ ...enquiry, name: e.target.value })} /></div>
                  <div className="col-6 form-group"><label className="form-label">Email Address</label><input type="email" className="form-input" required value={enquiry.email} onChange={(e) => setEnquiry({ ...enquiry, email: e.target.value })} /></div>
                  <div className="col-6 form-group"><label className="form-label">Phone</label><input className="form-input" value={enquiry.phone} onChange={(e) => setEnquiry({ ...enquiry, phone: e.target.value })} /></div>
                  <div className="col-6 form-group"><label className="form-label">City</label><input className="form-input" value={enquiry.city} onChange={(e) => setEnquiry({ ...enquiry, city: e.target.value })} /></div>
                  <div className="col-4 form-group"><label className="form-label">Property Type</label><select className="form-select" value={enquiry.propertyType} onChange={(e) => setEnquiry({ ...enquiry, propertyType: e.target.value })}><option>Apartment</option><option>Villa</option><option>Penthouse</option><option>Commercial</option></select></div>
                  <div className="col-4 form-group"><label className="form-label">Carpet Area (Sqft)</label><input type="number" className="form-input" value={enquiry.areaSqft} onChange={(e) => setEnquiry({ ...enquiry, areaSqft: Number(e.target.value) })} /></div>
                  <div className="col-4 form-group"><label className="form-label">Target Budget (₹)</label><input type="number" className="form-input" value={enquiry.budget} onChange={(e) => setEnquiry({ ...enquiry, budget: Number(e.target.value) })} /></div>
                  <div className="col-12 form-group"><label className="form-label">Vision & Requirements</label><textarea className="form-textarea" rows={3} value={enquiry.notes} onChange={(e) => setEnquiry({ ...enquiry, notes: e.target.value })} /></div>
                </div>
                <button type="submit" className="btn btn-gradient">Submit Consultation Request →</button>
              </form>
            </div>
          </div>
        </section>
      )}

      {/* Official DEZINE STREET Footer */}
      <footer style={{ background: '#0F1F16', color: '#EAF3E7', padding: '40px 0', marginTop: 40, borderTop: '1px solid rgba(167, 244, 50, 0.25)' }}>
        <div className="public-container" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 18 }}>
          <DezineLogo size={38} dark showTagline />
          <div style={{ fontSize: 12.5, color: '#B5B2DC' }}>
            Architecture · Interior Design · 3D Visualization · Modular Interiors · Turnkey Execution
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button className="btn btn-sm" style={{ background: '#322F52', color: '#FFFFFF' }} onClick={() => openPortalAuth('customer', 'login')}>Customer Login</button>
            <button className="btn btn-sm" style={{ background: '#322F52', color: '#F5869E' }} onClick={() => openPortalAuth('admin')}>Admin Login</button>
          </div>
        </div>
      </footer>

      {/* Floating WhatsApp Concierge Button */}
      <button
        type="button"
        onClick={() => go('contact', '/contact')}
        title="Chat / Book Consultation with DEZINE STREET"
        aria-label="WhatsApp Consultation"
        style={{
          position: 'fixed',
          bottom: 24,
          right: 24,
          width: 54,
          height: 54,
          borderRadius: 99,
          border: 'none',
          background: '#25D366',
          color: '#FFFFFF',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          boxShadow: '0 10px 26px rgba(37, 211, 102, 0.4)',
          cursor: 'pointer',
          zIndex: 60
        }}
      >
        <MessageCircle size={26} />
      </button>
    </div>
  );
}
