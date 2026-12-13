'use strict';

const { evaluateClientAccess, isSafeEndpoint } = require('../services/exfiltration-detector.service');

/**
 * Non-blocking post-response monitor for Module 13.
 * Evaluates sliding-window access patterns whenever an authenticated client_app
 * completes a request on a non-health endpoint.
 */
function exfiltrationMonitor(req, res, next) {
  res.on('finish', () => {
    if (!req.actor || req.actor.type !== 'client_app' || !req.actor.id) {
      return;
    }

    const endpoint = req.originalUrl || req.path || '';
    if (isSafeEndpoint(endpoint)) {
      return;
    }

    evaluateClientAccess({
      clientAppId: req.actor.id,
      actorId: req.actor.id,
      actorType: 'client_app',
      endpoint,
    }).catch((err) => {
      console.error('[Module 13] Exfiltration evaluation failed:', err.message);
    });
  });

  next();
}

module.exports = exfiltrationMonitor;
