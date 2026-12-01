jest.mock('../database/models', () => ({
  IdentitySubject: {
    findByPk: jest.fn(),
  },
  Alert: {
    create: jest.fn(),
    findAll: jest.fn(),
    findByPk: jest.fn(),
    count: jest.fn(),
  },
}));

const { Alert, IdentitySubject } = require('../database/models');
const AlertService = require('../services/alertService');

describe('AlertService persistence', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    IdentitySubject.findByPk.mockResolvedValue(null);
  });

  it('creates eligible alerts in the database model', async () => {
    const alert = { id: 'alert-id' };
    Alert.create.mockResolvedValue(alert);

    await expect(AlertService.createAlert('user-id', 'DENY', 'Blocked attempt')).resolves.toBe(alert);
    expect(Alert.create).toHaveBeenCalledWith({
      user_id: 'user-id',
      decision: 'DENY',
      severity: 'CRITICAL',
      message: 'Blocked attempt',
      is_read: false,
    });
  });

  it('does not persist alerts for routine ALLOW decisions', async () => {
    await expect(AlertService.createAlert('user-id', 'ALLOW')).resolves.toBeNull();
    expect(Alert.create).not.toHaveBeenCalled();
  });

  it('calculates alert statistics from persisted records', async () => {
    Alert.count
      .mockResolvedValueOnce(5)
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(2)
      .mockResolvedValueOnce(3);

    await expect(AlertService.getAlertStats('user-id')).resolves.toEqual({
      total: 5,
      critical: 1,
      high: 2,
      unread: 3,
    });
    expect(Alert.count).toHaveBeenCalledTimes(4);
  });

  it('resolves a subject ID to its owning user before querying alerts', async () => {
    IdentitySubject.findByPk.mockResolvedValue({ userId: 'owner-user-id' });
    Alert.findAll.mockResolvedValue([]);

    await AlertService.getUserAlerts('subject-id');

    expect(Alert.findAll).toHaveBeenCalledWith({
      where: { user_id: 'owner-user-id' },
      order: [['createdAt', 'DESC']],
    });
  });
});
