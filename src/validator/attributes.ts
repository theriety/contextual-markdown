import { invalid, isStandardSchema } from './schema';

import type { Attributes } from '#types';

import type { NodeRule, StandardSchemaIssue, StandardSchemaV1 } from './types';

/** an attribute violation relative to the node's `attributes` object */
export interface AttributeIssue {
  readonly message: string;
  readonly attribute: readonly PropertyKey[];
}

/**
 * checks a node's attributes against a rule
 * @param attributes the node's attributes, if any
 * @param rule applicable node rule
 * @returns violations found
 */
export function checkAttributes(
  attributes: Attributes | undefined,
  rule: NodeRule,
): AttributeIssue[] {
  const validators = rule.attributes;

  if (validators === undefined) {
    return [];
  }

  if (isStandardSchema(validators)) {
    return runValidator(validators, attributes ?? {}, []);
  }

  const issues = Object.entries(validators).flatMap(([name, validator]) =>
    runValidator(validator, attributes?.[name], [name]),
  );

  if (rule.additionalAttributes === false) {
    for (const name of Object.keys(attributes ?? {})) {
      if (!Object.hasOwn(validators, name)) {
        issues.push({
          message: `Attribute "${name}" is not allowed.`,
          attribute: [name],
        });
      }
    }
  }

  return issues;
}

/**
 * runs one Standard Schema validator synchronously
 * @param validator Standard Schema v1 validator
 * @param value value to check
 * @param prefix attribute path of the value
 * @returns violations reported by the validator
 */
function runValidator(
  validator: StandardSchemaV1,
  value: unknown,
  prefix: readonly PropertyKey[],
): AttributeIssue[] {
  const result = validator['~standard'].validate(value);

  if (result instanceof Promise) {
    // async validators are unsupported, so their eventual outcome is ignored
    result.catch(() => undefined);

    throw invalid(
      'Attribute validators must be synchronous; an asynchronous Standard Schema validator was supplied.',
    );
  }

  return (result.issues ?? []).map((issue) => ({
    message: issue.message,
    attribute: [...prefix, ...toKeys(issue)],
  }));
}

/**
 * flattens a Standard Schema issue path to property keys
 * @param issue Standard Schema issue
 * @returns the issue path as keys
 */
function toKeys(issue: StandardSchemaIssue): PropertyKey[] {
  return (issue.path ?? []).map((segment) =>
    typeof segment === 'object' ? segment.key : segment,
  );
}
