import { QueryInterface, DataTypes } from "sequelize";

module.exports = {
  async up(queryInterface: QueryInterface) {
    await queryInterface.addColumn("Companies", "whatsappHistorySyncEnabled", {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false
    });

    await queryInterface.addColumn("Companies", "whatsappHistorySyncDays", {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0
    });
  },

  async down(queryInterface: QueryInterface) {
    await queryInterface.removeColumn("Companies", "whatsappHistorySyncDays");
    await queryInterface.removeColumn("Companies", "whatsappHistorySyncEnabled");
  }
};
