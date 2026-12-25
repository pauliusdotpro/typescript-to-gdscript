export namespace StaticScriptNames {
  export const source_code = 1;
}
export class StaticScriptNames extends RefCounted {
  static duplicate(): int {
    return 1;
  }
  static resource_name: string = '';
  static get is_abstract(): bool {
    return false;
  }
  // Only a static access goes to the script object.
  reload() {}
  resource_path: string = '';
}
