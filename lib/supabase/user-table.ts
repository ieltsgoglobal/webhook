// src/lib/supabase/user-table.ts
"use server";

import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY! // service role key for server-side updates
);

type UpdateMembershipInput = {
    userId: string;
    membership_type: string;
    durationInDays: number;
    paymentAmount: number;
    gateway: "PHONEPE" | "DODO";
    paymentDate?: Date;
};

export async function updateUserMembership(input: UpdateMembershipInput) {
    const {
        userId,
        membership_type,
        durationInDays,
        paymentAmount,
        gateway,
        paymentDate = new Date(),
    } = input;

    const membership_started_at = paymentDate.toISOString();
    const membership_expires_at = new Date(
        paymentDate.getTime() + durationInDays * 24 * 60 * 60 * 1000
    ).toISOString();

    const paymentHistory = await appendB2cTransactionHistory(userId, { id: membership_started_at, gateway, amount: paymentAmount, membership_type, duration_in_days: durationInDays, membership_started_at, membership_expires_at, received_at: membership_started_at, });

    const { data, error } = await supabase
        .from("user")
        .update({
            is_member: true,
            membership_type,
            membership_started_at,
            membership_expires_at,
            membership_status: "ACTIVE",
            last_payment_amount: paymentAmount,
            last_payment_at: membership_started_at,
            b2c_transaction_history_details: paymentHistory,
            updated_at: membership_started_at,
        })
        .eq("id", userId)
        .select("*")
        .single();

    if (error) {
        throw new Error(`Failed to update membership: ${error.message}`);
    }

    return data;
}




// ======================================================
// ================= TRANSACTION HISTORY ================
// ======================================================

type B2cTransactionHistoryEntry = {
    id: string; // can be converted to DODO/PHONEPE TransactionId in future for better mapping
    gateway: "PHONEPE" | "DODO";
    amount: number;
    membership_type: string;
    duration_in_days: number;
    membership_started_at: string;
    membership_expires_at: string;
    received_at: string;
};

async function appendB2cTransactionHistory(userId: string, historyEntry: B2cTransactionHistoryEntry) {

    const { data: user, error: userError } = await supabase
        .from("user")
        .select("b2c_transaction_history_details")
        .eq("id", userId)
        .single();

    if (userError) { throw new Error(`Failed to fetch user payment history: ${userError.message}`); }

    const paymentHistory = Array.isArray(user.b2c_transaction_history_details) ? user.b2c_transaction_history_details : [];

    return [...paymentHistory, historyEntry];
}