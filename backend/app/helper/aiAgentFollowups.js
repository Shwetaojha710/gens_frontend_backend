/**
 * Soft WhatsApp follow-ups for nurturing (not_ready) leads.
 * Cron / script entry: runDueFollowUps.
 *
 * Safety rules:
 * - Only leads that are due, not already sent, not blocked (DNC / lost), and under the attempt cap.
 * - Each send is claimed atomically in the DB first, so parallel runs cannot double-send.
 * - Free text only inside the customer's 24h service window. Outside it, an approved
 *   template from settings.meta.followUpTemplate is required; otherwise the lead is skipped.
 */
const { QueryTypes } = require("sequelize");
const AiAgentLead = require("../models/ai_agent_leads");
const AiAgentConversation = require("../models/ai_agent_conversations");
const AiAgentMessage = require("../models/ai_agent_messages");
const AiAgentSettings = require("../models/ai_agent_settings");
const {
  sendTextMessage,
  sendTemplateMessage,
  normalizeWhatsAppTo,
  formatWhatsAppSendError,
  isWithinCustomerServiceWindow,
} = require("./whatsappCloud");
const { decrypt } = require("./aiFaceCrypto");
const { leadBlocksProactive, formatFollowUpLabel } = require("./aiAgentDisposition");
const moment = require("moment-timezone");

const TZ = "Asia/Kolkata";
const MAX_FOLLOWUP_ATTEMPTS = 3;
/** A claim older than this is treated as abandoned (e.g. the process crashed mid-send). */
const CLAIM_TTL_MS = 10 * 60 * 1000;
const PAGE_SIZE = 200;

function resolveAccessToken(settings) {
  try {
    const enc = settings?.whatsappAccessTokenEnc;
    if (enc) {
      const fromDb = decrypt(enc);
      if (fromDb) return fromDb;
    }
  } catch {
    /* fall through to env */
  }
  return String(process.env.AI_AGENT_WHATSAPP_TOKEN || "").trim() || null;
}

function isClaimActive(meta, nowMs) {
  if (!meta.followUpClaimedAt) return false;
  const claimedMs = new Date(meta.followUpClaimedAt).getTime();
  return !Number.isNaN(claimedMs) && nowMs - claimedMs < CLAIM_TTL_MS;
}

function isLeadDue(lead, nowMs) {
  if (leadBlocksProactive(lead)) return false;
  const meta = lead.meta || {};
  if (meta.followUpSentAt) return false;
  if (Number(meta.followUpAttempts || 0) >= MAX_FOLLOWUP_ATTEMPTS) return false;
  if (isClaimActive(meta, nowMs)) return false;
  if (!meta.followUpAt) return false;
  const at = new Date(meta.followUpAt).getTime();
  if (Number.isNaN(at)) return false;
  return at <= nowMs;
}

/**
 * Find nurturing leads whose followUpAt is due and follow-up not yet sent.
 * Pages through all nurturing leads until `limit` due leads are found, so due leads
 * are never hidden behind newer, not-yet-due leads.
 */


async function findDueFollowUpLeads({ tenantId = null, now = new Date(), limit = 50 } = {}) {
  const max = Math.min(Number(limit) || 50, 200);
  const where = { leadStatus: "nurturing" };
  if (tenantId) where.tenantId = tenantId;

  const nowMs = now.getTime();
  const due = [];
  for (let offset = 0; due.length < max; offset += PAGE_SIZE) {
    const page = await AiAgentLead.findAll({
      where,
      order: [
        ["updatedAt", "ASC"],
        ["id", "ASC"],
      ],
      limit: PAGE_SIZE,
      offset,
    });
    for (const lead of page) {
      if (isLeadDue(lead, nowMs)) {
        due.push(lead);
        if (due.length >= max) break;
      }
    }
    if (page.length < PAGE_SIZE) break;
  }
  return due;
}

function leadTable() {
  return AiAgentLead.sequelize.getQueryInterface().queryGenerator.quoteTable(AiAgentLead.getTableName());
}



/**
 * Atomically mark a lead as "being sent". Returns false if another run already holds
 * a live claim, or the lead was already sent, or the attempt cap was reached.
 */


async function claimFollowUp(leadId) {
  const expiredBefore = new Date(Date.now() - CLAIM_TTL_MS).toISOString();
  const rows = await AiAgentLead.sequelize.query(
    `UPDATE ${leadTable()}
        SET meta = jsonb_set(meta, '{followUpClaimedAt}', to_jsonb(CAST(:nowIso AS text)), true)
      WHERE id = :leadId
        AND (meta->>'followUpSentAt') IS NULL
        AND COALESCE(CAST(meta->>'followUpAttempts' AS int), 0) < :maxAttempts
        AND (meta->>'followUpClaimedAt' IS NULL
             OR CAST(meta->>'followUpClaimedAt' AS timestamptz) < CAST(:expiredBefore AS timestamptz))
      RETURNING id`,
    {
      replacements: {
        leadId,
        nowIso: new Date().toISOString(),
        expiredBefore,
        maxAttempts: MAX_FOLLOWUP_ATTEMPTS,
      },
      type: QueryTypes.SELECT,
    }
  );
  return rows.length === 1;
}

/** Send failed: drop the claim and count the attempt so the lead is retried later, up to the cap. */
async function releaseFollowUpClaim(leadId) {
  await AiAgentLead.sequelize.query(
    `UPDATE ${leadTable()}
        SET meta = (meta - 'followUpClaimedAt') || jsonb_build_object(
              'followUpAttempts',
              COALESCE(CAST(meta->>'followUpAttempts' AS int), 0) + 1),
            "updatedAt" = NOW()
      WHERE id = :leadId AND (meta->>'followUpSentAt') IS NULL`,
    { replacements: { leadId }, type: QueryTypes.UPDATE }
  );
}

/** Send succeeded: record the sent state and release the claim in one statement. */
async function markFollowUpSent(leadId, { sentAt, messageId }) {
  await AiAgentLead.sequelize.query(
    `UPDATE ${leadTable()}
        SET meta = (meta - 'followUpClaimedAt') || jsonb_build_object(
              'followUpSentAt', CAST(:sentAt AS text),
              'lastFollowUpWaMessageId', CAST(:messageId AS text)),
            "updatedAt" = NOW()
      WHERE id = :leadId`,
    { replacements: { leadId, sentAt, messageId: messageId || null }, type: QueryTypes.UPDATE }
  );
}

function buildFollowUpBody(lead, meta) {
  const label = meta.followUpAt ? formatFollowUpLabel(moment(meta.followUpAt).tz(TZ)) : null;
  const name = lead.fullName ? ` ${lead.fullName}` : "";
  return label
    ? `Hi${name} — checking in as planned (${label}). Still exploring GENS, or want to book a quick demo? Reply anytime.`
    : `Hi${name} — just following up as you preferred. Still exploring GENS, or want to book a quick demo? Reply anytime.`;
}

async function findConversation(lead, phone) {
  let conversation = null;
  if (lead.conversationId) {
    conversation = await AiAgentConversation.findOne({
      where: { id: lead.conversationId, tenantId: lead.tenantId },
    });
  }
  if (!conversation) {
    conversation = await AiAgentConversation.findOne({
      where: { tenantId: lead.tenantId, waId: phone },
      order: [["updatedAt", "DESC"]],
    });
  }
  return conversation;
}

async function sendFollowUpToLead(lead, { dryRun = false } = {}) {
  if (leadBlocksProactive(lead)) {
    return { skipped: true, reason: "do_not_contact", leadId: lead.id };
  }
  const meta = lead.meta || {};
  if (meta.followUpSentAt) {
    return { skipped: true, reason: "already_sent", leadId: lead.id };
  }
  if (Number(meta.followUpAttempts || 0) >= MAX_FOLLOWUP_ATTEMPTS) {
    return { skipped: true, reason: "max_attempts", leadId: lead.id };
  }

  const phone = normalizeWhatsAppTo(lead.phone || lead.waId);
  if (!phone) {
    return { skipped: true, reason: "invalid_phone", leadId: lead.id };
  }

  const settings = await AiAgentSettings.findOne({ where: { tenantId: lead.tenantId } });
  if (!settings) {
    return { skipped: true, reason: "settings_missing", leadId: lead.id };
  }
  const accessToken = resolveAccessToken(settings);
  if (!settings.whatsappPhoneNumberId || !accessToken) {
    return { skipped: true, reason: "whatsapp_credentials_missing", leadId: lead.id };
  }

  const conversation = await findConversation(lead, phone);
  const windowOpen = isWithinCustomerServiceWindow(conversation?.lastCustomerMessageAt);
  const followUpTemplate = settings.meta?.followUpTemplate || null;
  const useTemplate = !windowOpen;

  if (useTemplate && !followUpTemplate?.name) {
    return { skipped: true, reason: "outside_24h_window_no_template", leadId: lead.id };
  }

  const body = buildFollowUpBody(lead, meta);
  const mode = useTemplate ? "template" : "text";

  if (dryRun) {
    return {
      skipped: false,
      dryRun: true,
      leadId: lead.id,
      phone,
      body,
      mode,
      template: useTemplate ? followUpTemplate.name : null,
    };
  }

  const claimed = await claimFollowUp(lead.id);
  if (!claimed) {
    return { skipped: true, reason: "claimed_by_other_run", leadId: lead.id };
  }

  let waResponse = null;
  const delivery = { sent: false, error: null, mode };
  try {
    waResponse = useTemplate
      ? await sendTemplateMessage({
          accessToken,
          phoneNumberId: settings.whatsappPhoneNumberId,
          to: phone,
          templateName: followUpTemplate.name,
          languageCode: followUpTemplate.language || "en_US",
          components: followUpTemplate.components,
        })
      : await sendTextMessage({
          accessToken,
          phoneNumberId: settings.whatsappPhoneNumberId,
          to: phone,
          text: body,
        });
    delivery.sent = true;
  } catch (e) {
    delivery.error = formatWhatsAppSendError(e);
    console.error("aiAgentFollowups.sendFollowUpToLead:", delivery.error);
    await releaseFollowUpClaim(lead.id);
    return { skipped: false, sent: false, leadId: lead.id, error: delivery.error };
  }

  const sentAt = new Date().toISOString();
  const messageId = waResponse?.messages?.[0]?.id || null;
  await markFollowUpSent(lead.id, { sentAt, messageId });

  if (conversation) {
    await AiAgentMessage.create({
      tenantId: lead.tenantId,
      conversationId: conversation.id,
      direction: "outbound",
      senderType: "ai",
      waMessageId: messageId,
      messageType: useTemplate ? "template" : "text",
      body: useTemplate ? `[follow-up template: ${followUpTemplate.name}]` : body,
      meta: { autoFollowUp: true, delivery },
    });
    await conversation.update({
      lastMessageAt: new Date(),
      context: {
        ...(conversation.context || {}),
        lastFollowUpSentAt: sentAt,
      },
    });
  }

  return { skipped: false, sent: true, leadId: lead.id, phone, messageId, mode };
}

/**
 * Process all due nurturing follow-ups.
 */


async function runDueFollowUps({ tenantId = null, limit = 50, dryRun = false } = {}) {
  const due = await findDueFollowUpLeads({ tenantId, limit });
  const results = [];
  for (const lead of due) {
    try {
      const r = await sendFollowUpToLead(lead, { dryRun });
      results.push(r);
    } catch (e) {
      results.push({ skipped: false, sent: false, leadId: lead.id, error: e.message || String(e) });
    }
  }
  return {
    dueCount: due.length,
    results,
    sent: results.filter((r) => r.sent).length,
    skipped: results.filter((r) => r.skipped).length,
  };
}



module.exports = {
  findDueFollowUpLeads,
  sendFollowUpToLead,
  runDueFollowUps,
};
