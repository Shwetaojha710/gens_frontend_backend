const express = require('express');
const { readdirSync, existsSync } = require('fs');
const app = express();
const cookieParser = require('cookie-parser');
require('dotenv').config({ path: require('path').resolve(__dirname, '.env') });
const cors = require('cors');
const bodyParser = require('body-parser');
const path = require('path');

const port = process.env.SERVER_PORT || 9000;
const sequelize = require("./app/connection/connection"); 
const DeviceLocationLog = require('./app/models/device_location_logs');
const salarydoc = require('./app/models/salarydoc');
const interview_round = require('./app/models/interview_round');
const round_type = require('./app/models/round_type');
const UserPermission = require('./app/models/userPermission');
const DocumentTemplate = require('./app/models/documentTemplate');
const GeneratedDocument = require('./app/models/generatedDocument');
const FfdTemplate = require('./app/models/ffdTemplate');
const FfdRun = require('./app/models/ffdRun');
const LetterApproval = require('./app/models/letterApproval');
const employeeOldSalary = require('./app/models/employeeOldSalary');
// employeeOldSalary.sync({ alter: false }).catch(err =>
//   console.error('employeeOldSalary sync error:', err)
// );
require('./app/models/index');

// Auto-create user_permissions table if it doesn't exist
UserPermission.sync({ alter: false }).catch(err =>
  console.error('UserPermission sync error:', err)
);

// alter:false — alter:true exhausts Postgres locks (53200 out of shared memory)
DocumentTemplate.sync({ alter: false }).catch(err =>
  console.error('DocumentTemplate sync error:', err)
);
GeneratedDocument.sync({ alter: false }).catch(err =>
  console.error('GeneratedDocument sync error:', err)
);
FfdTemplate.sync({ alter: false }).catch(err =>
  console.error('FfdTemplate sync error:', err)
);
FfdRun.sync({ alter: false }).catch(err =>
  console.error('FfdRun sync error:', err)
);
LetterApproval.sync({ alter: false }).catch(err =>
  console.error('LetterApproval sync error:', err)
);

// Performance, expense, project/timesheet and asset tables — create if missing
[
  require('./app/models/pm_cycle'),
  require('./app/models/pm_goal'),
  require('./app/models/pm_key_result'),
  require('./app/models/pm_review'),
  require('./app/models/pm_review_approval'),
  require('./app/models/pm_feedback'),
  // Expense management
  require('./app/models/expense_category'),
  require('./app/models/expense_approval_rule'),
  require('./app/models/expense_setting'),
  require('./app/models/expense_receipt'),
  require('./app/models/expense_item'),
  require('./app/models/expense_claim'),
  require('./app/models/expense_approval'),
  // Projects & timesheets
  require('./app/models/pt_client'),
  require('./app/models/pt_project'),
  require('./app/models/pt_allocation'),
  require('./app/models/pt_task'),
  require('./app/models/pt_timesheet'),
  require('./app/models/pt_time_entry'),
  require('./app/models/pt_setting'),
  // Asset management
  require('./app/models/as_category'),
  require('./app/models/as_asset'),
  require('./app/models/as_allocation'),
  require('./app/models/as_maintenance'),
  require('./app/models/as_event'),
  // Employee-wise week off roster
  require('./app/models/employeeWeekOffRoster'),
  require('./app/models/leaveCreditSetting'),
  // WhatsApp AI Customer Relationship Agent
  require('./app/models/ai_agent'),
  require('./app/models/ai_agent_settings'),
  require('./app/models/ai_agent_knowledge'),
  require('./app/models/ai_agent_conversations'),
  require('./app/models/ai_agent_messages'),
  require('./app/models/ai_agent_memory'),
  require('./app/models/ai_agent_intents'),
  require('./app/models/ai_agent_leads'),
  require('./app/models/ai_agent_actions'),
  require('./app/models/ai_agent_handover'),
  require('./app/models/ai_agent_demo_slots'),
].forEach((model) =>
  model.sync({ alter: false }).catch(err =>
    console.error(`${model.getTableName()} sync error:`, err)
  )
);

// const skills = require('./app/models/skills');
// const job_requirement = require('./app/models/job_requirement');

// const documentType = require('./app/models/documentType');
// documentType
// const DeviceLocationLog = require('./app/models/device_location_logs');

// sequelize.sync({ alter: true })
//   .then(() => {
//     console.log('All tables altered successfully');
//   })
//   .catch((error) => {
//     console.error(' Error altering tables:', error);
//   });


// app.use(express.json({ limit: '100mb' }));
// app.use(express.urlencoded({ limit: '100mb', extended: true }));
// app.use(cors({
//   origin: '*',
//   methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
//   allowedHeaders: ['Content-Type', 'Authorization']
// }));

app.use(cors({
  origin: (origin, callback) => callback(null, origin || true),
  credentials: true
}));
app.use(cookieParser());
app.use(cookieParser());


// Capture raw body for WhatsApp webhook signature verification (X-Hub-Signature-256)


app.use(bodyParser.json({
  limit: '100mb',
  verify: (req, res, buf) => {
    if (req.originalUrl && req.originalUrl.includes('/whatsapp/webhook')) {
      req.rawBody = buf;
    }
  },
}));


app.use(bodyParser.urlencoded({ limit: '100mb', extended: true }));
app.use(express.static(path.join(__dirname, 'upload')));
app.use('/upload', express.static(path.join(__dirname, 'upload')));

// Face crops live in the AI service snapshots folder (filename = evidencePath).
const faceSnapDir =
  process.env.AI_FACE_SNAPSHOTS_DIR || 'C:\\face_attendance\\data\\snapshots';
if (existsSync(faceSnapDir)) {
  app.use('/upload/ai-face', express.static(faceSnapDir));
  console.log('AI face snapshots served from', faceSnapDir);
}


// Employee face / profile photos (attendance facedata)
try {
  const { faceDataDir } = require('./app/helper/faceData');
  const faceDir = faceDataDir();
  app.use('/attendance/facedata', express.static(faceDir));
} catch (e) {
  console.error('faceData static mount failed:', e?.message || e);
}

app.use((req, res, next) => {
  console.log('Incoming Content-Length:', req.headers['content-length']);
  next();
});


// Mount under /api for local/direct access (http://host:3002/api/...).
// Also mount at / because production nginx typically proxies
// https://domain/api/X → http://node/X (strips the /api prefix).
readdirSync('./app/routes').forEach((route) => {
  const router = require('./app/routes/' + route);
  app.use('/api', router);
  app.use('/', router);
});
// The embedded document editor can navigate to the backend root through an old
// library link. Send that request back to the editor instead of "Cannot GET /".
app.get('/', (req, res, next) => {
  try {
    const ctrl = require('./app/controller/tenant/freeFormattingDocument');
    const referer = String(req.get('referer') || '');
    let ticket = ctrl._readTicket(req);
    if (!ticket) {
      const fromReferer = referer.match(/[?&]t=([0-9a-f]+)/i);
      if (fromReferer) ticket = ctrl._readTicket({ query: { t: fromReferer[1] }, headers: {} });
    }
    if (!ticket) return next();
    const prefix = process.env.FFD_PUBLIC_PREFIX || '/api/ffd/proxy';
    const match = referer.match(/\/(?:designer|edit|view)\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i);
    const target = match ? `${prefix}/designer/${match[1]}` : `${prefix}/`;
    return res.redirect(`${target}?t=${encodeURIComponent(ticket.ticket)}`);
  } catch (_) {
    return next();
  }
});

// The embedded document editor can navigate to the backend root through an old
// library link. Send that request back to the editor instead of "Cannot GET /".
app.get('/', (req, res, next) => {
  try {
    const ctrl = require('./app/controller/tenant/freeFormattingDocument');
    const referer = String(req.get('referer') || '');
    let ticket = ctrl._readTicket(req);
    if (!ticket) {
      const fromReferer = referer.match(/[?&]t=([0-9a-f]+)/i);
      if (fromReferer) ticket = ctrl._readTicket({ query: { t: fromReferer[1] }, headers: {} });
    }
    if (!ticket) return next();
    const prefix = process.env.FFD_PUBLIC_PREFIX || '/api/ffd/proxy';
    const match = referer.match(/\/(?:designer|edit|view)\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i);
    const target = match ? `${prefix}/designer/${match[1]}` : `${prefix}/`;
    return res.redirect(`${target}?t=${encodeURIComponent(ticket.ticket)}`);
  } catch (_) {
    return next();
  }
});

app.use("/uploads", express.static(path.join(__dirname, "uploads")));

app.get("/download/:file", (req, res) => {
  const fileName = req.params.file;
  const filePath = path.join(__dirname, "uploads/pdfs", fileName);

  res.download(filePath, fileName, (err) => {
    if (err) {
      console.error("Download error:", err);
      res.status(404).send("File not found");
    }
  });
});


app.listen(port, () => console.log(`Server running on port ${port}`));

// AI agent follow-up scheduler: off unless AI_AGENT_FOLLOWUP_SCHEDULER=true
require('./app/helper/aiAgentFollowupScheduler').startFollowUpScheduler();


