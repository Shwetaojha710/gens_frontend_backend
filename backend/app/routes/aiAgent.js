const express = require("express");
const { Op } = require("sequelize");
const { Admin } = require("../middleware/auth");
const upload = require("../middleware/aiAgentUpload");
const ctrl = require("../controller/tenant/aiAgent");
const Tenant = require("../models/tenant");
const Helper = require("../helper/helper");

const router = express.Router();

/**
 * AI Agent admin APIs are SuperAdmin-only.
 * SuperAdmin belongs to the SUPERADMIN system tenant, so remap tenantId to the
 * configured public AI agent owner (AI_AGENT_PUBLIC_TENANT_CODE, default quaeretech).
 */
const resolveAiAgentTenant = async (req, res, next) => {
  try {
    if (!req.users || req.users.role !== "superadmin") {
      return Helper.response(false, "Unauthorized. SuperAdmin access required.", {}, res, 200);
    }

    const code = String(process.env.AI_AGENT_PUBLIC_TENANT_CODE || "quaeretech").trim();
    const tenant = await Tenant.findOne({
      where: { companyCode: { [Op.iLike]: code }, status: "active" },
    });
    if (!tenant) {
      return Helper.response(
        false,
        `AI Agent tenant not found (${code}). Set AI_AGENT_PUBLIC_TENANT_CODE in .env.`,
        {},
        res,
        200
      );
    }

    req.users.tenantId = tenant.id;
    next();
  } catch (err) {
    return Helper.response(false, err?.message || "Something went wrong", {}, res, 500);
  }
};

const SaAi = [Admin, resolveAiAgentTenant];

// ── WhatsApp webhook (public; verified by Meta token / signature) ──
router.get("/whatsapp/webhook", ctrl.webhookVerify);
router.post("/whatsapp/webhook", ctrl.webhookReceive);

// ── SuperAdmin APIs ──
router.post("/ai-agent/dashboard", ...SaAi, ctrl.dashboard);
router.post("/ai-agent/analytics", ...SaAi, ctrl.analytics);
router.post("/ai-agent/crm/dashboard", ...SaAi, ctrl.crmDashboard);
router.post("/ai-agent/followups/run", ...SaAi, ctrl.runFollowUps);
router.post("/ai-agent/demos/list", ...SaAi, ctrl.listDemos);
router.post("/ai-agent/demos/update", ...SaAi, ctrl.updateDemo);

router.post("/ai-agent/config", ...SaAi, ctrl.getConfig);
router.post("/ai-agent/config/save", ...SaAi, ctrl.saveConfig);

router.post("/ai-agent/knowledge/list", ...SaAi, ctrl.listKnowledge);
router.post(
  "/ai-agent/knowledge/save",
  ...SaAi,
  upload.single("file"),
  ctrl.saveKnowledge
);
router.post("/ai-agent/knowledge/toggle", ...SaAi, ctrl.toggleKnowledge);
router.post("/ai-agent/knowledge/delete", ...SaAi, ctrl.deleteKnowledge);

router.post("/ai-agent/inbox/wipe", ...SaAi, ctrl.wipeInbox);

router.post("/ai-agent/leads/list", ...SaAi, ctrl.listLeads);
router.post("/ai-agent/leads/get", ...SaAi, ctrl.getLead);
router.post("/ai-agent/leads/create", ...SaAi, ctrl.createLead);
router.post("/ai-agent/leads/outreach", ...SaAi, ctrl.outreachLead);
router.post("/ai-agent/leads/update", ...SaAi, ctrl.updateLead);

router.post("/ai-agent/conversations/list", ...SaAi, ctrl.listConversations);
router.post("/ai-agent/conversations/get", ...SaAi, ctrl.getConversation);
router.post("/ai-agent/conversations/start", ...SaAi, ctrl.startConversation);
router.post("/ai-agent/conversations/toggle-ai", ...SaAi, ctrl.toggleAi);
router.post("/ai-agent/conversations/assign", ...SaAi, ctrl.assignConversation);
router.post("/ai-agent/conversations/reply", ...SaAi, ctrl.sendHumanReply);
router.post("/ai-agent/conversations/ask-ai", ...SaAi, ctrl.askAiAsCustomer);
router.post("/ai-agent/conversations/handover", ...SaAi, ctrl.handover);

router.post("/ai-agent/handovers/list", ...SaAi, ctrl.listHandovers);
router.post("/ai-agent/handovers/resolve", ...SaAi, ctrl.resolveHandover);

router.post("/ai-agent/simulate", ...SaAi, ctrl.simulateInbound);

module.exports = router;
