'use strict';

jest.mock('../database/models', () => ({
  DataAccessLog: {
    findAll: jest.fn(),
    bulkCreate: jest.fn(),
  },
  ExfiltrationIncident: {
    findOne: jest.fn(),
    create: jest.fn(),
    findAndCountAll: jest.fn(),
    findByPk: jest.fn(),
    update: jest.fn(),
  },
  ClientApplication: {
    update: jest.fn(),
    findByPk: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn(),
  },
  User: {
    findOne: jest.fn(),
  },
}));

jest.mock('../services/alertService', () => ({
  createAlert: jest.fn(),
}));

jest.mock('../services/audit-log.service', () => ({
  createAuditLog: jest.fn(),
}));

const {
  DataAccessLog,
  ExfiltrationIncident,
  ClientApplication,
  User,
} = require('../database/models');
const AlertService = require('../services/alertService');
const { createAuditLog } = require('../services/audit-log.service');
const {
  evaluateClientAccess,
  reactivateClientApplication,
} = require('../services/exfiltration-detector.service');
const authenticateClientApp = require('../middlewares/authenticate-client-app.middleware');
const exfiltrationMonitor = require('../middlewares/exfiltration-monitor.middleware');
const { runSimulation } = require('../controllers/exfiltration.controller');

describe('Module 13: Exfiltration Detection & Active Defense', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('skips safe health-check endpoints', async () => {
    const result = await evaluateClientAccess({
      clientAppId: 'app-1',
      endpoint: '/api/health',
    });

    expect(result).toEqual({ detected: false, skipped: true, reason: 'safe_endpoint' });
    expect(DataAccessLog.findAll).not.toHaveBeenCalled();
  });

  test('normal traffic below thresholds does not trigger a threat', async () => {
    DataAccessLog.findAll.mockResolvedValue([
      { id: '1', tableName: 'ConsentRecords', recordId: 'sub-1' },
      { id: '2', tableName: 'ConsentRecords', recordId: 'sub-1' },
    ]);

    const result = await evaluateClientAccess({
      clientAppId: 'app-1',
      endpoint: '/api/consent',
    });

    expect(result.detected).toBe(false);
    expect(result.requestCount).toBe(2);
    expect(ExfiltrationIncident.create).not.toHaveBeenCalled();
    expect(AlertService.createAlert).not.toHaveBeenCalled();
  });

  test('critical rate burst creates incident, suspends client, triggers Module 4 alert, and logs audit', async () => {
    const burst = Array.from({ length: 30 }, (_, idx) => ({
      id: `log-${idx}`,
      tableName: 'ConsentRecords',
      recordId: 'sub-1',
    }));
    DataAccessLog.findAll.mockResolvedValue(burst);
    ExfiltrationIncident.findOne.mockResolvedValue(null);
    ExfiltrationIncident.create.mockResolvedValue({
      id: 'inc-1',
      clientAppId: 'app-1',
      ruleTriggered: 'RATE_SPIKE_CRITICAL',
      severity: 'CRITICAL',
      status: 'blocked',
      actionTaken: 'client_suspended',
    });
    User.findOne.mockResolvedValue({ id: 'admin-1' });
    AlertService.createAlert.mockResolvedValue({ id: 'alert-1', severity: 'CRITICAL' });

    const result = await evaluateClientAccess({
      clientAppId: 'app-1',
      endpoint: '/api/consent',
    });

    expect(result.detected).toBe(true);
    expect(result.deduplicated).toBe(false);
    expect(result.clientSuspended).toBe(true);
    expect(ClientApplication.update).toHaveBeenCalledWith(
      { isActive: false },
      { where: { id: 'app-1' } }
    );
    expect(AlertService.createAlert).toHaveBeenCalledWith(
      'admin-1',
      'DENY',
      expect.stringContaining('RATE_SPIKE_CRITICAL')
    );
    expect(createAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'exfiltration.client_suspended',
        entityType: 'ExfiltrationIncident',
        entityId: 'inc-1',
      })
    );
  });

  test('deduplicates repeated bursts within cooldown window to avoid alert spam', async () => {
    const burst = Array.from({ length: 35 }, (_, idx) => ({
      id: `log-${idx}`,
      tableName: 'ConsentRecords',
      recordId: 'sub-1',
    }));
    DataAccessLog.findAll.mockResolvedValue(burst);
    ExfiltrationIncident.findOne.mockResolvedValue({
      id: 'inc-existing',
      ruleTriggered: 'RATE_SPIKE_CRITICAL',
    });

    const result = await evaluateClientAccess({
      clientAppId: 'app-1',
      endpoint: '/api/consent',
    });

    expect(result.detected).toBe(true);
    expect(result.deduplicated).toBe(true);
    expect(ExfiltrationIncident.create).not.toHaveBeenCalled();
    expect(AlertService.createAlert).not.toHaveBeenCalled();
  });

  test('detects multi-subject harvesting across distinct records', async () => {
    const logs = Array.from({ length: 6 }, (_, idx) => ({
      id: `log-${idx}`,
      tableName: 'ConsentRecords',
      recordId: `sub-${idx}`,
    }));
    DataAccessLog.findAll.mockResolvedValue(logs);
    ExfiltrationIncident.findOne.mockResolvedValue(null);
    ExfiltrationIncident.create.mockResolvedValue({
      id: 'inc-multi',
      ruleTriggered: 'MULTI_SUBJECT_HARVEST',
      severity: 'HIGH',
      status: 'blocked',
      actionTaken: 'client_suspended',
    });
    User.findOne.mockResolvedValue({ id: 'admin-1' });
    AlertService.createAlert.mockResolvedValue({ id: 'alert-2', severity: 'HIGH' });

    const result = await evaluateClientAccess({
      clientAppId: 'app-2',
      endpoint: '/api/audit-log',
    });

    expect(result.detected).toBe(true);
    expect(result.incident.ruleTriggered).toBe('MULTI_SUBJECT_HARVEST');
    expect(ClientApplication.update).toHaveBeenCalledWith(
      { isActive: false },
      { where: { id: 'app-2' } }
    );
    expect(AlertService.createAlert).toHaveBeenCalledWith(
      'admin-1',
      'BORDERLINE',
      expect.stringContaining('MULTI_SUBJECT_HARVEST')
    );
  });

  test('reactivateClientApplication restores isActive, resolves incidents, and writes audit log', async () => {
    const mockApp = {
      id: 'app-1',
      name: 'App B',
      appKey: 'app-b',
      isActive: false,
      update: jest.fn().mockResolvedValue(true),
    };
    ClientApplication.findByPk.mockResolvedValue(mockApp);

    await reactivateClientApplication({
      clientAppId: 'app-1',
      actor: { type: 'staff', id: 'admin-1' },
      notes: 'Verified false positive',
    });

    expect(mockApp.update).toHaveBeenCalledWith({ isActive: true });
    expect(ExfiltrationIncident.update).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'resolved', resolvedBy: 'admin-1' }),
      expect.any(Object)
    );
    expect(createAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'exfiltration.client_reactivated',
        entityId: 'app-1',
      })
    );
  });

  test('authenticateClientApp rejects suspended client applications with 401', async () => {
    ClientApplication.findOne.mockResolvedValue({
      id: 'app-1',
      apiKey: 'key-1',
      apiSecretHash: 'hashed',
      isActive: false,
    });

    const req = { headers: { 'x-api-key': 'key-1', 'x-api-secret': 'secret-1' } };
    const res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    };
    const next = jest.fn();

    await authenticateClientApp(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  test('simulate-attack controller blocks production and reactivate blocks ordinary users when staff enforcement is active', async () => {
    const prevEnv = process.env.NODE_ENV;
    const prevEnforce = process.env.ENFORCE_STAFF_ROLE;
    const next = jest.fn();

    process.env.NODE_ENV = 'production';
    await runSimulation(
      { actor: { type: 'staff', id: 'admin-1' }, body: {} },
      { status: jest.fn().mockReturnThis(), json: jest.fn() },
      next
    );
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 403 }));

    next.mockClear();
    process.env.NODE_ENV = 'development';
    process.env.ENFORCE_STAFF_ROLE = 'true';
    await runSimulation(
      { actor: { type: 'identity_subject', id: 'user-1' }, body: {} },
      { status: jest.fn().mockReturnThis(), json: jest.fn() },
      next
    );
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 403 }));

    process.env.NODE_ENV = prevEnv;
    process.env.ENFORCE_STAFF_ROLE = prevEnforce;
  });

  test('exfiltrationMonitor triggers evaluation on response finish only for non-health client_app requests', () => {
    const EventEmitter = require('events');
    DataAccessLog.findAll.mockResolvedValue([]);

    const res1 = new EventEmitter();
    const next1 = jest.fn();
    exfiltrationMonitor({ actor: { type: 'client_app', id: 'app-99' }, originalUrl: '/api/consent' }, res1, next1);
    expect(next1).toHaveBeenCalled();
    res1.emit('finish');
    expect(DataAccessLog.findAll).toHaveBeenCalledTimes(1);

    const res2 = new EventEmitter();
    const next2 = jest.fn();
    exfiltrationMonitor({ actor: { type: 'identity_subject', id: 'user-1' }, originalUrl: '/api/consent' }, res2, next2);
    res2.emit('finish');
    expect(DataAccessLog.findAll).toHaveBeenCalledTimes(1);
  });
});
