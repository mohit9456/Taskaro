import { NextResponse } from "next/server";
import { getAuthUser } from "@/server/utils/getAuthUser";
import {
  getTripGroupDetailsService,
  updateTripGroupService,
  deleteTripGroupService,
} from "@/server/services/expense.service";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getAuthUser(req);
    const { id } = await context.params;
    const result = await getTripGroupDetailsService(
      user._id.toString(),
      user.email || "",
      id
    );
    return NextResponse.json(result, { status: 200 });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Failed to fetch trip details" },
      { status: error.status || 500 }
    );
  }
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getAuthUser(req);
    const { id } = await context.params;
    const body = await req.json();
    const result = await updateTripGroupService(
      user._id.toString(),
      user.name || "Member",
      user.email || "",
      id,
      body
    );
    return NextResponse.json(result, { status: 200 });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Failed to update trip group" },
      { status: error.status || 500 }
    );
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getAuthUser(req);
    const { id } = await context.params;
    const result = await deleteTripGroupService(user._id.toString(), id);
    return NextResponse.json(result, { status: 200 });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Failed to delete trip group" },
      { status: error.status || 500 }
    );
  }
}
