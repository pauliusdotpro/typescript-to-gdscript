export class AccessorLambda extends RefCounted {
  a: int = gd.getset({
    value: 1,
    get: () => {
      const read = () => this.a;
      return read() + 1;
    },
    set: (v) => {
      const write = () => {
        this.a = v;
      };
      write();
    },
  });

  b: int = gd.getset({ value: 1, get: null, set: this.set_b });
  set_b(v: int) {
    const add = () => {
      this.b += v;
    };
    add();
  }

  // Reads of a field without a getter, or with one that returns the field.
  c: int = gd.getset({
    value: 1,
    get: null,
    set: (v) => {
      this.c = v;
      const read = () => this.c;
      print(read());
    },
  });

  // Raw code uses the name of both.
  d: int = gd.getset({
    value: 1,
    get: null,
    set: (d) => {
      gd.eval('print(d)');
      this.d = d;
    },
  });
}
