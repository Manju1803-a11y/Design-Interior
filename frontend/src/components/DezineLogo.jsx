import React from 'react';

export default function DezineLogo({ size = 40, dark = false, showTagline = false, compact = false }) {
  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 11 }}>
      <div
        style={{
          width: size,
          height: size,
          borderRadius: Math.round(size * 0.28),
          background: '#0C0C0B',
          border: '1px solid rgba(255, 157, 37, 0.35)',
          overflow: 'hidden',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
          boxShadow: '0 4px 14px rgba(243, 107, 50, 0.18)'
        }}
      >
        <img
          src="/dezine-street-logo.png"
          alt="DEZINE STREET Official Logo"
          style={{ width: '92%', height: '92%', objectFit: 'contain' }}
        />
      </div>
      {!compact && (
        <div style={{ lineHeight: 1.15 }}>
          <div
            style={{
              fontFamily: 'var(--font-heading)',
              fontWeight: 800,
              fontSize: size >= 44 ? 17 : 15,
              letterSpacing: '0.09em',
              color: dark ? '#FFFFFF' : '#111111'
            }}
          >
            DEZINE <span className="ds-gradient-text">STREET</span>
          </div>
          {showTagline && (
            <div
              className="ds-logo-tagline"
              style={{
                fontSize: 10,
                fontWeight: 600,
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
                color: dark ? '#B8A995' : '#78766E',
                marginTop: 2
              }}
            >
              Design. Visualize. Estimate. Execute.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
