import type {
    Extraction,
    RuleViolation,
} from '../../shared/domain';
import { findRule } from '../../shared/rules';
import type { RuleSetting } from '../../shared/rules';

export type ProductRule = {
    sku: string;
    name: string;
    listPrice: number;
    maxDiscountRate: number;
    moq: number;
    maxOrderQty: number;
    leadTimeDays: number;
    active: boolean;
};

export type RuleContext = {
    products: ReadonlyMap<string, ProductRule>;
    knownCustomerEmails: ReadonlySet<string>;
    /** Today as YYYY-MM-DD in the business time zone */
    today: string;
    /** Manager overrides by rule id; missing entries use the catalog defaults */
    settings?: ReadonlyMap<string, RuleSetting>;
};

const DAY_MS = 24 * 60 * 60 * 1000;

function addDays(isoDate: string, days: number): string {
    const time = Date.parse(`${isoDate}T00:00:00Z`) + days * DAY_MS;

    return new Date(time).toISOString().slice(0, 10);
}

function floorPrice(product: ProductRule): number {
    return Math.round(product.listPrice * (1 - product.maxDiscountRate) * 100) / 100;
}

function checkItem(
    item: Extraction['items'][number],
    itemIndex: number,
    extraction: Extraction,
    context: RuleContext,
): RuleViolation[] {
    if (item.sku === null) {
        return [{
            ruleId: 'BR-02', level: 'error', itemIndex, message: `「${item.description}」沒有料號，請指定對應的料號`,
        }];
    }

    const product = context.products.get(item.sku);

    if (!product || !product.active) {
        return [{
            ruleId: 'BR-01', level: 'error', itemIndex, message: `料號 ${item.sku} 不存在或已停售`,
        }];
    }

    const violations: RuleViolation[] = [];

    if (item.quantity < product.moq) {
        violations.push({
            ruleId: 'BR-03', level: 'error', itemIndex, message: `${item.sku} 數量 ${item.quantity} 低於最低訂購量 ${product.moq}`,
        });
    }

    if (item.quantity > product.maxOrderQty) {
        violations.push({
            ruleId: 'BR-04', level: 'error', itemIndex, message: `${item.sku} 數量 ${item.quantity} 超過單筆上限 ${product.maxOrderQty}`,
        });
    }

    const floor = floorPrice(product);

    if (item.requestedUnitPrice !== null && item.requestedUnitPrice < floor) {
        violations.push({
            ruleId: 'BR-05', level: 'error', itemIndex, message: `${item.sku} 指定單價 ${item.requestedUnitPrice} 低於價格底線 ${floor}`,
        });
    }

    if (extraction.requestedDeliveryDate !== null) {
        const earliest = addDays(context.today, product.leadTimeDays);

        if (extraction.requestedDeliveryDate < earliest) {
            violations.push({
                ruleId: 'BR-06', level: 'warning', itemIndex, message: `${item.sku} 需求交期早於可交貨日 ${earliest}（急單）`,
            });
        }
    }

    return violations;
}

/** Deterministic business rules (docs/domain.md §2). The LLM never decides these. */
export const PRICE_LIST_CURRENCY = 'TWD';

/** Applies manager settings: drops disabled rules and sets the configured level. Locked rules are never changed. */
function applySettings(violations: RuleViolation[], settings: ReadonlyMap<string, RuleSetting> | undefined): RuleViolation[] {
    if (!settings) return violations;

    return violations.flatMap((violation) => {
        const setting = settings.get(violation.ruleId);

        if (!setting || findRule(violation.ruleId)?.locked) return [violation];
        if (!setting.enabled) return [];

        return [{ ...violation, level: setting.level }];
    });
}

export function evaluateRules(extraction: Extraction, context: RuleContext): RuleViolation[] {
    return applySettings(evaluateDefaultRules(extraction, context), context.settings);
}

function evaluateDefaultRules(extraction: Extraction, context: RuleContext): RuleViolation[] {
    // Prices in the master data are TWD only; any other currency cannot be compared or quoted automatically
    if (extraction.currency !== null && extraction.currency !== PRICE_LIST_CURRENCY) {
        return [{
            ruleId: 'BR-08', level: 'error', itemIndex: null, message: `幣別 ${extraction.currency} 不在價目表（僅 ${PRICE_LIST_CURRENCY}），需人工換算後改為 ${PRICE_LIST_CURRENCY}`,
        }];
    }

    const itemViolations = extraction.items.flatMap((item, index) => checkItem(item, index, extraction, context));
    const email = extraction.customer.email?.toLowerCase() ?? null;
    const isKnownCustomer = email !== null && context.knownCustomerEmails.has(email);

    if (isKnownCustomer) return itemViolations;

    return [
        ...itemViolations,
        {
            ruleId: 'BR-07', level: 'warning', itemIndex: null, message: '客戶 Email 不在客戶主檔（新客戶）',
        },
    ];
}

export function hasErrors(violations: readonly RuleViolation[]): boolean {
    return violations.some((violation) => violation.level === 'error');
}

export type PricedLine = {
    sku: string;
    name: string;
    quantity: number;
    unitPrice: number;
    amount: number;
};

/** Prices each line at the requested price if given (already checked against the floor), else list price. */
export function priceLines(extraction: Extraction, products: ReadonlyMap<string, ProductRule>): PricedLine[] {
    return extraction.items.map((item) => {
        const product = item.sku === null ? undefined : products.get(item.sku);

        if (!product) {
            throw new Error(`Cannot price item without a valid product: ${item.sku ?? item.description}`);
        }

        const unitPrice = item.requestedUnitPrice ?? product.listPrice;

        return {
            sku: product.sku,
            name: product.name,
            quantity: item.quantity,
            unitPrice,
            amount: Math.round(unitPrice * item.quantity * 100) / 100,
        };
    });
}
