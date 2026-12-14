/* 强调的分层：天上的标签、展开生平、展开始末、搜索都用同一套。
 *   一层（key）    名篇（亮度达到名篇线），或资料里点名的要作（事件的「其间所作」）
 *   二层（linked） 与这一段生平 / 这件事相关：题目或正文命中资料里的字样
 *   三层（other）  其余
 * 画法也只在这里定：字号、字色、记号。 */
import { T } from './tokens';

export type Tier = 1 | 2 | 3;
/** 名篇线：stars.bin 中亮度（0–255）不低于此者 */
export const FAMOUS_B = 200;
export const isFamous = (b: number) => b >= FAMOUS_B;

export interface LinkRule { title?: RegExp | null; text?: RegExp | null; textMin?: number }
export const linkRule = (title?: string, text?: string, textMin = 2): LinkRule =>
  ({ title: title ? new RegExp(title) : null, text: text ? new RegExp(text, 'g') : null, textMin });
export const titleLinked = (r: LinkRule, title: string) => !!r.title && r.title.test(title);
export const textLinked = (r: LinkRule, text: string) => { if (!r.text) return false; r.text.lastIndex = 0; return (text.match(r.text)?.length || 0) >= (r.textMin || 2); };

export function tierOf(b: number, key: boolean, linked: boolean): Tier { return key || isFamous(b) ? 1 : linked ? 2 : 3; }

/** 每一层的画法（题签） */
export function tierStyle(t: Tier) {
  const k = T();
  return t === 1 ? { font: `15.5px ${k.kai}`, color: k.ink1, mark: 'glow' as const, markColor: '' }
    : t === 2 ? { font: `14.5px ${k.kai}`, color: k.ink2, mark: 'bar' as const, markColor: k.link }
    : { font: `14px ${k.kai}`, color: k.ink3, mark: 'none' as const, markColor: '' };
}
