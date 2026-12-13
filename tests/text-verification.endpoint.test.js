'use strict';

jest.setTimeout(30000);

let mockCommercialUseEnabled = false;

jest.mock('../middlewares/authenticate-client-app.middleware', () => (req, res, next) => {
  req.clientApp = {
    id: '00000000-0000-0000-0000-000000000001',
    commercialUseEnabled: mockCommercialUseEnabled,
  };
  req.actor = { type: 'client_app', id: '00000000-0000-0000-0000-000000000001' };
  next();
});

jest.mock('../database/models', () => ({}));

jest.mock('../services/audit-log.service', () => ({
  createAuditLog: jest.fn(),
}));

jest.mock('../services/clone-detection-listener.service', () => ({
  handleCloneDetectionResult: jest.fn(),
}));

jest.mock('../services/alertService', () => ({
  createAlert: jest.fn().mockResolvedValue(null),
  shouldTriggerAlert: jest.fn().mockImplementation(d => d === 'DENY' || d === 'BORDERLINE'),
}));
jest.mock('../services/royalty.service', () => ({
  recordCommercialUsage: jest.fn(),
}));

jest.mock('../services/text-verification.service', () => {
  const actual = jest.requireActual('../services/text-verification.service');
  return {
    ...actual,
    hasValidTextConsent: jest.fn(),
    getTextProfile: jest.fn(),
    saveTextProfile: jest.fn(),
  };
});

const request = require('supertest');
const app = require('../app');
const { createAuditLog } = require('../services/audit-log.service');
const { handleCloneDetectionResult } = require('../services/clone-detection-listener.service');
const AlertService = require('../services/alertService');
const {
  hasValidTextConsent,
  getTextProfile,
  saveTextProfile,
} = require('../services/text-verification.service');
const { extractStylometryFingerprint } = require('../services/text-stylometry.service');
const { recordCommercialUsage } = require('../services/royalty.service');

const SUBJECT_ID = '00000000-0000-0000-0000-000000000002';
const MOCK_AUDIT_ID = '00000000-0000-0000-0000-000000000099';

const baseText = `
  This is a scholarly analysis regarding stylometry and linguistic forensics.
  Furthermore, precise sentence length calibration ensures empirical integrity;
  however, stylistic variations across authors remain observable.
  Could automated systems detect these unique writing fingerprints?
  Indeed, our hypothesis is affirmed!
`.trim();

describe('POST /api/text-verify', () => {
  beforeEach(() => {
    mockCommercialUseEnabled = false;
    jest.clearAllMocks();
    createAuditLog.mockResolvedValue({ id: MOCK_AUDIT_ID });
    handleCloneDetectionResult.mockResolvedValue({});
    AlertService.createAlert.mockResolvedValue({});
    hasValidTextConsent.mockResolvedValue(true);
    getTextProfile.mockResolvedValue(extractStylometryFingerprint(baseText));
    saveTextProfile.mockImplementation(async (id, profile) => profile);
    recordCommercialUsage.mockResolvedValue({
      allowed: true,
      policyId: '00000000-0000-0000-0000-000000000003',
      royaltyRequired: false,
      royalty: null,
    });
  });

  it('returns 400 when subjectId is missing or empty', async () => {
    const res = await request(app)
      .post('/api/text-verify')
      .send({ text: baseText });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/subjectId is required/i);
  });

  it('returns 400 when text is missing or empty', async () => {
    const res = await request(app)
      .post('/api/text-verify')
      .send({ subjectId: SUBJECT_ID, text: '   ' });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/text is required/i);
  });

  it('returns ALLOW when text matches the subject profile and consent is granted', async () => {
    hasValidTextConsent.mockResolvedValue(true);

    const res = await request(app)
      .post('/api/text-verify')
      .send({
        subjectId: SUBJECT_ID,
        text: baseText,
      });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      subjectId: SUBJECT_ID,
      match: true,
      decision: 'ALLOW',
      receipt: MOCK_AUDIT_ID,
    });
    expect(res.body.similarity).toBeGreaterThanOrEqual(0.82);
    expect(res.body.confidence).toBe(res.body.similarity);
    expect(createAuditLog).toHaveBeenCalledTimes(1);
    expect(handleCloneDetectionResult).toHaveBeenCalledTimes(1);
    expect(recordCommercialUsage).not.toHaveBeenCalled();
    expect(recordCommercialUsage).not.toHaveBeenCalled();
    // Routine ALLOW should NOT create an alert
    expect(AlertService.createAlert).not.toHaveBeenCalled();
  });

  it('does not trust a client commercial flag when the app is not enabled', async () => {
    const res = await request(app)
      .post('/api/text-verify')
      .send({ subjectId: SUBJECT_ID, text: baseText, isCommercial: true });

    expect(res.status).toBe(403);
    expect(recordCommercialUsage).not.toHaveBeenCalled();
  });

  it('blocks commercial text until its subject can be resolved by the backend', async () => {
    mockCommercialUseEnabled = true;

    const res = await request(app)
      .post('/api/text-verify')
      .set('Idempotency-Key', 'text-event-test-00001')
      .send({ subjectId: SUBJECT_ID, text: baseText, isCommercial: false });

    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/trusted backend-resolved subject/i);
    expect(getTextProfile).not.toHaveBeenCalled();
    expect(recordCommercialUsage).not.toHaveBeenCalled();
  });

  it('returns DENY and triggers CRITICAL alert when text matches but consent is revoked/missing', async () => {
    hasValidTextConsent.mockResolvedValue(false);

    const res = await request(app)
      .post('/api/text-verify')
      .send({
        subjectId: SUBJECT_ID,
        text: baseText,
      });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      subjectId: SUBJECT_ID,
      match: true,
      decision: 'DENY',
      receipt: MOCK_AUDIT_ID,
    });
    expect(res.body.similarity).toBeGreaterThanOrEqual(0.82);
    expect(createAuditLog).toHaveBeenCalledTimes(1);
    expect(handleCloneDetectionResult).toHaveBeenCalledTimes(1);
    expect(AlertService.createAlert).toHaveBeenCalledWith(
      SUBJECT_ID,
      'DENY',
      expect.stringContaining('DENY')
    );
  });

  it('returns BORDERLINE and triggers HIGH alert when similarity is ambiguous', async () => {
    // Return a saved profile with moderate stylistic divergence (borderline similarity ~0.77)
    const divergentProfile = {
      vector: [
        1.2766666666666668,
        0.03142696805273545,
        1,
        0,
        0.5681818181818182,
        0.2840909090909091,
        0,
        0.5250000000000001,
        0,
      ],
    };
    getTextProfile.mockResolvedValue(divergentProfile);

    // Provide a sample that scores between 0.70 and 0.82
    const sample = 'A quick review of various styles. We notice some changes here. Are you able to see them?';
    const res = await request(app)
      .post('/api/text-verify')
      .send({
        subjectId: SUBJECT_ID,
        text: sample,
      });

    expect(res.status).toBe(200);
    expect(res.body.decision).toBe('BORDERLINE');
    expect(res.body.similarity).toBeGreaterThanOrEqual(0.70);
    expect(res.body.similarity).toBeLessThan(0.82);
    expect(AlertService.createAlert).toHaveBeenCalledWith(
      SUBJECT_ID,
      'BORDERLINE',
      expect.stringContaining('BORDERLINE')
    );
  });

  it('enrolls first sample if subject has no saved profile yet', async () => {
    getTextProfile.mockResolvedValue(null);
    hasValidTextConsent.mockResolvedValue(true);

    const res = await request(app)
      .post('/api/text-verify')
      .send({
        subjectId: SUBJECT_ID,
        text: baseText,
      });

    expect(res.status).toBe(200);
    expect(saveTextProfile).toHaveBeenCalledWith(
      SUBJECT_ID,
      expect.any(Object),
      baseText
    );
    expect(res.body.decision).toBe('ALLOW');
    expect(res.body.similarity).toBe(1.0);
  });
});
