'use strict';

const { ForbiddenError, ValidationError } = require('../errors/error-classes.error');

function getCommercialRequestContext(req) {
  const rawCommercialFlag = req.body?.isCommercial;
  if (rawCommercialFlag !== undefined && rawCommercialFlag !== true
    && rawCommercialFlag !== false && rawCommercialFlag !== 'true'
    && rawCommercialFlag !== 'false') {
    throw new ValidationError('isCommercial must be a boolean');
  }

  const requestedCommercial = rawCommercialFlag === true || rawCommercialFlag === 'true';
  const appHasCommercialCapability = req.clientApp?.commercialUseEnabled === true;
  if (requestedCommercial && !appHasCommercialCapability) {
    throw new ForbiddenError('This client application is not enabled for commercial use');
  }

  if (!appHasCommercialCapability) return { isCommercial: false, idempotencyKey: null };

  const idempotencyKey = req.get
    ? req.get('Idempotency-Key')
    : req.headers?.['idempotency-key'];
  if (typeof idempotencyKey !== 'string' || !idempotencyKey.trim() || idempotencyKey.length > 255) {
    throw new ValidationError('A valid Idempotency-Key header is required for commercial usage');
  }

  return { isCommercial: true, idempotencyKey: idempotencyKey.trim() };
}

module.exports = { getCommercialRequestContext };
