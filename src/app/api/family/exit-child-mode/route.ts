import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { verifyParentGateQuestionAnswer } from "@/modules/identity";

const ACTIVE_CHILD_COOKIE = "kidhubby_active_child_id";

/**
 * Verifies the Parent Gate arithmetic challenge on the server and clears
 * the active Child Mode cookie so parent routes (/dashboard, /family, /api/family/*) unlock.
 */
export async function POST(request: NextRequest) {
  const supabase = await createClient(request);
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { question?: string; answer?: string | number } = {};
  try {
    body = (await request.json()) as { question?: string; answer?: string | number };
  } catch {
    return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
  }

  if (
    !body.question ||
    body.answer === undefined ||
    !verifyParentGateQuestionAnswer(body.question, body.answer)
  ) {
    return NextResponse.json(
      { error: "Parent gate challenge answer was incorrect." },
      { status: 403 }
    );
  }

  const response = NextResponse.json({ unlocked: true });
  response.cookies.delete(ACTIVE_CHILD_COOKIE);
  return response;
}
