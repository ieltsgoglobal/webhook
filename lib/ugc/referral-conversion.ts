import { after } from "next/server";

type ReferralConversion = {
    referralCode: unknown;
    confirmedAt: string;
    amountInPaise?: number;
};

export function scheduleReferralConversion({ referralCode, confirmedAt, amountInPaise }: ReferralConversion) {
    if (typeof referralCode !== "string" || !referralCode.trim()) return;
    if (!confirmedAt) return;
    if (amountInPaise == null) return;

    const url = process.env.UGC_CREATOR_WEBSITE_IGG_REFERRAL_CONVERSION_URL;
    if (!url) { console.warn("UGC_CREATOR_WEBSITE_IGG_REFERRAL_CONVERSION_URL is missing"); return }

    after(async () => {
        try {
            const response = await fetch(url, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    referralCode,
                    subscribedAt: confirmedAt,
                    paidAmount: amountInPaise / 100,
                    currency: "INR",
                }),
                signal: AbortSignal.timeout(3000),
            });

            if (response.status !== 200 && response.status !== 201) { console.warn("UGC referral conversion rejected", { status: response.status }); }
        } catch (error) {
            console.warn("UGC referral conversion failed", { reason: error instanceof Error ? error.name : "UnknownError", });
        }
    });
}
