
import { NextRequest, NextResponse, connection } from "next/server";
import { createServerClient } from "@supabase/ssr";

export async function GET(request: NextRequest) {
  // Tell Next.js this route needs the real incoming request.
  // Keep this outside the try block so Next.js can handle its
  // prerendering signal correctly.
  await connection();

  try {
    let response = NextResponse.json({});

    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
      {
        cookies: {
          getAll() {
            return request.cookies.getAll();
          },
          setAll(cookiesToSet) {
            cookiesToSet.forEach(({ name, value, options }) => {
              response.cookies.set(name, value, options);
            });
          },
        },
      }
    );

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      const unauthorized = NextResponse.json(
        { error: "Please log in first." },
        { status: 401 }
      );

      response.cookies.getAll().forEach((cookie) => {
        unauthorized.cookies.set(cookie);
      });

      return unauthorized;
    }

    const { data: followerCount, error: countError } =
      await supabase.rpc("get_member_follower_count", {
        target_user_id: user.id,
      });

    if (countError) {
      console.error("Follower count error:", countError);

      return NextResponse.json(
        { error: "Could not retrieve follower count." },
        { status: 500 }
      );
    }

    const { data: milestones, error: milestoneError } =
      await supabase
        .from("member_badge_milestones")
        .select("milestone, badge_type, earned_at")
        .eq("user_id", user.id)
        .order("milestone", { ascending: true });

    if (milestoneError) {
      console.error("Milestone error:", milestoneError);

      return NextResponse.json(
        { error: "Could not retrieve milestones." },
        { status: 500 }
      );
    }

    const success = NextResponse.json({
      followerCount: Number(followerCount ?? 0),
      milestones: milestones ?? [],
    });

    response.cookies.getAll().forEach((cookie) => {
      success.cookies.set(cookie);
    });

    return success;
  } catch (error) {
    console.error("Milestones API error:", error);

    return NextResponse.json(
      { error: "An unexpected error occurred." },
      { status: 500 }
    );
  }
}
