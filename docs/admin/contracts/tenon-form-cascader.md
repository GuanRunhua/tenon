# Cascader

`form.Cascader` (`TenonFormCascader`) binds one native scalar or array field. It stores original `string | number | boolean` leaf IDs, including literal unions, `0`, `false` and `""`; paths and labels are derived from the current complete tree. `multiple` is required for safely writable arrays (including readonly array models), unavailable for scalars, and rejects tuples, incompatible array unions and mixed scalar/array dynamic names. Same-category dynamic names accept only their writable leaf intersection. Single `allowClear` is available only when every possible name declares `null`. Untouched `null`/`undefined` remains untouched; an explicit single clear writes `null`, a multiple edit writes an array and clearing writes `[]`.

Annotate the model/defaults rather than casting values in application code:

```tsx
type Model = { region: "shenzhen" | "tokyo" | null; regions: ("shenzhen" | "tokyo")[] };
const defaults: Model = { region: null, regions: [] };
const form = useTenonForm({ defaultValues: defaults });
const options = [{ value: "asia", label: "Asia", children: [
  { value: "shenzhen", label: "Shenzhen" }, { value: "tokyo", label: "Tokyo" },
] }] as const;
<form.Cascader name="region" label="Region" allowClear options={options} />;
<form.Cascader name="regions" label="Regions" multiple options={options}
  allowClear minSelected={1} maxSelected={3} maxTagCount={2} />;
```

`TenonFormCascaderOption<Value>` has `value`, original React `label`, optional `disabled` and recursive `children`. A string label supplies search text; every other React label requires a nonblank `textValue`, even with search off. Absent/empty children means leaf. Outside-model parent IDs require statically nonempty children; API trees whose children may be empty must use a model-compatible value or be validated/narrowed at the business boundary. Keys are globally unique across branches/leaves/disabled nodes; typed `1` and `"1"` differ, `0` and `-0` collide, and tree numbers must be finite. Invalid trees or invalid bounds throw before hidden/read-only presentation; they never filter data.

| Boundary | Behavior and assertion |
| --- | --- |
| Leaf, remove, branch batch, Clear | One complete native write; actual `field.store.get()` is read at action time, including capture-phase external writes. Native listeners receive the complete model. |
| Parent checkbox versus text | Checkbox toggles enabled descendant leaves atomically; text/arrow only expands. Mixed selects the entire scope; all cancels. No first-N partial batch. |
| Counts | Distinct stored values count, including missing/nonleaf/disabled values. `minSelected`/`maxSelected` are finite nonnegative integers, `min <= max`; only `maxTagCount` must be a safe integer (default 3, zero allowed). Maximum also blocks additions, never cancellation or browsing. |
| Retained anomalies | Unknown/former-leaf values and all external duplicate occurrences stay in the model. Display each distinct value once with hints; explicitly removing one value removes all its duplicates. NaN retained from a number model remains visible/removable, while tree keys reject it. Business validators own membership. |
| Disabled | Ancestry blocks expansion, new selection and individual removal in chips/overflow. Whole-field Clear is the explicit opted-in exception. Read-only may inspect overflow; whole-field disabled cannot open it. |
| Hidden/read-only/disabled validation | Registered count constraints still block native/direct submission. Existing business errors are merged/preserved; UI-only hints are not validators. |
| Search | `showSearch` resolves field → Form/Provider `cascader.showSearch` → true; false/undefined retain their usual override/inheritance meanings. Trimmed case-insensitive substring matches full text paths, leaf results only, in tree order, without truncation or remote reads. Rich React labels remain unchanged. |
| Temporary view | Columns, query, focus and the mutually exclusive selection/overflow panels stay outside canonical data. Own multiple edits/unrelated field updates keep query; closing, disabling search or mode/visibility retirement clears it. Current-tree changes repair only the valid browse prefix, never values. |
| Reset | Semantic TenonForm Reset, including `HTMLFormElement.reset()`, clears navigation/query/panels even for equal values through the private form-store reset owner. Direct native `form.reset()` can be observed through target value changes or touched true→false; an entirely indistinguishable reset may retain view. Manually clearing target touched also retires view: this is a lifecycle boundary, not reset-origin detection. |

The main named combobox owns field associations and error focus without opening. Internal input/action/portal focus does not blur; leaving the whole field does. Mouse opening prefers search, Alt+Down enters browse, arrows navigate columns, Enter expands/chooses, and multiple Space toggles a leaf/batch. Search-input arrows keep text editing except Down enters results; flat results do not drill. Escape restores the relevant trigger; outside clicks retain external focus. Full original React-label paths wrap, columns scroll horizontally inside the bounded popup and reveal the active level. No virtual/lazy/tree platform or callback beyond native field listeners is added.

Use canonical IDs in the model; derive an ancestor payload at the business submit boundary. Do not store display paths, turn branch IDs into selectable leaves, erase anomalies during render, mutate disabled values through individual removal, or read React's extended `field.state` snapshot to construct event-time edits. For fixture hydration use `form.reset(values, { keepDefaultValues: true })`: otherwise the next `useForm` options update can restore declared defaults. `/demo/forms#cascader` exercises eight scenarios, exact mixed primitive IDs, atomic quota, retained anomalies, native submit, read-only overflow and five-level long labels. Its Reset restores the initial pair/example while keeping current Form style/configuration.

## Implementation contracts

- Under D-386, Cascader's semantic TenonForm DOM Reset clears local panels/query/browse even when native values/metadata compare equal, through the existing FormScope's store-scoped internal notification after native reset. Binding replacement also retires view state; direct native silent reset may retain view. Unrelated field notifications do not imply reset. Do not patch native methods, synthesize touched/sentinel state, or expose resetKey/revision props. Cover two forms, repeated/equal reset, multiple consumers, StrictMode/unregister/rebind and the direct-native exception; [public form lifecycle contract](tenon-form-cascader.md) owns delivered behavior.
- A tall multi-value field is a useful horizontal popup anchor but can exceed the viewport vertically. The Cascader's public BaseUI Positioner virtual anchor preserves group x/width, uses the real main action y/height and contextElement, and remeasures per positioning update. Do not treat zero document overflow as proof of usability: at390/root32 a whole-group anchor left a32px popup despite a1404px group. Assert native anchor dimensions/current scroll and actual full visible hit areas, not only CSS widths; wait for popup animation/final focus settlement before sampling.

## Visual design

### Cascader field

The Cascader uses the existing selector surface and Form variant/size, original full-path chips, and one bounded shadcn Popover. Browse columns remain horizontal on phones; each column is at most its actual scroll viewport width, long labels wrap fully, and entering a new level reveals it. A branch checkbox has its own reserved physical hit cell beside the independent browse button: the installed checkbox target remains at least 44px on coarse pointers and scales with enlarged text without crossing into browsing. Search replaces columns with full leaf-path rows; selection and overflow panels are mutually exclusive. Read-only uses the family's value typography (including the mobile 16px/24px floor), with full paths available through overflow. Missing/former-leaf hints and count errors retain the existing helper/error hierarchy. The [Cascader contract](tenon-form-cascader.md) owns values, validation, keyboard and reset boundaries.
