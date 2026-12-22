const express = require('express');
const router = express.Router();
const { Admin, AppAdmin } = require('../middleware/auth');
const ctrl = require('../controller/tenant/letterApproval');

router.post('/letter-approval/list', Admin, ctrl.list);
router.post('/letter-approval/approve', Admin, ctrl.approve);
router.get('/letter-approval/file/:source/:id', Admin, ctrl.file);
router.get('/letter-approval/variables/:source/:id', Admin, ctrl.variables);
router.post('/letter-approval/variables', Admin, ctrl.saveVariables);

// Employee portal and mobile app: only the signed-in employee's approved documents.
router.get('/approved-documents', AppAdmin, ctrl.employeeList);
router.get('/approved-documents/:source/:id/file', AppAdmin, ctrl.employeeFile);
router.get('/get-approved-documents', AppAdmin, ctrl.employeeList);

module.exports = router;
