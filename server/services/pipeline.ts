import {
    and,
    eq,
    inArray,
    sql,
} from 'drizzle-orm';
import type { Database } from '../db/client';
import {
    customers,
    products,
    requests,
} from '../db/schema';
import { extractRequest } from './extract';
import { loadRuleSettings } from './ruleSettings';
import {
    evaluateRules,
    hasErrors,
} from './rules';
import type {
    ProductRule,
    RuleContext,
} from './rules';
import {
    transition,
    writeAudit,
} from './requestStore';
import type { Actor } from './requestStore';
import type {
    Extraction,
    RequestStatus,
} from '../../shared/domain';

const BUSINESS_TIME_ZONE = 'Asia/Taipei';
const SYSTEM: Actor = { type: 'system' };

export function businessToday(now: Date = new Date()): string {
    // en-CA formats as YYYY-MM-DD
    return new Intl.DateTimeFormat('en-CA', { timeZone: BUSINESS_TIME_ZONE }).format(now);
}

/** Customer master id for the extracted email, or null when the sender is not a known customer. */
export async function resolveCustomerId(db: Database, extraction: Extraction): Promise<string | null> {
    const email = extraction.customer.email?.toLowerCase() ?? null;

    if (email === null) return null;

    const [row] = await db.select({ id: customers.id }).from(customers).where(eq(sql`lower(${customers.email})`, email));

    return row?.id ?? null;
}

export async function loadRuleContext(db: Database, extraction: Extraction): Promise<RuleContext> {
    const skus = [...new Set(extraction.items.flatMap((item) => (item.sku === null ? [] : [item.sku])))];
    const productRows = skus.length === 0
        ? []
        : await db.select().from(products).where(inArray(products.sku, skus));
    const email = extraction.customer.email?.toLowerCase() ?? null;
    const customerRows = email === null
        ? []
        : await db.select({ email: customers.email }).from(customers).where(eq(sql`lower(${customers.email})`, email));

    return {
        products: new Map<string, ProductRule>(productRows.map((row) => [row.sku, row])),
        knownCustomerEmails: new Set(customerRows.map((row) => row.email.toLowerCase())),
        today: businessToday(),
        settings: await loadRuleSettings(db),
    };
}

/**
 * Runs rules against an extraction that is currently in `from` (extracted or needs_review).
 * On errors the request goes to / stays in needs_review; otherwise it moves to pending_approval.
 */
export async function applyRules(
    db: Database,
    requestId: string,
    from: Extract<RequestStatus, 'extracted' | 'needs_review'>,
    extraction: Extraction,
    actor: Actor,
): Promise<RequestStatus> {
    const violations = evaluateRules(extraction, await loadRuleContext(db, extraction));
    const customerId = await resolveCustomerId(db, extraction);

    if (hasErrors(violations)) {
        if (from === 'needs_review') {
            await db.update(requests)
                .set({ extraction, violations, customerId, failureType: 'business_logic_failure', updatedAt: sql`now()` })
                .where(and(eq(requests.id, requestId), eq(requests.status, 'needs_review')));
            await writeAudit(db, {
                requestId, actor, action: 'rules_failed', failureType: 'business_logic_failure', detail: { violations },
            });

            return 'needs_review';
        }

        const moved = await transition(db, {
            requestId,
            from,
            to: 'needs_review',
            actor,
            action: 'rules_failed',
            failureType: 'business_logic_failure',
            patch: { violations, customerId, failureType: 'business_logic_failure', failureReason: null },
            detail: { violations },
        });

        return moved ? 'needs_review' : from;
    }

    const validated = await transition(db, {
        requestId,
        from,
        to: 'validated',
        actor,
        action: 'rules_passed',
        patch: { extraction, violations, customerId, failureType: null, failureReason: null },
        detail: { warnings: violations },
    });

    if (!validated) return from;

    await transition(db, {
        requestId,
        from: 'validated',
        to: 'pending_approval',
        actor: SYSTEM,
        action: 'approval_item_created',
    });

    return 'pending_approval';
}

/** Processes a request that is in `received`: extract → schema → rules → pending approval. */
export async function processRequest(db: Database, requestId: string, model: string): Promise<RequestStatus> {
    const [request] = await db.select().from(requests).where(eq(requests.id, requestId));

    if (!request) throw new Error(`Request ${requestId} not found`);
    if (request.status !== 'received') return request.status;

    const attempts = request.attempts + 1;
    const result = await extractRequest(request.rawText, businessToday(), model);

    if (!result.ok) {
        const to = result.failureType === 'infrastructure_failure' ? 'failed' : 'needs_review';
        const moved = await transition(db, {
            requestId,
            from: 'received',
            to,
            actor: SYSTEM,
            action: 'llm_extract_failed',
            failureType: result.failureType,
            patch: { attempts, failureType: result.failureType, failureReason: result.reason },
            detail: { reason: result.reason, usage: result.usage },
        });

        return moved ? to : 'received';
    }

    const extracted = await transition(db, {
        requestId,
        from: 'received',
        to: 'extracted',
        actor: SYSTEM,
        action: 'llm_extracted',
        patch: { attempts, extraction: result.extraction, failureType: null, failureReason: null },
        detail: { usage: result.usage },
    });

    if (!extracted) return 'received';

    return applyRules(db, requestId, 'extracted', result.extraction, SYSTEM);
}
