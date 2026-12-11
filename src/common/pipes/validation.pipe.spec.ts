import type { ArgumentMetadata } from '@nestjs/common';
import { z } from 'zod';
import { InvalidData } from '../errors/domain-error.js';
import { createValidationPipe } from './validation.pipe.js';

const schema = z.object({
  number: z.coerce.number().int().positive(),
  reason: z.string().min(3),
});
const meta = { type: 'body', schema } as unknown as ArgumentMetadata;

describe('validation pipe (zod)', () => {
  it('accepts and transforms valid data', async () => {
    await expect(
      createValidationPipe().transform(
        { number: '228', reason: 'error de digitación' },
        meta,
      ),
    ).resolves.toEqual({ number: 228, reason: 'error de digitación' });
  });

  it('rejects with InvalidData and one detail per field', async () => {
    const error = await createValidationPipe()
      .transform({ number: -1, reason: 'x' }, meta)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(InvalidData);
    const details = (error as InvalidData).details as {
      field: string;
      message: string;
    }[];
    expect(
      details.map((d) => d.field).sort((a, b) => a.localeCompare(b)),
    ).toEqual(['number', 'reason']);
  });
});
