import { NextResponse, type NextRequest } from "next/server";
import { extractYouTubeChannelId } from "@/modules/content";
import { requireAdminApiClient, sanitizeServerError } from "@/lib/supabase/admin-auth";

export async function POST(request: NextRequest) {
  const auth = await requireAdminApiClient();
  if (!auth.ok) return auth.response;

  try {
    const body = (await request.json()) as {
      channelInput?: string;
      channelTitle?: string;
      notes?: string;
    };

    const channelId = extractYouTubeChannelId(body.channelInput ?? "");
    if (!channelId) {
      return NextResponse.json(
        { error: "Enter a valid YouTube channel ID (UC...) or channel URL." },
        { status: 400 }
      );
    }

    const channelTitle = (body.channelTitle ?? "").trim();
    if (!channelTitle) {
      return NextResponse.json(
        { error: "Channel title is required." },
        { status: 400 }
      );
    }

    const { data, error } = await auth.supabase
      .from("trusted_channels")
      .upsert(
        {
          channel_id: channelId,
          channel_title: channelTitle,
          notes: body.notes?.trim() || null,
          is_active: true,
          added_by: auth.userId,
        },
        { onConflict: "channel_id" }
      )
      .select("*")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ channel: data });
  } catch (err) {
    return NextResponse.json({ error: sanitizeServerError(err) }, { status: 400 });
  }
}

export async function DELETE(request: NextRequest) {
  const auth = await requireAdminApiClient();
  if (!auth.ok) return auth.response;

  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "Channel id is required." }, { status: 400 });
    }

    const { error } = await auth.supabase
      .from("trusted_channels")
      .delete()
      .eq("id", id);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: sanitizeServerError(err) }, { status: 400 });
  }
}
