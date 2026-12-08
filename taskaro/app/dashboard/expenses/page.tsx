import { Metadata } from "next";
import ExpensesContent from "./ExpensesContent";

export const metadata: Metadata = {
  title: "Trip Split & Hisaab (Free) | Taskaro",
  description:
    "Track group trip expenses, split bills equally or custom with friends, and simplify settlements for free in Taskaro.",
};

export default function ExpensesPage() {
  return <ExpensesContent />;
}
