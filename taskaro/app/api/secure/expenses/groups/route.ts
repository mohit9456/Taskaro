import { NextResponse } from "next/server";
import { getAuthUser } from "@/server/utils/getAuthUser";
import {
  listTripGroupsService,
  createTripGroupService,
} from "@/server/services/expense.service";

export async function GET(req: Request) {
  try {
    const user = await getAuthUser(req);
    const result = await listTripGroupsService(
      user._id.toString(),
      user.email || ""
    );
    return NextResponse.json(result, { status: 200 });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Failed to fetch trip groups" },
      { status: error.status || 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const user = await getAuthUser(req);
    const body = await req.json();

    const result = await createTripGroupService(
      user._id.toString(),
      user.name,
      user.email,
      body
    );

    return NextResponse.json(result, { status: 201 });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Failed to create trip group" },
      { status: error.status || 500 }
    );
  }
}
