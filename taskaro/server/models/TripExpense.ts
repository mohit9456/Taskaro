import mongoose from "mongoose";

const ExpenseSplitSubSchema = new mongoose.Schema(
  {
    memberId: {
      type: String,
      required: true,
    },
    amount: {
      type: Number,
      required: true,
      min: 0,
    },
    percentage: {
      type: Number,
      default: 0,
    },
    shares: {
      type: Number,
      default: 1,
    },
  },
  { _id: false }
);

const TripExpenseSchema = new mongoose.Schema(
  {
    groupId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "TripGroup",
      required: true,
      index: true,
    },
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    amount: {
      type: Number,
      required: true,
      min: 0.01,
    },
    category: {
      type: String,
      enum: ["food", "travel", "stay", "tickets", "shopping", "settlement", "other"],
      default: "other",
    },
    paidByMemberId: {
      type: String,
      required: true,
    },
    splitType: {
      type: String,
      enum: ["equal", "exact", "percentage", "shares", "settlement"],
      default: "equal",
    },
    splits: {
      type: [ExpenseSplitSubSchema],
      default: [],
    },
    isSettlement: {
      type: Boolean,
      default: false,
    },
    expenseDate: {
      type: Date,
      default: Date.now,
    },
    note: {
      type: String,
      trim: true,
      default: "",
    },
    addedByName: {
      type: String,
      trim: true,
      default: "",
    },
  },
  { timestamps: true }
);

const TripExpense: any =
  mongoose.models.TripExpense ||
  mongoose.model("TripExpense", TripExpenseSchema);

export default TripExpense;
