export const PROMOTION_SLOT_MS = 60_000;
export const MAX_PROMOTION_VIDEOS = 10;

export function nextPromotionIndex(count: number, current = -1, random = Math.random): number {
  if (count < 2) return 0;
  if (current < 0 || current >= count) return Math.floor(random() * count);
  const candidate = Math.floor(random() * (count - 1));
  return candidate < current ? candidate : candidate + 1;
}
