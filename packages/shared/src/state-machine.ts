import type { TransitionMap } from "./statuses.js";

export class IllegalTransitionError extends Error {
  constructor(
    public readonly from: string,
    public readonly to: string,
  ) {
    super(`Illegal transition: ${from} -> ${to}`);
    this.name = "IllegalTransitionError";
  }
}

export function canTransition<S extends string>(current: S, next: S, map: TransitionMap<S>): boolean {
  return map[current]?.includes(next) ?? false;
}

export function transition<S extends string>(current: S, next: S, map: TransitionMap<S>): S {
  if (!canTransition(current, next, map)) throw new IllegalTransitionError(current, next);
  return next;
}

export function isTerminal<S extends string>(status: S, map: TransitionMap<S>): boolean {
  return (map[status]?.length ?? 0) === 0;
}