/** Typed calculator errors. The engine never throws these to callers; it returns them in a `Result`. */
export type CalcErrorKind =
  | 'empty'
  | 'syntax'
  | 'unknown-identifier'
  | 'wrong-arity'
  | 'division-by-zero'
  | 'domain'
  | 'overflow';

export interface CalcError {
  readonly kind: CalcErrorKind;
  /** Short, teacher-readable message suitable for display. */
  readonly message: string;
  /** Character offset in the source expression, when known. */
  readonly position?: number;
}

/** Internal control-flow exception. Caught at the public API boundary and converted to a `CalcError`. */
export class CalcFailure extends Error {
  constructor(readonly calcError: CalcError) {
    super(calcError.message);
    this.name = 'CalcFailure';
  }
}

export function fail(kind: CalcErrorKind, message: string, position?: number): never {
  throw new CalcFailure(position === undefined ? { kind, message } : { kind, message, position });
}
