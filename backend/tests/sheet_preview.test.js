import test from 'node:test';
import assert from 'node:assert/strict';

const base = process.env.TEST_API_URL || 'http://localhost:4000';

test('sheet preview distinguishes BOQ rows from lead contacts', async () => {
  const login = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@example.com', password: 'Password123!', portal: 'admin' })
  });
  assert.equal(login.status, 200);
  const { token } = await login.json();
  const preview = async (fileName, csv, importType) => {
    const res = await fetch(`${base}/api/crm/leads/import-sheet/preview`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ fileName, fileBase64: Buffer.from(csv).toString('base64'), importType })
    });
    assert.equal(res.status, 200);
    return res.json();
  };

  const boq = await preview('work-boq.csv', 'Room,Work Description,Qty,Unit,Rate\nKitchen,Cabinet,3,sqft,200');
  assert.equal(boq.effectiveType, 'BOQ');
  assert.equal(boq.totalRows, 1);
  assert.deepEqual(boq.rows, []);
  assert.equal(boq.rawRows[0].Room, 'Kitchen');
  assert.equal(boq.rawRows[0]['Work Description'], 'Cabinet');

  const lead = await preview('leads.csv', 'Full Name,Email,Phone\nTest Person,test@example.invalid,9999990011');
  assert.equal(lead.effectiveType, 'CRM_LEADS');
  assert.equal(lead.rows[0].name, 'Test Person');
  assert.equal(lead.rows[0].email, 'test@example.invalid');
  assert.equal(lead.rows[0].normalizedPhone, '9999990011');
  assert.deepEqual(lead.rawRows, []);

  const overridden = await preview('work-boq.csv', 'Full Name,Email\nTest Person,test@example.invalid', 'CRM_LEADS');
  assert.equal(overridden.rows[0].name, 'Test Person');
});
