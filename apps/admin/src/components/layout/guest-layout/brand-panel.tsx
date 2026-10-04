import { useTranslation } from "react-i18next";

import {
  TENON_MARK_BEAM,
  TENON_MARK_TENON,
  TenonMark,
} from "#/components/brand/tenon-mark/tenon-mark.tsx";

// Pieces of the mark stacked and alternately shifted by half a tenon. Each tenon rises into a
// mortise cut half its height into the bottom of the beam above, off-centre, so that beam stays
// whole under its own tenon. Assumes the tenon is at most twice as tall as its beam.
const PIECE_COUNT = 3;
const SHIFT = TENON_MARK_TENON.width / 2;
const MORTISE_DEPTH = TENON_MARK_TENON.height / 2;
const STEP = TENON_MARK_BEAM.height + TENON_MARK_TENON.height - MORTISE_DEPTH;
const PIECES = Array.from({ length: PIECE_COUNT }, (_, index) => ({
  x: (index % 2) * SHIFT,
  y: index * STEP,
}));
const FIGURE_VIEW_BOX = [
  TENON_MARK_BEAM.x,
  TENON_MARK_TENON.y,
  TENON_MARK_BEAM.width + SHIFT,
  TENON_MARK_BEAM.y + TENON_MARK_BEAM.height + (PIECE_COUNT - 1) * STEP - TENON_MARK_TENON.y,
].join(" ");

type Piece = (typeof PIECES)[number];

function getBeamPath(piece: Piece, below: Piece | undefined) {
  const left = TENON_MARK_BEAM.x + piece.x;
  const top = TENON_MARK_BEAM.y + piece.y;
  const right = left + TENON_MARK_BEAM.width;
  const bottom = top + TENON_MARK_BEAM.height;
  if (!below) {
    return `M${left} ${top}H${right}V${bottom}H${left}Z`;
  }
  // Outline the beam clockwise, detouring up around the mortise the tenon below fills.
  const mortiseLeft = TENON_MARK_TENON.x + below.x;
  const mortiseRight = mortiseLeft + TENON_MARK_TENON.width;
  const mortiseTop = bottom - MORTISE_DEPTH;
  return `M${left} ${top}H${right}V${bottom}H${mortiseRight}V${mortiseTop}H${mortiseLeft}V${bottom}H${left}Z`;
}

// Decorative only: the card and the narrow top bar carry everything a visitor needs.
export function BrandPanel() {
  const { t } = useTranslation();
  return (
    <div
      aria-hidden="true"
      className="hidden w-[45%] shrink-0 flex-col bg-guest-panel text-guest-panel-foreground lg:flex"
    >
      {/* Same padding and height as the form column's header, so the mark and the language trigger share a centre line. */}
      <div className="box-content flex h-10 items-center gap-3 px-10 py-6 pointer-coarse:h-11">
        <TenonMark className="size-9" />
        <span className="text-lg font-semibold tracking-tight">{t("brand.name")}</span>
      </div>
      {/* The bottom padding matches the form column's, so the figure and the card share a centre line. */}
      <div className="flex flex-1 items-center justify-center px-10 pb-24">
        <svg
          viewBox={FIGURE_VIEW_BOX}
          fill="currentColor"
          focusable="false"
          className="h-[min(60dvh,32rem)] opacity-40"
        >
          {PIECES.map((piece, index) => (
            <g key={piece.y}>
              <path d={getBeamPath(piece, PIECES[index + 1])} opacity={TENON_MARK_BEAM.opacity} />
              <rect
                {...TENON_MARK_TENON}
                x={TENON_MARK_TENON.x + piece.x}
                y={TENON_MARK_TENON.y + piece.y}
              />
            </g>
          ))}
        </svg>
      </div>
    </div>
  );
}
