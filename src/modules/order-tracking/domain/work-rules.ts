export type WorkState = 'RECEIVED' | 'IN_PRODUCTION' | 'READY' | 'DELIVERED';

export interface WorkProblem {
  code: 'WORK_ALREADY_DONE' | 'WORK_HAS_DISC' | 'ORDER_NEEDS_A_WORK';
  message: string;
}

/** Un trabajo se cambia hasta que está Listo: después la pieza ya se hizo (Sara, 23-dic-2026). */
export function findEditProblem(state: WorkState): WorkProblem | null {
  return state === 'READY' || state === 'DELIVERED'
    ? {
        code: 'WORK_ALREADY_DONE',
        message:
          'Ese trabajo ya está listo: Camila lo devuelve a producción, o agrega un trabajo nuevo.',
      }
    : null;
}

/** Quitar pide además que no tenga disco (se perdería ese consumo) y que la orden no quede vacía. */
export function findRemoveProblem(work: {
  state: WorkState;
  /** Piezas ya asociadas a un disco. */
  withDisc: number;
  /** Trabajos de la orden, contando este. */
  works: number;
}): WorkProblem | null {
  if (work.withDisc > 0) {
    return {
      code: 'WORK_HAS_DISC',
      message:
        'Ese trabajo ya tiene un disco asociado: Camila revierte la verificación antes de quitarlo.',
    };
  }
  if (work.works === 1) {
    return {
      code: 'ORDER_NEEDS_A_WORK',
      message: 'Es el único trabajo de la orden: cancela la orden completa.',
    };
  }
  return findEditProblem(work.state);
}
