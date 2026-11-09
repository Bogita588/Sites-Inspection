/**
 * Workflows are config, not code (Engineering Rule 1). A workflow lists which
 * status may move to which, and the permission needed for each move. When
 * PLENG changes a rule, edit the config file, not the service.
 */
export type TransitionMap<S extends string, P extends string> = {
  readonly [From in S]?: { readonly [To in S]?: P };
};

export interface WorkflowConfig<S extends string, P extends string> {
  readonly initial: S;
  readonly transitions: TransitionMap<S, P>;
}

/** The permission needed to move from `from` to `to`, or null when the move is not allowed. */
export function requiredPermission<S extends string, P extends string>(
  config: WorkflowConfig<S, P>,
  from: S,
  to: S,
): P | null {
  return config.transitions[from]?.[to] ?? null;
}

export function allowedTransitions<S extends string, P extends string>(
  config: WorkflowConfig<S, P>,
  from: S,
): S[] {
  return Object.keys(config.transitions[from] ?? {}) as S[];
}
