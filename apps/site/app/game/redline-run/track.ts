export const finish = 3600;
export const shoulder = 5.8;
export const center = (s: number) => 20 * Math.sin(s / 77 - 1.15) + 30 * Math.sin(s / 142 + 1.1) + 5 * Math.sin(s / 44);
export const height = (s: number) => 3 * Math.sin(s / 76 + 1.7) + 3.6 * Math.sin(s / 138);
export const slope = (s: number) => (center(s + 1) - center(s - 1)) / 2;
export const pitch = (s: number) => Math.atan((height(s + 1) - height(s - 1)) / 2);
export const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(x, hi));
