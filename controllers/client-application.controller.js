'use strict';

const asyncHandler = require('../middlewares/async-handler.middleware');
const { HTTP_STATUSES } = require('../enums/http-status.enum');
const { User, ClientApplication, sequelize } = require('../database/models');
const { createAuditLog } = require('../services/audit-log.service');
const { ForbiddenError, NotFoundError, UnauthorizedError } = require('../errors/error-classes.error');

const updateCommercialAccess = asyncHandler(async (req, res) => {
  const user = req.actor?.id ? await User.findByPk(req.actor.id) : null;
  if (!user || !user.isActive) throw new UnauthorizedError();
  if (user.role !== 'admin') {
    throw new ForbiddenError('Only an administrator can change commercial application access');
  }

  const application = await ClientApplication.findByPk(req.params.id);
  if (!application) throw new NotFoundError('Client application');

  const result = await sequelize.transaction(async (transaction) => {
    await application.update(
      { commercialUseEnabled: req.body.enabled },
      { transaction }
    );
    const audit = await createAuditLog({
      action: 'client_application.commercial_access_updated',
      entityType: 'ClientApplication',
      entityId: application.id,
      actorType: user.role,
      actorId: user.id,
      details: { commercialUseEnabled: application.commercialUseEnabled },
    }, { transaction });
    return { application, auditLogId: audit.id };
  });

  return res.status(HTTP_STATUSES.OK).json({
    id: result.application.id,
    name: result.application.name,
    commercialUseEnabled: result.application.commercialUseEnabled,
    auditLogId: result.auditLogId,
  });
});

module.exports = { updateCommercialAccess };
