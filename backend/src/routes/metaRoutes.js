import express from 'express';
import { z } from 'zod';
import { auth, recordAudit } from '../middleware/auth.js';
import { prisma, CRM_ROLES } from '../utils/roles.js';
import { normalizeEmail, normalizePhone } from '../utils/normalize.js';
import {
  encryptSecret,
  decryptSecret,
  isMetaEncryptionReady,
  signOAuthState,
  verifyOAuthState,
  verifyMetaWebhookSignature,
  sanitizeIntegration
} from '../utils/metaCrypto.js';
import {
  META_GRAPH_VERSION,
  META_REQUIRED_PERMISSIONS,
  DEFAULT_FIELD_MAPPINGS,
  CRM_TARGET_FIELDS,
  SANDBOX_CATALOG,
  isLiveMetaConfigured,
  buildOAuthUrl,
  exchangeCodeForLongLivedToken,
  fetchMetaAccountAndPages,
  fetchPageLeadForms,
  subscribePageToLeadgenWebhook,
  fetchFormLeadsPaginated,
  fetchSingleLeadById,
  mapMetaLeadToCrm
} from '../services/metaGraphService.js';

const router = express.Router();

async function getActiveIntegration(businessScope = 'default') {
  return prisma.metaIntegration.findFirst({
    where: { businessScope, connectionStatus: { not: 'DISCONNECTED' } },
    include: {
      pages: { include: { leadSources: true }, orderBy: { createdAt: 'asc' } },
      mappings: true
    },
    orderBy: { updatedAt: 'desc' }
  });
}

async function getMappingsMap(integrationId) {
  const rows = await prisma.metaFieldMapping.findMany({ where: { integrationId } });
  const map = {};
  for (const r of rows) {
    map[r.metaFieldName.toLowerCase()] = r.crmFieldName;
  }
  return map;
}

async function findDuplicateLead(mapped, businessScope = 'default') {
  const exactMeta = await prisma.lead.findFirst({
    where: { businessScope, metaLeadId: mapped.metaLeadId },
    select: { id: true, name: true, email: true, phone: true, stage: true, source: true, metaLeadId: true, createdAt: true }
  });
  if (exactMeta) {
    return { duplicateType: 'META_ID', existingLead: exactMeta };
  }

  const orClauses = [];
  if (mapped.email) orClauses.push({ email: mapped.email });
  if (mapped.normalizedPhone && mapped.normalizedPhone.length >= 7) {
    orClauses.push({ normalizedPhone: mapped.normalizedPhone });
  }
  if (orClauses.length) {
    const contactMatch = await prisma.lead.findFirst({
      where: { OR: orClauses },
      select: { id: true, name: true, email: true, phone: true, stage: true, source: true, metaLeadId: true, createdAt: true },
      orderBy: { createdAt: 'desc' }
    });
    if (contactMatch) {
      return { duplicateType: 'CONTACT_MATCH', existingLead: contactMatch };
    }
  }
  return { duplicateType: null, existingLead: null };
}

// ── 1. PUBLIC META WEBHOOK ENDPOINTS (VERIFIED BY TOKEN / HMAC SIGNATURE) ───────
router.get('/webhook', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];
  const verifyToken = process.env.META_WEBHOOK_VERIFY_TOKEN || (process.env.NODE_ENV !== 'production' ? 'dezine-street-meta-verify' : '');

  if (!verifyToken) {
    return res.status(503).json({ message: 'Meta webhook verify token is not configured.' });
  }
  if (mode === 'subscribe' && token === verifyToken && challenge) {
    return res.status(200).send(String(challenge));
  }
  return res.status(403).json({ message: 'Webhook verification failed' });
});

router.post('/webhook', async (req, res) => {
  const sigHeader = req.headers['x-hub-signature-256'];
  const rawBody = req.rawBody || JSON.stringify(req.body || {});
  const sigCheck = verifyMetaWebhookSignature(rawBody, sigHeader);
  if (!sigCheck.valid) {
    return res.status(403).json({ message: sigCheck.reason });
  }

  const payload = req.body;
  if (!payload || payload.object !== 'page' || !Array.isArray(payload.entry)) {
    return res.status(400).json({ message: 'Invalid Meta webhook payload' });
  }

  const integration = await getActiveIntegration('default');
  if (!integration) {
    return res.status(200).json({ status: 'ignored', reason: 'No active Meta integration' });
  }

  const isSandbox = integration.connectionStatus === 'SANDBOX_DEMO';
  const token = decryptSecret(integration.encryptedAccessToken);
  const customMappings = await getMappingsMap(integration.id);

  let fetched = 0;
  let imported = 0;
  let skipped = 0;
  let failed = 0;
  const failedRecords = [];

  for (const entry of payload.entry) {
    for (const change of entry.changes || []) {
      if (change.field !== 'leadgen' || !change.value?.leadgen_id) continue;
      fetched += 1;
      const leadgenId = String(change.value.leadgen_id);
      const pageId = String(change.value.page_id || entry.id || '');
      const formId = String(change.value.form_id || '');

      try {
        const existing = await prisma.lead.findFirst({
          where: { businessScope: integration.businessScope, metaLeadId: leadgenId }
        });
        if (existing) {
          skipped += 1;
          continue;
        }

        const pageRecord = integration.pages.find((p) => p.pageId === pageId);
        const pageToken = decryptSecret(pageRecord?.encryptedPageToken) || token;
        const fullMetaLead = await fetchSingleLeadById(leadgenId, pageToken, { isSandbox });
        const mapped = mapMetaLeadToCrm(fullMetaLead, customMappings, {
          pageId,
          formId,
          pageName: pageRecord?.pageName
        });

        if (!mapped.name || !mapped.email) {
          failed += 1;
          failedRecords.push({ metaLeadId: leadgenId, error: 'Missing required name or email after mapping' });
          continue;
        }

        await prisma.lead.create({
          data: {
            name: mapped.name,
            email: mapped.email,
            phone: mapped.phone || null,
            normalizedPhone: mapped.normalizedPhone,
            city: mapped.city,
            propertyType: mapped.propertyType || 'Apartment',
            areaSqft: mapped.areaSqft || 0,
            budget: mapped.budget || 0,
            source: 'Meta',
            sourcePlatform: mapped.sourcePlatform,
            campaign: mapped.campaign,
            metaLeadId: mapped.metaLeadId,
            metaPageId: mapped.metaPageId,
            metaFormId: mapped.metaFormId,
            metaAdId: mapped.metaAdId,
            metaCampaignId: mapped.metaCampaignId,
            metaCreatedAt: mapped.metaCreatedAt,
            importStatus: 'IMPORTED',
            importedAt: new Date(),
            businessScope: integration.businessScope,
            stage: 'NEW',
            priority: 'MEDIUM',
            notes: mapped.notes,
            createdAt: mapped.metaCreatedAt
          }
        });
        imported += 1;
      } catch (err) {
        failed += 1;
        failedRecords.push({ metaLeadId: leadgenId, error: err.message });
      }
    }
  }

  if (fetched > 0) {
    await prisma.metaSyncLog.create({
      data: {
        integrationId: integration.id,
        syncType: 'WEBHOOK',
        pageName: integration.pages[0]?.pageName || 'Meta Webhook',
        recordsFetched: fetched,
        recordsImported: imported,
        recordsSkipped: skipped,
        recordsFailed: failed,
        status: failed > 0 ? (imported > 0 ? 'PARTIAL' : 'FAILED') : 'COMPLETED',
        failedRecordsJson: failedRecords.length ? failedRecords : undefined,
        importedBy: 'Meta Webhook',
        completedAt: new Date()
      }
    });
    await prisma.metaIntegration.update({
      where: { id: integration.id },
      data: { lastSyncAt: new Date() }
    });
  }

  return res.status(200).json({ status: 'processed', fetched, imported, skipped, failed });
});

// ── 2. CONNECTION STATUS & OAUTH LIFECYCLE ─────────────────────────────────────
router.get('/status', auth(CRM_ROLES), async (req, res) => {
  const integration = await getActiveIntegration('default');
  res.json({
    configured: isLiveMetaConfigured(),
    encryptionConfigured: isMetaEncryptionReady(),
    graphVersion: META_GRAPH_VERSION,
    requiredPermissions: META_REQUIRED_PERMISSIONS,
    webhookUrlHint: '/api/meta/webhook',
    integration: sanitizeIntegration(integration)
  });
});

router.post('/oauth/start', auth(['SUPER_ADMIN', 'ADMIN']), async (req, res) => {
  const { sandboxDemo = false } = req.body || {};

  if (!isMetaEncryptionReady()) {
    return res.status(503).json({
      mode: 'ENCRYPTION_NOT_CONFIGURED',
      message: 'META_ENCRYPTION_KEY (minimum 16 characters) must be configured in server environment variables before connecting Meta integration.'
    });
  }

  if (sandboxDemo || !isLiveMetaConfigured()) {
    if (!sandboxDemo && !isLiveMetaConfigured()) {
      return res.status(400).json({
        mode: 'NOT_CONFIGURED',
        message: 'Meta App credentials (META_APP_ID, META_APP_SECRET, META_REDIRECT_URI) are not configured on this server. You can connect in Sandbox Demo Mode to test the full Meta Lead Ads workflow.'
      });
    }

    const encryptedDemoToken = encryptSecret('sandbox_demo_meta_token');
    const existing = await prisma.metaIntegration.findFirst({ where: { businessScope: 'default' } });
    const integration = existing
      ? await prisma.metaIntegration.update({
          where: { id: existing.id },
          data: {
            businessId: SANDBOX_CATALOG.account.businessId,
            accountId: SANDBOX_CATALOG.account.id,
            accountName: SANDBOX_CATALOG.account.name,
            connectionStatus: 'SANDBOX_DEMO',
            encryptedAccessToken: encryptedDemoToken,
            tokenExpiresAt: new Date(Date.now() + 60 * 86400000),
            grantedPermissionsJson: META_REQUIRED_PERMISSIONS.map((p) => ({ permission: p.key, status: 'granted' })),
            createdById: req.user.id
          }
        })
      : await prisma.metaIntegration.create({
          data: {
            businessScope: 'default',
            businessId: SANDBOX_CATALOG.account.businessId,
            accountId: SANDBOX_CATALOG.account.id,
            accountName: SANDBOX_CATALOG.account.name,
            connectionStatus: 'SANDBOX_DEMO',
            encryptedAccessToken: encryptedDemoToken,
            tokenExpiresAt: new Date(Date.now() + 60 * 86400000),
            grantedPermissionsJson: META_REQUIRED_PERMISSIONS.map((p) => ({ permission: p.key, status: 'granted' })),
            createdById: req.user.id
          }
        });

    for (const pg of SANDBOX_CATALOG.pages) {
      const savedPage = await prisma.metaPage.upsert({
        where: { integrationId_pageId: { integrationId: integration.id, pageId: pg.pageId } },
        update: {
          pageName: pg.pageName,
          instagramAccountId: pg.instagramAccountId,
          instagramUsername: pg.instagramUsername,
          adAccountId: pg.adAccountId,
          authorizationStatus: pg.authorizationStatus,
          webhookSubscribed: pg.webhookSubscribed,
          encryptedPageToken: encryptSecret(`sandbox_page_${pg.pageId}`)
        },
        create: {
          integrationId: integration.id,
          pageId: pg.pageId,
          pageName: pg.pageName,
          instagramAccountId: pg.instagramAccountId,
          instagramUsername: pg.instagramUsername,
          adAccountId: pg.adAccountId,
          authorizationStatus: pg.authorizationStatus,
          webhookSubscribed: pg.webhookSubscribed,
          encryptedPageToken: encryptSecret(`sandbox_page_${pg.pageId}`)
        }
      });

      for (const frm of pg.forms) {
        await prisma.metaLeadSource.upsert({
          where: { pageId_formId: { pageId: savedPage.id, formId: frm.formId } },
          update: {
            metaPageId: pg.pageId,
            formName: frm.formName,
            adAccountId: frm.adAccountId,
            campaignId: frm.campaignId,
            campaignName: frm.campaignName,
            isEnabled: true
          },
          create: {
            pageId: savedPage.id,
            metaPageId: pg.pageId,
            formId: frm.formId,
            formName: frm.formName,
            adAccountId: frm.adAccountId,
            campaignId: frm.campaignId,
            campaignName: frm.campaignName,
            isEnabled: true
          }
        });
      }
    }

    await recordAudit(req.user.id, 'META_SANDBOX_CONNECTED', 'MetaIntegration', integration.id, 'Connected Meta Sandbox Demo Mode');
    const full = await getActiveIntegration('default');
    return res.json({ mode: 'SANDBOX_DEMO', integration: sanitizeIntegration(full) });
  }

  const state = signOAuthState({ userId: req.user.id, businessScope: 'default' });
  const authUrl = buildOAuthUrl(state);
  return res.json({ mode: 'OAUTH', authUrl });
});

router.get('/oauth/callback', async (req, res) => {
  if (!isMetaEncryptionReady()) {
    return res.status(503).json({
      message: 'META_ENCRYPTION_KEY (minimum 16 characters) must be configured in server environment variables before completing Meta OAuth.'
    });
  }
  const { code, state, error, error_description: errorDesc } = req.query;
  if (error) {
    return res.status(400).json({ message: errorDesc || `Meta OAuth rejected: ${error}` });
  }
  const stateCheck = verifyOAuthState(String(state || ''));
  if (!stateCheck.valid) {
    return res.status(400).json({ message: stateCheck.error });
  }
  if (!code) {
    return res.status(400).json({ message: 'Missing Meta OAuth authorization code' });
  }

  try {
    const { accessToken, tokenExpiresAt } = await exchangeCodeForLongLivedToken(String(code));
    const profile = await fetchMetaAccountAndPages(accessToken);

    const existing = await prisma.metaIntegration.findFirst({ where: { businessScope: stateCheck.payload.businessScope || 'default' } });
    const integration = existing
      ? await prisma.metaIntegration.update({
          where: { id: existing.id },
          data: {
            businessId: profile.businesses?.[0]?.id || null,
            accountId: profile.accountId,
            accountName: profile.accountName,
            connectionStatus: 'CONNECTED',
            encryptedAccessToken: encryptSecret(accessToken),
            tokenExpiresAt,
            grantedPermissionsJson: profile.permissions,
            createdById: stateCheck.payload.userId || null
          }
        })
      : await prisma.metaIntegration.create({
          data: {
            businessScope: stateCheck.payload.businessScope || 'default',
            businessId: profile.businesses?.[0]?.id || null,
            accountId: profile.accountId,
            accountName: profile.accountName,
            connectionStatus: 'CONNECTED',
            encryptedAccessToken: encryptSecret(accessToken),
            tokenExpiresAt,
            grantedPermissionsJson: profile.permissions,
            createdById: stateCheck.payload.userId || null
          }
        });

    for (const pg of profile.pages) {
      const savedPage = await prisma.metaPage.upsert({
        where: { integrationId_pageId: { integrationId: integration.id, pageId: pg.pageId } },
        update: {
          pageName: pg.pageName,
          instagramAccountId: pg.instagramAccountId,
          instagramUsername: pg.instagramUsername,
          authorizationStatus: pg.authorizationStatus,
          encryptedPageToken: encryptSecret(pg.pageAccessToken)
        },
        create: {
          integrationId: integration.id,
          pageId: pg.pageId,
          pageName: pg.pageName,
          instagramAccountId: pg.instagramAccountId,
          instagramUsername: pg.instagramUsername,
          authorizationStatus: pg.authorizationStatus,
          encryptedPageToken: encryptSecret(pg.pageAccessToken)
        }
      });

      if (pg.authorizationStatus === 'AUTHORIZED') {
        try {
          const forms = await fetchPageLeadForms(pg.pageId, pg.pageAccessToken);
          for (const frm of forms) {
            await prisma.metaLeadSource.upsert({
              where: { pageId_formId: { pageId: savedPage.id, formId: frm.formId } },
              update: { metaPageId: pg.pageId, formName: frm.formName },
              create: { pageId: savedPage.id, metaPageId: pg.pageId, formId: frm.formId, formName: frm.formName }
            });
          }
        } catch {
          // Page-level leads_retrieval may require Business Verification / App Review
        }
      }
    }

    await recordAudit(stateCheck.payload.userId, 'META_OAUTH_CONNECTED', 'MetaIntegration', integration.id, `Connected ${profile.accountName}`);
    if (req.headers.accept?.includes('application/json')) {
      const full = await getActiveIntegration('default');
      return res.json({ status: 'connected', integration: sanitizeIntegration(full) });
    }
    return res.redirect('/admin/crm/leads?meta_connected=1');
  } catch (err) {
    return res.status(err.status || 500).json({ message: err.message || 'Meta OAuth callback failed' });
  }
});

router.post('/disconnect', auth(['SUPER_ADMIN', 'ADMIN']), async (req, res) => {
  const integration = await getActiveIntegration('default');
  if (!integration) return res.json({ status: 'disconnected' });

  await prisma.metaPage.updateMany({
    where: { integrationId: integration.id },
    data: { encryptedPageToken: null, authorizationStatus: 'REVOKED' }
  });
  await prisma.metaIntegration.update({
    where: { id: integration.id },
    data: { connectionStatus: 'DISCONNECTED', encryptedAccessToken: null }
  });
  await recordAudit(req.user.id, 'META_DISCONNECTED', 'MetaIntegration', integration.id, 'Disconnected Meta Business integration');
  return res.json({ status: 'disconnected' });
});

router.post('/pages/:pageId/subscribe', auth(['SUPER_ADMIN', 'ADMIN']), async (req, res) => {
  const integration = await getActiveIntegration('default');
  if (!integration) return res.status(400).json({ message: 'No active Meta integration' });

  const page = integration.pages.find((p) => p.pageId === req.params.pageId || p.id === req.params.pageId);
  if (!page) return res.status(404).json({ message: 'Meta Page not found' });

  const pageToken = decryptSecret(page.encryptedPageToken) || decryptSecret(integration.encryptedAccessToken);
  try {
    await subscribePageToLeadgenWebhook(page.pageId, pageToken, {
      isSandbox: integration.connectionStatus === 'SANDBOX_DEMO'
    });
    const updated = await prisma.metaPage.update({
      where: { id: page.id },
      data: { webhookSubscribed: true }
    });
    const { encryptedPageToken, ...safePage } = updated;
    res.json({ page: safePage });
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
});

// ── 3. FIELD MAPPINGS ──────────────────────────────────────────────────────────
router.get('/mappings', auth(CRM_ROLES), async (_req, res) => {
  const integration = await getActiveIntegration('default');
  const saved = integration ? await getMappingsMap(integration.id) : {};
  res.json({
    crmTargetFields: CRM_TARGET_FIELDS,
    defaultMappings: DEFAULT_FIELD_MAPPINGS,
    customMappings: saved
  });
});

router.put('/mappings', auth(['SUPER_ADMIN', 'ADMIN']), async (req, res) => {
  const schema = z.object({
    mappings: z.record(z.string(), z.string())
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: 'Invalid field mappings payload' });

  const integration = await getActiveIntegration('default');
  if (!integration) return res.status(400).json({ message: 'Connect a Meta account first' });

  for (const [metaField, crmField] of Object.entries(parsed.data.mappings)) {
    const cleanMeta = metaField.trim().toLowerCase();
    if (!cleanMeta) continue;
    await prisma.metaFieldMapping.upsert({
      where: { integrationId_metaFieldName: { integrationId: integration.id, metaFieldName: cleanMeta } },
      update: { crmFieldName: crmField },
      create: { integrationId: integration.id, metaFieldName: cleanMeta, crmFieldName: crmField }
    });
  }
  await recordAudit(req.user.id, 'META_MAPPINGS_UPDATED', 'MetaIntegration', integration.id, 'Updated Meta field mappings');
  res.json({ customMappings: await getMappingsMap(integration.id) });
});

// ── 4. LEAD PREVIEW & MANUAL PAGINATED IMPORT ──────────────────────────────────
router.post('/leads/preview', auth(CRM_ROLES), async (req, res) => {
  const { pageId, formId, campaignId, startDate, endDate, importFilter = 'ALL', limit = 50 } = req.body || {};
  const integration = await getActiveIntegration('default');
  if (!integration) return res.status(400).json({ message: 'Connect your Meta account first.' });

  if (integration.tokenExpiresAt && new Date(integration.tokenExpiresAt) < new Date()) {
    await prisma.metaIntegration.update({ where: { id: integration.id }, data: { connectionStatus: 'EXPIRED' } });
    return res.status(401).json({ message: 'Meta access token has expired. Please reconnect your Meta account.' });
  }

  const isSandbox = integration.connectionStatus === 'SANDBOX_DEMO';
  const page = integration.pages.find((p) => p.pageId === pageId) || integration.pages[0];
  if (!page) return res.status(400).json({ message: 'No authorized Facebook Page found.' });
  if (page.authorizationStatus !== 'AUTHORIZED') {
    return res.status(403).json({
      message: `Page "${page.pageName}" lacks lead_retrieval authorization. Check Business Manager Lead Access & App Review permissions.`
    });
  }

  const pageToken = decryptSecret(page.encryptedPageToken) || decryptSecret(integration.encryptedAccessToken);
  const customMappings = await getMappingsMap(integration.id);

  try {
    const { leads: rawLeads, pagesFetched } = await fetchFormLeadsPaginated(formId, pageToken, {
      startDate,
      endDate,
      limit,
      isSandbox,
      pageId: page.pageId
    });

    const filteredRaw = campaignId
      ? rawLeads.filter((l) => !l.campaign_id || l.campaign_id === campaignId)
      : rawLeads;

    const discoveredFieldsSet = new Set();
    const previewRows = [];

    for (const raw of filteredRaw) {
      for (const fd of raw.field_data || []) {
        if (fd.name) discoveredFieldsSet.add(String(fd.name).toLowerCase());
      }
      const sourceObj = page.leadSources.find((s) => s.formId === (raw.form_id || formId));
      const mapped = mapMetaLeadToCrm(raw, customMappings, {
        pageId: page.pageId,
        pageName: page.pageName,
        formId: raw.form_id || formId,
        formName: sourceObj?.formName,
        campaignId: raw.campaign_id || sourceObj?.campaignId,
        campaignName: raw.campaign_name || sourceObj?.campaignName
      });

      const dup = await findDuplicateLead(mapped, integration.businessScope);
      const alreadyImported = dup.duplicateType === 'META_ID';

      if (importFilter === 'NOT_IMPORTED' && alreadyImported) continue;
      if (importFilter === 'IMPORTED' && !alreadyImported) continue;

      previewRows.push({
        ...mapped,
        alreadyImported,
        duplicateType: dup.duplicateType,
        existingLead: dup.existingLead,
        defaultAction: alreadyImported ? 'SKIP' : dup.duplicateType === 'CONTACT_MATCH' ? 'SKIP' : 'CREATE_NEW'
      });
    }

    res.json({
      leads: previewRows,
      discoveredFields: Array.from(discoveredFieldsSet),
      pagesFetched
    });
  } catch (err) {
    if (err.isTokenExpired) {
      await prisma.metaIntegration.update({ where: { id: integration.id }, data: { connectionStatus: 'EXPIRED' } });
    }
    res.status(err.status || 500).json({ message: err.message || 'Failed to fetch leads from Meta' });
  }
});

router.post('/leads/import', auth(CRM_ROLES), async (req, res) => {
  const schema = z.object({
    leads: z.array(z.object({
      metaLeadId: z.string().min(1),
      metaPageId: z.string().optional().nullable(),
      metaFormId: z.string().optional().nullable(),
      metaAdId: z.string().optional().nullable(),
      metaCampaignId: z.string().optional().nullable(),
      metaCreatedAt: z.string().optional().nullable(),
      campaign: z.string().optional().nullable(),
      formName: z.string().optional().nullable(),
      pageName: z.string().optional().nullable(),
      sourcePlatform: z.string().optional().nullable(),
      name: z.string().optional().default(''),
      email: z.string().optional().default(''),
      phone: z.string().optional().nullable(),
      city: z.string().optional().nullable(),
      propertyType: z.string().optional().nullable(),
      areaSqft: z.coerce.number().nonnegative().optional().default(0),
      budget: z.coerce.number().nonnegative().optional().default(0),
      notes: z.string().optional().nullable(),
      assignedTo: z.string().optional().nullable(),
      priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).optional().default('MEDIUM'),
      action: z.enum(['SKIP', 'CREATE_NEW', 'UPDATE_EXISTING']).optional().default('CREATE_NEW'),
      existingLeadId: z.string().optional().nullable()
    })).min(1)
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: 'Invalid import payload', issues: parsed.error.issues });

  const integration = await getActiveIntegration('default');
  if (!integration) return res.status(400).json({ message: 'No active Meta integration' });

  let importedCount = 0;
  let skippedCount = 0;
  let failedCount = 0;
  const failedRecords = [];

  for (const row of parsed.data.leads) {
    if (row.action === 'SKIP') {
      skippedCount += 1;
      continue;
    }

    const emailNorm = normalizeEmail(row.email);
    const phoneNorm = normalizePhone(row.phone);

    if (!row.name.trim() || !emailNorm || !emailNorm.includes('@')) {
      failedCount += 1;
      failedRecords.push({ ...row, error: 'Missing mandatory CRM fields (Full Name & valid Email)' });
      continue;
    }

    try {
      await prisma.$transaction(async (tx) => {
        const existingMeta = await tx.lead.findFirst({
          where: { businessScope: integration.businessScope, metaLeadId: row.metaLeadId }
        });
        if (existingMeta && row.action !== 'UPDATE_EXISTING') {
          skippedCount += 1;
          return;
        }

        if (row.action === 'UPDATE_EXISTING' && (row.existingLeadId || existingMeta?.id)) {
          const targetId = row.existingLeadId || existingMeta.id;
          await tx.lead.update({
            where: { id: targetId },
            data: {
              name: row.name.trim(),
              phone: row.phone?.trim() || undefined,
              normalizedPhone: phoneNorm || undefined,
              city: row.city || undefined,
              propertyType: row.propertyType || undefined,
              areaSqft: row.areaSqft || undefined,
              budget: row.budget || undefined,
              notes: row.notes || undefined,
              sourcePlatform: row.sourcePlatform || undefined,
              campaign: row.campaign || undefined,
              importStatus: 'UPDATED',
              importedAt: new Date()
            }
          });
          importedCount += 1;
          return;
        }

        await tx.lead.create({
          data: {
            name: row.name.trim(),
            email: emailNorm,
            phone: row.phone?.trim() || null,
            normalizedPhone: phoneNorm || null,
            city: row.city || null,
            propertyType: row.propertyType || 'Apartment',
            areaSqft: row.areaSqft || 0,
            budget: row.budget || 0,
            source: 'Meta',
            sourcePlatform: row.sourcePlatform || 'FACEBOOK',
            campaign: row.campaign || null,
            metaLeadId: row.metaLeadId,
            metaPageId: row.metaPageId || null,
            metaFormId: row.metaFormId || null,
            metaAdId: row.metaAdId || null,
            metaCampaignId: row.metaCampaignId || null,
            metaCreatedAt: row.metaCreatedAt ? new Date(row.metaCreatedAt) : new Date(),
            importStatus: 'IMPORTED',
            importedAt: new Date(),
            businessScope: integration.businessScope,
            stage: 'NEW',
            priority: row.priority || 'MEDIUM',
            assignedTo: row.assignedTo || null,
            notes: row.notes || null,
            createdAt: row.metaCreatedAt ? new Date(row.metaCreatedAt) : new Date()
          }
        });
        importedCount += 1;
      });
    } catch (err) {
      failedCount += 1;
      failedRecords.push({ ...row, error: err.message });
    }
  }

  const first = parsed.data.leads[0];
  const syncLog = await prisma.metaSyncLog.create({
    data: {
      integrationId: integration.id,
      pageName: first?.pageName || null,
      campaignName: first?.campaign || null,
      formName: first?.formName || null,
      syncType: 'MANUAL',
      recordsFetched: parsed.data.leads.length,
      recordsImported: importedCount,
      recordsSkipped: skippedCount,
      recordsFailed: failedCount,
      status: failedCount > 0 ? (importedCount > 0 ? 'PARTIAL' : 'FAILED') : 'COMPLETED',
      failedRecordsJson: failedRecords.length ? failedRecords : undefined,
      importedBy: req.user.name,
      completedAt: new Date()
    }
  });

  await prisma.metaIntegration.update({
    where: { id: integration.id },
    data: { lastSyncAt: new Date() }
  });
  await recordAudit(req.user.id, 'META_LEADS_IMPORTED', 'MetaSyncLog', syncLog.id, `Imported ${importedCount}, skipped ${skippedCount}, failed ${failedCount}`);

  res.status(201).json({ syncLog, importedCount, skippedCount, failedCount });
});

// ── 5. IMPORT HISTORY, SAFE RETRY, ERROR REPORT & PRIVACY DELETION ─────────────
router.get('/history', auth(CRM_ROLES), async (_req, res) => {
  const logs = await prisma.metaSyncLog.findMany({
    include: {
      integration: { select: { accountName: true, connectionStatus: true } }
    },
    orderBy: { startedAt: 'desc' },
    take: 50
  });
  res.json(logs);
});

router.post('/history/:logId/retry', auth(CRM_ROLES), async (req, res) => {
  const log = await prisma.metaSyncLog.findUnique({ where: { id: req.params.logId } });
  if (!log) return res.status(404).json({ message: 'Sync log not found' });
  const failedItems = Array.isArray(log.failedRecordsJson) ? log.failedRecordsJson : [];
  if (!failedItems.length) {
    return res.json({ message: 'No failed records to retry', importedCount: 0, skippedCount: 0 });
  }

  let importedCount = 0;
  let skippedCount = 0;
  const stillFailed = [];

  for (const item of failedItems) {
    const emailNorm = normalizeEmail(item.email);
    if (!item.name || !emailNorm) {
      stillFailed.push(item);
      continue;
    }
    const existing = await prisma.lead.findFirst({
      where: { businessScope: 'default', metaLeadId: item.metaLeadId }
    });
    if (existing) {
      skippedCount += 1;
      continue;
    }
    try {
      await prisma.lead.create({
        data: {
          name: String(item.name).trim(),
          email: emailNorm,
          phone: item.phone || null,
          normalizedPhone: normalizePhone(item.phone) || null,
          city: item.city || null,
          propertyType: item.propertyType || 'Apartment',
          areaSqft: Number(item.areaSqft) || 0,
          budget: Number(item.budget) || 0,
          source: 'Meta',
          sourcePlatform: item.sourcePlatform || 'FACEBOOK',
          campaign: item.campaign || null,
          metaLeadId: item.metaLeadId,
          importStatus: 'IMPORTED',
          importedAt: new Date(),
          stage: 'NEW',
          priority: 'MEDIUM'
        }
      });
      importedCount += 1;
    } catch (err) {
      stillFailed.push({ ...item, error: err.message });
    }
  }

  const retryLog = await prisma.metaSyncLog.create({
    data: {
      integrationId: log.integrationId,
      pageName: log.pageName,
      campaignName: log.campaignName,
      formName: log.formName,
      syncType: 'RETRY',
      recordsFetched: failedItems.length,
      recordsImported: importedCount,
      recordsSkipped: skippedCount,
      recordsFailed: stillFailed.length,
      status: stillFailed.length ? 'PARTIAL' : 'COMPLETED',
      failedRecordsJson: stillFailed.length ? stillFailed : undefined,
      importedBy: req.user.name,
      completedAt: new Date()
    }
  });
  res.json({ retryLog, importedCount, skippedCount, failedCount: stillFailed.length });
});

router.get('/history/:logId/errors', auth(CRM_ROLES), async (req, res) => {
  const log = await prisma.metaSyncLog.findUnique({ where: { id: req.params.logId } });
  if (!log) return res.status(404).json({ message: 'Sync log not found' });
  const failedItems = Array.isArray(log.failedRecordsJson) ? log.failedRecordsJson : [];
  const header = 'metaLeadId,name,email,phone,error\n';
  const rows = failedItems.map((r) =>
    [r.metaLeadId, r.name, r.email, r.phone, r.error]
      .map((v) => `"${String(v || '').replace(/"/g, '""')}"`)
      .join(',')
  );
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="meta-errors-${log.id}.csv"`);
  res.send(header + rows.join('\n'));
});

router.post('/privacy/delete-contact', auth(['SUPER_ADMIN', 'ADMIN']), async (req, res) => {
  const { email, metaLeadId } = req.body || {};
  if (!email && !metaLeadId) {
    return res.status(400).json({ message: 'Provide email or metaLeadId to process privacy deletion' });
  }
  const where = metaLeadId ? { metaLeadId: String(metaLeadId) } : { email: normalizeEmail(email) };
  const updated = await prisma.lead.updateMany({
    where,
    data: {
      name: 'Deleted Contact (Privacy Request)',
      email: `deleted+${Date.now()}@privacy.invalid`,
      phone: null,
      normalizedPhone: null,
      notes: 'PII anonymized under privacy deletion request'
    }
  });
  await recordAudit(req.user.id, 'META_PRIVACY_DELETE', 'Lead', metaLeadId || email, `Anonymized ${updated.count} lead record(s)`);
  res.json({ anonymizedCount: updated.count });
});

export default router;
