import { useMemo } from 'react';
import { Check, Circle, Lightbulb, Trophy } from 'lucide-react';
import { useSessionState } from '../useSessionState';
import type { LessonId, Params } from '../models';
import { challenge } from '../models';
import { lessons } from '../content';
import { isExtraLesson } from '../courseSchema';
import { extraChallenge } from '../extraModels';
import { sramChallenge } from '../sram';
import { digitalChallenge } from '../digital';
import { sameParams } from '../explorations';

export default function Challenge({ lesson, params, predictionCorrect, onComplete, note, setNote, refreshNotes, onSave }: { lesson: LessonId; params: Params; predictionCorrect: boolean; onComplete: () => void; note: string; setNote: (v: string) => void; refreshNotes: () => void; onSave: () => void }) {
  const [checkedParams, setCheckedParams] = useSessionState<Params | null>("LessonText:Challenge:checkedParams", null), [hint, setHint] = useSessionState("LessonText:Challenge:hint", false);
  const [checkedPrediction, setCheckedPrediction] = useSessionState("LessonText:Challenge:checkedPrediction", false);
  const checked = checkedParams !== null, currentChecked = checkedParams !== null && sameParams(checkedParams, params) && checkedPrediction === predictionCorrect;
  const c = useMemo(() => lesson === 'digital' ? digitalChallenge(params) : lesson === 'sram' ? sramChallenge(params) : isExtraLesson(lesson) ? extraChallenge(lesson, params) : challenge(lesson, params), [lesson, params]);
  return <article className="panel lesson-article challenge-article"><h2><Trophy size={21}/>设计挑战</h2><p className="article-intro">{lessons[lesson].challenge}</p><div className="requirements">{c.checks.map(r => <div key={r.label}>{currentChecked && r.pass ? <Check size={18} className="success"/> : <Circle size={17}/>}<span>{r.label}</span><strong>{checked ? r.value : '等待检查'}</strong></div>)}</div><div className="button-row"><button className="primary" onClick={() => { setCheckedParams({ ...params }); setCheckedPrediction(predictionCorrect); if (c.pass && predictionCorrect) onComplete(); }}>检查当前设计</button><button onClick={() => setHint(v => !v)}><Lightbulb size={16}/>思路提示</button></div>
    {hint && <p className="notice">{lessons[lesson].hint}</p>}
    {checked && <p role="status" className={currentChecked && c.pass ? 'success-line' : 'notice'}>{!currentChecked ? '参数或预测答案已更新，上方显示当前估计值。请重新检查，核对这次设计。' : c.pass ? predictionCorrect ? '设计达标，已记录本单元完成。试着解释你的取舍，再保存实验记录。' : '指标已达标。请先正确回答右侧预测题，再检查设计以完成本单元。' : '还有指标未满足。调整右侧参数后，再检查当前设计。'}</p>}
    <label className="note-label" htmlFor="reasoning">我的设计解释</label><textarea id="reasoning" data-lesson={lesson} onBlur={refreshNotes} placeholder="记录预测、修改了哪些参数，以及为什么这样选择……" value={note} maxLength={20000} onChange={e => setNote(e.target.value)}/><button onClick={onSave}>保存参数与解释</button><p className="muted">完成状态表示通过本教学模型的挑战；你可以随时回到实验继续探索。</p></article>;
}
