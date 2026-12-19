import { z } from 'zod';
import {
  ALL_CHART_DIMENSIONS,
  CHART_METRICS,
  CHART_TYPES,
} from '../domain/chart.js';

/** Que la agrupación sea de la métrica lo valida el servicio (también al editar solo una de las dos). */
const fields = {
  name: z.string().trim().min(1).max(60),
  metric: z.enum(CHART_METRICS),
  dimension: z.enum(ALL_CHART_DIMENSIONS),
  chartType: z.enum(CHART_TYPES),
};

export const createChartSchema = z.object(fields);
export type CreateChartDto = z.infer<typeof createChartSchema>;

export const updateChartSchema = z.object(fields).partial();
export type UpdateChartDto = z.infer<typeof updateChartSchema>;

export const chartIdSchema = z.string().uuid();
