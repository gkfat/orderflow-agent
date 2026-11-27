/**
 * Extraction evaluation. Runs every case in eval/dataset.json through the production extractor, scores it against
 * the hand-written gold answer, and routes both through the default business rules.
 *
 * Usage: pnpm eval            (all cases)
 *        pnpm eval C01 C05    (selected cases)
 * Writes eval/runs/<timestamp>.json (raw, gitignored) and eval/REPORT.md (summary).
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import pg from 'pg';
import { z } from 'zod/v4';
import { DEFAULT_LLM_MODEL, extractRequest } from '../server/services/extract';
import type { ExtractUsage } from '../server/services/extract';
import { evaluateRules, hasErrors } from '../server/services/rules';
import type { ProductRule, RuleContext } from '../server/services/rules';
import type { Extraction } from '../shared/domain';

const CONCURRENCY = 4;

const GoldItem = z.object({ sku: z.string().nullable(), quantity: z.number(), requestedUnitPrice: z.number().nullable() });
const Gold = z.object({
    customer: z.object({ companyName: z.string(), contactName: z.string().nullable(), email: z.string().nullable() }),
    items: z.array(GoldItem),
    requestedDeliveryDate: z.string().nullable(),
    currency: z.enum(['TWD', 'USD']).nullable(),
});
const Dataset = z.object({
    version: z.number(),
    today: z.string(),
    cases: z.array(z.object({
        id: z.string(),
        category: z.string(),
        note: z.string(),
        mail: z.string(),
        expect: z.enum(['extract', 'schema_failure']),
        gold: Gold.nullable(),
    })),
});

type Case = z.infer<typeof Dataset>['cases'][number];
type GoldExtraction = z.infer<typeof Gold>;
type Route = 'pending_approval' | 'needs_review';

type FieldResult = { field: string; expected: unknown; actual: unknown; ok: boolean };

type CaseResult = {
    id: string;
    category: string;
    note: string;
    expect: Case['expect'];
    outcome: 'extracted' | 'schema_failure' | 'infrastructure_failure';
    reason: string | null;
    behaviourOk: boolean;
    fields: FieldResult[];
    exactMatch: boolean | null;
    goldRoute: Route | null;
    predictedRoute: Route | null;
    usage: ExtractUsage | null;
    /** Raw model output, kept so a run can be re-scored without calling the model again */
    extraction: Extraction | null;
};

function normalizeText(value: string | null): string | null {
    return value === null ? null : value.replace(/\s+/g, '').toLowerCase();
}

/** Field-by-field comparison; items are aligned by position (the extractor keeps the order of the mail). */
function scoreFields(gold: GoldExtraction, actual: Extraction): FieldResult[] {
    const text = (field: string, expected: string | null, value: string | null): FieldResult => ({
        field, expected, actual: value, ok: normalizeText(expected) === normalizeText(value),
    });
    const exact = (field: string, expected: unknown, value: unknown): FieldResult => ({
        field, expected, actual: value, ok: expected === value,
    });
    const fields: FieldResult[] = [
        text('customer.companyName', gold.customer.companyName, actual.customer.companyName),
        text('customer.contactName', gold.customer.contactName, actual.customer.contactName),
        text('customer.email', gold.customer.email, actual.customer.email),
        exact('requestedDeliveryDate', gold.requestedDeliveryDate, actual.requestedDeliveryDate),
        exact('currency', gold.currency, actual.currency),
        exact('items.count', gold.items.length, actual.items.length),
    ];

    gold.items.forEach((item, index) => {
        const predicted = actual.items[index];

        fields.push(
            // A null SKU is a valid answer; only an absent item counts as missing
            exact(`items[${index}].sku`, item.sku, predicted === undefined ? '(missing)' : predicted.sku),
            exact(`items[${index}].quantity`, item.quantity, predicted === undefined ? '(missing)' : predicted.quantity),
            exact(`items[${index}].requestedUnitPrice`, item.requestedUnitPrice, predicted === undefined ? '(missing)' : predicted.requestedUnitPrice),
        );
    });

    return fields;
}

function asExtraction(gold: GoldExtraction): Extraction {
    return {
        ...gold,
        items: gold.items.map((item) => ({ ...item, description: item.sku ?? '(gold)' })),
        notes: null,
    };
}

function route(extraction: Extraction, context: RuleContext): Route {
    return hasErrors(evaluateRules(extraction, context)) ? 'needs_review' : 'pending_approval';
}

async function loadRuleContext(today: string): Promise<RuleContext> {
    const connectionString = process.env.DATABASE_URL;

    if (!connectionString) throw new Error('DATABASE_URL is not set');

    const client = new pg.Client({ connectionString });

    await client.connect();

    try {
        const products = await client.query(
            'SELECT sku, name, list_price, max_discount_rate, moq, max_order_qty, lead_time_days, active FROM products',
        );
        const customers = await client.query('SELECT email FROM customers');

        // Default rule settings on purpose: results must not depend on what a manager toggled in the demo
        return {
            products: new Map<string, ProductRule>(products.rows.map((row) => [row.sku, {
                sku: row.sku,
                name: row.name,
                listPrice: Number(row.list_price),
                maxDiscountRate: Number(row.max_discount_rate),
                moq: row.moq,
                maxOrderQty: row.max_order_qty,
                leadTimeDays: row.lead_time_days,
                active: row.active,
            }])),
            knownCustomerEmails: new Set(customers.rows.map((row) => String(row.email).toLowerCase())),
            today,
        };
    } finally {
        await client.end();
    }
}

async function runCase(testCase: Case, today: string, model: string, context: RuleContext): Promise<CaseResult> {
    const result = await extractRequest(testCase.mail, today, model);
    const base = {
        id: testCase.id, category: testCase.category, note: testCase.note, expect: testCase.expect,
    };

    if (!result.ok) {
        return {
            ...base,
            outcome: result.failureType,
            reason: result.reason,
            behaviourOk: testCase.expect === 'schema_failure' && result.failureType === 'schema_failure',
            fields: [],
            exactMatch: null,
            goldRoute: null,
            predictedRoute: null,
            usage: result.usage,
            extraction: null,
        };
    }

    if (testCase.expect === 'schema_failure' || testCase.gold === null) {
        return {
            ...base,
            outcome: 'extracted',
            reason: 'extracted although the mail lacks required data',
            behaviourOk: false,
            fields: [],
            exactMatch: null,
            goldRoute: null,
            predictedRoute: route(result.extraction, context),
            usage: result.usage,
            extraction: result.extraction,
        };
    }

    const fields = scoreFields(testCase.gold, result.extraction);

    return {
        ...base,
        outcome: 'extracted',
        reason: null,
        behaviourOk: true,
        fields,
        exactMatch: fields.every((field) => field.ok),
        goldRoute: route(asExtraction(testCase.gold), context),
        predictedRoute: route(result.extraction, context),
        usage: result.usage,
        extraction: result.extraction,
    };
}

async function runAll<T, R>(items: T[], limit: number, worker: (item: T) => Promise<R>): Promise<R[]> {
    const results: R[] = new Array(items.length);
    let next = 0;

    async function lane(): Promise<void> {
        while (next < items.length) {
            const index = next++;
            const item = items[index] as T;

            results[index] = await worker(item);
            process.stdout.write('.');
        }
    }

    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, lane));
    process.stdout.write('\n');

    return results;
}

function percent(part: number, whole: number): string {
    return whole === 0 ? 'n/a' : `${((part / whole) * 100).toFixed(1)}%（${part}/${whole}）`;
}

function quantile(values: number[], q: number): number {
    const sorted = [...values].sort((a, b) => a - b);

    if (sorted.length === 0) return 0;

    return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] as number;
}

function summarize(results: CaseResult[]) {
    const extractCases = results.filter((result) => result.expect === 'extract');
    const extracted = extractCases.filter((result) => result.outcome === 'extracted');
    const failureCases = results.filter((result) => result.expect === 'schema_failure');
    const allFields = extracted.flatMap((result) => result.fields);
    const routed = extracted.filter((result) => result.goldRoute !== null);
    const usages = results.flatMap((result) => (result.usage && result.usage.inputTokens > 0 ? [result.usage] : []));
    const byField = new Map<string, { ok: number; total: number }>();

    for (const field of allFields) {
        const key = field.field.replace(/\[\d+\]/, '[]');
        const entry = byField.get(key) ?? { ok: 0, total: 0 };

        entry.total += 1;
        entry.ok += field.ok ? 1 : 0;
        byField.set(key, entry);
    }

    return {
        cases: results.length,
        extractCases: extractCases.length,
        schemaPass: { ok: extracted.length, total: extractCases.length },
        expectedFailuresCaught: { ok: failureCases.filter((result) => result.behaviourOk).length, total: failureCases.length },
        fieldAccuracy: { ok: allFields.filter((field) => field.ok).length, total: allFields.length },
        exactMatch: { ok: extracted.filter((result) => result.exactMatch).length, total: extracted.length },
        needsCorrection: { ok: extracted.filter((result) => !result.exactMatch).length, total: extracted.length },
        routeAgreement: { ok: routed.filter((result) => result.goldRoute === result.predictedRoute).length, total: routed.length },
        byField: [...byField.entries()].map(([field, entry]) => ({ field, ...entry })),
        infrastructureFailures: results.filter((result) => result.outcome === 'infrastructure_failure').length,
        tokens: {
            input: usages.reduce((sum, usage) => sum + usage.inputTokens, 0),
            output: usages.reduce((sum, usage) => sum + usage.outputTokens, 0),
        },
        latencyMs: {
            p50: quantile(usages.map((usage) => usage.latencyMs), 0.5),
            p95: quantile(usages.map((usage) => usage.latencyMs), 0.95),
        },
    };
}

function renderReport(meta: { model: string; today: string; startedAt: string; datasetVersion: number }, results: CaseResult[]): string {
    const s = summarize(results);
    const failures = results.filter((result) => !result.behaviourOk || result.exactMatch === false || (result.goldRoute !== null && result.goldRoute !== result.predictedRoute));
    const lines = [
        '# Evaluation Report — 擷取品質',
        '',
        '> 由 `pnpm eval` 自動產生，數字皆來自實際執行。原始紀錄在 `eval/runs/`（不進版控）。',
        '',
        '## 測試條件',
        '',
        `- 執行時間：${meta.startedAt}`,
        `- 模型：\`${meta.model}\``,
        `- 資料集：\`eval/dataset.json\` v${meta.datasetVersion}，${s.cases} 筆（需擷取 ${s.extractCases} 筆、預期格式錯誤 ${s.cases - s.extractCases} 筆），全部為模擬信件`,
        `- 基準日（解析相對日期）：${meta.today}`,
        '- 業務規則：預設設定（不套用 Demo 上主管調整過的規則），產品與客戶主檔取自資料庫',
        '- 樣本數小，數字只代表這份資料集，不代表正式環境表現',
        '',
        '## 指標',
        '',
        '| 指標 | 結果 | 定義 |',
        '|---|---|---|',
        `| Schema 通過率 | ${percent(s.schemaPass.ok, s.schemaPass.total)} | 應擷取的信件中，輸出通過格式驗證的比例 |`,
        `| 欄位正確率 | ${percent(s.fieldAccuracy.ok, s.fieldAccuracy.total)} | 客戶、聯絡人、Email、交期、幣別、品項數，以及每個品項的料號、數量、單價，與標準答案一致的比例 |`,
        `| 整筆完全正確 | ${percent(s.exactMatch.ok, s.exactMatch.total)} | 所有計分欄位都正確的信件比例 |`,
        `| 人工修正率 | ${percent(s.needsCorrection.ok, s.needsCorrection.total)} | 擷取成功但至少一個欄位需要人工修改的比例 |`,
        `| 分流一致率 | ${percent(s.routeAgreement.ok, s.routeAgreement.total)} | 依擷取結果跑規則，送主管核准／轉人工的判斷與用標準答案跑規則一致的比例 |`,
        `| 缺資料信件判定 | ${percent(s.expectedFailuresCaught.ok, s.expectedFailuresCaught.total)} | 沒有數量或品項的信件，正確判為格式錯誤而不是硬擷取的比例 |`,
        `| 外部服務失敗 | ${s.infrastructureFailures} 次 | API 逾時或錯誤 |`,
        `| Token 用量 | 輸入 ${s.tokens.input.toLocaleString('en-US')}／輸出 ${s.tokens.output.toLocaleString('en-US')} | 全部案例合計 |`,
        `| 延遲 | p50 ${(s.latencyMs.p50 / 1000).toFixed(1)} 秒／p95 ${(s.latencyMs.p95 / 1000).toFixed(1)} 秒 | 單次擷取呼叫，含 SDK 重試 |`,
        '',
        '### 各欄位正確率',
        '',
        '| 欄位 | 正確率 |',
        '|---|---|',
        ...s.byField.map((entry) => `| \`${entry.field}\` | ${percent(entry.ok, entry.total)} |`),
        '',
        '## 失敗與不一致案例',
        '',
    ];

    if (failures.length === 0) {
        lines.push('（無）');
    }

    for (const result of failures) {
        lines.push(`### ${result.id} · ${result.category}`, '', `${result.note}`, '');

        if (!result.behaviourOk) lines.push(`- 行為不符：預期 \`${result.expect}\`，實際 \`${result.outcome}\`${result.reason ? `（${result.reason}）` : ''}`);

        for (const field of result.fields.filter((item) => !item.ok)) {
            lines.push(`- \`${field.field}\`：預期 \`${JSON.stringify(field.expected)}\`，實際 \`${JSON.stringify(field.actual)}\``);
        }

        if (result.goldRoute !== null && result.goldRoute !== result.predictedRoute) {
            lines.push(`- 分流不一致：標準答案應為 \`${result.goldRoute}\`，擷取結果為 \`${result.predictedRoute}\``);
        }

        lines.push('');
    }

    return `${lines.join('\n')}\n`;
}

async function main(): Promise<void> {
    const dataset = Dataset.parse(JSON.parse(readFileSync('eval/dataset.json', 'utf8')));
    const only = new Set(process.argv.slice(2));
    const cases = only.size === 0 ? dataset.cases : dataset.cases.filter((testCase) => only.has(testCase.id));
    const model = process.env.NUXT_LLM_MODEL?.trim() || DEFAULT_LLM_MODEL;
    const startedAt = new Date().toISOString();
    const context = await loadRuleContext(dataset.today);

    console.log(`Running ${cases.length} cases on ${model} …`);

    const results = await runAll(cases, CONCURRENCY, (testCase) => runCase(testCase, dataset.today, model, context));
    const meta = { model, today: dataset.today, startedAt, datasetVersion: dataset.version };

    mkdirSync('eval/runs', { recursive: true });
    writeFileSync(`eval/runs/${startedAt.replace(/[:.]/g, '-')}.json`, `${JSON.stringify({ meta, summary: summarize(results), results }, null, 2)}\n`);

    // The report only describes a full run; a partial run must not overwrite it
    if (only.size === 0) writeFileSync('eval/REPORT.md', renderReport(meta, results));

    console.log(JSON.stringify(summarize(results), null, 2));
}

main().catch((error: unknown) => {
    console.error('[eval] failed:', error);
    process.exitCode = 1;
});
