import type { ArgumentMetadata } from '@nestjs/common';
import { z } from 'zod';
import { DatosInvalidos } from '../errors/error-de-dominio.js';
import { crearPipeDeValidacion } from './validacion.pipe.js';

const schema = z.object({
  numero: z.coerce.number().int().positive(),
  motivo: z.string().min(3),
});
const meta = { type: 'body', schema } as unknown as ArgumentMetadata;

describe('pipe de validación (zod)', () => {
  it('acepta y transforma datos válidos', async () => {
    await expect(
      crearPipeDeValidacion().transform(
        { numero: '228', motivo: 'error de digitación' },
        meta,
      ),
    ).resolves.toEqual({
      numero: 228,
      motivo: 'error de digitación',
    });
  });

  it('rechaza con DatosInvalidos y detalle por campo', async () => {
    const error = await crearPipeDeValidacion()
      .transform({ numero: -1, motivo: 'x' }, meta)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DatosInvalidos);
    const detalle = (error as DatosInvalidos).detalle as {
      campo: string;
      mensaje: string;
    }[];
    expect(
      detalle.map((d) => d.campo).sort((a, b) => a.localeCompare(b)),
    ).toEqual(['motivo', 'numero']);
  });
});
