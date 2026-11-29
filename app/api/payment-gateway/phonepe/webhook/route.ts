// File: app/api/payment-gateway/phonepe/webhook/route.ts
import { addTransactionAndCredits } from "@/lib/supabase/transaction-table";
import { scheduleReferralConversion } from "@/lib/ugc/referral-conversion";
import { updateUserMembership } from "@/lib/supabase/user-table";
import { NextRequest, NextResponse } from "next/server";

type PhonePeWebhookPayload = {
    payload?: {
        state?: string;
        amount?: number;
        metaInfo?: {
            udf1?: string;
        };
    };
};

export async function POST(req: NextRequest) {
    try {

        /// ----------------  VALIDATION LOGIC --------------------

        const callbackResponse = (await req.json()) as PhonePeWebhookPayload;
        const payload = callbackResponse.payload;

        if (!payload) {
            return new Response("Missing payload", { status: 400 });
        }

        const { state, amount, metaInfo } = payload;

        if (state !== "COMPLETED") {
            return NextResponse.json({ status: "ignored", reason: "payment not completed" });
        }

        if (typeof amount !== "number") {
            return new Response("Missing amount", { status: 400 });
        }


        /// -----------  EXTRACT DATA FORM META INFO ----------------

        let orgId: string | undefined;
        let usersPurchased: number | undefined;
        let TYPE: "B2B_CREDIT_PACKAGE" | "B2C_V1_FIXED" | undefined;
        let userId: string | undefined
        let duration: number | undefined

        try {
            const parsed = JSON.parse(metaInfo?.udf1 || "{}");
            orgId = parsed.orgId;
            usersPurchased = parseInt(parsed.usersPurchased);
            TYPE = parsed.TYPE;
            userId = parsed.userId
            duration = parsed.duration
        } catch {
            return new Response("Invalid metaInfo", { status: 400 });
        }

        if (!TYPE) {
            return new Response("Missing TYPE in metaInfo", { status: 400 });
        }

        // ------------------------------------------------------------


        switch (TYPE) {
            case "B2B_CREDIT_PACKAGE": {
                if (!orgId || !usersPurchased) {
                    return new Response("Missing metaInfo for B2B_CREDIT_PACKAGE", { status: 400 });
                }

                const result = await addTransactionAndCredits(orgId, usersPurchased, amount / 100);

                if ("error" in result) {
                    return new Response("Failed to update credits", { status: 500 });
                }

                return NextResponse.json({ success: true, handled: TYPE });
            }

            case "B2C_V1_FIXED": {
                if (!userId || !duration) {
                    return new Response("Missing userId or duration", { status: 400 });
                }

                const paymentDate = new Date();
                const user = await updateUserMembership({
                    userId,
                    membership_type: "B2C_V1_FIXED",
                    durationInDays: duration,
                    paymentAmount: amount / 100,
                    gateway: "PHONEPE",
                    paymentDate,
                });

                scheduleReferralConversion({
                    referralCode: user.ugc_creator_id,
                    confirmedAt: paymentDate.toISOString(),
                    amountInPaise: amount,
                });

                return NextResponse.json({ success: true, handled: TYPE });
            }

            default:
                return new Response(`Unknown TYPE: ${TYPE}`, { status: 400 });
        }

    } catch (err) {
        console.error("PhonePe webhook failed:", err);
        return new Response("Webhook processing failed", { status: 500 });
    }
}
