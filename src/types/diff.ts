import type { NodePath } from '#tree';

import type { JsonValue, MdcxNode, MdcxRoot } from './ast';

/** semantic comparison retaining the original input snapshots without reconciliation */
export interface Diff {
  sourceAst: MdcxRoot<string>;
  targetAst: MdcxRoot<string>;
  operations: DiffOperation[];
  summary: {
    inserts: number;
    deletes: number;
    updates: number;
    moves: number;
  };
}

/** snapshot-relative semantic changes, not sequential mutable patch instructions */
export type DiffOperation =
  | DeleteOperation
  | InsertOperation
  | MoveOperation
  | UpdateOperation;

/** removal from the source snapshot, including the removed subtree */
export interface DeleteOperation extends OperationIdentity {
  type: 'delete';
  sourcePath: Path;
  node: MdcxNode<string>;
}

/** addition in the target snapshot, including the added subtree */
export interface InsertOperation extends OperationIdentity {
  type: 'insert';
  targetPath: Path;
  node: MdcxNode<string>;
}

/** relocation of a matched occurrence between snapshots */
export interface MoveOperation extends OperationIdentity {
  type: 'move';
  sourcePath: Path;
  targetPath: Path;
  old: MdcxNode<string>;
  new: MdcxNode<string>;
}

/** semantic own-field edit; descendants have their own operations */
export interface UpdateOperation extends OperationIdentity {
  type: 'update';
  sourcePath: Path;
  targetPath: Path;
  old: MdcxNode<string>;
  new: MdcxNode<string>;
  from: SemanticFields;
  to: SemanticFields;
}

/** structural location in its explicitly named document snapshot */
export type Path = NodePath;

/** semantic own-field changes; missing keys represent absence */
export type SemanticFields = Record<string, JsonValue>;

/** shared optional persistent identity */
export interface OperationIdentity {
  identity?: NodeIdentity;
}

/** persistent namespace and reference; never synthesized */
export type NodeIdentity = readonly [kind: string, ref: string];
