import mongoose from "mongoose";
import { connectToDatabase } from "../db/mongodb";
import TripGroup from "../models/TripGroup";
import TripExpense from "../models/TripExpense";
import User from "../models/User";
import { createNotificationService } from "./notification.service";

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export interface MemberBalance {
  memberId: string;
  name: string;
  email?: string;
  isLinkedUser: boolean;
  isCurrentUser: boolean;
  totalPaid: number;
  totalShare: number;
  netBalance: number; // +ve = gets back, -ve = owes
}

export interface SimplifiedSettlement {
  fromMemberId: string;
  fromName: string;
  toMemberId: string;
  toName: string;
  amount: number;
}

function isMemberCurrentUser(
  member: any,
  userId: string,
  userEmail: string,
  groupOwnerId: string
): boolean {
  if (member.userId && member.userId.toString() === userId) return true;
  if (userEmail && member.email && member.email.toLowerCase() === userEmail.toLowerCase()) {
    return true;
  }
  if (groupOwnerId === userId && member.isSelf) return true;
  return false;
}

/**
 * Finds a TripGroup where caller is either owner or an added member (by userId or email)
 */
async function findAuthorizedGroup(
  userId: string,
  userEmail: string,
  groupId: string,
  lean = false
) {
  if (!mongoose.Types.ObjectId.isValid(groupId)) {
    throw { status: 400, message: "Invalid group ID." };
  }

  const userObjId = new mongoose.Types.ObjectId(userId);
  const normalizedEmail = (userEmail || "").trim().toLowerCase();

  const accessOr: any[] = [
    { ownerId: userObjId },
    { "members.userId": userObjId },
  ];
  if (normalizedEmail) {
    accessOr.push({ "members.email": normalizedEmail });
  }

  const query = TripGroup.findOne({
    _id: new mongoose.Types.ObjectId(groupId),
    $or: accessOr,
  });

  const group = lean ? await query.lean() : await query;
  if (!group) {
    throw { status: 404, message: "Trip group not found or access denied." };
  }

  return group;
}

/**
 * Links any pending email-based invites on TripGroups to the current logged-in userId
 */
async function syncUserMembershipByEmail(userId: string, userEmail: string) {
  const normalizedEmail = (userEmail || "").trim().toLowerCase();
  if (!normalizedEmail) return;

  await TripGroup.updateMany(
    {
      "members.email": normalizedEmail,
      "members.userId": null,
    },
    {
      $set: {
        "members.$[elem].userId": new mongoose.Types.ObjectId(userId),
      },
    },
    {
      arrayFilters: [{ "elem.email": normalizedEmail, "elem.userId": null }],
    }
  ).catch(() => {});
}

/**
 * COMPUTES NET BALANCES & SIMPLIFIES DEBTS
 */
export function computeGroupLedger(
  members: any[],
  expenses: any[],
  currentUserId = "",
  currentUserEmail = "",
  groupOwnerId = "",
  simplifyDebts = true
) {
  const memberMap = new Map<string, MemberBalance>();

  for (const m of members) {
    const id = m._id.toString();
    memberMap.set(id, {
      memberId: id,
      name: m.name,
      email: m.email || "",
      isLinkedUser: Boolean(m.userId || m.isSelf),
      isCurrentUser: isMemberCurrentUser(m, currentUserId, currentUserEmail, groupOwnerId),
      totalPaid: 0,
      totalShare: 0,
      netBalance: 0,
    });
  }

  let totalGroupSpend = 0;
  const categoryTotals: Record<string, number> = {};

  // Track pairwise direct balances when simplifyDebts === false
  const pairDebt: Record<string, number> = {}; // `${from}->${to}` = net owed

  for (const exp of expenses) {
    const amt = Number(exp.amount) || 0;
    const payerId = exp.paidByMemberId?.toString();

    if (!exp.isSettlement) {
      totalGroupSpend += amt;
      const cat = exp.category || "other";
      categoryTotals[cat] = round2((categoryTotals[cat] || 0) + amt);
    }

    const payerEntry = memberMap.get(payerId);
    if (payerEntry) {
      if (!exp.isSettlement) {
        payerEntry.totalPaid = round2(payerEntry.totalPaid + amt);
      }
      payerEntry.netBalance = round2(payerEntry.netBalance + amt);
    }

    for (const sp of exp.splits || []) {
      const spId = sp.memberId?.toString();
      const spAmt = Number(sp.amount) || 0;
      const spEntry = memberMap.get(spId);
      if (spEntry) {
        if (!exp.isSettlement) {
          spEntry.totalShare = round2(spEntry.totalShare + spAmt);
        }
        spEntry.netBalance = round2(spEntry.netBalance - spAmt);
      }

      if (spId && payerId && spId !== payerId) {
        const key = `${spId}->${payerId}`;
        pairDebt[key] = round2((pairDebt[key] || 0) + spAmt);
      }
    }
  }

  const balances = Array.from(memberMap.values());
  const settlements: SimplifiedSettlement[] = [];

  if (simplifyDebts) {
    const creditors = balances
      .filter((b) => b.netBalance > 0.01)
      .map((b) => ({ ...b, remaining: b.netBalance }))
      .sort((a, b) => b.remaining - a.remaining);

    const debtors = balances
      .filter((b) => b.netBalance < -0.01)
      .map((b) => ({ ...b, remaining: Math.abs(b.netBalance) }))
      .sort((a, b) => b.remaining - a.remaining);

    let i = 0;
    let j = 0;

    while (i < debtors.length && j < creditors.length) {
      const debtor = debtors[i];
      const creditor = creditors[j];
      const transfer = round2(Math.min(debtor.remaining, creditor.remaining));

      if (transfer > 0.01) {
        settlements.push({
          fromMemberId: debtor.memberId,
          fromName: debtor.name,
          toMemberId: creditor.memberId,
          toName: creditor.name,
          amount: transfer,
        });
      }

      debtor.remaining = round2(debtor.remaining - transfer);
      creditor.remaining = round2(creditor.remaining - transfer);

      if (debtor.remaining <= 0.01) i++;
      if (creditor.remaining <= 0.01) j++;
    }
  } else {
    // Pairwise netting without cross-person simplification
    const ids = balances.map((b) => b.memberId);
    for (let a = 0; a < ids.length; a++) {
      for (let b = a + 1; b < ids.length; b++) {
        const idA = ids[a];
        const idB = ids[b];
        const netAB = round2((pairDebt[`${idA}->${idB}`] || 0) - (pairDebt[`${idB}->${idA}`] || 0));
        if (netAB > 0.01) {
          settlements.push({
            fromMemberId: idA,
            fromName: memberMap.get(idA)?.name || "Member",
            toMemberId: idB,
            toName: memberMap.get(idB)?.name || "Member",
            amount: netAB,
          });
        } else if (netAB < -0.01) {
          settlements.push({
            fromMemberId: idB,
            fromName: memberMap.get(idB)?.name || "Member",
            toMemberId: idA,
            toName: memberMap.get(idA)?.name || "Member",
            amount: Math.abs(netAB),
          });
        }
      }
    }
  }

  return {
    totalGroupSpend: round2(totalGroupSpend),
    categoryTotals,
    balances,
    settlements,
  };
}

/**
 * LIST ALL TRIP / EXPENSE GROUPS USER OWNS OR IS A MEMBER OF
 */
export async function listTripGroupsService(userId: string, userEmail = "") {
  await connectToDatabase();

  await syncUserMembershipByEmail(userId, userEmail);

  const userObjId = new mongoose.Types.ObjectId(userId);
  const normalizedEmail = (userEmail || "").trim().toLowerCase();

  const accessOr: any[] = [
    { ownerId: userObjId },
    { "members.userId": userObjId },
  ];
  if (normalizedEmail) {
    accessOr.push({ "members.email": normalizedEmail });
  }

  const groups = await TripGroup.find({ $or: accessOr })
    .sort({ updatedAt: -1 })
    .lean();

  if (groups.length === 0) {
    return {
      success: true,
      groups: [],
      overallSummary: { totalOwedToMe: 0, totalIOwe: 0, netOverall: 0 },
    };
  }

  const groupIds = groups.map((g: any) => g._id);
  const allExpenses = await TripExpense.find({
    groupId: { $in: groupIds },
  }).lean();

  let totalOwedToMe = 0;
  let totalIOwe = 0;

  const enriched = groups.map((g: any) => {
    const groupExpenses = allExpenses.filter(
      (e: any) => e.groupId.toString() === g._id.toString()
    );
    const ledger = computeGroupLedger(
      g.members || [],
      groupExpenses,
      userId,
      normalizedEmail,
      g.ownerId.toString(),
      g.simplifyDebts !== false
    );

    const myBal = ledger.balances.find((b) => b.isCurrentUser)?.netBalance || 0;
    if (myBal > 0) totalOwedToMe = round2(totalOwedToMe + myBal);
    else if (myBal < 0) totalIOwe = round2(totalIOwe + Math.abs(myBal));

    return {
      ...g,
      isOwner: g.ownerId.toString() === userId,
      expenseCount: groupExpenses.filter((e: any) => !e.isSettlement).length,
      totalSpend: ledger.totalGroupSpend,
      myNetBalance: myBal,
      pendingSettlements: ledger.settlements.length,
    };
  });

  return {
    success: true,
    groups: enriched,
    overallSummary: {
      totalOwedToMe: round2(totalOwedToMe),
      totalIOwe: round2(totalIOwe),
      netOverall: round2(totalOwedToMe - totalIOwe),
    },
  };
}

/**
 * CREATE A NEW TRIP / FRIENDS EXPENSE GROUP (WITH USER ACCOUNT LINKING)
 */
export async function createTripGroupService(
  userId: string,
  userName: string,
  userEmail: string,
  data: {
    name: string;
    description?: string;
    category?: "trip" | "home" | "food" | "event" | "other";
    emoji?: string;
    currency?: string;
    simplifyDebts?: boolean;
    friends?: { name: string; email?: string }[];
  }
) {
  await connectToDatabase();

  if (!data.name || !data.name.trim()) {
    throw { status: 400, message: "Trip / Group name is required." };
  }

  const normalizedOwnerEmail = (userEmail || "").trim().toLowerCase();
  const members: any[] = [
    {
      name: userName || "Creator",
      email: normalizedOwnerEmail,
      userId: new mongoose.Types.ObjectId(userId),
      isSelf: true,
    },
  ];

  const seenEmails = new Set<string>(normalizedOwnerEmail ? [normalizedOwnerEmail] : []);
  const seenNames = new Set<string>([members[0].name.toLowerCase()]);
  const notifyUsers: { userId: string }[] = [];

  if (Array.isArray(data.friends)) {
    for (const f of data.friends) {
      const trimmedName = f?.name?.trim();
      const trimmedEmail = f?.email?.trim()?.toLowerCase() || "";
      if (!trimmedName && !trimmedEmail) continue;

      if (trimmedEmail && seenEmails.has(trimmedEmail)) continue;
      if (!trimmedEmail && trimmedName && seenNames.has(trimmedName.toLowerCase())) continue;

      let matchedUser: any = null;
      if (trimmedEmail) {
        matchedUser = await (User as any)
          .findOne({ email: trimmedEmail })
          .select("_id name email")
          .lean();
      }

      const finalName = trimmedName || matchedUser?.name || trimmedEmail.split("@")[0];
      if (trimmedEmail) seenEmails.add(trimmedEmail);
      seenNames.add(finalName.toLowerCase());

      members.push({
        name: finalName,
        email: trimmedEmail,
        userId: matchedUser ? matchedUser._id : null,
        isSelf: false,
      });

      if (matchedUser && matchedUser._id.toString() !== userId) {
        notifyUsers.push({ userId: matchedUser._id.toString() });
      }
    }
  }

  if (members.length < 2) {
    throw {
      status: 400,
      message: "Please add at least 1 friend to split expenses with.",
    };
  }

  const group = await TripGroup.create({
    ownerId: new mongoose.Types.ObjectId(userId),
    name: data.name.trim(),
    description: data.description?.trim() || "",
    category: data.category || "trip",
    emoji: data.emoji || "✈️",
    currency: data.currency || "₹",
    simplifyDebts: data.simplifyDebts !== false,
    members,
  });

  // Notify registered friends that they were added to this Trip Group
  for (const n of notifyUsers) {
    createNotificationService({
      userId: n.userId,
      title: `${group.emoji} Added to Trip: ${group.name}`,
      message: `${userName} added you to '${group.name}' for shared expense tracking & settlements.`,
      type: "TRIP_GROUP_ADDED",
      priority: "medium",
      link: "/dashboard/expenses",
      metadata: { groupId: group._id },
    }).catch(() => {});
  }

  return {
    success: true,
    message: `Trip group '${group.name}' created with ${members.length} members!`,
    group,
  };
}

/**
 * GET SINGLE GROUP DETAILS + LEDGER + SIMPLIFIED SETTLEMENTS
 */
export async function getTripGroupDetailsService(
  userId: string,
  userEmail: string,
  groupId: string
) {
  await connectToDatabase();

  const group = await findAuthorizedGroup(userId, userEmail, groupId, true);

  const expenses = await TripExpense.find({
    groupId: group._id,
  })
    .sort({ expenseDate: -1, createdAt: -1 })
    .lean();

  const ledger = computeGroupLedger(
    group.members || [],
    expenses,
    userId,
    userEmail,
    group.ownerId.toString(),
    group.simplifyDebts !== false
  );

  return {
    success: true,
    group: {
      ...group,
      isOwner: group.ownerId.toString() === userId,
    },
    expenses,
    ...ledger,
  };
}

/**
 * UPDATE GROUP (ADD/REMOVE FRIEND WITH EMAIL LINKING, TOGGLE SIMPLIFY DEBTS, RENAME)
 */
export async function updateTripGroupService(
  userId: string,
  userName: string,
  userEmail: string,
  groupId: string,
  data: {
    action?: "add_member" | "remove_member" | "toggle_simplify" | "update_info";
    memberName?: string;
    memberEmail?: string;
    memberId?: string;
    name?: string;
    description?: string;
    currency?: string;
    emoji?: string;
    simplifyDebts?: boolean;
  }
) {
  await connectToDatabase();

  const group = await findAuthorizedGroup(userId, userEmail, groupId, false);

  if (data.action === "add_member") {
    const trimmedName = data.memberName?.trim() || "";
    const trimmedEmail = data.memberEmail?.trim()?.toLowerCase() || "";

    if (!trimmedName && !trimmedEmail) {
      throw { status: 400, message: "Friend's name or email is required." };
    }

    if (trimmedEmail) {
      const emailExists = group.members.some(
        (m: any) => m.email && m.email.toLowerCase() === trimmedEmail
      );
      if (emailExists) {
        throw { status: 400, message: `Email '${trimmedEmail}' is already in this trip.` };
      }
    }

    let matchedUser: any = null;
    if (trimmedEmail) {
      matchedUser = await (User as any)
        .findOne({ email: trimmedEmail })
        .select("_id name email")
        .lean();
    }

    const finalName = trimmedName || matchedUser?.name || trimmedEmail.split("@")[0];
    if (!trimmedEmail) {
      const nameExists = group.members.some(
        (m: any) => m.name.toLowerCase() === finalName.toLowerCase()
      );
      if (nameExists) {
        throw { status: 400, message: `'${finalName}' is already in this trip.` };
      }
    }

    group.members.push({
      name: finalName,
      email: trimmedEmail,
      userId: matchedUser ? matchedUser._id : null,
      isSelf: false,
    });
    await group.save();

    if (matchedUser && matchedUser._id.toString() !== userId) {
      createNotificationService({
        userId: matchedUser._id,
        title: `${group.emoji} Added to Trip: ${group.name}`,
        message: `${userName} added you to '${group.name}' so you can track and split expenses together.`,
        type: "TRIP_GROUP_ADDED",
        priority: "medium",
        link: "/dashboard/expenses",
        metadata: { groupId: group._id },
      }).catch(() => {});
    }

    return {
      success: true,
      message: matchedUser
        ? `Added '${finalName}' (Taskaro account linked & notified!)`
        : `Added '${finalName}' to the trip.`,
      group,
    };
  }

  if (data.action === "remove_member") {
    if (!data.memberId) {
      throw { status: 400, message: "memberId is required." };
    }
    const target = group.members.find(
      (m: any) => m._id.toString() === data.memberId
    );
    if (!target) {
      throw { status: 404, message: "Member not found." };
    }
    if (target.isSelf || target.userId?.toString() === group.ownerId.toString()) {
      throw { status: 400, message: "The trip creator cannot be removed." };
    }

    const expenses = await TripExpense.find({ groupId: group._id }).lean();
    const isInvolved = expenses.some(
      (e: any) =>
        e.paidByMemberId === data.memberId ||
        (e.splits || []).some((s: any) => s.memberId === data.memberId && s.amount > 0)
    );
    if (isInvolved) {
      throw {
        status: 400,
        message: `Cannot remove '${target.name}' because they are linked to existing expenses. Delete those expenses first.`,
      };
    }

    group.members = group.members.filter(
      (m: any) => m._id.toString() !== data.memberId
    );
    await group.save();
    return { success: true, message: `Removed '${target.name}' from the trip.`, group };
  }

  if (data.action === "toggle_simplify") {
    group.simplifyDebts =
      typeof data.simplifyDebts === "boolean"
        ? data.simplifyDebts
        : !group.simplifyDebts;
    await group.save();
    return {
      success: true,
      message: group.simplifyDebts
        ? "Debt Simplification enabled (minimum transfers)."
        : "Debt Simplification disabled (direct pairwise balances).",
      group,
    };
  }

  // Update info (creator only)
  if (group.ownerId.toString() !== userId) {
    throw { status: 403, message: "Only the trip creator can rename or edit trip settings." };
  }
  if (data.name && data.name.trim()) group.name = data.name.trim();
  if (typeof data.description === "string") group.description = data.description.trim();
  if (data.currency) group.currency = data.currency;
  if (data.emoji) group.emoji = data.emoji;
  await group.save();

  return { success: true, message: "Trip details updated.", group };
}

/**
 * DELETE TRIP GROUP & ALL ITS EXPENSES (CREATOR ONLY)
 */
export async function deleteTripGroupService(userId: string, groupId: string) {
  await connectToDatabase();

  if (!mongoose.Types.ObjectId.isValid(groupId)) {
    throw { status: 400, message: "Invalid group ID." };
  }

  const group = await TripGroup.findOne({
    _id: new mongoose.Types.ObjectId(groupId),
    ownerId: new mongoose.Types.ObjectId(userId),
  });

  if (!group) {
    throw { status: 403, message: "Only the trip creator can delete this trip." };
  }

  await TripExpense.deleteMany({ groupId: group._id });
  await TripGroup.deleteOne({ _id: group._id });

  return {
    success: true,
    message: `Trip '${group.name}' and all its expenses deleted.`,
  };
}

/**
 * HELPER TO COMPUTE SPLITS FOR EQUAL / EXACT / PERCENTAGE / SHARES / SETTLEMENT
 */
function buildComputedSplits(group: any, data: any, amount: number) {
  const validMemberIds = new Set<string>(
    (group.members || []).map((m: any) => String(m._id))
  );

  if (!validMemberIds.has(data.paidByMemberId)) {
    throw { status: 400, message: "Invalid payer selected." };
  }

  const isSettlement = data.splitType === "settlement";

  if (isSettlement) {
    if (!data.toMemberId || !validMemberIds.has(data.toMemberId)) {
      throw { status: 400, message: "Valid recipient member is required for settlement." };
    }
    if (data.toMemberId === data.paidByMemberId) {
      throw { status: 400, message: "Payer and recipient cannot be the same person." };
    }
    return [
      {
        memberId: data.toMemberId,
        amount,
        percentage: 100,
        shares: 1,
      },
    ];
  }

  if (data.splitType === "equal") {
    const participants = (
      data.participantIds && data.participantIds.length > 0
        ? data.participantIds
        : Array.from(validMemberIds)
    ).filter((id: string) => validMemberIds.has(id));

    if (participants.length === 0) {
      throw { status: 400, message: "Select at least 1 friend to split equally." };
    }

    const totalPaise = Math.round(amount * 100);
    const basePaise = Math.floor(totalPaise / participants.length);
    let remainder = totalPaise - basePaise * participants.length;
    const pct = round2(100 / participants.length);

    return participants.map((memberId: string) => {
      const extra = remainder > 0 ? 1 : 0;
      if (remainder > 0) remainder--;
      return {
        memberId,
        amount: (basePaise + extra) / 100,
        percentage: pct,
        shares: 1,
      };
    });
  }

  if (data.splitType === "exact") {
    const entries = (data.customSplits || []).filter(
      (s: any) => validMemberIds.has(s.memberId) && Number(s.amount) > 0
    );
    const sum = round2(entries.reduce((acc: number, s: any) => acc + Number(s.amount || 0), 0));
    if (Math.abs(sum - amount) > 0.05) {
      throw {
        status: 400,
        message: `Exact split sum (${group.currency}${sum}) must equal bill total (${group.currency}${amount}).`,
      };
    }
    return entries.map((s: any) => ({
      memberId: s.memberId,
      amount: round2(Number(s.amount)),
      percentage: round2((Number(s.amount) / amount) * 100),
      shares: 1,
    }));
  }

  if (data.splitType === "percentage") {
    const entries = (data.customSplits || []).filter(
      (s: any) => validMemberIds.has(s.memberId) && Number(s.percentage) > 0
    );
    const totalPct = round2(
      entries.reduce((acc: number, s: any) => acc + Number(s.percentage || 0), 0)
    );
    if (Math.abs(totalPct - 100) > 0.1) {
      throw {
        status: 400,
        message: `Percentages (${totalPct}%) must add up to 100%.`,
      };
    }

    const totalPaise = Math.round(amount * 100);
    let allocatedPaise = 0;
    return entries.map((s: any, idx: number) => {
      const pct = Number(s.percentage);
      const memberPaise =
        idx === entries.length - 1
          ? totalPaise - allocatedPaise
          : Math.round((totalPaise * pct) / 100);
      allocatedPaise += memberPaise;
      return {
        memberId: s.memberId,
        amount: memberPaise / 100,
        percentage: round2(pct),
        shares: 1,
      };
    });
  }

  if (data.splitType === "shares") {
    const entries = (data.customSplits || []).filter(
      (s: any) => validMemberIds.has(s.memberId) && Number(s.shares) > 0
    );
    const totalShares = entries.reduce((acc: number, s: any) => acc + Number(s.shares || 0), 0);
    if (totalShares <= 0) {
      throw { status: 400, message: "Enter at least 1 positive share for splitting." };
    }

    const totalPaise = Math.round(amount * 100);
    let allocatedPaise = 0;
    return entries.map((s: any, idx: number) => {
      const sh = Number(s.shares);
      const memberPaise =
        idx === entries.length - 1
          ? totalPaise - allocatedPaise
          : Math.round((totalPaise * sh) / totalShares);
      allocatedPaise += memberPaise;
      return {
        memberId: s.memberId,
        amount: memberPaise / 100,
        percentage: round2((sh / totalShares) * 100),
        shares: sh,
      };
    });
  }

  throw { status: 400, message: "Invalid split type." };
}

/**
 * ADD EXPENSE OR RECORD 1-CLICK SETTLEMENT (MULTI-USER ENABLED)
 */
export async function addTripExpenseService(
  userId: string,
  userName: string,
  userEmail: string,
  data: {
    groupId: string;
    title: string;
    amount: number;
    category?: "food" | "travel" | "stay" | "tickets" | "shopping" | "settlement" | "other";
    paidByMemberId: string;
    splitType: "equal" | "exact" | "percentage" | "shares" | "settlement";
    participantIds?: string[];
    customSplits?: { memberId: string; amount?: number; percentage?: number; shares?: number }[];
    toMemberId?: string;
    expenseDate?: string;
    note?: string;
  }
) {
  await connectToDatabase();

  const group = await findAuthorizedGroup(userId, userEmail, data.groupId, true);

  const amount = round2(Number(data.amount));
  if (!Number.isFinite(amount) || amount <= 0) {
    throw { status: 400, message: "Amount must be greater than 0." };
  }

  const computedSplits = buildComputedSplits(group, data, amount);
  const isSettlement = data.splitType === "settlement";

  const payerName =
    group.members.find((m: any) => m._id.toString() === data.paidByMemberId)?.name ||
    "Member";
  const receiverName = data.toMemberId
    ? group.members.find((m: any) => m._id.toString() === data.toMemberId)?.name ||
      "Member"
    : "";

  const expense = await TripExpense.create({
    groupId: group._id,
    ownerId: new mongoose.Types.ObjectId(userId),
    title: isSettlement
      ? `${payerName} paid ${receiverName}`
      : data.title?.trim() || "Trip Expense",
    amount,
    category: isSettlement ? "settlement" : data.category || "other",
    paidByMemberId: data.paidByMemberId,
    splitType: data.splitType,
    splits: computedSplits,
    isSettlement,
    expenseDate: data.expenseDate ? new Date(data.expenseDate) : new Date(),
    note: data.note?.trim() || "",
    addedByName: userName || "Member",
  });

  // Notify registered group members involved
  const involvedIds = new Set<string>([
    data.paidByMemberId,
    ...computedSplits.map((s: any) => s.memberId),
  ]);
  for (const m of group.members || []) {
    if (
      m.userId &&
      m.userId.toString() !== userId &&
      involvedIds.has(m._id.toString())
    ) {
      createNotificationService({
        userId: m.userId.toString(),
        title: isSettlement
          ? `🤝 Settlement Recorded in ${group.name}`
          : `💸 New Expense in ${group.name}`,
        message: isSettlement
          ? `${payerName} paid ${group.currency}${amount} to ${receiverName}.`
          : `${userName} added '${expense.title}' (${group.currency}${amount}) • Paid by ${payerName}.`,
        type: isSettlement ? "TRIP_SETTLEMENT" : "TRIP_EXPENSE_ADDED",
        priority: "medium",
        link: "/dashboard/expenses",
        metadata: { groupId: group._id, expenseId: expense._id },
      }).catch(() => {});
    }
  }

  return {
    success: true,
    message: isSettlement
      ? `Settlement recorded: ${payerName} paid ${group.currency}${amount} to ${receiverName}!`
      : `Expense '${expense.title}' (${group.currency}${amount}) added!`,
    expense,
  };
}

/**
 * EDIT EXISTING EXPENSE
 */
export async function updateTripExpenseService(
  userId: string,
  userEmail: string,
  expenseId: string,
  data: any
) {
  await connectToDatabase();

  if (!mongoose.Types.ObjectId.isValid(expenseId)) {
    throw { status: 400, message: "Invalid expense ID." };
  }

  const expense = await TripExpense.findById(expenseId);
  if (!expense) {
    throw { status: 404, message: "Expense not found." };
  }
  if (expense.isSettlement) {
    throw { status: 400, message: "Settlements cannot be edited. Delete and re-record instead." };
  }

  const group = await findAuthorizedGroup(
    userId,
    userEmail,
    expense.groupId.toString(),
    true
  );

  const amount = round2(Number(data.amount));
  if (!Number.isFinite(amount) || amount <= 0) {
    throw { status: 400, message: "Amount must be greater than 0." };
  }

  const computedSplits = buildComputedSplits(group, data, amount);

  expense.title = data.title?.trim() || expense.title;
  expense.amount = amount;
  expense.category = data.category || expense.category;
  expense.paidByMemberId = data.paidByMemberId || expense.paidByMemberId;
  expense.splitType = data.splitType;
  expense.splits = computedSplits;
  expense.expenseDate = data.expenseDate ? new Date(data.expenseDate) : expense.expenseDate;
  expense.note = typeof data.note === "string" ? data.note.trim() : expense.note;

  await expense.save();

  return {
    success: true,
    message: `Updated '${expense.title}' (${group.currency}${amount}).`,
    expense,
  };
}

/**
 * DELETE EXPENSE OR SETTLEMENT (ANY AUTHORIZED GROUP MEMBER CAN DELETE)
 */
export async function deleteTripExpenseService(
  userId: string,
  userEmail: string,
  expenseId: string
) {
  await connectToDatabase();

  if (!mongoose.Types.ObjectId.isValid(expenseId)) {
    throw { status: 400, message: "Invalid expense ID." };
  }

  const expense = await TripExpense.findById(expenseId);
  if (!expense) {
    throw { status: 404, message: "Expense not found." };
  }

  await findAuthorizedGroup(userId, userEmail, expense.groupId.toString(), true);
  await TripExpense.deleteOne({ _id: expense._id });

  return {
    success: true,
    message: expense.isSettlement ? "Settlement removed." : "Expense deleted.",
  };
}
