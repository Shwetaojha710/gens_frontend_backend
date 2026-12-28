const { DataTypes } = require("sequelize");
const sequelize = require("../connection/connection");

const Shift = sequelize.define("shift", {
    id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true
    },
    tenantId: {
        type: DataTypes.UUID,
        allowNull: false
    },
    branchId: {
      type: DataTypes.UUID,
      allowNull: true,
    },
    shift: {
        type: DataTypes.STRING(100),
        allowNull: false,
        set(value) {
            if (this.isNewRecord) {
                this.setDataValue('shift', value);
            } else {
                throw new Error("Shift type cannot be updated once created.");
            }
        }
    },
    day_of_week: {
        type: DataTypes.ENUM('Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'),
        allowNull: true,
    },
    startTime: {
        type: DataTypes.TIME,
        allowNull: true
    },
    endTime: {
        type: DataTypes.TIME,
        allowNull: false
    },
    workingHours:{
        type:DataTypes.DECIMAL(4, 2),
        allowNull: true
    },
    status: {
        type: DataTypes.ENUM('active', 'inactive'),
        defaultValue: 'active'
    },
    is_week_off:{
        type: DataTypes.BOOLEAN,
        defaultValue: false
    },
    createdBy: {
        type: DataTypes.UUID,
        allowNull: true
    },
    updatedBy: {
        type: DataTypes.UUID,
        allowNull: true
    }
});


// Shift.beforeUpdate((shiftInstance, options) => {
//     if (shiftInstance.changed('shift')) {
//         throw new Error("Shift type cannot be updated once set.");
//     }
// });

// Shift.sync({ alter: true })
//     .then(() => {
//         console.log("Shift table created or updated successfully.");
//     })
//     .catch((error) => {
//         console.error("Error creating or updating Shift table:", error);
//     });

// Existing databases still have shift as an enum of Day/Night/Afternoon/General.
// Convert it to text so Shift Master can store any unique name.
(async () => {
  try {
    const [rows] = await sequelize.query(`
      SELECT udt_name
      FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'shifts' AND column_name = 'shift'
    `);
    if (rows[0]?.udt_name === "enum_shifts_shift") {
      await sequelize.query(
        `ALTER TABLE shifts ALTER COLUMN shift TYPE VARCHAR(100) USING shift::text`,
      );
      await sequelize.query(`DROP TYPE IF EXISTS enum_shifts_shift`);
      console.log("shifts.shift converted from enum to text");
    }
  } catch (error) {
    console.error(
      "Error converting shift name column:",
      error?.parent?.message || error?.message || error,
    );
  }
})();

module.exports = Shift;
