# TenonTimeline

- [TenonTimeline](../../../apps/admin/src/components/tenon/tenon-timeline/tenon-timeline.tsx) shows events in the caller's order from `items`: a node (a dot, or custom content as `circle`, `square` or `icon`), an optional TenonValue tone (`neutral`, `info`, `success`, `warning` or `error`, coloured by the role's `solid`), a solid or dashed rail to the next node drawn as 3px dashes, `muted`, `center` and a spoken `label` that leads the item. The default layout shows `time` as TenonValue's relative time with the full time on hover. `mode="time-column"` moves an absolute month, day and 24-hour time into a `timeWidth` column (7.5rem) and folds back to the default layout below a 26rem container. The operation log's actor → action → target flow (AuditFlow) is a TenonTimeline.

## Visual design

### Timeline

An ordered list of events on one vertical rail: a 32px node column and a 12px gap before the body. A node is an 8px Quiet Grey dot, or custom content in a 32px Mist circle (an initial in 14px/600 Ink), a 32px Mist rounded square (a 16px Quiet Grey icon) or a bare 18px icon; a tone colours the dot or the icon. Each item draws a 2px Hairline rail down to the next node, at least 12px long, solid or dashed in 3px dashes so a short rail still reads as dashed; the body keeps 12px above the next node. The title is 14px/500 and the content 12px Quiet Grey, both wrapping anywhere; a muted item's body is Quiet Grey. The default layout puts the relative time after the title in 12px Quiet Grey tabular figures. The time column is 7.5rem of right-aligned 12px absolute time, centred on the node; below a 26rem container it folds back to the default layout. In forced colours the rails and dots use CanvasText.
