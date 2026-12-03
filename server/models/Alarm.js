const mongoose = require("mongoose");

const AlarmSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
    },

    time: {
      type: String,
      required: true,
    },

    timezone: {
      type: String,
      default: "Asia/Kolkata",
    },

    label: {
      type: String,
      default: "Alarm",
    },

    repeat: {
      type: String,
      default: "Everyday",
    },

    customDays: {
      type: [String],
      default: [],
    },

    message: String,

    purpose: {
      label: String,
      emoji: String,
      color: String,
    },

    isActive: {
      type: Boolean,
      default: true,
    },
  },
  { timestamps: true },
);

module.exports = mongoose.model("Alarm", AlarmSchema);
