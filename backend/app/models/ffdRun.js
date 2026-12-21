const { DataTypes } = require('sequelize');
const sequelize = require('../connection/connection');

const FfdRun = sequelize.define(
  'ffd_runs',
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
    templateId: {
      type: DataTypes.UUID,
      allowNull: false,
    },
    employeeId: {
      type: DataTypes.UUID,
      allowNull: true,
    },
    pythonRunId: {
      type: DataTypes.UUID,
      allowNull: true,
    },
    filledHtml: {
      type: DataTypes.TEXT('long'),
      allowNull: true,
    },
    employeeName: {
      type: DataTypes.STRING(160),
      allowNull: true,
    },
    status: {
      type: DataTypes.STRING(80),
      allowNull: true,
    },
    createdBy: {
      type: DataTypes.UUID,
      allowNull: true,
    },
  },
  { timestamps: true },
);

sequelize.query('ALTER TABLE ffd_runs ALTER COLUMN "pythonRunId" DROP NOT NULL;').catch(() => {});
sequelize.query('ALTER TABLE ffd_runs ADD COLUMN IF NOT EXISTS "filledHtml" TEXT;').catch((err) =>
  console.error('ffd_runs.filledHtml column check failed:', err.message),
);

module.exports = FfdRun;
