declare const tools: { log: (target: any, context: any) => void };
export class DecoratorExpression extends RefCounted {
  @tools.log
  a: int = 1;
}
