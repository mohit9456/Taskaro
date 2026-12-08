import mongoose from "mongoose";

const TripMemberSubSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      default: "",
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },
    isSelf: {
      type: Boolean,
      default: false,
    },
  },
  { _id: true }
);

const TripGroupSchema = new mongoose.Schema(
  {
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      trim: true,
      default: "",
    },
    category: {
      type: String,
      enum: ["trip", "home", "food", "event", "other"],
      default: "trip",
    },
    emoji: {
      type: String,
      default: "✈️",
    },
    currency: {
      type: String,
      default: "₹",
    },
    simplifyDebts: {
      type: Boolean,
      default: true,
    },
    members: {
      type: [TripMemberSubSchema],
      default: [],
    },
  },
  { timestamps: true }
);

const TripGroup: any =
  mongoose.models.TripGroup || mongoose.model("TripGroup", TripGroupSchema);

export default TripGroup;
