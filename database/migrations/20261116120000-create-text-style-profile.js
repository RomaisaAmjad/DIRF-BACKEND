'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    try {
      await queryInterface.createTable('TextStyleProfiles', {
        id: {
          type: Sequelize.UUID,
          defaultValue: Sequelize.UUIDV4,
          primaryKey: true,
          allowNull: false,
        },
        subjectId: {
          type: Sequelize.UUID,
          allowNull: false,
          unique: true,
          references: { model: 'IdentitySubjects', key: 'id' },
          onDelete: 'CASCADE',
        },
        profile: {
          type: Sequelize.JSONB,
          allowNull: false,
        },
        sampleText: {
          type: Sequelize.TEXT,
          allowNull: true,
        },
        createdAt: {
          type: Sequelize.DATE,
          allowNull: false,
        },
        updatedAt: {
          type: Sequelize.DATE,
          allowNull: false,
        },
      });

      await queryInterface.addIndex('TextStyleProfiles', ['subjectId'], { unique: true });
    } catch (err) {
      console.warn('[MIGRATION WARNING] Failed to create TextStyleProfiles table:', err.message);
    }
  },

  async down(queryInterface) {
    try {
      await queryInterface.dropTable('TextStyleProfiles');
    } catch (err) {
      console.warn('[MIGRATION WARNING] Failed to drop TextStyleProfiles table:', err.message);
    }
  },
};

