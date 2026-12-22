const express = require('express');
const router = express.Router();
const { Admin } = require('../middleware/auth');
const uploadFfd = require('../middleware/uploadFfd');
const uploadFfdLetterhead = require('../middleware/uploadFfdLetterhead');
const ctrl = require('../controller/tenant/freeFormattingDocument');

router.use((req, res, next) => {
  if (!String(req.originalUrl || '').includes('/ffd')) return next();
  const t = Date.now();
  console.log('[ffd]', req.method, req.originalUrl, 'start');
  res.on('finish', () => {
    console.log('[ffd]', req.method, req.originalUrl, res.statusCode, `${Date.now() - t}ms`);
  });
  next();
});

router.post('/ffd/health', Admin, ctrl.health);
router.post('/ffd/templates/list', Admin, ctrl.listTemplates);
router.post('/ffd/templates/get', Admin, ctrl.getTemplate);
router.post(
  '/ffd/templates',
  Admin,
  uploadFfd.fields([
    { name: 'doc', maxCount: 1 },
    { name: 'ref', maxCount: 1 },
  ]),
  ctrl.createTemplate,
);
router.post('/ffd/templates/update', Admin, ctrl.updateTemplate);
router.post('/ffd/templates/save-as-new', Admin, ctrl.saveAsNewTemplate);
router.post('/ffd/letterhead', Admin, uploadFfdLetterhead.single('image'), ctrl.updateLetterhead);
router.post(
  '/ffd/drafts',
  Admin,
  uploadFfd.fields([
    { name: 'doc', maxCount: 1 },
    { name: 'ref', maxCount: 1 },
  ]),
  ctrl.createDraft,
);
router.post('/ffd/drafts/commit', Admin, ctrl.commitDraft);
router.post('/ffd/drafts/discard', Admin, ctrl.discardDraft);
router.post('/ffd/drafts/open-editor', Admin, ctrl.openDraftEditor);
router.get('/ffd/drafts/:pythonId/file/:kind', Admin, ctrl.downloadDraftFile);
router.post('/ffd/templates/delete', Admin, ctrl.deleteTemplate);
router.get('/ffd/templates/:id/file/:kind', Admin, ctrl.downloadTemplateFile);
router.post('/ffd/open-editor', Admin, ctrl.openEditor);
router.post('/ffd/preview-values', Admin, ctrl.previewValues);
router.post('/ffd/generate', Admin, ctrl.generate);
router.post('/ffd/preview-document', Admin, (req, res) => {
  req.body = { ...(req.body || {}), preview: true };
  return ctrl.generate(req, res);
});
router.post('/ffd/runs/list', Admin, ctrl.listRuns);
router.get('/ffd/download/:id/:kind', Admin, ctrl.downloadRun);
router.post('/ffd/runs/delete', Admin, ctrl.deleteRun);

router.use(
  '/ffd/proxy',
  express.raw({ type: () => true, limit: '40mb' }),
  (req, res, next) => {
    const row = ctrl._readTicket(req);
    if (row) {
      req.ffdTicket = row;
      return next();
    }
    return Admin(req, res, next);
  },
  (req, res) => {
    req.params = req.params || {};
    const rest = req.originalUrl.replace(/^\/(?:api\/)?ffd\/proxy\/?/, '').split('?')[0];
    req.params[0] = rest;
    return ctrl.proxy(req, res);
  },
);

module.exports = router;
