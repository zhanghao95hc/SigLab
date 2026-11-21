import assert from 'node:assert/strict';
import test from 'node:test';
import { courseHref, coursePages, courseTabs, readCourseLocation } from '../src/coursePages.ts';
import { lessonIds } from '../src/courseSchema.ts';
import { validateScrollPositions } from '../src/readingState.ts';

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
