import { normalizeEmail, normalizePhone } from '../utils/normalize.js';

export const META_GRAPH_VERSION = process.env.META_GRAPH_API_VERSION || 'v22.0';
export const META_REQUIRED_PERMISSIONS = [
  { key: 'leads_retrieval', label: 'leads_retrieval', requiredFor: 'Reading Instant Form lead submissions', appReviewRequired: true },
  { key: 'pages_show_list', label: 'pages_show_list', requiredFor: 'Listing connected Facebook Pages', appReviewRequired: false },
  { key: 'pages_read_engagement', label: 'pages_read_engagement', requiredFor: 'Reading Page metadata & linked Instagram accounts', appReviewRequired: true },
  { key: 'pages_manage_ads', label: 'pages_manage_ads', requiredFor: 'Accessing Page Lead Forms & ad campaigns', appReviewRequired: true },
  { key: 'ads_management', label: 'ads_management', requiredFor: 'Listing Ad Accounts & campaign performance attribution', appReviewRequired: true },
  { key: 'pages_manage_metadata', label: 'pages_manage_metadata', requiredFor: 'Subscribing Pages to real-time leadgen webhooks', appReviewRequired: true }
];

export const DEFAULT_FIELD_MAPPINGS = {
  full_name: 'name',
  name: 'name',
  email: 'email',
  work_email: 'email',
  phone_number: 'phone',
  phone: 'phone',
  mobile: 'phone',
  city: 'city',
  location: 'city',
  project_type: 'projectType',
  property_type: 'propertyType',
  property_category: 'propertyType',
  area: 'areaSqft',
  area_sqft: 'areaSqft',
  estimated_area: 'areaSqft',
  budget: 'budget',
  estimated_budget: 'budget',
  notes: 'notes',
  comments: 'notes'
};

export const CRM_TARGET_FIELDS = [
  { key: 'name', label: 'Lead Name', required: true },
  { key: 'email', label: 'Email', required: true },
  { key: 'phone', label: 'Phone', required: false },
  { key: 'city', label: 'City', required: false },
  { key: 'projectType', label: 'Project Type (Residential / Commercial)', required: false },
  { key: 'propertyType', label: 'Property Type (Villa / Apartment / Office)', required: false },
  { key: 'areaSqft', label: 'Estimated Area (Sq. Ft.)', required: false },
  { key: 'budget', label: 'Estimated Budget (₹)', required: false },
  { key: 'notes', label: 'Notes / Custom Answer', required: false },
  { key: 'SKIP', label: '-- Skip Field --', required: false }
];

// Deterministic Sandbox Demo catalog used when META_APP_ID is not configured or in Sandbox Demo mode
export const SANDBOX_CATALOG = {
  account: {
    id: 'meta_usr_dezine_01',
    name: 'DEZINE STREET Studio LLP (Business Manager)',
    businessId: 'biz_9482019384'
  },
  businesses: [
    { id: 'biz_9482019384', name: 'DEZINE STREET Studio LLP Portfolio' }
  ],
  pages: [
    {
      pageId: 'pg_ds_blr_101',
      pageName: 'DEZINE STREET Bengaluru',
      instagramAccountId: 'ig_ds_blr_881',
      instagramUsername: '@dezinestreet.blr',
      adAccountId: 'act_550192837',
      authorizationStatus: 'AUTHORIZED',
      webhookSubscribed: true,
      forms: [
        {
          formId: 'frm_luxury_villa_2026',
          formName: 'Luxury Villa Turnkey Interiors 2026',
          adAccountId: 'act_550192837',
          campaignId: 'cmp_villa_q4',
          campaignName: 'Q4 Luxury Villa & Penthouse Lead Gen'
        },
        {
          formId: 'frm_modular_3bhk_2026',
          formName: '3BHK Modular Kitchen & Wardrobe Instant Form',
          adAccountId: 'act_550192837',
          campaignId: 'cmp_modular_blr',
          campaignName: 'Bengaluru Modular Interiors - Instagram Reels'
        }
      ]
    },
    {
      pageId: 'pg_ds_com_202',
      pageName: 'DEZINE STREET Commercial Studios',
      instagramAccountId: 'ig_ds_com_992',
      instagramUsername: '@dezinestreet.commercial',
      adAccountId: 'act_550192899',
      authorizationStatus: 'AUTHORIZED',
      webhookSubscribed: false,
      forms: [
        {
          formId: 'frm_office_fitout_2026',
          formName: 'Corporate Office & Retail Fitout Enquiry',
          adAccountId: 'act_550192899',
          campaignId: 'cmp_office_fitout',
          campaignName: 'Commercial Turnkey Fitout Search & Social'
        }
      ]
    }
  ],
  leads: [
    {
      id: 'meta_lg_900101',
      created_time: new Date(Date.now() - 2 * 86400000).toISOString(),
      ad_id: 'ad_77101',
      campaign_id: 'cmp_villa_q4',
      campaign_name: 'Q4 Luxury Villa & Penthouse Lead Gen',
      form_id: 'frm_luxury_villa_2026',
      form_name: 'Luxury Villa Turnkey Interiors 2026',
      page_id: 'pg_ds_blr_101',
      page_name: 'DEZINE STREET Bengaluru',
      platform: 'INSTAGRAM',
      field_data: [
        { name: 'full_name', values: ['Ananya Deshmukh'] },
        { name: 'email', values: ['ananya.deshmukh@example.com'] },
        { name: 'phone_number', values: ['+91 98450 11234'] },
        { name: 'city', values: ['Bengaluru'] },
        { name: 'project_type', values: ['Residential'] },
        { name: 'property_type', values: ['Villa'] },
        { name: 'area_sqft', values: ['3400'] },
        { name: 'budget', values: ['4200000'] }
      ]
    },
    {
      id: 'meta_lg_900102',
      created_time: new Date(Date.now() - 1 * 86400000).toISOString(),
      ad_id: 'ad_77102',
      campaign_id: 'cmp_modular_blr',
      campaign_name: 'Bengaluru Modular Interiors - Instagram Reels',
      form_id: 'frm_modular_3bhk_2026',
      form_name: '3BHK Modular Kitchen & Wardrobe Instant Form',
      page_id: 'pg_ds_blr_101',
      page_name: 'DEZINE STREET Bengaluru',
      platform: 'INSTAGRAM',
      field_data: [
        { name: 'full_name', values: ['Karthik Subramanian'] },
        { name: 'email', values: ['karthik.sub@example.com'] },
        { name: 'phone_number', values: ['9880122334'] },
        { name: 'city', values: ['Bengaluru'] },
        { name: 'project_type', values: ['Residential'] },
        { name: 'property_type', values: ['Apartment'] },
        { name: 'estimated_area', values: ['1650'] }
      ]
    },
    {
      id: 'meta_lg_900103',
      created_time: new Date(Date.now() - 6 * 3600000).toISOString(),
      ad_id: 'ad_77103',
      campaign_id: 'cmp_office_fitout',
      campaign_name: 'Commercial Turnkey Fitout Search & Social',
      form_id: 'frm_office_fitout_2026',
      form_name: 'Corporate Office & Retail Fitout Enquiry',
      page_id: 'pg_ds_com_202',
      page_name: 'DEZINE STREET Commercial Studios',
      platform: 'FACEBOOK',
      field_data: [
        { name: 'full_name', values: ['Meera Krishnan'] },
        { name: 'work_email', values: ['meera@krestventures.example.com'] },
        { name: 'phone_number', values: ['+91-99002-77889'] },
        { name: 'city', values: ['Hyderabad'] },
        { name: 'project_type', values: ['Commercial'] },
        { name: 'property_type', values: ['Office'] },
        { name: 'area_sqft', values: ['4800'] },
        { name: 'budget', values: ['6500000'] }
      ]
    }
  ]
};

let customFetchImpl = null;
export function setMetaFetchImpl(fn) {
  customFetchImpl = fn;
}

async function metaFetch(url, options = {}, { timeoutMs = 10000, maxRetries = 2 } = {}) {
  const fetchFn = customFetchImpl || globalThis.fetch;
  let lastError = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetchFn(url, { ...options, signal: controller.signal });
      clearTimeout(timer);
      const text = await res.text();
      let data = {};
      try {
        data = text ? JSON.parse(text) : {};
      } catch {
        data = { raw: text };
      }
      if (res.status === 429 || res.status >= 500) {
        if (attempt < maxRetries) {
          await new Promise((r) => setTimeout(r, 150 * (attempt + 1)));
          continue;
        }
      }
      if (!res.ok) {
        const metaErr = data?.error || {};
        const err = new Error(metaErr.message || `Meta Graph API error (${res.status})`);
        err.status = res.status;
        err.metaCode = metaErr.code;
        err.metaSubcode = metaErr.error_subcode;
        err.isTokenExpired = metaErr.code === 190 || res.status === 401;
        err.isPermissionError = metaErr.code === 10 || metaErr.code === 200 || res.status === 403;
        err.isRateLimit = res.status === 429 || metaErr.code === 4 || metaErr.code === 17;
        throw err;
      }
      return data;
    } catch (err) {
      clearTimeout(timer);
      lastError = err;
      if (err.name === 'AbortError') {
        const timeoutErr = new Error(`Meta Graph API request timed out after ${timeoutMs}ms`);
        timeoutErr.status = 504;
        timeoutErr.isTimeout = true;
        lastError = timeoutErr;
      }
      if (attempt < maxRetries && (lastError.isTimeout || lastError.status >= 500 || lastError.status === 429)) {
        await new Promise((r) => setTimeout(r, 150 * (attempt + 1)));
        continue;
      }
      throw lastError;
    }
  }
  throw lastError;
}

export function isLiveMetaConfigured() {
  return Boolean(process.env.META_APP_ID && process.env.META_APP_SECRET && process.env.META_REDIRECT_URI);
}

export function buildOAuthUrl(state) {
  const scopes = META_REQUIRED_PERMISSIONS.map((p) => p.key).join(',');
  const params = new URLSearchParams({
    client_id: process.env.META_APP_ID || '',
    redirect_uri: process.env.META_REDIRECT_URI || '',
    state,
    scope: scopes,
    response_type: 'code'
  });
  return `https://www.facebook.com/${META_GRAPH_VERSION}/dialog/oauth?${params.toString()}`;
}

export async function exchangeCodeForLongLivedToken(code) {
  const tokenUrl = new URL(`https://graph.facebook.com/${META_GRAPH_VERSION}/oauth/access_token`);
  tokenUrl.searchParams.set('client_id', process.env.META_APP_ID);
  tokenUrl.searchParams.set('redirect_uri', process.env.META_REDIRECT_URI);
  tokenUrl.searchParams.set('client_secret', process.env.META_APP_SECRET);
  tokenUrl.searchParams.set('code', code);

  const shortToken = await metaFetch(tokenUrl.toString());

  // Upgrade to long-lived user token (60 days)
  const longUrl = new URL(`https://graph.facebook.com/${META_GRAPH_VERSION}/oauth/access_token`);
  longUrl.searchParams.set('grant_type', 'fb_exchange_token');
  longUrl.searchParams.set('client_id', process.env.META_APP_ID);
  longUrl.searchParams.set('client_secret', process.env.META_APP_SECRET);
  longUrl.searchParams.set('fb_exchange_token', shortToken.access_token);

  const longToken = await metaFetch(longUrl.toString());
  const accessToken = longToken.access_token || shortToken.access_token;
  const expiresIn = Number(longToken.expires_in || shortToken.expires_in || 60 * 86400);
  return {
    accessToken,
    tokenExpiresAt: new Date(Date.now() + expiresIn * 1000)
  };
}

export async function fetchMetaAccountAndPages(accessToken) {
  const me = await metaFetch(
    `https://graph.facebook.com/${META_GRAPH_VERSION}/me?fields=id,name,businesses{id,name},permissions&access_token=${encodeURIComponent(accessToken)}`
  );
  const accountsRes = await metaFetch(
    `https://graph.facebook.com/${META_GRAPH_VERSION}/me/accounts?fields=id,name,access_token,instagram_business_account{id,username}&limit=100&access_token=${encodeURIComponent(accessToken)}`
  );
  return {
    accountId: me.id,
    accountName: me.name || 'Meta Business Account',
    businesses: me.businesses?.data || [],
    permissions: me.permissions?.data || [],
    pages: (accountsRes.data || []).map((p) => ({
      pageId: p.id,
      pageName: p.name,
      pageAccessToken: p.access_token || accessToken,
      instagramAccountId: p.instagram_business_account?.id || null,
      instagramUsername: p.instagram_business_account?.username || null,
      authorizationStatus: p.access_token ? 'AUTHORIZED' : 'PERMISSION_REQUIRED'
    }))
  };
}

export async function fetchPageLeadForms(pageId, pageAccessToken, { isSandbox = false } = {}) {
  if (isSandbox) {
    const pg = SANDBOX_CATALOG.pages.find((p) => p.pageId === pageId);
    return pg ? pg.forms : [];
  }
  const res = await metaFetch(
    `https://graph.facebook.com/${META_GRAPH_VERSION}/${encodeURIComponent(pageId)}/leadgen_forms?fields=id,name,status,leads_count&limit=100&access_token=${encodeURIComponent(pageAccessToken)}`
  );
  return (res.data || []).map((f) => ({
    formId: f.id,
    formName: f.name,
    status: f.status || 'ACTIVE',
    leadsCount: f.leads_count || 0
  }));
}

export async function subscribePageToLeadgenWebhook(pageId, pageAccessToken, { isSandbox = false } = {}) {
  if (isSandbox) return { success: true };
  return metaFetch(
    `https://graph.facebook.com/${META_GRAPH_VERSION}/${encodeURIComponent(pageId)}/subscribed_apps`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        subscribed_fields: 'leadgen',
        access_token: pageAccessToken
      }).toString()
    }
  );
}

export async function fetchFormLeadsPaginated(formId, pageAccessToken, { startDate, endDate, limit = 50, isSandbox = false, pageId } = {}) {
  if (isSandbox) {
    let items = SANDBOX_CATALOG.leads.filter((l) => (!formId || l.form_id === formId) && (!pageId || l.page_id === pageId));
    if (startDate) {
      const startTs = new Date(startDate).getTime();
      if (!Number.isNaN(startTs)) items = items.filter((l) => new Date(l.created_time).getTime() >= startTs);
    }
    if (endDate) {
      const endTs = new Date(endDate).getTime() + 86399999;
      if (!Number.isNaN(endTs)) items = items.filter((l) => new Date(l.created_time).getTime() <= endTs);
    }
    return { leads: items, pagesFetched: 1 };
  }

  const allLeads = [];
  let pagesFetched = 0;
  const params = new URLSearchParams({
    fields: 'id,created_time,ad_id,ad_name,campaign_id,campaign_name,form_id,platform,field_data',
    limit: String(Math.min(Math.max(Number(limit) || 50, 1), 100)),
    access_token: pageAccessToken
  });
  const filtering = [];
  if (startDate) {
    const unixStart = Math.floor(new Date(startDate).getTime() / 1000);
    if (!Number.isNaN(unixStart)) filtering.push({ field: 'time_created', operator: 'GREATER_THAN_OR_EQUAL', value: unixStart });
  }
  if (endDate) {
    const unixEnd = Math.floor(new Date(endDate).getTime() / 1000) + 86399;
    if (!Number.isNaN(unixEnd)) filtering.push({ field: 'time_created', operator: 'LESS_THAN', value: unixEnd });
  }
  if (filtering.length) params.set('filtering', JSON.stringify(filtering));

  let nextUrl = `https://graph.facebook.com/${META_GRAPH_VERSION}/${encodeURIComponent(formId)}/leads?${params.toString()}`;
  while (nextUrl && pagesFetched < 20) {
    const data = await metaFetch(nextUrl);
    if (Array.isArray(data.data)) allLeads.push(...data.data);
    pagesFetched += 1;
    nextUrl = data.paging?.next || null;
  }
  return { leads: allLeads, pagesFetched };
}

export async function fetchSingleLeadById(leadgenId, accessToken, { isSandbox = false } = {}) {
  if (isSandbox) {
    const found = SANDBOX_CATALOG.leads.find((l) => l.id === leadgenId);
    if (found) return found;
    return {
      id: leadgenId,
      created_time: new Date().toISOString(),
      ad_id: 'ad_webhook_sandbox',
      campaign_id: 'cmp_villa_q4',
      campaign_name: 'Q4 Luxury Villa & Penthouse Lead Gen',
      form_id: 'frm_luxury_villa_2026',
      form_name: 'Luxury Villa Turnkey Interiors 2026',
      page_id: 'pg_ds_blr_101',
      platform: 'FACEBOOK',
      field_data: [
        { name: 'full_name', values: ['Webhook Prospect'] },
        { name: 'email', values: [`webhook.${leadgenId}@example.com`] },
        { name: 'phone_number', values: ['9845099887'] },
        { name: 'city', values: ['Bengaluru'] },
        { name: 'property_type', values: ['Apartment'] }
      ]
    };
  }
  return metaFetch(
    `https://graph.facebook.com/${META_GRAPH_VERSION}/${encodeURIComponent(leadgenId)}?fields=id,created_time,ad_id,campaign_id,campaign_name,form_id,platform,field_data&access_token=${encodeURIComponent(accessToken)}`
  );
}

function parseNumericValue(raw) {
  if (raw === null || raw === undefined || raw === '') return 0;
  const cleaned = String(raw).replace(/[^\d.]/g, '');
  const num = Number(cleaned);
  return Number.isFinite(num) && num >= 0 ? num : 0;
}

export function mapMetaLeadToCrm(metaLead, customMappings = {}, fallbackContext = {}) {
  const mergedMap = { ...DEFAULT_FIELD_MAPPINGS, ...customMappings };
  const rawFields = {};
  const mapped = {
    name: '',
    email: '',
    phone: '',
    city: '',
    projectType: '',
    propertyType: '',
    areaSqft: 0,
    budget: 0,
    notes: ''
  };
  const extraNotes = [];

  for (const item of metaLead.field_data || []) {
    const key = String(item.name || '').trim().toLowerCase();
    const val = Array.isArray(item.values) ? String(item.values[0] || '').trim() : String(item.value || '').trim();
    if (!key) continue;
    rawFields[key] = val;
    const target = mergedMap[key];
    if (target === 'SKIP') continue;
    if (target && Object.prototype.hasOwnProperty.call(mapped, target)) {
      if (target === 'areaSqft' || target === 'budget') {
        mapped[target] = parseNumericValue(val);
      } else {
        mapped[target] = val;
      }
    } else if (val) {
      extraNotes.push(`${item.name}: ${val}`);
    }
  }

  const normalizedPlatform = String(metaLead.platform || fallbackContext.sourcePlatform || 'FACEBOOK').toUpperCase();
  const sourcePlatform = normalizedPlatform.includes('IG') || normalizedPlatform.includes('INSTAGRAM')
    ? 'INSTAGRAM'
    : 'FACEBOOK';

  const resolvedPropertyType = mapped.propertyType || (mapped.projectType === 'Commercial' ? 'Commercial' : 'Apartment');
  const noteParts = [
    mapped.notes,
    mapped.projectType ? `Project Type: ${mapped.projectType}` : '',
    extraNotes.length ? `Meta Form Responses: ${extraNotes.join(' | ')}` : ''
  ].filter(Boolean);

  return {
    metaLeadId: String(metaLead.id),
    metaPageId: String(metaLead.page_id || fallbackContext.pageId || ''),
    metaFormId: String(metaLead.form_id || fallbackContext.formId || ''),
    metaAdId: metaLead.ad_id ? String(metaLead.ad_id) : null,
    metaCampaignId: metaLead.campaign_id ? String(metaLead.campaign_id) : (fallbackContext.campaignId || null),
    metaCreatedAt: metaLead.created_time ? new Date(metaLead.created_time) : new Date(),
    campaign: metaLead.campaign_name || fallbackContext.campaignName || null,
    formName: metaLead.form_name || fallbackContext.formName || null,
    pageName: metaLead.page_name || fallbackContext.pageName || null,
    source: 'Meta',
    sourcePlatform,
    name: mapped.name.trim(),
    email: normalizeEmail(mapped.email),
    phone: mapped.phone.trim(),
    normalizedPhone: normalizePhone(mapped.phone) || null,
    city: mapped.city.trim() || null,
    projectType: mapped.projectType || (resolvedPropertyType === 'Commercial' || resolvedPropertyType === 'Office' ? 'Commercial' : 'Residential'),
    propertyType: resolvedPropertyType,
    areaSqft: mapped.areaSqft || 0,
    budget: mapped.budget || 0, // Never invent fake budget if Meta form omitted it
    notes: noteParts.join(' | ') || null,
    rawFields
  };
}
