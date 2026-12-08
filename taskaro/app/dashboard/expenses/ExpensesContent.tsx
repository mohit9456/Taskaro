"use client";

import React, { useEffect, useState, useMemo } from "react";
import {
  Wallet,
  Plus,
  Users,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  RefreshCw,
  Copy,
  Check,
  Receipt,
  Sparkles,
  UserPlus,
  Handshake,
  Utensils,
  Car,
  BedDouble,
  Ticket,
  ShoppingBag,
  Tag,
  X,
  Search,
  Pencil,
  PieChart,
  TrendingUp,
  TrendingDown,
  Link2,
} from "lucide-react";

interface TripMember {
  _id: string;
  name: string;
  email?: string;
  userId?: string | null;
  isSelf: boolean;
}

interface TripGroupSummary {
  _id: string;
  name: string;
  description?: string;
  category: string;
  emoji: string;
  currency: string;
  simplifyDebts?: boolean;
  isOwner?: boolean;
  members: TripMember[];
  expenseCount: number;
  totalSpend: number;
  myNetBalance: number;
  pendingSettlements: number;
}

interface MemberBalance {
  memberId: string;
  name: string;
  email?: string;
  isLinkedUser: boolean;
  isCurrentUser: boolean;
  totalPaid: number;
  totalShare: number;
  netBalance: number;
}

interface SimplifiedSettlement {
  fromMemberId: string;
  fromName: string;
  toMemberId: string;
  toName: string;
  amount: number;
}

interface TripExpenseItem {
  _id: string;
  title: string;
  amount: number;
  category: string;
  paidByMemberId: string;
  splitType: "equal" | "exact" | "percentage" | "shares" | "settlement";
  splits: { memberId: string; amount: number; percentage: number; shares?: number }[];
  isSettlement: boolean;
  expenseDate: string;
  note?: string;
  addedByName?: string;
}

const EMOJI_PRESETS = [
  { emoji: "✈️", label: "Trip", category: "trip" },
  { emoji: "🚗", label: "Roadtrip", category: "trip" },
  { emoji: "🏠", label: "Flat / Room", category: "home" },
  { emoji: "🍕", label: "Food", category: "food" },
  { emoji: "🎉", label: "Party", category: "event" },
];

const EXPENSE_CATEGORIES = [
  { key: "food", label: "Food & Drinks", icon: Utensils, color: "bg-amber-500" },
  { key: "travel", label: "Travel & Fuel", icon: Car, color: "bg-blue-500" },
  { key: "stay", label: "Hotel & Stay", icon: BedDouble, color: "bg-indigo-500" },
  { key: "tickets", label: "Tickets & Entry", icon: Ticket, color: "bg-purple-500" },
  { key: "shopping", label: "Shopping", icon: ShoppingBag, color: "bg-pink-500" },
  { key: "other", label: "Other", icon: Tag, color: "bg-slate-500" },
];

export default function ExpensesContent() {
  const [loading, setLoading] = useState(true);
  const [detailsLoading, setDetailsLoading] = useState(false);

  const [groups, setGroups] = useState<TripGroupSummary[]>([]);
  const [overallSummary, setOverallSummary] = useState({
    totalOwedToMe: 0,
    totalIOwe: 0,
    netOverall: 0,
  });
  const [selectedGroupId, setSelectedGroupId] = useState<string>("");

  const [activeGroup, setActiveGroup] = useState<any>(null);
  const [expenses, setExpenses] = useState<TripExpenseItem[]>([]);
  const [balances, setBalances] = useState<MemberBalance[]>([]);
  const [settlements, setSettlements] = useState<SimplifiedSettlement[]>([]);
  const [categoryTotals, setCategoryTotals] = useState<Record<string, number>>({});
  const [totalGroupSpend, setTotalGroupSpend] = useState(0);

  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);
  const [copiedSummary, setCopiedSummary] = useState(false);

  // Filters
  const [expenseFilter, setExpenseFilter] = useState<"all" | "expenses" | "settlements">("all");
  const [searchTerm, setSearchTerm] = useState("");

  // Inline Add Friend state
  const [newFriendName, setNewFriendName] = useState("");
  const [newFriendEmail, setNewFriendEmail] = useState("");
  const [addingFriend, setAddingFriend] = useState(false);

  // Create Trip Modal
  const [showCreateGroupModal, setShowCreateGroupModal] = useState(false);
  const [groupForm, setGroupForm] = useState({
    name: "",
    description: "",
    emoji: "✈️",
    category: "trip",
    currency: "₹",
  });
  const [friendInputs, setFriendInputs] = useState<{ name: string; email: string }[]>([
    { name: "", email: "" },
    { name: "", email: "" },
  ]);
  const [creatingGroup, setCreatingGroup] = useState(false);

  // Add / Edit Expense Modal
  const [showExpenseModal, setShowExpenseModal] = useState(false);
  const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null);
  const [expenseForm, setExpenseForm] = useState({
    title: "",
    amount: "",
    category: "food",
    paidByMemberId: "",
    splitType: "equal" as "equal" | "exact" | "percentage" | "shares",
    expenseDate: new Date().toISOString().split("T")[0],
    note: "",
  });
  const [selectedParticipants, setSelectedParticipants] = useState<string[]>([]);
  const [customSplitValues, setCustomSplitValues] = useState<Record<string, string>>({});
  const [savingExpense, setSavingExpense] = useState(false);

  // Custom Settlement Modal
  const [showCustomSettleModal, setShowCustomSettleModal] = useState(false);
  const [customSettleForm, setCustomSettleForm] = useState({
    fromMemberId: "",
    toMemberId: "",
    amount: "",
    note: "",
  });
  const [recordingSettle, setRecordingSettle] = useState(false);

  // Unified Confirmation Modal
  const [confirmModal, setConfirmModal] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    variant: "danger" | "primary";
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const fetchGroups = async (preferredGroupId?: string) => {
    try {
      setLoading(true);
      const res = await fetch("/api/secure/expenses/groups");
      const data = await res.json();
      if (res.ok) {
        const list: TripGroupSummary[] = data.groups || [];
        setGroups(list);
        if (data.overallSummary) setOverallSummary(data.overallSummary);
        const targetId =
          preferredGroupId && list.some((g) => g._id === preferredGroupId)
            ? preferredGroupId
            : selectedGroupId && list.some((g) => g._id === selectedGroupId)
              ? selectedGroupId
              : list[0]?._id || "";
        setSelectedGroupId(targetId);
        if (targetId) {
          await fetchGroupDetails(targetId);
        } else {
          setActiveGroup(null);
          setExpenses([]);
          setBalances([]);
          setSettlements([]);
          setCategoryTotals({});
          setTotalGroupSpend(0);
        }
      } else {
        setFeedback({ type: "error", message: data.error || "Failed to load trips." });
      }
    } catch {
      setFeedback({ type: "error", message: "Network error loading trip groups." });
    } finally {
      setLoading(false);
    }
  };

  const fetchGroupDetails = async (groupId: string) => {
    try {
      setDetailsLoading(true);
      const res = await fetch(`/api/secure/expenses/groups/${groupId}`);
      const data = await res.json();
      if (res.ok) {
        setActiveGroup(data.group);
        setExpenses(data.expenses || []);
        setBalances(data.balances || []);
        setSettlements(data.settlements || []);
        setCategoryTotals(data.categoryTotals || {});
        setTotalGroupSpend(data.totalGroupSpend || 0);
      } else {
        setFeedback({ type: "error", message: data.error || "Failed to load trip ledger." });
      }
    } catch {
      setFeedback({ type: "error", message: "Network error loading trip details." });
    } finally {
      setDetailsLoading(false);
    }
  };

  useEffect(() => {
    fetchGroups();
  }, []);

  const memberNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const b of balances) {
      map[b.memberId] = b.isCurrentUser ? `${b.name} (You)` : b.name;
    }
    if (Object.keys(map).length === 0 && activeGroup?.members) {
      for (const m of activeGroup.members) {
        map[m._id] = m.name;
      }
    }
    return map;
  }, [balances, activeGroup]);

  const filteredExpenses = useMemo(() => {
    return expenses.filter((e) => {
      if (expenseFilter === "expenses" && e.isSettlement) return false;
      if (expenseFilter === "settlements" && !e.isSettlement) return false;
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const payer = (memberNameMap[e.paidByMemberId] || "").toLowerCase();
        return (
          e.title.toLowerCase().includes(q) ||
          payer.includes(q) ||
          (e.note || "").toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [expenses, expenseFilter, searchTerm, memberNameMap]);

  // Open Add Expense Modal
  const openAddExpenseModal = () => {
    if (!activeGroup?.members?.length) return;
    const currentBal = balances.find((b) => b.isCurrentUser);
    const defaultPayer = currentBal?.memberId || activeGroup.members[0]._id;
    const allIds = activeGroup.members.map((m: TripMember) => m._id);

    const initCustom: Record<string, string> = {};
    allIds.forEach((id: string) => {
      initCustom[id] = "";
    });

    setEditingExpenseId(null);
    setExpenseForm({
      title: "",
      amount: "",
      category: "food",
      paidByMemberId: defaultPayer,
      splitType: "equal",
      expenseDate: new Date().toISOString().split("T")[0],
      note: "",
    });
    setSelectedParticipants(allIds);
    setCustomSplitValues(initCustom);
    setShowExpenseModal(true);
  };

  // Open Edit Expense Modal
  const openEditExpenseModal = (exp: TripExpenseItem) => {
    if (!activeGroup?.members?.length || exp.isSettlement) return;
    const allIds = activeGroup.members.map((m: TripMember) => m._id);
    const initCustom: Record<string, string> = {};
    allIds.forEach((id: string) => {
      initCustom[id] = "0";
    });

    const participants: string[] = [];
    for (const sp of exp.splits || []) {
      participants.push(sp.memberId);
      if (exp.splitType === "exact") {
        initCustom[sp.memberId] = String(sp.amount);
      } else if (exp.splitType === "percentage") {
        initCustom[sp.memberId] = String(sp.percentage);
      } else if (exp.splitType === "shares") {
        initCustom[sp.memberId] = String(sp.shares ?? 1);
      }
    }

    setEditingExpenseId(exp._id);
    setExpenseForm({
      title: exp.title,
      amount: String(exp.amount),
      category: exp.category || "other",
      paidByMemberId: exp.paidByMemberId,
      splitType: (exp.splitType === "settlement" ? "equal" : exp.splitType) as any,
      expenseDate: exp.expenseDate
        ? new Date(exp.expenseDate).toISOString().split("T")[0]
        : new Date().toISOString().split("T")[0],
      note: exp.note || "",
    });
    setSelectedParticipants(participants.length > 0 ? participants : allIds);
    setCustomSplitValues(initCustom);
    setShowExpenseModal(true);
  };

  // Fill Helper when switching Split Types
  const handleSwitchSplitType = (newType: "equal" | "exact" | "percentage" | "shares") => {
    setExpenseForm((p) => ({ ...p, splitType: newType }));
    if (!activeGroup?.members?.length) return;
    const count = activeGroup.members.length;
    const amt = Number(expenseForm.amount) || 0;
    const updated: Record<string, string> = {};

    if (newType === "shares") {
      activeGroup.members.forEach((m: TripMember) => {
        updated[m._id] = "1";
      });
      setCustomSplitValues(updated);
    } else if (newType === "percentage") {
      const base = Math.floor((10000 / count)) / 100;
      activeGroup.members.forEach((m: TripMember, idx: number) => {
        if (idx === count - 1) {
          updated[m._id] = (100 - base * (count - 1)).toFixed(2);
        } else {
          updated[m._id] = String(base);
        }
      });
      setCustomSplitValues(updated);
    } else if (newType === "exact" && amt > 0) {
      const base = Math.floor((amt * 100) / count) / 100;
      activeGroup.members.forEach((m: TripMember, idx: number) => {
        if (idx === count - 1) {
          updated[m._id] = (amt - base * (count - 1)).toFixed(2);
        } else {
          updated[m._id] = String(base);
        }
      });
      setCustomSplitValues(updated);
    }
  };

  // Create Trip Handler
  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupForm.name.trim()) {
      setFeedback({ type: "error", message: "Please enter a trip or group name." });
      return;
    }

    const friends = friendInputs
      .filter((f) => f.name.trim() || f.email.trim())
      .map((f) => ({ name: f.name.trim(), email: f.email.trim() }));

    if (friends.length === 0) {
      setFeedback({ type: "error", message: "Add at least 1 friend to split expenses with." });
      return;
    }

    try {
      setCreatingGroup(true);
      const res = await fetch("/api/secure/expenses/groups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...groupForm,
          friends,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setShowCreateGroupModal(false);
        setGroupForm({
          name: "",
          description: "",
          emoji: "✈️",
          category: "trip",
          currency: "₹",
        });
        setFriendInputs([
          { name: "", email: "" },
          { name: "", email: "" },
        ]);
        setFeedback({ type: "success", message: data.message });
        await fetchGroups(data.group?._id);
      } else {
        setFeedback({ type: "error", message: data.error || "Could not create trip." });
      }
    } catch {
      setFeedback({ type: "error", message: "Network error creating trip." });
    } finally {
      setCreatingGroup(false);
    }
  };

  // Add / Edit Expense Handler
  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroup) return;

    const amt = Number(expenseForm.amount);
    if (!expenseForm.title.trim()) {
      setFeedback({ type: "error", message: "Please enter an expense description." });
      return;
    }
    if (!Number.isFinite(amt) || amt <= 0) {
      setFeedback({ type: "error", message: "Please enter a valid positive amount." });
      return;
    }

    const payload: any = {
      groupId: activeGroup._id,
      title: expenseForm.title.trim(),
      amount: amt,
      category: expenseForm.category,
      paidByMemberId: expenseForm.paidByMemberId,
      splitType: expenseForm.splitType,
      expenseDate: expenseForm.expenseDate,
      note: expenseForm.note.trim(),
    };

    if (editingExpenseId) {
      payload.expenseId = editingExpenseId;
    }

    if (expenseForm.splitType === "equal") {
      if (selectedParticipants.length === 0) {
        setFeedback({ type: "error", message: "Select at least 1 person for equal split." });
        return;
      }
      payload.participantIds = selectedParticipants;
    } else if (expenseForm.splitType === "exact") {
      payload.customSplits = activeGroup.members.map((m: TripMember) => ({
        memberId: m._id,
        amount: Number(customSplitValues[m._id] || 0),
      }));
    } else if (expenseForm.splitType === "percentage") {
      payload.customSplits = activeGroup.members.map((m: TripMember) => ({
        memberId: m._id,
        percentage: Number(customSplitValues[m._id] || 0),
      }));
    } else if (expenseForm.splitType === "shares") {
      payload.customSplits = activeGroup.members.map((m: TripMember) => ({
        memberId: m._id,
        shares: Number(customSplitValues[m._id] || 0),
      }));
    }

    try {
      setSavingExpense(true);
      const res = await fetch("/api/secure/expenses/items", {
        method: editingExpenseId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.ok) {
        setShowExpenseModal(false);
        setEditingExpenseId(null);
        setFeedback({ type: "success", message: data.message });
        await fetchGroups(activeGroup._id);
      } else {
        setFeedback({ type: "error", message: data.error || "Failed to save expense." });
      }
    } catch {
      setFeedback({ type: "error", message: "Network error saving expense." });
    } finally {
      setSavingExpense(false);
    }
  };

  // Custom Settlement Modal Handler
  const openCustomSettleModal = (prefill?: SimplifiedSettlement) => {
    if (!activeGroup?.members?.length || activeGroup.members.length < 2) return;
    if (prefill) {
      setCustomSettleForm({
        fromMemberId: prefill.fromMemberId,
        toMemberId: prefill.toMemberId,
        amount: String(prefill.amount),
        note: "",
      });
    } else if (settlements.length > 0) {
      setCustomSettleForm({
        fromMemberId: settlements[0].fromMemberId,
        toMemberId: settlements[0].toMemberId,
        amount: String(settlements[0].amount),
        note: "",
      });
    } else {
      const currentBal = balances.find((b) => b.isCurrentUser);
      const fromId = currentBal?.memberId || activeGroup.members[0]._id;
      const other = activeGroup.members.find((m: TripMember) => m._id !== fromId);
      setCustomSettleForm({
        fromMemberId: fromId,
        toMemberId: other?._id || "",
        amount: "",
        note: "",
      });
    }
    setShowCustomSettleModal(true);
  };

  const handleRecordCustomSettlement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroup) return;
    const amt = Number(customSettleForm.amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setFeedback({ type: "error", message: "Enter a valid positive settlement amount." });
      return;
    }
    if (customSettleForm.fromMemberId === customSettleForm.toMemberId) {
      setFeedback({ type: "error", message: "Payer and recipient must be different." });
      return;
    }

    try {
      setRecordingSettle(true);
      const res = await fetch("/api/secure/expenses/items", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          groupId: activeGroup._id,
          title: "Settlement Payment",
          amount: amt,
          category: "settlement",
          paidByMemberId: customSettleForm.fromMemberId,
          toMemberId: customSettleForm.toMemberId,
          splitType: "settlement",
          note: customSettleForm.note.trim(),
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setShowCustomSettleModal(false);
        setFeedback({ type: "success", message: data.message });
        await fetchGroups(activeGroup._id);
      } else {
        setFeedback({ type: "error", message: data.error || "Failed to record payment." });
      }
    } catch {
      setFeedback({ type: "error", message: "Network error recording payment." });
    } finally {
      setRecordingSettle(false);
    }
  };

  // Add Friend to Active Trip
  const handleAddFriendToTrip = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroup || (!newFriendName.trim() && !newFriendEmail.trim())) return;
    try {
      setAddingFriend(true);
      const res = await fetch(`/api/secure/expenses/groups/${activeGroup._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "add_member",
          memberName: newFriendName.trim(),
          memberEmail: newFriendEmail.trim(),
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setNewFriendName("");
        setNewFriendEmail("");
        setFeedback({ type: "success", message: data.message });
        await fetchGroups(activeGroup._id);
      } else {
        setFeedback({ type: "error", message: data.error || "Could not add friend." });
      }
    } catch {
      setFeedback({ type: "error", message: "Failed to add friend." });
    } finally {
      setAddingFriend(false);
    }
  };

  // Toggle Simplify Debts
  const handleToggleSimplifyDebts = async () => {
    if (!activeGroup) return;
    try {
      const res = await fetch(`/api/secure/expenses/groups/${activeGroup._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "toggle_simplify",
          simplifyDebts: activeGroup.simplifyDebts === false,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setFeedback({ type: "success", message: data.message });
        await fetchGroupDetails(activeGroup._id);
      }
    } catch {}
  };

  // Confirm 1-Click Settle Up
  const promptSettleUp = (s: SimplifiedSettlement) => {
    if (!activeGroup) return;
    const cur = activeGroup.currency || "₹";
    setConfirmModal({
      title: "Record Settlement Payment?",
      message: `Confirm that ${s.fromName} paid ${cur}${s.amount.toLocaleString()} to ${s.toName}. This will clear their balance in '${activeGroup.name}'.`,
      confirmLabel: `Mark ${cur}${s.amount} Paid`,
      variant: "primary",
      onConfirm: async () => {
        const res = await fetch("/api/secure/expenses/items", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            groupId: activeGroup._id,
            title: `Settlement: ${s.fromName} → ${s.toName}`,
            amount: s.amount,
            category: "settlement",
            paidByMemberId: s.fromMemberId,
            toMemberId: s.toMemberId,
            splitType: "settlement",
          }),
        });
        const data = await res.json();
        if (res.ok) {
          setFeedback({ type: "success", message: data.message });
          await fetchGroups(activeGroup._id);
        } else {
          setFeedback({ type: "error", message: data.error || "Failed to record settlement." });
        }
      },
    });
  };

  const promptRemoveMember = (member: TripMember) => {
    if (!activeGroup) return;
    setConfirmModal({
      title: `Remove ${member.name}?`,
      message: `Remove '${member.name}' from '${activeGroup.name}'? Only friends with no linked expenses can be removed.`,
      confirmLabel: "Remove Friend",
      variant: "danger",
      onConfirm: async () => {
        const res = await fetch(`/api/secure/expenses/groups/${activeGroup._id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "remove_member",
            memberId: member._id,
          }),
        });
        const data = await res.json();
        if (res.ok) {
          setFeedback({ type: "success", message: data.message });
          await fetchGroups(activeGroup._id);
        } else {
          setFeedback({ type: "error", message: data.error || "Failed to remove friend." });
        }
      },
    });
  };

  const promptDeleteExpense = (exp: TripExpenseItem) => {
    if (!activeGroup) return;
    setConfirmModal({
      title: exp.isSettlement ? "Delete Settlement?" : "Delete Expense?",
      message: `Are you sure you want to delete '${exp.title}' (${activeGroup.currency}${exp.amount})? Balances will automatically recalculate.`,
      confirmLabel: "Delete",
      variant: "danger",
      onConfirm: async () => {
        const res = await fetch(`/api/secure/expenses/items?expenseId=${exp._id}`, {
          method: "DELETE",
        });
        const data = await res.json();
        if (res.ok) {
          setFeedback({ type: "success", message: data.message });
          await fetchGroups(activeGroup._id);
        } else {
          setFeedback({ type: "error", message: data.error || "Failed to delete." });
        }
      },
    });
  };

  const promptDeleteTrip = () => {
    if (!activeGroup) return;
    setConfirmModal({
      title: `Delete '${activeGroup.name}'?`,
      message:
        "This will permanently delete this trip and all its expenses & settlements. This action cannot be undone.",
      confirmLabel: "Delete Trip Permanently",
      variant: "danger",
      onConfirm: async () => {
        const res = await fetch(`/api/secure/expenses/groups/${activeGroup._id}`, {
          method: "DELETE",
        });
        const data = await res.json();
        if (res.ok) {
          setFeedback({ type: "success", message: data.message });
          await fetchGroups();
        } else {
          setFeedback({ type: "error", message: data.error || "Failed to delete trip." });
        }
      },
    });
  };

  const handleCopySummary = async () => {
    if (!activeGroup) return;
    const cur = activeGroup.currency || "₹";
    let text = `${activeGroup.emoji} *${activeGroup.name} — Trip Hisaab Summary*\n`;
    text += `💰 Total Group Spend: ${cur}${totalGroupSpend.toLocaleString()}\n`;
    text += `👥 Members (${activeGroup.members.length}): ${activeGroup.members
      .map((m: TripMember) => m.name)
      .join(", ")}\n\n`;

    if (settlements.length === 0) {
      text += `✅ *All Settled Up! Koi hisaab baaki nahi hai.*`;
    } else {
      text += `🤝 *Final Settlements (Kaun Kisko Dega):*\n`;
      settlements.forEach((s, idx) => {
        text += `${idx + 1}. ${s.fromName} ➡️ ${s.toName}: *${cur}${s.amount.toLocaleString()}*\n`;
      });
    }

    try {
      await navigator.clipboard.writeText(text);
      setCopiedSummary(true);
      setFeedback({
        type: "success",
        message: "WhatsApp Hisaab Summary copied! Paste it in your friends group.",
      });
      setTimeout(() => setCopiedSummary(false), 2500);
    } catch {
      setFeedback({ type: "error", message: "Could not access clipboard." });
    }
  };

  const currency = activeGroup?.currency || "₹";
  const perPersonAvg =
    activeGroup?.members?.length > 0
      ? Math.round((totalGroupSpend / activeGroup.members.length) * 100) / 100
      : 0;

  const liveCustomSum = useMemo(() => {
    return Object.values(customSplitValues).reduce(
      (acc, val) => acc + (Number(val) || 0),
      0
    );
  }, [customSplitValues]);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-3">
        <RefreshCw className="w-8 h-8 text-(--color-primary) animate-spin" />
        <p className="text-sm font-medium text-(--color-desc)">
          Syncing your shared trips & settlements...
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto py-2 pb-12">
      {/* INLINE FEEDBACK BANNER */}
      {feedback && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-semibold flex items-center justify-between gap-2 ${
            feedback.type === "success"
              ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400"
              : "bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-400"
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs hover:underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* HEADER */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-2xl font-black text-(--color-text) flex items-center gap-2">
              <Wallet className="w-6 h-6 text-emerald-500" />
              <span>Trip Split & Hisaab</span>
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-500/20 text-emerald-500 border border-emerald-500/30">
              100% FREE
            </span>
          </div>
          <p className="text-xs text-(--color-desc) mt-0.5">
            Add friends by email so groups sync automatically to their Taskaro account when they log in.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCreateGroupModal(true)}
          className="px-4 py-2.5 rounded-2xl bg-(--color-primary) hover:opacity-90 text-white text-xs font-bold flex items-center gap-1.5 shadow-md cursor-pointer transition-transform active:scale-95"
        >
          <Plus className="w-4 h-4" />
          <span>New Trip / Group</span>
        </button>
      </div>

      {/* OVERALL SPLITWISE CROSS-GROUP SUMMARY BAR */}
      {groups.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-between">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                Overall You Get Back
              </p>
              <p className="text-xl font-black text-emerald-600 dark:text-emerald-400 mt-0.5">
                +₹{overallSummary.totalOwedToMe.toLocaleString()}
              </p>
            </div>
            <TrendingUp className="w-6 h-6 text-emerald-500 opacity-70" />
          </div>

          <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/25 flex items-center justify-between">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400">
                Overall You Owe
              </p>
              <p className="text-xl font-black text-rose-600 dark:text-rose-400 mt-0.5">
                -₹{overallSummary.totalIOwe.toLocaleString()}
              </p>
            </div>
            <TrendingDown className="w-6 h-6 text-rose-500 opacity-70" />
          </div>

          <div className="p-4 rounded-2xl bg-(--card-bg) border border-(--color-border) flex items-center justify-between">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-(--color-desc)">
                Net Across All Trips
              </p>
              <p
                className={`text-xl font-black mt-0.5 ${
                  overallSummary.netOverall > 0
                    ? "text-emerald-500"
                    : overallSummary.netOverall < 0
                      ? "text-rose-500"
                      : "text-(--color-text)"
                }`}
              >
                {overallSummary.netOverall >= 0 ? "+" : "-"}₹
                {Math.abs(overallSummary.netOverall).toLocaleString()}
              </p>
            </div>
            <Handshake className="w-6 h-6 text-indigo-500 opacity-70" />
          </div>
        </div>
      )}

      {/* EMPTY STATE */}
      {groups.length === 0 ? (
        <div className="rounded-3xl bg-(--card-bg) border border-(--color-border) p-10 text-center space-y-4 max-w-2xl mx-auto">
          <div className="w-16 h-16 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-500 flex items-center justify-center mx-auto text-3xl">
            ✈️
          </div>
          <h2 className="text-xl font-black text-(--color-text)">
            Start Your First Trip or Friends Group
          </h2>
          <p className="text-xs text-(--color-desc) max-w-md mx-auto leading-relaxed">
            Going to Goa, Manali, or splitting flat rent & dinners? Add your friends&apos; names and emails — when they log into Taskaro, this trip automatically appears on their dashboard too!
          </p>
          <button
            type="button"
            onClick={() => setShowCreateGroupModal(true)}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-md cursor-pointer transition-all"
          >
            <Sparkles className="w-4 h-4" />
            <span>Create Trip Group (Free)</span>
          </button>
        </div>
      ) : (
        <>
          {/* TRIP GROUP SELECTOR CARDS */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {groups.map((g) => {
              const isSelected = g._id === selectedGroupId;
              return (
                <button
                  key={g._id}
                  type="button"
                  onClick={() => {
                    setSelectedGroupId(g._id);
                    fetchGroupDetails(g._id);
                  }}
                  className={`text-left p-4 rounded-2xl border transition-all cursor-pointer space-y-2 ${
                    isSelected
                      ? "bg-(--card-bg) border-emerald-500 ring-2 ring-emerald-500/20 shadow-md"
                      : "bg-(--card-bg) border-(--color-border) hover:bg-(--hover-card-bg)/60"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="text-2xl shrink-0">{g.emoji || "✈️"}</span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="text-sm font-bold text-(--color-text) truncate">
                            {g.name}
                          </p>
                          {!g.isOwner && (
                            <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-indigo-500/15 text-indigo-500 shrink-0">
                              Shared
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-(--color-desc)">
                          {g.members.length} friends • {g.expenseCount} expenses
                        </p>
                      </div>
                    </div>

                    <span className="text-xs font-black text-(--color-text) shrink-0">
                      {g.currency}
                      {g.totalSpend.toLocaleString()}
                    </span>
                  </div>

                  <div className="pt-1 flex items-center justify-between text-[11px] font-bold">
                    {Math.abs(g.myNetBalance) < 0.05 ? (
                      <span className="text-emerald-500 flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Settled up
                      </span>
                    ) : g.myNetBalance > 0 ? (
                      <span className="text-emerald-500">
                        You get back +{g.currency}
                        {g.myNetBalance.toLocaleString()}
                      </span>
                    ) : (
                      <span className="text-rose-500">
                        You owe {g.currency}
                        {Math.abs(g.myNetBalance).toLocaleString()}
                      </span>
                    )}

                    {g.pendingSettlements > 0 && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-500">
                        {g.pendingSettlements} pending
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* ACTIVE TRIP WORKSPACE */}
          {activeGroup && (
            <div className="space-y-5">
              {/* TRIP ACTION HEADER + KPI STRIP */}
              <div className="rounded-3xl bg-(--card-bg) border border-(--color-border) p-5 shadow-xs space-y-4">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-2xl shrink-0">
                      {activeGroup.emoji || "✈️"}
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h2 className="text-lg font-black text-(--color-text)">
                          {activeGroup.name}
                        </h2>
                        {!activeGroup.isOwner && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-500">
                            Shared With You
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-(--color-desc)">
                        {activeGroup.description || `${activeGroup.members.length} members splitting in ${currency}`}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={openAddExpenseModal}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer transition-all"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Add Expense</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => openCustomSettleModal()}
                      className="px-3.5 py-2 rounded-xl bg-(--hover-card-bg) hover:bg-(--color-border) border border-(--color-border) text-xs font-bold text-(--color-text) flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Handshake className="w-3.5 h-3.5 text-emerald-500" />
                      <span>Settle Payment</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleCopySummary}
                      className="px-3.5 py-2 rounded-xl bg-(--hover-card-bg) hover:bg-(--color-border) border border-(--color-border) text-xs font-bold text-(--color-text) flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      {copiedSummary ? (
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-indigo-500" />
                      )}
                      <span>{copiedSummary ? "Copied!" : "WhatsApp Summary"}</span>
                    </button>

                    {activeGroup.isOwner && (
                      <button
                        type="button"
                        onClick={promptDeleteTrip}
                        className="p-2 rounded-xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500 text-rose-500 hover:text-white transition-colors cursor-pointer"
                        title="Delete Trip"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* KPI CARDS */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                  <div className="p-3.5 rounded-2xl bg-(--hover-card-bg)/60 border border-(--color-border)">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-(--color-desc)">
                      Total Trip Spend
                    </p>
                    <p className="text-lg font-black text-(--color-text) mt-0.5">
                      {currency}
                      {totalGroupSpend.toLocaleString()}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-(--hover-card-bg)/60 border border-(--color-border)">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-indigo-500">
                      Avg Per Person
                    </p>
                    <p className="text-lg font-black text-(--color-text) mt-0.5">
                      {currency}
                      {perPersonAvg.toLocaleString()}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-(--hover-card-bg)/60 border border-(--color-border)">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-500">
                      Friends Count
                    </p>
                    <p className="text-lg font-black text-(--color-text) mt-0.5">
                      {activeGroup.members.length} People
                    </p>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-(--hover-card-bg)/60 border border-(--color-border)">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-amber-500">
                      Pending Transfers
                    </p>
                    <p className="text-lg font-black text-(--color-text) mt-0.5">
                      {settlements.length === 0 ? "✅ All Clear" : `${settlements.length} Payments`}
                    </p>
                  </div>
                </div>
              </div>

              {detailsLoading ? (
                <div className="py-10 flex justify-center">
                  <RefreshCw className="w-6 h-6 animate-spin text-(--color-primary)" />
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                  {/* LEFT COLUMN: SETTLEMENTS, BALANCES, SPEND ANALYTICS */}
                  <div className="lg:col-span-5 space-y-5">
                    {/* WHO PAYS WHOM + SIMPLIFY DEBTS TOGGLE */}
                    <div className="rounded-3xl bg-(--card-bg) border border-(--color-border) p-5 shadow-xs space-y-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-bold text-(--color-text) flex items-center gap-2">
                          <Handshake className="w-4 h-4 text-emerald-500" />
                          <span>Who Pays Whom</span>
                        </h3>

                        <button
                          type="button"
                          onClick={handleToggleSimplifyDebts}
                          className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border cursor-pointer transition-colors ${
                            activeGroup.simplifyDebts !== false
                              ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-600 dark:text-emerald-400"
                              : "bg-(--hover-card-bg) border-(--color-border) text-(--color-desc)"
                          }`}
                          title="Minimize total number of payments between friends"
                        >
                          {activeGroup.simplifyDebts !== false
                            ? "⚡ Simplified: ON"
                            : "Simplified: OFF"}
                        </button>
                      </div>

                      {settlements.length === 0 ? (
                        <div className="p-5 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-center space-y-1">
                          <CheckCircle2 className="w-6 h-6 text-emerald-500 mx-auto" />
                          <p className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                            Hisaab Clear! Everyone is settled up.
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-2.5">
                          {settlements.map((s, idx) => (
                            <div
                              key={idx}
                              className="p-3.5 rounded-2xl bg-(--hover-card-bg)/70 border border-(--color-border) flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0 space-y-0.5">
                                <p className="text-xs font-bold text-(--color-text)">
                                  <span className="text-rose-500">{s.fromName}</span>{" "}
                                  <span className="text-(--color-desc) font-medium">owes</span>{" "}
                                  <span className="text-emerald-500">{s.toName}</span>
                                </p>
                                <p className="text-sm font-black text-(--color-text)">
                                  {currency}
                                  {s.amount.toLocaleString()}
                                </p>
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => openCustomSettleModal(s)}
                                  className="px-2.5 py-1.5 rounded-xl bg-(--card-bg) hover:bg-(--color-border) border border-(--color-border) text-(--color-text) text-[11px] font-bold cursor-pointer transition-colors"
                                  title="Record partial payment"
                                >
                                  Partial
                                </button>
                                <button
                                  type="button"
                                  onClick={() => promptSettleUp(s)}
                                  className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer transition-colors shadow-xs"
                                >
                                  Settle Full
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* MEMBER NET BALANCES & ADD FRIEND BY EMAIL */}
                    <div className="rounded-3xl bg-(--card-bg) border border-(--color-border) p-5 shadow-xs space-y-3.5">
                      <h3 className="text-sm font-bold text-(--color-text) flex items-center gap-2">
                        <Users className="w-4 h-4 text-indigo-500" />
                        <span>Friends & Individual Balances</span>
                      </h3>

                      <div className="space-y-2">
                        {balances.map((b) => {
                          const memberObj = activeGroup.members.find(
                            (m: TripMember) => m._id === b.memberId
                          );
                          return (
                            <div
                              key={b.memberId}
                              className="p-3 rounded-2xl bg-(--hover-card-bg)/40 border border-(--color-border)/70 flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <p className="text-xs font-bold text-(--color-text) truncate">
                                    {b.name} {b.isCurrentUser ? "(You)" : ""}
                                  </p>
                                  {b.isLinkedUser && (
                                    <span
                                      className="inline-flex items-center gap-0.5 text-[9px] font-bold px-1.5 py-0.2 rounded bg-blue-500/15 text-blue-500"
                                      title="Linked to Taskaro account"
                                    >
                                      <Link2 className="w-2.5 h-2.5" /> Linked
                                    </span>
                                  )}
                                </div>
                                {b.email && (
                                  <p className="text-[10px] text-(--color-desc) truncate">
                                    {b.email}
                                  </p>
                                )}
                                <p className="text-[10px] text-(--color-desc)">
                                  Paid: {currency}
                                  {b.totalPaid.toLocaleString()} • Share: {currency}
                                  {b.totalShare.toLocaleString()}
                                </p>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                {Math.abs(b.netBalance) < 0.05 ? (
                                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-lg bg-slate-500/15 text-(--color-desc)">
                                    Settled
                                  </span>
                                ) : b.netBalance > 0 ? (
                                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-500">
                                    +{currency}
                                    {b.netBalance.toLocaleString()}
                                  </span>
                                ) : (
                                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-lg bg-rose-500/15 text-rose-500">
                                    -{currency}
                                    {Math.abs(b.netBalance).toLocaleString()}
                                  </span>
                                )}

                                {memberObj && !memberObj.isSelf && !b.isCurrentUser && (
                                  <button
                                    type="button"
                                    onClick={() => promptRemoveMember(memberObj)}
                                    className="p-1 text-(--color-desc) hover:text-rose-500 cursor-pointer"
                                    title="Remove friend"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* INLINE ADD FRIEND (NAME + OPTIONAL EMAIL FOR AUTO-SYNC) */}
                      <form onSubmit={handleAddFriendToTrip} className="space-y-2 pt-2 border-t border-(--color-border)/50">
                        <p className="text-[11px] font-bold text-(--color-desc)">
                          Invite friend to this shared trip:
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <input
                            type="text"
                            placeholder="Friend name (e.g. Rahul)"
                            value={newFriendName}
                            onChange={(e) => setNewFriendName(e.target.value)}
                            className="px-3 py-2 rounded-xl bg-(--hover-card-bg) border border-(--color-border) text-xs text-(--color-text) focus:outline-hidden"
                          />
                          <input
                            type="email"
                            placeholder="Email (to sync their login)"
                            value={newFriendEmail}
                            onChange={(e) => setNewFriendEmail(e.target.value)}
                            className="px-3 py-2 rounded-xl bg-(--hover-card-bg) border border-(--color-border) text-xs text-(--color-text) focus:outline-hidden"
                          />
                        </div>
                        <button
                          type="submit"
                          disabled={addingFriend || (!newFriendName.trim() && !newFriendEmail.trim())}
                          className="w-full py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          <span>{addingFriend ? "Adding..." : "Add Friend to Trip"}</span>
                        </button>
                      </form>
                    </div>

                    {/* CATEGORY BREAKDOWN ANALYTICS */}
                    {totalGroupSpend > 0 && (
                      <div className="rounded-3xl bg-(--card-bg) border border-(--color-border) p-5 shadow-xs space-y-3">
                        <h3 className="text-sm font-bold text-(--color-text) flex items-center gap-2">
                          <PieChart className="w-4 h-4 text-purple-500" />
                          <span>Where Did Money Go?</span>
                        </h3>
                        <div className="space-y-2.5">
                          {EXPENSE_CATEGORIES.filter((c) => (categoryTotals[c.key] || 0) > 0).map(
                            (cat) => {
                              const catAmt = categoryTotals[cat.key] || 0;
                              const pct = Math.round((catAmt / totalGroupSpend) * 100);
                              return (
                                <div key={cat.key} className="space-y-1">
                                  <div className="flex items-center justify-between text-xs">
                                    <span className="font-semibold text-(--color-text)">
                                      {cat.label}
                                    </span>
                                    <span className="font-bold text-(--color-desc)">
                                      {currency}
                                      {catAmt.toLocaleString()} ({pct}%)
                                    </span>
                                  </div>
                                  <div className="w-full h-2 rounded-full bg-(--hover-card-bg) overflow-hidden">
                                    <div
                                      className={`h-full rounded-full ${cat.color}`}
                                      style={{ width: `${pct}%` }}
                                    />
                                  </div>
                                </div>
                              );
                            }
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* RIGHT COLUMN: EXPENSES & SETTLEMENTS LEDGER */}
                  <div className="lg:col-span-7 rounded-3xl bg-(--card-bg) border border-(--color-border) p-5 shadow-xs space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <h3 className="text-sm font-bold text-(--color-text) flex items-center gap-2">
                        <Receipt className="w-4 h-4 text-amber-500" />
                        <span>Expenses & Settlement History</span>
                      </h3>

                      <div className="flex items-center gap-2 flex-wrap">
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 text-(--color-desc) absolute left-2.5 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            placeholder="Search bills..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="pl-8 pr-3 py-1.5 rounded-xl bg-(--hover-card-bg) border border-(--color-border) text-xs text-(--color-text) focus:outline-hidden w-36"
                          />
                        </div>

                        <div className="flex items-center gap-1 bg-(--hover-card-bg) p-1 rounded-xl border border-(--color-border)">
                          {[
                            { key: "all", label: "All" },
                            { key: "expenses", label: "Bills" },
                            { key: "settlements", label: "Settled" },
                          ].map((tab) => (
                            <button
                              key={tab.key}
                              type="button"
                              onClick={() => setExpenseFilter(tab.key as any)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                                expenseFilter === tab.key
                                  ? "bg-(--color-primary) text-white"
                                  : "text-(--color-desc) hover:text-(--color-text)"
                              }`}
                            >
                              {tab.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {filteredExpenses.length === 0 ? (
                      <div className="py-12 text-center space-y-2 border border-dashed border-(--color-border) rounded-2xl">
                        <Receipt className="w-8 h-8 text-(--color-desc) mx-auto opacity-50" />
                        <p className="text-xs font-bold text-(--color-text)">
                          No bills logged yet in {activeGroup.name}
                        </p>
                        <p className="text-[11px] text-(--color-desc)">
                          Click &quot;+ Add Expense&quot; to log your first hotel, food, or travel bill.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {filteredExpenses.map((exp) => {
                          const payerName = memberNameMap[exp.paidByMemberId] || "Member";
                          const CatMeta =
                            EXPENSE_CATEGORIES.find((c) => c.key === exp.category) ||
                            EXPENSE_CATEGORIES[5];
                          const CatIcon = exp.isSettlement ? Handshake : CatMeta.icon;

                          return (
                            <div
                              key={exp._id}
                              className={`p-4 rounded-2xl border transition-all space-y-2 ${
                                exp.isSettlement
                                  ? "bg-emerald-500/5 border-emerald-500/25"
                                  : "bg-(--hover-card-bg)/40 border-(--color-border)"
                              }`}
                            >
                              <div className="flex items-start justify-between gap-3">
                                <div className="flex items-start gap-3 min-w-0">
                                  <div
                                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                                      exp.isSettlement
                                        ? "bg-emerald-500/15 text-emerald-500"
                                        : "bg-indigo-500/10 text-indigo-500"
                                    }`}
                                  >
                                    <CatIcon className="w-4 h-4" />
                                  </div>

                                  <div className="min-w-0 space-y-0.5">
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <p className="text-xs font-bold text-(--color-text)">
                                        {exp.title}
                                      </p>
                                      <span className="text-[10px] font-bold uppercase px-1.5 py-0.2 rounded bg-(--card-bg) border border-(--color-border) text-(--color-desc)">
                                        {exp.splitType}
                                      </span>
                                    </div>
                                    <p className="text-[11px] text-(--color-desc)">
                                      {exp.isSettlement ? (
                                        <span>Settlement recorded</span>
                                      ) : (
                                        <span>
                                          Paid by <b className="text-(--color-text)">{payerName}</b>
                                        </span>
                                      )}{" "}
                                      • {new Date(exp.expenseDate).toLocaleDateString()}
                                      {exp.addedByName ? ` • Added by ${exp.addedByName}` : ""}
                                    </p>
                                    {exp.note && (
                                      <p className="text-[11px] text-(--color-desc) italic">
                                        &ldquo;{exp.note}&rdquo;
                                      </p>
                                    )}
                                  </div>
                                </div>

                                <div className="flex items-center gap-1.5 shrink-0">
                                  <span
                                    className={`text-sm font-black mr-1 ${
                                      exp.isSettlement
                                        ? "text-emerald-500"
                                        : "text-(--color-text)"
                                    }`}
                                  >
                                    {currency}
                                    {exp.amount.toLocaleString()}
                                  </span>

                                  {!exp.isSettlement && (
                                    <button
                                      type="button"
                                      onClick={() => openEditExpenseModal(exp)}
                                      className="p-1.5 rounded-lg text-(--color-desc) hover:text-indigo-500 hover:bg-indigo-500/10 cursor-pointer"
                                      title="Edit Expense"
                                    >
                                      <Pencil className="w-3.5 h-3.5" />
                                    </button>
                                  )}

                                  <button
                                    type="button"
                                    onClick={() => promptDeleteExpense(exp)}
                                    className="p-1.5 rounded-lg text-(--color-desc) hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                                    title="Delete"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>

                              {/* SPLIT BREAKDOWN CHIPS */}
                              {!exp.isSettlement && exp.splits?.length > 0 && (
                                <div className="flex items-center gap-1.5 flex-wrap pt-1 pl-12">
                                  {exp.splits.map((sp, i) => (
                                    <span
                                      key={i}
                                      className="text-[10px] font-semibold px-2 py-0.5 rounded-lg bg-(--card-bg) border border-(--color-border) text-(--color-desc)"
                                    >
                                      {memberNameMap[sp.memberId] || "Friend"}: {currency}
                                      {sp.amount.toLocaleString()}
                                      {exp.splitType === "percentage" ? ` (${sp.percentage}%)` : ""}
                                      {exp.splitType === "shares" ? ` (${sp.shares}x)` : ""}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* MODAL 1: CREATE TRIP GROUP */}
      {showCreateGroupModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-3xl bg-(--card-bg) border border-(--color-border) p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-(--color-text) flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-emerald-500" />
                <span>Create New Trip / Split Group</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowCreateGroupModal(false)}
                className="p-1 rounded-lg text-(--color-desc) hover:text-(--color-text) cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateGroup} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-(--color-text) mb-1.5">
                  Select Type
                </label>
                <div className="grid grid-cols-5 gap-2">
                  {EMOJI_PRESETS.map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() =>
                        setGroupForm((prev) => ({
                          ...prev,
                          emoji: p.emoji,
                          category: p.category,
                        }))
                      }
                      className={`p-2 rounded-xl border text-center cursor-pointer transition-all ${
                        groupForm.emoji === p.emoji
                          ? "border-emerald-500 bg-emerald-500/10"
                          : "border-(--color-border) bg-(--hover-card-bg)"
                      }`}
                    >
                      <div className="text-lg">{p.emoji}</div>
                      <div className="text-[10px] font-bold text-(--color-text) truncate">
                        {p.label}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-(--color-text) mb-1">
                    Trip / Group Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Goa Trip 2026, Room Rent"
                    value={groupForm.name}
                    onChange={(e) =>
                      setGroupForm((prev) => ({ ...prev, name: e.target.value }))
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl bg-(--hover-card-bg) border border-(--color-border) text-xs text-(--color-text) focus:outline-hidden"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-(--color-text) mb-1">
                    Currency
                  </label>
                  <select
                    value={groupForm.currency}
                    onChange={(e) =>
                      setGroupForm((prev) => ({ ...prev, currency: e.target.value }))
                    }
                    className="w-full px-3 py-2.5 rounded-xl bg-(--hover-card-bg) border border-(--color-border) text-xs font-bold text-(--color-text) focus:outline-hidden"
                  >
                    <option value="₹">₹ INR</option>
                    <option value="$">$ USD</option>
                    <option value="€">€ EUR</option>
                    <option value="£">£ GBP</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-(--color-text) mb-1">
                  Description (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. 4 days Goa beach & fort roadtrip"
                  value={groupForm.description}
                  onChange={(e) =>
                    setGroupForm((prev) => ({ ...prev, description: e.target.value }))
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl bg-(--hover-card-bg) border border-(--color-border) text-xs text-(--color-text) focus:outline-hidden"
                />
              </div>

              {/* FRIENDS LIST WITH NAME + EMAIL */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <label className="text-xs font-bold text-(--color-text) block">
                      Friends on this Trip
                    </label>
                    <p className="text-[10px] text-(--color-desc)">
                      Add email so friends automatically see this group when logged into Taskaro.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setFriendInputs([...friendInputs, { name: "", email: "" }])}
                    className="text-[11px] font-bold text-emerald-500 hover:underline flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Friend
                  </button>
                </div>

                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {friendInputs.map((item, idx) => (
                    <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                      <input
                        type="text"
                        placeholder={`Friend ${idx + 1} name`}
                        value={item.name}
                        onChange={(e) => {
                          const updated = [...friendInputs];
                          updated[idx] = { ...updated[idx], name: e.target.value };
                          setFriendInputs(updated);
                        }}
                        className="sm:col-span-5 px-3 py-2 rounded-xl bg-(--hover-card-bg) border border-(--color-border) text-xs text-(--color-text) focus:outline-hidden"
                      />
                      <input
                        type="email"
                        placeholder="Email (optional, for sync)"
                        value={item.email}
                        onChange={(e) => {
                          const updated = [...friendInputs];
                          updated[idx] = { ...updated[idx], email: e.target.value };
                          setFriendInputs(updated);
                        }}
                        className="sm:col-span-6 px-3 py-2 rounded-xl bg-(--hover-card-bg) border border-(--color-border) text-xs text-(--color-text) focus:outline-hidden"
                      />
                      {friendInputs.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setFriendInputs(friendInputs.filter((_, i) => i !== idx))
                          }
                          className="sm:col-span-1 p-2 rounded-xl text-(--color-desc) hover:text-rose-500 cursor-pointer flex justify-center"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateGroupModal(false)}
                  className="px-4 py-2 rounded-xl border border-(--color-border) text-xs font-bold text-(--color-desc) cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingGroup}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-md cursor-pointer"
                >
                  {creatingGroup ? "Creating..." : "Create Trip Group"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: ADD / EDIT EXPENSE */}
      {showExpenseModal && activeGroup && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-3xl bg-(--card-bg) border border-(--color-border) p-6 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-(--color-text) flex items-center gap-2">
                <Receipt className="w-4 h-4 text-emerald-500" />
                <span>
                  {editingExpenseId ? `Edit Bill in ${activeGroup.name}` : `Add Bill to ${activeGroup.name}`}
                </span>
              </h3>
              <button
                type="button"
                onClick={() => setShowExpenseModal(false)}
                className="p-1 rounded-lg text-(--color-desc) hover:text-(--color-text) cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveExpense} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-(--color-text) mb-1">
                    What was it for? *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Hotel Stay, Petrol, Dinner"
                    value={expenseForm.title}
                    onChange={(e) =>
                      setExpenseForm((p) => ({ ...p, title: e.target.value }))
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl bg-(--hover-card-bg) border border-(--color-border) text-xs text-(--color-text) focus:outline-hidden"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-(--color-text) mb-1">
                    Amount ({currency}) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    placeholder="0.00"
                    value={expenseForm.amount}
                    onChange={(e) =>
                      setExpenseForm((p) => ({ ...p, amount: e.target.value }))
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl bg-(--hover-card-bg) border border-(--color-border) text-xs font-bold text-(--color-text) focus:outline-hidden"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-(--color-text) mb-1">
                    Paid By
                  </label>
                  <select
                    value={expenseForm.paidByMemberId}
                    onChange={(e) =>
                      setExpenseForm((p) => ({ ...p, paidByMemberId: e.target.value }))
                    }
                    className="w-full px-3 py-2.5 rounded-xl bg-(--hover-card-bg) border border-(--color-border) text-xs font-bold text-(--color-text) focus:outline-hidden"
                  >
                    {activeGroup.members.map((m: TripMember) => (
                      <option key={m._id} value={m._id}>
                        {memberNameMap[m._id] || m.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-(--color-text) mb-1">
                    Category
                  </label>
                  <select
                    value={expenseForm.category}
                    onChange={(e) =>
                      setExpenseForm((p) => ({ ...p, category: e.target.value }))
                    }
                    className="w-full px-3 py-2.5 rounded-xl bg-(--hover-card-bg) border border-(--color-border) text-xs font-bold text-(--color-text) focus:outline-hidden"
                  >
                    {EXPENSE_CATEGORIES.map((c) => (
                      <option key={c.key} value={c.key}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-(--color-text) mb-1">
                    Date
                  </label>
                  <input
                    type="date"
                    value={expenseForm.expenseDate}
                    onChange={(e) =>
                      setExpenseForm((p) => ({ ...p, expenseDate: e.target.value }))
                    }
                    className="w-full px-3 py-2.5 rounded-xl bg-(--hover-card-bg) border border-(--color-border) text-xs text-(--color-text) focus:outline-hidden"
                  />
                </div>
              </div>

              {/* 4 SPLIT MODES WITH CRYSTAL CLEAR GUIDANCE */}
              <div className="p-4 rounded-2xl bg-(--hover-card-bg)/50 border border-(--color-border) space-y-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="text-xs font-bold text-(--color-text)">Split Method</span>
                  <div className="flex items-center gap-1 bg-(--card-bg) p-1 rounded-xl border border-(--color-border)">
                    {[
                      { key: "equal", label: "= Equal" },
                      { key: "exact", label: `${currency} Exact` },
                      { key: "percentage", label: "% Percent" },
                      { key: "shares", label: "🍰 Shares" },
                    ].map((st) => (
                      <button
                        key={st.key}
                        type="button"
                        onClick={() => handleSwitchSplitType(st.key as any)}
                        className={`px-2 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                          expenseForm.splitType === st.key
                            ? "bg-emerald-600 text-white"
                            : "text-(--color-desc) hover:text-(--color-text)"
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* MODE EXPLANATION HELPER */}
                <p className="text-[11px] text-(--color-desc) leading-snug">
                  {expenseForm.splitType === "equal" &&
                    "Select friends who shared this bill — total amount splits equally."}
                  {expenseForm.splitType === "exact" &&
                    `Enter exact ${currency} amount each friend spent (e.g. Rahul ₹700, You ₹300). Sum must equal total bill.`}
                  {expenseForm.splitType === "percentage" &&
                    "Enter each friend's % share (e.g. 60% & 40% for couples/unequal share). Must total 100%."}
                  {expenseForm.splitType === "shares" &&
                    "Split by portions/weight (e.g. 2x if someone ordered double, 1x for normal, 0 if skipped)."}
                </p>

                {expenseForm.splitType === "equal" ? (
                  <div className="space-y-2">
                    <div className="flex flex-wrap gap-2">
                      {activeGroup.members.map((m: TripMember) => {
                        const checked = selectedParticipants.includes(m._id);
                        return (
                          <button
                            key={m._id}
                            type="button"
                            onClick={() =>
                              setSelectedParticipants((prev) =>
                                prev.includes(m._id)
                                  ? prev.filter((id) => id !== m._id)
                                  : [...prev, m._id]
                              )
                            }
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer transition-all flex items-center gap-1.5 ${
                              checked
                                ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-600 dark:text-emerald-400"
                                : "bg-(--card-bg) border-(--color-border) text-(--color-desc)"
                            }`}
                          >
                            <span>{checked ? "✓" : "+"}</span>
                            <span>{memberNameMap[m._id] || m.name}</span>
                          </button>
                        );
                      })}
                    </div>
                    {Number(expenseForm.amount) > 0 && selectedParticipants.length > 0 && (
                      <p className="text-[11px] font-bold text-emerald-500">
                        Each person&apos;s share: {currency}
                        {(Number(expenseForm.amount) / selectedParticipants.length).toFixed(2)}
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {activeGroup.members.map((m: TripMember) => {
                      const val = Number(customSplitValues[m._id] || 0);
                      const amt = Number(expenseForm.amount || 0);
                      const sharesPreview =
                        expenseForm.splitType === "shares" && liveCustomSum > 0 && amt > 0
                          ? `(${currency}${((amt * val) / liveCustomSum).toFixed(2)})`
                          : expenseForm.splitType === "percentage" && amt > 0
                            ? `(${currency}${((amt * val) / 100).toFixed(2)})`
                            : "";

                      return (
                        <div key={m._id} className="flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <span className="text-xs font-semibold text-(--color-text) truncate block">
                              {memberNameMap[m._id] || m.name}
                            </span>
                            {sharesPreview && (
                              <span className="text-[10px] text-emerald-500 font-bold">
                                {sharesPreview}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 w-32">
                            <input
                              type="number"
                              step={expenseForm.splitType === "shares" ? "0.5" : "0.01"}
                              min="0"
                              placeholder="0"
                              value={customSplitValues[m._id] || ""}
                              onChange={(e) =>
                                setCustomSplitValues((prev) => ({
                                  ...prev,
                                  [m._id]: e.target.value,
                                }))
                              }
                              className="w-full px-2.5 py-1.5 rounded-lg bg-(--card-bg) border border-(--color-border) text-xs font-bold text-(--color-text) text-right focus:outline-hidden"
                            />
                            <span className="text-xs font-bold text-(--color-desc) w-5">
                              {expenseForm.splitType === "exact"
                                ? currency
                                : expenseForm.splitType === "percentage"
                                  ? "%"
                                  : "x"}
                            </span>
                          </div>
                        </div>
                      );
                    })}

                    <div className="flex items-center justify-end gap-2 pt-1 text-[11px] font-bold">
                      {expenseForm.splitType === "exact" && (
                        <span
                          className={
                            Math.abs(liveCustomSum - Number(expenseForm.amount || 0)) <= 0.05
                              ? "text-emerald-500"
                              : "text-amber-500"
                          }
                        >
                          Entered: {currency}
                          {liveCustomSum.toFixed(2)} / {currency}
                          {Number(expenseForm.amount || 0).toFixed(2)}
                        </span>
                      )}
                      {expenseForm.splitType === "percentage" && (
                        <span
                          className={
                            Math.abs(liveCustomSum - 100) <= 0.1
                              ? "text-emerald-500"
                              : "text-amber-500"
                          }
                        >
                          Total: {liveCustomSum.toFixed(1)}% / 100%
                        </span>
                      )}
                      {expenseForm.splitType === "shares" && (
                        <span className="text-emerald-500">
                          Total Shares: {liveCustomSum}x
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-(--color-text) mb-1">
                  Note (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Paid via UPI at Baga beach shack"
                  value={expenseForm.note}
                  onChange={(e) =>
                    setExpenseForm((p) => ({ ...p, note: e.target.value }))
                  }
                  className="w-full px-3.5 py-2 rounded-xl bg-(--hover-card-bg) border border-(--color-border) text-xs text-(--color-text) focus:outline-hidden"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowExpenseModal(false)}
                  className="px-4 py-2 rounded-xl border border-(--color-border) text-xs font-bold text-(--color-desc) cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingExpense}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-md cursor-pointer"
                >
                  {savingExpense
                    ? "Saving..."
                    : editingExpenseId
                      ? "Update Expense"
                      : "Save Expense"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: RECORD CUSTOM / PARTIAL SETTLEMENT PAYMENT */}
      {showCustomSettleModal && activeGroup && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-(--card-bg) border border-(--color-border) p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-(--color-text) flex items-center gap-2">
                <Handshake className="w-4 h-4 text-emerald-500" />
                <span>Record Cash / UPI Settlement</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowCustomSettleModal(false)}
                className="p-1 rounded-lg text-(--color-desc) hover:text-(--color-text) cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleRecordCustomSettlement} className="space-y-3.5">
              <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                💡{" "}
                <b>{memberNameMap[customSettleForm.fromMemberId] || "Payer"}</b> paid{" "}
                <b>
                  {currency}
                  {Number(customSettleForm.amount || 0).toLocaleString()}
                </b>{" "}
                to <b>{memberNameMap[customSettleForm.toMemberId] || "Receiver"}</b>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-(--color-text) mb-1">
                    Who Paid?
                  </label>
                  <select
                    value={customSettleForm.fromMemberId}
                    onChange={(e) =>
                      setCustomSettleForm((p) => ({ ...p, fromMemberId: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded-xl bg-(--hover-card-bg) border border-(--color-border) text-xs font-bold text-(--color-text) focus:outline-hidden"
                  >
                    {activeGroup.members.map((m: TripMember) => (
                      <option key={m._id} value={m._id}>
                        {memberNameMap[m._id] || m.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-(--color-text) mb-1">
                    Paid To Whom?
                  </label>
                  <select
                    value={customSettleForm.toMemberId}
                    onChange={(e) =>
                      setCustomSettleForm((p) => ({ ...p, toMemberId: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded-xl bg-(--hover-card-bg) border border-(--color-border) text-xs font-bold text-(--color-text) focus:outline-hidden"
                  >
                    {activeGroup.members.map((m: TripMember) => (
                      <option key={m._id} value={m._id}>
                        {memberNameMap[m._id] || m.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-(--color-text) mb-1">
                  Amount ({currency}) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  placeholder="0.00"
                  value={customSettleForm.amount}
                  onChange={(e) =>
                    setCustomSettleForm((p) => ({ ...p, amount: e.target.value }))
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl bg-(--hover-card-bg) border border-(--color-border) text-xs font-bold text-(--color-text) focus:outline-hidden"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-(--color-text) mb-1">
                  Note (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. GPay / PhonePe transfer"
                  value={customSettleForm.note}
                  onChange={(e) =>
                    setCustomSettleForm((p) => ({ ...p, note: e.target.value }))
                  }
                  className="w-full px-3.5 py-2 rounded-xl bg-(--hover-card-bg) border border-(--color-border) text-xs text-(--color-text) focus:outline-hidden"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCustomSettleModal(false)}
                  className="px-4 py-2 rounded-xl border border-(--color-border) text-xs font-bold text-(--color-desc) cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={recordingSettle}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-md cursor-pointer"
                >
                  {recordingSettle ? "Recording..." : "Save Settlement"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 4: CONFIRMATION MODAL */}
      {confirmModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-(--card-bg) border border-(--color-border) p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-black text-(--color-text)">
              {confirmModal.title}
            </h3>
            <p className="text-xs text-(--color-desc) leading-relaxed">
              {confirmModal.message}
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => setConfirmModal(null)}
                className="px-4 py-2 rounded-xl border border-(--color-border) text-xs font-bold text-(--color-desc) cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={confirmBusy}
                onClick={async () => {
                  try {
                    setConfirmBusy(true);
                    await confirmModal.onConfirm();
                    setConfirmModal(null);
                  } finally {
                    setConfirmBusy(false);
                  }
                }}
                className={`px-4 py-2 rounded-xl text-white text-xs font-bold cursor-pointer shadow-sm ${
                  confirmModal.variant === "danger"
                    ? "bg-rose-600 hover:bg-rose-700"
                    : "bg-emerald-600 hover:bg-emerald-700"
                }`}
              >
                {confirmBusy ? "Processing..." : confirmModal.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
