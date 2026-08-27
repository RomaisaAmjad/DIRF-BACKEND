const bcrypt = require('bcrypt');

const COST_FACTOR = 12;

function hash(plain) {
  return bcrypt.hash(plain, COST_FACTOR);
}

function compare(plain, hashed) {
  return bcrypt.compare(plain, hashed);
}

module.exports = { hash, compare };