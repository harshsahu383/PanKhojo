import { z } from "zod";

// Prevent accidentally copying full identity numbers into plain-text notes or customer messages.
export const note = z.string().trim().max(500).refine(value =>
    !/(?:^|\D)\d{4}[ -]?\d{4}[ -]?\d{4}(?:\D|$)|[A-Z]{5}\d{4}[A-Z]/i.test(value),
    "Remove any Aadhaar or PAN number from the message."
);

export const customerSchema = z.object({
  fullName: z.string().trim().min(2).max(150), email: z.string().trim().email().max(255),
  phone: z.string().trim().regex(/^[6-9][0-9]{9}$/), aadhaarNumber: z.string().regex(/^[0-9]{12}$/),
  dateOfBirth: z.iso.date().or(z.literal('')).optional().default(''), fatherName: z.string().trim().max(150).optional().default(''),
  city: z.string().trim().max(100).optional().default(''), state: z.string().trim().max(100).optional().default(''),
  consent: z.literal(true), consentDetails: z.object({
    privacyAccepted: z.literal(true), termsAccepted: z.literal(true),
    privacyVersion: z.literal("1.0"), termsVersion: z.literal("1.0")
  }).strict()
}).strict();
