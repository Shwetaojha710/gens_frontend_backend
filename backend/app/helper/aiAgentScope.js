/**
 * In-scope vs out-of-scope (off-topic) classifiers for the WhatsApp AI agent.
 * Narrow patterns only — avoid false positives on product, demo, lead, and disposition chat.
 *
 * Note: do NOT reuse isProductInfoQuery() here — it matches broad phrases like "kya hai"
 * and would hide real off-topic lines such as "IPL match ka score kya hai".
 */
const { wantsDemoScheduling } = require("./aiAgentDemoSlots");
const {
  isDeclinedIntent,
  isNotReadyIntent,
  isInterestedIntent,
} = require("./aiAgentDisposition");

/** Clear unrelated topics: weather, sports, politics, jokes, entertainment, etc. */
const OFF_TOPIC_RE =
  /\b(weather|mausam|temperature|forecast|cricket|football|soccer|ipl|match\s*score|who\s*won|kon\s*jeeta|politics|election|prime\s*minister|joke|jokes|funny|meme|recipe|cooking|khaana\s*banane|movie|bollywood|filme|song|lyrics|gaana|homework|assignment|write\s*(me\s*)?(some\s*)?code|bitcoin|crypto|stock\s*market|share\s*bazaar|horoscope|rashifal|zodiac|girlfriend|boyfriend|dating|shaadi|love\s*advice)\b/i;

const OFF_TOPIC_PHRASE_RE =
  /\b(tell me a joke|joke sunao|mausam kaisa|aaj ka (weather|mausam)|weather kaisa|cricket score|match ka score|kya banau|recipe batao|movie recommend|song recommend|code likh|homework kar)\b/i;

/** Strong GENS / HRMS product tokens — these stay in-scope even if phrasing is casual. */
const IN_SCOPE_PRODUCT_RE =
  /\b(gens|hrms|payroll|attendance|ats|recruitment|workforce|leave\s*management|employee\s*management|pricing|subscription|module|feature)\b/i;

/**
 * True when the customer message is clearly outside GENS / HRMS / sales scope.
 * Returns false for product Q&A, demo, follow-up/decline, and short lead answers.
 */
function isOffTopicQuery(text) {
  const raw = String(text || "").trim();
  if (!raw || raw.length < 4) return false;

  const t = raw.toLowerCase();

  // In-scope signals always win
  if (wantsDemoScheduling(t) || IN_SCOPE_PRODUCT_RE.test(t)) return false;
  if (isDeclinedIntent(t) || isNotReadyIntent(t) || isInterestedIntent(t)) return false;

  // Short answers during lead capture (name / company / count) — not off-topic
  if (raw.length <= 40 && !/[?]/.test(raw) && !OFF_TOPIC_RE.test(t) && !OFF_TOPIC_PHRASE_RE.test(t)) {
    return false;
  }

  return OFF_TOPIC_RE.test(t) || OFF_TOPIC_PHRASE_RE.test(t);
}

function offTopicRedirectMessage(language = "en") {
  if (language === "hi") {
    return (
      "Main GENS.Ai (HRMS — attendance, payroll, leave, ATS) mein madad karta/karti hoon. " +
      "Ye sawal mere scope ke bahar hai. Product feature, pricing overview, ya demo booking mein help chahiye?"
    );
  }
  return (
    "I help with GENS.Ai (HRMS — attendance, payroll, leave, ATS). " +
    "That question is outside my scope. Would you like product details, a pricing overview, or to book a demo?"
  );
}

module.exports = {
  isOffTopicQuery,
  offTopicRedirectMessage,
};
