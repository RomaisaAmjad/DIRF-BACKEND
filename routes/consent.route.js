const express = require('express');
const router = express.Router();

router.get('/consent', (req, res) => {
  res.json({ message: 'Consent route' });
});

module.exports = router;