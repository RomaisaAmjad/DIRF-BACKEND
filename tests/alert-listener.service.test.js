jest.mock('../database/models', () => ({
  IdentitySubject: {
    findByPk: jest.fn(),
  },
}));

jest.mock('../services/alertService', () => ({
  createAlert: jest.fn(),
}));

const { IdentitySubject } = require('../database/models');
const AlertService = require('../services/alertService');
const { handleAlertForCloneDetection } = require('../services/alert-listener.service');

describe('handleAlertForCloneDetection', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('stores the alert against the linked user while receiving a subject ID', async () => {
    IdentitySubject.findByPk.mockResolvedValue({ userId: 'user-id' });
    AlertService.createAlert.mockResolvedValue({ id: 'alert-id' });

    await handleAlertForCloneDetection({
      subjectId: 'subject-id',
      decision: 'DENY',
      similarity: 0.99,
    });

    expect(IdentitySubject.findByPk).toHaveBeenCalledWith('subject-id', {
      attributes: ['userId'],
    });
    expect(AlertService.createAlert).toHaveBeenCalledWith(
      'user-id',
      'DENY',
      expect.stringContaining('DENY')
    );
  });
});
