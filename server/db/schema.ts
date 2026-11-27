import { sql } from 'drizzle-orm';
import {
    bigserial,
    boolean,
    index,
    integer,
    jsonb,
    numeric,
    pgEnum,
    pgTable,
    text,
    timestamp,
    uuid,
} from 'drizzle-orm/pg-core';
import {
    FAILURE_TYPES,
    REQUEST_STATUSES,
    USER_ROLES,
} from '../../shared/domain';
import type {
    Extraction,
    RuleViolation,
} from '../../shared/domain';

export const requestStatusEnum = pgEnum('request_status', REQUEST_STATUSES);
export const userRoleEnum = pgEnum('user_role', USER_ROLES);
export const failureTypeEnum = pgEnum('failure_type', FAILURE_TYPES);
export const ruleLevelEnum = pgEnum('rule_level', ['error', 'warning']);

export const products = pgTable('products', {
    sku: text('sku').primaryKey(),
    name: text('name').notNull(),
    unit: text('unit').notNull(),
    listPrice: numeric('list_price', { precision: 12, scale: 2, mode: 'number' }).notNull(),
    maxDiscountRate: numeric('max_discount_rate', { precision: 4, scale: 3, mode: 'number' }).notNull(),
    moq: integer('moq').notNull(),
    maxOrderQty: integer('max_order_qty').notNull(),
    leadTimeDays: integer('lead_time_days').notNull(),
    active: boolean('active').notNull().default(true),
});

export const users = pgTable('users', {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    role: userRoleEnum('role').notNull(),
});

export const customers = pgTable('customers', {
    id: uuid('id').primaryKey().defaultRandom(),
    companyName: text('company_name').notNull(),
    // One customer record per email, so the same buyer cannot exist twice under different owners
    email: text('email').notNull().unique(),
    contactName: text('contact_name'),
    phone: text('phone'),
    notes: text('notes'),
    // Exactly one responsible sales rep; null = not yet assigned by a manager
    ownerId: uuid('owner_id').references(() => users.id),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index('customers_owner_id_idx').on(table.ownerId)]);

export const requests = pgTable('requests', {
    id: uuid('id').primaryKey().defaultRandom(),
    // Idempotency key: one row per source message, enforced by the database
    sourceId: text('source_id').notNull().unique(),
    channel: text('channel').notNull(),
    rawText: text('raw_text').notNull(),
    status: requestStatusEnum('status').notNull().default('received'),
    extraction: jsonb('extraction').$type<Extraction>(),
    violations: jsonb('violations').$type<RuleViolation[]>(),
    failureType: failureTypeEnum('failure_type'),
    failureReason: text('failure_reason'),
    attempts: integer('attempts').notNull().default(0),
    // Resolved from the extracted email against the customer master; drives who may see the request
    customerId: uuid('customer_id').references(() => customers.id),
    submitterIp: text('submitter_ip'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
    index('requests_status_idx').on(table.status),
    index('requests_created_at_idx').on(table.createdAt),
    index('requests_submitter_ip_created_at_idx').on(table.submitterIp, table.createdAt),
    index('requests_customer_id_idx').on(table.customerId),
]);

export type QuoteLine = {
    sku: string;
    name: string;
    quantity: number;
    unitPrice: number;
    amount: number;
};

export const quotes = pgTable('quotes', {
    id: uuid('id').primaryKey().defaultRandom(),
    // One formal quote per request, enforced by the database
    requestId: uuid('request_id').notNull().unique().references(() => requests.id),
    quoteNo: text('quote_no').notNull().unique().default(sql`'Q-' || to_char(now(), 'YYYYMMDD') || '-' || substr(md5(random()::text), 1, 6)`),
    customerName: text('customer_name').notNull(),
    currency: text('currency').notNull(),
    totalAmount: numeric('total_amount', { precision: 14, scale: 2, mode: 'number' }).notNull(),
    lines: jsonb('lines').$type<QuoteLine[]>().notNull(),
    approvedBy: uuid('approved_by').notNull().references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const auditLogs = pgTable('audit_logs', {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    requestId: uuid('request_id').references(() => requests.id),
    actorType: text('actor_type').notNull(),
    actorId: uuid('actor_id').references(() => users.id),
    action: text('action').notNull(),
    fromStatus: requestStatusEnum('from_status'),
    toStatus: requestStatusEnum('to_status'),
    failureType: failureTypeEnum('failure_type'),
    detail: jsonb('detail').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index('audit_logs_request_id_idx').on(table.requestId, table.id)]);

/** Manager overrides of business rules; a rule without a row uses its catalog default (shared/rules.ts). */
export const ruleSettings = pgTable('rule_settings', {
    ruleId: text('rule_id').primaryKey(),
    enabled: boolean('enabled').notNull(),
    level: ruleLevelEnum('level').notNull(),
    // Optimistic lock: an update must name the version it was based on
    version: integer('version').notNull().default(1),
    updatedBy: uuid('updated_by').references(() => users.id),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});
