'use strict';

const asyncHandler = require('../middlewares/async-handler.middleware');
const { HTTP_STATUSES } = require('../enums/http-status.enum');
const { User, IdentitySubject } = require('../database/models');
const {
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
} = require('../errors/error-classes.error');
const {
  listRoyalties,
  getRoyaltyById,
  getRoyaltyStats,
  settleRoyalty,
} = require('../services/royalty.service');

async function getAuthenticatedUser(req) {
  if (!req.actor?.id) throw new UnauthorizedError();
  const user = await User.findByPk(req.actor.id);
  if (!user || !user.isActive) throw new UnauthorizedError();
  return user;
}

async function getLedgerScope(req, requestedSubjectId) {
  const user = await getAuthenticatedUser(req);
  if (user.role === 'admin') {
    return { subjectId: requestedSubjectId || null, isAdmin: true };
  }
  if (user.role !== 'identity_subject') {
    throw new ForbiddenError('This account cannot access the royalty ledger');
  }

  const subject = await IdentitySubject.findOne({ where: { userId: user.id } });
  if (!subject) throw new NotFoundError('Identity subject');
  if (requestedSubjectId && requestedSubjectId !== subject.id) {
    throw new ForbiddenError('You can only access your own royalty records');
  }
  return { subjectId: subject.id, isAdmin: false };
}

async function requireAdmin(req) {
  const user = await getAuthenticatedUser(req);
  if (user.role !== 'admin') {
    throw new ForbiddenError('Only an administrator can settle royalty records');
  }
  return user;
}

const getRoyalties = asyncHandler(async (req, res) => {
  const scope = await getLedgerScope(req, req.query.subjectId);
  const result = await listRoyalties({
    subjectId: scope.subjectId,
    status: req.query.status,
    page: req.query.page,
    limit: req.query.limit,
  });
  return res.status(HTTP_STATUSES.OK).json(result);
});

const getStats = asyncHandler(async (req, res) => {
  const scope = await getLedgerScope(req, req.query.subjectId);
  const stats = await getRoyaltyStats({ subjectId: scope.subjectId });
  return res.status(HTTP_STATUSES.OK).json(stats);
});

const getRoyalty = asyncHandler(async (req, res) => {
  const scope = await getLedgerScope(req, req.query.subjectId);
  const record = await getRoyaltyById(req.params.id, scope.subjectId);
  return res.status(HTTP_STATUSES.OK).json(record);
});

const settle = asyncHandler(async (req, res) => {
  await requireAdmin(req);
  const result = await settleRoyalty(req.params.id, req.body.status, req.actor);
  return res.status(HTTP_STATUSES.OK).json({
    royalty: result.record,
    settlement: {
      auditLogId: result.auditLogId,
      recordedAt: result.record.settledAt,
      actorId: result.record.settledBy,
      paymentTransferConfirmed: false,
    },
  });
});

module.exports = { getRoyalties, getStats, getRoyalty, settle };
