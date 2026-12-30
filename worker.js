// Reads the report away from the page, so a huge or hostile file can't freeze it and can be stopped.
import { readReport } from './core.js';
self.onmessage = async e => {
  try { self.postMessage({ report: await readReport(e.data) }); }
  catch (err) { self.postMessage({ code: err.code || 'unknown', file: err.file }); }
};
