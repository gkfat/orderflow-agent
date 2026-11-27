import {
    describe,
    expect,
    it,
} from 'vitest';
import {
    evaluateRules,
    hasErrors,
    priceLines,
} from './rules';
import type {
    ProductRule,
    RuleContext,
} from './rules';
import type { Extraction } from '../../shared/domain';

const bolt: ProductRule = {
    sku: 'BLT-M8-30',
    name: 'M8x30 六角螺栓',
    listPrice: 2.5,
    maxDiscountRate: 0.1,
    moq: 100,
    maxOrderQty: 50_000,
    leadTimeDays: 7,
    active: true,
};

const context: RuleContext = {
    products: new Map([[bolt.sku, bolt], ['OLD-1', { ...bolt, sku: 'OLD-1', active: false }]]),
    knownCustomerEmails: new Set(['buyer@known.example']),
    today: '2026-11-27',
};

function extraction(overrides: Partial<Extraction['items'][number]> = {}, rest: Partial<Extraction> = {}): Extraction {
    return {
        customer: { companyName: '測試公司', contactName: null, email: 'buyer@known.example' },
        items: [{
            sku: 'BLT-M8-30', description: 'M8 螺栓', quantity: 500, requestedUnitPrice: null, ...overrides,
        }],
        requestedDeliveryDate: null,
        currency: null,
        notes: null,
        ...rest,
    };
}

function ruleIds(input: Extraction): string[] {
    return evaluateRules(input, context).map((violation) => violation.ruleId);
}

describe('evaluateRules', () => {
    it('passes a valid request from a known customer', () => {
        expect(evaluateRules(extraction(), context)).toEqual([]);
    });

    it('BR-01: unknown or inactive SKU is an error', () => {
        expect(ruleIds(extraction({ sku: 'NOPE' }))).toEqual(['BR-01']);
        expect(ruleIds(extraction({ sku: 'OLD-1' }))).toEqual(['BR-01']);
    });

    it('BR-02: missing SKU is an error', () => {
        expect(ruleIds(extraction({ sku: null }))).toEqual(['BR-02']);
    });

    it('BR-03 / BR-04: quantity outside MOQ and max', () => {
        expect(ruleIds(extraction({ quantity: 99 }))).toEqual(['BR-03']);
        expect(ruleIds(extraction({ quantity: 100 }))).toEqual([]);
        expect(ruleIds(extraction({ quantity: 50_001 }))).toEqual(['BR-04']);
    });

    it('BR-05: requested price below floor (list × (1 − max discount))', () => {
        expect(ruleIds(extraction({ requestedUnitPrice: 2.24 }))).toEqual(['BR-05']);
        expect(ruleIds(extraction({ requestedUnitPrice: 2.25 }))).toEqual([]);
    });

    it('BR-06: delivery earlier than lead time is a warning only', () => {
        const violations = evaluateRules(extraction({}, { requestedDeliveryDate: '2026-12-03' }), context);

        expect(violations.map((violation) => violation.ruleId)).toEqual(['BR-06']);
        expect(hasErrors(violations)).toBe(false);
        expect(ruleIds(extraction({}, { requestedDeliveryDate: '2026-12-04' }))).toEqual([]);
    });

    it('BR-07: unknown or missing customer email is a warning', () => {
        const unknown = extraction({}, { customer: { companyName: 'X', contactName: null, email: 'new@x.example' } });
        const missing = extraction({}, { customer: { companyName: 'X', contactName: null, email: null } });

        expect(ruleIds(unknown)).toEqual(['BR-07']);
        expect(ruleIds(missing)).toEqual(['BR-07']);
    });

    it('BR-08: non-TWD currency is an error and skips price checks against TWD floors', () => {
        expect(ruleIds(extraction({ requestedUnitPrice: 1 }, { currency: 'USD' }))).toEqual(['BR-08']);
        expect(ruleIds(extraction({}, { currency: 'TWD' }))).toEqual([]);
        expect(ruleIds(extraction({}, { currency: null }))).toEqual([]);
    });

    it('matches customer email case-insensitively', () => {
        const upper = extraction({}, { customer: { companyName: 'X', contactName: null, email: 'Buyer@Known.Example' } });

        expect(ruleIds(upper)).toEqual([]);
    });
});

describe('evaluateRules with manager settings', () => {
    it('drops a disabled rule', () => {
        const settings = new Map([['BR-03', { enabled: false, level: 'error' as const }]]);

        expect(evaluateRules(extraction({ quantity: 99 }), { ...context, settings })).toEqual([]);
    });

    it('downgrades a rule to a warning so the request can still reach approval', () => {
        const settings = new Map([['BR-05', { enabled: true, level: 'warning' as const }]]);
        const violations = evaluateRules(extraction({ requestedUnitPrice: 1 }), { ...context, settings });

        expect(violations.map((violation) => [violation.ruleId, violation.level])).toEqual([['BR-05', 'warning']]);
        expect(hasErrors(violations)).toBe(false);
    });

    it('can raise a warning to a blocking error', () => {
        const settings = new Map([['BR-07', { enabled: true, level: 'error' as const }]]);
        const unknown = extraction({}, { customer: { companyName: 'X', contactName: null, email: 'new@x.example' } });

        expect(hasErrors(evaluateRules(unknown, { ...context, settings }))).toBe(true);
    });

    it('never relaxes locked rules, whatever is stored', () => {
        const settings = new Map([
            ['BR-01', { enabled: false, level: 'warning' as const }],
            ['BR-08', { enabled: false, level: 'warning' as const }],
        ]);

        expect(evaluateRules(extraction({ sku: 'NOPE' }), { ...context, settings })[0]).toMatchObject({ ruleId: 'BR-01', level: 'error' });
        expect(evaluateRules(extraction({}, { currency: 'USD' }), { ...context, settings })[0]).toMatchObject({ ruleId: 'BR-08', level: 'error' });
    });
});

describe('priceLines', () => {
    it('uses requested price when present, list price otherwise', () => {
        expect(priceLines(extraction({ requestedUnitPrice: 2.3 }), context.products)[0]?.amount).toBe(1150);
        expect(priceLines(extraction(), context.products)[0]?.amount).toBe(1250);
    });

    it('refuses to price an item without a product', () => {
        expect(() => priceLines(extraction({ sku: null }), context.products)).toThrow();
    });
});
