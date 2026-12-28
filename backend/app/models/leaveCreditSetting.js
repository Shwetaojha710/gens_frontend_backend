const { DataTypes } = require("sequelize");
const sequelize = require("../connection/connection");

const leaveCreditSetting = sequelize.define(
  "leave_credit_setting",
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    tenantId: {
      type: DataTypes.UUID,
      allowNull: false,
    },
    branchId: {
      type: DataTypes.UUID,
      allowNull: true,
    },
    joinCutoffDay: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 15,
    },
    zeroCreditAfterDay: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 21,
    },
    fullCredit: {
      type: DataTypes.DECIMAL(5, 1),
      allowNull: false,
      defaultValue: 1,
    },
    halfCredit: {
      type: DataTypes.DECIMAL(5, 1),
      allowNull: false,
      defaultValue: 0.5,
    },
    probationMonthlyCredit: {
      type: DataTypes.DECIMAL(5, 1),
      allowNull: false,
      defaultValue: 1,
    },
    probationDays: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 90,
    },
    postProbationCredit: {
      type: DataTypes.DECIMAL(5, 1),
      allowNull: false,
      defaultValue: 2,
    },
    restoreHalfCredit: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: true,
    },
    createdBy: {
      type: DataTypes.UUID,
      allowNull: true,
    },
    updatedBy: {
      type: DataTypes.UUID,
      allowNull: true,
    },
  },
  {
    timestamps: true,
    indexes: [{ unique: true, fields: ["tenantId", "branchId"] }],
  },
);

// Table may already exist from an earlier schema. sync({ alter: false }) will not add columns.
(async () => {
  try {
    const qi = sequelize.getQueryInterface();
    const tableName = leaveCreditSetting.getTableName();
    const desc = await qi.describeTable(tableName);
    const missingColumns = {
      joinCutoffDay: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 15,
      },
      zeroCreditAfterDay: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 21,
      },
      probationMonthlyCredit: {
        type: DataTypes.DECIMAL(5, 1),
        allowNull: false,
        defaultValue: 1,
      },
      probationDays: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 90,
      },
      postProbationCredit: {
        type: DataTypes.DECIMAL(5, 1),
        allowNull: false,
        defaultValue: 2,
      },
      restoreHalfCredit: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: true,
      },
    };

    for (const [column, definition] of Object.entries(missingColumns)) {
      if (!desc[column]) {
        await qi.addColumn(tableName, column, definition);
        console.log(`leaveCreditSetting.${column} column added`);
      }
    }
  } catch (error) {
    console.error(
      "Error ensuring leave credit setting columns:",
      error?.parent?.message || error?.message || error,
    );
  }
})();

module.exports = leaveCreditSetting;
