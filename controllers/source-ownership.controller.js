const asyncHandler = require('../middlewares/async-handler.middleware');
const { HTTP_STATUSES } = require('../enums/http-status.enum');
const {
  createSourceOwnershipTag,
  redactSourceOwnershipTag,
  getOwnershipChainForSubject,
} = require('../services/source-ownership.service');

/**
 * POST /source-tags
 * Create a C2PA-aligned source ownership tag.
 */
const create = asyncHandler(async (req, res) => {
  const tag = await createSourceOwnershipTag(
    {
      ...req.body,
      ownerId: req.actor.id,
    },
    req.actor,
  );
  return res.status(HTTP_STATUSES.CREATED).json(tag);
});

/**
 * GET /source-tags/:subjectId
 * Fetch the latest ownership chain for a subject.
 */
const getChain = asyncHandler(async (req, res) => {
  const chain = await getOwnershipChainForSubject(req.params.subjectId, req.actor);
  return res.status(HTTP_STATUSES.OK).json(chain);
});

/**
 * PATCH /source-tags/:id/redact
 * Tombstone selected fields on a source ownership tag.
 */
const redact = asyncHandler(async (req, res) => {
  const tag = await redactSourceOwnershipTag(req.params.id, req.body.fields, req.actor);
  if (!tag) {
    return res.status(HTTP_STATUSES.NOT_FOUND).json({ error: 'Source ownership tag not found' });
  }
  return res.status(HTTP_STATUSES.OK).json(tag);
});

module.exports = { create, getChain, redact };
