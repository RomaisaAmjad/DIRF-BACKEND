'use strict';

module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.query(
      'ALTER TABLE "ConsentRecords" ALTER COLUMN "requestingAppId" DROP NOT NULL;'
    );
  },

  async down(queryInterface) {
    await queryInterface.sequelize.query(
      'ALTER TABLE "ConsentRecords" ALTER COLUMN "requestingAppId" SET NOT NULL;'
    );
  },
};
