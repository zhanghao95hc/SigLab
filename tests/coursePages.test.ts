import assert from 'node:assert/strict';
import test from 'node:test';
import { courseHref, courseLearningPaths, coursePages, courseTabs, readCourseLocation } from '../src/coursePages.ts';
import { lessonIds } from '../src/courseSchema.ts';
import { validateScrollPositions } from '../src/readingState.ts';

test('each chapter has the same four reading steps and retains its optional material',()=>{
  const extras:Record<string,string>={folded:'performance-guide',sram:'variation-guide',architectures:'atlas'};
  for(const lesson of lessonIds){
    const pages=coursePages(lesson,'principles');
    assert.deepEqual(pages.filter(p=>!p.optional).map(p=>p.id),['concepts','figures','model','self-test'],lesson);
    assert.deepEqual(pages.filter(p=>!p.optional).map(p=>p.shortTitle),['概念','图解','公式','自测'],lesson);
    assert.deepEqual(pages.slice(4).map(p=>p.id),['derivation',extras[lesson]].filter(Boolean),lesson);
  }
});

test('lab navigation follows each declared learning path before optional extensions',()=>{
  for (const lesson of lessonIds) {
    const pages=coursePages(lesson,'lab');
    const {basic,validation}=courseLearningPaths[lesson];
    const path=['overview',...basic,...validation];
    assert.deepEqual(pages.slice(0,path.length).map(p=>p.id),path,lesson);
    assert.ok(pages.slice(path.length).every(p=>p.tier==='extension'));
    assert.equal(pages.find(p=>p.id==='core')?.controls,true);
  }
});

test('Every course subpage has a unique URL that restores the same tab and page', () => {
  const links = new Set<string>();
  for (const lesson of lessonIds) {
    for (const { id: tab } of courseTabs) {
      for (const { id: page } of coursePages(lesson, tab)) {
        const href = courseHref(lesson, tab, page);
        assert.ok(!links.has(href), href);
        links.add(href);
        assert.deepEqual(readCourseLocation(href), { lesson, tab, page });
      }
    }
  }
});

test('Legacy chapter links open concepts and invalid topics fall back to the appropriate directory', () => {
  assert.deepEqual(readCourseLocation('#folded'), { lesson: 'folded', tab: 'principles', page: 'concepts' });
  assert.deepEqual(readCourseLocation('#sampling/lab/offset-mc'), { lesson: 'sampling', tab: 'lab', page: 'overview' });
  assert.deepEqual(readCourseLocation('#unknown'), { lesson: 'intro', tab: 'principles', page: 'concepts' });
});

test('Reading-position backups accept legacy tab keys and independent subpage keys', () => {
  const saved = { 'folded:principles': 20, 'folded:principles:figures': 600, 'folded:lab:offset-mc': 150 };
  assert.deepEqual(validateScrollPositions(saved), saved);
  assert.throws(() => validateScrollPositions({ 'folded:lab:offset-mc': -1 }));
});
