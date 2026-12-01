jest.mock('../database/models', () => ({
  IdentitySubject: {
    findByPk: jest.fn(),
  },
  Alert: {
    findAll: jest.fn(),
    count: jest.fn(),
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
    Alert.count
      .mockResolvedValueOnce(2)
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(1);

    await AlertService.getUserAlerts('subject-id');
    const stats = await AlertService.getAlertStats('subject-id');

    expect(Alert.findAll).toHaveBeenNthCalledWith(1, {
      where: { user_id: 'user-id' },
      order: [['createdAt', 'DESC']],
    });
    expect(Alert.count).toHaveBeenNthCalledWith(1, { where: { user_id: 'user-id' } });
    expect(Alert.count).toHaveBeenNthCalledWith(2, {
      where: { user_id: 'user-id', severity: 'CRITICAL' },
    });
    expect(stats).toEqual({ total: 2, critical: 1, high: 1, unread: 1 });
  });
});
