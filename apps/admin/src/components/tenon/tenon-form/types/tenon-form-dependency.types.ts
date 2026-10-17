import type { DeepKeys, DeepValue } from "@tanstack/react-form";
import type { ReactNode } from "react";

// Replace one native numeric index, preserving the native path engine and every other index.
type WildcardPath<Path extends string> =
  Path extends `${infer Before}[${infer Index}]${infer After}`
    ? Index extends `${number}`
      ? `${Before}[*]${After}` | `${Before}[${Index}]${WildcardPath<After>}`
      : never
    : never;
type ExactValue<Model, Path extends string> =
  | DeepValue<Model, Path>
  | (Path extends `${string}[${number}]${string}` ? undefined : never);
type ArrayItem<Value> = Value extends readonly (infer Item)[] ? Item : never;
type ProjectionTail<Item, Tail extends string> = Tail extends ""
  ? Item
  : Tail extends `.${infer Path}`
    ? ExactValue<NonNullable<Item>, Path> | Extract<Item, null | undefined>
    : ExactValue<NonNullable<Item>, Tail> | Extract<Item, null | undefined>;
type DependencyValue<Model, Name extends string> = Name extends `${infer ArrayPath}[*]${infer Tail}`
  ? ProjectionTail<
      ArrayItem<NonNullable<ArrayPath extends "" ? Model : DeepValue<Model, ArrayPath>>>,
      Tail
    >[]
  : ExactValue<Model, Name>;

// Cache conditional path evaluation outside JSX's names inference.
export type TenonFormDependencyValues<Model> = {
  [Name in DeepKeys<Model> | WildcardPath<DeepKeys<Model>>]: DependencyValue<Model, Name>;
};
export type TenonFormDependencyTiming =
  | { debounceMs?: number; throttleMs?: never }
  | { debounceMs?: never; throttleMs?: number };
export type TenonFormDependencyComponent<Values> = <
  const Names extends readonly (keyof Values & string)[],
>(
  props: {
    names: Names;
    // Block callback inference on the whole selection; a barrier on only its keys re-expands anonymous models.
    children: (values: NoInfer<Pick<Values, Names[number]>>) => ReactNode;
  } & TenonFormDependencyTiming,
) => ReactNode;
