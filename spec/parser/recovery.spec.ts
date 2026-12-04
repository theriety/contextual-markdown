import { describe, expect, it } from 'vitest';

import { parse } from '#parse';

import type { ParseDiagnostic } from '#parser/types';

describe('fn:parse', () => {
  describe('explicit bounded recovery', () => {
    it('should diagnose a discarded orphan closing marker', () => {
      const diagnostics: ParseDiagnostic[] = [];
      const ast = parse(';; #orphan\n\nText', {
        mode: 'recover',
        onDiagnostic: (diagnostic) => {
          diagnostics.push(diagnostic);
        },
      }).json();
      expect({ ast, diagnostics }).toMatchObject({
        ast: {
          children: [{ type: 'paragraph', children: [{ value: 'Text' }] }],
        },
        diagnostics: [
          { code: 'MDCX_CLOSING_MARKER_INVALID', severity: 'warning' },
        ],
      });
    });

    it('should diagnose ignored mismatching assertions without searching ancestors', () => {
      const diagnostics: ParseDiagnostic[] = [];
      const ast = parse(':: parent#p\n  :: child#c\n    Body\n  ;; #p\n;; #p', {
        mode: 'recover',
        onDiagnostic: (diagnostic) => {
          diagnostics.push(diagnostic);
        },
      }).json();
      expect({ ast, diagnostics }).toMatchObject({
        ast: {
          children: [
            {
              type: 'parent',
              ref: 'p',
              children: [
                {
                  type: 'child',
                  ref: 'c',
                  children: [
                    { type: 'paragraph', children: [{ value: 'Body' }] },
                  ],
                },
              ],
            },
          ],
        },
        diagnostics: [
          { code: 'MDCX_CLOSING_MARKER_MISMATCH', severity: 'warning' },
        ],
      });
    });

    it('should not report optional absent closing markers as a recovery', () => {
      const diagnostics: ParseDiagnostic[] = [];
      parse(':: note\n  Body', {
        mode: 'recover',
        onDiagnostic: (diagnostic) => {
          diagnostics.push(diagnostic);
        },
      }).json();
      expect(diagnostics).toEqual([]);
    });

    it('should not recover malformed attribute values', () => {
      expect(() =>
        parse(':note[X]{a: 1, a: 2}', {
          mode: 'recover',
          onDiagnostic: () => undefined,
        }),
      ).toThrow();
    });
  });
});
