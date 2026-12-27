export class LambdaCopies extends RefCounted {
  hit = gd.signal<[points: int]>();

  written_later(): Array<any> {
    let speed: int = 1;
    const speed2 = speed;
    let read = () => speed2;
    speed = 5;
    return [read.call(), speed];
  }

  written_inside(): Array<any> {
    let count: int = 0;
    let add = () => {
    let count2: int = count;
    count2 += 1;
    return count2;
  };
    return [add.call(), add.call(), count];
  }

  written_on_one_line(): int {
    let count: int = 0;
    this.hit.connect((points: int) => {
    let count3: int = count;
    count3 += points;
  });
    this.hit.emit(3);
    return count;
  }

  written_on_both_sides(): Array<any> {
    let n: int = 1;
    const n2 = n;
    let f = (k) => {
    let n3: int = n2;
    n3 += k;
    return n3;
  };
    let first = f.call(1);
    n = 10;
    return [first, f.call(1), n];
  }

  in_a_loop(): Array<any> {
    let list: Array<Callable> = [];
    let total: int = 0;
    for (let i of range(3)) {
      let own: int = i * 10;
      const total2 = total;
      list.append(() => [i, own, total2]);
      total += 1;
    }
    return list.map((f) => f.call());
  }

  shared_containers(): Array<any> {
    let list: Array<int> = [1];
    const list2 = list;
    let add = (x: int) => { list2.append(x); };
    add.call(2);
    list = [9];
    add.call(3);
    return list;
  }

  part_of_a_vector(): Array<any> {
    let v: Vector2 = Vector2(1, 2);
    const v2 = v;
    let x = () => v2.x;
    v.x = 7;
    return [x.call(), v.x];
  }

  parameter(p: int): Array<any> {
    let twice = (p: int) => p * 2;
    const p2 = p;
    let read = () => p2;
    p = 8;
    return [twice.call(3), read.call(), p];
  }

  nested(): Array<any> {
    let n: int = 1;
    const n4 = n;
    let outer = () => {
    let n5: int = n4;
    const n6 = n5;
    let inner = () => {
    let n7: int = n6;
    n7 += 1;
    return n7;
  };
    n5 += 10;
    return [inner.call(), inner.call(), n5];
  };
    n = 100;
    return [outer.call(), outer.call(), n];
  }

  in_a_condition(): int {
    let limit: int = 0;
    let rounds: int = 0;
    while ([1, 2, 3].any(((limit2) => (x) => x > limit2)(limit))) {
      limit += 1;
      rounds += 1;
    }
    return rounds;
  }

  unchanged(k: int): int {
    let twice = (x: int) => x * k;
    return twice.call(2);
  }

  all(): Array<any> {
    return [this.written_later(), this.written_inside(), this.written_on_one_line(), this.written_on_both_sides(), this.in_a_loop(), this.shared_containers(), this.part_of_a_vector(), this.parameter(2), this.nested(), this.in_a_condition(), this.unchanged(4)];
  }
}
