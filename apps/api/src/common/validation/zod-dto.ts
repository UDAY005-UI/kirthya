export interface SchemaLike<O> {
  readonly _output: O;
  safeParse(data: unknown):
    | { success: true; data: O }
    | {
        success: false;
        error: {
          issues: ReadonlyArray<{
            path: ReadonlyArray<PropertyKey>;
            message: string;
          }>;
        };
      };
}

export interface ZodDtoClass<O> {
  new (): O;
  readonly schema: SchemaLike<O>;
}

export function createZodDto<O>(schema: SchemaLike<O>): ZodDtoClass<O> {
  class ZodDto {
    static readonly schema = schema;
  }
  return ZodDto as unknown as ZodDtoClass<O>;
}
