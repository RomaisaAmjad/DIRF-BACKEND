'use strict';
/** @type {import('sequelize-cli').Migration} */

// Phase 1's DataAccessLogs table was built with a foreign key on actorId
// pointing only at ClientApplications — that's correct when a client app
// triggers a logged action, but wrong the moment a real logged-in person
// (identity_subject or staff) does, since their id isn't a row in
// ClientApplications. The database then silently rejects the log write
// (caught internally, so the original action still "succeeds," but the
// audit trail goes quietly missing). AuditLogs never had this restriction
// (actorId there is a plain string) — this migration brings DataAccessLogs
// in line with that same, already-correct design.
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.removeConstraint('DataAccessLogs', 'DataAccessLogs_actorId_fkey');
  },
  async down(queryInterface, Sequelize) {
    await queryInterface.addConstraint('DataAccessLogs', {
      fields: ['actorId'],
      type: 'foreign key',
      name: 'DataAccessLogs_actorId_fkey',
      references: { table: 'ClientApplications', field: 'id' },
      onDelete: 'SET NULL',
    });
  },
};
