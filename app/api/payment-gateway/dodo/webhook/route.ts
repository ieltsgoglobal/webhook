import { scheduleReferralConversion } from "@/lib/ugc/referral-conversion";
import { updateUserMembership } from "@/lib/supabase/user-table";
import { NextRequest, NextResponse } from "next/server";

type DodoWebhookPayload = {
    data?: {
        status?: string;
        total_amount?: number;
        metadata?: {
            TYPE?: "B2C_V1_FIXED";
            userId?: string;
            duration?: number;
            priceInr?: string;
        };
    };
};

export async function POST(req: NextRequest) {
    try {

        /// ----------------  VALIDATION LOGIC --------------------

        const payload = (await req.json()) as DodoWebhookPayload;
        const payment = payload.data;

        if (!payment || payment.status !== "succeeded") {
            return NextResponse.json({ status: "ignored", reason: "payment not succeeded", });
        }

        // ----------- EXTRACT DATA FROM METADATA ----------------

        const { TYPE, userId, duration, priceInr } = payment.metadata ?? {};

        if (!TYPE) {
            return new Response("Missing TYPE in metadata", { status: 400 });
        }

        // -------------------------------------------------------

        switch (TYPE) {
            case "B2C_V1_FIXED": {
                if (!userId || !duration) {
                    return new Response("Missing userId or duration", { status: 400 });
                }

                const paymentDate = new Date();
                const user = await updateUserMembership({
                    userId,
                    membership_type: "B2C_V1_FIXED",
                    durationInDays: duration,
                    paymentAmount: Number(priceInr ?? 0),
                    gateway: "DODO",
                    paymentDate,
                });

                scheduleReferralConversion({
                    referralCode: user.ugc_creator_id,
                    confirmedAt: paymentDate.toISOString(),
                    amountInPaise: payment.total_amount,
                });

                return NextResponse.json({ success: true, handled: TYPE });
            }

            default:
                return new Response(`Unknown TYPE: ${TYPE}`, { status: 400 });
        }
    } catch (error) {
        console.error("Dodo webhook failed:", error);
        return new Response("Webhook processing failed", { status: 500 });
    }
}