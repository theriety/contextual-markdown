/** unsupported semantic state or invalid canonical writer configuration */
export class StringifyError extends Error {
  public readonly code = 'MDCX_AST_UNREPRESENTABLE';

  /**
   * identifies the semantic value that cannot be emitted safely
   * @param message actionable representability diagnostic
   */
  constructor(message: string) {
    super(message);
    this.name = 'StringifyError';
  }
}
