const DAY = 86_400_000;

type SignInRow = { date: Date; series: "success" | "failure"; value: number | null };

// A repeatable pseudo-random sequence, so the synthetic charts look the same on every visit.
function createRandom(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1_664_525 + 1_013_904_223) % 4_294_967_296;
    return state / 4_294_967_296;
  };
}

// UTC days ending today, oldest first.
function listDays(count: number, today: number) {
  const end = Math.floor(today / DAY) * DAY;
  return Array.from({ length: count }, (_, index) => new Date(end - (count - 1 - index) * DAY));
}

// Successful and failed sign-ins per day, quieter at weekends; one day was not recorded, so its
// values are null and the lines break there.
export function buildSignIns(today: number) {
  const random = createRandom(7);
  return listDays(30, today).flatMap((date, index): SignInRow[] => {
    if (index === 20) {
      return [
        { date, series: "success", value: null },
        { date, series: "failure", value: null },
      ];
    }
    const isWeekend = date.getUTCDay() === 0 || date.getUTCDay() === 6;
    return [
      {
        date,
        series: "success",
        value: Math.round((isWeekend ? 38 : 92) + random() * 30 + index * 0.8),
      },
      { date, series: "failure", value: Math.round((isWeekend ? 3 : 8) + random() * 9) },
    ];
  });
}

// Active sessions per day and client.
export function buildSessions(today: number) {
  const random = createRandom(19);
  return listDays(14, today).flatMap((date) =>
    (
      [
        ["web", 60],
        ["api", 24],
        ["mobile", 14],
      ] as const
    ).map(([series, base]) => ({ date, series, value: Math.round(base + random() * base * 0.4) })),
  );
}

export const ROLE_USERS = (
  [
    ["admin", 4, 1],
    ["editor", 38, 3],
    ["auditor", 6, 0],
    ["viewer", 71, 9],
  ] as const
).flatMap(([role, active, disabled]) => [
  { role, series: "active", value: active },
  { role, series: "disabled", value: disabled },
]);

export const ACCOUNT_STATUS = [
  { series: "active", value: 112 },
  { series: "disabled", value: 13 },
  { series: "pending", value: 3 },
];
