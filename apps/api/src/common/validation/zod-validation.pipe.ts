import { ArgumentMetadata, Injectable, PipeTransform } from '@nestjs/common';
import { ValidationError } from '../errors/domain-errors';
import type { SchemaLike } from './zod-dto';

function hasSchema(
  metatype: unknown,
): metatype is { schema: SchemaLike<unknown> } {
  const schema = (metatype as { schema?: { safeParse?: unknown } } | undefined)
    ?.schema;
  return typeof schema?.safeParse === 'function';
}

@Injectable()
export class ZodValidationPipe implements PipeTransform {
  transform(value: unknown, metadata: ArgumentMetadata): unknown {
    if (metadata.type === 'custom' || !hasSchema(metadata.metatype))
      return value;

    const result = metadata.metatype.schema.safeParse(value);
    if (result.success) return result.data;

    throw new ValidationError(
      'Request validation failed',
      result.error.issues.map((i) => ({
        path: i.path.map(String).join('.'),
        message: i.message,
      })),
    );
  }
}
