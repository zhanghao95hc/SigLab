import type { LessonId, Params } from './models';
import { validateParams } from './models.ts';
import { defaults } from './models.ts';
import { lessonIds } from './courseSchema.ts';
import { validateCourseExperimentSnapshot } from './courseExperimentSnapshot.ts';
import type { CourseExperimentSnapshot } from './courseExperimentSnapshot.ts';
export type Experiment = { id: string; lesson: LessonId; params: Params; note: string; at: string; modelVersion: 1 | 2; snapshot?:CourseExperimentSnapshot };
// 100 notes of 20,000 UTF-16 units can expand past 12 MB after JSON escaping.
export const maxExperimentRecords = 100;
export const maxExperimentBackupBytes = 16 * 1024 * 1024;
export const isLegacyOpamp = (r: Experiment) => r.lesson === 'opamp' && r.modelVersion === 1;
export function validateCourseParams(value: unknown): Record<LessonId, Params> {
  const raw = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  return Object.fromEntries(lessonIds.map(id => {
    try { return [id, validateParams(id, raw[id] || {})]; }
    catch { return [id, { ...defaults[id] }]; }
  })) as Record<LessonId, Params>;
}
export function readStored<T>(key: string, fallback: T, validate?: (v: unknown) => T): T {
  try { const raw = localStorage.getItem(`signal-lab:${key}`); if (!raw) return fallback; const value: unknown = JSON.parse(raw); return validate ? validate(value) : value as T; } catch { return fallback; }
}
export function writeStored(key: string, value: unknown): boolean {
  try { localStorage.setItem(`signal-lab:${key}`, JSON.stringify(value)); return true; } catch { return false; }
}
export function validateExperiments(value: unknown): Experiment[] {
  if (!Array.isArray(value) || value.length > maxExperimentRecords) throw new Error('实验记录应为数组，最多 100 条');
  const seen = new Set<string>();
  return value.map(raw => {
    if (!raw || typeof raw !== 'object') throw new Error('实验记录格式错误');
    const r = raw as Experiment;
    if (!lessonIds.includes(r.lesson) || !(r.modelVersion === 1 || (r.lesson === 'opamp' && r.modelVersion === 2)) || typeof r.id !== 'string' || r.id.length > 100 || typeof r.at !== 'string' || !Number.isFinite(Date.parse(r.at)) || typeof r.note !== 'string' || r.note.length > 20000) throw new Error('实验记录不兼容或字段无效');
    if (!r.id || seen.has(r.id)) throw new Error('记录 ID 为空或重复');
    seen.add(r.id);
    const params = validateParams(r.lesson, r.params);
    if (isLegacyOpamp(r)) {
      if (Object.keys(r.params).some(k => !['cc', 'cl'].includes(k))) throw new Error('旧版运放参数无效');
      return { id: r.id, lesson: r.lesson, at: r.at, note: r.note, modelVersion: 1, params: { cc: params.cc, cl: params.cl } };
    }
    const snapshot=r.snapshot===undefined?undefined:validateCourseExperimentSnapshot(r.snapshot);
    if(snapshot&&snapshot.route.lesson!==r.lesson)throw Error('实验快照与章节不一致');
    return { id: r.id, lesson: r.lesson, at: r.at, note: r.note, modelVersion: r.modelVersion, params,...(snapshot?{snapshot}:{}) };
  });
}
export function download(name: string, content: string, type: string, ownerDocument:Document=document) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = ownerDocument.createElement('a'); link.href = url; link.download = name; ownerDocument.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 10000);
}
