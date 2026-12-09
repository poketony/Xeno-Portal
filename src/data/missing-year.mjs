import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * @typedef {object} Chapter
 * @property {string} id
 * @property {string} title
 * @property {number} order
 * @property {string} file
 * @property {string} resourceBase
 * @property {number} width
 * @property {number} height
 * @property {boolean} allowDownload
 * @property {Record<string, string>} [parameters]
 * @property {string[]} [fontSources]
 */

const resourceBase = 'media/missing-year/';

/** @type {Chapter[]} */
export const chapters = [1, 2, 3, 4, 5, 6].map((order) => {
  const id = `chapter${String(order).padStart(2, '0')}`;
  return {
    id, title: `제${order}장`, order,
    file: `${resourceBase}${id}-ko.swf`, resourceBase,
    width: 400, height: 300, allowDownload: false,
  };
});

export function availableChapters() {
  return chapters.filter((chapter) => existsSync(resolve('public', chapter.file)));
}

export const ruffleVersion = '0.7.1';
