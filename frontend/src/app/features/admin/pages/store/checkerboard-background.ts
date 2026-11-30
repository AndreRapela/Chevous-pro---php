interface CheckerAxis {
  tones: number[];
  edges: boolean[];
  tileSize: number;
}

export interface Checkerboard {
  columns: CheckerAxis;
  rows: CheckerAxis;
  lightCorner: boolean;
  transparent: boolean;
  dark: number;
  light: number;
}

export function detectCheckerboard(image: ImageData): Checkerboard | null {
  const { data, width, height } = image;
  const top = Array.from({ length: width }, (_, x) => x * 4);
  const left = Array.from({ length: height }, (_, y) => y * width * 4);
  const border = [...top, ...left];
  const transparent = percentile(border.map((offset) => data[offset + 3]!), .2) < 8;
  const visible = border.filter((offset) => data[offset + 3]! > 247);
  if (visible.length < border.length * .2 || visible.some((offset) => !isNeutral(data, offset))) return null;

  const greys = visible.map((offset) => data[offset + 1]!);
  const dark = percentile(greys, .2);
  const light = percentile(greys, .8);
  if (dark < 150 || (!transparent && light - dark < 12)) return null;
  if (transparent && light - dark > 10) return null;

  const signal = transparent
    ? (offset: number) => data[offset + 3]! / 255
    : (offset: number) => Math.max(0, Math.min(1, (data[offset + 1]! - dark) / (light - dark)));
  const columns = checkerAxis(top.map(signal));
  const rows = checkerAxis(left.map(signal));
  if (!columns || !rows || Math.abs(columns.tileSize - rows.tileSize) > Math.max(2, columns.tileSize * .12)) return null;

  const lightCorner = columns.tones[0]! > .5;
  if (lightCorner !== (rows.tones[0]! > .5)) return null;
  return { columns, rows, lightCorner, transparent, dark, light };
}

export function eraseCheckerboard(image: ImageData, board: Checkerboard, queue: Int32Array): boolean {
  const { data, width, height } = image;
  const visited = new Uint8Array(width * height);
  let changed = false;
  let tail = 0;
  const enqueue = (pixel: number): void => {
    if (visited[pixel]) return;
    visited[pixel] = 1;
    const offset = pixel * 4;
    if (data[offset + 3] !== 0) {
      if (!matchesCheckerboard(data, offset, pixel % width, Math.floor(pixel / width), board)) return;
      data[offset + 3] = 0;
      changed = true;
    }
    queue[tail++] = pixel;
  };

  for (let x = 0; x < width; x++) {
    enqueue(x);
    enqueue((height - 1) * width + x);
  }
  for (let y = 1; y < height - 1; y++) {
    enqueue(y * width);
    enqueue((y + 1) * width - 1);
  }
  for (let head = 0; head < tail; head++) {
    const pixel = queue[head]!;
    const x = pixel % width;
    if (x > 0) enqueue(pixel - 1);
    if (x < width - 1) enqueue(pixel + 1);
    if (pixel >= width) enqueue(pixel - width);
    if (pixel < width * (height - 1)) enqueue(pixel + width);
  }
  return changed;
}

function checkerAxis(tones: number[]): CheckerAxis | null {
  const transitions: number[] = [];
  for (let i = 1; i < tones.length; i++) {
    if ((tones[i]! > .5) !== (tones[i - 1]! > .5)) transitions.push(i);
  }
  if (transitions.length < 5) return null;
  const widths = transitions.slice(1).map((position, i) => position - transitions[i]!);
  const tileSize = percentile(widths, .5);
  if (tileSize < 4) return null;
  const tiles = widths.map((width) => Math.round(width / tileSize));
  if (widths.some((width, i) => tiles[i]! < 1 || tiles[i]! > 3 || Math.abs(width - tiles[i]! * tileSize) > Math.max(2, tileSize * .1))) return null;

  const first = transitions[0]!;
  const last = transitions.at(-1)!;
  const incompleteEdge = tiles.some((count) => count > 1) || first > tileSize + 2 || tones.length - last > tileSize + 2;
  const pitch = (last - first) / tiles.reduce((total, count) => total + count, 0);
  // An earlier cutout can leave pieces of a tile along the border. Recover the grid from the remaining transitions.
  const anchor = transitions[Math.floor(transitions.length / 2)]!;
  const lightAfterAnchor = tones[anchor]! > .5;
  const recovered = incompleteEdge
    ? tones.map((_, i) => (Math.floor((i - anchor) / pitch) % 2 === 0) === lightAfterAnchor ? 1 : 0)
    : tones;
  const edges = recovered.map((_, i) => Math.abs(recovered[Math.max(0, i - 2)]! - recovered[Math.min(recovered.length - 1, i + 2)]!) > .25);
  return { tones: recovered, edges, tileSize: pitch };
}

function matchesCheckerboard(data: Uint8ClampedArray, offset: number, x: number, y: number, board: Checkerboard): boolean {
  if (!isNeutral(data, offset)) return false;
  const column = board.columns.tones[x]!;
  const row = board.rows.tones[y]!;
  const alternating = column + row - 2 * column * row;
  const tone = board.lightCorner ? 1 - alternating : alternating;
  const atEdge = board.columns.edges[x] || board.rows.edges[y];
  const grey = data[offset + 1]!;
  // Resizing and JPEG compression can blend the two tones along a tile edge.
  if (atEdge) return grey >= board.dark - 6 && grey <= (board.transparent ? 255 : board.light + 6);
  if (board.transparent) {
    return tone > .5 ? grey >= board.dark - 6 && grey <= board.light + 6 : grey >= 249;
  }
  return Math.abs(grey - (board.dark + (board.light - board.dark) * tone)) <= 6;
}

function isNeutral(data: Uint8ClampedArray, offset: number): boolean {
  const r = data[offset]!, g = data[offset + 1]!, b = data[offset + 2]!;
  return Math.max(r, g, b) - Math.min(r, g, b) <= 8;
}

function percentile(values: number[], position: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) * position)]!;
}
