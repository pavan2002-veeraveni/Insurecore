import crypto from 'crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { prisma } from '../src/config/prisma';
import { paymentGatewaySandbox } from '../src/modules/integrations/sandbox.adapters';

const app = createApp();

async function loginAs(email: string, password = 'InsureCore!2026') {
  const res = await request(app).post('/api/v1/auth/login').send({ email, password });
  expect(res.status).toBe(200);
  return res.body.data as {
    accessToken: string;
    refreshToken: string;
    user: { id: string; email: string; customerId?: string | null };
  };
}

describe('InsureCore Backend API, Security, Concurrency & Incident Regression Suite', () => {
  let ph1Token = '';
  let ph1Refresh = '';
  let ph2Token = '';
  let underwriterToken = '';
  let claimsToken = '';
  let financeToken = '';
  let adminToken = '';

  beforeAll(async () => {
    const ph1 = await loginAs('policyholder@insurecore.test');
    ph1Token = ph1.accessToken;
    ph1Refresh = ph1.refreshToken;

    const ph2 = await loginAs('policyholder2@insurecore.test');
    ph2Token = ph2.accessToken;

    underwriterToken = (await loginAs('underwriter@insurecore.test')).accessToken;
    claimsToken = (await loginAs('claims@insurecore.test')).accessToken;
    financeToken = (await loginAs('finance@insurecore.test')).accessToken;
    adminToken = (await loginAs('admin@insurecore.test')).accessToken;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('checks health and readiness endpoints', async () => {
    const health = await request(app).get('/health');
    expect(health.status).toBe(200);
    expect(health.body.status).toBe('ok');

    const ready = await request(app).get('/ready');
    expect(ready.status).toBe(200);
    expect(ready.body.database).toBe('connected');
  });

  it('rotates refresh tokens and revokes token family on reuse detection', async () => {
    const r1 = await request(app).post('/api/v1/auth/refresh').send({ refreshToken: ph1Refresh });
    expect(r1.status).toBe(200);
    expect(r1.body.data.refreshToken).not.toBe(ph1Refresh);

    // Replay already-rotated token -> must detect reuse and revoke family
    const replay = await request(app).post('/api/v1/auth/refresh').send({ refreshToken: ph1Refresh });
    expect(replay.status).toBe(401);

    // Even the newly issued token from that family is now revoked
    const revokedFollowup = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: r1.body.data.refreshToken });
    expect(revokedFollowup.status).toBe(401);

    // Re-login to obtain a fresh valid token for subsequent tests
    ph1Token = (await loginAs('policyholder@insurecore.test')).accessToken;
  });

  it('enforces RBAC and resource-level ownership (prevents IDOR across policyholders)', async () => {
    const ph2Policies = await request(app)
      .get('/api/v1/policies')
      .set('Authorization', `Bearer ${ph2Token}`);
    expect(ph2Policies.status).toBe(200);
    const cust2PolicyId = ph2Policies.body.data[0].id;

    // Policyholder 1 attempts to read Policyholder 2's policy -> 403 Forbidden
    const idorPolicy = await request(app)
      .get(`/api/v1/policies/${cust2PolicyId}`)
      .set('Authorization', `Bearer ${ph1Token}`);
    expect(idorPolicy.status).toBe(403);

    // Policyholder 1 attempts to access Policyholder 2's claim & evidence -> 403 Forbidden
    const ph2Claims = await request(app)
      .get('/api/v1/claims')
      .set('Authorization', `Bearer ${ph2Token}`);
    const cust2Claim = ph2Claims.body.data[0];
    const idorClaim = await request(app)
      .get(`/api/v1/claims/${cust2Claim.id}`)
      .set('Authorization', `Bearer ${ph1Token}`);
    expect(idorClaim.status).toBe(403);

    // Incident 4: Unauthorized document download URL request -> 403 Forbidden
    const idorDocUrl = await request(app)
      .get(`/api/v1/claims/${cust2Claim.id}/evidence/${cust2Claim.evidence[0].id}/download-url`)
      .set('Authorization', `Bearer ${ph1Token}`);
    expect(idorDocUrl.status).toBe(403);

    // Policyholder cannot read admin audit logs -> 403 Forbidden
    const auditAttempt = await request(app)
      .get('/api/v1/audit-logs')
      .set('Authorization', `Bearer ${ph1Token}`);
    expect(auditAttempt.status).toBe(403);
  });

  it('executes full quote -> underwriting -> policy issuance -> endorsement -> renewal workflow', async () => {
    const prodRes = await request(app).get('/api/v1/products');
    expect(prodRes.status).toBe(200);
    const autoProduct = prodRes.body.data.find((p: { code: string }) => p.code === 'AUTO_COMP_V1');

    // Create quote via FastAPI Decimal engine
    const quoteRes = await request(app)
      .post('/api/v1/quotes')
      .set('Authorization', `Bearer ${ph1Token}`)
      .send({
        productId: autoProduct.id,
        coverageCodes: ['AUTO_COLLISION', 'AUTO_LIABILITY'],
        deductible: 500,
        termMonths: 12,
        riskProfile: {
          age: 34,
          region: 'US-EAST',
          priorClaimsCount: 0,
          assetValue: 35000,
          riskTier: 'STANDARD',
        },
      });
    expect(quoteRes.status).toBe(201);
    expect(Number(quoteRes.body.data.totalPremium)).toBe(900);
    expect(quoteRes.body.data.calculationBreakdown.total_premium).toBe('900.00');
    expect(quoteRes.body.data.ruleVersion).toBe('v1.1.0');
    const quoteId = quoteRes.body.data.id;

    // Submit quote to underwriting
    const submitRes = await request(app)
      .post(`/api/v1/quotes/${quoteId}/submit`)
      .set('Authorization', `Bearer ${ph1Token}`);
    expect(submitRes.status).toBe(200);
    const applicationId = submitRes.body.data.application.id;

    // Policyholder cannot approve own underwriting application
    const forbiddenUw = await request(app)
      .post(`/api/v1/underwriting/applications/${applicationId}/decisions`)
      .set('Authorization', `Bearer ${ph1Token}`)
      .send({ decision: 'APPROVED', reason: 'Self approval attempt' });
    expect(forbiddenUw.status).toBe(403);

    // Underwriter approves application
    const uwDec = await request(app)
      .post(`/api/v1/underwriting/applications/${applicationId}/decisions`)
      .set('Authorization', `Bearer ${underwriterToken}`)
      .send({ decision: 'APPROVED', reason: 'Verified clean driving profile' });
    expect(uwDec.status).toBe(200);

    // Issue policy
    const issueRes = await request(app)
      .post('/api/v1/policies/issue')
      .set('Authorization', `Bearer ${ph1Token}`)
      .send({ quoteId, paymentMethodToken: 'sandbox_visa_4242' });
    expect(issueRes.status).toBe(201);
    const policyId = issueRes.body.data.id;
    expect(issueRes.body.data.status).toBe('ACTIVE');

    // Request endorsement
    const endRes = await request(app)
      .post(`/api/v1/policies/${policyId}/endorsements`)
      .set('Authorization', `Bearer ${ph1Token}`)
      .send({
        endorsementType: 'MODIFY_DEDUCTIBLE',
        description: 'Adjust deductible to 750',
        requestedChanges: { deductible: 750 },
      });
    expect(endRes.status).toBe(201);

    // Renew policy
    const renewRes = await request(app)
      .post(`/api/v1/policies/${policyId}/renewals`)
      .set('Authorization', `Bearer ${ph1Token}`)
      .send({ termMonths: 12, notes: 'Early annual renewal' });
    expect(renewRes.status).toBe(201);
  });

  it('rejects expired policy claims, duplicate claims, invalid evidence, and missing-evidence approvals', async () => {
    const policiesRes = await request(app)
      .get('/api/v1/policies')
      .set('Authorization', `Bearer ${ph1Token}`);
    const expiredPolicy = policiesRes.body.data.find((p: { status: string }) => p.status === 'EXPIRED');
    const activePolicy = policiesRes.body.data.find(
      (p: { policyNumber: string }) => p.policyNumber === 'POL-2026-10001'
    );

    // Expired policy claim must fail
    const expClaim = await request(app)
      .post('/api/v1/claims')
      .set('Authorization', `Bearer ${ph1Token}`)
      .send({
        policyId: expiredPolicy.id,
        claimType: 'HOME_DWELLING',
        incidentDate: '2026-06-01T12:00:00.000Z',
        incidentLocation: 'Boston, MA',
        description: 'Claim against an expired policy should be rejected.',
        claimedAmount: 1500,
      });
    expect(expClaim.status).toBe(422);

    // Valid claim submission
    const uniqueDay = '2026-11-20T10:00:00.000Z';
    const claimRes = await request(app)
      .post('/api/v1/claims')
      .set('Authorization', `Bearer ${ph1Token}`)
      .send({
        policyId: activePolicy.id,
        claimType: 'AUTO_COLLISION',
        incidentDate: uniqueDay,
        incidentLocation: 'Cambridge, MA',
        description: 'Rear bumper scratch in garage parking lot.',
        claimedAmount: 3200,
      });
    expect(claimRes.status).toBe(201);
    const claimId = claimRes.body.data.id;

    // Duplicate claim submission for same policy + type + day blocked
    const dupClaim = await request(app)
      .post('/api/v1/claims')
      .set('Authorization', `Bearer ${ph1Token}`)
      .send({
        policyId: activePolicy.id,
        claimType: 'AUTO_COLLISION',
        incidentDate: uniqueDay,
        incidentLocation: 'Cambridge, MA',
        description: 'Duplicate submission attempt.',
        claimedAmount: 3200,
      });
    expect(dupClaim.status).toBe(409);

    // Incident 5: Invalid direct jump SUBMITTED -> APPROVED blocked
    const invalidJump = await request(app)
      .post(`/api/v1/claims/${claimId}/decisions`)
      .set('Authorization', `Bearer ${claimsToken}`)
      .send({ targetStatus: 'APPROVED', reason: 'Attempt skipping workflow steps' });
    expect(invalidJump.status).toBe(409);

    // Walk validly to UNDER_REVIEW
    await request(app)
      .post(`/api/v1/claims/${claimId}/decisions`)
      .set('Authorization', `Bearer ${claimsToken}`)
      .send({ targetStatus: 'VALIDATING', reason: 'Validating coverage' })
      .expect(200);
    await request(app)
      .post(`/api/v1/claims/${claimId}/decisions`)
      .set('Authorization', `Bearer ${claimsToken}`)
      .send({ targetStatus: 'UNDER_REVIEW', reason: 'Assigning officer review' })
      .expect(200);

    // Incident 3: Missing evidence blocks claim approval
    const missingEvidenceApproval = await request(app)
      .post(`/api/v1/claims/${claimId}/decisions`)
      .set('Authorization', `Bearer ${claimsToken}`)
      .send({ targetStatus: 'APPROVED', reason: 'Attempt approval without evidence', approvedAmount: 2700 });
    expect(missingEvidenceApproval.status).toBe(422);
    expect(missingEvidenceApproval.body.error.code).toBe('MISSING_REQUIRED_EVIDENCE');

    // Invalid evidence (spoofed PDF magic bytes) rejected
    const badUpload = await request(app)
      .post(`/api/v1/claims/${claimId}/evidence`)
      .set('Authorization', `Bearer ${ph1Token}`)
      .attach('file', Buffer.from('NOT_A_REAL_PDF_FILE'), { filename: 'fake.pdf', contentType: 'application/pdf' });
    expect(badUpload.status).toBe(422);

    // Valid PDF upload succeeds & signed URL downloads securely
    const goodUpload = await request(app)
      .post(`/api/v1/claims/${claimId}/evidence`)
      .set('Authorization', `Bearer ${ph1Token}`)
      .attach('file', Buffer.from('%PDF-1.4\n% Valid test receipt\n%%EOF'), {
        filename: 'receipt.pdf',
        contentType: 'application/pdf',
      });
    expect(goodUpload.status).toBe(201);
    const evidenceId = goodUpload.body.data.id;

    const urlRes = await request(app)
      .get(`/api/v1/claims/${claimId}/evidence/${evidenceId}/download-url`)
      .set('Authorization', `Bearer ${ph1Token}`);
    expect(urlRes.status).toBe(200);

    const dlRes = await request(app).get(urlRes.body.data.downloadUrl);
    expect(dlRes.status).toBe(200);

    // Tampered signed URL fails
    const badSig = await request(app).get(`${urlRes.body.data.downloadUrl}tampered`);
    expect(badSig.status).toBe(401);

    // Concurrent claim approvals -> only ONE succeeds, second gets 409 conflict
    const [dec1, dec2] = await Promise.all([
      request(app)
        .post(`/api/v1/claims/${claimId}/decisions`)
        .set('Authorization', `Bearer ${claimsToken}`)
        .send({ targetStatus: 'APPROVED', reason: 'Verified repair estimate', approvedAmount: 2700 }),
      request(app)
        .post(`/api/v1/claims/${claimId}/decisions`)
        .set('Authorization', `Bearer ${claimsToken}`)
        .send({ targetStatus: 'APPROVED', reason: 'Concurrent duplicate approval', approvedAmount: 2700 }),
    ]);
    const statuses = [dec1.status, dec2.status].sort();
    expect(statuses).toEqual([200, 409]);

    // Incident 1: Concurrent/duplicate settlement initiation prevented
    const [stl1, stl2] = await Promise.all([
      request(app)
        .post('/api/v1/settlements')
        .set('Authorization', `Bearer ${claimsToken}`)
        .send({
          claimId,
          settlementAmount: 2700,
          payeeName: 'Jordan Mercer',
          payeeAccountRef: 'SANDBOX-ACCT-5512',
        }),
      request(app)
        .post('/api/v1/settlements')
        .set('Authorization', `Bearer ${claimsToken}`)
        .send({
          claimId,
          settlementAmount: 2700,
          payeeName: 'Jordan Mercer',
          payeeAccountRef: 'SANDBOX-ACCT-5512',
        }),
    ]);
    expect([stl1.status, stl2.status].sort()).toEqual([201, 409]);
    const settlementId = (stl1.status === 201 ? stl1 : stl2).body.data.id;

    // Simulate payment failure first (recoverable)
    const failPay = await request(app)
      .post(`/api/v1/settlements/${settlementId}/process`)
      .set('Authorization', `Bearer ${financeToken}`)
      .set('Idempotency-Key', `pay-fail-${settlementId}`)
      .send({ paymentMethod: 'ACH_SANDBOX', simulateFailure: true });
    expect(failPay.status).toBe(200);
    expect(failPay.body.data.settlement.status).toBe('FAILED');

    // Retry payment with success + idempotency key
    const okIdemKey = `pay-ok-${settlementId}`;
    const okPay = await request(app)
      .post(`/api/v1/settlements/${settlementId}/process`)
      .set('Authorization', `Bearer ${financeToken}`)
      .set('Idempotency-Key', okIdemKey)
      .send({ paymentMethod: 'ACH_SANDBOX', simulateFailure: false });
    expect(okPay.status).toBe(200);
    expect(okPay.body.data.settlement.status).toBe('COMPLETED');
    const providerRef = okPay.body.data.payment.providerRef;

    // Replaying with different Idempotency-Key on completed settlement must be blocked (409)
    const doublePay = await request(app)
      .post(`/api/v1/settlements/${settlementId}/process`)
      .set('Authorization', `Bearer ${financeToken}`)
      .set('Idempotency-Key', `pay-double-${settlementId}`)
      .send({ paymentMethod: 'ACH_SANDBOX', simulateFailure: false });
    expect(doublePay.status).toBe(409);

    // Webhook HMAC verification + idempotent processing
    const webhookBody = {
      eventId: `evt_test_${crypto.randomUUID()}`,
      eventType: 'PAYMENT_CONFIRMED',
      providerRef,
      status: 'SUCCEEDED',
    };
    const badWebhook = await request(app)
      .post('/api/v1/integrations/webhooks/payment')
      .set('X-InsureCore-Signature', 'invalid_hmac')
      .send(webhookBody);
    expect(badWebhook.status).toBe(401);

    const validSig = paymentGatewaySandbox.signWebhookPayload(JSON.stringify(webhookBody));
    const goodWebhook = await request(app)
      .post('/api/v1/integrations/webhooks/payment')
      .set('X-InsureCore-Signature', validSig)
      .send(webhookBody);
    expect(goodWebhook.status).toBe(200);
    expect(goodWebhook.body.data.processed).toBe(true);

    // Duplicate webhook event returns duplicate: true idempotently
    const dupWebhook = await request(app)
      .post('/api/v1/integrations/webhooks/payment')
      .set('X-InsureCore-Signature', validSig)
      .send(webhookBody);
    expect(dupWebhook.status).toBe(200);
    expect(dupWebhook.body.data.duplicate).toBe(true);
  });

  it('supports rejected claim appeal workflow and admin audit trail inspection', async () => {
    const claimsRes = await request(app)
      .get('/api/v1/claims')
      .set('Authorization', `Bearer ${ph1Token}`);
    const rejectedClaim = claimsRes.body.data.find((c: { status: string }) => c.status === 'REJECTED');
    expect(rejectedClaim).toBeDefined();

    const appealRes = await request(app)
      .post(`/api/v1/claims/${rejectedClaim.id}/appeals`)
      .set('Authorization', `Bearer ${ph1Token}`)
      .send({ reason: 'Providing supplemental OEM repair invoice and photo evidence.' });
    expect(appealRes.status).toBe(201);

    const appealDec = await request(app)
      .post(`/api/v1/claims/${rejectedClaim.id}/appeals/${appealRes.body.data.id}/decisions`)
      .set('Authorization', `Bearer ${claimsToken}`)
      .send({
        decision: 'APPEAL_APPROVED',
        reason: 'Supplemental OEM invoice verified.',
        approvedAmount: 1400,
      });
    expect(appealDec.status).toBe(200);

    // Admin audit logs verified & immutable (no DELETE endpoint)
    const auditRes = await request(app)
      .get('/api/v1/audit-logs?limit=10')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(auditRes.status).toBe(200);
    expect(auditRes.body.data.length).toBeGreaterThan(0);

    const delAudit = await request(app)
      .delete(`/api/v1/audit-logs/${auditRes.body.data[0].id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(delAudit.status).toBe(404);
  });

  it('verifies agent isolation, endorsement approval, claim assessment, payment reconciliation, and analytics proxy', async () => {
    const agent = await loginAs('agent@insurecore.test');
    const ph2 = await loginAs('policyholder2@insurecore.test');

    // Agent cannot read unassigned customer 2 record (403)
    const agentIdor = await request(app)
      .get(`/api/v1/customers/${ph2.user.customerId}`)
      .set('Authorization', `Bearer ${agent.accessToken}`);
    expect(agentIdor.status).toBe(403);

    // Underwriter approves pending seeded endorsement
    const ph1Pols = await request(app)
      .get('/api/v1/policies')
      .set('Authorization', `Bearer ${ph1Token}`);
    const polWithEnd = ph1Pols.body.data.find((p: { policyNumber: string }) => p.policyNumber === 'POL-2026-10001');
    const pendingEnd = polWithEnd.endorsements.find((e: { status: string }) => e.status === 'PENDING');
    if (pendingEnd) {
      const endApprove = await request(app)
        .patch(`/api/v1/policies/${polWithEnd.id}/endorsements/${pendingEnd.id}`)
        .set('Authorization', `Bearer ${underwriterToken}`)
        .send({ decision: 'APPROVED', reason: 'Roadside rider approved' });
      expect(endApprove.status).toBe(200);
      expect(endApprove.body.data.status).toBe('APPROVED');
    }

    // Claims Officer assigns and records assessment on CLM-2026-0001
    const claimsUser = await loginAs('claims@insurecore.test');
    const clmList = await request(app)
      .get('/api/v1/claims')
      .set('Authorization', `Bearer ${claimsToken}`);
    const targetClaim = clmList.body.data.find((c: { claimNumber: string }) => c.claimNumber === 'CLM-2026-0001');

    const assignRes = await request(app)
      .post(`/api/v1/claims/${targetClaim.id}/assign`)
      .set('Authorization', `Bearer ${claimsToken}`)
      .send({ officerId: claimsUser.user.id });
    expect(assignRes.status).toBe(200);

    const assessRes = await request(app)
      .post(`/api/v1/claims/${targetClaim.id}/assess`)
      .set('Authorization', `Bearer ${claimsToken}`)
      .send({
        findings: 'Inspected front fender repair estimate and verified parts pricing.',
        recommendedAmount: 3500,
        coverageVerified: true,
        fraudRiskFlag: false,
      });
    expect(assessRes.status).toBe(201);

    // Finance Officer reconciles payment
    const payList = await request(app)
      .get('/api/v1/payments')
      .set('Authorization', `Bearer ${financeToken}`);
    const succeededPay = payList.body.data.find((p: { status: string }) => p.status === 'SUCCEEDED');
    const recRes = await request(app)
      .post('/api/v1/payments/reconcile')
      .set('Authorization', `Bearer ${financeToken}`)
      .send({ paymentId: succeededPay.id, settledAmount: Number(succeededPay.amount) });
    expect(recRes.status).toBe(201);
    expect(recRes.body.data.status).toBe('MATCHED');

    // Admin queries FastAPI analytics reports proxy
    const repRes = await request(app)
      .get('/api/v1/analytics/reports')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(repRes.status).toBe(200);
    expect(repRes.body.data.analytics.advisory_only).toBe(true);
  });
});
