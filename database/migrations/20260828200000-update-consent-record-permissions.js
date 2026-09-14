'use strict';
/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDesc = await queryInterface.describeTable('ConsentRecords');

    // 1. Drop the old 'scope' ENUM column if it exists
    if (tableDesc.scope) {
      await queryInterface.removeColumn('ConsentRecords', 'scope');
    }

    // 2. Make requestingAppId nullable (was NOT NULL before)
    if (tableDesc.requestingAppId && !tableDesc.requestingAppId.allowNull) {
      await queryInterface.changeColumn('ConsentRecords', 'requestingAppId', {
        type: Sequelize.UUID,
        allowNull: true,
        references: { model: 'ClientApplications', key: 'id' },
        onDelete: 'RESTRICT',
      });
    }

    // 3. Drop old status column and its ENUM type, then re-create with narrowed values
    if (tableDesc.status && tableDesc.status.special && (tableDesc.status.special.includes('pending') || tableDesc.status.special.includes('denied'))) {
      await queryInterface.removeColumn('ConsentRecords', 'status');
      await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_ConsentRecords_status";');
      await queryInterface.addColumn('ConsentRecords', 'status', {
        type: Sequelize.ENUM('granted', 'revoked', 'expired'),
        allowNull: false,
        defaultValue: 'revoked',
      });
    }

    // 4. Add the three boolean permission flags if they don't already exist
    if (!tableDesc.allowVoiceVerification) {
      await queryInterface.addColumn('ConsentRecords', 'allowVoiceVerification', {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      });
    }
    if (!tableDesc.allowAiTraining) {
      await queryInterface.addColumn('ConsentRecords', 'allowAiTraining', {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      });
    }
    if (!tableDesc.allowCommercialUse) {
      await queryInterface.addColumn('ConsentRecords', 'allowCommercialUse', {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      });
    }

    // 5. Add index on status (may already exist — ignore error if so)
    try {
      await queryInterface.addIndex('ConsentRecords', ['status'], {
        name: 'consent_records_status_idx',
      });
    } catch (_) {
      // index already exists — safe to skip
    }
  },

  async down(queryInterface, Sequelize) {
    // Reverse: remove the three boolean columns
    await queryInterface.removeColumn('ConsentRecords', 'allowVoiceVerification');
    await queryInterface.removeColumn('ConsentRecords', 'allowAiTraining');
    await queryInterface.removeColumn('ConsentRecords', 'allowCommercialUse');

    // Remove the narrowed status column and its ENUM type
    await queryInterface.removeColumn('ConsentRecords', 'status');
    await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_ConsentRecords_status";');

    // Restore the old status ENUM with all original values
    await queryInterface.addColumn('ConsentRecords', 'status', {
      type: Sequelize.ENUM('pending', 'granted', 'denied', 'revoked', 'expired'),
      defaultValue: 'pending',
    });

    // Restore requestingAppId as NOT NULL
    await queryInterface.changeColumn('ConsentRecords', 'requestingAppId', {
      type: Sequelize.UUID,
      allowNull: false,
      references: { model: 'ClientApplications', key: 'id' },
      onDelete: 'RESTRICT',
    });

    // Restore the old scope ENUM column
    await queryInterface.addColumn('ConsentRecords', 'scope', {
      type: Sequelize.ENUM('voice_clone', 'face_clone', 'behavioral_model', 'training_use', 'commercial_use', 'export'),
      allowNull: false,
      defaultValue: 'behavioral_model',
    });
  },
};
