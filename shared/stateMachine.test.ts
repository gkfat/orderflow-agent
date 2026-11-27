import {
    describe,
    expect,
    it,
} from 'vitest';
import {
    canTransition,
    isTerminal,
} from './stateMachine';

describe('state machine', () => {
    it('allows the happy path', () => {
        expect(canTransition('received', 'extracted')).toBe(true);
        expect(canTransition('extracted', 'validated')).toBe(true);
        expect(canTransition('validated', 'pending_approval')).toBe(true);
        expect(canTransition('pending_approval', 'approved')).toBe(true);
    });

    it('never leaves a terminal state', () => {
        expect(isTerminal('approved')).toBe(true);
        expect(isTerminal('rejected')).toBe(true);
        expect(canTransition('approved', 'rejected')).toBe(false);
        expect(canTransition('rejected', 'pending_approval')).toBe(false);
    });

    it('cannot skip approval', () => {
        expect(canTransition('validated', 'approved')).toBe(false);
        expect(canTransition('needs_review', 'approved')).toBe(false);
    });

    it('allows manual retry only from failed', () => {
        expect(canTransition('failed', 'received')).toBe(true);
        expect(canTransition('needs_review', 'received')).toBe(false);
    });
});
