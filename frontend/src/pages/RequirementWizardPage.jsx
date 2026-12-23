import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, ArrowRight, ArrowLeft, Plus, Trash2, Upload, Sparkles, MapPin, Edit3, X } from 'lucide-react';
import { PageHeader, formatINR } from '../components/UI';
import {
  PROPERTY_TYPES,
  TIMELINE_STAGES,
  buildRequirementRooms,
  getDesignStyles,
  getInteriorScope,
  normalizeRoomCount
} from '../config/propertyTypeConfig';

const STEPS = ['Property', 'Rooms', 'Design Style', 'Interior Scope', 'Budget', 'Timeline', 'Floor Plan Upload', 'Review & Submit'];
const DRAFT_KEY = 'dezine_requirement_wizard_draft';

const emptyAddress = {
  unitNumber: '', buildingName: '', street: '', locality: '', landmark: '',
  city: '', district: '', state: '', postalCode: '', country: 'India'
};

export default function RequirementWizardPage({ properties = [], customers = [], user, api, onComplete, notify }) {
  const initial = useMemo(() => ({
    name: 'My Dream Interior Project',
    propertyId: '',
    customerId: user?.role === 'CUSTOMER' ? user.id : customers[0]?.id || '',
    propertyType: 'Apartment',
    propertyAddress: emptyAddress,
    location: '',
    areaSqft: 1200,
    propertyDetails: '',
    rooms: buildRequirementRooms('Apartment', 2, 2),
    bedroomCount: 2,
    bathroomCount: 2,
    designPreferences: { primaryStyle: 'Contemporary', secondaryStyle: '', colours: [], customPreference: '' },
    interiorScope: getInteriorScope('Apartment'),
    budget: { total: 1100000 },
    packageTier: 'Standard',
    timeline: { weeks: 8, stages: Object.fromEntries(TIMELINE_STAGES.map((name) => [name, true])) },
    floorPlans: [],
    floorPlanDescription: '',
    multipleFloors: false,
    dimensionsConfirmed: false,
    specialNotes: '',
    colourPref: 'Warm Ivory, Charcoal & Bronze',
    currentStep: 0
  }), [user, customers]);

  const [form, setForm] = useState(initial);
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [addressOpen, setAddressOpen] = useState(false);
  const [addressDraft, setAddressDraft] = useState(emptyAddress);
  const [addressErrors, setAddressErrors] = useState({});

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(DRAFT_KEY));
      if (saved?.propertyType) {
        const availableStyles = getDesignStyles(saved.propertyType).map((style) => style.name);
        const savedPreferences = saved.designPreferences || {};
        const bedroomCount = normalizeRoomCount(saved.bedroomCount ?? 2);
        const bathroomCount = normalizeRoomCount(saved.bathroomCount ?? 2);
        const restoredForm = { ...saved };
        delete restoredForm.materialPref;
        setForm({
          ...restoredForm,
          bedroomCount,
          bathroomCount,
          rooms: buildRequirementRooms(saved.propertyType, bedroomCount, bathroomCount, saved.rooms),
          budget: { total: Number.isFinite(Number(saved.budget?.total)) ? Number(saved.budget.total) : 1100000 },
          designPreferences: {
            ...savedPreferences,
            primaryStyle: availableStyles.includes(savedPreferences.primaryStyle) ? savedPreferences.primaryStyle : availableStyles[0] || '',
            secondaryStyle: availableStyles.includes(savedPreferences.secondaryStyle) ? savedPreferences.secondaryStyle : ''
          }
        });
        setStep(saved.currentStep || 0);
        notify?.('Draft restored.', 'success');
      }
    } catch {
      localStorage.removeItem(DRAFT_KEY);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...form, currentStep: step }));
    }, 350);
    return () => clearTimeout(timer);
  }, [form, step]);

  const propertyCategory = useMemo(() => PROPERTY_TYPES.find(([type]) => type === form.propertyType)?.[1] || 'RESIDENTIAL', [form.propertyType]);

  const updateForm = (patch) => setForm((current) => ({ ...current, ...patch }));

  const changePropertyType = (propertyType) => {
    setForm((current) => {
      const bedroomCount = propertyType === 'Studio Apartment' ? 0 : current.propertyType === 'Studio Apartment' ? 2 : current.bedroomCount;
      const bathroomCount = propertyType === 'Studio Apartment' ? 1 : current.propertyType === 'Studio Apartment' ? 2 : current.bathroomCount;
      const styles = getDesignStyles(propertyType).map((style) => style.name);
      const preferences = { ...current.designPreferences };
      if (preferences.primaryStyle && !styles.includes(preferences.primaryStyle)) preferences.primaryStyle = styles[0];
      if (preferences.secondaryStyle && !styles.includes(preferences.secondaryStyle)) preferences.secondaryStyle = '';
      const rooms = buildRequirementRooms(propertyType, bedroomCount, bathroomCount, current.rooms);
      const roomNames = new Set(rooms.map((room) => room.name));
      const interiorScope = getInteriorScope(propertyType).map((item) => {
        const existing = current.interiorScope?.find((scope) => scope.name === item.name);
        const scope = existing || item;
        return scope.room && !roomNames.has(scope.room) ? { ...scope, room: '' } : scope;
      });

      return {
        ...current,
        propertyType,
        bedroomCount,
        bathroomCount,
        rooms,
        designPreferences: preferences,
        interiorScope
      };
    });
  };

  const validateAddress = () => {
    const errors = {};
    if (!addressDraft.unitNumber.trim()) errors.unitNumber = 'Flat / House / Unit Number is required';
    if (!addressDraft.buildingName.trim()) errors.buildingName = 'Building / Property Name is required';
    if (!addressDraft.street.trim()) errors.street = 'Street Address is required';
    if (!addressDraft.locality.trim()) errors.locality = 'Area / Locality is required';
    if (!addressDraft.city.trim()) errors.city = 'City is required';
    if (!addressDraft.state.trim()) errors.state = 'State is required';
    if (!addressDraft.postalCode.trim()) errors.postalCode = 'PIN Code is required';
    else if (!/^\d{6}$/.test(addressDraft.postalCode)) errors.postalCode = 'Enter a valid 6-digit PIN Code';
    if (!addressDraft.country.trim()) errors.country = 'Country is required';
    setAddressErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const openAddress = () => {
    setAddressDraft(form.propertyAddress && form.propertyAddress.city ? form.propertyAddress : emptyAddress);
    setAddressErrors({});
    setAddressOpen(true);
  };

  const saveAddress = async () => {
    if (!validateAddress()) return;
    try {
      const name = [addressDraft.buildingName, addressDraft.unitNumber].filter(Boolean).join(' - ');
      const formattedAddress = [
        addressDraft.unitNumber,
        addressDraft.buildingName,
        addressDraft.street,
        addressDraft.locality,
        addressDraft.landmark,
        addressDraft.city,
        addressDraft.district,
        addressDraft.state,
        addressDraft.postalCode,
        addressDraft.country
      ].filter(Boolean).join(', ');

      const savedProperty = await api(form.propertyId ? `/api/properties/${form.propertyId}` : '/api/properties', {
        method: form.propertyId ? 'PUT' : 'POST',
        body: JSON.stringify({
          name: name || 'Saved Property',
          propertyType: form.propertyType,
          address: formattedAddress,
          city: addressDraft.city,
          state: addressDraft.state,
          pinCode: addressDraft.postalCode,
          builtUpArea: Number(form.areaSqft) || 1200,
          carpetArea: Number(form.areaSqft) || 1200,
          bedrooms: Number(form.bedroomCount),
          bathrooms: Number(form.bathroomCount),
          customerId: form.customerId || undefined
        })
      });
      setForm((current) => ({
        ...current,
        propertyAddress: addressDraft,
        propertyId: savedProperty.id,
        location: addressDraft.city
      }));
      setAddressOpen(false);
      notify?.('Property address saved.', 'success');
    } catch (error) {
      notify?.(error.message || 'Unable to save address', 'error');
    }
  };

  const handleFile = async (event) => {
    const selected = Array.from(event.target.files || []);
    const allowed = selected.filter((file) => /\.(pdf|jpe?g|png|dwg|dxf)$/i.test(file.name));
    const converted = await Promise.all(allowed.map((file) => new Promise((resolve) => {
      if (/\.dwg|\.dxf$/i.test(file.name)) {
        resolve({ fileName: file.name, fileType: file.name.split('.').pop().toUpperCase(), base64Data: null });
        return;
      }
      const reader = new FileReader();
      reader.onload = () => resolve({ fileName: file.name, fileType: file.type.includes('pdf') ? 'PDF' : 'IMAGE', base64Data: reader.result });
      reader.readAsDataURL(file);
    })));
    setForm((current) => ({ ...current, floorPlans: [...current.floorPlans, ...converted] }));
  };

  const updateRoom = (index, patch) => setForm((current) => ({
    ...current,
    rooms: current.rooms.map((room, roomIndex) => roomIndex === index ? { ...room, ...patch } : room),
    interiorScope: patch.name === undefined ? current.interiorScope : current.interiorScope.map((scope) => (
      scope.room === current.rooms[index]?.name ? { ...scope, room: patch.name } : scope
    ))
  }));

  const removeRoom = (index) => setForm((current) => {
    const removedName = current.rooms[index]?.name;
    return {
      ...current,
      rooms: current.rooms.filter((_, roomIndex) => roomIndex !== index),
      interiorScope: current.interiorScope.map((scope) => (
        scope.room === removedName ? { ...scope, room: '' } : scope
      ))
    };
  });

  const updateRoomCount = (field, value) => {
    setForm((current) => {
      const count = normalizeRoomCount(value);
      const bedroomCount = field === 'bedroomCount' ? count : current.bedroomCount;
      const bathroomCount = field === 'bathroomCount' ? count : current.bathroomCount;
      const rooms = buildRequirementRooms(current.propertyType, bedroomCount, bathroomCount, current.rooms);
      const roomNames = new Set(rooms.map((room) => room.name));
      return {
        ...current,
        bedroomCount,
        bathroomCount,
        rooms,
        interiorScope: current.interiorScope.map((scope) => (
          scope.room && !roomNames.has(scope.room) ? { ...scope, room: '' } : scope
        ))
      };
    });
  };

  const addRoom = () => setForm((current) => ({
    ...current,
    rooms: [...current.rooms, { name: 'Custom Room', roomType: 'Custom', lengthFt: 12, widthFt: 10, heightFt: 10, quantity: 1, optional: true, custom: true, specialRequirements: '' }]
  }));

  const missingInformation = () => {
    const missing = [];
    if (!form.name.trim()) missing.push('Project title');
    if (!form.propertyType) missing.push('Property type');
    if (!form.location.trim()) missing.push('City / location');
    if (!form.areaSqft) missing.push('Carpet area');
    if (!form.propertyAddress?.city) missing.push('Property address');
    if (!form.rooms.length) missing.push('At least one room');
    if (!form.designPreferences.primaryStyle) missing.push('Primary design style');
    if (!form.budget.total) missing.push('Total budget');
    return missing;
  };

  const handleSubmit = async () => {
    const missing = missingInformation();
    if (missing.length) {
      notify?.(`Please complete: ${missing.join(', ')}`, 'error');
      return;
    }
    setBusy(true);
    try {
      const draft = { ...form, currentStep: 7 };
      const created = await api('/api/projects', {
        method: 'POST',
        body: JSON.stringify({
          name: form.name,
          propertyType: form.propertyType,
          location: form.location,
          areaSqft: Number(form.areaSqft),
          budget: Number(form.budget.total),
          designStyle: form.designPreferences.primaryStyle,
          packageTier: form.packageTier,
          propertyId: form.propertyId || undefined,
          customerId: form.customerId || undefined,
          rooms: form.rooms.map((room) => ({
            name: room.name,
            roomType: room.roomType,
            lengthFt: Number(room.lengthFt) || 12,
            widthFt: Number(room.widthFt) || 10,
            heightFt: Number(room.heightFt) || 10
          })),
          requirements: {
            designStyle: form.designPreferences.primaryStyle,
            colourPref: form.colourPref,
            furnitureReq: form.interiorScope.find((item) => item.name === 'Furniture')?.notes || '',
            storageReq: form.interiorScope.find((item) => item.name === 'Wardrobe')?.notes || '',
            kitchenReq: form.interiorScope.find((item) => item.name === 'Modular Kitchen')?.notes || '',
            lightingReq: form.interiorScope.find((item) => item.name === 'Lighting')?.notes || '',
            timelineWeeks: Number(form.timeline.weeks),
            specialNotes: form.specialNotes,
            propertyAddressJson: form.propertyAddress,
            wizardDraftJson: draft,
            interiorScopeJson: form.interiorScope,
            budgetJson: form.budget,
            timelineJson: form.timeline,
            floorPlansJson: form.floorPlans
          }
        })
      });

      for (const file of form.floorPlans.filter((item) => item.base64Data)) {
        await api(`/api/projects/${created.id}/documents`, {
          method: 'POST',
          body: JSON.stringify({
            title: file.fileName,
            category: 'Floor Plan',
            fileType: file.fileType,
            fileName: file.fileName,
            base64Data: file.base64Data
          })
        });
      }
      localStorage.removeItem(DRAFT_KEY);
      notify?.(`Project ${created.projectNumber} created and requirements submitted!`);
      if (onComplete) onComplete(created);
    } catch (error) {
      notify?.(error.message || 'Unable to submit requirement draft', 'error');
    } finally {
      setBusy(false);
    }
  };

  const addressField = (key, label, required = false, type = 'text') => (
    <div className="col-6 form-group" key={key}>
      <label className="form-label">{label}{required && <span style={{ color: 'var(--danger)' }}> *</span>}</label>
      <input
        type={type}
        className={`form-input ${addressErrors[key] ? 'is-invalid' : ''}`}
        value={addressDraft[key]}
        onChange={(event) => setAddressDraft((current) => ({ ...current, [key]: event.target.value }))}
      />
      {addressErrors[key] && <div className="invalid-feedback d-block">{addressErrors[key]}</div>}
    </div>
  );

  return (
    <div>
      <PageHeader title="8-Step Interior Requirement Wizard" subtitle="Capture a complete, dynamic requirement for your property" />
      <div className="card" style={{ marginBottom: 20, padding: '16px 20px' }}>
        <div style={{ display: 'flex', gap: 8, overflowX: 'auto' }}>
          {STEPS.map((label, idx) => (
            <button key={label} type="button" onClick={() => setStep(idx)} style={{
              display: 'flex', alignItems: 'center', gap: 8, padding: '7px 12px', borderRadius: 8, border: '1px solid',
              borderColor: step === idx ? 'var(--bronze)' : 'var(--border)',
              background: step === idx ? 'var(--bronze-soft)' : idx < step ? 'var(--success-bg)' : 'var(--white)',
              color: step === idx ? 'var(--bronze-dark)' : idx < step ? 'var(--success)' : 'var(--text-subtle)',
              fontSize: 12.5, fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap'
            }}>
              {idx < step ? <CheckCircle2 size={14} /> : <span>{idx + 1}.</span>} {label}
            </button>
          ))}
        </div>
      </div>

      <div className="card">
        {step === 0 && (
          <div>
            <h3 className="card-title mb-3">Step 1: Property & Project Identity</h3>
            <div className="grid-12">
              <div className="col-6 form-group">
                <label className="form-label">Project Title <span style={{ color: 'var(--danger)' }}>*</span></label>
                <input className="form-input" value={form.name} onChange={(e) => updateForm({ name: e.target.value })} />
              </div>
              <div className="col-6 form-group">
                <label className="form-label">Property Address</label>
                {form.propertyAddress?.city ? (
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', minHeight: 40 }}>
                    <span className="badge badge-success" style={{ maxWidth: '70%', whiteSpace: 'normal', textAlign: 'left' }}>
                      {[form.propertyAddress.unitNumber, form.propertyAddress.buildingName, form.propertyAddress.street, form.propertyAddress.locality, form.propertyAddress.city, form.propertyAddress.state, form.propertyAddress.postalCode].filter(Boolean).join(', ')}
                    </span>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={openAddress}><Edit3 size={13} /> Edit Address</button>
                  </div>
                ) : (
                  <button type="button" className="btn btn-primary" onClick={openAddress}><MapPin size={15} /> Add Address</button>
                )}
              </div>
              <div className="col-4 form-group">
                <label className="form-label">Property Type <span style={{ color: 'var(--danger)' }}>*</span></label>
                <select className="form-select" value={form.propertyType} onChange={(e) => changePropertyType(e.target.value)}>
                  {PROPERTY_TYPES.map(([type, category]) => <option key={type} value={type}>{type} — {category}</option>)}
                </select>
              </div>
              <div className="col-4 form-group">
                <label className="form-label">City / Location <span style={{ color: 'var(--danger)' }}>*</span></label>
                <input className="form-input" value={form.location} onChange={(e) => updateForm({ location: e.target.value })} placeholder="Auto-filled from address" />
              </div>
              <div className="col-4 form-group">
                <label className="form-label">Carpet Area (sq.ft) <span style={{ color: 'var(--danger)' }}>*</span></label>
                <input type="number" min="1" className="form-input" value={form.areaSqft} onChange={(e) => updateForm({ areaSqft: e.target.value })} />
              </div>
              <div className="col-12 form-group">
                <label className="form-label">Property Details</label>
                <textarea className="form-textarea" rows={3} value={form.propertyDetails} onChange={(e) => updateForm({ propertyDetails: e.target.value })} placeholder="Floors, existing condition, access constraints or other details" />
              </div>
            </div>
          </div>
        )}

        {step === 1 && (
          <div>
            <div className="d-flex justify-content-between align-items-center mb-3">
              <h3 className="card-title">Step 2: Room Selection & Dimensions</h3>
              <button type="button" className="btn btn-secondary btn-sm" onClick={addRoom}><Plus size={14} /> Add Room</button>
            </div>
            <div className="mb-3 d-flex gap-3">
              {propertyCategory === 'RESIDENTIAL' && (
                <>
                  <div><label className="form-label">Bedrooms (BHK)</label><input type="number" min="0" max="20" className="form-input" style={{ maxWidth: 110 }} value={form.bedroomCount} onChange={(e) => updateRoomCount('bedroomCount', e.target.value)} /></div>
                  <div><label className="form-label">Bathrooms</label><input type="number" min="0" max="20" className="form-input" style={{ maxWidth: 110 }} value={form.bathroomCount} onChange={(e) => updateRoomCount('bathroomCount', e.target.value)} /></div>
                </>
              )}
            </div>
            {form.rooms.map((room, index) => (
              <div key={`${room.name}-${index}`} className="row g-2 align-items-end mb-2 p-2" style={{ border: '1px solid var(--border)', borderRadius: 10 }}>
                <div className="col-md-3"><label className="form-label">Room Name</label><input className="form-input" value={room.name} onChange={(e) => updateRoom(index, { name: e.target.value, custom: true })} /></div>
                <div className="col-md-2"><label className="form-label">Length (ft)</label><input type="number" className="form-input" value={room.lengthFt} onChange={(e) => updateRoom(index, { lengthFt: Number(e.target.value) })} /></div>
                <div className="col-md-2"><label className="form-label">Width (ft)</label><input type="number" className="form-input" value={room.widthFt} onChange={(e) => updateRoom(index, { widthFt: Number(e.target.value) })} /></div>
                <div className="col-md-2"><label className="form-label">Quantity</label><input type="number" min="1" className="form-input" value={room.quantity} onChange={(e) => updateRoom(index, { quantity: Number(e.target.value) })} /></div>
                <div className="col-md-2"><label className="form-label">Type</label><select className="form-select" value={room.optional ? 'optional' : 'required'} onChange={(e) => updateRoom(index, { optional: e.target.value === 'optional' })}><option value="required">Required</option><option value="optional">Optional</option></select></div>
                <div className="col-md-1 text-end">{!room.generatedRoomKind && <button type="button" className="btn-icon" title="Remove room" onClick={() => removeRoom(index)}><Trash2 size={14} /></button>}</div>
              </div>
            ))}
          </div>
        )}

        {step === 2 && (
          <div>
            <h3 className="card-title mb-3">Step 3: Design Style & Palette Preferences</h3>
            <div className="grid-12">
              {getDesignStyles(form.propertyType).map((style) => (
                <button type="button" key={style.name} className={`col-4 card text-start p-3 ${form.designPreferences.primaryStyle === style.name ? 'border-primary' : ''}`}
                  onClick={() => setForm((c) => ({ ...c, designPreferences: { ...c.designPreferences, primaryStyle: style.name } }))}>
                  <div style={{ height: 72, borderRadius: 8, marginBottom: 10, background: 'linear-gradient(135deg, var(--ivory), #cdb99f)' }} />
                  <strong>{style.name}</strong>
                  <div style={{ fontSize: 12.5, color: 'var(--text-subtle)' }}>{style.description}</div>
                </button>
              ))}
              <div className="col-6 form-group">
                <label className="form-label">Secondary Style</label>
                <select className="form-select" value={form.designPreferences.secondaryStyle} onChange={(e) => updateForm({ designPreferences: { ...form.designPreferences, secondaryStyle: e.target.value } })}>
                  <option value="">None</option>
                  {getDesignStyles(form.propertyType).map((style) => <option key={style.name} value={style.name}>{style.name}</option>)}
                </select>
              </div>
              <div className="col-6 form-group">
                <label className="form-label">Preferred Colours</label>
                <input className="form-input" value={form.colourPref} onChange={(e) => { updateForm({ colourPref: e.target.value }); setForm((c) => ({ ...c, designPreferences: { ...c.designPreferences, colours: e.target.value.split(',').map((v) => v.trim()).filter(Boolean) } })); }} />
              </div>
              <div className="col-12 form-group">
                <label className="form-label">Custom Design Preference</label>
                <textarea className="form-textarea" rows={2} value={form.designPreferences.customPreference} onChange={(e) => updateForm({ designPreferences: { ...form.designPreferences, customPreference: e.target.value } })} />
              </div>
            </div>
          </div>
        )}

        {step === 3 && (
          <div>
            <h3 className="card-title mb-3">Step 4: Interior Scope & Work Requirements</h3>
            {form.interiorScope.map((item, index) => (
              <div key={item.name} className="row g-2 align-items-end mb-2 p-2" style={{ border: '1px solid var(--border)', borderRadius: 10 }}>
                <div className="col-md-3 form-check" style={{ paddingLeft: 36 }}>
                  <input type="checkbox" className="form-check-input" checked={item.selected} onChange={(e) => setForm((c) => ({ ...c, interiorScope: c.interiorScope.map((scope, i) => i === index ? { ...scope, selected: e.target.checked } : scope) }))} />
                  <label className="form-check-label"><strong>{item.name}</strong></label>
                </div>
                <div className="col-md-2"><label className="form-label">Quantity</label><input type="number" min="1" className="form-input" value={item.quantity} onChange={(e) => setForm((c) => ({ ...c, interiorScope: c.interiorScope.map((scope, i) => i === index ? { ...scope, quantity: Number(e.target.value) } : scope) }))} /></div>
                <div className="col-md-3"><label className="form-label">Room Association</label><select className="form-select" value={item.room} onChange={(e) => setForm((c) => ({ ...c, interiorScope: c.interiorScope.map((scope, i) => i === index ? { ...scope, room: e.target.value } : scope) }))}><option value="">Project-wide</option>{form.rooms.map((room) => <option key={room.name} value={room.name}>{room.name}</option>)}</select></div>
                <div className="col-md-4"><label className="form-label">Notes / Special Requirements</label><input className="form-input" value={item.notes} onChange={(e) => setForm((c) => ({ ...c, interiorScope: c.interiorScope.map((scope, i) => i === index ? { ...scope, notes: e.target.value } : scope) }))} /></div>
              </div>
            ))}
          </div>
        )}

        {step === 4 && (
          <div>
            <h3 className="card-title mb-3">Step 5: Total Project Budget</h3>
            <div className="grid-12">
              <div className="col-4 form-group"><label className="form-label">Total Project Budget (₹)</label><input type="number" min="0" className="form-input" value={form.budget.total} onChange={(e) => setForm((c) => ({ ...c, budget: { ...c.budget, total: Number(e.target.value) } }))} /></div>
            </div>
          </div>
        )}

        {step === 5 && (
          <div>
            <h3 className="card-title mb-3">Step 6: Execution Timeline & Stages</h3>
            <div className="col-4 form-group mb-3"><label className="form-label">Target Duration (Weeks)</label><input type="number" min="1" className="form-input" value={form.timeline.weeks} onChange={(e) => setForm((c) => ({ ...c, timeline: { ...c.timeline, weeks: Number(e.target.value) } }))} /></div>
            <div className="grid-12">
              {TIMELINE_STAGES.map((stage) => (
                <label key={stage} className="col-4 form-check mb-2">
                  <input type="checkbox" className="form-check-input" checked={form.timeline.stages[stage]} onChange={(e) => setForm((c) => ({ ...c, timeline: { ...c.timeline, stages: { ...c.timeline.stages, [stage]: e.target.checked } } }))} /> {stage}
                </label>
              ))}
            </div>
            <div className="form-group mt-2"><label className="form-label">Special Instructions / Constraints</label><textarea className="form-textarea" rows={3} value={form.specialNotes} onChange={(e) => updateForm({ specialNotes: e.target.value })} /></div>
          </div>
        )}

        {step === 6 && (
          <div>
            <h3 className="card-title mb-3">Step 7: Upload Floor Plan or Reference Drawing</h3>
            <label style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', border: '2px dashed var(--border-strong)', borderRadius: 14, padding: 32, background: 'var(--ivory)', cursor: 'pointer' }}>
              <Upload size={28} color="var(--bronze)" /><strong className="mt-2">Upload PDF, JPG, PNG, DWG or DXF</strong>
              <span style={{ fontSize: 12.5, color: 'var(--text-subtle)' }}>Multiple drawings are supported</span>
              <input type="file" accept=".pdf,.jpg,.jpeg,.png,.dwg,.dxf" multiple hidden onChange={handleFile} />
            </label>
            {form.floorPlans.map((file, index) => <div key={`${file.fileName}-${index}`} className="d-flex justify-content-between align-items-center mt-2 p-2" style={{ border: '1px solid var(--border)', borderRadius: 8 }}><span>{file.fileName}</span><button type="button" className="btn-icon" onClick={() => setForm((c) => ({ ...c, floorPlans: c.floorPlans.filter((_, i) => i !== index) }))}><Trash2 size={14} /></button></div>)}
            <div className="grid-12 mt-3">
              <div className="col-6 form-check"><input type="checkbox" className="form-check-input" checked={form.multipleFloors} onChange={(e) => updateForm({ multipleFloors: e.target.checked })} /> <label className="form-check-label">Multiple floors / drawings</label></div>
              <div className="col-6 form-check"><input type="checkbox" className="form-check-input" checked={form.dimensionsConfirmed} onChange={(e) => updateForm({ dimensionsConfirmed: e.target.checked })} /> <label className="form-check-label">Dimensions confirmed</label></div>
              <div className="col-12 form-group"><label className="form-label">Floor Plan Description</label><textarea className="form-textarea" rows={3} value={form.floorPlanDescription} onChange={(e) => updateForm({ floorPlanDescription: e.target.value })} /></div>
            </div>
          </div>
        )}

        {step === 7 && (
          <div>
            <h3 className="card-title mb-3">Step 8: Final Review & Submission</h3>
            {missingInformation().length > 0 && <div className="alert alert-warning">Missing mandatory information: {missingInformation().join(', ')}</div>}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14, background: 'var(--ivory)', padding: 18, borderRadius: 12, border: '1px solid var(--border)' }}>
              <div><small>Project</small><div><strong>{form.name}</strong></div></div>
              <div><small>Property</small><div><strong>{form.propertyType} · {form.areaSqft} sqft</strong></div></div>
              <div><small>Address</small><div><strong>{form.propertyAddress?.city ? [form.propertyAddress.locality, form.propertyAddress.city, form.propertyAddress.state].filter(Boolean).join(', ') : 'Not provided'}</strong></div></div>
              <div><small>Style</small><div><strong>{form.designPreferences.primaryStyle}</strong></div></div>
              <div><small>Selected Rooms</small><div><strong>{form.rooms.length} Room(s)</strong></div></div>
              <div><small>Interior Scope</small><div><strong>{form.interiorScope.filter((item) => item.selected).length} Items</strong></div></div>
              <div><small>Target Budget</small><div><strong className="num">{formatINR(form.budget.total)}</strong></div></div>
              <div><small>Timeline</small><div><strong>{form.timeline.weeks} Weeks</strong></div></div>
              <div><small>Uploaded Files</small><div><strong>{form.floorPlans.length} Drawing(s)</strong></div></div>
            </div>
            <div className="mt-3">
              <h4 className="card-title mb-2">Rooms & Dimensions</h4>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
                {form.rooms.map((room, index) => (
                  <div key={`${room.name}-${index}`} style={{ padding: 12, border: '1px solid var(--border)', borderRadius: 10, background: 'var(--white)' }}>
                    <strong>{room.name || `Room ${index + 1}`}</strong>
                    <div className="num" style={{ marginTop: 4, fontSize: 13, color: 'var(--text-muted)' }}>
                      {Number(room.lengthFt) || 0} ft × {Number(room.widthFt) || 0} ft
                    </div>
                    <small>{room.optional ? 'Optional' : 'Required'} · Quantity {Number(room.quantity) || 1}</small>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 24, paddingTop: 18, borderTop: '1px solid var(--border)' }}>
          <button type="button" className="btn btn-secondary" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0}><ArrowLeft size={15} /> Previous</button>
          {step < STEPS.length - 1 ? (
            <button type="button" className="btn btn-primary" onClick={() => setStep((s) => s + 1)}>Next Step <ArrowRight size={15} /></button>
          ) : (
            <button type="button" className="btn btn-bronze" onClick={handleSubmit} disabled={busy}><Sparkles size={15} /> {busy ? 'Submitting...' : 'Submit Requirements & Create Project'}</button>
          )}
        </div>
      </div>

      {addressOpen && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 1050, background: 'rgba(15,25,20,.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div className="card" style={{ width: 'min(720px, 100%)', maxHeight: '92vh', overflowY: 'auto' }}>
            <div className="d-flex justify-content-between align-items-center mb-3">
              <h3 className="card-title mb-0">Property Address Details</h3>
              <button type="button" className="btn-icon" onClick={() => setAddressOpen(false)}><X size={16} /></button>
            </div>
            <div className="grid-12">
              {addressField('unitNumber', 'Flat / House / Unit Number', true)}
              {addressField('buildingName', 'Building / Apartment / Property Name', true)}
              {addressField('street', 'Street Address', true)}
              {addressField('locality', 'Area / Locality', true)}
              {addressField('landmark', 'Landmark')}
              {addressField('city', 'City', true)}
              {addressField('district', 'District')}
              {addressField('state', 'State', true)}
              {addressField('postalCode', 'PIN Code', true)}
              {addressField('country', 'Country', true)}
            </div>
            <div className="d-flex justify-content-end gap-2 mt-3">
              <button type="button" className="btn btn-secondary" onClick={() => setAddressOpen(false)}>Cancel</button>
              <button type="button" className="btn btn-primary" onClick={saveAddress}><MapPin size={15} /> Save Address</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
