import {
  BusinessRuleViolation,
  NotFound,
} from '../../../common/errors/domain-error.js';
import {
  isValidCombination,
  type ChartDraft,
  type SavedChart,
} from '../domain/chart.js';
import { ChartRepository } from './ports.js';

/** «Mis gráficas»: cada persona guarda, edita y borra las suyas; las de otra no existen para ella. */
export class ChartsService {
  constructor(
    private readonly repository: ChartRepository,
    private readonly now: () => Date = () => new Date(),
  ) {}

  list(ownerId: string) {
    return this.repository.listByOwner(ownerId);
  }

  async create(ownerId: string, draft: ChartDraft) {
    assertCombination(draft);
    return this.repository.create(ownerId, draft, this.now());
  }

  async update(ownerId: string, id: string, changes: Partial<ChartDraft>) {
    const chart = await this.owned(ownerId, id);
    const draft: ChartDraft = {
      name: changes.name ?? chart.name,
      metric: changes.metric ?? chart.metric,
      dimension: changes.dimension ?? chart.dimension,
      chartType: changes.chartType ?? chart.chartType,
    };
    assertCombination(draft);
    return this.repository.update(id, draft, this.now());
  }

  async remove(ownerId: string, id: string) {
    await this.owned(ownerId, id);
    await this.repository.delete(id);
  }

  private async owned(ownerId: string, id: string): Promise<SavedChart> {
    const chart = await this.repository.findOwned(ownerId, id);
    if (!chart) throw new NotFound('La gráfica no existe.', 'CHART_NOT_FOUND');
    return chart;
  }
}

function assertCombination(draft: ChartDraft) {
  if (!isValidCombination(draft.metric, draft.dimension))
    throw new BusinessRuleViolation(
      'Esa agrupación no está disponible para la métrica elegida.',
      'CHART_INVALID_DIMENSION',
      { metric: draft.metric, dimension: draft.dimension },
    );
}
