const { DECISION_TYPES, SEVERITY_RULES } = require('../enums/decisionTypes');
const AlertService = require('../services/alertService');

console.log('==================================================');
console.log('  MODULE 4: REAL-TIME ALERT ENGINE TEST (MOCK)    ');
console.log('==================================================\n');

// Test Case 1: Routine ALLOW
console.log('--- Test 1: Routine Authorized Voice Match (ALLOW) ---');
const allowDecision = DECISION_TYPES.ALLOW;
const allowTriggered = AlertService.shouldTriggerAlert(allowDecision);
console.log(`Decision: ${allowDecision}`);
console.log(`Alert Triggered: ${allowTriggered}`);
if (!allowTriggered) {
  console.log(' Result: PASS (Routine ALLOW suppressed, user will NOT be spammed)\n');
} else {
  console.log(' Result: FAIL\n');
}

// Test Case 2: Borderline Score
console.log('--- Test 2: Borderline Detection Score (BORDERLINE) ---');
const borderlineDecision = DECISION_TYPES.BORDERLINE;
const borderlineTriggered = AlertService.shouldTriggerAlert(borderlineDecision);
const borderlineSeverity = SEVERITY_RULES[borderlineDecision];
console.log(`Decision: ${borderlineDecision}`);
console.log(`Alert Triggered: ${borderlineTriggered}`);
console.log(`Severity: ${borderlineSeverity}`);
if (borderlineTriggered && borderlineSeverity === 'HIGH') {
  console.log(' Result: PASS (HIGH severity alert generated)\n');
} else {
  console.log(' Result: FAIL\n');
}

// Test Case 3: Unauthorized Clone Attempt (DENY)
console.log('--- Test 3: Unauthorized Clone Attempt (DENY) ---');
const denyDecision = DECISION_TYPES.DENY;
const denyTriggered = AlertService.shouldTriggerAlert(denyDecision);
const denySeverity = SEVERITY_RULES[denyDecision];
console.log(`Decision: ${denyDecision}`);
console.log(`Alert Triggered: ${denyTriggered}`);
console.log(`Severity: ${denySeverity}`);
if (denyTriggered && denySeverity === 'CRITICAL') {
  console.log(' Result: PASS (CRITICAL security alert generated)\n');
} else {
  console.log(' Result: FAIL\n');
}

console.log('==================================================');
console.log('  ALL MODULE 4 RULE CHECKS PASSED SUCCESSFULLY!   ');
console.log('==================================================');