import type {
  StandardSchemaIssue,
  StandardSchemaResult,
  StandardSchemaV1,
} from '#validator/types';

/**
 * builds a minimal synchronous Standard Schema v1 validator
 * @param test type guard deciding acceptance
 * @param message issue message on rejection
 * @returns a validator accepting values that pass the guard
 */
export function check<T>(
  test: (value: unknown) => value is T,
  message: string,
): StandardSchemaV1<T> {
  return {
    '~standard': {
      version: 1,
      vendor: 'spec',
      validate: (value) =>
        test(value) ? { value } : { issues: [{ message }] },
    },
  };
}

/** accepts strings */
export const string = check(
  (value): value is string => typeof value === 'string',
  'Expected a string',
);

/** accepts numbers */
export const number = check(
  (value): value is number => typeof value === 'number',
  'Expected a number',
);

/**
 * accepts undefined in addition to what the inner validator accepts
 * @param inner validator for present values
 * @returns a validator for an optional value
 */
export function optional<T>(
  inner: StandardSchemaV1<T>,
): StandardSchemaV1<T | undefined> {
  return {
    '~standard': {
      version: 1,
      vendor: 'spec',
      validate: (value): StandardSchemaResult<T | undefined> =>
        value === undefined
          ? { value: undefined }
          : (inner['~standard'].validate(value) as StandardSchemaResult<T>),
    },
  };
}

/**
 * validates an object key by key, reporting nested issue paths
 * @param shape validator for each key
 * @returns a validator for the whole object
 */
export function object<Shape extends Record<string, StandardSchemaV1>>(
  shape: Shape,
): StandardSchemaV1<{
  [Key in keyof Shape]: Shape[Key] extends StandardSchemaV1<infer T>
    ? T
    : never;
}> {
  return {
    '~standard': {
      version: 1,
      vendor: 'spec',
      validate: (value) => {
        const record = (value ?? {}) as Record<string, unknown>;
        const issues: StandardSchemaIssue[] = Object.entries(shape).flatMap(
          ([key, validator]) => {
            const result = validator['~standard'].validate(
              record[key],
            ) as StandardSchemaResult<unknown>;

            return (result.issues ?? []).map((issue) => ({
              message: issue.message,
              path: [{ key }, ...(issue.path ?? [])],
            }));
          },
        );

        return issues.length > 0 ? { issues } : { value: value as never };
      },
    },
  };
}

/** a validator that resolves asynchronously, which validation rejects */
export const later: StandardSchemaV1<string> = {
  '~standard': {
    version: 1,
    vendor: 'spec',
    validate: async (value) => ({ value: value as string }),
  },
};

/** a validator that transforms its input, whose output validation discards */
export const upper: StandardSchemaV1<string> = {
  '~standard': {
    version: 1,
    vendor: 'spec',
    validate: (value) => ({ value: String(value).toUpperCase() }),
  },
};
