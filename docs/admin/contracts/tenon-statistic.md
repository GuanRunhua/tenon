# TenonStatistic

- [TenonStatistic](../../../apps/admin/src/components/tenon/tenon-statistic/tenon-statistic.tsx) is one metric on a shadcn Card: `value` formatted by TenonValue (number, money, or a percent as a number format), a `delta` whose sign sets the arrow and sign and whose `positive` direction (`up` or `down`) sets the success or destructive colour, "No change" at zero and "No comparison" without one, and an optional decorative sparkline from zero with its period in `trendLabel`. Loading keeps the title and reveals a skeleton after the chart loading delay. Pages lay cards out in a grid of at least 14rem per card, aligned to the top.

## Visual design

### Statistic Cards

A metric on the shadcn Card, 16px padding with 8px between header and body: a 14px Quiet Grey title after an optional 16px icon, an optional 12px Quiet Grey description, the value in 24px/600 tabular figures with tight tracking, then a 12px row with the delta and its comparison. The delta is 500 weight with a 14px arrow and its sign, success when it moves in the good direction and destructive otherwise; zero reads "No change" in Quiet Grey with a dash. An optional 40px sparkline, an area at 12% under a 1.5px `--chart-1` line from zero, sits 8px below with its 12px Quiet Grey period. Cards are at least 14rem wide in a wrapping grid with 16px gaps and keep their own height.
