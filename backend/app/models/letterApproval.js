const { DataTypes } = require('sequelize');
const sequelize = require('../connection/connection');

const LetterApproval = sequelize.define(
  'letter_approvals',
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
    source: {
      type: DataTypes.STRING(20),
      allowNull: false,
    },
    sourceId: {
      type: DataTypes.UUID,
      allowNull: false,
    },
    employeeId: {
      type: DataTypes.UUID,
      allowNull: true,
    },
    documentName: {
      type: DataTypes.STRING(255),
      allowNull: true,
    },
    status: {
      type: DataTypes.STRING(20),
      allowNull: false,
      defaultValue: 'approved',
    },
    sourceVersion: {
      type: DataTypes.STRING(120),
      allowNull: true,
    },
    approvedBy: {
      type: DataTypes.UUID,
      allowNull: true,
    },
    approvedByName: {
      type: DataTypes.STRING(160),
      allowNull: true,
    },
    approvedAt: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    variableValues: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
  },
  {
    timestamps: true,
    indexes: [
      {
        unique: true,
        fields: ['tenantId', 'source', 'sourceId'],
      },
    ],
  },
);

sequelize
  .query('ALTER TABLE letter_approvals ADD COLUMN IF NOT EXISTS "variableValues" TEXT;')
  .catch((err) => console.error('letter_approvals.variableValues column check failed:', err.message));

module.exports = LetterApproval;
