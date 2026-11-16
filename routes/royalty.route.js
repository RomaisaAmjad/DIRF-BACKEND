'use strict';

const express = require('express');
const router = express.Router();
const {
  getRoyalties,
  getRoyaltiesBySubject,
  createRoyalty,
  updateStatus,
} = require('../controllers/royalty.controller');

// GET /api/royalties (supports ?subjectId=... and ?status=...)
router.get('/', getRoyalties);

// POST /api/royalties
router.post('/', createRoyalty);

// GET /api/royalties/:subjectId
router.get('/:subjectId', getRoyaltiesBySubject);

// PATCH /api/royalties/:id/status
router.patch('/:id/status', updateStatus);

module.exports = router;
