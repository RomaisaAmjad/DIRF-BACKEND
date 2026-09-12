const assert = require('assert/strict');
const db = require('../database/models');
const {
  createPolicy,
  updatePolicy,
  revokePolicy,
  checkPolicy,
  executeAction,
} = require('../services/asset-rights.service');

async function verify() {
  const { IdentitySubject, DataAccessLog, AuditLog } = db;
  const subject = await IdentitySubject.create({ externalRef: `verify-asset-rights-${Date.now()}` });
  const actor = { type: 'identity_subject', id: subject.id };

  // no policy on file yet -> resale must default to DENIED, not silently allowed
  const beforePolicy = await checkPolicy(subject.id, 'resale', actor);
  assert.equal(beforePolicy.allowed, false, 'expected resale to be denied with no policy on file');
  assert.equal(beforePolicy.policyId, null);

  // create a policy that allows transfer but not resale
  const policy = await createPolicy(
    { subjectId: subject.id, allowResale: false, allowTransfer: true, royaltyRequired: true },
    actor
  );
  assert.equal(policy.status, 'active');
  assert.equal(policy.policyVersion, 1);

  // resale should now be checked against the real policy and still be denied
  const resaleCheck = await checkPolicy(subject.id, 'resale', actor);
  assert.equal(resaleCheck.allowed, false, 'resale should be denied — policy has allowResale=false');
  assert.equal(resaleCheck.policyId, policy.id);

  // transfer should be allowed, and royalty should be flagged as required
  const transferCheck = await checkPolicy(subject.id, 'transfer', actor);
  assert.equal(transferCheck.allowed, true, 'transfer should be allowed — policy has allowTransfer=true');
  assert.equal(transferCheck.royaltyRequired, true);

  // update the policy to also allow resale — version must bump
  const updated = await updatePolicy(policy.id, { allowResale: true }, actor);
  assert.equal(updated.allowResale, true);
  assert.equal(updated.policyVersion, 2, 'expected policyVersion to increment on update');

  const resaleCheckAfterUpdate = await checkPolicy(subject.id, 'resale', actor);
  assert.equal(resaleCheckAfterUpdate.allowed, true, 'resale should be allowed after the policy was updated');

  // revoke the policy -> both actions must fall back to denied (no active policy)
  await revokePolicy(policy.id, actor);
  const afterRevoke = await checkPolicy(subject.id, 'transfer', actor);
  assert.equal(afterRevoke.allowed, false, 'expected transfer to be denied once the policy is revoked');
  assert.equal(afterRevoke.policyId, null, 'a revoked policy must not be found as the active one');

  // every create/update/destroy must have written a DataAccessLog entry (Domain 5 traceability)
  const accessLogs = await DataAccessLog.findAll({
    where: { recordId: policy.id },
    order: [['createdAt', 'ASC']],
  });
  assert.deepEqual(
    accessLogs.map((entry) => entry.operation),
    ['INSERT', 'UPDATE', 'UPDATE'],
    'expected an access log entry for the create, the flag update, and the revoke'
  );

  // every checkPolicy call must have written an audit log entry (asset_rights.checked)
  const checkAuditLogs = await AuditLog.findAll({
    where: { action: 'asset_rights.checked', entityId: policy.id },
  });
  assert.equal(checkAuditLogs.length, 3, 'expected one audit log per checkPolicy call made against this policy');

  // --- Step 4: the enforcement point (executeAction) — a second, fresh subject
  // so these counts don't mix with the checks already made above ---
  const subject2 = await IdentitySubject.create({ externalRef: `verify-asset-rights-exec-${Date.now()}` });
  const actor2 = { type: 'identity_subject', id: subject2.id };

  // no policy at all -> a real resale attempt must be BLOCKED (throws), not just reported
  await assert.rejects(
    () => executeAction(subject2.id, 'resale', actor2),
    /blocked/,
    'expected executeAction to throw and block a resale with no policy on file'
  );

  // policy allows resale but not transfer
  const policy2 = await createPolicy(
    { subjectId: subject2.id, allowResale: true, allowTransfer: false, royaltyRequired: true },
    actor2
  );

  // resale is allowed -> the action actually goes through and reports royalty due
  const resaleResult = await executeAction(subject2.id, 'resale', actor2);
  assert.equal(resaleResult.executed, true, 'expected the allowed resale to actually execute');
  assert.equal(resaleResult.royaltyRequired, true);

  // transfer is NOT allowed -> executeAction must throw, the action must not go through
  await assert.rejects(
    () => executeAction(subject2.id, 'transfer', actor2),
    /not permitted/,
    'expected executeAction to block a transfer the policy does not allow'
  );

  // the audit trail must distinguish a blocked attempt from an actually executed one
  const blockedLogs = await AuditLog.findAll({ where: { action: 'asset_rights.action_blocked', entityId: policy2.id } });
  const executedLogs = await AuditLog.findAll({ where: { action: 'asset_rights.action_executed', entityId: policy2.id } });
  assert.equal(blockedLogs.length, 1, 'expected exactly one blocked-action audit entry (the transfer attempt)');
  assert.equal(executedLogs.length, 1, 'expected exactly one executed-action audit entry (the resale)');

  console.log('Module 10 (Asset Rights & Resale Policy) verification passed: rule-check, updates, revoke, enforcement point, and audit trail all correct.');
}

verify().catch((error) => {
  console.error('Module 10 verification failed:', error.message);
  process.exitCode = 1;
}).finally(() => db.sequelize.close());
