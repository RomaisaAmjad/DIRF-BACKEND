'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addIndex('IdentitySubjects', ['userId'], {
      name: 'identity_subjects_user_id_unique',
      unique: true,
      where: { userId: { [Sequelize.Op.ne]: null } },
    });
  },

  async down(queryInterface) {
    await queryInterface.removeIndex('IdentitySubjects', 'identity_subjects_user_id_unique');
  },
};
