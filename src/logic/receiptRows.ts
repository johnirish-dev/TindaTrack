/**
 * Puts what was read from a photo back into the rows of the paper. The reader
 * returns pieces of text with where they are; an item's name and its price
 * often come as two pieces on the same row.
 */

export type Box = { x: number; y: number; width: number; height: number };
export type ReadText = { blocks: { lines: { text: string; boundingBox: Partial<Box> }[] }[] };

type Piece = { text: string } & Box;

const middle = (piece: Box) => piece.y + piece.height / 2;

const placed = (box: Partial<Box>): box is Box =>
  [box.x, box.y, box.width, box.height].every((value) => typeof value === 'number');

/** Top to bottom, and left to right within a row. */
export function receiptRows(read: ReadText): string[] {
  const pieces: Piece[] = [];
  const unplaced: string[] = [];
  for (const line of read.blocks.flatMap((block) => block.lines)) {
    if (placed(line.boundingBox)) pieces.push({ text: line.text, ...line.boundingBox });
    else unplaced.push(line.text);
  }
  pieces.sort((a, b) => middle(a) - middle(b));

  const rows: Piece[][] = [];
  for (const piece of pieces) {
    // Same row: the middles are less than half a letter height apart. Each piece
    // is compared with the one nearest to it sideways, so a tilted photo does
    // not join or split rows.
    const row = rows.at(-1);
    const near = row?.reduce((best, other) => (Math.abs(other.x - piece.x) < Math.abs(best.x - piece.x) ? other : best));
    if (row && near && Math.abs(middle(piece) - middle(near)) < Math.min(piece.height, near.height) / 2) row.push(piece);
    else rows.push([piece]);
  }
  return [...rows.map((row) => row.sort((a, b) => a.x - b.x).map((piece) => piece.text).join('   ')), ...unplaced];
}
