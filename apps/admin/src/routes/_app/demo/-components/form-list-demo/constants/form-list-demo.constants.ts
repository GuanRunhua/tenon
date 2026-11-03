// Phones stack a line as a card beside its handle; from 36rem it is one table row under the
// list's column header, which names the cells visually while their labels stay for assistive
// technology. The header, the lines and the lifted copy share these tracks.
export const ORDER_LINE_GRID =
  "grid grid-cols-[2.75rem_minmax(0,1fr)_minmax(0,1fr)] gap-2 py-3 pr-3 pl-1 @xl:grid-cols-[2rem_minmax(0,2.4fr)_minmax(4.75rem,0.9fr)_minmax(5.75rem,1fr)_minmax(5.5rem,0.9fr)_6.5rem] @xl:gap-y-0 @xl:py-2 @xl:pr-2";

// The Admin column drag's neighbour glide and settle.
export const ORDER_LINE_EASE = [0.16, 1, 0.3, 1] as const;
