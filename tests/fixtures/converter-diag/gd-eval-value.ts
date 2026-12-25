export class GdEvalValue extends Node {
  f(n: int): void {
    print(gd.eval<int>('n + 1'));
    print(gd.eval<int>(`n
+ 1`));
    print(gd.eval<int>(`${n}`));
    gd.eval(`print(${n})`);
    gd.eval('a' + 'b');
    print(gd.eval<string>(''));
  }
}
