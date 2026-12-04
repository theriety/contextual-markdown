import { describe, expect, it } from 'vitest';

import { parse } from '#parse';

import { stringify } from '#stringify';

import { normalize } from '#tree';

import type {
  Attributes,
  MdcxFlowContent,
  MdcxPhrasingContent,
  MdcxRoot,
} from '#types';

interface Generator {
  nextInteger: (limit: number) => number;
  createReference: () => string;
}

const SEEDS = [1, 42, 652, 0x5e_ed, 0x12_34_56_78, 0xff_ff_ff_ff];

const LITERALS = [
  '',
  ' ',
  '\t',
  '*[]_`:# &<>',
  '😀 é 中文',
  'line\nnext',
  String.raw`\ ![x](y)`,
];

describe('independently generated semantic trees', () => {
  it.each(SEEDS)(
    'should preserve generated compositions and first-write canonical bytes for seed %i',
    (seed) => {
      const ast = createDocument(seed);
      const before = structuredClone(ast);
      const source = stringify(ast, {
        includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
      });
      const reparsed = parse(source).json();
      const evidence = `seed=${seed}\nAST=${JSON.stringify(ast)}\nsource=${source}`;

      expect(normalize(reparsed), evidence).toEqual(normalize(ast));
      expect(
        stringify(reparsed, {
          includes: ['meta', 'type', 'reference', 'attributes', 'closing'],
        }),
        evidence,
      ).toBe(source);
      expect(ast, evidence).toEqual(before);
    },
  );
});

function createDocument(seed: number): MdcxRoot<'notion' | 'future'> {
  const random = createGenerator(seed);

  return {
    type: 'page',
    kind: 'notion',
    form: 'document',
    ref: random.createReference(),
    attributes: createAttributes(random),
    children: [
      ...createFlow(random, 2),
      {
        type: 'code',
        lang: random.nextInteger(2) ? 'js' : 'a`b',
        meta: 'title="generated"',
        value: ['', ' ', '\n```\n~~~\nbody\n\n'][random.nextInteger(3)] ?? '',
      },
      {
        type: 'paragraph',
        children: [
          {
            type: 'link',
            url: 'https://example.com/a(b)?x=1&y=2',
            title: String.raw`quote " and \ slash`,
            children: [
              {
                type: 'image',
                url: 'badge image.svg',
                alt: LITERALS[random.nextInteger(LITERALS.length)] ?? '',
                title: 'badge [title]',
              },
              ...createPhrasing(random, 2),
            ],
          },
        ],
      },
      {
        type: 'empty',
        kind: 'future',
        form: 'block',
        ref: random.createReference(),
        attributes: createAttributes(random),
        children: [],
      },
    ],
  };
}

function createGenerator(seed: number): Generator {
  let state = seed;
  let identity = 0;

  return {
    nextInteger(limit) {
      state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;

      return state % limit;
    },
    createReference() {
      return `s${seed}-${identity++}`;
    },
  };
}

function createFlow(
  random: Generator,
  depth: number,
): Array<MdcxFlowContent<'notion' | 'future'>> {
  const paragraph: MdcxFlowContent<'notion' | 'future'> = {
    type: 'paragraph',
    children: createPhrasing(random, 2),
  };

  if (depth === 0) {
    return [paragraph];
  }

  switch (random.nextInteger(3)) {
    case 0:
      return [
        paragraph,
        { type: 'blockquote', children: createFlow(random, depth - 1) },
      ];
    case 1:
      return [
        {
          type: 'section',
          kind: random.nextInteger(2) ? 'notion' : 'future',
          form: 'block',
          ref: random.createReference(),
          attributes: createAttributes(random),
          children: createFlow(random, depth - 1),
        },
        paragraph,
      ];
    default:
      return [
        {
          type: 'list',
          ordered: true,
          start: random.nextInteger(8) + 1,
          spread: true,
          children: [
            {
              type: 'listItem',
              spread: true,
              checked: random.nextInteger(2) === 1,
              children: [paragraph, ...createFlow(random, depth - 1)],
            },
            {
              type: 'listItem',
              children: [
                { type: 'paragraph', children: createPhrasing(random, 1) },
              ],
            },
          ],
        },
      ];
  }
}

function createPhrasing(
  random: Generator,
  depth: number,
): Array<MdcxPhrasingContent<'notion' | 'future'>> {
  const literal = LITERALS[random.nextInteger(LITERALS.length)] ?? '';
  const text: MdcxPhrasingContent<'notion' | 'future'> = {
    type: 'text',
    value: `x${literal}y`,
  };

  if (depth === 0) {
    return [text];
  }

  switch (random.nextInteger(5)) {
    case 0:
      return [
        { type: 'strong', children: createPhrasing(random, depth - 1) },
        { type: 'emphasis', children: [text] },
      ];
    case 1:
      return [
        { type: 'delete', children: createPhrasing(random, depth - 1) },
        text,
      ];
    case 2:
      return [
        {
          type: 'status',
          kind: random.nextInteger(2) ? 'notion' : 'future',
          form: 'inline',
          ref: random.createReference(),
          attributes: createAttributes(random),
          children: createPhrasing(random, depth - 1),
        },
      ];
    case 3:
      return [
        {
          type: 'inlineCode',
          value: [' ', '  ', '`edge`', 'a``b`c'][random.nextInteger(4)] ?? 'x',
        },
        text,
      ];
    default:
      return [text, { type: 'text', value: literal }];
  }
}

function createAttributes(random: Generator): Attributes {
  return {
    title: `title ${random.nextInteger(100)}`,
    enabled: random.nextInteger(2) === 1,
    absent: null,
    numeric: random.nextInteger(1000) / 10,
    values: [
      false,
      'false',
      null,
      { children: ['ordinary data'], type: 'nested' },
    ],
  };
}
