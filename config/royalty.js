'use strict';

const { ServiceUnavailableError } = require('../errors/error-classes.error');

const RATE_FORMULA = 'flat_per_usage_v1';

function getRoyaltyPricing() {
  const amount = process.env.ROYALTY_AMOUNT_PER_USAGE;
  const currency = process.env.ROYALTY_CURRENCY;

  if (
    !amount
    || !/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(amount)
    || Number(amount) <= 0
    || Number(amount) > 99999999.99
  ) {
    throw new ServiceUnavailableError('Royalty pricing is not configured with a valid positive amount');
  }
  if (!currency || !/^[A-Z]{3}$/.test(currency)) {
    throw new ServiceUnavailableError('Royalty pricing is not configured with a valid currency');
  }

  return { amount, currency, rateFormula: RATE_FORMULA };
}

module.exports = { getRoyaltyPricing, RATE_FORMULA };
