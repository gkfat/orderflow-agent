import { z } from 'zod/v4';

export const REQUEST_STATUSES = [
    'received',
    'extracted',
    'validated',
    'pending_approval',
    'approved',
    'rejected',
    'needs_review',
    'failed',
] as const;

export type RequestStatus = typeof REQUEST_STATUSES[number];

export const USER_ROLES = ['sales', 'approver'] as const;

export type UserRole = typeof USER_ROLES[number];

export const FAILURE_TYPES = [
    'schema_failure',
    'business_logic_failure',
    'authorization_failure',
    'infrastructure_failure',
] as const;

export type FailureType = typeof FAILURE_TYPES[number];

export const CURRENCIES = ['TWD', 'USD'] as const;

/**
 * Shape the LLM is asked to produce (structured output).
 * Kept loose on purpose: range / format checks live in ExtractionSchema so that
 * a model that returns well-formed JSON with bad values is counted as a Schema Failure.
 */
export const ExtractionOutputSchema = z.object({
    customer: z.object({
        companyName: z.string(),
        contactName: z.string().nullable(),
        email: z.string().nullable(),
    }),
    items: z.array(z.object({
        sku: z.string().nullable(),
        description: z.string(),
        quantity: z.number(),
        requestedUnitPrice: z.number().nullable(),
    })),
    requestedDeliveryDate: z.string().nullable(),
    currency: z.enum(CURRENCIES).nullable(),
    notes: z.string().nullable(),
});

export type ExtractionOutput = z.infer<typeof ExtractionOutputSchema>;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Runtime validation applied to every extraction (LLM output or human correction). See docs/domain.md §1. */
export const ExtractionSchema = z.object({
    customer: z.object({
        companyName: z.string().trim().min(1).max(200),
        contactName: z.string().trim().max(100).nullable(),
        email: z.email().nullable(),
    }),
    items: z.array(z.object({
        sku: z.string().trim().min(1).max(64).nullable(),
        description: z.string().trim().min(1).max(300),
        quantity: z.number().int().positive().max(1_000_000),
        requestedUnitPrice: z.number().nonnegative().max(100_000_000).nullable(),
    })).min(1).max(50),
    requestedDeliveryDate: z.string()
        .regex(ISO_DATE)
        .refine((value) => !Number.isNaN(Date.parse(`${value}T00:00:00Z`)), 'invalid calendar date')
        .nullable(),
    currency: z.enum(CURRENCIES).nullable(),
    notes: z.string().max(1000).nullable(),
});

export type Extraction = z.infer<typeof ExtractionSchema>;

export type RuleLevel = 'error' | 'warning';

export type RuleViolation = {
    ruleId: string;
    level: RuleLevel;
    itemIndex: number | null;
    message: string;
};
