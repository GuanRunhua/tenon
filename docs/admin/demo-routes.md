# Demo routes

The signed-in `/demo/table` page uses the actual TenonEditableTable with local synthetic records. Row editing and External changes use URL search; Multiple forms has two independent memory tables and an ordinary native Form sharing page protection. Controlled view tabs obtain shared acceptance before replacing their owners. Save outcomes, held requests/policies, membership changes, eligibility and deletion are explicit simulations. Historical write evidence is labelled in the collapsed inspector; this page makes no business API writes and provides no durable recovery guarantee. [Editable row contracts](contracts/tenon-editable-table.md) describe the reusable component.

- The signed-in `/demo/insights` Demo ("Data display"), after `/demo/table` in the sidebar's Demo group, shows [TenonTimeline](contracts/tenon-timeline.md), [TenonJsonViewer](contracts/tenon-json-viewer.md), [TenonChart](contracts/tenon-chart.md) and [TenonStatistic](contracts/tenon-statistic.md) on synthetic data in its `#timeline`, `#json`, `#charts` and `#statistic` stages.

## Library traps

- Demo readouts are TenonJsonViewer, fully expanded. Array items show no index, so the scroller's text (`[data-demo-model] [role="group"]`) parses as the model's JSON in tests; an unsubmitted payload is TenonValue's em dash (`"—Empty"`).

## Visual design

### Tenon Forms

- **Dependencies Demo:** the configuration panel, wrapping scene choices, form card and state inspector share the existing Demo layout. The array total presents published values beside the immediate model, with a separate raw missing/null display.
