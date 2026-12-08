import { NextResponse } from "next/server";
import { getAuthUser } from "@/server/utils/getAuthUser";
import {
  addTripExpenseService,
  updateTripExpenseService,
  deleteTripExpenseService,
} from "@/server/services/expense.service";

export async function POST(req: Request) {
  try {
    const user = await getAuthUser(req);
    const body = await req.json();
    const result = await addTripExpenseService(
      user._id.toString(),
      user.name || "Member",
      user.email || "",
      body
    );
    return NextResponse.json(result, { status: 201 });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Failed to add expense" },
      { status: error.status || 500 }
    );
  }
}

export async function PATCH(req: Request) {
  try {
    const user = await getAuthUser(req);
    const body = await req.json();
    if (!body.expenseId) {
      return NextResponse.json(
        { error: "expenseId is required." },
        { status: 400 }
      );
    }
    const result = await updateTripExpenseService(
      user._id.toString(),
      user.email || "",
      body.expenseId,
      body
    );
    return NextResponse.json(result, { status: 200 });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Failed to update expense" },
      { status: error.status || 500 }
    );
  }
}

export async function DELETE(req: Request) {
  try {
    const user = await getAuthUser(req);
    const { searchParams } = new URL(req.url);
    const expenseId = searchParams.get("expenseId");

    if (!expenseId) {
      return NextResponse.json(
        { error: "expenseId query param is required." },
        { status: 400 }
      );
    }

    const result = await deleteTripExpenseService(
      user._id.toString(),
      user.email || "",
      expenseId
    );
    return NextResponse.json(result, { status: 200 });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Failed to delete expense" },
      { status: error.status || 500 }
    );
  }
}
