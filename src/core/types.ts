/** Keys of `T` whose values are assignable to `V`. */
export type KeysOf<T, V> = { [K in keyof T]-?: T[K] extends V ? K : never }[keyof T];

export interface PanelOptions {
  /** Title shown in the panel header. Default `'Controls'`. */
  title?: string;
  /** Element to append the panel to. Default `document.body`, placed fixed top-right. */
  container?: HTMLElement;
  /** Width in px; sets `--vippa-width` on the host. Default 260. */
  width?: number;
  /**
   * Width of the label column: px as a number, or any CSS length such as `'50%'`.
   * Sets `--vippa-label-width` on the host. Default `'38%'`.
   */
  labelWidth?: number | string;
  /** Whether the panel starts open. Default true. */
  open?: boolean;
  /** Element before the title, such as `icon(Waves)` from `vippa/icon`. */
  icon?: Element;
  /**
   * Builds the panel without showing it, for a render: its controls hold values as usual, and
   * `persist` neither restores nor saves. Default false.
   */
  hidden?: boolean;
}

export interface Panel {
  readonly host: HTMLDivElement;
  readonly root: ShadowRoot;
  open(flag?: boolean): void;
  refresh(): void;
  dispose(): void;
}

export interface Folder {
  readonly element: HTMLDetailsElement;
  open(flag?: boolean): void;
  refresh(): void;
  dispose(): void;
}

export type Container = Panel | Folder;

export interface Control<V> {
  readonly element: HTMLElement;
  get(): V;
  set(value: V): void;
  onChange(cb: (value: V) => void): () => void;
  onFinishChange(cb: (value: V) => void): () => void;
  listen(flag?: boolean): Control<V>;
  refresh(): void;
  disable(flag?: boolean): void;
  dispose(): void;
}

export interface ButtonControl {
  readonly element: HTMLElement;
  disable(flag?: boolean): void;
  dispose(): void;
}

/** A child of a container, as seen by the container's `refresh()` and `dispose()`. */
export interface Child {
  refresh(): void;
  dispose(): void;
}

export type FinishListener = (value: unknown, path: string) => void;

export type ArrivalListener = (entry: Entry, path: string) => void;

export interface ContainerInternals {
  readonly root: ShadowRoot;
  readonly signal: AbortSignal;
  /** The element rows and folders are appended to. */
  readonly body: HTMLElement;
  readonly children: Set<Child>;
  /** The folder's part of a path: its `key`, by default its title. `''` for a panel. */
  readonly name: string;
  readonly title: string;
  /** Listeners from the free `onFinishChange(container, cb)`. */
  readonly finish: Set<FinishListener>;
  /** Runs `finish` here and in every container above, with paths relative to each. */
  finished(value: unknown, path: string): void;
  /** Listeners for value controls added here or in a folder below. */
  readonly arrivals: Set<ArrivalListener>;
  /** Runs `arrivals` here and in every container above, with paths relative to each. */
  arrived(entry: Entry, path: string): void;
}

/** What the state functions (`persist`, `changes`, `reset`) see of a value control. */
export interface Entry {
  readonly name: string;
  readonly label: string;
  /** The object the control is bound to. */
  readonly obj: object;
  /** The value the control was created with; objects are copied. */
  readonly start: unknown;
  /** The value `reset` returns to: `start`, or the value the chosen scene gave it. */
  home: unknown;
  /** A number control's min and max, when it has both. */
  readonly range?: readonly [number, number];
  /** With a range: the value at a share (0 to 1) of it, on the control's steps. */
  readonly at?: (share: number) => number;
  /** With a range: a value as the control's box writes it. */
  readonly text?: (value: number) => string;
  read(): unknown;
  /** The value the control shows: the driven one while it is driven, else the bound one. */
  showing(): unknown;
  snap(value: unknown): unknown;
  /** Truthy, without throwing, when a stored value can be shown. */
  accepts?(value: unknown): unknown;
  /** Writes and shows `value` without callbacks. */
  set(value: unknown): void;
  /**
   * Writes and shows `value` as a user edit; fires even when the value is the same. `final` (the
   * default) ends the edit, as letting go of a slider does.
   */
  commit(value: unknown, final?: boolean): void;
  /**
   * Shows `value` in place of the bound value, without writing it: the control is driven. With
   * `edit`, the control stays editable and an edit goes to `edit` instead of the bound value;
   * without, it is disabled. `undefined` ends it and shows the bound value again.
   */
  drive(value: unknown, edit?: (value: unknown) => void): void;
}
