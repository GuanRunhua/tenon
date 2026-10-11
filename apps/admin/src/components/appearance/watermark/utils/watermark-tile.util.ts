// Canvas receives literal strings; visual wrapping preserves every code point without changing raw limits.
export function createWatermarkTile(lines: readonly string[], fontFamily: string) {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) {
    return undefined;
  }
  context.font = `12px ${fontFamily}`;
  const wrapped = lines.flatMap((line) => {
    const result: string[] = [];
    let current = "";
    for (const point of Array.from(line)) {
      if (current && context.measureText(current + point).width > 140) {
        result.push(current);
        current = point;
      } else {
        current += point;
      }
    }
    result.push(current);
    return result;
  });
  const height = Math.max(120, wrapped.length * 18 + 80);
  canvas.width = Math.ceil(
    Math.max(180, 140 * Math.cos(Math.PI / 9) + wrapped.length * 18 * Math.sin(Math.PI / 9) + 40),
  );
  canvas.height = Math.ceil(height);
  context.font = `12px ${fontFamily}`;
  context.fillStyle = "#ffffff";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.translate(canvas.width / 2, canvas.height / 2);
  context.rotate((-20 * Math.PI) / 180);
  wrapped.forEach((line, index) =>
    context.fillText(line, 0, (index - (wrapped.length - 1) / 2) * 18),
  );
  return { url: canvas.toDataURL(), width: canvas.width, height: canvas.height };
}
