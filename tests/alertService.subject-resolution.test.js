jest.mock('../database/models', () => ({
  IdentitySubject: {
    findByPk: jest.fn(),
  },
  Alert: {
    findAll: jest.fn(),
  },
}));

const { IdentitySubject, Alert } = require('../database/models');
const AlertService = require('../services/alertService');

describe('AlertService subject lookups', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('resolves a subject ID to its linked user for alerts and dashboard stats', async () => {
    IdentitySubject.findByPk.mockResolvedValue({ userId: 'user-id' });
    Alert.findAll.mockResolvedValue([
      { severity: 'HIGH', is_read: false },
      { severity: 'CRITICAL', is_read: true },
    ]);

    await AlertService.getUserAlerts('subject-id');
    const stats = await AlertService.getAlertStats('subject-id');

    expect(Alert.findAll).toHaveBeenNthCalledWith(1, {
      where: { user_id: 'user-id' },
      order: [['created_at', 'DESC']],
    });
    expect(Alert.findAll).toHaveBeenNthCalledWith(2, {
      where: { user_id: 'user-id' },
    });
    expect(stats).toEqual({ total: 2, critical: 1, high: 1, unread: 1 });
  });
});
