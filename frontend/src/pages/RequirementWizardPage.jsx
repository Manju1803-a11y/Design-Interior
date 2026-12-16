import React, { useState } from 'react';
import { CheckCircle2, ArrowRight, ArrowLeft, Plus, Trash2, Upload, Sparkles } from 'lucide-react';
import { PageHeader, formatINR } from '../components/UI';

const STEPS = [
  'Property',
  'Rooms',
  'Design Style',
  'Interior Scope',
  'Budget',
  'Timeline',
  'Floor Plan Upload',
  'Review & Submit'
];

const STYLES = ['Modern', 'Contemporary', 'Minimalist', 'Luxury', 'Scandinavian', 'Industrial', 'Traditional', 'Classic', 'Modern Indian'];

export default function RequirementWizardPage({ properties = [], customers = [], user, api, onComplete, notify }) {
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);

  const [form, setForm] = useState({
    name: 'My Dream Residence Interiors',
    propertyId: properties[0]?.id || '',
    customerId: user?.role === 'CUSTOMER' ? user.id : customers[0]?.id || '',
    propertyType: properties[0]?.propertyType || 'Apartment',
    location: properties[0]?.city || 'Bengaluru',
    areaSqft: properties[0]?.carpetArea || 1200,
    designStyle: 'Modern Minimalist',
    packageTier: 'Standard',
    budget: 1100000,
    materialPref: 'Century BWP 710 Marine Ply & Matte Laminate',
    colourPref: 'Warm Ivory, Charcoal & Muted Bronze',
    furnitureReq: 'Sofa, coffee table, media console, king bed',
    storageReq: 'Full-height sliding wardrobes with loft storage',
    kitchenReq: 'Modular kitchen with Carrara quartz countertop',
    lightingReq: 'Warm 3000K COB downlights & cove profiles',
    ceilingReq: 'Perimeter gypsum false ceiling',
    civilWork: false,
    electricalWork: true,
    plumbingWork: false,
    timelineWeeks: 8,
    specialNotes: '',
    rooms: [
      { name: 'Living & Dining Room', roomType: 'Living Room', lengthFt: 18, widthFt: 14, heightFt: 10 },
      { name: 'Master Bedroom', roomType: 'Bedroom', lengthFt: 14, widthFt: 12, heightFt: 10 },
      { name: 'Modular Kitchen', roomType: 'Kitchen', lengthFt: 10, widthFt: 8, heightFt: 10 }
    ],
    referenceFile: null
  });

  const handleFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setForm((f) => ({ ...f, referenceFile: { fileName: file.name, base64Data: reader.result, fileType: file.type.includes('pdf') ? 'PDF' : 'IMAGE' } }));
    reader.readAsDataURL(file);
  };

  const handleSubmit = async () => {
    setBusy(true);
    try {
      const created = await api('/api/projects', {
        method: 'POST',
        body: JSON.stringify({
          name: form.name,
          propertyType: form.propertyType,
          location: form.location,
          areaSqft: Number(form.areaSqft),
          budget: Number(form.budget),
          designStyle: form.designStyle,
          packageTier: form.packageTier,
          propertyId: form.propertyId || undefined,
          customerId: form.customerId || undefined,
          rooms: form.rooms,
          requirements: {
            designStyle: form.designStyle,
            materialPref: form.materialPref,
            colourPref: form.colourPref,
            furnitureReq: form.furnitureReq,
            storageReq: form.storageReq,
            kitchenReq: form.kitchenReq,
            lightingReq: form.lightingReq,
            ceilingReq: form.ceilingReq,
            civilWork: form.civilWork,
            electricalWork: form.electricalWork,
            plumbingWork: form.plumbingWork,
            timelineWeeks: Number(form.timelineWeeks),
            specialNotes: form.specialNotes
          }
        })
      });

      if (form.referenceFile) {
        await api(`/api/projects/${created.id}/documents`, {
          method: 'POST',
          body: JSON.stringify({
            title: form.referenceFile.fileName,
            category: 'Floor Plan',
            fileType: form.referenceFile.fileType,
            fileName: form.referenceFile.fileName,
            base64Data: form.referenceFile.base64Data
          })
        });
      }

      notify(`Project ${created.projectNumber} created and requirements submitted!`);
      if (onComplete) onComplete(created);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="8-Step Interior Requirement Wizard"
        subtitle="Capture property layout, room dimensions, style preferences, budget, and reference drawings"
      />

      {/* Stepper Indicator */}
      <div className="card" style={{ marginBottom: 20, padding: '16px 20px' }}>
        <div style={{ display: 'flex', gap: 8, overflowX: 'auto' }}>
          {STEPS.map((label, idx) => (
            <button
              key={label}
              onClick={() => setStep(idx)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '7px 12px',
                borderRadius: 8,
                border: '1px solid',
                borderColor: step === idx ? 'var(--bronze)' : 'var(--border)',
                background: step === idx ? 'var(--bronze-soft)' : idx < step ? 'var(--success-bg)' : 'var(--white)',
                color: step === idx ? 'var(--bronze-dark)' : idx < step ? 'var(--success)' : 'var(--text-subtle)',
                fontSize: 12.5,
                fontWeight: 600,
                cursor: 'pointer',
                whiteSpace: 'nowrap'
              }}
            >
              <span>{idx < step ? '✓' : idx + 1}.</span>
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="card">
        {step === 0 && (
          <div>
            <h3 className="card-title" style={{ marginBottom: 16 }}>Step 1: Property & Project Identity</h3>
            <div className="grid-12">
              <div className="col-6 form-group">
                <label className="form-label">Project Title</label>
                <input className="form-input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              {properties.length > 0 && (
                <div className="col-6 form-group">
                  <label className="form-label">Link Existing Property</label>
                  <select
                    className="form-select"
                    value={form.propertyId}
                    onChange={(e) => {
                      const prop = properties.find((p) => p.id === e.target.value);
                      setForm({
                        ...form,
                        propertyId: e.target.value,
                        propertyType: prop?.propertyType || form.propertyType,
                        location: prop?.city || form.location,
                        areaSqft: prop?.carpetArea || form.areaSqft
                      });
                    }}
                  >
                    <option value="">Create without property link</option>
                    {properties.map((p) => (
                      <option key={p.id} value={p.id}>{p.name} ({p.carpetArea} sqft)</option>
                    ))}
                  </select>
                </div>
              )}
              <div className="col-4 form-group">
                <label className="form-label">Property Type</label>
                <select className="form-select" value={form.propertyType} onChange={(e) => setForm({ ...form, propertyType: e.target.value })}>
                  <option>Apartment</option><option>Villa</option><option>Independent House</option><option>Commercial</option>
                </select>
              </div>
              <div className="col-4 form-group">
                <label className="form-label">City / Location</label>
                <input className="form-input" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} />
              </div>
              <div className="col-4 form-group">
                <label className="form-label">Carpet Area (sq.ft)</label>
                <input type="number" className="form-input" value={form.areaSqft} onChange={(e) => setForm({ ...form, areaSqft: e.target.value })} />
              </div>
            </div>
          </div>
        )}

        {step === 1 && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h3 className="card-title">Step 2: Room Selection & Dimensions</h3>
              <button
                className="btn btn-secondary btn-sm"
                onClick={() => setForm({ ...form, rooms: [...form.rooms, { name: 'Guest Bedroom', roomType: 'Bedroom', lengthFt: 12, widthFt: 10, heightFt: 10 }] })}
              >
                <Plus size={14} /> Add Room
              </button>
            </div>
            {form.rooms.map((r, idx) => (
              <div key={idx} style={{ display: 'grid', gridTemplateColumns: '2fr 1.2fr 1fr 1fr 1fr auto', gap: 10, marginBottom: 10, alignItems: 'end' }}>
                <div>
                  <label className="form-label">Room Name</label>
                  <input className="form-input" value={r.name} onChange={(e) => { const next = [...form.rooms]; next[idx].name = e.target.value; setForm({ ...form, rooms: next }); }} />
                </div>
                <div>
                  <label className="form-label">Type</label>
                  <select className="form-select" value={r.roomType} onChange={(e) => { const next = [...form.rooms]; next[idx].roomType = e.target.value; setForm({ ...form, rooms: next }); }}>
                    <option>Living Room</option><option>Bedroom</option><option>Kitchen</option><option>Bathroom</option><option>Study</option>
                  </select>
                </div>
                <div>
                  <label className="form-label">Length (ft)</label>
                  <input type="number" className="form-input" value={r.lengthFt} onChange={(e) => { const next = [...form.rooms]; next[idx].lengthFt = Number(e.target.value); setForm({ ...form, rooms: next }); }} />
                </div>
                <div>
                  <label className="form-label">Width (ft)</label>
                  <input type="number" className="form-input" value={r.widthFt} onChange={(e) => { const next = [...form.rooms]; next[idx].widthFt = Number(e.target.value); setForm({ ...form, rooms: next }); }} />
                </div>
                <div>
                  <label className="form-label">Height (ft)</label>
                  <input type="number" className="form-input" value={r.heightFt} onChange={(e) => { const next = [...form.rooms]; next[idx].heightFt = Number(e.target.value); setForm({ ...form, rooms: next }); }} />
                </div>
                <button className="btn-icon" onClick={() => setForm({ ...form, rooms: form.rooms.filter((_, i) => i !== idx) })} disabled={form.rooms.length <= 1}>
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        )}

        {step === 2 && (
          <div>
            <h3 className="card-title" style={{ marginBottom: 14 }}>Step 3: Design Style & Palette Preferences</h3>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 20 }}>
              {STYLES.map((st) => (
                <button
                  key={st}
                  className={`btn btn-sm ${form.designStyle === st ? 'btn-bronze' : 'btn-secondary'}`}
                  onClick={() => setForm({ ...form, designStyle: st })}
                >
                  {st}
                </button>
              ))}
            </div>
            <div className="grid-12">
              <div className="col-6 form-group">
                <label className="form-label">Preferred Colour System</label>
                <input className="form-input" value={form.colourPref} onChange={(e) => setForm({ ...form, colourPref: e.target.value })} />
              </div>
              <div className="col-6 form-group">
                <label className="form-label">Core Material Preference</label>
                <input className="form-input" value={form.materialPref} onChange={(e) => setForm({ ...form, materialPref: e.target.value })} />
              </div>
            </div>
          </div>
        )}

        {step === 3 && (
          <div>
            <h3 className="card-title" style={{ marginBottom: 14 }}>Step 4: Interior Scope & Work Requirements</h3>
            <div className="grid-12">
              <div className="col-6 form-group">
                <label className="form-label">Modular Kitchen Requirements</label>
                <input className="form-input" value={form.kitchenReq} onChange={(e) => setForm({ ...form, kitchenReq: e.target.value })} />
              </div>
              <div className="col-6 form-group">
                <label className="form-label">Wardrobe & Storage Requirements</label>
                <input className="form-input" value={form.storageReq} onChange={(e) => setForm({ ...form, storageReq: e.target.value })} />
              </div>
              <div className="col-6 form-group">
                <label className="form-label">Loose Furniture</label>
                <input className="form-input" value={form.furnitureReq} onChange={(e) => setForm({ ...form, furnitureReq: e.target.value })} />
              </div>
              <div className="col-6 form-group">
                <label className="form-label">Lighting & False Ceiling</label>
                <input className="form-input" value={form.lightingReq} onChange={(e) => setForm({ ...form, lightingReq: e.target.value })} />
              </div>
            </div>
            <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', marginTop: 8 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5 }}>
                <input type="checkbox" checked={form.electricalWork} onChange={(e) => setForm({ ...form, electricalWork: e.target.checked })} /> Electrical Rewiring & Points
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5 }}>
                <input type="checkbox" checked={form.plumbingWork} onChange={(e) => setForm({ ...form, plumbingWork: e.target.checked })} /> Plumbing & Sanitary Alterations
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5 }}>
                <input type="checkbox" checked={form.civilWork} onChange={(e) => setForm({ ...form, civilWork: e.target.checked })} /> Civil Demolition / Masonry
              </label>
            </div>
          </div>
        )}

        {step === 4 && (
          <div>
            <h3 className="card-title" style={{ marginBottom: 14 }}>Step 5: Package Tier & Target Budget</h3>
            <div className="stats-grid">
              {[
                ['Economy', 750000],
                ['Standard', 1100000],
                ['Premium', 1650000],
                ['Luxury', 2500000]
              ].map(([tier, amt]) => (
                <div
                  key={tier}
                  className="stat-card"
                  style={{ borderColor: form.packageTier === tier ? 'var(--bronze)' : 'var(--border)' }}
                  onClick={() => setForm({ ...form, packageTier: tier, budget: amt })}
                >
                  <span className="badge badge-bronze">{tier}</span>
                  <div className="stat-value num">{formatINR(amt)}</div>
                  <div className="stat-meta">Target package budget</div>
                </div>
              ))}
            </div>
            <div className="form-group" style={{ maxWidth: 320 }}>
              <label className="form-label">Custom Target Budget (₹)</label>
              <input type="number" className="form-input" value={form.budget} onChange={(e) => setForm({ ...form, budget: e.target.value })} />
            </div>
          </div>
        )}

        {step === 5 && (
          <div>
            <h3 className="card-title" style={{ marginBottom: 14 }}>Step 6: Execution Timeline & Special Notes</h3>
            <div className="grid-12">
              <div className="col-4 form-group">
                <label className="form-label">Target Duration (Weeks)</label>
                <input type="number" min="4" max="32" className="form-input" value={form.timelineWeeks} onChange={(e) => setForm({ ...form, timelineWeeks: e.target.value })} />
              </div>
              <div className="col-8 form-group">
                <label className="form-label">Special Instructions / Vastu / Handover Constraints</label>
                <textarea className="form-textarea" rows={3} value={form.specialNotes} onChange={(e) => setForm({ ...form, specialNotes: e.target.value })} />
              </div>
            </div>
          </div>
        )}

        {step === 6 && (
          <div>
            <h3 className="card-title" style={{ marginBottom: 14 }}>Step 7: Upload Floor Plan or Reference Image</h3>
            <label
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                border: '2px dashed var(--border-strong)',
                borderRadius: 14,
                padding: 40,
                background: 'var(--ivory)',
                cursor: 'pointer'
              }}
            >
              <Upload size={28} color="var(--bronze)" style={{ marginBottom: 10 }} />
              <strong>Click to upload PDF, PNG or JPEG Floor Plan</strong>
              <span style={{ fontSize: 12.5, color: 'var(--text-subtle)', marginTop: 4 }}>
                {form.referenceFile ? `Selected: ${form.referenceFile.fileName}` : 'Saved securely to your project document vault'}
              </span>
              <input type="file" accept="image/*,.pdf" hidden onChange={handleFile} />
            </label>
          </div>
        )}

        {step === 7 && (
          <div>
            <h3 className="card-title" style={{ marginBottom: 14 }}>Step 8: Final Review & Submission</h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14, background: 'var(--ivory)', padding: 18, borderRadius: 12, border: '1px solid var(--border)' }}>
              <div><small style={{ color: 'var(--text-subtle)' }}>Project</small><div><strong>{form.name}</strong></div></div>
              <div><small style={{ color: 'var(--text-subtle)' }}>Property</small><div><strong>{form.propertyType} · {form.areaSqft} sqft</strong></div></div>
              <div><small style={{ color: 'var(--text-subtle)' }}>Style & Tier</small><div><strong>{form.designStyle} · {form.packageTier}</strong></div></div>
              <div><small style={{ color: 'var(--text-subtle)' }}>Target Budget</small><div><strong className="num">{formatINR(form.budget)}</strong></div></div>
              <div><small style={{ color: 'var(--text-subtle)' }}>Rooms Included</small><div><strong>{form.rooms.length} Spaces</strong></div></div>
              <div><small style={{ color: 'var(--text-subtle)' }}>Timeline</small><div><strong>{form.timelineWeeks} Weeks</strong></div></div>
            </div>
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 24, paddingTop: 18, borderTop: '1px solid var(--border)' }}>
          <button className="btn btn-secondary" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0}>
            <ArrowLeft size={15} /> Previous
          </button>
          {step < STEPS.length - 1 ? (
            <button className="btn btn-primary" onClick={() => setStep((s) => s + 1)}>
              Next Step <ArrowRight size={15} />
            </button>
          ) : (
            <button className="btn btn-bronze" onClick={handleSubmit} disabled={busy}>
              <Sparkles size={15} /> {busy ? 'Submitting...' : 'Submit Requirements & Create Project'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
