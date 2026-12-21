const { DataTypes } = require('sequelize');
const sequelize = require('../connection/connection');

const FfdTemplate = sequelize.define(
  'ffd_templates',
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
    pythonId: {
      type: DataTypes.UUID,
      allowNull: false,
    },
    name: {
      type: DataTypes.STRING(160),
      allowNull: false,
    },
    originalName: {
      type: DataTypes.STRING(255),
      allowNull: true,
    },
    engine: {
      type: DataTypes.STRING(64),
      allowNull: true,
    },
    status: {
      type: DataTypes.STRING(80),
      allowNull: true,
    },
    category: {
      type: DataTypes.STRING(64),
      allowNull: true,
      defaultValue: 'custom',
    },
    activeStatus: {
      type: DataTypes.STRING(16),
      allowNull: false,
      defaultValue: 'active',
    },
    branchIds: {
      type: DataTypes.JSONB,
      allowNull: true,
      defaultValue: null,
    },
    assignAllBranches: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: true,
    },
    letterheadBlank: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
    letterheadPages: {
      type: DataTypes.STRING(8),
      allowNull: false,
      defaultValue: 'all',
    },
    letterheadHeaderMm: {
      type: DataTypes.INTEGER,
      allowNull: true,
      defaultValue: 28,
    },
    letterheadFooterMm: {
      type: DataTypes.INTEGER,
      allowNull: true,
      defaultValue: 40,
    },
    pageSize: {
      type: DataTypes.STRING(16),
      allowNull: false,
      defaultValue: 'A4',
    },
    topPaddingMm: {
      type: DataTypes.INTEGER,
      allowNull: true,
      defaultValue: null,
    },
    bottomPaddingMm: {
      type: DataTypes.INTEGER,
      allowNull: true,
      defaultValue: null,
    },
    includeSalaryAnnexure: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
    headerFooter: {
      type: DataTypes.JSONB,
      allowNull: true,
      defaultValue: null,
    },
    bodyHtml: {
      type: DataTypes.TEXT('long'),
      allowNull: true,
    },
    defaultFontFamily: {
      type: DataTypes.STRING(64),
      allowNull: true,
      defaultValue: 'Times New Roman',
    },
    defaultFontSize: {
      type: DataTypes.STRING(16),
      allowNull: true,
      defaultValue: '12pt',
    },
    pageCount: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    hasMapping: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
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
  { timestamps: true },
);

const alters = [
  'ALTER TABLE ffd_templates ADD COLUMN IF NOT EXISTS "category" VARCHAR(64) DEFAULT \'custom\';',
  'ALTER TABLE ffd_templates ADD COLUMN IF NOT EXISTS "activeStatus" VARCHAR(16) DEFAULT \'active\';',
  'ALTER TABLE ffd_templates ADD COLUMN IF NOT EXISTS "branchIds" JSONB NULL;',
  'ALTER TABLE ffd_templates ADD COLUMN IF NOT EXISTS "assignAllBranches" BOOLEAN DEFAULT true;',
  'ALTER TABLE ffd_templates ADD COLUMN IF NOT EXISTS "letterheadBlank" BOOLEAN DEFAULT false;',
  'ALTER TABLE ffd_templates ADD COLUMN IF NOT EXISTS "letterheadPages" VARCHAR(8) DEFAULT \'all\';',
  'ALTER TABLE ffd_templates ADD COLUMN IF NOT EXISTS "letterheadHeaderMm" INTEGER DEFAULT 28;',
  'ALTER TABLE ffd_templates ADD COLUMN IF NOT EXISTS "letterheadFooterMm" INTEGER DEFAULT 40;',
  'ALTER TABLE ffd_templates ADD COLUMN IF NOT EXISTS "pageSize" VARCHAR(16) DEFAULT \'A4\';',
  'ALTER TABLE ffd_templates ADD COLUMN IF NOT EXISTS "topPaddingMm" INTEGER NULL;',
  'ALTER TABLE ffd_templates ADD COLUMN IF NOT EXISTS "bottomPaddingMm" INTEGER NULL;',
  'ALTER TABLE ffd_templates ADD COLUMN IF NOT EXISTS "includeSalaryAnnexure" BOOLEAN DEFAULT false;',
  'ALTER TABLE ffd_templates ADD COLUMN IF NOT EXISTS "headerFooter" JSONB NULL;',
  'ALTER TABLE ffd_templates ADD COLUMN IF NOT EXISTS "bodyHtml" TEXT;',
  'ALTER TABLE ffd_templates ADD COLUMN IF NOT EXISTS "defaultFontFamily" VARCHAR(64) DEFAULT \'Times New Roman\';',
  'ALTER TABLE ffd_templates ADD COLUMN IF NOT EXISTS "defaultFontSize" VARCHAR(16) DEFAULT \'12pt\';',
  'ALTER TABLE ffd_templates ADD COLUMN IF NOT EXISTS "updatedBy" UUID NULL;',
];
alters.forEach((sql) => {
  sequelize.query(sql).catch((err) => console.error('ffd_templates column check failed:', err.message));
});

module.exports = FfdTemplate;
